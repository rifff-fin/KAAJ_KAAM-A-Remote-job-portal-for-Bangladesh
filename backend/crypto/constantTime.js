'use strict';
/**
 * Constant-time comparison: always looks at every byte and never returns early,
 * so response time does not reveal how many leading bytes of a MAC/OTP matched.
 */
const { toBytes } = require('./encoding');

function timingSafeEqual(a, b) {
  const x = toBytes(a);
  const y = toBytes(b);
  if (x.length !== y.length) return false; // lengths of tags/codes are public
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

module.exports = { timingSafeEqual };
