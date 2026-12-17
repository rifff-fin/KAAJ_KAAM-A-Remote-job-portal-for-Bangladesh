// src/socket.js
//
// Netlify cannot proxy WebSockets, so the socket connects straight to the
// backend. It can't use the first-party session cookie there, so on every
// (re)connect it fetches a short-lived, single-use ticket from /auth/socket-ticket
// (through the normal cookie-authenticated API) and presents it in the handshake.
// The server derives the user id from that ticket; nothing the browser claims
// about its identity is trusted.
import { io } from 'socket.io-client';
import API from './api';
import { getUser } from './utils/auth';

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  (import.meta.env.DEV
    ? 'http://localhost:8080'
    : 'https://kaaj-kaam-a-remote-job-portal-for.onrender.com');

export const socket = io(SOCKET_URL, {
  autoConnect: false,
  withCredentials: true,
  transports: ['websocket', 'polling'],
  // Function form: runs on every connection attempt, so each one gets a fresh ticket.
  auth: (cb) => {
    API.get('/auth/socket-ticket', { skipAuthRedirect: true })
      .then(({ data }) => cb({ ticket: data.ticket }))
      .catch(() => cb({}));
  },
});

const announceOnline = () => {
  // The server ignores this payload and uses the authenticated id; kept for compatibility.
  const userId = getUser()?.id;
  if (userId) socket.emit('user_online', userId);
};

// 'connect' also fires after every automatic reconnection.
socket.on('connect', announceOnline);

socket.on('connect_error', (error) => {
  console.error('Socket connection error:', error.message);
});
