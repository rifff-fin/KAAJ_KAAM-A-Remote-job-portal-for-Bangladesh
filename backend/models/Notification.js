// backend/models/Notification.js
const mongoose = require('mongoose');
const encryptedFields = require('../security/encryptedFields.plugin');

const notificationSchema = new mongoose.Schema({
  recipient: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  type: {
    type: String,
    enum: [
      'new_proposal',
      'proposal_accepted',
      'proposal_rejected',
      'order_created',
      'order_activated',
      'order_delivered',
      'order_completed',
      'new_message',
      'payment_received',
      'review_received',
      'job_posted',
      'gig_purchased',
      'meeting_invite',
      'meeting_accepted',
      'meeting_declined',
      'meeting_response',
      'meeting_started',
      'meeting_reminder',
      'meeting_cancelled',
      'meeting_rescheduled',
      'order_rejected',
      'order_auto_cancelled',
      'extension_requested',
      'deadline_extended',
      'deposit_completed',
      'withdrawal_completed'
    ],
    required: true
  },
  title: String,
  message: String,
  relatedId: {
    type: mongoose.Schema.Types.ObjectId,
    refPath: 'relatedModel'
  },
  relatedModel: {
    type: String,
    enum: ['Order', 'Proposal', 'Job', 'Gig', 'Message', 'Review', 'Conversation', 'Meeting', 'Deposit', 'Withdrawal']
  },
  isRead: {
    type: Boolean,
    default: false
  },
  readAt: Date,
  createdAt: {
    type: Date,
    default: Date.now
  }
}, { timestamps: true });

// Index for faster queries
notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

// CSE447: user-written content is stored RSA-OAEP encrypted + HMAC-tagged.
notificationSchema.plugin(encryptedFields, {
  collection: 'notifications',
  fields: {
    title: 'rsa',
    message: 'rsa'
  }
});

module.exports = mongoose.model('Notification', notificationSchema);
