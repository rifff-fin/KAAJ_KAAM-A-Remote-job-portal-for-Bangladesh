'use strict';
/**
 * Merkle–Damgård padding shared by SHA-1 and SHA-256:
 * append 0x80, then zeros until length ≡ 56 (mod 64), then the message
 * length in bits as a 64-bit big-endian integer.
 */
function mdPadding(buffer, bufferLength, bytesHashed) {
  const total = bufferLength < 56 ? 64 : 128;
  const tail = new Uint8Array(total);
  tail.set(buffer.subarray(0, bufferLength));
  tail[bufferLength] = 0x80;
  const bitLength = bytesHashed * 8; // safe: JS numbers are exact up to 2^53
  const hi = Math.floor(bitLength / 0x100000000);
  const lo = bitLength >>> 0;
  tail[total - 8] = hi >>> 24;
  tail[total - 7] = (hi >>> 16) & 0xff;
  tail[total - 6] = (hi >>> 8) & 0xff;
  tail[total - 5] = hi & 0xff;
  tail[total - 4] = lo >>> 24;
  tail[total - 3] = (lo >>> 16) & 0xff;
  tail[total - 2] = (lo >>> 8) & 0xff;
  tail[total - 1] = lo & 0xff;
  return tail;
}

module.exports = { mdPadding };
