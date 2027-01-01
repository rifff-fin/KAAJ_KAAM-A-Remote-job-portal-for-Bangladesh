const mongoose = require('mongoose');
const encryptedFields = require('../security/encryptedFields.plugin');

// Append-only, tamper-evident security log. Each entry's `hash` is
// HMAC(auditKey, entry fields ‖ prevHash), so editing, deleting or reordering any
// entry breaks every hash after it. `auditKey` is derived from the KMS root key.
const auditLogSchema = new mongoose.Schema({
  seq: { type: Number, required: true, unique: true },
  at: { type: Date, required: true },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  actorRole: { type: String, default: null },
  action: { type: String, required: true, index: true },
  targetType: { type: String, default: null },
  targetId: { type: String, default: null },
  outcome: { type: String, enum: ['success', 'failure'], default: 'success' },
  ip: String, // encrypted (EC-ElGamal)
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  prevHash: { type: String, required: true },
  hash: { type: String, required: true }
}, { versionKey: false, minimize: false });

auditLogSchema.plugin(encryptedFields, {
  collection: 'auditlogs',
  fields: { ip: 'ecg' }
});

module.exports = mongoose.model('AuditLog', auditLogSchema);
