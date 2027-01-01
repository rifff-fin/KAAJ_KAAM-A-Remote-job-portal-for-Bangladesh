// backend/middleware/auth.js
//
// Authentication (server-side session cookie + CSRF token), authorisation (RBAC)
// and step-up checks. `protect` and `optionalAuth` keep their old names so every
// existing route keeps working; req.user is still { id, role } (plus sessionId).
const User = require('../models/User');
const sessions = require('../security/sessions');
const { can } = require('../security/permissions');
const { audit } = require('../security/audit');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const idleMinutes = sessions.IDLE_MS / 60000;

const STATUS_MESSAGES = {
  none: 'Please sign in to continue',
  unknown: 'Your session has ended. Please sign in again',
  revoked: 'Your session has ended. Please sign in again',
  expired: 'Your session has expired. Please sign in again',
  idle: `You were signed out after ${idleMinutes} minute${idleMinutes === 1 ? '' : 's'} of inactivity`,
  hijack: 'For your security this session was ended. Please sign in again'
};

/**
 * Resolves the session and account. Returns { ok: true } after setting req.user,
 * or { ok: false, status, body } describing the failure.
 */
async function authenticate(req, res) {
  const resolved = await sessions.resolveSession(req);
  if (resolved.status !== 'ok') {
    if (resolved.status !== 'none') sessions.clearSessionCookie(res);
    if (resolved.status === 'hijack') {
      audit(req, 'session.hijack_suspected', {
        actor: resolved.session.user, actorRole: resolved.session.role,
        targetType: 'session', targetId: resolved.session._id, outcome: 'failure'
      });
    }
    return {
      ok: false,
      status: 401,
      body: {
        code: resolved.status === 'none' ? 'UNAUTHENTICATED' : 'SESSION_EXPIRED',
        message: STATUS_MESSAGES[resolved.status],
        ...(['idle', 'expired'].includes(resolved.status) ? { reason: resolved.status } : {})
      }
    };
  }

  if (!SAFE_METHODS.has(req.method) && !sessions.csrfValid(resolved, req.get('x-csrf-token'))) {
    audit(req, 'csrf.rejected', {
      actor: resolved.session.user, actorRole: resolved.session.role,
      outcome: 'failure', details: { method: req.method, path: req.originalUrl.split('?')[0] }
    });
    return { ok: false, status: 403, body: { code: 'CSRF_INVALID', message: 'Security token missing or invalid. Refresh the page and try again.' } };
  }

  // Role and account state come from the user record (plain fields only: no decryption).
  const user = await User.findById(resolved.session.user).select('role isSuspended isActive').lean();
  if (!user || user.isSuspended || user.isActive === false) {
    await sessions.revokeSession(resolved.session._id, user ? 'account-disabled' : 'account-deleted');
    sessions.clearSessionCookie(res);
    return { ok: false, status: 401, body: { code: 'SESSION_EXPIRED', message: 'This account is not active' } };
  }

  req.user = { id: String(user._id), role: user.role, sessionId: String(resolved.session._id) };
  req.authSession = resolved.session;
  req.authToken = resolved.token;
  req.authKey = resolved.key;
  if (!sessions.isBackground(req)) sessions.touch(resolved.session);
  return { ok: true };
}

/** Requires a valid session (and a CSRF token on state-changing requests). */
const protect = async (req, res, next) => {
  try {
    const result = await authenticate(req, res);
    if (!result.ok) return res.status(result.status).json(result.body);
    return next();
  } catch (err) {
    return next(err);
  }
};

/** Sets req.user when a valid session is present; otherwise continues anonymously. */
const optionalAuth = async (req, res, next) => {
  try {
    if (!sessions.readCookie(req, sessions.cookieName())) {
      req.user = null;
      return next();
    }
    const result = await authenticate(req, res);
    if (!result.ok) req.user = null;
    return next();
  } catch (err) {
    return next(err);
  }
};

/** RBAC: the signed-in user's role must grant every listed permission. Use after protect. */
const authorize = (...permissions) => (req, res, next) => {
  const role = req.user && req.user.role;
  const missing = permissions.find((p) => !can(role, p));
  if (!missing) return next();
  audit(req, 'rbac.denied', { outcome: 'failure', details: { permission: missing, path: req.originalUrl.split('?')[0] } });
  return res.status(403).json({ code: 'FORBIDDEN', message: 'You do not have permission to do this' });
};

/** Sensitive actions need a second factor within the last 10 minutes. Use after protect. */
const requireStepUp = (req, res, next) => {
  const until = req.authSession && req.authSession.stepUpUntil;
  if (until && until.getTime() > Date.now()) return next();
  return res.status(403).json({ code: 'STEP_UP_REQUIRED', message: 'Please confirm it is you with your verification code' });
};

/** The account must use an authenticator app (stronger than email codes). Use after protect. */
const requireTotp = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select('twoFactor.method').lean();
    if (user && user.twoFactor && user.twoFactor.method === 'totp') return next();
    return res.status(403).json({ code: 'TOTP_REQUIRED', message: 'Turn on an authenticator app in Security settings to do this' });
  } catch (err) {
    return next(err);
  }
};

module.exports = { protect, optionalAuth, authorize, requireStepUp, requireTotp, authenticate };
