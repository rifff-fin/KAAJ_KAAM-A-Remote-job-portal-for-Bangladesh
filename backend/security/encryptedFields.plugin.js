'use strict';
/**
 * Mongoose plugin: transparent field encryption (encrypt on save, decrypt on load),
 * blind indexes and search tokens.
 *
 *   schema.plugin(encryptedFields, {
 *     collection: 'feeds',
 *     fields: { body: 'rsa', 'comment[].body': 'rsa' },     // 'ecg' = EC-ElGamal, 'rsa' = RSA-OAEP
 *     blindIndexes: { emailIndex: { from: 'email', compute: emailIndex } },
 *     searchable: ['body']                                   // → hidden `searchTokens` array
 *   });
 *
 * Invariants:
 *  - Validation runs on plain text (Mongoose validates before pre('save') hooks).
 *  - Nothing but ciphertext is ever written: unchanged fields get their ORIGINAL
 *    ciphertext put back before the write (so even a whole-array $set is safe).
 *  - In memory (and therefore in API responses) documents hold plain text.
 *  - A field whose HMAC fails is replaced by a placeholder and reported.
 */
const { encryptValue, decryptValue, isEncrypted, INTEGRITY_PLACEHOLDER } = require('./fieldCrypto');
const { reportIntegrityViolation } = require('./integrity');
const blindIndex = require('./blindIndex');

function parseSpecs(fields) {
  return Object.entries(fields).map(([key, alg]) => {
    const m = key.match(/^(.+)\[\]\.(.+)$/);
    return m ? { key, alg, array: m[1], sub: m[2] } : { key, alg, path: key };
  });
}

// Raw access to stored values, bypassing Mongoose setters/change tracking.
const container = (obj) => (obj && obj._doc ? obj._doc : obj);

function getRaw(obj, path) {
  let cur = obj;
  for (const part of path.split('.')) {
    cur = container(cur);
    if (cur === null || cur === undefined) return undefined;
    cur = cur[part];
  }
  return cur;
}

function setRaw(obj, path, value) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    cur = container(cur);
    if (cur === null || cur === undefined || cur[parts[i]] === null || cur[parts[i]] === undefined) return false;
    cur = cur[parts[i]];
  }
  cur = container(cur);
  if (cur === null || cur === undefined) return false;
  cur[parts[parts.length - 1]] = value;
  return true;
}

const isEmpty = (v) => v === undefined || v === null || v === '';
const elementPath = (spec, el, i) => `${spec.array}.${el && el._id !== undefined && el._id !== null ? String(el._id) : i}.${spec.sub}`;

// ── Fail-closed guard for writes that bypass save() ─────────────────────
// updateOne/findOneAndUpdate/insertMany never run the encrypting save hooks, so
// a plain-text value written through them would land in MongoDB unencrypted.
// Instead of allowing that, such writes are rejected with this error.
class EncryptedFieldWriteError extends Error {
  constructor(collection, path) {
    super(`Refusing to write plain text to encrypted field "${path}" of ${collection} ` +
      'with a direct update. Load the document, change it and call save().');
    this.name = 'EncryptedFieldWriteError';
    this.collection = collection;
    this.path = path;
  }
}

const VALUE_WRITING_OPS = new Set(['$set', '$setOnInsert', '$push', '$addToSet']);
const isPositional = (seg) => seg === '$' || /^\$\[[^\]]*\]$/.test(seg) || /^\d+$/.test(seg);

/** Every value found by following `segments` into `value`, flattening arrays on the way. */
function leavesAt(value, segments) {
  if (Array.isArray(value)) return value.flatMap((v) => leavesAt(v, segments));
  if (segments.length === 0) return [value];
  if (value === null || typeof value !== 'object') return [];
  const obj = container(value);
  return leavesAt(obj[segments[0]], segments.slice(1));
}

const unsafe = (leaf) => !isEmpty(leaf) && !(typeof leaf === 'string' && isEncrypted(leaf));

/** Returns the first encrypted path a raw update/insert would write as plain text, or null. */
function findPlaintextWrite(writes, specs) {
  for (const { path, value } of writes) {
    const logical = path.split('.').filter((s) => !isPositional(s)).join('.');
    for (const spec of specs) {
      const full = spec.array ? `${spec.array}.${spec.sub}` : spec.path;
      if (logical === full || full.startsWith(`${logical}.`)) {
        const rest = logical === full ? [] : full.slice(logical.length + 1).split('.');
        if (leavesAt(value, rest).some(unsafe)) return full;
      } else if (logical.startsWith(`${full}.`)) {
        return full; // writing inside an encrypted string makes no sense
      }
    }
  }
  return null;
}

function writesFromUpdate(update) {
  const writes = [];
  for (const [key, val] of Object.entries(update || {})) {
    if (!key.startsWith('$')) {
      writes.push({ path: key, value: val }); // bare key = $set
    } else if (VALUE_WRITING_OPS.has(key) && val && typeof val === 'object') {
      for (const [path, v] of Object.entries(val)) {
        const value = v && typeof v === 'object' && !Array.isArray(v) && '$each' in v ? v.$each : v;
        writes.push({ path, value });
      }
    }
  }
  return writes;
}

function decryptOne(value, ctx, errors) {
  try {
    return decryptValue(value, ctx);
  } catch (err) {
    const reason = err.reason || err.message;
    reportIntegrityViolation({ ...ctx, reason });
    if (errors) errors.push({ path: ctx.path, reason });
    return INTEGRITY_PLACEHOLDER;
  }
}

/** Decrypts every configured field of a document (hydrated or lean) in place. */
function decryptInto(target, collection, specs, originals, errors) {
  const docId = getRaw(target, '_id');
  if (docId === undefined || docId === null) return;
  const ctx = (path) => ({ collection, docId: String(docId), path });
  for (const spec of specs) {
    if (spec.array) {
      const arr = getRaw(target, spec.array);
      if (!Array.isArray(arr)) continue;
      arr.forEach((el, i) => {
        if (!el || typeof el !== 'object') return;
        const value = getRaw(el, spec.sub);
        if (!isEncrypted(value)) return;
        const path = elementPath(spec, el, i);
        if (originals) originals.set(path, value);
        setRaw(el, spec.sub, decryptOne(value, ctx(path), errors));
      });
    } else {
      const value = getRaw(target, spec.path);
      if (!isEncrypted(value)) continue;
      if (originals) originals.set(spec.path, value);
      setRaw(target, spec.path, decryptOne(value, ctx(spec.path), errors));
    }
  }
}

module.exports = function encryptedFields(schema, options) {
  const { collection, fields = {}, blindIndexes = {}, searchable = [] } = options;
  if (!collection) throw new Error('encryptedFields plugin requires a collection name');
  const specs = parseSpecs(fields);

  if (searchable.length) {
    schema.add({ searchTokens: { type: [String], select: false } });
    schema.index({ searchTokens: 1 });
  }

  schema.statics.kkCollection = collection;
  schema.statics.kkSpecs = specs;

  /** For queries using .lean(): decrypt plain objects in place. */
  schema.statics.decryptLean = function decryptLean(input) {
    const list = Array.isArray(input) ? input : [input];
    for (const obj of list) if (obj) decryptInto(obj, collection, specs, null, null);
    return input;
  };

  // ── Load: decrypt into memory ────────────────────────────────
  schema.post('init', function decryptOnLoad() {
    const originals = new Map();
    const errors = [];
    decryptInto(this, collection, specs, originals, errors);
    this.$locals.kkOriginals = originals;
    if (errors.length) this.$locals.integrityErrors = errors;
  });

  // ── Before validation: blind indexes + search tokens (need plain text) ──
  schema.pre('validate', function computeIndexes() {
    const force = Boolean(this.$locals.kkForceReencrypt);
    for (const [field, def] of Object.entries(blindIndexes)) {
      if (this.isNew || force || this.isModified(def.from)) {
        const value = this.get(def.from);
        this.set(field, isEmpty(value) ? undefined : def.compute(value));
      }
    }
    if (searchable.length && (this.isNew || force || searchable.some((p) => this.isModified(p)))) {
      this.set('searchTokens', blindIndex.searchTokens(searchable.map((p) => this.get(p))));
    }
  });

  // ── Save: encrypt (after validation) ─────────────────────────
  schema.pre('save', function encryptOnSave() {
    const doc = this;
    const force = Boolean(doc.$locals.kkForceReencrypt);
    const originals = doc.$locals.kkOriginals || new Map();
    const ctx = (path) => ({ collection, docId: String(doc._id), path });
    const pending = [];

    for (const spec of specs) {
      if (spec.array) {
        const arr = getRaw(doc, spec.array);
        if (!Array.isArray(arr)) continue;
        let needsArrayWrite = false;
        arr.forEach((el, i) => {
          if (!el || typeof el !== 'object') return;
          const plain = getRaw(el, spec.sub);
          if (isEmpty(plain) || isEncrypted(plain)) return;
          const path = elementPath(spec, el, i);
          const tracked = doc.isNew || el.isNew || (typeof el.isModified === 'function' && el.isModified(spec.sub));
          const changed = force || tracked || !originals.has(path);
          const ciphertext = changed ? encryptValue(plain, spec.alg, ctx(path)) : originals.get(path);
          setRaw(el, spec.sub, ciphertext);
          pending.push({ target: el, sub: spec.sub, plain, path, ciphertext });
          if (changed && !tracked) needsArrayWrite = true;
        });
        // Re-encryption (rotation) or legacy plain text: rewrite the whole array.
        if (needsArrayWrite && !doc.isModified(spec.array)) doc.markModified(spec.array);
      } else {
        const plain = getRaw(doc, spec.path);
        if (isEmpty(plain) || isEncrypted(plain)) continue;
        const tracked = doc.isNew || doc.isModified(spec.path);
        const changed = force || tracked || !originals.has(spec.path);
        const ciphertext = changed ? encryptValue(plain, spec.alg, ctx(spec.path)) : originals.get(spec.path);
        if (changed && !tracked) doc.set(spec.path, ciphertext); // mark so it is written
        else setRaw(doc, spec.path, ciphertext);
        pending.push({ target: doc, sub: spec.path, plain, path: spec.path, ciphertext });
      }
    }
    doc.$locals.kkPending = pending;
  });

  // ── After save: back to plain text in memory ─────────────────
  schema.post('save', function restorePlaintext() {
    const originals = this.$locals.kkOriginals || new Map();
    for (const p of this.$locals.kkPending || []) {
      setRaw(p.target, p.sub, p.plain);
      originals.set(p.path, p.ciphertext);
    }
    this.$locals.kkOriginals = originals;
    this.$locals.kkPending = [];
    this.$locals.kkForceReencrypt = false;
  });

  // ── Failed save (e.g. duplicate key): still restore plain text in memory ──
  schema.post('save', function restoreAfterError(error, doc, next) {
    for (const p of doc.$locals.kkPending || []) setRaw(p.target, p.sub, p.plain);
    doc.$locals.kkPending = [];
    next(error);
  });

  // ── Direct updates and bulk inserts: reject plain text in encrypted fields ──
  const sensitiveRoots = new Set(specs.map((s) => (s.array || s.path).split('.')[0]));
  schema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'], function guardUpdate() {
    const update = this.getUpdate();
    if (Array.isArray(update)) {
      // Aggregation-pipeline updates are opaque; only allow them if they cannot touch encrypted fields.
      const text = JSON.stringify(update);
      const hit = [...sensitiveRoots].find((root) => text.includes(`"${root}`));
      if (hit) throw new EncryptedFieldWriteError(collection, hit);
      return;
    }
    const op = this.op || '';
    const writes = op.toLowerCase().includes('replace')
      ? Object.entries(update || {}).map(([path, value]) => ({ path, value }))
      : writesFromUpdate(update);
    const bad = findPlaintextWrite(writes, specs);
    if (bad) throw new EncryptedFieldWriteError(collection, bad);
  });

  schema.pre('insertMany', function guardInsertMany(next, docs) {
    const list = Array.isArray(docs) ? docs : [docs];
    for (const d of list) {
      const writes = Object.entries(container(d) || {}).map(([path, value]) => ({ path, value }));
      const bad = findPlaintextWrite(writes, specs);
      if (bad) return next(new EncryptedFieldWriteError(collection, bad));
    }
    return next();
  });
};

module.exports.decryptInto = decryptInto;
module.exports.getRaw = getRaw;
module.exports.EncryptedFieldWriteError = EncryptedFieldWriteError;
module.exports.findPlaintextWrite = findPlaintextWrite;
