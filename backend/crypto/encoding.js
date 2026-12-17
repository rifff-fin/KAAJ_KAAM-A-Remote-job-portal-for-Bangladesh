'use strict';
/**
 * Byte/format helpers. ENCODING ONLY: none of this provides any security.
 * (UTF-8, hex, Base64url, Base32, big-endian integers, length-prefixed framing.)
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

function utf8Encode(str) {
  return textEncoder.encode(String(str));
}

function utf8Decode(bytes) {
  return textDecoder.decode(bytes);
}

/** Accept a Uint8Array/Buffer or a string (UTF-8 encoded). */
function toBytes(data) {
  if (data instanceof Uint8Array) return data;
  if (typeof data === 'string') return utf8Encode(data);
  throw new TypeError('Expected Uint8Array or string');
}

function concatBytes(...arrays) {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return hex;
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new Error('Invalid hex string');
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function base64UrlEncode(bytes) {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString('base64url');
}

function base64UrlDecode(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str)) {
    throw new Error('Invalid base64url string');
  }
  return new Uint8Array(Buffer.from(str, 'base64url'));
}

/* ── Base32 (RFC 4648), used for TOTP secrets shown to authenticator apps ── */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(bytes) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out; // no '=' padding (authenticator apps accept it unpadded)
}

function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/* ── Big-endian integer <-> bytes ── */
function bytesToBigInt(bytes) {
  if (bytes.length === 0) return 0n;
  return BigInt('0x' + bytesToHex(bytes));
}

function bigIntToBytes(n, length) {
  if (n < 0n) throw new Error('Negative integers are not supported');
  let hex = n.toString(16);
  if (hex.length % 2) hex = '0' + hex;
  if (length === undefined) return hexToBytes(hex);
  if (hex.length > length * 2) throw new Error('Integer too large for requested length');
  return hexToBytes(hex.padStart(length * 2, '0'));
}

function uint32BE(n) {
  return new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
}

/**
 * Unambiguous framing: each part is written as 4-byte big-endian length + bytes.
 * Used to build MAC inputs so that ("ab","c") and ("a","bc") can never collide.
 */
function lengthPrefixed(parts) {
  const chunks = [];
  for (const part of parts) {
    const bytes = toBytes(part === undefined || part === null ? '' : typeof part === 'string' || part instanceof Uint8Array ? part : String(part));
    chunks.push(uint32BE(bytes.length), bytes);
  }
  return concatBytes(...chunks);
}

module.exports = {
  utf8Encode,
  utf8Decode,
  toBytes,
  concatBytes,
  bytesToHex,
  hexToBytes,
  base64UrlEncode,
  base64UrlDecode,
  base32Encode,
  base32Decode,
  bytesToBigInt,
  bigIntToBytes,
  uint32BE,
  lengthPrefixed
};
