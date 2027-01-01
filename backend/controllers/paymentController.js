// backend/controllers/paymentController.js
const User = require('../models/User');
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const Notification = require('../models/Notification');
const { sendEmail } = require('../services/emailService');
const { toSafeString, isValidId } = require('../utils/queryHelpers');
const {
  MAX_TX_ATTEMPTS, issueTransactionOtp, checkTransactionOtp, exposeForDemo, publicTransaction
} = require('../utils/transactionOtp');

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

// Request payment (generates OTP)
exports.requestPayment = async (req, res) => {
  try {
    const userId = req.user.id;
    const orderId = toSafeString(req.body.orderId);
    const method = toSafeString(req.body.method);
    if (!isValidId(orderId)) {
      return res.status(400).json({ message: 'Invalid order id' });
    }

    // Get order
    const order = await Order.findById(orderId)
      .populate('buyer', 'name email')
      .populate('seller', 'name email');

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Only buyer can make payment
    if (order.buyer._id.toString() !== userId) {
      return res.status(403).json({ message: 'Only buyer can make payment' });
    }

    // Can only pay for activated orders
    if (order.status !== 'activated') {
      return res.status(400).json({ message: 'Order must be activated before payment' });
    }

    // Check if payment deadline has passed
    if (new Date() > order.paymentDeadline) {
      return res.status(400).json({
        message: 'Payment deadline has passed. Please request an extension from the seller.'
      });
    }

    // Validate method
    if (!['bank', 'card', 'bkash', 'nagad'].includes(method)) {
      return res.status(400).json({ message: 'Invalid payment method' });
    }

    // Create the payment request with a one-time code (only its HMAC is stored)
    const payment = new Payment({
      user: userId,
      order: orderId,
      amount: order.price,
      method,
      details: pickDetails(req.body.details),
      status: 'pending_otp'
    });
    const otp = issueTransactionOtp(payment);
    await payment.save(); // payment details are encrypted here

    // Send OTP via email
    try {
      const userDetails = await User.findById(userId).select('name email');
      if (userDetails) {
        await sendEmail(userDetails.email, 'payment_otp', {
          userName: userDetails.name,
          otp: otp,
          amount: order.price,
          method: method.toUpperCase(),
          orderTitle: order.title
        });
      }
    } catch (emailErr) {
      console.error('Error sending OTP email:', emailErr);
      // Continue even if email fails
    }

    res.status(200).json({
      message: 'OTP sent to your registered email',
      paymentId: payment._id,
      amount: order.price,
      ...exposeForDemo('payment', payment, otp)
    });
  } catch (error) {
    console.error('Error in requestPayment:', error);
    res.status(500).json({ message: 'Failed to process payment request' });
  }
};

// Verify OTP and complete payment
exports.verifyPayment = async (req, res) => {
  try {
    const userId = req.user.id;
    const paymentId = toSafeString(req.body.paymentId);
    const otp = toSafeString(req.body.otp).trim();

    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({ message: 'Please provide a valid 6-digit OTP' });
    }
    if (!isValidId(paymentId)) {
      return res.status(400).json({ message: 'Invalid payment id' });
    }

    // Count the attempt first (atomically), so parallel guesses can't exceed the limit.
    const payment = await Payment.findOneAndUpdate(
      { _id: paymentId, user: userId, status: 'pending_otp', otpAttempts: { $lt: MAX_TX_ATTEMPTS } },
      { $inc: { otpAttempts: 1 } },
      { new: true }
    ).populate({
      path: 'order',
      populate: [
        { path: 'buyer', select: 'name email' },
        { path: 'seller', select: 'name email' }
      ]
    });

    if (!payment) {
      return res.status(404).json({ message: 'Payment request not found or already processed' });
    }

    // Check OTP expiry
    if (new Date() > payment.otpExpiry) {
      await Payment.updateOne({ _id: payment._id, status: 'pending_otp' }, { $set: { status: 'expired', failureReason: 'OTP expired' } });
      return res.status(400).json({ message: 'OTP has expired. Please request a new payment.' });
    }

    // Verify OTP (constant-time HMAC comparison)
    if (!checkTransactionOtp(payment, otp)) {
      const attemptsLeft = MAX_TX_ATTEMPTS - payment.otpAttempts;
      if (attemptsLeft <= 0) {
        await Payment.updateOne({ _id: payment._id, status: 'pending_otp' }, { $set: { status: 'failed', failureReason: 'Too many wrong codes' } });
        return res.status(400).json({ message: 'Invalid OTP. Payment failed.', attemptsLeft: 0 });
      }
      return res.status(400).json({ message: `Invalid OTP. ${attemptsLeft} attempt(s) left.`, attemptsLeft });
    }

    const order = payment.order;
    if (!order || order.status !== 'activated' || order.paymentStatus === 'completed') {
      await Payment.updateOne({ _id: payment._id, status: 'pending_otp' }, { $set: { status: 'failed', failureReason: 'Order is not awaiting payment' } });
      return res.status(409).json({ message: 'This order is not awaiting payment' });
    }

    // Single use: only one request can move the payment to "completed".
    const claimed = await Payment.findOneAndUpdate(
      { _id: payment._id, status: 'pending_otp' },
      { $set: { status: 'completed', completedAt: new Date() } }
    );
    if (!claimed) {
      return res.status(409).json({ message: 'This payment was already processed' });
    }

    // Claim the order too, so two different payment requests can't both pay it.
    const orderClaimed = await Order.findOneAndUpdate(
      { _id: order._id, status: 'activated', paymentStatus: { $ne: 'completed' } },
      { $set: { paymentStatus: 'completed' } }
    );
    if (!orderClaimed) {
      await Payment.updateOne({ _id: payment._id }, { $set: { status: 'failed', failureReason: 'Order already paid' }, $unset: { completedAt: 1 } });
      return res.status(409).json({ message: 'This order has already been paid' });
    }

    // Update order status to in_progress
    order.status = 'in_progress';
    order.paymentStatus = 'completed';
    order.paymentCompletedAt = new Date();
    order.startDate = new Date();

    // Calculate commission (10%) and seller amount (90%)
    const totalAmount = order.price;
    order.totalAmount = totalAmount;
    order.commission = totalAmount * 0.10;
    order.sellerAmount = totalAmount * 0.90;

    // Update the due date based on delivery days from payment completion
    order.dueDate = new Date(Date.now() + order.deliveryDays * 24 * 60 * 60 * 1000);

    await order.save();

    // Create notification for seller
    try {
      await Notification.create({
        recipient: order.seller._id,
        type: 'payment_received',
        title: 'Payment Received!',
        message: `${order.buyer.name} has completed payment for order "${order.title}". You can now start working.`,
        relatedId: order._id,
        relatedModel: 'Order'
      });
    } catch (notifErr) {
      console.error('Error creating notification:', notifErr);
    }

    // Emit socket notification
    try {
      if (global.io) {
        global.io.to(`user_${order.seller._id}`).emit('payment_completed', {
          orderId: order._id,
          title: order.title
        });
      }
    } catch (socketErr) {
      console.error('Error emitting socket notification:', socketErr);
    }

    // Send email notification to seller
    try {
      const sellerUser = await User.findById(order.seller._id).select('emailNotifications');
      if (sellerUser && sellerUser.emailNotifications) {
        const sellerAmount = order.price * 0.90;
        await sendEmail(order.seller.email, 'payment_completed', {
          sellerName: order.seller.name,
          gigTitle: order.title,
          sellerAmount: sellerAmount.toFixed(2)
        });
      }
    } catch (emailErr) {
      console.error('Error sending email:', emailErr);
    }

    res.status(200).json({
      message: 'Payment completed successfully',
      order
    });
  } catch (error) {
    console.error('Error in verifyPayment:', error);
    
    // (no error text is stored in failureReason)
    
    res.status(500).json({ message: 'Failed to verify payment' });
  }
};

// Get payment history
exports.getPaymentHistory = async (req, res) => {
  try {
    const userId = req.user.id;
    const limit = Math.min(Math.max(parseInt(toSafeString(req.query.limit), 10) || 20, 1), 100);
    const skip = Math.max(parseInt(toSafeString(req.query.skip), 10) || 0, 0);

    const payments = await Payment.find({
      user: userId,
      status: { $in: ['completed', 'failed', 'cancelled'] }
    })
      .populate('order', 'title price')
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skip)
      .select('-otp -otpAttempts');

    const total = await Payment.countDocuments({ user: userId });

    res.status(200).json({
      payments: payments.map(publicTransaction),
      total,
      hasMore: total > skip + payments.length
    });
  } catch (error) {
    console.error('Error in getPaymentHistory:', error);
    res.status(500).json({ message: 'Failed to fetch payment history' });
  }
};
