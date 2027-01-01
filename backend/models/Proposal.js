const mongoose = require('mongoose');
const encryptedFields = require('../security/encryptedFields.plugin');

const proposalSchema = new mongoose.Schema({
  job: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Job',
    required: true
  },
  seller: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  coverLetter: {
    type: String,
    required: true
  },
  proposedPrice: {
    type: Number,
    required: true
  },
  deliveryDays: {
    type: Number,
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'rejected', 'withdrawn'],
    default: 'pending'
  },
  appliedAt: {
    type: Date,
    default: Date.now
  },
  respondedAt: Date,
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, { timestamps: true });

// Index for faster queries
proposalSchema.index({ job: 1, status: 1 });
proposalSchema.index({ seller: 1 });

// CSE447: user-written content is stored RSA-OAEP encrypted + HMAC-tagged.
proposalSchema.plugin(encryptedFields, {
  collection: 'proposals',
  fields: {
    coverLetter: 'rsa'
  }
});

module.exports = mongoose.model('Proposal', proposalSchema);