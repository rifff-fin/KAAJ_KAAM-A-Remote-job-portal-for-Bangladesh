const mongoose = require('mongoose');
const encryptedFields = require('../security/encryptedFields.plugin');
const { emailIndex } = require('../security/blindIndex');

// NOTE (CSE447): name/email/contact fields are stored ENCRYPTED, so they must not
// have transforms such as `lowercase`, `trim` or `match` (those would run on the
// ciphertext). Validation/normalisation happens in the controllers on plain text.
const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required']
  },
  email: {
    type: String,
    required: [true, 'Email is required']
  },
  // Blind index: HMAC(bidxKey, normalised email). Lets login find a user without
  // decrypting every email. Unique, so the same email can't register twice.
  emailIndex: {
    type: String,
    select: false
  },
  // PBKDF2-HMAC-SHA256 hash: "pbkdf2_sha256$iterations$salt$hash"
  password: {
    type: String,
    required: [true, 'Password is required'],
    select: false
  },
  passwordChangedAt: Date,
  // Two-step authentication
  twoFactor: {
    method: { type: String, enum: ['email', 'totp'], default: 'email' },
    totpSecret: { type: String, select: false },          // EC-ElGamal encrypted
    pendingTotpSecret: { type: String, select: false },   // during enrolment
    totpLastStep: { type: Number, default: 0, select: false }, // replay protection
    totpEnabledAt: Date,
    backupCodes: { type: [String], select: false }        // HMAC hashes, single use
  },
  failedLogins: { type: Number, default: 0, select: false },
  lockedUntil: { type: Date, select: false },
  role: { 
    type: String, 
    enum: ['buyer', 'seller', 'admin'], 
    default: 'seller'
  },
  profile: {
    name: String,
    bio: String,
    avatar: String,
    skills: [String],
    level: { type: Number, default: 1 },
    earnings: { type: Number, default: 0 },
    location: String,
    phone: String,
    website: String,
    hourlyRate: Number,
    availability: {
      type: String,
      enum: ['available', 'unavailable', 'part-time'],
      default: 'available'
    },
    // New fields for enhanced profiles
    languages: [{
      name: String,
      proficiency: {
        type: String,
        enum: ['native', 'fluent', 'conversational', 'basic']
      }
    }],
    experience: [{
      title: String,
      company: String,
      type: {
        type: String,
        enum: ['freelance', 'company']
      },
      startDate: Date,
      endDate: Date,
      current: Boolean,
      description: String
    }],
    education: [{
      degree: String,
      institute: String,
      year: Number
    }],
    responseTime: {
      type: String,
      default: 'Within 24 hours'
    },
    // Client-specific fields
    companyName: String,
    industry: String,
    projectPreferences: {
      budgetRange: String,
      projectSize: {
        type: String,
        enum: ['small', 'medium', 'large', 'long-term']
      }
    }
  },
  badges: [{
    type: {
      type: String,
      enum: ['top_rated', 'on_time_delivery', 'great_communicator', 'payment_verified', 'fast_responder', 'repeat_client']
    },
    earnedAt: {
      type: Date,
      default: Date.now
    }
  }],
  rating: {
    average: { type: Number, default: 0 },
    count: { type: Number, default: 0 },
    breakdown: {
      communication: { type: Number, default: 0 },
      quality: { type: Number, default: 0 },
      timeliness: { type: Number, default: 0 },
      professionalism: { type: Number, default: 0 },
      // Client-specific breakdown
      clientBehavior: { type: Number, default: 0 },
      clearInstructions: { type: Number, default: 0 },
      paymentOnTime: { type: Number, default: 0 }
    }
  },
  stats: {
    totalOrders: { type: Number, default: 0 },
    completedOrders: { type: Number, default: 0 },
    cancelledOrders: { type: Number, default: 0 },
    totalEarnings: { type: Number, default: 0 },
    xp: { type: Number, default: 0 },
    // New stats
    avgDeliveryTime: { type: Number, default: 0 }, // in hours
    repeatClients: { type: Number, default: 0 },
    totalFreelancersHired: { type: Number, default: 0 },
    repeatHires: { type: Number, default: 0 },
    avgPaymentTime: { type: Number, default: 0 } // in hours
  },
  wallet: {
    balance: { type: Number, default: 0 },
    currency: { type: String, default: 'BDT' }
  },
  emailNotifications: {
    type: Boolean,
    default: true
  },
  isVerified: {
    type: Boolean,
    default: false
  },
  verificationToken: String,
  verificationTokenExpiry: Date,
  isActive: {
    type: Boolean,
    default: true
  },
  isSuspended: {
    type: Boolean,
    default: false
  },
  suspensionReason: String,
  blockedUsers: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  following: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  followers: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  reportedBy: [{
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    reason: String,
    reportedAt: {
      type: Date,
      default: Date.now
    }
  }],
  lastLogin: Date,
  lastActive: {
    type: Date,
    default: Date.now
  },
  createdAt: { 
    type: Date, 
    default: Date.now 
  }
}, { timestamps: true });

// Index for faster lookups (email is encrypted, so uniqueness is on the blind index)
userSchema.index({ emailIndex: 1 }, { unique: true, sparse: true });
userSchema.index({ role: 1 });

// CSE447: who-you-are fields → EC-ElGamal; free text → RSA-OAEP; all HMAC-tagged.
userSchema.plugin(encryptedFields, {
  collection: 'users',
  fields: {
    name: 'ecg',
    email: 'ecg',
    'profile.name': 'ecg',
    'profile.phone': 'ecg',
    'profile.location': 'ecg',
    'profile.website': 'ecg',
    'profile.companyName': 'ecg',
    'twoFactor.totpSecret': 'ecg',
    'twoFactor.pendingTotpSecret': 'ecg',
    'profile.bio': 'rsa',
    'profile.experience[].title': 'rsa',
    'profile.experience[].company': 'rsa',
    'profile.experience[].description': 'rsa',
    'profile.education[].degree': 'rsa',
    'profile.education[].institute': 'rsa',
    suspensionReason: 'rsa',
    'reportedBy[].reason': 'rsa'
  },
  blindIndexes: { emailIndex: { from: 'email', compute: emailIndex } },
  searchable: ['name', 'profile.name']
});
userSchema.index({ 'profile.skills': 1 });

// Method to update last active
userSchema.methods.updateLastActive = function() {
  this.lastActive = new Date();
  return this.save();
};

module.exports = mongoose.model('User', userSchema);