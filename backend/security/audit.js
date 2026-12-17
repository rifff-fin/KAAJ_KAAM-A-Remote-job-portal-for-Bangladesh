'use strict';
/**
 * Tamper-evident audit log (HMAC hash chain).
 *
 *   hash_n = HMAC(auditKey, lengthPrefixed(fields_n) ‖ hash_{n-1}),   hash_0 = "GENESIS"
 *
 * auditKey is derived from the KMS root key (which never touches the database),
 * so someone with database access can't edit an entry and recompute the chain.
 * Entries never contain passwords, codes, tokens or decrypted personal data; the
 * client IP is stored encrypted.
 */
const AuditLog = require('../models/AuditLog');
const kms = require('../kms/keyManager');
const { integrityEvents } = require('./integrity');
const { hmacSha256, timingSafeEqual, encoding: { base64UrlEncode, lengthPrefixed } } = require('../crypto');

const GENESIS = 'GENESIS';
let auditKey = null;
const key = () => (auditKey ||= kms.deriveKey('audit-chain/v1'));

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

function computeHash(e, prevHash) {
  const fields = [
    String(e.seq), new Date(e.at).toISOString(), e.actor ? String(e.actor) : '', e.actorRole || '',
    e.action, e.targetType || '', e.targetId || '', e.outcome, e.ip || '', stableStringify(e.details || {}), prevHash
  ];
  return base64UrlEncode(hmacSha256(key(), lengthPrefixed(fields)));
}

// Appends are serialised in this process; the unique seq index catches races.
let queue = Promise.resolve();

function record(entry) {
  const run = async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const last = await AuditLog.findOne().sort({ seq: -1 }).select('seq hash').lean();
      const e = {
        seq: last ? last.seq + 1 : 1,
        at: new Date(),
        actor: entry.actor || null,
        actorRole: entry.actorRole || null,
        action: entry.action,
        targetType: entry.targetType || null,
        targetId: entry.targetId ? String(entry.targetId) : null,
        outcome: entry.outcome || 'success',
        ip: entry.ip || undefined,
        details: entry.details || {}
      };
      e.prevHash = last ? last.hash : GENESIS;
      e.hash = computeHash(e, e.prevHash);
      try {
        return await AuditLog.create(e);
      } catch (err) {
        if (err.code !== 11000) throw err; // duplicate seq: another writer won, retry
      }
    }
    throw new Error('audit log append failed');
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

/** Fire-and-forget helper for request handlers: never breaks the request. */
function audit(req, action, { targetType, targetId, outcome, details, actor, actorRole } = {}) {
  if (!kms.isInitialized()) return Promise.resolve(null);
  return record({
    actor: actor !== undefined ? actor : req?.user?.id || null,
    actorRole: actorRole !== undefined ? actorRole : req?.user?.role || null,
    action, targetType, targetId, outcome, details,
    ip: req ? String(req.ip || '').replace(/^::ffff:/, '') : undefined
  }).catch((err) => {
    console.error('audit log error:', err.message);
    return null;
  });
}

/** Walks the whole chain in order. Returns { valid, checked, brokenAt, reason }. */
async function verifyChain() {
  let prevHash = GENESIS;
  let expectedSeq = 1;
  let checked = 0;
  const cursor = AuditLog.find().sort({ seq: 1 }).cursor();
  for await (const e of cursor) {
    if (e.seq !== expectedSeq) return { valid: false, checked, brokenAt: expectedSeq, reason: 'missing or reordered entry' };
    if (e.prevHash !== prevHash) return { valid: false, checked, brokenAt: e.seq, reason: 'link to previous entry broken' };
    if (!timingSafeEqual(computeHash(e, prevHash), e.hash)) return { valid: false, checked, brokenAt: e.seq, reason: 'entry was modified' };
    prevHash = e.hash;
    expectedSeq += 1;
    checked += 1;
  }
  return { valid: true, checked, brokenAt: null, reason: null };
}

// Integrity (HMAC) failures found while decrypting become audit entries.
let listening = false;
function listenForIntegrityViolations() {
  if (listening) return;
  listening = true;
  integrityEvents.on('violation', (v) => {
    audit(null, 'integrity.violation', {
      targetType: v.collection, targetId: v.docId, outcome: 'failure',
      details: { path: v.path, reason: v.reason }, actor: null, actorRole: null
    });
  });
}

module.exports = { audit, record, verifyChain, listenForIntegrityViolations, computeHash, GENESIS };
