// backend/controllers/orderController.js
const fs = require('fs');
const cloudinary = require('../config/cloudinary');
const Order = require('../models/Order');
const Conversation = require('../models/Conversation');
const Gig = require('../models/Gig');
const Job = require('../models/Job');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { sendEmail } = require('../services/emailService');
const {
  toSafeString, toInt, toBool, isValidId, invalidId, idOf, sendServerError
} = require('../utils/queryHelpers');

const DAY_MS = 24 * 60 * 60 * 1000;

// Counterparty fields returned with an order. Contact details (email/phone) are
// not returned: they are only read server-side to send notification emails.
const PARTY_FIELDS = 'name profile.avatar';
const PARTY_FIELDS_WITH_RATING = 'name profile.avatar rating';
// Job fields shown with an order (not other applicants' private messages).
const ORDER_JOB_FIELDS = 'title description category budget budgetType deadline skills tags status postedBy hiredFreelancer';

/** Email address + preference of a user, read server-side only (never sent to clients). */
const emailTarget = (userId) => User.findById(idOf(userId)).select('name email emailNotifications');

/** Notifications must never break the main action (e.g. an unknown type in the enum). */
async function notify(data) {
  try {
    return await Notification.create(data);
  } catch (err) {
    console.error('Error creating notification:', err);
    return null;
  }
}

/**
 * Keep a job in step with the hired freelancer's order. Orders of applicants who
 * were not hired never change the job. (Plain fields: atomic update is fine.)
 */
const updateHiredJob = (order, fields) => Job.updateOne(
  { _id: idOf(order.job), hiredFreelancer: idOf(order.seller) },
  { $set: fields }
);

/** Uploads delivery files and returns their URLs (the temporary local copies are always removed). */
async function uploadDeliveryFiles(files) {
  try {
    return await Promise.all(files.map(async (file) => {
      const result = await cloudinary.uploader.upload(file.path, {
        folder: 'kaaj-kaam/deliveries',
        resource_type: file.mimetype.startsWith('image/') ? 'image' : 'raw',
        use_filename: true,
        filename_override: file.originalname
      });
      return result.secure_url;
    }));
  } finally {
    files.forEach((file) => fs.unlink(file.path, () => {}));
  }
}

// ────── Create Order from Gig ──────
const createOrderFromGig = async (req, res) => {
  try {
    const gigId = toSafeString(req.body.gigId);
    const buyerId = req.user.id;
    if (!isValidId(gigId)) return invalidId(res, 'gig id');

    const gig = await Gig.findById(gigId).populate('seller', 'name');
    if (!gig) {
      return res.status(404).json({ message: 'Gig not found' });
    }

    if (!gig.seller) {
      return res.status(404).json({ message: 'Seller not found' });
    }

    if (gig.seller._id.toString() === buyerId) {
      return res.status(400).json({ message: 'Cannot order your own gig' });
    }

    // Get price tier or use base price
    let price = gig.basePrice;
    let deliveryDays = gig.deliveryDays;

    const tierIndex = toInt(req.body.priceId, { def: -1, min: -1, max: 1000 });
    if (tierIndex >= 0 && gig.priceTiers.length > 0) {
      const tier = gig.priceTiers[tierIndex];
      if (tier) {
        price = tier.price;
        deliveryDays = tier.deliveryDays;
      }
    }

    // Prevent duplicate in-process orders for the same gig by the same buyer
    const existingInProcess = await Order.findOne({
      buyer: buyerId,
      gig: gigId,
      status: { $in: ['pending', 'activated'] }
    });
    if (existingInProcess) {
      return res.status(409).json({ message: 'Order already in process' });
    }

    // Create conversation
    const conversation = await Conversation.create({
      participants: [buyerId, gig.seller._id],
      gigId
    });

    // Create order
    const order = await Order.create({
      buyer: buyerId,
      seller: gig.seller._id,
      gig: gigId,
      title: gig.title,
      description: gig.description,
      price,
      deliveryDays,
      dueDate: new Date(Date.now() + deliveryDays * DAY_MS),
      conversationId: conversation._id,
      status: 'pending'
    });

    // Create notification for seller
    const buyer = await User.findById(buyerId).select('name');
    const notification = await notify({
      recipient: gig.seller._id,
      type: 'gig_purchased',
      title: `New order for "${gig.title}"`,
      message: `${buyer ? buyer.name : 'A buyer'} ordered your gig`,
      relatedId: order._id,
      relatedModel: 'Order'
    });

    // Emit socket notification
    if (global.io && notification) {
      global.io.to(`user_${gig.seller._id}`).emit('new_notification', notification);
    }

    // Update gig stats (plain counters: atomic updates are fine)
    await Gig.findByIdAndUpdate(gigId, {
      $inc: { 'stats.orders': 1 }
    });

    // Update buyer's total orders
    await User.findByIdAndUpdate(buyerId, {
      $inc: { 'stats.totalOrders': 1 }
    });

    res.status(201).json(order);
  } catch (err) {
    return sendServerError(res, err, 'Error in createOrderFromGig');
  }
};

// ────── Create Order from Job Proposal ──────
const createOrderFromProposal = async (req, res) => {
  try {
    const proposalId = toSafeString(req.body.proposalId);
    const buyerId = req.user.id;
    if (!isValidId(proposalId)) return invalidId(res, 'proposal id');

    const Proposal = require('../models/Proposal');
    const proposal = await Proposal.findById(proposalId)
      .populate('job', 'title description postedBy')
      .populate('seller', 'name');

    if (!proposal || !proposal.job || !proposal.seller) {
      return res.status(404).json({ message: 'Proposal not found' });
    }

    if (proposal.job.postedBy.toString() !== buyerId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    // Prevent duplicate in-process orders for the same job/proposal by the same buyer and seller
    const existingJobOrder = await Order.findOne({
      buyer: buyerId,
      seller: proposal.seller._id,
      job: proposal.job._id,
      status: { $in: ['pending', 'activated'] }
    });
    if (existingJobOrder) {
      return res.status(409).json({ message: 'Order already in process' });
    }

    // Create conversation
    const conversation = await Conversation.create({
      participants: [buyerId, proposal.seller._id],
      jobId: proposal.job._id
    });

    // Create order
    const order = await Order.create({
      buyer: buyerId,
      seller: proposal.seller._id,
      job: proposal.job._id,
      title: proposal.job.title,
      description: proposal.job.description,
      price: proposal.proposedPrice,
      deliveryDays: proposal.deliveryDays,
      dueDate: new Date(Date.now() + proposal.deliveryDays * DAY_MS),
      conversationId: conversation._id,
      status: 'activated', // Start as activated for job-based orders
      activatedAt: new Date(),
      paymentDeadline: new Date(Date.now() + 7 * DAY_MS) // 7 days to complete payment
    });

    // Update proposal status (plain field: atomic update is fine)
    await Proposal.findByIdAndUpdate(proposalId, { status: 'accepted', respondedAt: new Date() });

    // Update buyer's total orders
    await User.findByIdAndUpdate(buyerId, {
      $inc: { 'stats.totalOrders': 1 }
    });

    // Create notification
    await notify({
      recipient: proposal.seller._id,
      type: 'proposal_accepted',
      title: 'Your proposal was accepted!',
      message: `Your proposal for "${proposal.job.title}" has been accepted`,
      relatedId: order._id,
      relatedModel: 'Order'
    });

    res.status(201).json(order);
  } catch (err) {
    return sendServerError(res, err, 'Error in createOrderFromProposal');
  }
};

// ────── Get Orders ──────
const getOrders = async (req, res) => {
  try {
    const userId = req.user.id;
    const role = toSafeString(req.query.role) || 'buyer';
    const status = toSafeString(req.query.status, 50);
    const limit = toInt(req.query.limit, { def: 20, min: 1, max: 100 });
    const skip = toInt(req.query.skip, { def: 0, min: 0, max: 100000 });

    const query = role === 'buyer' ? { buyer: userId } : { seller: userId };
    if (status) query.status = status;

    const orders = await Order.find(query)
      .populate('buyer', PARTY_FIELDS)
      .populate('seller', PARTY_FIELDS)
      .populate('gig', 'title')
      .populate('job', 'title')
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skip);

    const total = await Order.countDocuments(query);

    res.json({
      orders,
      total,
      hasMore: skip + limit < total
    });
  } catch (err) {
    return sendServerError(res, err, 'Error in getOrders');
  }
};

// ────── Get Order Details ──────
const getOrderDetails = async (req, res) => {
  try {
    const { orderId } = req.params;
    const userId = req.user.id;

    if (!isValidId(orderId)) return invalidId(res, 'order id');

    const order = await Order.findById(orderId)
      .populate('buyer', PARTY_FIELDS_WITH_RATING)
      .populate('seller', PARTY_FIELDS_WITH_RATING)
      .populate('gig')
      .populate('job', ORDER_JOB_FIELDS)
      .populate('conversationId');

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Check authorization
    if (
      idOf(order.buyer) !== userId &&
      idOf(order.seller) !== userId
    ) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    res.json(order);
  } catch (err) {
    return sendServerError(res, err, 'Error in getOrderDetails');
  }
};

// ────── Update Order Status ──────
// Only the order's buyer/seller may change it, and only through these transitions:
//   completed  – seller, from in_progress
//   cancelled  – buyer or seller, unless already completed/cancelled
// (activation, payment, delivery and acceptance have their own endpoints).
const STATUS_RULES = {
  completed: { who: 'seller', from: ['in_progress'], error: 'Order must be in progress before completion' },
  cancelled: { who: 'party', from: ['pending', 'activated', 'in_progress', 'delivered', 'disputed'], error: 'Cannot cancel this order' }
};

const updateOrderStatus = async (req, res) => {
  try {
    const { orderId } = req.params;
    const status = toSafeString(req.body.status, 50);
    const userId = req.user.id;

    if (!isValidId(orderId)) return invalidId(res, 'order id');

    const order = await Order.findById(orderId).populate('job', '_id');
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const isBuyer = order.buyer.toString() === userId;
    const isSeller = order.seller.toString() === userId;
    if (!isBuyer && !isSeller) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const rule = STATUS_RULES[status];
    if (!rule) {
      return res.status(400).json({ message: 'Invalid status' });
    }

    // Only seller can mark as completed
    if (rule.who === 'seller' && !isSeller) {
      return res.status(403).json({ message: 'Only seller can mark as completed' });
    }

    // Validate status transitions
    if (!rule.from.includes(order.status)) {
      return res.status(400).json({ message: rule.error });
    }

    order.status = status;
    if (status === 'completed') {
      order.completionDate = new Date();
    }

    await order.save();

    // Cancelling the hired freelancer's order re-opens the job; completing it closes the job
    if (order.job) {
      await updateHiredJob(order, status === 'cancelled'
        ? { hiredFreelancer: null, status: 'open' }
        : { status: 'completed' });
    }

    // Update user stats when order is completed
    if (status === 'completed') {
      // Update seller's completed orders and earnings
      await User.findByIdAndUpdate(order.seller, {
        $inc: {
          'stats.completedOrders': 1,
          'stats.totalEarnings': order.price
        }
      });

      // Update buyer's completed orders
      await User.findByIdAndUpdate(order.buyer, {
        $inc: { 'stats.completedOrders': 1 }
      });
    }

    // Update cancelled stats if order is cancelled
    if (status === 'cancelled') {
      await User.findByIdAndUpdate(order.seller, {
        $inc: { 'stats.cancelledOrders': 1 }
      });

      await User.findByIdAndUpdate(order.buyer, {
        $inc: { 'stats.cancelledOrders': 1 }
      });
    }

    // Notify the other party
    const recipient = isSeller ? order.buyer : order.seller;
    await notify({
      recipient,
      type: 'order_completed',
      title: `Order ${status}`,
      message: `Order "${order.title}" has been ${status}`,
      relatedId: order._id,
      relatedModel: 'Order'
    });

    res.json(order);
  } catch (err) {
    return sendServerError(res, err, 'Error in updateOrderStatus');
  }
};

// ────── Cancel Order ──────
const cancelOrder = async (req, res) => {
  try {
    const { orderId } = req.params;
    const userId = req.user.id;
    if (!isValidId(orderId)) return invalidId(res, 'order id');

    const order = await Order.findById(orderId).populate('job', '_id');
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (
      order.buyer.toString() !== userId &&
      order.seller.toString() !== userId
    ) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    if (order.status === 'completed') {
      return res.status(400).json({ message: 'Cannot cancel completed order' });
    }

    if (order.status === 'cancelled') {
      return res.status(400).json({ message: 'Order is already cancelled' });
    }

    // (The Order schema has no cancellationReason field, so a reason is not stored.)
    order.status = 'cancelled';
    await order.save();

    // If this was the hired freelancer's order, re-open the job
    if (order.job) {
      await updateHiredJob(order, { hiredFreelancer: null, status: 'open' });
    }

    // Update cancelled stats
    await User.findByIdAndUpdate(order.seller, {
      $inc: { 'stats.cancelledOrders': 1 }
    });

    await User.findByIdAndUpdate(order.buyer, {
      $inc: { 'stats.cancelledOrders': 1 }
    });

    res.json(order);
  } catch (err) {
    return sendServerError(res, err, 'Error in cancelOrder');
  }
};

// ────── Seller Accept Order ──────
const acceptOrder = async (req, res) => {
  try {
    const { orderId } = req.params;
    const userId = req.user.id;
    if (!isValidId(orderId)) return invalidId(res, 'order id');

    const order = await Order.findById(orderId)
      .populate('buyer', PARTY_FIELDS)
      .populate('seller', PARTY_FIELDS);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Only seller can accept
    if (idOf(order.seller) !== userId) {
      return res.status(403).json({ message: 'Only seller can accept order' });
    }

    // Can only accept pending orders
    if (order.status !== 'pending') {
      return res.status(400).json({ message: 'Order is not in pending status' });
    }

    // Update order status to activated and set payment deadline (7 days)
    order.status = 'activated';
    order.activatedAt = new Date();
    order.paymentDeadline = new Date(Date.now() + 7 * DAY_MS); // 7 days from now

    await order.save();

    // Create notification for buyer
    try {
      await Notification.create({
        recipient: order.buyer._id,
        type: 'order_activated',
        title: 'Order Accepted!',
        message: `${order.seller.name} has accepted your order "${order.title}". Please complete payment within 7 days.`,
        relatedId: order._id,
        relatedModel: 'Order'
      });
    } catch (notifErr) {
      console.error('Error creating notification:', notifErr);
      // Continue even if notification fails
    }

    // Emit socket notification
    try {
      if (global.io) {
        global.io.to(`user_${order.buyer._id}`).emit('order_activated', {
          orderId: order._id,
          title: order.title,
          paymentDeadline: order.paymentDeadline
        });
      }
    } catch (socketErr) {
      console.error('Error emitting socket notification:', socketErr);
      // Continue even if socket fails
    }

    // Send email notification to buyer
    try {
      const buyerUser = await emailTarget(order.buyer);
      if (buyerUser && buyerUser.emailNotifications) {
        await sendEmail(buyerUser.email, 'order_activated', {
          buyerName: order.buyer.name,
          gigTitle: order.title,
          price: order.price
        });
      }
    } catch (emailErr) {
      console.error('Error sending email:', emailErr);
      // Continue even if email fails
    }

    res.json(order);
  } catch (err) {
    return sendServerError(res, err, 'Error in acceptOrder');
  }
};

// ────── Seller Reject Order ──────
const rejectOrder = async (req, res) => {
  try {
    const { orderId } = req.params;
    const reason = toSafeString(req.body.reason, 1000).trim();
    const userId = req.user.id;
    if (!isValidId(orderId)) return invalidId(res, 'order id');

    const order = await Order.findById(orderId)
      .populate('buyer', PARTY_FIELDS)
      .populate('seller', PARTY_FIELDS);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Only seller can reject
    if (idOf(order.seller) !== userId) {
      return res.status(403).json({ message: 'Only seller can reject order' });
    }

    // Can only reject pending orders
    if (order.status !== 'pending') {
      return res.status(400).json({ message: 'Order is not in pending status' });
    }

    order.status = 'cancelled';
    await order.save();

    // Update cancelled stats
    await User.findByIdAndUpdate(order.seller, {
      $inc: { 'stats.cancelledOrders': 1 }
    });

    await User.findByIdAndUpdate(order.buyer, {
      $inc: { 'stats.cancelledOrders': 1 }
    });

    // Create notification for buyer
    await notify({
      recipient: order.buyer._id,
      type: 'order_rejected',
      title: 'Order Rejected',
      message: `${order.seller.name} has rejected your order "${order.title}". ${reason ? 'Reason: ' + reason : ''}`,
      relatedId: order._id,
      relatedModel: 'Order'
    });

    res.json({ message: 'Order rejected successfully', order });
  } catch (err) {
    return sendServerError(res, err, 'Error in rejectOrder');
  }
};

// ────── Complete Payment ──────
const completePayment = async (req, res) => {
  try {
    const { orderId } = req.params;
    const userId = req.user.id;
    if (!isValidId(orderId)) return invalidId(res, 'order id');

    const order = await Order.findById(orderId)
      .populate('buyer', PARTY_FIELDS)
      .populate('seller', PARTY_FIELDS);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Only buyer can complete payment
    if (idOf(order.buyer) !== userId) {
      return res.status(403).json({ message: 'Only buyer can complete payment' });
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

    // Check if buyer has sufficient balance
    const buyer = await User.findById(userId).select('wallet');
    if (!buyer || buyer.wallet.balance < order.price) {
      return res.status(400).json({ 
        message: 'Insufficient balance. Please add money to your wallet.',
        currentBalance: buyer?.wallet?.balance || 0,
        requiredAmount: order.price
      });
    }

    // Claim the order atomically so two concurrent requests cannot both pay
    // (paymentStatus is a plain field, so an atomic update is fine).
    const claimed = await Order.findOneAndUpdate(
      { _id: order._id, buyer: userId, status: 'activated', paymentStatus: { $ne: 'completed' } },
      { $set: { paymentStatus: 'completed' } }
    );
    if (!claimed) {
      return res.status(409).json({ message: 'Payment for this order is already being processed' });
    }

    // Deduct amount from buyer's wallet, only if the balance still covers it
    const debited = await User.findOneAndUpdate(
      { _id: userId, 'wallet.balance': { $gte: order.price } },
      { $inc: { 'wallet.balance': -order.price } }
    );
    if (!debited) {
      await Order.updateOne({ _id: order._id }, { $set: { paymentStatus: claimed.paymentStatus } });
      const latest = await User.findById(userId).select('wallet');
      return res.status(400).json({
        message: 'Insufficient balance. Please add money to your wallet.',
        currentBalance: latest?.wallet?.balance || 0,
        requiredAmount: order.price
      });
    }

    // Update order status to in_progress
    order.status = 'in_progress';
    order.paymentStatus = 'completed';
    order.paymentCompletedAt = new Date();
    order.startDate = new Date();

    // Calculate commission (10%) and seller amount (90%)
    const totalAmount = order.price;
    order.totalAmount = totalAmount;
    order.commission = totalAmount * 0.10; // 10% commission
    order.sellerAmount = totalAmount * 0.90; // 90% for seller (pending until delivery)

    // Update the due date based on delivery days from payment completion
    order.dueDate = new Date(Date.now() + order.deliveryDays * DAY_MS);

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
      const sellerUser = await emailTarget(order.seller);
      if (sellerUser && sellerUser.emailNotifications) {
        const sellerAmount = order.price * 0.90;
        await sendEmail(sellerUser.email, 'payment_completed', {
          sellerName: order.seller.name,
          gigTitle: order.title,
          sellerAmount: sellerAmount.toFixed(2)
        });
      }
    } catch (emailErr) {
      console.error('Error sending email:', emailErr);
    }

    res.json(order);
  } catch (err) {
    return sendServerError(res, err, 'Error in completePayment');
  }
};

// ────── Deliver Order (Seller submits delivery) ──────
const deliverOrder = async (req, res) => {
  try {
    const { orderId } = req.params;
    const userId = req.user.id;
    const description = toSafeString(req.body.description, 10000).trim();
    const notes = toSafeString(req.body.notes, 10000).trim();
    const link = toSafeString(req.body.link, 2000).trim();
    if (!isValidId(orderId)) return invalidId(res, 'order id');

    const order = await Order.findById(orderId)
      .populate('buyer', PARTY_FIELDS)
      .populate('seller', PARTY_FIELDS);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Only seller can deliver
    if (idOf(order.seller) !== userId) {
      return res.status(403).json({ message: 'Only seller can deliver order' });
    }

    // Can only deliver in_progress orders
    if (order.status !== 'in_progress') {
      return res.status(400).json({ 
        message: 'Order must be in progress to deliver',
        currentStatus: order.status
      });
    }

    // Payment must be completed
    if (order.paymentStatus !== 'completed') {
      return res.status(400).json({ message: 'Payment must be completed before delivery' });
    }

    // Upload files first: an order is never marked delivered with files the buyer can't open
    let files = [];
    if (req.files && req.files.length > 0) {
      try {
        files = await uploadDeliveryFiles(req.files);
      } catch (uploadErr) {
        console.error('Delivery file upload failed:', uploadErr);
        return res.status(502).json({ message: 'File upload failed, so the order was not delivered. Please try again or share a link instead.' });
      }
    }

    // Update order with delivery information (save() encrypts description/notes)
    order.delivery = {
      description,
      notes,
      link,
      files: files,
      deliveredAt: new Date(),
      status: 'pending'
    };
    order.status = 'delivered';

    await order.save();

    // Create notification for buyer to review and tip
    try {
      await Notification.create({
        recipient: order.buyer._id,
        type: 'order_delivered',
        title: 'Order Delivered!',
        message: `${order.seller.name} has delivered your order "${order.title}". Please review the delivery and don't forget to leave a review and tip if you're satisfied!`,
        relatedId: order._id,
        relatedModel: 'Order'
      });
    } catch (notifErr) {
      console.error('Error creating notification:', notifErr);
    }

    // Emit socket notification
    try {
      if (global.io) {
        global.io.to(`user_${order.buyer._id}`).emit('order_delivered', {
          orderId: order._id,
          title: order.title,
          sellerName: order.seller.name
        });
      }
    } catch (socketErr) {
      console.error('Error emitting socket notification:', socketErr);
    }

    // Send email notification to buyer
    try {
      const buyerUser = await emailTarget(order.buyer);
      if (buyerUser && buyerUser.emailNotifications) {
        await sendEmail(buyerUser.email, 'order_delivered', {
          buyerName: order.buyer.name,
          gigTitle: order.title
        });
      }
    } catch (emailErr) {
      console.error('Error sending email:', emailErr);
    }

    res.json({ message: 'Order delivered successfully', order });
  } catch (err) {
    return sendServerError(res, err, 'Error in deliverOrder');
  }
};

// ────── Accept Delivery (Buyer) ──────
const acceptDelivery = async (req, res) => {
  try {
    const { orderId } = req.params;
    const userId = req.user.id;
    if (!isValidId(orderId)) return invalidId(res, 'order id');

    const order = await Order.findById(orderId)
      .populate('buyer', PARTY_FIELDS)
      .populate('seller', PARTY_FIELDS);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Only buyer can accept delivery
    if (idOf(order.buyer) !== userId) {
      return res.status(403).json({ message: 'Only buyer can accept delivery' });
    }

    // Can only accept delivered orders
    if (order.status !== 'delivered') {
      return res.status(400).json({ message: 'Order must be delivered first' });
    }

    // Update delivery status
    order.delivery.status = 'accepted';
    // Note: Order remains in 'delivered' status until buyer leaves review, then becomes 'completed'

    await order.save();

    // Create notification for seller
    try {
      await Notification.create({
        recipient: order.seller._id,
        type: 'order_completed',
        title: 'Delivery Accepted!',
        message: `${order.buyer.name} has accepted your delivery for order "${order.title}". Awaiting review.`,
        relatedId: order._id,
        relatedModel: 'Order'
      });
    } catch (notifErr) {
      console.error('Error creating notification:', notifErr);
    }

    // Emit socket notification
    try {
      if (global.io) {
        global.io.to(`user_${order.seller._id}`).emit('delivery_accepted', {
          orderId: order._id,
          title: order.title
        });
      }
    } catch (socketErr) {
      console.error('Error emitting socket notification:', socketErr);
    }

    // Send email notification to seller
    try {
      const sellerUser = await emailTarget(order.seller);
      if (sellerUser && sellerUser.emailNotifications) {
        await sendEmail(sellerUser.email, 'delivery_accepted', {
          sellerName: order.seller.name,
          gigTitle: order.title
        });
      }
    } catch (emailErr) {
      console.error('Error sending email:', emailErr);
    }

    res.json({ message: 'Delivery accepted successfully', order });
  } catch (err) {
    return sendServerError(res, err, 'Error in acceptDelivery');
  }
};

// ────── Reject Delivery (Buyer) ──────
const rejectDelivery = async (req, res) => {
  try {
    const { orderId } = req.params;
    const reason = toSafeString(req.body.reason, 2000).trim();
    const redeliveryDays = toInt(req.body.redeliveryDays, { def: 0, min: 0, max: 365 });
    const userId = req.user.id;
    if (!isValidId(orderId)) return invalidId(res, 'order id');

    const order = await Order.findById(orderId)
      .populate('buyer', PARTY_FIELDS)
      .populate('seller', PARTY_FIELDS);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Only buyer can reject delivery
    if (idOf(order.buyer) !== userId) {
      return res.status(403).json({ message: 'Only buyer can reject delivery' });
    }

    // Can only reject delivered orders
    if (order.status !== 'delivered') {
      return res.status(400).json({ message: 'Order must be delivered first' });
    }

    if (!reason) {
      return res.status(400).json({ message: 'Rejection reason is required' });
    }

    // Update delivery status and set redelivery deadline (save() encrypts the reason)
    order.delivery.status = 'rejected';
    order.delivery.rejectionReason = reason;
    if (redeliveryDays) {
      order.delivery.redeliveryDeadline = new Date(Date.now() + redeliveryDays * DAY_MS);
    }
    order.status = 'in_progress'; // Back to in_progress for redelivery

    await order.save();

    // Create notification for seller
    try {
      await Notification.create({
        recipient: order.seller._id,
        type: 'order_delivered',
        title: 'Delivery Rejected',
        message: `${order.buyer.name} has rejected your delivery for order "${order.title}". Reason: ${reason}. Please redeliver${redeliveryDays ? ` within ${redeliveryDays} days` : ''}.`,
        relatedId: order._id,
        relatedModel: 'Order'
      });
    } catch (notifErr) {
      console.error('Error creating notification:', notifErr);
    }

    // Emit socket notification
    try {
      if (global.io) {
        global.io.to(`user_${order.seller._id}`).emit('delivery_rejected', {
          orderId: order._id,
          title: order.title,
          reason: reason
        });
      }
    } catch (socketErr) {
      console.error('Error emitting socket notification:', socketErr);
    }

    // Send email notification to seller
    try {
      const sellerUser = await emailTarget(order.seller);
      if (sellerUser && sellerUser.emailNotifications) {
        const deadline = order.delivery.redeliveryDeadline;
        const redeliveryDate = deadline
          ? new Date(deadline).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
          : 'as soon as possible';
        await sendEmail(sellerUser.email, 'delivery_rejected', {
          sellerName: order.seller.name,
          gigTitle: order.title,
          reason: reason,
          redeliveryDeadline: redeliveryDate
        });
      }
    } catch (emailErr) {
      console.error('Error sending email:', emailErr);
    }

    res.json({ message: 'Delivery rejected. Seller has been notified for redelivery.', order });
  } catch (err) {
    return sendServerError(res, err, 'Error in rejectDelivery');
  }
};

// ────── Request Extension ──────
const requestExtension = async (req, res) => {
  try {
    const { orderId } = req.params;
    const reason = toSafeString(req.body.reason, 2000).trim();
    const extensionDays = toInt(req.body.extensionDays, { def: 0, min: 0, max: 365 });
    const userId = req.user.id;
    if (!isValidId(orderId)) return invalidId(res, 'order id');

    const order = await Order.findById(orderId)
      .populate('buyer', PARTY_FIELDS)
      .populate('seller', PARTY_FIELDS);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Check authorization
    const isBuyer = idOf(order.buyer) === userId;
    const isSeller = idOf(order.seller) === userId;

    if (!isBuyer && !isSeller) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    if (!extensionDays || extensionDays < 1) {
      return res.status(400).json({ message: 'Extension days must be at least 1' });
    }

    // Add extension request (push + save, so the reason is encrypted)
    const extensionRequest = {
      requestedBy: isBuyer ? 'buyer' : 'seller',
      reason,
      extensionDays,
      status: 'pending'
    };

    order.extensionRequests.push(extensionRequest);
    await order.save();

    // Determine recipient (opposite party)
    const recipient = isBuyer ? order.seller._id : order.buyer._id;
    const requesterName = isBuyer ? order.buyer.name : order.seller.name;

    // Create notification
    await notify({
      recipient,
      type: 'extension_requested',
      title: 'Extension Request',
      message: `${requesterName} has requested a ${extensionDays} day extension for order "${order.title}". Reason: ${reason}`,
      relatedId: order._id,
      relatedModel: 'Order'
    });

    res.json({ message: 'Extension request submitted', order });
  } catch (err) {
    return sendServerError(res, err, 'Error in requestExtension');
  }
};

// ────── Respond to Extension Request ──────
const respondToExtension = async (req, res) => {
  try {
    const { orderId, extensionId } = req.params;
    const approved = toBool(req.body.approved);
    const userId = req.user.id;
    if (!isValidId(orderId)) return invalidId(res, 'order id');
    if (!isValidId(extensionId)) return invalidId(res, 'extension id');

    const order = await Order.findById(orderId)
      .populate('buyer', PARTY_FIELDS)
      .populate('seller', PARTY_FIELDS);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Find the extension request
    const extensionRequest = order.extensionRequests.id(extensionId);

    if (!extensionRequest) {
      return res.status(404).json({ message: 'Extension request not found' });
    }

    if (extensionRequest.status !== 'pending') {
      return res.status(400).json({ message: 'Extension request already processed' });
    }

    // Check authorization (opposite party must respond)
    const isBuyer = idOf(order.buyer) === userId;
    const isSeller = idOf(order.seller) === userId;

    if (
      (extensionRequest.requestedBy === 'buyer' && !isSeller) ||
      (extensionRequest.requestedBy === 'seller' && !isBuyer)
    ) {
      return res.status(403).json({ message: 'Unauthorized to respond to this request' });
    }

    // Update extension request
    extensionRequest.status = approved ? 'approved' : 'rejected';
    extensionRequest.respondedAt = new Date();
    extensionRequest.respondedBy = userId;

    // If approved and order is activated, extend payment deadline
    if (approved && order.status === 'activated') {
      const currentDeadline = order.paymentDeadline || new Date();
      order.paymentDeadline = new Date(
        currentDeadline.getTime() + extensionRequest.extensionDays * DAY_MS
      );
    }

    // If approved and order is in_progress, extend due date
    if (approved && order.status === 'in_progress') {
      const currentDue = order.dueDate || new Date();
      order.dueDate = new Date(
        currentDue.getTime() + extensionRequest.extensionDays * DAY_MS
      );
    }

    await order.save();

    // Determine recipient (requester)
    const recipient = extensionRequest.requestedBy === 'buyer' ? order.buyer._id : order.seller._id;
    const responderName = isBuyer ? order.buyer.name : order.seller.name;

    // Create notification
    await notify({
      recipient,
      type: approved ? 'extension_approved' : 'extension_rejected',
      title: approved ? 'Extension Approved' : 'Extension Rejected',
      message: `${responderName} has ${approved ? 'approved' : 'rejected'} your extension request for order "${order.title}".`,
      relatedId: order._id,
      relatedModel: 'Order'
    });

    res.json({
      message: `Extension request ${approved ? 'approved' : 'rejected'} successfully`,
      order
    });
  } catch (err) {
    return sendServerError(res, err, 'Error in respondToExtension');
  }
};

// ────── Seller Extend Payment Deadline (Direct) ──────
const extendPaymentDeadline = async (req, res) => {
  try {
    const { orderId } = req.params;
    const extensionDays = toInt(req.body.extensionDays, { def: 0, min: 0, max: 365 });
    const userId = req.user.id;
    if (!isValidId(orderId)) return invalidId(res, 'order id');

    const order = await Order.findById(orderId)
      .populate('buyer', PARTY_FIELDS)
      .populate('seller', PARTY_FIELDS);

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Only seller can extend deadline directly
    if (idOf(order.seller) !== userId) {
      return res.status(403).json({ message: 'Only seller can extend payment deadline' });
    }

    // Can only extend for activated orders
    if (order.status !== 'activated') {
      return res.status(400).json({ message: 'Order must be activated to extend payment deadline' });
    }

    if (!extensionDays || extensionDays < 1) {
      return res.status(400).json({ message: 'Extension days must be at least 1' });
    }

    // Extend payment deadline
    const currentDeadline = order.paymentDeadline || new Date();
    order.paymentDeadline = new Date(
      currentDeadline.getTime() + extensionDays * DAY_MS
    );

    await order.save();

    // Create notification for buyer
    await notify({
      recipient: order.buyer._id,
      type: 'deadline_extended',
      title: 'Payment Deadline Extended',
      message: `${order.seller.name} has extended the payment deadline for order "${order.title}" by ${extensionDays} days.`,
      relatedId: order._id,
      relatedModel: 'Order'
    });

    res.json({
      message: 'Payment deadline extended successfully',
      order,
      newDeadline: order.paymentDeadline
    });
  } catch (err) {
    return sendServerError(res, err, 'Error in extendPaymentDeadline');
  }
};

// ────── Check and Cancel Expired Orders (Cron Job Function) ──────
const cancelExpiredOrders = async () => {
  try {
    const now = new Date();

    // Find all activated orders with expired payment deadlines
    const expiredOrders = await Order.find({
      status: 'activated',
      paymentDeadline: { $lt: now }
    }).populate('buyer', 'name').populate('seller', 'name');

    for (const order of expiredOrders) {
      // Cancel the order
      order.status = 'cancelled';
      await order.save();

      // Update stats
      await User.findByIdAndUpdate(order.seller, {
        $inc: { 'stats.cancelledOrders': 1 }
      });

      await User.findByIdAndUpdate(order.buyer, {
        $inc: { 'stats.cancelledOrders': 1 }
      });

      // Create notifications for both parties (never abort the cron loop)
      await notify({
        recipient: order.buyer._id,
        type: 'order_auto_cancelled',
        title: 'Order Auto-Cancelled',
        message: `Order "${order.title}" has been automatically cancelled due to non-payment within the deadline.`,
        relatedId: order._id,
        relatedModel: 'Order'
      });

      await notify({
        recipient: order.seller._id,
        type: 'order_auto_cancelled',
        title: 'Order Auto-Cancelled',
        message: `Order "${order.title}" has been automatically cancelled due to non-payment by buyer.`,
        relatedId: order._id,
        relatedModel: 'Order'
      });

      console.log(`Auto-cancelled order ${order._id} due to payment deadline expiry`);
    }

    return expiredOrders.length;
  } catch (err) {
    console.error('Error in cancelExpiredOrders:', err);
    throw err;
  }
};

module.exports = {
  createOrderFromGig,
  createOrderFromProposal,
  getOrders,
  getOrderDetails,
  updateOrderStatus,
  cancelOrder,
  acceptOrder,
  rejectOrder,
  completePayment,
  deliverOrder,
  acceptDelivery,
  rejectDelivery,
  requestExtension,
  respondToExtension,
  extendPaymentDeadline,
  cancelExpiredOrders
};
