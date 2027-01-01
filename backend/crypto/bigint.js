'use strict';
/**
 * Number theory on BigInt, written from scratch:
 * modular reduction, square-and-multiply exponentiation, extended Euclid, inverses.
 */

function mod(a, m) {
  const r = a % m;
  return r < 0n ? r + m : r;
}

/** base^exp mod m using left-to-right square-and-multiply. */
function modPow(base, exp, m) {
  if (m === 1n) return 0n;
  if (exp < 0n) throw new Error('Negative exponent');
  let result = 1n;
  let b = mod(base, m);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return result;
}

/** Extended Euclidean algorithm: returns [g, x, y] with a*x + b*y = g = gcd(a, b). */
function egcd(a, b) {
  let [oldR, r] = [a, b];
  let [oldS, s] = [1n, 0n];
  let [oldT, t] = [0n, 1n];
  while (r !== 0n) {
    const q = oldR / r;
    [oldR, r] = [r, oldR - q * r];
    [oldS, s] = [s, oldS - q * s];
    [oldT, t] = [t, oldT - q * t];
  }
  return [oldR, oldS, oldT];
}

function gcd(a, b) {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

/** Modular inverse a^-1 mod m (throws if gcd(a, m) != 1). */
function modInv(a, m) {
  const [g, x] = egcd(mod(a, m), m);
  if (g !== 1n) throw new Error('Value is not invertible modulo m');
  return mod(x, m);
}

function bitLength(n) {
  if (n < 0n) n = -n;
  return n === 0n ? 0 : n.toString(2).length;
}

function byteLength(n) {
  return Math.ceil(bitLength(n) / 8);
}

module.exports = { mod, modPow, egcd, gcd, modInv, bitLength, byteLength };
