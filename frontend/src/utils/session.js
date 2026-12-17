// src/utils/session.js
// Ends the server session (the HttpOnly cookie is cleared by the server) and
// forgets the in-memory user. Safe to call even if the session already expired.
import API from '../api';
import { clearAuthData } from './auth';
import { socket } from '../socket';

export async function logout() {
  try {
    await API.post('/auth/logout', null, { skipAuthRedirect: true });
  } catch {
    // The session may already be gone; local state is cleared either way.
  }
  try { socket.disconnect(); } catch { /* not connected */ }
  clearAuthData();
}
