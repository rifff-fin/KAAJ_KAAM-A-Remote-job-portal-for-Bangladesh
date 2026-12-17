'use strict';
/**
 * Prime generation for RSA: trial division by small primes, then Miller–Rabin.
 * A composite passes one Miller–Rabin round with probability ≤ 1/4,
 * so 40 rounds give an error bound of 4^-40 = 2^-80.
 */
const { modPow } = require('./bigint');
const { randomBytes, randomBigIntRange } = require('./random');
const { bytesToBigInt } = require('./encoding');

function sieve(limit) {
  const isComposite = new Uint8Array(limit + 1);
  const primes = [];
  for (let i = 2; i <= limit; i++) {
    if (!isComposite[i]) {
      primes.push(BigInt(i));
      for (let j = i * i; j <= limit; j += i) isComposite[j] = 1;
    }
  }
  return primes;
}

const SMALL_PRIMES = sieve(2000);

function millerRabinRound(n, d, s, a) {
  let x = modPow(a, d, n);
  if (x === 1n || x === n - 1n) return true;
  for (let r = 1; r < s; r++) {
    x = (x * x) % n;
    if (x === n - 1n) return true;
  }
  return false; // a is a witness: n is definitely composite
}

function isProbablePrime(n, rounds = 40) {
  if (n < 2n) return false;
  for (const p of SMALL_PRIMES) {
    if (n === p) return true;
    if (n % p === 0n) return false;
  }
  // n - 1 = 2^s · d with d odd
  let d = n - 1n;
  let s = 0;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    s++;
  }
  for (let i = 0; i < rounds; i++) {
    const a = randomBigIntRange(2n, n - 2n);
    if (!millerRabinRound(n, d, s, a)) return false;
  }
  return true;
}

/** Random prime of exactly `bits` bits with the top two bits set (so p·q has 2·bits bits). */
function generatePrime(bits) {
  if (bits % 8 !== 0 || bits < 16) throw new Error('Bit length must be a multiple of 8');
  const bytes = bits / 8;
  for (;;) {
    const candidate = randomBytes(bytes);
    candidate[0] |= 0xc0;
    candidate[bytes - 1] |= 0x01;
    const n = bytesToBigInt(candidate);
    if (isProbablePrime(n)) return n;
  }
}

module.exports = { isProbablePrime, generatePrime, millerRabinRound, SMALL_PRIMES };
