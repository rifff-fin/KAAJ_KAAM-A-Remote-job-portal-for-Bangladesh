// backend/controllers/authController.js
//
// Sign-up, login with two-step verification, sessions, authenticator-app (TOTP)
// enrolment, step-up re-authentication and password changes. See
// CSE447_SECURITY_EXPLAINED.md for the reasoning behind each step.
const fs = require('fs');
const User = require('../models/User');
const AuthChallenge = require('../models/AuthChallenge');
const cloudinary = require('../config/cloudinary');
const { verifyTurnstileToken } = require('../utils/turnstileVerify');
const { sendEmail, isEmailConfigured } = require('../services/emailService');
const { hashPassword, verifyPassword, needsRehash, burnTime, validatePasswordPolicy } = require('../security/passwords');
const { normalizeEmail, emailIndexCandidates } = require('../security/blindIndex');
const otp = require('../security/otp');
const totp = require('../security/totp');
const sessions = require('../security/sessions');
const { audit } = require('../security/audit');
const { sha256, random, encoding: { base64UrlEncode } } = require('../crypto');

const MAX_FAILED_LOGINS = 5;
const LOCK_MS = 15 * 60 * 1000;
const MAX_RESENDS = 3;
const GENERIC_LOGIN_ERROR = 'Invalid email or password';
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;
const BD_PHONE_RE = /^\+?8801[3-9]\d{8}$/;

const str = (v) => (typeof v === 'string' ? v : '');
const demoCodes = () => process.env.DEMO_SHOW_OTP === 'true';
const challengeRef = (challengeId) => base64UrlEncode(sha256(String(challengeId)));

function publicUser(user) {
  return {
    id: String(user._id),
    _id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    isVerified: Boolean(user.isVerified),
    profile: { name: user.profile?.name || user.name, avatar: user.profile?.avatar || null },
    twoFactor: { method: user.twoFactor?.method || 'email' }
  };
}

function serverError(res, label, err) {
  console.error(`${label}:`, err);
  return res.status(500).json({ message: 'Server error' });
}

async function checkTurnstile(req) {
  const result = await verifyTurnstileToken(str(req.body.turnstileToken), sessions.clientIp(req));
  return result.success ? null : (result.message || 'Security verification failed');
}

/* ── Lockout bookkeeping for emails that have no account ───────────
   Unknown emails lock exactly like real ones, so "Account locked" doesn't
   reveal which emails are registered. Kept in memory only. */
const ghostFailures = new Map();

function ghostLockedFor(key) {
  const g = ghostFailures.get(key);
  return g && g.lockedUntil > Date.now() ? g.lockedUntil - Date.now() : 0;
}

function ghostFail(key) {
  const g = ghostFailures.get(key) || { count: 0, lockedUntil: 0 };
  g.count += 1;
  if (g.count >= MAX_FAILED_LOGINS) {
    g.count = 0;
    g.lockedUntil = Date.now() + LOCK_MS;
  }
  ghostFailures.set(key, g);
  if (ghostFailures.size > 10000) ghostFailures.delete(ghostFailures.keys().next().value);
}

const lockedResponse = (res, ms) => res.status(423).json({
  code: 'ACCOUNT_LOCKED',
  message: 'Too many failed attempts. Try again later.',
  retryAfter: Math.ceil(ms / 1000)
});

/* ── Challenges (the second step) ───────────────────────────────── */

async function deliverCode(user, code, purpose) {
  const sent = await sendEmail(user.email, 'security_code', {
    name: user.name, code, purpose, minutes: Math.round(otp.OTP_TTL_MS / 60000)
  });
  if (!sent && process.env.NODE_ENV !== 'production' && !isEmailConfigured()) {
    // Development without SMTP: print the code to the server console only.
    console.log(`[dev] ${purpose} code for user ${user._id}: ${code}`);
  }
}

/** Creates a challenge; for email it also generates and sends the code. */
async function startChallenge(user, purpose, method, extra = {}) {
  const challengeId = base64UrlEncode(random.randomBytes(24));
  const lookup = challengeRef(challengeId);
  const now = Date.now();
  const doc = {
    lookup, user: user._id, purpose, method,
    maxAttempts: otp.MAX_ATTEMPTS,
    expiresAt: new Date(now + otp.OTP_TTL_MS),
    ...extra
  };
  let code = null;
  if (method === 'email') {
    code = otp.generateOtp();
    const { kid, hash } = otp.hashOtp(lookup, code);
    Object.assign(doc, { codeHash: hash, codeKid: kid, resendAvailableAt: new Date(now + otp.RESEND_COOLDOWN_MS) });
  }
  await AuthChallenge.create(doc);
  if (code) await deliverCode(user, code, purpose);
  const body = { mfaRequired: true, challengeId, method };
  if (method === 'email') body.destination = otp.maskEmail(user.email);
  if (code && demoCodes()) body.devCode = code;
  return body;
}

/**
 * Checks a code for the user's method: email OTP, TOTP, or a TOTP backup code.
 * `user` must include +twoFactor.totpSecret +twoFactor.totpLastStep +twoFactor.backupCodes.
 * Returns { ok, via } and updates replay state / consumes backup codes on success.
 */
async function checkSecondFactor(user, code, challenge) {
  const clean = str(code).trim();
  if (challenge && challenge.method === 'email') {
    return { ok: otp.verifyOtp(challenge.lookup, clean, { kid: challenge.codeKid, hash: challenge.codeHash }), via: 'email' };
  }
  const tf = user.twoFactor || {};
  if (!/^\d{6}$/.test(clean)) { // not a 6-digit TOTP code, so try it as a backup code (xxxx-xxxx)
    const index = totp.matchBackupCode(clean, tf.backupCodes || []);
    if (index === -1) return { ok: false, via: 'backup-code' };
    user.twoFactor.backupCodes.splice(index, 1);
    await user.save();
    return { ok: true, via: 'backup-code' };
  }
  if (!tf.totpSecret) return { ok: false, via: 'totp' };
  const step = totp.verifyTotp(tf.totpSecret, clean, { lastStep: tf.totpLastStep || 0 });
  if (step === null) return { ok: false, via: 'totp' };
  user.twoFactor.totpLastStep = step;
  await user.save();
  return { ok: true, via: 'totp' };
}

const SECOND_FACTOR_FIELDS = '+twoFactor.totpSecret +twoFactor.totpLastStep +twoFactor.backupCodes';

/* ── Sign-up ────────────────────────────────────────────────────── */

const signup = async (req, res) => {
  try {
    const name = str(req.body.name).trim();
    const email = normalizeEmail(str(req.body.email));
    const password = str(req.body.password);
    const role = str(req.body.role);
    const phone = str(req.body.phone).replace(/[\s-]/g, '');

    const errors = {};
    if (name.length < 2 || name.length > 80) errors.name = 'Name must be 2–80 characters';
    if (!EMAIL_RE.test(email) || email.length > 254) errors.email = 'Enter a valid email address';
    if (!['buyer', 'seller'].includes(role)) errors.role = 'Choose client or freelancer';
    if (phone && !BD_PHONE_RE.test(phone)) errors.phone = 'Use a Bangladeshi mobile number, e.g. +8801712345678';
    const policyError = validatePasswordPolicy(password, { email, name });
    if (policyError) errors.password = policyError;
    if (Object.keys(errors).length) {
      return res.status(400).json({ message: Object.values(errors)[0], errors });
    }

    const turnstileError = await checkTurnstile(req);
    if (turnstileError) return res.status(400).json({ message: turnstileError });

    if (await User.exists({ emailIndex: { $in: emailIndexCandidates(email) } })) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }

    const user = new User({ name, email, password: hashPassword(password), role, isVerified: false });
    if (phone) user.set('profile.phone', phone.startsWith('+') ? phone : `+${phone}`);
    try {
      await user.save();
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ message: 'An account with this email already exists' });
      throw err;
    }
    audit(req, 'auth.signup', { actor: user._id, actorRole: user.role, targetType: 'user', targetId: user._id });

    const body = await startChallenge(user, 'signup', 'email');
    return res.status(201).json(body);
  } catch (err) {
    return serverError(res, 'Signup error', err);
  }
};

/* ── Login, step 1: password ───────────────────────────────────── */

const login = async (req, res) => {
  try {
    const email = normalizeEmail(str(req.body.email));
    const password = str(req.body.password);
    if (!email || !password || password.length > 256) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const turnstileError = await checkTurnstile(req);
    if (turnstileError) return res.status(400).json({ message: turnstileError });

    const candidates = emailIndexCandidates(email);
    const user = await User.findOne({ emailIndex: { $in: candidates } })
      .select('+password +failedLogins +lockedUntil name email role isSuspended isActive isVerified twoFactor.method');

    if (!user) {
      const lockedMs = ghostLockedFor(candidates[0]);
      if (lockedMs) return lockedResponse(res, lockedMs);
      burnTime(password); // same cost as a real password check
      ghostFail(candidates[0]);
      audit(req, 'auth.login', { outcome: 'failure', details: { reason: 'unknown-account' }, actor: null, actorRole: null });
      const nowLocked = ghostLockedFor(candidates[0]);
      if (nowLocked) return lockedResponse(res, nowLocked); // same moment a real account locks
      return res.status(401).json({ message: GENERIC_LOGIN_ERROR });
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      audit(req, 'auth.login', { actor: user._id, actorRole: user.role, outcome: 'failure', details: { reason: 'locked' } });
      return lockedResponse(res, user.lockedUntil.getTime() - Date.now());
    }

    if (!verifyPassword(password, user.password)) {
      const failed = (user.failedLogins || 0) + 1;
      const update = failed >= MAX_FAILED_LOGINS
        ? { $set: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) } }
        : { $set: { failedLogins: failed } };
      await User.updateOne({ _id: user._id }, update);
      audit(req, 'auth.login', {
        actor: user._id, actorRole: user.role, outcome: 'failure',
        details: { reason: 'bad-password', locked: failed >= MAX_FAILED_LOGINS }
      });
      if (failed >= MAX_FAILED_LOGINS) return lockedResponse(res, LOCK_MS);
      return res.status(401).json({ message: GENERIC_LOGIN_ERROR });
    }

    // Only someone who knows the password learns the account is suspended.
    if (user.isSuspended || user.isActive === false) {
      audit(req, 'auth.login', { actor: user._id, actorRole: user.role, outcome: 'failure', details: { reason: 'suspended' } });
      return res.status(403).json({ code: 'ACCOUNT_SUSPENDED', message: 'This account has been suspended. Contact support.' });
    }

    const set = { failedLogins: 0 };
    if (needsRehash(user.password)) set.password = hashPassword(password); // e.g. iteration count raised
    await User.updateOne({ _id: user._id }, { $set: set, $unset: { lockedUntil: 1 } });

    const method = user.twoFactor?.method === 'totp' ? 'totp' : 'email';
    const body = await startChallenge(user, 'login', method);
    return res.json(body);
  } catch (err) {
    return serverError(res, 'Login error', err);
  }
};

/* ── Login, step 2: the code ───────────────────────────────────── */

const verifyTwoFactor = async (req, res) => {
  try {
    const challengeId = str(req.body.challengeId);
    const code = str(req.body.code);
    const expired = () => res.status(410).json({ code: 'CHALLENGE_EXPIRED', message: 'This code has expired. Please sign in again.' });
    if (!challengeId || !code) return res.status(400).json({ code: 'INVALID_CODE', message: 'Enter the code' });

    const lookup = challengeRef(challengeId);
    // Count the attempt first (atomically), so parallel guesses can't exceed the limit.
    const challenge = await AuthChallenge.findOneAndUpdate(
      {
        lookup, purpose: { $in: ['login', 'signup'] }, consumedAt: null,
        expiresAt: { $gt: new Date() }, $expr: { $lt: ['$attempts', '$maxAttempts'] }
      },
      { $inc: { attempts: 1 } },
      { new: true }
    );
    if (!challenge) return expired();

    const user = await User.findById(challenge.user).select(`${SECOND_FACTOR_FIELDS} +lockedUntil`);
    if (!user || user.isSuspended || user.isActive === false) return expired();

    const result = await checkSecondFactor(user, code, challenge);
    if (!result.ok) {
      const attemptsLeft = challenge.maxAttempts - challenge.attempts;
      audit(req, 'auth.2fa', {
        actor: user._id, actorRole: user.role, outcome: 'failure',
        details: { purpose: challenge.purpose, method: result.via, attemptsLeft }
      });
      if (attemptsLeft <= 0) return expired();
      return res.status(400).json({ code: 'INVALID_CODE', message: 'That code is not correct', attemptsLeft });
    }

    // Single use: only one request can flip consumedAt.
    const consumed = await AuthChallenge.updateOne({ _id: challenge._id, consumedAt: null }, { $set: { consumedAt: new Date() } });
    if (consumed.modifiedCount !== 1) return expired();

    const set = { lastLogin: new Date() };
    if (challenge.purpose === 'signup' || challenge.method === 'email') set.isVerified = true;
    await User.updateOne({ _id: user._id }, { $set: set });
    user.isVerified = user.isVerified || Boolean(set.isVerified);

    const { token, csrfToken, session } = await sessions.createSession(user, req, { mfaMethod: result.via });
    sessions.setSessionCookie(res, token);
    audit(req, challenge.purpose === 'signup' ? 'auth.signup_verified' : 'auth.login', {
      actor: user._id, actorRole: user.role, targetType: 'session', targetId: session._id,
      details: { method: result.via }
    });
    return res.json({ user: publicUser(user), csrfToken, sessionTimeout: sessions.timeoutInfo(session) });
  } catch (err) {
    return serverError(res, '2FA verify error', err);
  }
};

const resendCode = async (req, res) => {
  try {
    const lookup = challengeRef(str(req.body.challengeId));
    const challenge = await AuthChallenge.findOne({
      lookup, method: 'email', consumedAt: null, expiresAt: { $gt: new Date() }
    });
    if (!challenge) return res.status(410).json({ code: 'CHALLENGE_EXPIRED', message: 'This code has expired. Please sign in again.' });
    const now = Date.now();
    if (challenge.resendCount >= MAX_RESENDS) {
      return res.status(429).json({ message: 'Too many codes requested. Please sign in again.' });
    }
    if (challenge.resendAvailableAt && challenge.resendAvailableAt.getTime() > now) {
      return res.status(429).json({ message: 'Please wait before requesting another code', retryAfter: Math.ceil((challenge.resendAvailableAt.getTime() - now) / 1000) });
    }
    const user = await User.findById(challenge.user).select('name email');
    if (!user) return res.status(410).json({ code: 'CHALLENGE_EXPIRED', message: 'This code has expired. Please sign in again.' });

    const code = otp.generateOtp();
    const { kid, hash } = otp.hashOtp(lookup, code);
    await AuthChallenge.updateOne({ _id: challenge._id }, {
      $set: { codeHash: hash, codeKid: kid, expiresAt: new Date(now + otp.OTP_TTL_MS), resendAvailableAt: new Date(now + otp.RESEND_COOLDOWN_MS) },
      $inc: { resendCount: 1 }
    });
    await deliverCode(user, code, challenge.purpose);
    const body = { destination: otp.maskEmail(user.email) };
    if (demoCodes()) body.devCode = code;
    return res.json(body);
  } catch (err) {
    return serverError(res, 'Resend code error', err);
  }
};

/* ── Session endpoints ─────────────────────────────────────────── */

const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(401).json({ code: 'SESSION_EXPIRED', message: 'Please sign in again' });
    return res.json({
      user: publicUser(user),
      csrfToken: sessions.csrfFor(req.authKey, req.authToken),
      sessionTimeout: sessions.timeoutInfo(req.authSession)
    });
  } catch (err) {
    return serverError(res, 'Get me error', err);
  }
};

/** Always clears the cookie; revokes the server session when the request is genuine. */
const logout = async (req, res) => {
  try {
    const resolved = await sessions.resolveSession(req);
    if (resolved.status === 'ok' && sessions.csrfValid(resolved, req.get('x-csrf-token'))) {
      await sessions.revokeSession(resolved.session._id, 'logout');
      audit(req, 'auth.logout', { actor: resolved.session.user, actorRole: resolved.session.role, targetType: 'session', targetId: resolved.session._id });
    }
    sessions.clearSessionCookie(res);
    return res.json({ ok: true });
  } catch (err) {
    return serverError(res, 'Logout error', err);
  }
};

const logoutAll = async (req, res) => {
  try {
    const count = await sessions.revokeAllForUser(req.user.id, { reason: 'logout-all' });
    sessions.clearSessionCookie(res);
    audit(req, 'auth.logout_all', { targetType: 'user', targetId: req.user.id, details: { sessions: count } });
    return res.json({ ok: true, revoked: count });
  } catch (err) {
    return serverError(res, 'Logout-all error', err);
  }
};

const listSessions = async (req, res) => {
  try {
    return res.json({
      sessions: await sessions.listSessions(req.user.id, req.user.sessionId),
      sessionTimeout: sessions.timeoutInfo(req.authSession)
    });
  } catch (err) {
    return serverError(res, 'List sessions error', err);
  }
};

const revokeSession = async (req, res) => {
  try {
    const id = str(req.params.id);
    const Session = require('../models/Session');
    const owned = /^[a-f0-9]{24}$/i.test(id) && await Session.exists({ _id: id, user: req.user.id });
    if (!owned) return res.status(404).json({ message: 'Session not found' });
    await sessions.revokeSession(id, 'revoked-by-user');
    audit(req, 'session.revoke', { targetType: 'session', targetId: id });
    if (id === req.user.sessionId) sessions.clearSessionCookie(res);
    return res.json({ ok: true, current: id === req.user.sessionId });
  } catch (err) {
    return serverError(res, 'Revoke session error', err);
  }
};

/** How long the session has left. Cheap enough to call often: nothing is decrypted. */
const sessionStatus = (req, res) => res.json({ sessionTimeout: sessions.timeoutInfo(req.authSession) });

const socketTicket = (req, res) => res.json(sessions.issueSocketTicket(req.authSession));

/* ── Password change ───────────────────────────────────────────── */

const changePassword = async (req, res) => {
  try {
    const currentPassword = str(req.body.currentPassword || req.body.oldPassword);
    const newPassword = str(req.body.newPassword);
    const user = await User.findById(req.user.id).select('+password name email role');
    if (!user) return res.status(401).json({ code: 'SESSION_EXPIRED', message: 'Please sign in again' });

    if (!verifyPassword(currentPassword, user.password)) {
      audit(req, 'auth.password_change', { outcome: 'failure', details: { reason: 'bad-current-password' } });
      return res.status(400).json({ message: 'Current password is incorrect', errors: { currentPassword: 'Current password is incorrect' } });
    }
    const policyError = validatePasswordPolicy(newPassword, { email: user.email, name: user.name });
    if (policyError) return res.status(400).json({ message: policyError, errors: { newPassword: policyError } });
    if (verifyPassword(newPassword, user.password)) {
      return res.status(400).json({ message: 'Choose a password you have not just used', errors: { newPassword: 'Choose a different password' } });
    }

    await User.updateOne({ _id: user._id }, { $set: { password: hashPassword(newPassword), passwordChangedAt: new Date() } });
    const signedOut = await sessions.revokeAllForUser(user._id, { exceptSessionId: req.user.sessionId, reason: 'password-changed' });
    audit(req, 'auth.password_change', { targetType: 'user', targetId: user._id, details: { otherSessionsEnded: signedOut } });
    return res.json({ message: 'Password changed. You were signed out on your other devices.' });
  } catch (err) {
    return serverError(res, 'Change password error', err);
  }
};

/* ── Authenticator app (TOTP) ──────────────────────────────────── */

const twoFactorStatus = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('twoFactor.method twoFactor.totpEnabledAt +twoFactor.backupCodes').lean();
    const tf = user?.twoFactor || {};
    return res.json({
      method: tf.method || 'email',
      totpEnabledAt: tf.totpEnabledAt || null,
      backupCodesRemaining: tf.method === 'totp' ? (tf.backupCodes || []).length : 0
    });
  } catch (err) {
    return serverError(res, '2FA status error', err);
  }
};

const totpSetup = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('+password +twoFactor.pendingTotpSecret');
    if (!verifyPassword(str(req.body.password), user.password)) {
      return res.status(400).json({ message: 'Password is incorrect', errors: { password: 'Password is incorrect' } });
    }
    const secret = totp.generateSecret();
    user.twoFactor.pendingTotpSecret = secret; // stored encrypted (EC-ElGamal)
    await user.save();
    audit(req, 'auth.totp_setup_started', { targetType: 'user', targetId: user._id });
    return res.json({ otpauthUri: totp.otpauthUri(secret, user.email), secret });
  } catch (err) {
    return serverError(res, 'TOTP setup error', err);
  }
};

const totpEnable = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('+twoFactor.pendingTotpSecret +twoFactor.totpSecret +twoFactor.backupCodes +twoFactor.totpLastStep');
    const pending = user.twoFactor?.pendingTotpSecret;
    if (!pending) return res.status(400).json({ message: 'Start the setup again' });
    const step = totp.verifyTotp(pending, str(req.body.code), { lastStep: 0 });
    if (step === null) return res.status(400).json({ code: 'INVALID_CODE', message: 'That code is not correct. Check the time on your phone and try again.' });

    const backupCodes = totp.generateBackupCodes(10);
    user.twoFactor.totpSecret = pending;
    user.twoFactor.pendingTotpSecret = undefined;
    user.twoFactor.method = 'totp';
    user.twoFactor.totpEnabledAt = new Date();
    user.twoFactor.totpLastStep = step;
    user.twoFactor.backupCodes = backupCodes.map(totp.hashBackupCode);
    await user.save();
    audit(req, 'auth.totp_enabled', { targetType: 'user', targetId: user._id });
    return res.json({ backupCodes });
  } catch (err) {
    return serverError(res, 'TOTP enable error', err);
  }
};

const totpDisable = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select(`+password ${SECOND_FACTOR_FIELDS}`);
    if (!verifyPassword(str(req.body.password), user.password)) {
      return res.status(400).json({ message: 'Password is incorrect', errors: { password: 'Password is incorrect' } });
    }
    if (user.twoFactor?.method !== 'totp') return res.status(400).json({ message: 'Authenticator app is not enabled' });
    const result = await checkSecondFactor(user, req.body.code, null);
    if (!result.ok) return res.status(400).json({ code: 'INVALID_CODE', message: 'That code is not correct' });

    user.twoFactor.method = 'email';
    user.twoFactor.totpSecret = undefined;
    user.twoFactor.totpEnabledAt = undefined;
    user.twoFactor.totpLastStep = 0;
    user.twoFactor.backupCodes = [];
    await user.save();
    audit(req, 'auth.totp_disabled', { targetType: 'user', targetId: user._id });
    return res.json({ ok: true, method: 'email' });
  } catch (err) {
    return serverError(res, 'TOTP disable error', err);
  }
};

const regenerateBackupCodes = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select(SECOND_FACTOR_FIELDS);
    if (user.twoFactor?.method !== 'totp') return res.status(400).json({ message: 'Authenticator app is not enabled' });
    const step = totp.verifyTotp(user.twoFactor.totpSecret, str(req.body.code), { lastStep: user.twoFactor.totpLastStep || 0 });
    if (step === null) return res.status(400).json({ code: 'INVALID_CODE', message: 'That code is not correct' });
    const backupCodes = totp.generateBackupCodes(10);
    user.twoFactor.totpLastStep = step;
    user.twoFactor.backupCodes = backupCodes.map(totp.hashBackupCode);
    await user.save();
    audit(req, 'auth.backup_codes_regenerated', { targetType: 'user', targetId: user._id });
    return res.json({ backupCodes });
  } catch (err) {
    return serverError(res, 'Backup codes error', err);
  }
};

/* ── Step-up (re-authentication before sensitive actions) ──────── */

const stepUpStart = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('name email role twoFactor.method');
    if (user.twoFactor?.method === 'totp') return res.json({ method: 'totp' });
    const body = await startChallenge(user, 'step-up', 'email', { session: req.user.sessionId });
    return res.json({ method: 'email', destination: body.destination, devCode: body.devCode });
  } catch (err) {
    return serverError(res, 'Step-up start error', err);
  }
};

const stepUp = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select(`name email role twoFactor.method ${SECOND_FACTOR_FIELDS}`);
    let challenge = null;
    if (user.twoFactor?.method !== 'totp') {
      challenge = await AuthChallenge.findOneAndUpdate(
        {
          user: user._id, session: req.user.sessionId, purpose: 'step-up', consumedAt: null,
          expiresAt: { $gt: new Date() }, $expr: { $lt: ['$attempts', '$maxAttempts'] }
        },
        { $inc: { attempts: 1 } },
        { new: true, sort: { createdAt: -1 } }
      );
      if (!challenge) return res.status(410).json({ code: 'CHALLENGE_EXPIRED', message: 'Request a new code' });
    }
    const result = await checkSecondFactor(user, req.body.code, challenge);
    if (!result.ok) {
      audit(req, 'auth.step_up', { outcome: 'failure', details: { method: result.via } });
      return res.status(400).json({ code: 'INVALID_CODE', message: 'That code is not correct', attemptsLeft: challenge ? challenge.maxAttempts - challenge.attempts : undefined });
    }
    if (challenge) await AuthChallenge.updateOne({ _id: challenge._id }, { $set: { consumedAt: new Date() } });
    const validUntil = await sessions.markSteppedUp(req.user.sessionId);
    audit(req, 'auth.step_up', { details: { method: result.via } });
    return res.json({ ok: true, validUntil });
  } catch (err) {
    return serverError(res, 'Step-up error', err);
  }
};

/* ── Profile basics (name, bio, skills, avatar) ────────────────── */

const updateProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const name = str(req.body.name).trim();
    if (name) {
      if (name.length > 80) return res.status(400).json({ message: 'Name is too long' });
      user.set('profile.name', name);
    }
    if (typeof req.body.bio === 'string') user.set('profile.bio', req.body.bio.slice(0, 2000));
    if (typeof req.body.skills === 'string') {
      user.set('profile.skills', req.body.skills.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 30));
    }
    if (req.file) {
      const result = await cloudinary.uploader.upload(req.file.path, { folder: 'kaaj-kaam/avatars' });
      user.set('profile.avatar', result.secure_url);
      fs.unlink(req.file.path, () => {});
    }
    await user.save(); // encrypts changed fields
    const out = user.toObject();
    delete out.password;
    return res.json(out);
  } catch (err) {
    return serverError(res, 'Update profile error', err);
  }
};

module.exports = {
  signup, login, verifyTwoFactor, resendCode,
  getMe, logout, logoutAll, listSessions, revokeSession, sessionStatus, socketTicket,
  changePassword,
  twoFactorStatus, totpSetup, totpEnable, totpDisable, regenerateBackupCodes,
  stepUpStart, stepUp,
  updateProfile,
  publicUser
};
