// backend/sockets/chatSocket.js
//
// Real-time chat, presence, calls and meetings.
// CSE447: every socket is authenticated with a single-use ticket from
// GET /api/auth/socket-ticket (the client can no longer claim a userId), and a
// socket may only join or signal into conversations/meetings its user belongs to.
const mongoose = require('mongoose');
const Message = require('../models/Message');
const Conversation = require('../models/Conversation');
const Meeting = require('../models/Meeting');
const sessions = require('../security/sessions');

const validId = (id) => typeof id === 'string' && mongoose.isValidObjectId(id) && /^[a-f0-9]{24}$/i.test(id);

module.exports = (io) => {
  global.io = io;

  // userId -> number of open sockets (a user may have several tabs)
  const onlineUsers = new Map();

  // ── Authentication: a ticket bound to a live server-side session ──
  io.use(async (socket, next) => {
    try {
      const auth = await sessions.redeemSocketTicket(socket.handshake.auth && socket.handshake.auth.ticket);
      if (!auth) return next(new Error('unauthorized'));
      socket.data.userId = auth.userId;
      socket.data.sessionId = auth.sessionId;
      socket.data.conversations = new Map(); // conversationId -> participant ids
      socket.data.meetings = new Set();
      return next();
    } catch (err) {
      return next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const { userId, sessionId } = socket.data;
    socket.userId = userId;
    socket.join(`user_${userId}`);
    socket.join(`session_${sessionId}`); // lets logout/revocation disconnect this socket

    onlineUsers.set(userId, (onlineUsers.get(userId) || 0) + 1);
    socket.broadcast.emit('user_online', { userId });

    // Loads (and caches) the participants of a conversation the user belongs to.
    async function membership(conversationId) {
      if (!validId(conversationId)) return null;
      if (socket.data.conversations.has(conversationId)) return socket.data.conversations.get(conversationId);
      const conv = await Conversation.findOne({ _id: conversationId, participants: userId }).select('participants').lean();
      if (!conv) return null;
      const participants = conv.participants.map(String);
      socket.data.conversations.set(conversationId, participants);
      return participants;
    }

    // Relays a call/WebRTC event only between participants of the same conversation.
    async function relay(event, payload, conversationId, to) {
      const participants = await membership(conversationId);
      if (!participants) return;
      const data = { ...payload, conversationId, from: userId, fromUser: userId };
      if (to && participants.includes(String(to)) && String(to) !== userId) {
        io.to(`user_${to}`).emit(event, data);
      }
      socket.to(`conversation_${conversationId}`).emit(event, data);
    }

    // The payload is ignored: presence is always for the authenticated user.
    socket.on('user_online', () => {
      socket.broadcast.emit('user_online', { userId });
    });

    socket.on('join_conversation', async (conversationId) => {
      try {
        if (!(await membership(conversationId))) return;
        socket.join(`conversation_${conversationId}`);
        socket.to(`conversation_${conversationId}`).emit('user_online', { userId, timestamp: new Date() });
      } catch (err) {
        console.error('join_conversation error:', err.message);
      }
    });

    socket.on('leave_conversation', (conversationId) => {
      if (!validId(conversationId)) return;
      socket.leave(`conversation_${conversationId}`);
      socket.to(`conversation_${conversationId}`).emit('user_offline', { userId, timestamp: new Date() });
    });

    socket.on('typing', (conversationId) => {
      if (!validId(conversationId) || !socket.rooms.has(`conversation_${conversationId}`)) return;
      socket.to(`conversation_${conversationId}`).emit('user_typing', { userId, timestamp: new Date() });
    });

    socket.on('stop_typing', (conversationId) => {
      if (!validId(conversationId) || !socket.rooms.has(`conversation_${conversationId}`)) return;
      socket.to(`conversation_${conversationId}`).emit('user_stop_typing', { userId });
    });

    socket.on('mark_read', async (conversationId) => {
      try {
        if (!(await membership(conversationId))) return;
        await Message.updateMany(
          { conversationId, 'readBy.userId': { $ne: userId } },
          { $push: { readBy: { userId, readAt: new Date() } } }
        );
        io.to(`conversation_${conversationId}`).emit('messages_read', { userId, conversationId });
      } catch (err) {
        console.error('mark_read error:', err.message);
      }
    });

    // ── Video/audio calls (signalling only; media is peer-to-peer) ──
    socket.on('call:initiate', ({ conversationId, callType, offer, to } = {}) => {
      relay('call:incoming', { callType, offer }, conversationId, to).catch(() => {});
    });
    socket.on('call:accept', ({ conversationId, to, answer } = {}) => {
      relay('call:accepted', { answer }, conversationId, to).catch(() => {});
    });
    socket.on('call:reject', ({ conversationId, to } = {}) => {
      relay('call:rejected', {}, conversationId, to).catch(() => {});
    });
    socket.on('call:end', ({ conversationId, to } = {}) => {
      relay('call:ended', {}, conversationId, to).catch(() => {});
    });
    socket.on('webrtc:offer', ({ conversationId, offer, to } = {}) => {
      relay('webrtc:offer', { offer }, conversationId, to).catch(() => {});
    });
    socket.on('webrtc:answer', ({ conversationId, answer, to } = {}) => {
      relay('webrtc:answer', { answer }, conversationId, to).catch(() => {});
    });
    socket.on('webrtc:ice-candidate', ({ conversationId, candidate, to } = {}) => {
      relay('webrtc:ice-candidate', { candidate }, conversationId, to).catch(() => {});
    });

    // ── Meetings: only the organiser and participants may join the room ──
    socket.on('meeting:join-room', async (meetingId) => {
      try {
        if (!validId(meetingId)) return;
        const ok = await Meeting.exists({ _id: meetingId, $or: [{ participants: userId }, { createdBy: userId }] });
        if (!ok) return;
        socket.data.meetings.add(meetingId);
        socket.join(`meeting_${meetingId}`);
      } catch (err) {
        console.error('meeting:join-room error:', err.message);
      }
    });

    socket.on('meeting:leave-room', (meetingId) => {
      if (!validId(meetingId)) return;
      socket.data.meetings.delete(meetingId);
      socket.leave(`meeting_${meetingId}`);
    });

    socket.on('meeting:participant-joined', ({ meetingId } = {}) => {
      if (!socket.data.meetings.has(meetingId)) return;
      io.to(`meeting_${meetingId}`).emit('meeting:participant-joined', { participantId: userId, timestamp: new Date() });
    });

    socket.on('meeting:participant-left', ({ meetingId } = {}) => {
      if (!socket.data.meetings.has(meetingId)) return;
      io.to(`meeting_${meetingId}`).emit('meeting:participant-left', { participantId: userId, timestamp: new Date() });
    });

    socket.on('disconnect', () => {
      const left = (onlineUsers.get(userId) || 1) - 1;
      if (left > 0) {
        onlineUsers.set(userId, left);
      } else {
        onlineUsers.delete(userId);
        socket.broadcast.emit('user_offline', { userId });
      }
    });
  });
};
