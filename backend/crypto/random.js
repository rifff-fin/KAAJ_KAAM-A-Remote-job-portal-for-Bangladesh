'use strict';
/**
 * Randomness. The ONLY platform primitive we rely on is the operating system's
 * cryptographically secure random generator (crypto.randomBytes / randomInt).
 * It is a random source, not an encryption algorithm. Never use Math.random()
 * for anything security related: V8's xorshift128+ state can be recovered.
 */
const os = require('crypto');
const { bytesToBigInt } = require('./encoding');
const { bitLength } = require('./bigint');

function randomBytes(length) {
  return new Uint8Array(os.randomBytes(length));
}

/** Uniform random BigInt in [0, n) via rejection sampling (no modulo bias). */
function randomBigIntBelow(n) {
  if (n <= 0n) throw new Error('Upper bound must be positive');
  const bits = bitLength(n - 1n) || 1;
  const bytes = Math.ceil(bits / 8);
  const mask = (1n << BigInt(bits)) - 1n;
  for (;;) {
    const candidate = bytesToBigInt(randomBytes(bytes)) & mask;
    if (candidate < n) return candidate;
  }
}

/** Uniform random BigInt in [min, max] (inclusive). */
function randomBigIntRange(min, max) {
  if (max < min) throw new Error('Invalid range');
  return min + randomBigIntBelow(max - min + 1n);
}

/** Uniform random integer in [0, maxExclusive). */
function randomInt(maxExclusive) {
  return os.randomInt(maxExclusive);
}

module.exports = { randomBytes, randomBigIntBelow, randomBigIntRange, randomInt };
