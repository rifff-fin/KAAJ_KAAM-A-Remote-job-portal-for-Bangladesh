// backend/models/CryptoKey.js
// One record per data key managed by the Key Management Module (kms/keyManager.js).
// Private halves / HMAC secrets are stored ONLY wrapped (EC-ElGamal under the root key).
const mongoose = require('mongoose');

const cryptoKeySchema = new mongoose.Schema({
  kid: { type: String, required: true, unique: true },          // e.g. "rsa-content-2"
  purpose: {
    type: String,
    required: true,
    enum: ['pii', 'content', 'mac', 'bidx', 'session']
  },
  algorithm: {
    type: String,
    required: true,
    enum: ['EC-secp256k1', 'RSA-2048', 'HMAC-SHA256']
  },
  version: { type: Number, required: true },
  status: {
    type: String,
    required: true,
    enum: ['active', 'decrypt-only', 'destroyed']
  },
  publicKey: { type: String, default: null },        // public, so stored in clear
  wrappedSecret: { type: String, default: null },     // EC-ElGamal ciphertext (base64url)
  fingerprint: { type: String, required: true },
  createdAt: { type: Date, required: true },
  activatedAt: { type: Date, default: null },
  retiredAt: { type: Date, default: null },
  destroyedAt: { type: Date, default: null },
  recordMac: { type: String, required: true }         // HMAC over the whole record
}, { versionKey: false });

cryptoKeySchema.index({ purpose: 1, status: 1 });

module.exports = mongoose.model('CryptoKey', cryptoKeySchema);
