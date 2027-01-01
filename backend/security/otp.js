'use strict';
/**
 * One-time codes sent by email (login, signup verification, step-up).
 * - 6 digits from the OS CSPRNG (never Math.random).
 * - Stored only as HMAC-SHA256(sessionKey, "otp|" + challenge + "|" + code), so a
 *   database leak doesn't reveal live codes (the key isn't in the database).
 * - Valid 5 minutes, at most 5 attempts, single use (enforced by AuthChallenge).
 */
const kms = require('../kms/keyManager');
const { hmacSha256, timingSafeEqual, random, encoding: { base64UrlEncode } } = require('../crypto');

const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;

function generateOtp() {
  return String(random.randomInt(1000000)).padStart(6, '0');
}

function otpMac(key, challengeRef, code) {
  return base64UrlEncode(hmacSha256(key, `otp|${challengeRef}|${code}`));
}

function hashOtp(challengeRef, code) {
  const { kid, key } = kms.getActiveHmacKey('session');
  return { kid, hash: otpMac(key, challengeRef, code) };
}

function verifyOtp(challengeRef, code, { kid, hash }) {
  const clean = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  const entry = kms.getHmacKeys('session').find((k) => k.kid === kid);
  if (!entry) return false; // key rotated away: the code is void
  return timingSafeEqual(otpMac(entry.key, challengeRef, clean), hash);
}

/** "afia@example.com" → "a***@example.com" for "we sent a code to …" messages. */
function maskEmail(email) {
  const [local, domain] = String(email || '').split('@');
  if (!domain) return '***';
  return `${local.slice(0, 1)}***@${domain}`;
}

module.exports = { OTP_TTL_MS, MAX_ATTEMPTS, RESEND_COOLDOWN_MS, generateOtp, hashOtp, verifyOtp, maskEmail };
