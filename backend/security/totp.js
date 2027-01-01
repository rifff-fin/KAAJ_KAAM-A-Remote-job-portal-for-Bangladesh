'use strict';
/**
 * TOTP — time-based one-time passwords (RFC 6238) for authenticator apps such as
 * Google Authenticator. Built on HOTP (RFC 4226) and our own HMAC-SHA1.
 *
 *   counter T = floor(unixTime / 30)
 *   HS        = HMAC-SHA1(secret, T as 8-byte big-endian)
 *   offset    = low 4 bits of HS[19]
 *   code      = (31-bit int at HS[offset..offset+3]) mod 10^6
 *
 * Backup codes (for a lost phone) are 8 random characters, stored only as
 * PBKDF2 hashes and removed when used.
 */
const {
  hmacSha1, pbkdf2Sha256, timingSafeEqual, random,
  encoding: { base32Encode, base32Decode, base64UrlEncode, base64UrlDecode, utf8Encode }
} = require('../crypto');

const DIGITS = 6;
const PERIOD = 30;         // seconds per step
const SECRET_BYTES = 20;   // 160-bit secret, as RFC 4226 recommends
const ISSUER = 'KAAJ KAAM';

function counterBytes(counter) {
  const out = new Uint8Array(8);
  let c = BigInt(counter);
  for (let i = 7; i >= 0; i--) {
    out[i] = Number(c & 0xffn);
    c >>= 8n;
  }
  return out;
}

/** HOTP(K, C): dynamic truncation of HMAC-SHA1 to `digits` decimal digits. */
function hotp(secretBytes, counter, digits = DIGITS) {
  const hs = hmacSha1(secretBytes, counterBytes(counter));
  const offset = hs[hs.length - 1] & 0x0f;
  const binary = ((hs[offset] & 0x7f) << 24) | (hs[offset + 1] << 16) | (hs[offset + 2] << 8) | hs[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, '0');
}

const timeStep = (now = Date.now()) => Math.floor(now / 1000 / PERIOD);

function generateSecret() {
  return base32Encode(random.randomBytes(SECRET_BYTES));
}

function otpauthUri(secret, accountName) {
  const label = encodeURIComponent(`${ISSUER}:${accountName}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}` +
    `&algorithm=SHA1&digits=${DIGITS}&period=${PERIOD}`;
}

/**
 * Checks a 6-digit code against steps T-window … T+window (clock drift).
 * Returns the matching step, or null. A step ≤ lastStep is refused, so a code
 * that was already used (or an older one) can't be replayed.
 */
function verifyTotp(secret, code, { lastStep = 0, window = 1, now = Date.now() } = {}) {
  const clean = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return null;
  const key = base32Decode(secret);
  const current = timeStep(now);
  let matched = null;
  for (let step = current - window; step <= current + window; step++) {
    const ok = timingSafeEqual(utf8Encode(hotp(key, step)), utf8Encode(clean));
    if (ok && step > lastStep && matched === null) matched = step; // keep looping: same work every time
  }
  return matched;
}

/* ── Backup codes ─────────────────────────────────────────────── */

const BACKUP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no i, l, o, 0, 1
const BACKUP_ITERATIONS = 20000;

function normalizeBackupCode(code) {
  return String(code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function generateBackupCodes(count = 10) {
  const codes = [];
  for (let n = 0; n < count; n++) {
    let s = '';
    for (let i = 0; i < 8; i++) s += BACKUP_ALPHABET[random.randomInt(BACKUP_ALPHABET.length)];
    codes.push(`${s.slice(0, 4)}-${s.slice(4)}`);
  }
  return codes;
}

function hashBackupCode(code) {
  const salt = random.randomBytes(16);
  const dk = pbkdf2Sha256(normalizeBackupCode(code), salt, BACKUP_ITERATIONS, 32);
  return `${base64UrlEncode(salt)}$${base64UrlEncode(dk)}`;
}

/** Returns the index of the stored hash the code matches, or -1. */
function matchBackupCode(code, storedHashes = []) {
  const clean = normalizeBackupCode(code);
  if (clean.length !== 8) return -1;
  let found = -1;
  storedHashes.forEach((stored, i) => {
    const [saltB64, hashB64] = String(stored).split('$');
    if (!saltB64 || !hashB64) return;
    const dk = pbkdf2Sha256(clean, base64UrlDecode(saltB64), BACKUP_ITERATIONS, 32);
    if (timingSafeEqual(dk, base64UrlDecode(hashB64)) && found === -1) found = i;
  });
  return found;
}

module.exports = {
  DIGITS, PERIOD, ISSUER,
  hotp, timeStep, generateSecret, otpauthUri, verifyTotp,
  generateBackupCodes, hashBackupCode, matchBackupCode, normalizeBackupCode
};
