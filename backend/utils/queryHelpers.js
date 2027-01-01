'use strict';
/**
 * Helpers for turning request input into safe MongoDB filters and responses.
 *
 *  - toSafeString: request values are cast to plain strings, so an object such as
 *    { "$ne": null } can never reach a filter as a query operator (NoSQL injection).
 *  - escapeRegex / containsRegex: user text is matched literally (no ReDoS, no
 *    pattern injection) and only against NON-encrypted fields.
 *  - isValidId: route/body ids are checked before they reach a query, so a bad id
 *    gives 400 instead of a CastError 500.
 *  - sendServerError: logs the real error server-side, sends a generic message.
 */
const mongoose = require('mongoose');

const MAX_PATTERN_LENGTH = 100;

/** Escapes RegExp metacharacters so the input is matched literally. */
function escapeRegex(input) {
  return String(input).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Returns the value as a string. Anything that is not a string/number/boolean
 * (objects, arrays, null, undefined) becomes '' so it cannot act as an operator.
 */
function toSafeString(value, maxLength = 20000) {
  let s = '';
  if (typeof value === 'string') s = value;
  else if (typeof value === 'number' && Number.isFinite(value)) s = String(value);
  else if (typeof value === 'boolean') s = String(value);
  return s.length > maxLength ? s.slice(0, maxLength) : s;
}

/** True only for an ObjectId instance or a 24-character hex string. */
function isValidId(id) {
  return mongoose.isObjectIdOrHexString(id);
}

/**
 * Case-insensitive "contains" filter for a NON-encrypted field (tags, skills,
 * category). Input is cast, trimmed, capped at 100 characters and escaped.
 * Returns null when there is nothing to match.
 */
function containsRegex(input) {
  const s = toSafeString(input).trim().slice(0, MAX_PATTERN_LENGTH);
  if (!s) return null;
  return { $regex: escapeRegex(s), $options: 'i' };
}

/** Integer from request input, clamped to [min, max]; `def` when missing/invalid. */
function toInt(value, { def, min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const n = parseInt(toSafeString(value), 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(Math.max(n, min), max);
}

/** Finite number from request input, or NaN. */
function toNumber(value) {
  const s = toSafeString(value).trim();
  return s === '' ? NaN : Number(s);
}

/** Request flag: true for true / 'true' only. */
function toBool(value) {
  return value === true || value === 'true';
}

/** Rough check used to decide whether a search query is an exact email lookup. */
function looksLikeEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toSafeString(value).trim());
}

/** The id of a value that may be an ObjectId, a string or a populated document. */
function idOf(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object' && value._id !== undefined && value._id !== null) return String(value._id);
  return String(value);
}

/** 400 for a malformed id. */
function invalidId(res, what = 'id') {
  return res.status(400).json({ message: `Invalid ${what}` });
}

/**
 * Logs the error and sends a response without internal details.
 * Mongoose validation/cast errors are the client's fault → 400 with the schema's
 * own messages; everything else → 500 { message: 'Server error' }.
 */
function sendServerError(res, err, context = 'Server error', extra = {}) {
  console.error(`${context}:`, err);
  if (res.headersSent) return undefined;
  if (err && err.name === 'ValidationError') {
    const messages = Object.values(err.errors || {}).map((e) =>
      (e && e.name === 'CastError' ? `Invalid value for ${e.path}` : e && e.message) || 'Invalid input');
    return res.status(400).json({ ...extra, message: messages.join(', ') || 'Invalid input' });
  }
  if (err && err.name === 'CastError') {
    return res.status(400).json({ ...extra, message: 'Invalid input' });
  }
  return res.status(500).json({ ...extra, message: 'Server error' });
}

module.exports = {
  MAX_PATTERN_LENGTH,
  escapeRegex,
  toSafeString,
  isValidId,
  containsRegex,
  toInt,
  toNumber,
  toBool,
  looksLikeEmail,
  idOf,
  invalidId,
  sendServerError
};
