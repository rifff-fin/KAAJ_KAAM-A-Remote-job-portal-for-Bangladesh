'use strict';
/**
 * HMAC (RFC 2104), implemented from scratch over any of our hash classes.
 *   HMAC(K, m) = H((K' ⊕ opad) ‖ H((K' ⊕ ipad) ‖ m))
 * The inner/outer key blocks are hashed once and the states cloned per message.
 */
const { toBytes } = require('./encoding');
const { Sha256 } = require('./sha256');
const { Sha1 } = require('./sha1');

class Hmac {
  constructor(HashClass, key) {
    let k = toBytes(key);
    const blockSize = HashClass.blockSize;
    if (k.length > blockSize) k = new HashClass().update(k).digest();
    const padded = new Uint8Array(blockSize);
    padded.set(k);
    const ipad = new Uint8Array(blockSize);
    const opad = new Uint8Array(blockSize);
    for (let i = 0; i < blockSize; i++) {
      ipad[i] = padded[i] ^ 0x36;
      opad[i] = padded[i] ^ 0x5c;
    }
    this.inner = new HashClass().update(ipad);
    this.outer = new HashClass().update(opad);
  }

  /** MAC of a single message (the keyed states are reusable). */
  digest(message) {
    const innerHash = this.inner.clone().update(toBytes(message)).digest();
    return this.outer.clone().update(innerHash).digest();
  }
}

function hmacSha256(key, message) {
  return new Hmac(Sha256, key).digest(message);
}

function hmacSha1(key, message) {
  return new Hmac(Sha1, key).digest(message);
}

module.exports = { Hmac, hmacSha256, hmacSha1 };
