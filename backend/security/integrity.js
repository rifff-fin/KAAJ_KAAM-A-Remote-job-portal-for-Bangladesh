'use strict';
/**
 * Integrity-violation reporting. fieldCrypto raises these when an HMAC tag does
 * not verify; the audit module listens and records them for the admin console.
 */
const { EventEmitter } = require('events');

const integrityEvents = new EventEmitter();
const recent = new Map(); // de-duplicate floods: same location reported once per minute

function reportIntegrityViolation(details) {
  const key = `${details.collection}|${details.docId}|${details.path}`;
  const now = Date.now();
  if (recent.has(key) && now - recent.get(key) < 60_000) return;
  recent.set(key, now);
  if (recent.size > 5000) recent.clear();
  integrityEvents.emit('violation', { ...details, at: new Date() });
}

module.exports = { integrityEvents, reportIntegrityViolation };
