// backend/controllers/reviewController.js
const Review = require('../models/Review');
const Order = require('../models/Order');
const Job = require('../models/Job');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { sendEmail } = require('../services/emailService');
const {
  toSafeString, toInt, toNumber, toBool, isValidId, invalidId, sendServerError
} = require('../utils/queryHelpers');

const CATEGORY_KEYS = [
  'communication', 'quality', 'timeliness', 'professionalism',
  'clientBehavior', 'clearInstructions', 'paymentOnTime'
];
const MAX_COMMENT_LENGTH = 5000;

/** Rating 1–5 from request input, or null. */
function toRating(value) {
  const n = toNumber(value);
  return Number.isFinite(n) && n >= 1 && n <= 5 ? n : null;
}

/** Whitelisted category scores (each 1–5); anything else is dropped. */
function toCategories(value) {
  const out = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const key of CATEGORY_KEYS) {
    const score = toRating(value[key]);
    if (score !== null) out[key] = score;
  }
  return out;
}

/** Hides who wrote an anonymous review (public endpoint). */
function maskAnonymous(review) {
  const obj = review.toJSON();
  if (obj.isAnonymous) obj.reviewer = { name: 'Anonymous' };
  return obj;
}

// ────── Create Review ──────
const createReview = async (req, res) => {
  try {
    const orderId = toSafeString(req.body.orderId);
    const rating = toRating(req.body.rating);
    const comment = toSafeString(req.body.comment, MAX_COMMENT_LENGTH).trim();
    const { recommendation } = req.body;
    const reviewerId = req.user.id;

    if (!isValidId(orderId)) return invalidId(res, 'order id');
    if (rating === null) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });
    }
    if (!comment) {
      return res.status(400).json({ message: 'Review comment is required' });
    }

    // Validate order
    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Check if order is completed, delivered, or cancelled
    if (order.status !== 'completed' && order.status !== 'delivered' && order.status !== 'cancelled') {
      return res.status(400).json({ message: 'Order must be delivered, completed, or cancelled to review' });
    }

    // Determine reviewee based on reviewer role
    let reviewee;
    let isFreelancerReview = false;
    if (order.buyer.toString() === reviewerId) {
      // Buyer reviewing seller
      reviewee = order.seller;
      isFreelancerReview = false;
    } else if (order.seller.toString() === reviewerId) {
      // Seller reviewing buyer
      reviewee = order.buyer;
      isFreelancerReview = true;
    } else {
      return res.status(403).json({ message: 'You are not part of this order' });
    }

    // Check if already reviewed
    const existing = await Review.exists({ order: orderId, reviewer: reviewerId });
    if (existing) {
      return res.status(400).json({ message: 'You already reviewed this order' });
    }

    // Create review with recommendation if freelancer is reviewing
    const reviewData = {
      order: orderId,
      reviewer: reviewerId,
      reviewee: reviewee,
      rating,
      comment,
      categories: toCategories(req.body.categories),
      isAnonymous: toBool(req.body.isAnonymous)
    };

    if (isFreelancerReview && recommendation !== undefined) {
      reviewData.recommendation = toBool(recommendation);
    }

    const review = await Review.create(reviewData);

    // Update reviewee rating
    // Only the plain numeric fields are needed (avoids decrypting every comment)
    const reviews = await Review.find({ reviewee: reviewee }).select('rating categories');
    const avgRating = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;

    // Calculate average categories based on review type
    let avgCategories = {};
    
    if (isFreelancerReview) {
      // For freelancer reviews, calculate client-specific metrics
      avgCategories = {
        clientBehavior: reviews.filter(r => r.categories?.clientBehavior).reduce((sum, r) => sum + (r.categories?.clientBehavior || 0), 0) / Math.max(reviews.filter(r => r.categories?.clientBehavior).length, 1),
        clearInstructions: reviews.filter(r => r.categories?.clearInstructions).reduce((sum, r) => sum + (r.categories?.clearInstructions || 0), 0) / Math.max(reviews.filter(r => r.categories?.clearInstructions).length, 1),
        communication: reviews.filter(r => r.categories?.communication).reduce((sum, r) => sum + (r.categories?.communication || 0), 0) / Math.max(reviews.filter(r => r.categories?.communication).length, 1),
        paymentOnTime: reviews.filter(r => r.categories?.paymentOnTime).reduce((sum, r) => sum + (r.categories?.paymentOnTime || 0), 0) / Math.max(reviews.filter(r => r.categories?.paymentOnTime).length, 1)
      };
    } else {
      // For buyer reviews, calculate freelancer metrics
      avgCategories = {
        communication: reviews.filter(r => r.categories?.communication).reduce((sum, r) => sum + (r.categories?.communication || 0), 0) / Math.max(reviews.filter(r => r.categories?.communication).length, 1),
        quality: reviews.filter(r => r.categories?.quality).reduce((sum, r) => sum + (r.categories?.quality || 0), 0) / Math.max(reviews.filter(r => r.categories?.quality).length, 1),
        timeliness: reviews.filter(r => r.categories?.timeliness).reduce((sum, r) => sum + (r.categories?.timeliness || 0), 0) / Math.max(reviews.filter(r => r.categories?.timeliness).length, 1),
        professionalism: reviews.filter(r => r.categories?.professionalism).reduce((sum, r) => sum + (r.categories?.professionalism || 0), 0) / Math.max(reviews.filter(r => r.categories?.professionalism).length, 1)
      };
    }

    // Ratings are plain numbers: an atomic update is fine
    await User.findByIdAndUpdate(reviewee, {
      'rating.average': avgRating,
      'rating.count': reviews.length,
      'rating.breakdown': avgCategories
    });

    // Check if both parties have now reviewed the order
    const buyerReview = await Review.exists({ order: orderId, reviewer: order.buyer });
    const sellerReview = await Review.exists({ order: orderId, reviewer: order.seller });

    // If both have reviewed, mark as completed. The status change is atomic, so
    // only one request can complete the order and credit the seller (no double pay).
    const completed = buyerReview && sellerReview && order.status === 'delivered'
      ? await Order.findOneAndUpdate(
        { _id: order._id, status: 'delivered' },
        { $set: { status: 'completed', completionDate: new Date() } },
        { new: true }
      )
      : null;

    if (completed) {
      // Credit seller's wallet when order is completed
      const sellerAmount = completed.sellerAmount || (completed.price * 0.90);
      await User.findByIdAndUpdate(order.seller, {
        $inc: {
          'wallet.balance': sellerAmount,
          'stats.totalEarnings': sellerAmount
        }
      });

      // The hired freelancer's order is finished, so the job is too
      if (completed.job) {
        await Job.updateOne(
          { _id: completed.job, hiredFreelancer: completed.seller },
          { $set: { status: 'completed' } }
        );
      }
    }

    // Create notification (never fails the review itself)
    let notification = null;
    try {
      notification = await Notification.create({
        recipient: reviewee,
        type: 'review_received',
        title: `New ${rating}-star review`,
        message: `You received a review: "${comment.substring(0, 50)}..."`,
        relatedId: review._id,
        relatedModel: 'Review'
      });
    } catch (notifErr) {
      console.error('Error creating notification:', notifErr);
    }

    // Emit socket notification
    if (global.io && notification) {
      global.io.to(`user_${reviewee}`).emit('new_notification', notification);
    }

    // Send email notification to reviewee
    try {
      const revieweeUser = await User.findById(reviewee).select('name email emailNotifications');
      if (revieweeUser && revieweeUser.emailNotifications) {
        await sendEmail(revieweeUser.email, 'review_received', {
          userName: revieweeUser.name,
          rating: rating,
          comment: comment.substring(0, 100),
          userId: revieweeUser._id
        });
      }
    } catch (emailErr) {
      console.error('Error sending email:', emailErr);
    }

    await review.populate('reviewer', 'name profile.avatar');

    res.status(201).json(review);
  } catch (err) {
    return sendServerError(res, err, 'Error in createReview');
  }
};

// ────── Get Reviews for User ──────
const getUserReviews = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!isValidId(userId)) return invalidId(res, 'user id');
    const limit = toInt(req.query.limit, { def: 20, min: 1, max: 100 });
    const skip = toInt(req.query.skip, { def: 0, min: 0, max: 100000 });

    const reviews = await Review.find({ reviewee: userId })
      .populate('reviewer', 'name profile.avatar')
      .populate('order', 'title')
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skip);

    const total = await Review.countDocuments({ reviewee: userId });

    res.json({
      reviews: reviews.map(maskAnonymous),
      total,
      hasMore: skip + limit < total
    });
  } catch (err) {
    return sendServerError(res, err, 'Error in getUserReviews');
  }
};

// ────── Get User's Given Reviews ──────
const getGivenReviews = async (req, res) => {
  try {
    const userId = req.user.id;
    const limit = toInt(req.query.limit, { def: 20, min: 1, max: 100 });
    const skip = toInt(req.query.skip, { def: 0, min: 0, max: 100000 });

    const reviews = await Review.find({ reviewer: userId })
      .populate('reviewee', 'name profile.avatar')
      .populate('order', '_id title')
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skip);

    const total = await Review.countDocuments({ reviewer: userId });

    res.json({
      reviews,
      total,
      hasMore: skip + limit < total
    });
  } catch (err) {
    return sendServerError(res, err, 'Error in getGivenReviews');
  }
};

// ────── Update Review ──────
const updateReview = async (req, res) => {
  try {
    const { reviewId } = req.params;
    const userId = req.user.id;
    if (!isValidId(reviewId)) return invalidId(res, 'review id');

    const hasRating = req.body.rating !== undefined && req.body.rating !== null && req.body.rating !== '';
    const rating = toRating(req.body.rating);
    if (hasRating && rating === null) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });
    }
    const comment = toSafeString(req.body.comment, MAX_COMMENT_LENGTH).trim();

    const review = await Review.findById(reviewId);
    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }

    if (review.reviewer.toString() !== userId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    // Whitelisted fields only; save() re-encrypts the comment
    if (rating !== null) review.rating = rating;
    if (comment) review.comment = comment;
    if (req.body.categories !== undefined) {
      const categories = toCategories(req.body.categories);
      if (Object.keys(categories).length) review.categories = categories;
    }
    await review.save();

    // Recalculate seller rating
    const reviews = await Review.find({ reviewee: review.reviewee }).select('rating');
    const avgRating = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;

    await User.findByIdAndUpdate(review.reviewee, {
      'rating.average': avgRating,
      'rating.count': reviews.length
    });

    res.json(review);
  } catch (err) {
    return sendServerError(res, err, 'Error in updateReview');
  }
};

// ────── Delete Review ──────
const deleteReview = async (req, res) => {
  try {
    const { reviewId } = req.params;
    const userId = req.user.id;
    if (!isValidId(reviewId)) return invalidId(res, 'review id');

    const review = await Review.findById(reviewId);
    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }

    if (review.reviewer.toString() !== userId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    await Review.findByIdAndDelete(reviewId);

    // Recalculate seller rating
    const reviews = await Review.find({ reviewee: review.reviewee }).select('rating');
    if (reviews.length > 0) {
      const avgRating = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
      await User.findByIdAndUpdate(review.reviewee, {
        'rating.average': avgRating,
        'rating.count': reviews.length
      });
    } else {
      await User.findByIdAndUpdate(review.reviewee, {
        'rating.average': 0,
        'rating.count': 0
      });
    }

    res.json({ message: 'Review deleted' });
  } catch (err) {
    return sendServerError(res, err, 'Error in deleteReview');
  }
};

module.exports = {
  createReview,
  getUserReviews,
  getGivenReviews,
  updateReview,
  deleteReview
};
