'use strict';
/**
 * EC-ElGamal encryption on secp256k1, from scratch. Purely asymmetric: no AES,
 * no ECIES. Messages are mapped to curve points with Koblitz's method.
 *
 *   Encrypt chunk M with public key Q:  pick fresh k,  C1 = k·G,  C2 = M + k·Q
 *   Decrypt with private key d:          M = C2 − d·C1
 *
 * Encoding: message bytes are padded (0x80 then zeros) to a multiple of 30 bytes.
 * Each 30-byte chunk m becomes the first point with x = 256·m + j (j = 0..255).
 * Each chunk is stored as compressed C1 (33 B) ‖ compressed C2 (33 B) = 66 B.
 */
const ecc = require('./ecc');
const { randomBigIntRange } = require('./random');
const { bytesToBigInt, bigIntToBytes, concatBytes } = require('./encoding');

const CHUNK_SIZE = 30;
const KOBLITZ_K = 256n;
const BLOCK_SIZE = 66;

class ElGamalDecryptionError extends Error {
  constructor() {
    super('EC-ElGamal decryption error');
    this.name = 'ElGamalDecryptionError';
  }
}

function pad(bytes) {
  const padLength = CHUNK_SIZE - (bytes.length % CHUNK_SIZE); // 1..30
  const out = new Uint8Array(bytes.length + padLength);
  out.set(bytes);
  out[bytes.length] = 0x80;
  return out;
}

function unpad(bytes) {
  let i = bytes.length - 1;
  while (i >= 0 && bytes[i] === 0x00) i--;
  if (i < 0 || bytes[i] !== 0x80 || bytes.length - i > CHUNK_SIZE) throw new ElGamalDecryptionError();
  return bytes.slice(0, i);
}

/** Koblitz encoding: number m (< 2^240) → curve point with x = 256·m + j. */
function encodeChunk(chunk) {
  const m = bytesToBigInt(chunk);
  for (let j = 0n; j < KOBLITZ_K; j++) {
    const x = m * KOBLITZ_K + j;
    const y = ecc.sqrtMod(x * x * x + ecc.B);
    if (y !== null) return { x, y };
  }
  throw new Error('Koblitz encoding failed'); // probability ≈ 2^-256
}

function decodeChunk(pt) {
  const m = pt.x / KOBLITZ_K;
  if (m >= 1n << BigInt(CHUNK_SIZE * 8)) throw new ElGamalDecryptionError();
  return bigIntToBytes(m, CHUNK_SIZE);
}

function encrypt(plaintext, publicKey) {
  if (!ecc.isOnCurve(publicKey)) throw new Error('Invalid EC public key');
  const padded = pad(plaintext);
  const chunks = padded.length / CHUNK_SIZE;
  const out = new Uint8Array(chunks * BLOCK_SIZE);
  for (let i = 0; i < chunks; i++) {
    const M = encodeChunk(padded.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE));
    let C1;
    let C2;
    do {
      const k = randomBigIntRange(1n, ecc.N - 1n); // fresh k for EVERY chunk
      C1 = ecc.multiply(k, ecc.G);
      C2 = ecc.pointAdd(M, ecc.multiply(k, publicKey));
    } while (!C2);
    out.set(ecc.compressPoint(C1), i * BLOCK_SIZE);
    out.set(ecc.compressPoint(C2), i * BLOCK_SIZE + 33);
  }
  return out;
}

function decrypt(ciphertext, privateKey) {
  if (ciphertext.length === 0 || ciphertext.length % BLOCK_SIZE !== 0) throw new ElGamalDecryptionError();
  const parts = [];
  for (let off = 0; off < ciphertext.length; off += BLOCK_SIZE) {
    let C1;
    let C2;
    try {
      C1 = ecc.decompressPoint(ciphertext.subarray(off, off + 33));
      C2 = ecc.decompressPoint(ciphertext.subarray(off + 33, off + BLOCK_SIZE));
    } catch {
      throw new ElGamalDecryptionError();
    }
    const S = ecc.multiply(privateKey, C1); // shared mask d·C1 = k·Q
    const M = ecc.pointAdd(C2, ecc.pointNegate(S));
    if (!M) throw new ElGamalDecryptionError();
    parts.push(decodeChunk(M));
  }
  return unpad(concatBytes(...parts));
}

module.exports = {
  CHUNK_SIZE,
  BLOCK_SIZE,
  ElGamalDecryptionError,
  pad,
  unpad,
  encodeChunk,
  decodeChunk,
  encrypt,
  decrypt
};
