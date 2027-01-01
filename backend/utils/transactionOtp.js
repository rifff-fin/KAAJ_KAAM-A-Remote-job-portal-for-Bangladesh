// backend/utils/transactionOtp.js
//
// One-time codes that confirm money movements (deposit, payment, withdrawal).
//  - 6 digits from the OS CSPRNG (security/otp.js), never Math.random().
//  - Stored only as HMAC-SHA256(sessionKey, "otp|tx|<Model>|<id>|<code>") in the
//    form "<kid>$<hash>", so the database never holds a usable code.
//  - 10 minutes, at most 5 attempts (counted atomically), single use.
const otp = require('../security/otp');
const { isEmailConfigured } = require('../services/emailService');

const TX_OTP_TTL_MS = 10 * 60 * 1000;
const MAX_TX_ATTEMPTS = 5;

const refOf = (doc) => `tx|${doc.constructor.modelName}|${doc._id}`;

/** Sets doc.otp (hash) and doc.otpExpiry; returns the plain code to send to the user. */
function issueTransactionOtp(doc) {
  const code = otp.generateOtp();
  const { kid, hash } = otp.hashOtp(refOf(doc), code);
  doc.otp = `${kid}$${hash}`;
  doc.otpExpiry = new Date(Date.now() + TX_OTP_TTL_MS);
  return code;
}

function checkTransactionOtp(doc, code) {
  const [kid, hash] = String(doc.otp || '').split('$');
  if (!kid || !hash) return false;
  return otp.verifyOtp(refOf(doc), String(code || ''), { kid, hash });
}

/** Development without SMTP prints the code to the server console; demos may echo it. */
function exposeForDemo(label, doc, code) {
  if (process.env.NODE_ENV !== 'production' && !isEmailConfigured()) {
    console.log(`[dev] ${label} code for ${doc._id}: ${code}`);
  }
  return process.env.DEMO_SHOW_OTP === 'true' ? { devCode: code } : {};
}

/** Copy of a transaction without the code hash and attempt counter, for API responses. */
function publicTransaction(doc) {
  const { otp: _hash, otpAttempts: _attempts, ...rest } = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return rest;
}

module.exports = { TX_OTP_TTL_MS, MAX_TX_ATTEMPTS, issueTransactionOtp, checkTransactionOtp, exposeForDemo, publicTransaction };
