'use strict';
/**
 * Blind indexes: keyed HMAC fingerprints stored next to encrypted data so that
 * equality lookups (login by email) and keyword search work without decrypting.
 * Leakage: only equality (same email/word → same index). Not reversible without the key.
 */
const kms = require('../kms/keyManager');
const { hmacSha256, encoding: { base64UrlEncode } } = require('../crypto');

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function emailIndexWith(key, email) {
  return base64UrlEncode(hmacSha256(key, `email|${normalizeEmail(email)}`));
}

/** Index under the active blind-index key (used when saving). */
function emailIndex(email) {
  return emailIndexWith(kms.getActiveHmacKey('bidx').key, email);
}

/** Indexes under every live key (used when looking up, so rotation never locks anyone out). */
function emailIndexCandidates(email) {
  return kms.getHmacKeys('bidx').map((k) => emailIndexWith(k.key, email));
}

const MAX_TOKENS = 300;

function tokenize(text) {
  const words = String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 2 && w.length <= 64);
  return [...new Set(words)].slice(0, MAX_TOKENS);
}

function tokenWith(key, word) {
  return base64UrlEncode(hmacSha256(key, `tok|${word}`)).slice(0, 22); // 128 bits
}

function searchTokens(texts) {
  const key = kms.getActiveHmacKey('bidx').key;
  const words = tokenize(texts.filter(Boolean).join(' '));
  return words.map((w) => tokenWith(key, w));
}

/**
 * Mongo filter for a free-text query: every query word must match one of the
 * record's tokens (under any live blind-index key).
 */
function searchFilter(query, field = 'searchTokens') {
  const words = tokenize(query).slice(0, 10);
  if (words.length === 0) return null;
  const keys = kms.getHmacKeys('bidx');
  return { $and: words.map((w) => ({ [field]: { $in: keys.map((k) => tokenWith(k.key, w)) } })) };
}

module.exports = { normalizeEmail, emailIndex, emailIndexCandidates, tokenize, searchTokens, searchFilter };
