'use strict';
/**
 * Elliptic-curve arithmetic on secp256k1 (y² = x³ + 7 over F_p), from scratch.
 *  - Points are { x, y } (affine) or null for the point at infinity O.
 *  - Internally Jacobian coordinates (X, Y, Z) ↔ (X/Z², Y/Z³) avoid a modular
 *    inversion on every addition/doubling.
 *  - Scalar multiplication uses a Montgomery ladder (one add + one double per bit,
 *    whatever the bit value).
 */
const { mod, modPow, modInv } = require('./bigint');
const { randomBigIntRange } = require('./random');
const { bytesToBigInt, bigIntToBytes, bytesToHex, hexToBytes } = require('./encoding');

const P = 2n ** 256n - 2n ** 32n - 977n;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const B = 7n;
const G = Object.freeze({
  x: 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
  y: 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n
});

const fmod = (a) => mod(a, P);

function isOnCurve(pt) {
  if (!pt) return false;
  const { x, y } = pt;
  if (x < 0n || x >= P || y < 0n || y >= P) return false;
  return fmod(y * y - (x * x * x + B)) === 0n;
}

/** Square root mod p. Works directly because p ≡ 3 (mod 4): y = a^((p+1)/4). */
const SQRT_EXP = (P + 1n) / 4n;
function sqrtMod(a) {
  const y = modPow(a, SQRT_EXP, P);
  return (y * y) % P === fmod(a) ? y : null;
}

/* ── Jacobian arithmetic (a = 0) ─────────────────────────────── */
const J_INF = Object.freeze([0n, 1n, 0n]);

function toJacobian(pt) {
  return pt ? [pt.x, pt.y, 1n] : J_INF;
}

function fromJacobian([X, Y, Z]) {
  if (Z === 0n) return null;
  const zInv = modInv(Z, P);
  const zInv2 = (zInv * zInv) % P;
  return { x: (X * zInv2) % P, y: (((Y * zInv2) % P) * zInv) % P };
}

function jDouble([X, Y, Z]) {
  if (Z === 0n || Y === 0n) return J_INF;
  const YY = (Y * Y) % P;
  const S = (4n * X * YY) % P;
  const M = (3n * X * X) % P; // + a·Z⁴, but a = 0
  const X3 = fmod(M * M - 2n * S);
  const Y3 = fmod(M * (S - X3) - 8n * YY * YY);
  const Z3 = (2n * Y * Z) % P;
  return [X3, Y3, Z3];
}

function jAdd(A, Bp) {
  if (A[2] === 0n) return Bp;
  if (Bp[2] === 0n) return A;
  const Z1Z1 = (A[2] * A[2]) % P;
  const Z2Z2 = (Bp[2] * Bp[2]) % P;
  const U1 = (A[0] * Z2Z2) % P;
  const U2 = (Bp[0] * Z1Z1) % P;
  const S1 = (((A[1] * Bp[2]) % P) * Z2Z2) % P;
  const S2 = (((Bp[1] * A[2]) % P) * Z1Z1) % P;
  if (U1 === U2) return S1 === S2 ? jDouble(A) : J_INF; // P + P, or P + (−P)
  const H = fmod(U2 - U1);
  const R = fmod(S2 - S1);
  const HH = (H * H) % P;
  const HHH = (H * HH) % P;
  const V = (U1 * HH) % P;
  const X3 = fmod(R * R - HHH - 2n * V);
  const Y3 = fmod(R * (V - X3) - S1 * HHH);
  const Z3 = (((A[2] * Bp[2]) % P) * H) % P;
  return [X3, Y3, Z3];
}

/* ── Public point operations ─────────────────────────────────── */

function pointAdd(p1, p2) {
  return fromJacobian(jAdd(toJacobian(p1), toJacobian(p2)));
}

function pointNegate(pt) {
  return pt ? { x: pt.x, y: fmod(-pt.y) } : null;
}

function pointEquals(p1, p2) {
  if (!p1 || !p2) return p1 === p2;
  return p1.x === p2.x && p1.y === p2.y;
}

/** k·P with a Montgomery ladder over the 256 bits of k. */
function multiply(k, pt) {
  const scalar = mod(k, N);
  if (scalar === 0n || !pt) return null;
  const bits = scalar.toString(2).padStart(256, '0');
  let R0 = J_INF;
  let R1 = toJacobian(pt);
  for (let i = 0; i < 256; i++) {
    if (bits[i] === '1') {
      R0 = jAdd(R0, R1);
      R1 = jDouble(R1);
    } else {
      R1 = jAdd(R0, R1);
      R0 = jDouble(R0);
    }
  }
  return fromJacobian(R0);
}

/* ── Encodings ───────────────────────────────────────────────── */

/** SEC1 compressed form: 0x02/0x03 (parity of y) ‖ x (32 bytes). */
function compressPoint(pt) {
  if (!pt) throw new Error('Cannot encode the point at infinity');
  const out = new Uint8Array(33);
  out[0] = pt.y & 1n ? 0x03 : 0x02;
  out.set(bigIntToBytes(pt.x, 32), 1);
  return out;
}

function decompressPoint(bytes) {
  if (!bytes || bytes.length !== 33 || (bytes[0] !== 0x02 && bytes[0] !== 0x03)) {
    throw new Error('Invalid compressed point');
  }
  const x = bytesToBigInt(bytes.subarray(1));
  if (x >= P) throw new Error('Invalid point: x out of range');
  let y = sqrtMod(x * x * x + B);
  if (y === null) throw new Error('Invalid point: not on the curve');
  if ((y & 1n) !== BigInt(bytes[0] & 1)) y = P - y;
  const pt = { x, y };
  if (!isOnCurve(pt)) throw new Error('Invalid point: not on the curve');
  return pt;
}

/* ── Keys ────────────────────────────────────────────────────── */

function generateKeyPair() {
  const privateKey = randomBigIntRange(1n, N - 1n);
  return { privateKey, publicKey: multiply(privateKey, G) };
}

function getPublicKey(privateKey) {
  return multiply(privateKey, G);
}

function publicKeyToString(pt) {
  return `ec:secp256k1:${bytesToHex(compressPoint(pt))}`;
}

function publicKeyFromString(str) {
  const [tag, curve, hex] = String(str).split(':');
  if (tag !== 'ec' || curve !== 'secp256k1' || !hex) throw new Error('Invalid EC public key string');
  return decompressPoint(hexToBytes(hex));
}

function privateKeyToSecret(d) {
  return bigIntToBytes(d, 32);
}

function privateKeyFromSecret(bytes) {
  const d = bytesToBigInt(bytes);
  if (d <= 0n || d >= N) throw new Error('Invalid EC private key');
  return d;
}

module.exports = {
  P, N, G, B,
  isOnCurve,
  sqrtMod,
  pointAdd,
  pointNegate,
  pointEquals,
  multiply,
  compressPoint,
  decompressPoint,
  generateKeyPair,
  getPublicKey,
  publicKeyToString,
  publicKeyFromString,
  privateKeyToSecret,
  privateKeyFromSecret
};
