// backend/controllers/withdrawalController.js
const User = require('../models/User');
const Withdrawal = require('../models/Withdrawal');
const Notification = require('../models/Notification');
const { sendEmail } = require('../services/emailService');
const { toSafeString, toNumber, isValidId } = require('../utils/queryHelpers');
const {
  MAX_TX_ATTEMPTS, issueTransactionOtp, checkTransactionOtp, exposeForDemo, publicTransaction
} = require('../utils/transactionOtp');

const DETAIL_FIELDS = [
  'bankName', 'accountNumber', 'accountHolderName', 'branchName', 'routingNumber',
  'cardNumber', 'cardHolderName', 'phoneNumber'
];

/** Only known payout fields, as short strings (they are encrypted on save). */
function pickDetails(details) {
  const out = {};
  if (!details || typeof details !== 'object') return out;
  for (const key of DETAIL_FIELDS) {
    const value = toSafeString(details[key]).trim().slice(0, 80);
    if (value) out[key] = value;
  }
  return out;
}

// Request withdrawal
exports.requestWithdrawal = async (req, res) => {
  try {
    const userId = req.user.id;
    const amount = toNumber(req.body.amount);
    const method = toSafeString(req.body.method);

    // Validate amount
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ message: 'Invalid withdrawal amount' });
    }

    // Validate method
    const validMethods = ['bank', 'card', 'bkash', 'nagad'];
    if (!validMethods.includes(method)) {
      return res.status(400).json({ message: 'Invalid withdrawal method' });
    }

    // Get user wallet balance
    const user = await User.findById(userId).select('wallet');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Check if user has sufficient balance
    if (user.wallet.balance < amount) {
      return res.status(400).json({
        message: 'Insufficient balance',
        available: user.wallet.balance
      });
    }

    // Minimum withdrawal amount
    if (amount < 100) {
      return res.status(400).json({ message: 'Minimum withdrawal amount is ৳100' });
    }

    // Create the withdrawal request with a one-time code (only its HMAC is stored)
    const withdrawal = new Withdrawal({
      user: userId,
      amount,
      method,
      details: pickDetails(req.body.details),
      status: 'pending_otp'
    });
    const otp = issueTransactionOtp(withdrawal);
    await withdrawal.save(); // payout details are encrypted here

    // Send OTP via email
    try {
      const userDetails = await User.findById(userId).select('name email');
      if (userDetails) {
        await sendEmail(userDetails.email, 'withdrawal_otp', {
          userName: userDetails.name,
          otp: otp,
          amount: amount,
          method: method.toUpperCase()
        });
      }
    } catch (emailErr) {
      console.error('Error sending OTP email:', emailErr);
      // Continue even if email fails
    }

    res.status(200).json({
      message: 'OTP sent to your registered email',
      withdrawalId: withdrawal._id,
      ...exposeForDemo('withdrawal', withdrawal, otp)
    });
  } catch (error) {
    console.error('Error in requestWithdrawal:', error);
    res.status(500).json({ message: 'Failed to process withdrawal request' });
  }
};

// Verify OTP and complete withdrawal
exports.verifyWithdrawal = async (req, res) => {
  try {
    const userId = req.user.id;
    const withdrawalId = toSafeString(req.body.withdrawalId);
    const otp = toSafeString(req.body.otp).trim();

    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({ message: 'Please provide a valid 6-digit OTP' });
    }
    if (!isValidId(withdrawalId)) {
      return res.status(400).json({ message: 'Invalid withdrawal id' });
    }

    // Count the attempt first (atomically), so parallel guesses can't exceed the limit.
    // Filtering on the owner means another user's withdrawal is simply "not found".
    const withdrawal = await Withdrawal.findOneAndUpdate(
      { _id: withdrawalId, user: userId, status: 'pending_otp', otpAttempts: { $lt: MAX_TX_ATTEMPTS } },
      { $inc: { otpAttempts: 1 } },
      { new: true }
    );

    if (!withdrawal) {
      return res.status(404).json({ message: 'Withdrawal request not found or already processed' });
    }

    // Check OTP expiry
    if (new Date() > withdrawal.otpExpiry) {
      await Withdrawal.updateOne({ _id: withdrawal._id, status: 'pending_otp' }, { $set: { status: 'expired' } });
      return res.status(400).json({ message: 'OTP expired. Please request a new withdrawal.' });
    }

    // Verify OTP (constant-time HMAC comparison)
    if (!checkTransactionOtp(withdrawal, otp)) {
      const attemptsLeft = MAX_TX_ATTEMPTS - withdrawal.otpAttempts;
      if (attemptsLeft <= 0) {
        await Withdrawal.updateOne({ _id: withdrawal._id, status: 'pending_otp' }, { $set: { status: 'failed' } });
        return res.status(400).json({ message: 'Invalid OTP. Withdrawal cancelled.', attemptsLeft: 0 });
      }
      return res.status(400).json({ message: `Invalid OTP. ${attemptsLeft} attempt(s) left.`, attemptsLeft });
    }

    // Single use: only one request can claim this withdrawal.
    const claimed = await Withdrawal.findOneAndUpdate(
      { _id: withdrawal._id, status: 'pending_otp' },
      { $set: { status: 'completed', completedAt: new Date() } },
      { new: true }
    );
    if (!claimed) {
      return res.status(409).json({ message: 'This withdrawal was already processed' });
    }

    // Debit the wallet atomically; the balance check is part of the same update.
    const user = await User.findOneAndUpdate(
      { _id: userId, 'wallet.balance': { $gte: claimed.amount } },
      { $inc: { 'wallet.balance': -claimed.amount } },
      { new: true, projection: { wallet: 1 } }
    );
    if (!user) {
      await Withdrawal.updateOne({ _id: claimed._id }, { $set: { status: 'failed' }, $unset: { completedAt: 1 } });
      return res.status(400).json({ message: 'Insufficient balance' });
    }

    // Create notification
    try {
      await Notification.create({
        recipient: userId,
        type: 'withdrawal_completed',
        title: 'Withdrawal Successful',
        message: `Your withdrawal of ৳${claimed.amount} has been processed successfully.`,
        relatedId: claimed._id,
        relatedModel: 'Withdrawal'
      });
    } catch (notifErr) {
      console.error('Error creating notification:', notifErr);
    }

    res.status(200).json({
      message: 'Withdrawal completed successfully',
      withdrawal: publicTransaction(claimed),
      newBalance: user.wallet.balance
    });
  } catch (error) {
    console.error('Error in verifyWithdrawal:', error);
    res.status(500).json({ message: 'Failed to verify withdrawal' });
  }
};

// Get user withdrawal history
exports.getWithdrawalHistory = async (req, res) => {
  try {
    const userId = req.user.id;
    const limit = Math.min(Math.max(parseInt(toSafeString(req.query.limit), 10) || 20, 1), 100);
    const skip = Math.max(parseInt(toSafeString(req.query.skip), 10) || 0, 0);

    const withdrawals = await Withdrawal.find({ user: userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skip)
      .select('-otp -otpAttempts');

    const total = await Withdrawal.countDocuments({ user: userId });

    res.status(200).json({
      withdrawals: withdrawals.map(publicTransaction),
      total,
      hasMore: total > skip + withdrawals.length
    });
  } catch (error) {
    console.error('Error in getWithdrawalHistory:', error);
    res.status(500).json({ message: 'Failed to fetch withdrawal history' });
  }
};

// Get earnings and spending summary
exports.getFinancialSummary = async (req, res) => {
  try {
    const userId = req.user.id;

    const user = await User.findById(userId).select('wallet stats role');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Calculate total earnings and spending from orders
    const Order = require('../models/Order');

    let totalEarnings = 0;
    let totalSpending = 0;

    if (user.role === 'seller') {
      // Seller earnings from completed orders
      const sellerOrders = await Order.find({ 
        seller: userId, 
        status: 'completed',
        paymentStatus: 'completed'
      });
      totalEarnings = sellerOrders.reduce((sum, order) => sum + (order.sellerAmount || 0), 0);
    }

    if (user.role === 'buyer' || user.role === 'client') {
      // Buyer spending on completed and in-progress orders
      const buyerOrders = await Order.find({ 
        buyer: userId, 
        status: { $in: ['in_progress', 'delivered', 'completed'] },
        paymentStatus: 'completed'
      });
      totalSpending = buyerOrders.reduce((sum, order) => sum + order.price, 0);
    }

    // Get withdrawal stats
    const withdrawals = await Withdrawal.find({ 
      user: userId, 
      status: 'completed' 
    });
    const totalWithdrawn = withdrawals.reduce((sum, w) => sum + w.amount, 0);

    res.status(200).json({
      currentBalance: user.wallet.balance,
      totalEarnings,
      totalSpending,
      totalWithdrawn,
      pendingClearance: user.wallet.pendingClearance || 0,
      currency: user.wallet.currency || 'BDT'
    });
  } catch (error) {
    console.error('Error in getFinancialSummary:', error);
    res.status(500).json({ message: 'Failed to fetch financial summary' });
  }
};
