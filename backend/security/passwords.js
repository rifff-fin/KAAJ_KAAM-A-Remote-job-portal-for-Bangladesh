'use strict';
/**
 * Password hashing: PBKDF2-HMAC-SHA256 (our own implementation) with a 16-byte
 * random salt per user and an optional server-side pepper.
 *
 * Stored format:  pbkdf2_sha256$<iterations>$<salt b64url>$<hash b64url>
 */
const {
  pbkdf2Sha256, hmacSha256, timingSafeEqual, random,
  encoding: { base64UrlEncode, base64UrlDecode, utf8Encode }
} = require('../crypto');

const SCHEME = 'pbkdf2_sha256';
const SALT_BYTES = 16;
const HASH_BYTES = 32;

function iterations() {
  const n = parseInt(process.env.PBKDF2_ITERATIONS || '310000', 10);
  return Number.isInteger(n) && n >= 1000 ? n : 310000;
}

/** Optional pepper: a secret outside the database, mixed in before stretching. */
function prepare(password) {
  const pepper = process.env.PASSWORD_PEPPER;
  return pepper ? hmacSha256(pepper, String(password)) : utf8Encode(String(password));
}

function hashPassword(password) {
  const salt = random.randomBytes(SALT_BYTES);
  const iters = iterations();
  const dk = pbkdf2Sha256(prepare(password), salt, iters, HASH_BYTES);
  return `${SCHEME}$${iters}$${base64UrlEncode(salt)}$${base64UrlEncode(dk)}`;
}

function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== SCHEME) return false;
  const iters = parseInt(parts[1], 10);
  if (!Number.isInteger(iters) || iters < 1) return false;
  try {
    const salt = base64UrlDecode(parts[2]);
    const expected = base64UrlDecode(parts[3]);
    const actual = pbkdf2Sha256(prepare(password), salt, iters, expected.length);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** True when a stored hash uses fewer iterations than today's setting. */
function needsRehash(stored) {
  const parts = String(stored || '').split('$');
  return parts[0] !== SCHEME || parseInt(parts[1], 10) < iterations();
}

// A fixed hash used to spend the same time when an account does not exist
// (prevents discovering registered emails by timing).
let dummyHash = null;
function burnTime(password) {
  if (!dummyHash) dummyHash = hashPassword('kaajkaam-dummy-password');
  verifyPassword(password, dummyHash);
}

/** Password policy, checked on the plain text before hashing. */
function validatePasswordPolicy(password, { email, name } = {}) {
  const pw = String(password || '');
  if (pw.length < 8) return 'Password must be at least 8 characters';
  if (pw.length > 128) return 'Password must be at most 128 characters';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Password must contain letters and numbers';
  if (email && pw.toLowerCase() === String(email).toLowerCase()) return 'Password must not be your email';
  if (name && pw.toLowerCase() === String(name).toLowerCase()) return 'Password must not be your name';
  return null;
}

module.exports = { hashPassword, verifyPassword, needsRehash, burnTime, validatePasswordPolicy };
