// backend/controllers/proposalController.js
const Proposal = require('../models/Proposal');
const Job = require('../models/Job');
const User = require('../models/User');
const Notification = require('../models/Notification');
const Order = require('../models/Order');
const {
  toSafeString, toInt, toNumber, isValidId, invalidId, sendServerError
} = require('../utils/queryHelpers');

// Public seller fields (no email/phone).
const SELLER_FIELDS = 'name profile.avatar rating';
const APPLICANT_FIELDS = 'name profile.avatar profile.skills profile.bio rating stats';
// Job fields shown with a proposal (not other applicants' private messages).
const JOB_FIELDS = 'title description budget budgetType deadline category skills status postedBy';

// ────── Create Proposal ──────
const createProposal = async (req, res) => {
  try {
    const jobId = toSafeString(req.body.jobId);
    const coverLetter = toSafeString(req.body.coverLetter, 10000).trim();
    const proposedPrice = toNumber(req.body.proposedPrice);
    const deliveryDays = toInt(req.body.deliveryDays, { def: NaN, min: 1, max: 365 });
    const sellerId = req.user.id;

    if (!isValidId(jobId)) return invalidId(res, 'job id');
    if (req.user.role !== 'seller') {
      return res.status(403).json({ message: 'Only sellers can submit proposals' });
    }
    if (!coverLetter) {
      return res.status(400).json({ message: 'Cover letter is required' });
    }
    if (!Number.isFinite(proposedPrice) || proposedPrice <= 0 || !Number.isFinite(deliveryDays)) {
      return res.status(400).json({ message: 'A positive price and delivery days (1-365) are required' });
    }

    // Validate job exists
    const job = await Job.findById(jobId).populate('postedBy', 'name');
    if (!job || !job.postedBy) {
      return res.status(404).json({ message: 'Job not found' });
    }

    if (job.status !== 'open') {
      return res.status(400).json({ message: 'This job is no longer open' });
    }

    // Check if seller already applied
    const existing = await Proposal.findOne({ job: jobId, seller: sellerId });
    if (existing) {
      return res.status(400).json({ message: 'You already applied to this job' });
    }

    // Cannot apply to own job
    if (job.postedBy._id.toString() === sellerId) {
      return res.status(400).json({ message: 'Cannot apply to your own job' });
    }

    // Create proposal
    const proposal = await Proposal.create({
      job: jobId,
      seller: sellerId,
      coverLetter,
      proposedPrice,
      deliveryDays
    });

    // Create Order with pending status
    const order = await Order.create({
      buyer: job.postedBy._id,
      seller: sellerId,
      job: jobId,
      title: job.title,
      description: coverLetter,
      price: proposedPrice,
      deliveryDays: deliveryDays,
      status: 'pending'
    });

    // Update job proposals count (plain counter + ObjectId array: atomic update is fine)
    await Job.findByIdAndUpdate(jobId, {
      $inc: { 'stats.proposals': 1 },
      $push: { proposals: proposal._id }
    });

    // Create notification for buyer
    try {
      const seller = await User.findById(sellerId).select('name');
      const notification = await Notification.create({
        recipient: job.postedBy._id,
        type: 'new_proposal',
        title: 'New proposal received',
        message: `${seller ? seller.name : 'A freelancer'} submitted a proposal for "${job.title}"`,
        relatedId: proposal._id,
        relatedModel: 'Proposal'
      });

      // Emit socket notification
      if (global.io) {
        global.io.to(`user_${job.postedBy._id}`).emit('new_notification', notification);
      }
    } catch (notifErr) {
      console.error('Error creating notification:', notifErr);
    }

    await proposal.populate('seller', SELLER_FIELDS);

    res.status(201).json(proposal);
  } catch (err) {
    return sendServerError(res, err, 'Error in createProposal');
  }
};

// ────── Get Proposals for Job ──────
const getJobProposals = async (req, res) => {
  try {
    const { jobId } = req.params;
    const userId = req.user.id;
    if (!isValidId(jobId)) return invalidId(res, 'job id');

    const job = await Job.findById(jobId);
    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    // Only job poster can view proposals
    if (job.postedBy.toString() !== userId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const proposals = await Proposal.find({ job: jobId })
      .populate('seller', APPLICANT_FIELDS)
      .sort({ appliedAt: -1 });

    res.json(proposals);
  } catch (err) {
    return sendServerError(res, err, 'Error in getJobProposals');
  }
};

// ────── Get Seller's Proposals ──────
const getSellerProposals = async (req, res) => {
  try {
    const sellerId = req.user.id;
    const status = toSafeString(req.query.status, 50);
    const limit = toInt(req.query.limit, { def: 20, min: 1, max: 100 });
    const skip = toInt(req.query.skip, { def: 0, min: 0, max: 100000 });

    const query = { seller: sellerId };
    if (status) query.status = status;

    const proposals = await Proposal.find(query)
      .populate('job', 'title budget deadline')
      .populate('seller', 'name profile.avatar')
      .sort({ appliedAt: -1 })
      .limit(limit)
      .skip(skip);

    const total = await Proposal.countDocuments(query);

    res.json({
      proposals,
      total,
      hasMore: skip + limit < total
    });
  } catch (err) {
    return sendServerError(res, err, 'Error in getSellerProposals');
  }
};

// ────── Accept Proposal ──────
const acceptProposal = async (req, res) => {
  try {
    const { proposalId } = req.params;
    const userId = req.user.id;
    if (!isValidId(proposalId)) return invalidId(res, 'proposal id');

    const proposal = await Proposal.findById(proposalId)
      .populate('job', JOB_FIELDS)
      .populate('seller', SELLER_FIELDS);

    if (!proposal || !proposal.job || !proposal.seller) {
      return res.status(404).json({ message: 'Proposal not found' });
    }

    // Only job poster can accept
    if (proposal.job.postedBy.toString() !== userId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    // Update proposal status
    proposal.status = 'accepted';
    proposal.respondedAt = new Date();
    await proposal.save();

    // The updates below only touch plain fields (status, ids, dates), so atomic
    // updates are fine.
    // Update related Order to activated ('active' is not a valid Order status);
    // the buyer then pays within 7 days, as in the other hiring flows.
    await Order.findOneAndUpdate(
      { job: proposal.job._id, seller: proposal.seller._id, status: 'pending' },
      {
        status: 'activated',
        activatedAt: new Date(),
        paymentDeadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      }
    );

    // Update job status
    await Job.findByIdAndUpdate(proposal.job._id, {
      status: 'in-progress',
      hiredFreelancer: proposal.seller._id
    });

    // Reject other proposals
    await Proposal.updateMany(
      { job: proposal.job._id, _id: { $ne: proposalId } },
      { status: 'rejected', respondedAt: new Date() }
    );

    // Reject other related orders (from other freelancers)
    await Order.updateMany(
      { job: proposal.job._id, seller: { $ne: proposal.seller._id }, status: 'pending' },
      { status: 'cancelled' }
    );

    // Create notifications
    const notification = await Notification.create({
      recipient: proposal.seller._id,
      type: 'proposal_accepted',
      title: 'Proposal accepted!',
      message: `Your proposal for "${proposal.job.title}" has been accepted`,
      relatedId: proposal._id,
      relatedModel: 'Proposal'
    });

    // Emit socket notification
    if (global.io) {
      global.io.to(`user_${proposal.seller._id}`).emit('new_notification', notification);
    }

    res.json(proposal);
  } catch (err) {
    return sendServerError(res, err, 'Error in acceptProposal');
  }
};

// ────── Reject Proposal ──────
const rejectProposal = async (req, res) => {
  try {
    const { proposalId } = req.params;
    const userId = req.user.id;
    if (!isValidId(proposalId)) return invalidId(res, 'proposal id');

    const proposal = await Proposal.findById(proposalId)
      .populate('job', JOB_FIELDS)
      .populate('seller', SELLER_FIELDS);

    if (!proposal || !proposal.job || !proposal.seller) {
      return res.status(404).json({ message: 'Proposal not found' });
    }

    // Only job poster can reject
    if (proposal.job.postedBy.toString() !== userId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    proposal.status = 'rejected';
    proposal.respondedAt = new Date();
    await proposal.save();

    // Update related Order to cancelled (status only: atomic update is fine)
    await Order.findOneAndUpdate(
      { job: proposal.job._id, seller: proposal.seller._id, status: 'pending' },
      { status: 'cancelled' }
    );

    // Create notification
    const notification = await Notification.create({
      recipient: proposal.seller._id,
      type: 'proposal_rejected',
      title: 'Proposal rejected',
      message: `Your proposal for "${proposal.job.title}" was not selected`,
      relatedId: proposal._id,
      relatedModel: 'Proposal'
    });

    // Emit socket notification
    if (global.io) {
      global.io.to(`user_${proposal.seller._id}`).emit('new_notification', notification);
    }

    res.json(proposal);
  } catch (err) {
    return sendServerError(res, err, 'Error in rejectProposal');
  }
};

// ────── Withdraw Proposal ──────
const withdrawProposal = async (req, res) => {
  try {
    const { proposalId } = req.params;
    const sellerId = req.user.id;
    if (!isValidId(proposalId)) return invalidId(res, 'proposal id');

    const proposal = await Proposal.findById(proposalId);
    if (!proposal) {
      return res.status(404).json({ message: 'Proposal not found' });
    }

    if (proposal.seller.toString() !== sellerId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    if (proposal.status === 'accepted') {
      return res.status(400).json({ message: 'Cannot withdraw accepted proposal' });
    }

    proposal.status = 'withdrawn';
    await proposal.save();

    res.json(proposal);
  } catch (err) {
    return sendServerError(res, err, 'Error in withdrawProposal');
  }
};

module.exports = {
  createProposal,
  getJobProposals,
  getSellerProposals,
  acceptProposal,
  rejectProposal,
  withdrawProposal
};
