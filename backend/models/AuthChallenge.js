const mongoose = require('mongoose');

// A pending second factor: created after the password check (login), at signup
// (email verification) or for step-up re-authentication. The client only holds a
// random challengeId; we store its SHA-256 (`lookup`) and an HMAC of the code.
const authChallengeSchema = new mongoose.Schema({
  lookup: { type: String, required: true, unique: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  purpose: { type: String, enum: ['login', 'signup', 'step-up'], required: true },
  method: { type: String, enum: ['email', 'totp'], required: true },
  codeHash: String,
  codeKid: String,
  attempts: { type: Number, default: 0 },
  maxAttempts: { type: Number, default: 5 },
  resendCount: { type: Number, default: 0 },
  resendAvailableAt: Date,
  session: { type: mongoose.Schema.Types.ObjectId, ref: 'Session' }, // step-up only
  consumedAt: Date,
  expiresAt: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now }
}, { versionKey: false });

// MongoDB deletes challenges an hour after they expire.
authChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

module.exports = mongoose.model('AuthChallenge', authChallengeSchema);
