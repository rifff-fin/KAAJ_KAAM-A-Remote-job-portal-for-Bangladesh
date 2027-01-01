'use strict';
/**
 * PBKDF2-HMAC-SHA256 (RFC 8018), implemented from scratch.
 *   U1 = HMAC(P, S ‖ INT(i)),  Uj = HMAC(P, U(j-1)),  T_i = U1 ⊕ … ⊕ Uc
 * Optimisation: the HMAC key (the password) is fixed, so the ipad/opad blocks
 * are compressed once and every iteration costs exactly two SHA-256 compressions.
 */
const { toBytes, concatBytes, uint32BE } = require('./encoding');
const { Sha256, compress, stateToBytes, IV } = require('./sha256');
const { Hmac } = require('./hmac');

function pbkdf2Sha256(password, salt, iterations, dkLen) {
  if (!Number.isInteger(iterations) || iterations < 1) throw new Error('Invalid iteration count');
  if (!Number.isInteger(dkLen) || dkLen < 1) throw new Error('Invalid key length');

  let key = toBytes(password);
  const S = toBytes(salt);
  const prf = new Hmac(Sha256, key);
  if (key.length > 64) key = new Sha256().update(key).digest();

  // Pre-hashed inner and outer key states.
  const padded = new Uint8Array(64);
  padded.set(key);
  const block = new Uint8Array(64);
  const innerState = new Int32Array(IV);
  const outerState = new Int32Array(IV);
  for (let i = 0; i < 64; i++) block[i] = padded[i] ^ 0x36;
  compress(innerState, block, 0);
  for (let i = 0; i < 64; i++) block[i] = padded[i] ^ 0x5c;
  compress(outerState, block, 0);

  // A 32-byte message after one 64-byte key block = 96 bytes = 768 bits.
  // So each HMAC step is one final block: msg(32) ‖ 0x80 ‖ zeros ‖ len=0x0300.
  block.fill(0);
  block[32] = 0x80;
  block[62] = 0x03;
  block[63] = 0x00;

  const H = new Int32Array(8);
  const U = new Uint8Array(32);
  const T = new Uint8Array(32);
  const blocks = Math.ceil(dkLen / 32);
  const out = new Uint8Array(blocks * 32);

  for (let i = 1; i <= blocks; i++) {
    U.set(prf.digest(concatBytes(S, uint32BE(i))));
    T.set(U);
    for (let j = 1; j < iterations; j++) {
      block.set(U, 0);
      H.set(innerState);
      compress(H, block, 0);
      stateToBytes(H, U);
      block.set(U, 0);
      H.set(outerState);
      compress(H, block, 0);
      stateToBytes(H, U);
      for (let t = 0; t < 32; t++) T[t] ^= U[t];
    }
    out.set(T, (i - 1) * 32);
  }
  return out.slice(0, dkLen);
}

module.exports = { pbkdf2Sha256 };
