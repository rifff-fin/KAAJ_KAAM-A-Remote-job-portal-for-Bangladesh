// backend/controllers/chatController.js
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const User = require('../models/User');
const Order = require('../models/Order');
const { toSafeString, toInt, isValidId, invalidId, sendServerError } = require('../utils/queryHelpers');

// Users shown in a conversation: public fields only (no email/phone). Anyone can
// open a conversation with anyone, so contact details are never exposed here.
const PARTICIPANT_FIELDS = 'name profile.avatar profile.bio profile.location profile.skills rating';

/** True if `userId` is one of the conversation's participants (populated or not). */
const isParticipant = (conversation, userId) =>
  conversation.participants.some((p) => String((p && p._id) || p) === String(userId));

/**
 * Updates the conversation preview. lastMessage.text is encrypted, so it must be
 * written through save() (a findByIdAndUpdate would be refused by the plugin).
 */
async function setLastMessage(conversation, text, senderId) {
  conversation.set('lastMessage.text', text);
  conversation.set('lastMessage.sender', senderId);
  conversation.set('lastMessage.timestamp', new Date());
  conversation.updatedAt = new Date();
  await conversation.save();
}

// ────── Get or Create Conversation ──────
const getOrCreateConversation = async (req, res) => {
  try {
    const participantId = toSafeString(req.body.participantId);
    const { orderId, gigId, jobId } = req.body;
    const userId = req.user.id;

    // Validate participants
    if (!participantId) {
      return res.status(400).json({ message: 'Participant ID required' });
    }
    if (!isValidId(participantId)) return invalidId(res, 'participant id');
    for (const [name, value] of Object.entries({ orderId, gigId, jobId })) {
      if (value !== undefined && value !== null && value !== '' && !isValidId(value)) return invalidId(res, name);
    }

    // Check if user is trying to message themselves
    if (userId === participantId) {
      return res.status(400).json({ message: 'Cannot create conversation with yourself' });
    }

    // Verify participant exists
    const participant = await User.findById(participantId).select('_id');
    if (!participant) {
      return res.status(404).json({ message: 'Participant not found' });
    }

    // Check if conversation already exists (regardless of order/gig/job)
    let conversation = await Conversation.findOne({
      participants: { $all: [userId, participantId] }
    }).populate('participants', PARTICIPANT_FIELDS);

    if (!conversation) {
      // Create new conversation
      conversation = await Conversation.create({
        participants: [userId, participantId],
        ...(orderId && { orderId }),
        ...(gigId && { gigId }),
        ...(jobId && { jobId })
      });

      conversation = await conversation.populate('participants', PARTICIPANT_FIELDS);
    }

    res.json(conversation);
  } catch (err) {
    return sendServerError(res, err, 'Error in getOrCreateConversation');
  }
};

// ────── Get All Conversations for User ──────
const getConversations = async (req, res) => {
  try {
    const userId = req.user.id;
    const limit = toInt(req.query.limit, { def: 20, min: 1, max: 100 });
    const skip = toInt(req.query.skip, { def: 0, min: 0, max: 100000 });

    const conversations = await Conversation.find({
      participants: userId,
      isActive: true
    })
      .populate('participants', PARTICIPANT_FIELDS)
      .populate('lastMessage.sender', 'name profile.avatar')
      .sort({ updatedAt: -1 })
      .limit(limit)
      .skip(skip);

    const total = await Conversation.countDocuments({
      participants: userId,
      isActive: true
    });

    res.json({
      conversations,
      total,
      hasMore: skip + limit < total
    });
  } catch (err) {
    return sendServerError(res, err, 'Error in getConversations');
  }
};

// ────── Get Single Conversation by ID ──────
const getConversationById = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const userId = req.user.id;
    if (!isValidId(conversationId)) return invalidId(res, 'conversation id');

    const conversation = await Conversation.findById(conversationId)
      .populate('participants', PARTICIPANT_FIELDS)
      .populate('lastMessage.sender', 'name profile.avatar');

    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    // Verify user is participant
    if (!isParticipant(conversation, userId)) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    res.json(conversation);
  } catch (err) {
    return sendServerError(res, err, 'Error in getConversationById');
  }
};

// ────── Get Messages in Conversation ──────
const getMessages = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const limit = toInt(req.query.limit, { def: 50, min: 1, max: 200 });
    const skip = toInt(req.query.skip, { def: 0, min: 0, max: 1000000 });
    const userId = req.user.id;
    if (!isValidId(conversationId)) return invalidId(res, 'conversation id');

    // Verify user is participant
    const conversation = await Conversation.findById(conversationId);
    if (!conversation || !isParticipant(conversation, userId)) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const messages = await Message.find({ conversationId })
      .populate('sender', 'name profile.avatar')
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skip);

    const total = await Message.countDocuments({ conversationId });

    // Mark messages as read (readBy is not encrypted: atomic update is fine)
    await Message.updateMany(
      {
        conversationId,
        'readBy.userId': { $ne: userId }
      },
      {
        $push: {
          readBy: {
            userId,
            readAt: new Date()
          }
        }
      }
    );

    res.json({
      messages: messages.reverse(),
      total,
      hasMore: skip + limit < total
    });
  } catch (err) {
    return sendServerError(res, err, 'Error in getMessages');
  }
};

// ────── Send Message ──────
const sendMessage = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const text = toSafeString(req.body.text, 10000);
    const userId = req.user.id;
    if (!isValidId(conversationId)) return invalidId(res, 'conversation id');
    
    // Handle file attachments
    let attachments = [];
    if (req.files && req.files.length > 0) {
      const cloudinary = require('../config/cloudinary');
      const fs = require('fs');
      
      for (const file of req.files) {
        try {
          // Determine resource type and file type
          let resourceType = 'raw';
          let fileType = 'file';
          
          if (file.mimetype.startsWith('image/')) {
            resourceType = 'image';
            fileType = 'image';
          } else if (file.mimetype.startsWith('video/')) {
            resourceType = 'video';
            fileType = 'video';
          } else if (file.mimetype === 'application/pdf') {
            fileType = 'pdf';
          } else if (file.mimetype.includes('word') || file.originalname.match(/\.(doc|docx)$/i)) {
            fileType = 'doc';
          } else if (file.mimetype.includes('powerpoint') || file.originalname.match(/\.(ppt|pptx)$/i)) {
            fileType = 'ppt';
          } else if (file.mimetype.includes('excel') || file.mimetype.includes('spreadsheet') || file.originalname.match(/\.(xls|xlsx)$/i)) {
            fileType = 'xls';
          } else if (file.mimetype === 'text/plain' || file.originalname.match(/\.txt$/i)) {
            fileType = 'txt';
          } else if (file.mimetype === 'text/csv' || file.originalname.match(/\.csv$/i)) {
            fileType = 'csv';
          } else if (file.mimetype.includes('zip') || file.mimetype.includes('rar')) {
            fileType = 'zip';
          }
          
          const result = await cloudinary.uploader.upload(file.path, {
            folder: 'kaaj-kaam/chat-attachments',
            resource_type: resourceType
          });
          
          attachments.push({
            url: result.secure_url,
            type: fileType,
            name: file.originalname,
            size: file.size
          });
          
          // Delete local file
          fs.unlink(file.path, () => {});
        } catch (uploadErr) {
          console.error('Error uploading file:', uploadErr);
        }
      }
    }

    // Trim text and check if we have content
    const trimmedText = text.trim();
    
    if (!trimmedText && attachments.length === 0) {
      return res.status(400).json({ message: 'Message text or attachments required' });
    }

    // Verify user is participant
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }
    
    if (!isParticipant(conversation, userId)) {
      return res.status(403).json({ message: 'Unauthorized - You are not a participant in this conversation' });
    }

    // Create message - only include text if it's not empty
    const messageData = {
      conversationId,
      sender: userId,
      attachments: attachments.length > 0 ? attachments : []
    };
    
    // Add text only if it exists and is not empty
    if (trimmedText) {
      messageData.text = trimmedText;
    } else if (attachments.length > 0) {
      // If we have attachments but no text, provide a default message
      messageData.text = '';
    }

    const message = await Message.create(messageData);

    // Update conversation - use appropriate text for last message
    const lastMessageText = trimmedText || (attachments.length > 0 ? '📎 Attachment' : '');
    
    await setLastMessage(conversation, lastMessageText, userId);

    // Populate sender info
    await message.populate('sender', 'name profile.avatar');

    // Emit to all participants in conversation via socket
    const io = req.app.get('io');
    if (io) {
      const messageData = {
        _id: message._id,
        conversationId,
        sender: message.sender,
        text: message.text || '',
        attachments: message.attachments || [],
        createdAt: message.createdAt
      };

      // Emit ONLY to conversation room (not personal room to avoid duplicates)
      // Users who are in the conversation will receive it here
      io.to(`conversation_${conversationId}`).emit('receive_message', messageData);

      // Get other participant for notifications
      const otherParticipant = conversation.participants.find(
        p => p.toString() !== userId
      );

      if (otherParticipant) {
        // Only send notification event (not the message itself) to personal room
        // This is for notification badges/sounds, not for displaying the message
        try {
          const Notification = require('../models/Notification');
          const notificationMessage = trimmedText 
            ? `You have a new message: "${trimmedText.substring(0, 50)}..."` 
            : attachments.length > 0 
              ? `You have a new message with ${attachments.length} attachment(s)`
              : 'You have a new message';
          
          await Notification.create({
            recipient: otherParticipant,
            type: 'new_message',
            title: 'New message',
            message: notificationMessage,
            relatedId: conversationId,
            relatedModel: 'Conversation'
          });

          // Emit notification event to personal room for notification badge
          io.to(`user_${otherParticipant}`).emit('new_notification', {
            type: 'new_message',
            conversationId,
            message: notificationMessage
          });
        } catch (notifErr) {
          console.error('Error creating notification:', notifErr);
          // Don't fail the message send if notification fails
        }
      }
    }

    res.status(201).json(message);
  } catch (err) {
    return sendServerError(res, err, 'Error in sendMessage');
  }
};

// ────── Mark Messages as Read ──────
const markAsRead = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const userId = req.user.id;
    if (!isValidId(conversationId)) return invalidId(res, 'conversation id');

    // Only participants may mark a conversation's messages as read
    const conversation = await Conversation.findById(conversationId).select('participants');
    if (!conversation || !isParticipant(conversation, userId)) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    // readBy is not encrypted: atomic update is fine
    await Message.updateMany(
      {
        conversationId,
        'readBy.userId': { $ne: userId }
      },
      {
        $push: {
          readBy: {
            userId,
            readAt: new Date()
          }
        }
      }
    );

    res.json({ message: 'Messages marked as read' });
  } catch (err) {
    return sendServerError(res, err, 'Error in markAsRead');
  }
};

// ────── Delete Conversation ──────
const deleteConversation = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const userId = req.user.id;
    if (!isValidId(conversationId)) return invalidId(res, 'conversation id');

    const conversation = await Conversation.findById(conversationId);
    if (!conversation || !isParticipant(conversation, userId)) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    // Soft delete (isActive is a plain field: atomic update is fine)
    await Conversation.findByIdAndUpdate(conversationId, { isActive: false });

    res.json({ message: 'Conversation deleted' });
  } catch (err) {
    return sendServerError(res, err, 'Error in deleteConversation');
  }
};

// ────── Get Unread Count ──────
const getUnreadCount = async (req, res) => {
  try {
    const userId = req.user.id;

    // Only messages from other people in the user's own conversations
    const conversationIds = await Conversation.find({ participants: userId }).distinct('_id');
    const unreadCount = await Message.countDocuments({
      conversationId: { $in: conversationIds },
      sender: { $ne: userId },
      'readBy.userId': { $ne: userId }
    });

    res.json({ unreadCount });
  } catch (err) {
    return sendServerError(res, err, 'Error in getUnreadCount');
  }
};

// ────── Save Call Record ──────
const saveCallRecord = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const callType = toSafeString(req.body.callType, 20);
    const status = toSafeString(req.body.status, 20);
    const duration = toInt(req.body.duration, { def: 0, min: 0, max: 7 * 24 * 3600 });
    const userId = req.user.id;
    if (!isValidId(conversationId)) return invalidId(res, 'conversation id');

    // Verify user is participant
    const conversation = await Conversation.findById(conversationId);
    if (!conversation || !isParticipant(conversation, userId)) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    // Create call record message
    const message = await Message.create({
      conversationId,
      sender: userId,
      text: '', // Empty text for call messages
      messageType: 'call',
      callInfo: {
        callType,
        duration,
        status,
        initiatedBy: userId
      }
    });

    // Update conversation preview (encrypted field → save())
    await setLastMessage(conversation, `${callType === 'video' ? 'Video' : 'Voice'} call`, userId);

    // Populate sender info
    await message.populate('sender', 'name profile.avatar');

    // Emit to conversation via socket
    const io = req.app.get('io');
    if (io) {
      io.to(`conversation_${conversationId}`).emit('receive_message', {
        _id: message._id,
        conversationId,
        sender: message.sender,
        messageType: 'call',
        callInfo: message.callInfo,
        createdAt: message.createdAt
      });
    }

    res.status(201).json(message);
  } catch (err) {
    return sendServerError(res, err, 'Error in saveCallRecord');
  }
};

module.exports = {
  getOrCreateConversation,
  getConversations,
  getConversationById,
  getMessages,
  sendMessage,
  saveCallRecord,
  markAsRead,
  deleteConversation,
  getUnreadCount
};
