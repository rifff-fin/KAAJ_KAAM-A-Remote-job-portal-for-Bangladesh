'use strict';
/**
 * Server-side sessions (protection against session hijacking).
 *
 *  - Token: 32 random bytes (256 bits) from the OS CSPRNG, sent only as a cookie
 *    with HttpOnly (no JavaScript access), Secure (HTTPS only, in production),
 *    SameSite=Strict (not sent on cross-site requests) and Path=/. In production
 *    the name has the __Host- prefix, so no subdomain can set or overwrite it.
 *  - Database: only HMAC(sessionKey, token). A stolen database can't be replayed.
 *  - Lifetime: 30 minutes idle, 12 hours absolute (SESSION_IDLE_MINUTES and
 *    SESSION_MAX_MINUTES in .env change them). Requests the page makes on its own
 *    (X-Background: 1) don't count as activity. A fresh token at every login
 *    (no session fixation). Logout, logout-everywhere, password change,
 *    suspension and session-key rotation all revoke server-side.
 *  - CSRF: every state-changing request must carry X-CSRF-Token =
 *    HMAC(sessionKey, "csrf|" + token). An attacker's site can't read it.
 *  - Hijack signal: the session remembers HMAC(User-Agent); a request from the
 *    same token with a different browser revokes the session.
 *  - Sockets: a 60-second single-use ticket (the socket server is on another
 *    origin in production, so it can't see the SameSite=Strict cookie).
 */
const Session = require('../models/Session');
const kms = require('../kms/keyManager');
const { hmacSha256, sha256, timingSafeEqual, random, encoding: { base64UrlEncode } } = require('../crypto');

/** Minutes from .env, or the default when the value is missing, invalid or above the default. */
function minutesFromEnv(name, defaultMinutes) {
  const minutes = Number(process.env[name]);
  const ok = Number.isFinite(minutes) && minutes >= 0.25 && minutes <= defaultMinutes;
  return (ok ? minutes : defaultMinutes) * 60 * 1000;
}

const IDLE_MS = minutesFromEnv('SESSION_IDLE_MINUTES', 30);
const ABSOLUTE_MS = minutesFromEnv('SESSION_MAX_MINUTES', 12 * 60);
const TOUCH_EVERY_MS = Math.min(60 * 1000, IDLE_MS / 12);
const STEP_UP_MS = 10 * 60 * 1000;
const TICKET_TTL_MS = 60 * 1000;

// Fields needed on every request. ip/userAgent (encrypted) are left out so the
// hot path never pays for decryption.
const HOT_FIELDS = 'tokenHash kid user role mfaMethod uaHash createdAt lastSeenAt expiresAt stepUpUntil revokedAt revokedReason';

const isSecureCookie = () => process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true';
const cookieName = () => (isSecureCookie() ? '__Host-kk_sid' : 'kk_sid');

const mac = (key, label, value) => base64UrlEncode(hmacSha256(key, `${label}|${value}`));
const hashToken = (key, token) => mac(key, 'session', token);
const csrfFor = (key, token) => mac(key, 'csrf', token);
const uaHashFor = (key, ua) => mac(key, 'ua', ua || '').slice(0, 22);

function clientIp(req) {
  return String(req.ip || req.socket?.remoteAddress || '').replace(/^::ffff:/, '').slice(0, 64);
}

function userAgentOf(req) {
  return String(req.get?.('user-agent') || req.headers?.['user-agent'] || '').slice(0, 300);
}

function readCookie(req, name) {
  const header = req.headers?.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    if (part.slice(0, i).trim() === name) {
      const value = part.slice(i + 1).trim();
      return /^[A-Za-z0-9_-]{20,100}$/.test(value) ? value : null;
    }
  }
  return null;
}

function cookieOptions() {
  return { httpOnly: true, secure: isSecureCookie(), sameSite: 'strict', path: '/' };
}

function setSessionCookie(res, token) {
  res.cookie(cookieName(), token, { ...cookieOptions(), maxAge: ABSOLUTE_MS });
}

function clearSessionCookie(res) {
  res.clearCookie(cookieName(), cookieOptions());
}

/** New session after a completed login. Returns the raw token (for the cookie) and the CSRF token. */
async function createSession(user, req, { mfaMethod } = {}) {
  const { kid, key } = kms.getActiveHmacKey('session');
  const token = base64UrlEncode(random.randomBytes(32));
  const now = Date.now();
  const ua = userAgentOf(req);
  const session = await Session.create({
    tokenHash: hashToken(key, token),
    kid,
    user: user._id,
    role: user.role,
    mfaMethod,
    uaHash: uaHashFor(key, ua),
    ip: clientIp(req) || undefined,
    userAgent: ua || undefined,
    createdAt: new Date(now),
    lastSeenAt: new Date(now),
    expiresAt: new Date(now + ABSOLUTE_MS)
  });
  return { token, csrfToken: csrfFor(key, token), session };
}

/**
 * Finds the session for this request's cookie.
 * status: 'ok' | 'none' (no cookie) | 'unknown' | 'revoked' | 'expired' | 'idle' | 'hijack'
 */
async function resolveSession(req) {
  const token = readCookie(req, cookieName());
  if (!token) return { status: 'none' };
  for (const { kid, key } of kms.getHmacKeys('session')) {
    const session = await Session.findOne({ tokenHash: hashToken(key, token) }).select(HOT_FIELDS);
    if (!session || session.kid !== kid) continue;
    const now = Date.now();
    if (session.revokedAt) return { status: session.revokedReason === 'idle-timeout' ? 'idle' : 'revoked', session };
    if (session.expiresAt.getTime() <= now) return { status: 'expired', session };
    if (now - session.lastSeenAt.getTime() > IDLE_MS) {
      await revokeSession(session._id, 'idle-timeout');
      return { status: 'idle', session };
    }
    if (session.uaHash && !timingSafeEqual(session.uaHash, uaHashFor(key, userAgentOf(req)))) {
      await revokeSession(session._id, 'user-agent-changed');
      return { status: 'hijack', session };
    }
    return { status: 'ok', session, token, key };
  }
  return { status: 'unknown' };
}

function csrfValid(resolved, headerValue) {
  if (!headerValue || typeof headerValue !== 'string') return false;
  return timingSafeEqual(headerValue, csrfFor(resolved.key, resolved.token));
}

/** Slides the idle window (at most one write per TOUCH_EVERY_MS per session). */
function touch(session) {
  const now = Date.now();
  if (now - session.lastSeenAt.getTime() < TOUCH_EVERY_MS) return;
  session.lastSeenAt = new Date(now);
  Session.updateOne({ _id: session._id }, { $set: { lastSeenAt: session.lastSeenAt } }).catch(() => {});
}

/** True when the page sent this request by itself (polling, live updates), not because of the user. */
const isBackground = (req) => req.get('x-background') === '1';

/** The limits, and how long this session has left if nothing more happens. */
function timeoutInfo(session) {
  const now = Date.now();
  const left = Math.min(session.lastSeenAt.getTime() + IDLE_MS, session.expiresAt.getTime()) - now;
  return { idleMs: IDLE_MS, maxMs: ABSOLUTE_MS, remainingMs: Math.max(0, left) };
}

function disconnectSockets(sessionIds) {
  const io = global.io;
  if (!io) return;
  for (const id of sessionIds) io.in(`session_${id}`).disconnectSockets(true);
}

async function revokeSession(sessionId, reason = 'logout') {
  await Session.updateOne({ _id: sessionId, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: reason } });
  disconnectSockets([String(sessionId)]);
}

/** Revokes every live session of a user, optionally keeping one (e.g. the current one). */
async function revokeAllForUser(userId, { exceptSessionId = null, reason = 'logout-all' } = {}) {
  const filter = { user: userId, revokedAt: null, expiresAt: { $gt: new Date() } };
  if (exceptSessionId) filter._id = { $ne: exceptSessionId };
  const live = await Session.find(filter).select('_id').lean();
  if (!live.length) return 0;
  await Session.updateMany({ _id: { $in: live.map((s) => s._id) } }, { $set: { revokedAt: new Date(), revokedReason: reason } });
  disconnectSockets(live.map((s) => String(s._id)));
  return live.length;
}

async function listSessions(userId, currentSessionId) {
  const now = new Date();
  const sessions = await Session.find({ user: userId, revokedAt: null, expiresAt: { $gt: now } })
    .select('createdAt lastSeenAt expiresAt ip userAgent mfaMethod')
    .sort({ lastSeenAt: -1 });
  return sessions
    .filter((s) => now - s.lastSeenAt <= IDLE_MS)
    .map((s) => ({
      id: String(s._id),
      current: String(s._id) === String(currentSessionId),
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
      expiresAt: s.expiresAt,
      ip: s.ip || null,
      userAgent: s.userAgent || null,
      mfaMethod: s.mfaMethod || null
    }));
}

async function markSteppedUp(sessionId) {
  const until = new Date(Date.now() + STEP_UP_MS);
  await Session.updateOne({ _id: sessionId }, { $set: { stepUpUntil: until } });
  return until;
}

/* ── Socket tickets (in memory: single server instance) ───────── */

const tickets = new Map(); // sha256(ticket) -> { userId, sessionId, expiresAt }

function issueSocketTicket(session) {
  const ticket = base64UrlEncode(random.randomBytes(32));
  const now = Date.now();
  for (const [k, v] of tickets) if (v.expiresAt <= now) tickets.delete(k); // sweep
  tickets.set(base64UrlEncode(sha256(ticket)), {
    userId: String(session.user), sessionId: String(session._id), expiresAt: now + TICKET_TTL_MS
  });
  return { ticket, expiresIn: TICKET_TTL_MS / 1000 };
}

/** Single use: the ticket is deleted on first presentation. Re-checks the session. */
async function redeemSocketTicket(ticket) {
  if (typeof ticket !== 'string' || ticket.length > 100) return null;
  const key = base64UrlEncode(sha256(ticket));
  const entry = tickets.get(key);
  tickets.delete(key);
  if (!entry || entry.expiresAt <= Date.now()) return null;
  const session = await Session.findById(entry.sessionId).select('revokedAt expiresAt user role').lean();
  if (!session || session.revokedAt || session.expiresAt <= new Date()) return null;
  return { userId: entry.userId, sessionId: entry.sessionId, role: session.role };
}

module.exports = {
  IDLE_MS, ABSOLUTE_MS, STEP_UP_MS,
  cookieName, clientIp, userAgentOf, readCookie,
  setSessionCookie, clearSessionCookie,
  createSession, resolveSession, csrfValid, csrfFor, touch, isBackground, timeoutInfo,
  revokeSession, revokeAllForUser, listSessions, markSteppedUp,
  issueSocketTicket, redeemSocketTicket
};
