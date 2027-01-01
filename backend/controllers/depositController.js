// backend/controllers/depositController.js
const User = require('../models/User');
const Deposit = require('../models/Deposit');
const { sendEmail } = require('../services/emailService');
const { toSafeString, isValidId } = require('../utils/queryHelpers');
const {
  MAX_TX_ATTEMPTS, issueTransactionOtp, checkTransactionOtp, exposeForDemo, publicTransaction
} = require('../utils/transactionOtp');

const METHODS = ['bank', 'card', 'bkash', 'nagad'];
const DETAIL_FIELDS = ['phoneNumber', 'transactionId', 'lastFourDigits', 'accountNumber'];

/** Only known detail fields, as short strings (they are encrypted on save). */
function pickDetails(details) {
  const out = {};
  if (!details || typeof details !== 'object') return out;
  for (const key of DETAIL_FIELDS) {
    const value = toSafeString(details[key]).trim().slice(0, 64);
    if (value) out[key] = value;
  }
  return out;
}

// Request deposit (sends a one-time code)
exports.requestDeposit = async (req, res) => {
  try {
    const userId = req.user.id;
    const amount = Number(req.body.amount);
    const method = toSafeString(req.body.method);

    if (!Number.isFinite(amount) || amount < 100) {
      return res.status(400).json({ message: 'Minimum deposit amount is ৳100' });
    }
    if (amount > 100000) {
      return res.status(400).json({ message: 'Maximum deposit amount is ৳100,000' });
    }
    if (!METHODS.includes(method)) {
      return res.status(400).json({ message: 'Invalid payment method' });
    }

    const deposit = new Deposit({
      user: userId,
      amount,
      method,
      details: pickDetails(req.body.details),
      status: 'pending_otp'
    });
    const code = issueTransactionOtp(deposit);
    await deposit.save(); // payment details are encrypted here

    try {
      const userDetails = await User.findById(userId).select('name email');
      if (userDetails) {
        await sendEmail(userDetails.email, 'deposit_otp', {
          userName: userDetails.name,
          otp: code,
          amount,
          method: method.toUpperCase()
        });
      }
    } catch (emailErr) {
      console.error('Error sending OTP email:', emailErr);
    }

    return res.status(200).json({
      message: 'OTP sent to your registered email',
      depositId: deposit._id,
      ...exposeForDemo('deposit', deposit, code)
    });
  } catch (error) {
    console.error('Error in requestDeposit:', error);
    return res.status(500).json({ message: 'Failed to process deposit request' });
  }
};

// Verify the code and complete the deposit
exports.verifyDeposit = async (req, res) => {
  try {
    const userId = req.user.id;
    const depositId = toSafeString(req.body.depositId);
    const code = toSafeString(req.body.otp).trim();

    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ message: 'Please provide a valid 6-digit OTP' });
    }
    if (!isValidId(depositId)) {
      return res.status(400).json({ message: 'Invalid deposit id' });
    }

    // Count the attempt first (atomically), so parallel guesses can't exceed the limit.
    const deposit = await Deposit.findOneAndUpdate(
      { _id: depositId, user: userId, status: 'pending_otp', otpAttempts: { $lt: MAX_TX_ATTEMPTS } },
      { $inc: { otpAttempts: 1 } },
      { new: true }
    );
    if (!deposit) {
      return res.status(404).json({ message: 'Deposit request not found or already processed' });
    }

    if (new Date() > deposit.otpExpiry) {
      await Deposit.updateOne({ _id: deposit._id, status: 'pending_otp' }, { $set: { status: 'expired', failureReason: 'OTP expired' } });
      return res.status(400).json({ message: 'OTP has expired. Please request a new deposit.' });
    }

    if (!checkTransactionOtp(deposit, code)) {
      const attemptsLeft = MAX_TX_ATTEMPTS - deposit.otpAttempts;
      if (attemptsLeft <= 0) {
        await Deposit.updateOne({ _id: deposit._id, status: 'pending_otp' }, { $set: { status: 'failed', failureReason: 'Too many wrong codes' } });
        return res.status(400).json({ message: 'Invalid OTP. Transaction failed.', attemptsLeft: 0 });
      }
      return res.status(400).json({ message: `Invalid OTP. ${attemptsLeft} attempt(s) left.`, attemptsLeft });
    }

    // Single use: only one request can move the deposit to "completed".
    const completed = await Deposit.findOneAndUpdate(
      { _id: deposit._id, status: 'pending_otp' },
      { $set: { status: 'completed', completedAt: new Date() } },
      { new: true }
    );
    if (!completed) {
      return res.status(409).json({ message: 'This deposit was already processed' });
    }

    const user = await User.findByIdAndUpdate(userId, { $inc: { 'wallet.balance': deposit.amount } }, { new: true });

    try {
      const Notification = require('../models/Notification');
      await Notification.create({
        recipient: userId,
        type: 'deposit_completed',
        title: 'Money Added Successfully',
        message: `৳${deposit.amount} has been added to your wallet.`,
        relatedId: deposit._id,
        relatedModel: 'Deposit'
      });
    } catch (notifErr) {
      console.error('Error creating notification:', notifErr);
    }

    return res.status(200).json({
      message: 'Money added successfully',
      newBalance: user.wallet.balance,
      amount: deposit.amount
    });
  } catch (error) {
    console.error('Error in verifyDeposit:', error);
    return res.status(500).json({ message: 'Failed to verify deposit' });
  }
};

// Get deposit history
exports.getDepositHistory = async (req, res) => {
  try {
    const userId = req.user.id;
    const limit = Math.min(Math.max(parseInt(toSafeString(req.query.limit), 10) || 20, 1), 100);
    const skip = Math.max(parseInt(toSafeString(req.query.skip), 10) || 0, 0);

    const deposits = await Deposit.find({
      user: userId,
      status: { $in: ['completed', 'failed', 'cancelled'] }
    })
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skip)
      .select('-otp -otpAttempts');

    const total = await Deposit.countDocuments({ user: userId });

    return res.status(200).json({
      deposits: deposits.map(publicTransaction),
      total,
      hasMore: total > skip + deposits.length
    });
  } catch (error) {
    console.error('Error in getDepositHistory:', error);
    return res.status(500).json({ message: 'Failed to fetch deposit history' });
  }
};
