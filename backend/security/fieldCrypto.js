'use strict';
/**
 * Field-level encryption with encrypt-then-MAC and context binding.
 *
 * Stored format:   kk1.<alg>.<kid>.<ciphertext>.<tag>
 *   alg  = "ecg" (EC-ElGamal, identity data) | "rsa" (RSA-OAEP, written content)
 *   kid  = key that encrypted it (needed for rotation)
 *   tag  = HMAC-SHA256(macKey, "kk1" ‖ alg ‖ kid ‖ collection ‖ docId ‖ fieldPath ‖ ciphertext)
 *
 * Including collection/docId/fieldPath in the tag means a ciphertext copied to another
 * record or field ("cut-and-paste") fails verification. The tag is checked BEFORE any
 * decryption is attempted.
 */
const kms = require('../kms/keyManager');
const {
  rsa, elgamal, hmacSha256, timingSafeEqual,
  encoding: { utf8Encode, utf8Decode, base64UrlEncode, base64UrlDecode, lengthPrefixed }
} = require('../crypto');

const FORMAT = 'kk1';
const ALGORITHMS = {
  ecg: { purpose: 'pii', name: 'EC-ElGamal (secp256k1)' },
  rsa: { purpose: 'content', name: 'RSA-2048-OAEP (SHA-256)' }
};
const INTEGRITY_PLACEHOLDER = '⚠ This content failed its integrity check';

class IntegrityError extends Error {
  constructor(reason) {
    super(`Integrity check failed: ${reason}`);
    this.name = 'IntegrityError';
    this.reason = reason;
  }
}

function isEncrypted(value) {
  return typeof value === 'string' && value.startsWith(`${FORMAT}.`);
}

function macInput(alg, kid, ctx, ciphertext) {
  return lengthPrefixed([FORMAT, alg, kid, ctx.collection, String(ctx.docId), ctx.path, ciphertext]);
}

function encryptValue(plaintext, alg, ctx) {
  const spec = ALGORITHMS[alg];
  if (!spec) throw new Error(`Unknown field algorithm: ${alg}`);
  if (!ctx || !ctx.collection || ctx.docId === undefined || !ctx.path) throw new Error('Encryption context required');
  const key = kms.getEncryptionKey(spec.purpose);
  const bytes = utf8Encode(String(plaintext));
  const ciphertext = alg === 'rsa' ? rsa.encrypt(bytes, key.publicKey) : elgamal.encrypt(bytes, key.publicKey);
  const mac = kms.getActiveHmacKey('mac');
  const tag = hmacSha256(mac.key, macInput(alg, key.kid, ctx, ciphertext));
  return `${FORMAT}.${alg}.${key.kid}.${base64UrlEncode(ciphertext)}.${base64UrlEncode(tag)}`;
}

function parse(value) {
  const parts = String(value).split('.');
  if (parts.length !== 5 || parts[0] !== FORMAT || !ALGORITHMS[parts[1]]) throw new IntegrityError('malformed value');
  try {
    return { alg: parts[1], kid: parts[2], ciphertext: base64UrlDecode(parts[3]), tag: base64UrlDecode(parts[4]) };
  } catch {
    throw new IntegrityError('malformed value');
  }
}

/** Constant-time tag check; tries the active MAC key then any key still being rotated out. */
function verifyTag(parsed, ctx) {
  const input = macInput(parsed.alg, parsed.kid, ctx, parsed.ciphertext);
  let ok = false;
  for (const mac of kms.getHmacKeys('mac')) {
    if (timingSafeEqual(hmacSha256(mac.key, input), parsed.tag)) ok = true;
  }
  return ok;
}

function decryptValue(value, ctx) {
  const parsed = parse(value);
  if (!verifyTag(parsed, ctx)) throw new IntegrityError('MAC mismatch (modified, moved or forged)');
  let key;
  try {
    key = kms.getDecryptionKey(parsed.kid);
  } catch {
    throw new IntegrityError(`unknown or destroyed key ${parsed.kid}`);
  }
  if (key.purpose !== ALGORITHMS[parsed.alg].purpose) throw new IntegrityError('key/algorithm mismatch');
  const bytes = parsed.alg === 'rsa'
    ? rsa.decrypt(parsed.ciphertext, key.privateKey)
    : elgamal.decrypt(parsed.ciphertext, key.privateKey);
  return utf8Decode(bytes);
}

/** Read-only diagnostics for the admin Encryption Inspector (never returns keys). */
function inspectValue(value, ctx) {
  if (!isEncrypted(value)) return { encrypted: false, stored: value };
  const result = { encrypted: true, stored: value, storedLength: String(value).length };
  try {
    const parsed = parse(value);
    Object.assign(result, {
      algorithm: ALGORITHMS[parsed.alg].name,
      alg: parsed.alg,
      kid: parsed.kid,
      ciphertextBytes: parsed.ciphertext.length,
      blocks: parsed.alg === 'rsa' ? parsed.ciphertext.length / 256 : parsed.ciphertext.length / elgamal.BLOCK_SIZE
    });
    result.macValid = verifyTag(parsed, ctx);
    result.plaintext = result.macValid ? decryptValue(value, ctx) : null;
  } catch (err) {
    result.macValid = false;
    result.error = err.message;
  }
  return result;
}

module.exports = {
  FORMAT,
  ALGORITHMS,
  INTEGRITY_PLACEHOLDER,
  IntegrityError,
  isEncrypted,
  encryptValue,
  decryptValue,
  inspectValue
};
