'use strict';
/**
 * RSA with OAEP padding (PKCS #1 v2.2 / RFC 8017), implemented from scratch.
 *  - Key generation: two Miller–Rabin primes, e = 65537, d = e^-1 mod φ(n)
 *  - Encryption:  c = EM^e mod n, EM = OAEP(M) with SHA-256 and MGF1-SHA-256
 *  - Decryption:  CRT (two half-size exponentiations), then OAEP decode
 *  - Long messages: split into ≤190-byte chunks, each independently OAEP-encrypted
 */
const { modPow, modInv, gcd, bitLength, byteLength, mod } = require('./bigint');
const { generatePrime } = require('./prime');
const { randomBytes } = require('./random');
const { sha256 } = require('./sha256');
const {
  concatBytes, uint32BE, bytesToBigInt, bigIntToBytes, base64UrlEncode, base64UrlDecode
} = require('./encoding');
const { timingSafeEqual } = require('./constantTime');

const PUBLIC_EXPONENT = 65537n;
const HASH_LENGTH = 32;
const EMPTY_LABEL_HASH = sha256(new Uint8Array(0));

class RsaDecryptionError extends Error {
  constructor() {
    super('RSA decryption error'); // deliberately uninformative (no padding oracle)
    this.name = 'RsaDecryptionError';
  }
}

/* ── Key generation ───────────────────────────────────────────── */

function buildPrivateKey(p, q, e = PUBLIC_EXPONENT) {
  const n = p * q;
  const phi = (p - 1n) * (q - 1n);
  const d = modInv(e, phi);
  return {
    n, e, d, p, q,
    dP: d % (p - 1n),
    dQ: d % (q - 1n),
    qInv: modInv(q, p),
    k: byteLength(n)
  };
}

function generateKeyPair(bits = 2048) {
  const half = bits / 2;
  for (;;) {
    const p = generatePrime(half);
    const q = generatePrime(half);
    if (p === q) continue;
    if (gcd(PUBLIC_EXPONENT, p - 1n) !== 1n || gcd(PUBLIC_EXPONENT, q - 1n) !== 1n) continue;
    const diff = p > q ? p - q : q - p;
    if (bitLength(diff) < half - 100) continue; // p and q must not be close (Fermat factoring)
    if (bitLength(p * q) !== bits) continue;
    const privateKey = buildPrivateKey(p, q);
    return { privateKey, publicKey: publicFromPrivate(privateKey) };
  }
}

function publicFromPrivate(priv) {
  return { n: priv.n, e: priv.e, k: priv.k };
}

/* ── OAEP ─────────────────────────────────────────────────────── */

/** MGF1 with SHA-256: SHA256(seed ‖ 0) ‖ SHA256(seed ‖ 1) ‖ … truncated to `length`. */
function mgf1(seed, length) {
  const out = new Uint8Array(length);
  let filled = 0;
  for (let counter = 0; filled < length; counter++) {
    const block = sha256(concatBytes(seed, uint32BE(counter)));
    const take = Math.min(block.length, length - filled);
    out.set(block.subarray(0, take), filled);
    filled += take;
  }
  return out;
}

function maxMessageLength(k) {
  return k - 2 * HASH_LENGTH - 2; // 190 bytes for a 2048-bit key
}

function oaepEncode(message, k) {
  const mLen = message.length;
  if (mLen > maxMessageLength(k)) throw new Error('Message too long for one RSA-OAEP block');
  const dbLength = k - HASH_LENGTH - 1;
  const db = new Uint8Array(dbLength);
  db.set(EMPTY_LABEL_HASH, 0); // lHash
  // PS (zeros) already in place
  db[dbLength - mLen - 1] = 0x01;
  db.set(message, dbLength - mLen);

  const seed = randomBytes(HASH_LENGTH);
  const dbMask = mgf1(seed, dbLength);
  const maskedDb = new Uint8Array(dbLength);
  for (let i = 0; i < dbLength; i++) maskedDb[i] = db[i] ^ dbMask[i];
  const seedMask = mgf1(maskedDb, HASH_LENGTH);
  const maskedSeed = new Uint8Array(HASH_LENGTH);
  for (let i = 0; i < HASH_LENGTH; i++) maskedSeed[i] = seed[i] ^ seedMask[i];

  return concatBytes(new Uint8Array([0x00]), maskedSeed, maskedDb);
}

function oaepDecode(em, k) {
  if (em.length !== k || k < 2 * HASH_LENGTH + 2) throw new RsaDecryptionError();
  const y = em[0];
  const maskedSeed = em.subarray(1, 1 + HASH_LENGTH);
  const maskedDb = em.subarray(1 + HASH_LENGTH);
  const seedMask = mgf1(maskedDb, HASH_LENGTH);
  const seed = new Uint8Array(HASH_LENGTH);
  for (let i = 0; i < HASH_LENGTH; i++) seed[i] = maskedSeed[i] ^ seedMask[i];
  const dbMask = mgf1(seed, maskedDb.length);
  const db = new Uint8Array(maskedDb.length);
  for (let i = 0; i < db.length; i++) db[i] = maskedDb[i] ^ dbMask[i];

  // Check every condition, then fail once, so errors don't reveal which check failed.
  let bad = y !== 0 ? 1 : 0;
  bad |= timingSafeEqual(db.subarray(0, HASH_LENGTH), EMPTY_LABEL_HASH) ? 0 : 1;
  let separatorIndex = -1;
  let lookingForSeparator = 1;
  for (let i = HASH_LENGTH; i < db.length; i++) {
    const isOne = db[i] === 0x01 ? 1 : 0;
    const isZero = db[i] === 0x00 ? 1 : 0;
    if (lookingForSeparator && isOne) separatorIndex = i;
    if (lookingForSeparator && !isOne && !isZero) bad |= 1;
    lookingForSeparator &= isZero;
  }
  if (separatorIndex === -1) bad |= 1;
  if (bad) throw new RsaDecryptionError();
  return db.slice(separatorIndex + 1);
}

/* ── RSA primitive (one block) ────────────────────────────────── */

function encryptBlock(message, pub) {
  const em = oaepEncode(message, pub.k);
  const m = bytesToBigInt(em);
  const c = modPow(m, pub.e, pub.n);
  return bigIntToBytes(c, pub.k);
}

function decryptBlock(cipherBlock, priv) {
  const c = bytesToBigInt(cipherBlock);
  if (c >= priv.n) throw new RsaDecryptionError();
  // Chinese Remainder Theorem: two exponentiations mod p and mod q, then recombine.
  const m1 = modPow(c, priv.dP, priv.p);
  const m2 = modPow(c, priv.dQ, priv.q);
  const h = mod(priv.qInv * (m1 - m2), priv.p);
  const m = m2 + h * priv.q;
  return oaepDecode(bigIntToBytes(m, priv.k), priv.k);
}

/* ── Arbitrary-length messages (chunked) ──────────────────────── */

function encrypt(plaintext, pub) {
  const chunkSize = maxMessageLength(pub.k);
  const blocks = Math.max(1, Math.ceil(plaintext.length / chunkSize));
  const out = new Uint8Array(blocks * pub.k);
  for (let i = 0; i < blocks; i++) {
    const chunk = plaintext.subarray(i * chunkSize, (i + 1) * chunkSize);
    out.set(encryptBlock(chunk, pub), i * pub.k);
  }
  return out;
}

function decrypt(ciphertext, priv) {
  if (ciphertext.length === 0 || ciphertext.length % priv.k !== 0) throw new RsaDecryptionError();
  const parts = [];
  for (let off = 0; off < ciphertext.length; off += priv.k) {
    parts.push(decryptBlock(ciphertext.subarray(off, off + priv.k), priv));
  }
  return concatBytes(...parts);
}

/* ── Serialization (for the Key Management Module) ────────────── */

function publicKeyToString(pub) {
  return `rsa:${base64UrlEncode(bigIntToBytes(pub.n))}:${base64UrlEncode(bigIntToBytes(pub.e))}`;
}

function publicKeyFromString(str) {
  const [tag, nB64, eB64] = String(str).split(':');
  if (tag !== 'rsa' || !nB64 || !eB64) throw new Error('Invalid RSA public key string');
  const n = bytesToBigInt(base64UrlDecode(nB64));
  return { n, e: bytesToBigInt(base64UrlDecode(eB64)), k: byteLength(n) };
}

/** The private key is stored as p ‖ q (everything else is derived). */
function privateKeyToSecret(priv) {
  const half = Math.ceil(priv.k / 2);
  return concatBytes(bigIntToBytes(priv.p, half), bigIntToBytes(priv.q, half));
}

function privateKeyFromSecret(secret) {
  const half = secret.length / 2;
  const p = bytesToBigInt(secret.subarray(0, half));
  const q = bytesToBigInt(secret.subarray(half));
  return buildPrivateKey(p, q);
}

module.exports = {
  PUBLIC_EXPONENT,
  RsaDecryptionError,
  generateKeyPair,
  buildPrivateKey,
  publicFromPrivate,
  mgf1,
  maxMessageLength,
  oaepEncode,
  oaepDecode,
  encryptBlock,
  decryptBlock,
  encrypt,
  decrypt,
  publicKeyToString,
  publicKeyFromString,
  privateKeyToSecret,
  privateKeyFromSecret
};
