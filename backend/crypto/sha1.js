'use strict';
/**
 * SHA-1 (FIPS 180-4), implemented from scratch.
 * Used ONLY inside HMAC-SHA1 for TOTP (RFC 6238 / Google Authenticator).
 * SHA-1 collision attacks do not affect HMAC-SHA1's security as a PRF.
 */
const { toBytes } = require('./encoding');
const { mdPadding } = require('./mdPadding');

const IV = new Int32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]);
const W = new Int32Array(80);

function rotl(x, n) {
  return (x << n) | (x >>> (32 - n));
}

function compress(H, block, offset) {
  for (let i = 0; i < 16; i++) {
    const j = offset + i * 4;
    W[i] = (block[j] << 24) | (block[j + 1] << 16) | (block[j + 2] << 8) | block[j + 3];
  }
  for (let i = 16; i < 80; i++) W[i] = rotl(W[i - 3] ^ W[i - 8] ^ W[i - 14] ^ W[i - 16], 1);
  let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4];
  for (let i = 0; i < 80; i++) {
    let f;
    let k;
    if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
    else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
    else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
    else { f = b ^ c ^ d; k = 0xca62c1d6; }
    const temp = (rotl(a, 5) + f + e + k + W[i]) | 0;
    e = d; d = c; c = rotl(b, 30); b = a; a = temp;
  }
  H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0;
  H[3] = (H[3] + d) | 0; H[4] = (H[4] + e) | 0;
}

class Sha1 {
  constructor() {
    this.H = new Int32Array(IV);
    this.buffer = new Uint8Array(64);
    this.bufferLength = 0;
    this.bytesHashed = 0;
  }

  update(data) {
    const bytes = toBytes(data);
    const len = bytes.length;
    let pos = 0;
    this.bytesHashed += len;
    if (this.bufferLength > 0) {
      while (this.bufferLength < 64 && pos < len) this.buffer[this.bufferLength++] = bytes[pos++];
      if (this.bufferLength === 64) {
        compress(this.H, this.buffer, 0);
        this.bufferLength = 0;
      }
    }
    while (len - pos >= 64) {
      compress(this.H, bytes, pos);
      pos += 64;
    }
    while (pos < len) this.buffer[this.bufferLength++] = bytes[pos++];
    return this;
  }

  digest() {
    const H = new Int32Array(this.H);
    const tail = mdPadding(this.buffer, this.bufferLength, this.bytesHashed);
    for (let off = 0; off < tail.length; off += 64) compress(H, tail, off);
    const out = new Uint8Array(20);
    for (let i = 0; i < 5; i++) {
      out[i * 4] = H[i] >>> 24;
      out[i * 4 + 1] = (H[i] >>> 16) & 0xff;
      out[i * 4 + 2] = (H[i] >>> 8) & 0xff;
      out[i * 4 + 3] = H[i] & 0xff;
    }
    return out;
  }

  clone() {
    const copy = new Sha1();
    copy.H.set(this.H);
    copy.buffer.set(this.buffer);
    copy.bufferLength = this.bufferLength;
    copy.bytesHashed = this.bytesHashed;
    return copy;
  }
}
Sha1.blockSize = 64;
Sha1.outputLength = 20;

function sha1(data) {
  return new Sha1().update(data).digest();
}

module.exports = { Sha1, sha1 };
