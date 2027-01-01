// src/utils/auth.js
//
// In-memory auth store (CSE447 Phase 10).
//
// The session itself lives in an HttpOnly cookie that page scripts cannot read,
// so an XSS bug cannot steal it. This module only keeps, in memory:
//   - the signed-in user's display data (id, name, role, avatar, ...)
//   - the CSRF token the server returned with the session
//   - how long the session lasts when idle (for SessionTimeout)
// Nothing is written to web storage or JS-readable cookies. On a page reload the
// AuthProvider calls GET /api/auth/me to fill this store again before any page
// renders, so getUser() is synchronous and already correct on first render.

export const AUTH_CHANGE_EVENT = 'authStateChange';

let currentUser = null;
let csrfToken = null;
let sessionTimeout = null;

const normalize = (user) => {
  if (!user) return null;
  const id = user.id || user._id;
  return { ...user, id, _id: user._id || id };
};

const notify = () => window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));

/** Called after a successful login/2FA or /auth/me. */
export const setAuthData = (user, csrf, timeout) => {
  currentUser = normalize(user);
  if (csrf !== undefined) csrfToken = csrf || null;
  if (timeout) sessionTimeout = timeout;
  notify();
};

/** Replace the cached user after a profile change (keeps the CSRF token). */
export const updateStoredUser = (user) => {
  currentUser = normalize(user);
  notify();
};

/** Forget everything locally. The server session is ended by POST /auth/logout. */
export const clearAuthData = () => {
  currentUser = null;
  csrfToken = null;
  sessionTimeout = null;
  notify();
};

export const getUser = () => currentUser;

export const getCsrfToken = () => csrfToken;

/** { idleMs, maxMs, remainingMs } as last reported by the server, or null. */
export const getSessionTimeout = () => sessionTimeout;

export const isAuthenticated = () => currentUser !== null;
