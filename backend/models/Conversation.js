// backend/models/Conversation.js
const mongoose = require('mongoose');
const encryptedFields = require('../security/encryptedFields.plugin');

const conversationSchema = new mongoose.Schema({
  participants: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    }
  ],
  orderId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Order',
    default: null
  },
  gigId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Gig',
    default: null
  },
  jobId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Job',
    default: null
  },
  lastMessage: {
    text: String,
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    timestamp: Date
  },
  unreadCount: {
    type: Map,
    of: Number,
    default: new Map()
  },
  isActive: {
    type: Boolean,
    default: true
  },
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
conversationSchema.index({ participants: 1 });
conversationSchema.index({ orderId: 1 });
conversationSchema.index({ updatedAt: -1 });

// CSE447: user-written content is stored RSA-OAEP encrypted + HMAC-tagged.
conversationSchema.plugin(encryptedFields, {
  collection: 'conversations',
  fields: {
    'lastMessage.text': 'rsa'
  }
});

module.exports = mongoose.model('Conversation', conversationSchema);
