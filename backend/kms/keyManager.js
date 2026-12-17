'use strict';
/**
 * Key Management Module: generation, storage, distribution, rotation, destruction.
 *
 * Hierarchy:
 *   KMS_ROOT_KEY (secp256k1 private key, environment ONLY, never in MongoDB)
 *     └─ wraps (EC-ElGamal) every data key stored in the `cryptokeys` collection:
 *          ecc-pii-N       EC-secp256k1   user identity / contact fields
 *          rsa-content-N   RSA-2048       all user-written content
 *          hmac-mac-N      HMAC-SHA256    integrity tags on every ciphertext
 *          hmac-bidx-N     HMAC-SHA256    blind indexes / search tokens
 *          hmac-session-N  HMAC-SHA256    session tokens, OTP and CSRF hashing
 *
 * Every key record carries a recordMac (key derived from the root key), so a
 * database attacker cannot swap in their own public key or re-activate a key.
 */
const CryptoKey = require('../models/CryptoKey');
const {
  ecc, rsa, elgamal, hmacSha256, sha256, timingSafeEqual, random,
  encoding: { hexToBytes, bytesToHex, base64UrlEncode, base64UrlDecode, lengthPrefixed }
} = require('../crypto');

const PURPOSES = {
  pii: { algorithm: 'EC-secp256k1', prefix: 'ecc-pii' },
  content: { algorithm: 'RSA-2048', prefix: 'rsa-content' },
  mac: { algorithm: 'HMAC-SHA256', prefix: 'hmac-mac' },
  bidx: { algorithm: 'HMAC-SHA256', prefix: 'hmac-bidx' },
  session: { algorithm: 'HMAC-SHA256', prefix: 'hmac-session' }
};

const SECRET_CACHE_MS = 10 * 60 * 1000; // unwrapped private keys live in memory ≤ 10 min

class KmsError extends Error {
  constructor(message) {
    super(message);
    this.name = 'KmsError';
  }
}

const state = {
  root: null,          // { d, Q, recordMacKey }
  keys: new Map(),     // kid -> { record, publicKey, secret, secretLoadedAt }
  initialized: false
};

/* ── Root key ─────────────────────────────────────────────────── */

function loadRootKey() {
  const hex = (process.env.KMS_ROOT_KEY || '').trim();
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new KmsError('KMS_ROOT_KEY must be set to 64 hex characters (run: npm run kms:root-key)');
  }
  const rootBytes = hexToBytes(hex);
  const d = ecc.privateKeyFromSecret(rootBytes);
  return {
    d,
    Q: ecc.getPublicKey(d),
    recordMacKey: hmacSha256(rootBytes, 'kaajkaam/kms/record-mac/v1'),
    rootBytes
  };
}

function generateRootKeyHex() {
  return bytesToHex(ecc.privateKeyToSecret(ecc.generateKeyPair().privateKey));
}

/* ── Record integrity ─────────────────────────────────────────── */

function recordMacInput(r) {
  return lengthPrefixed([
    r.kid, r.purpose, r.algorithm, String(r.version), r.status,
    r.publicKey || '', r.wrappedSecret || '', r.fingerprint,
    new Date(r.createdAt).toISOString()
  ]);
}

function computeRecordMac(record) {
  return base64UrlEncode(hmacSha256(state.root.recordMacKey, recordMacInput(record)));
}

function verifyRecordMac(record) {
  try {
    return timingSafeEqual(base64UrlDecode(record.recordMac), hmacSha256(state.root.recordMacKey, recordMacInput(record)));
  } catch {
    return false;
  }
}

/* ── Key material helpers ─────────────────────────────────────── */

function parsePublicKey(record) {
  if (record.algorithm === 'EC-secp256k1') return ecc.publicKeyFromString(record.publicKey);
  if (record.algorithm === 'RSA-2048') return rsa.publicKeyFromString(record.publicKey);
  return null;
}

function wrap(secretBytes) {
  return base64UrlEncode(elgamal.encrypt(secretBytes, state.root.Q));
}

function unwrap(wrapped) {
  return elgamal.decrypt(base64UrlDecode(wrapped), state.root.d);
}

function parseSecret(record, secretBytes) {
  if (record.algorithm === 'EC-secp256k1') return ecc.privateKeyFromSecret(secretBytes);
  if (record.algorithm === 'RSA-2048') return rsa.privateKeyFromSecret(secretBytes);
  return secretBytes; // HMAC key
}

function generateMaterial(algorithm) {
  if (algorithm === 'EC-secp256k1') {
    const { privateKey, publicKey } = ecc.generateKeyPair();
    const publicKeyString = ecc.publicKeyToString(publicKey);
    return { publicKey: publicKeyString, secret: ecc.privateKeyToSecret(privateKey), fingerprint: bytesToHex(sha256(publicKeyString)) };
  }
  if (algorithm === 'RSA-2048') {
    const { privateKey, publicKey } = rsa.generateKeyPair(2048);
    const publicKeyString = rsa.publicKeyToString(publicKey);
    return { publicKey: publicKeyString, secret: rsa.privateKeyToSecret(privateKey), fingerprint: bytesToHex(sha256(publicKeyString)) };
  }
  const secret = random.randomBytes(32);
  // A secret key has no public part; fingerprint it with a keyed hash so it reveals nothing.
  return { publicKey: null, secret, fingerprint: bytesToHex(hmacSha256(secret, 'kaajkaam/kms/fingerprint')).slice(0, 64) };
}

function cacheRecord(record) {
  const entry = { record, publicKey: parsePublicKey(record), secret: null, secretLoadedAt: 0 };
  state.keys.set(record.kid, entry);
  return entry;
}

async function persist(input) {
  const { _id, recordMac, ...record } = input; // never $set _id; MAC is recomputed
  record.recordMac = computeRecordMac(record);
  await CryptoKey.updateOne({ kid: record.kid }, { $set: record }, { upsert: true });
  return cacheRecord(record);
}

/* ── Lifecycle ────────────────────────────────────────────────── */

async function createKey(purpose) {
  const spec = PURPOSES[purpose];
  if (!spec) throw new KmsError(`Unknown key purpose: ${purpose}`);
  const versions = [...state.keys.values()].filter((e) => e.record.purpose === purpose).map((e) => e.record.version);
  const version = versions.length ? Math.max(...versions) + 1 : 1;
  const material = generateMaterial(spec.algorithm);
  const now = new Date();
  const record = {
    kid: `${spec.prefix}-${version}`,
    purpose,
    algorithm: spec.algorithm,
    version,
    status: 'active',
    publicKey: material.publicKey,
    wrappedSecret: wrap(material.secret),
    fingerprint: material.fingerprint,
    createdAt: now,
    activatedAt: now,
    retiredAt: null,
    destroyedAt: null
  };
  const entry = await persist(record);
  entry.secret = parseSecret(record, material.secret);
  entry.secretLoadedAt = Date.now();
  return publicView(record);
}

async function setStatus(kid, status) {
  const entry = state.keys.get(kid);
  if (!entry) throw new KmsError(`Unknown key: ${kid}`);
  const record = { ...entry.record, status };
  if (status === 'decrypt-only') record.retiredAt = new Date();
  if (status === 'destroyed') {
    record.destroyedAt = new Date();
    record.wrappedSecret = null; // the private key is gone for good
  }
  const updated = await persist(record);
  if (status === 'destroyed') updated.secret = null;
  return publicView(record);
}

/**
 * Rotation: a new version becomes active; the old one stays decrypt-only until the
 * re-encryption job (kms/rotation.js) has moved all data, then it is destroyed.
 * Session keys are destroyed immediately (everyone simply signs in again).
 */
async function rotate(purpose) {
  ensureReady();
  const old = activeEntry(purpose, false);
  const created = await createKey(purpose);
  if (old) await setStatus(old.record.kid, purpose === 'session' ? 'destroyed' : 'decrypt-only');
  return { created, retired: old ? old.record.kid : null };
}

async function init({ autoCreate = true } = {}) {
  state.root = loadRootKey();
  state.keys.clear();
  const records = await CryptoKey.find({}).lean();
  for (const record of records) {
    if (!verifyRecordMac(record)) {
      throw new KmsError(`Key record ${record.kid} failed its integrity check (tampered or wrong KMS_ROOT_KEY)`);
    }
    cacheRecord(record);
  }
  if (autoCreate) {
    for (const purpose of Object.keys(PURPOSES)) {
      if (!activeEntry(purpose, false)) await createKey(purpose);
    }
  }
  state.initialized = true;
  return listKeys();
}

/* ── Distribution (internal API used by the crypto layer) ─────── */

function ensureReady() {
  if (!state.root) throw new KmsError('KMS not initialised');
}

function activeEntry(purpose, required = true) {
  for (const entry of state.keys.values()) {
    if (entry.record.purpose === purpose && entry.record.status === 'active') return entry;
  }
  if (required) throw new KmsError(`No active key for purpose "${purpose}"`);
  return null;
}

function getEntry(kid) {
  const entry = state.keys.get(kid);
  if (!entry) throw new KmsError(`Unknown key: ${kid}`);
  return entry;
}

/** Unwraps a private/secret key into memory on demand (cached for 10 minutes). */
function secretOf(entry) {
  if (entry.record.status === 'destroyed' || !entry.record.wrappedSecret) {
    throw new KmsError(`Key ${entry.record.kid} has been destroyed`);
  }
  if (!entry.secret || Date.now() - entry.secretLoadedAt > SECRET_CACHE_MS) {
    entry.secret = parseSecret(entry.record, unwrap(entry.record.wrappedSecret));
    entry.secretLoadedAt = Date.now();
  }
  return entry.secret;
}

/** Active public key for encrypting new data of a purpose. */
function getEncryptionKey(purpose) {
  ensureReady();
  const entry = activeEntry(purpose);
  return { kid: entry.record.kid, algorithm: entry.record.algorithm, publicKey: entry.publicKey };
}

/** Private key for a specific kid (named inside every ciphertext). */
function getDecryptionKey(kid) {
  ensureReady();
  const entry = getEntry(kid);
  return { kid, purpose: entry.record.purpose, algorithm: entry.record.algorithm, privateKey: secretOf(entry) };
}

/** HMAC keys for a purpose: active first, then decrypt-only (used while rotating). */
function getHmacKeys(purpose) {
  ensureReady();
  const entries = [...state.keys.values()]
    .filter((e) => e.record.purpose === purpose && e.record.status !== 'destroyed')
    .sort((a, b) => (Number(b.record.status === 'active') - Number(a.record.status === 'active')) || (b.record.version - a.record.version));
  return entries.map((e) => ({ kid: e.record.kid, key: secretOf(e), active: e.record.status === 'active' }));
}

function getActiveHmacKey(purpose) {
  ensureReady();
  const entry = activeEntry(purpose);
  return { kid: entry.record.kid, key: secretOf(entry) };
}

/* ── Views (never include secrets) ────────────────────────────── */

function publicView(record) {
  return {
    kid: record.kid,
    purpose: record.purpose,
    algorithm: record.algorithm,
    version: record.version,
    status: record.status,
    fingerprint: record.fingerprint,
    publicKey: record.publicKey,
    createdAt: record.createdAt,
    activatedAt: record.activatedAt,
    retiredAt: record.retiredAt,
    destroyedAt: record.destroyedAt
  };
}

function listKeys() {
  return [...state.keys.values()].map((e) => publicView(e.record))
    .sort((a, b) => a.purpose.localeCompare(b.purpose) || b.version - a.version);
}

/** Public keys published to clients (GET /api/keys/public). */
function publishedPublicKeys() {
  return listKeys()
    .filter((k) => k.status === 'active' && k.publicKey)
    .map(({ kid, purpose, algorithm, publicKey, fingerprint }) => ({ kid, purpose, algorithm, publicKey, fingerprint }));
}

/**
 * A stable 32-byte key derived from the root key: HMAC(root, 'kaajkaam/' + label).
 * Used where a key must outlive data-key rotation (e.g. the audit-log hash chain).
 */
function deriveKey(label) {
  if (!state.root) state.root = loadRootKey();
  return hmacSha256(state.root.rootBytes, `kaajkaam/${label}`);
}

function isInitialized() {
  return state.initialized;
}

module.exports = {
  PURPOSES,
  KmsError,
  init,
  isInitialized,
  deriveKey,
  generateRootKeyHex,
  createKey,
  rotate,
  setStatus,
  getEncryptionKey,
  getDecryptionKey,
  getHmacKeys,
  getActiveHmacKey,
  listKeys,
  publishedPublicKeys
};
