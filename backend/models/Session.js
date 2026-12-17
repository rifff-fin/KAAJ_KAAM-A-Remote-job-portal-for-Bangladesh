const mongoose = require('mongoose');
const encryptedFields = require('../security/encryptedFields.plugin');

// Server-side session. The browser holds a random 256-bit token in an HttpOnly
// cookie; the database holds only HMAC(sessionKey, token), so a database leak
// can't be replayed as a login.
const sessionSchema = new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true },
  kid: { type: String, required: true },           // which session HMAC key
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  role: { type: String, enum: ['buyer', 'seller', 'admin'], required: true },
  mfaMethod: { type: String, enum: ['email', 'totp', 'backup-code'] },
  uaHash: String,                                   // HMAC of the User-Agent (hijack signal)
  ip: String,                                       // encrypted (EC-ElGamal)
  userAgent: String,                                // encrypted (RSA-OAEP)
  createdAt: { type: Date, default: Date.now },
  lastSeenAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },       // absolute lifetime
  stepUpUntil: Date,                                // recent re-authentication
  revokedAt: Date,
  revokedReason: String
}, { versionKey: false });

// Expired sessions are removed by MongoDB a day after they end.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 86400 });

sessionSchema.plugin(encryptedFields, {
  collection: 'sessions',
  fields: { ip: 'ecg', userAgent: 'rsa' }
});

module.exports = mongoose.model('Session', sessionSchema);
