// backend/controllers/jobController.js
const Job = require('../models/Job');
const User = require('../models/User');
const { searchFilter } = require('../security/blindIndex');
const {
  toSafeString, containsRegex, isValidId, invalidId, idOf, toNumber, toInt, sendServerError
} = require('../utils/queryHelpers');

// Public user fields shown next to a job (never email/phone of other users).
const POSTER_FIELDS = 'name profile.name profile.avatar';
const FREELANCER_FIELDS = 'name profile.name profile.avatar profile.skills profile.bio profile.level rating stats';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Array of plain strings (anything else is dropped). */
const toStringArray = (value) => (Array.isArray(value) ? value : [])
  .map((v) => toSafeString(v, 100).trim())
  .filter(Boolean)
  .slice(0, 50);

/**
 * JSON for a job as seen by `viewerId`: applicants' messages are private to the
 * job poster (and each applicant sees only their own).
 */
function jobForViewer(job, viewerId) {
  const obj = typeof job.toJSON === 'function' ? job.toJSON() : job;
  if (viewerId && idOf(obj.postedBy) === String(viewerId)) return obj;
  obj.interests = (obj.interests || []).map((i) => (viewerId && idOf(i.freelancer) === String(viewerId)
    ? i
    : { _id: i._id, freelancer: i.freelancer, status: i.status, appliedAt: i.appliedAt }));
  return obj;
}

// Create a new job (buyer only)
exports.createJob = async (req, res) => {
  try {
    const title = toSafeString(req.body.title, 200).trim();
    const description = toSafeString(req.body.description).trim();
    const category = toSafeString(req.body.category, 100).trim();
    const budget = toNumber(req.body.budget);
    const deadline = toSafeString(req.body.deadline, 100);

    // Validation
    if (!title || !description || !req.body.budget || !deadline) {
      return res.status(400).json({ message: 'All fields are required' });
    }

    if (!Number.isFinite(budget) || budget <= 0) {
      return res.status(400).json({ message: 'Budget must be a positive number' });
    }

    if (req.user.role !== 'buyer') {
      return res.status(403).json({ message: 'Only buyers can post jobs' });
    }

    const job = await Job.create({
      title,
      description,
      budget,
      deadline,
      category,
      skills: toStringArray(req.body.skills),
      postedBy: req.user.id
    });

    const populatedJob = await job.populate('postedBy', POSTER_FIELDS);

    res.status(201).json({
      success: true,
      message: 'Job posted successfully',
      job: populatedJob
    });
  } catch (err) {
    return sendServerError(res, err, 'Create job error');
  }
};

// Get all jobs with filters
exports.getJobs = async (req, res) => {
  try {
    const search = toSafeString(req.query.search, 200).trim();
    const category = toSafeString(req.query.category, 100);
    const status = toSafeString(req.query.status, 50);
    const conditions = [];

    if (search) {
      // title/description are encrypted: whole-word match through blind-index
      // tokens (no prefix/substring matching on ciphertext). Plain fields keep an
      // escaped substring match.
      const rx = containsRegex(search);
      const alternatives = [searchFilter(search), { category: rx }, { skills: rx }, { tags: rx }].filter(Boolean);
      conditions.push({ $or: alternatives });
    }

    if (category && category !== 'all') {
      conditions.push({ category });
    }

    if (status) {
      conditions.push({ status });
    }

    const query = conditions.length ? { $and: conditions } : {};

    const jobs = await Job.find(query)
      .populate('postedBy', POSTER_FIELDS)
      .populate('hiredFreelancer', POSTER_FIELDS)
      .sort({ createdAt: -1 });

    const viewerId = req.user?.id;
    res.json(jobs.map((job) => jobForViewer(job, viewerId)));
  } catch (err) {
    return sendServerError(res, err, 'Get jobs error');
  }
};

// Get my jobs (buyer only)
exports.getMyJobs = async (req, res) => {
  try {
    if (req.user.role !== 'buyer') {
      return res.status(403).json({ message: 'Only buyers can view their jobs' });
    }

    const jobs = await Job.find({ postedBy: req.user.id })
      .populate('hiredFreelancer', FREELANCER_FIELDS)
      .populate('interests.freelancer', FREELANCER_FIELDS)
      .sort({ createdAt: -1 });

    res.json(jobs);
  } catch (err) {
    return sendServerError(res, err, 'Get my jobs error');
  }
};

// Get single job
exports.getJob = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'job id');

    const job = await Job.findById(req.params.id)
      .populate('postedBy', POSTER_FIELDS)
      .populate('interests.freelancer', FREELANCER_FIELDS)
      .populate('hiredFreelancer', FREELANCER_FIELDS);

    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    res.json(jobForViewer(job, req.user?.id));
  } catch (err) {
    return sendServerError(res, err, 'Get job error');
  }
};

// Show interest in a job (seller only)
// This creates an order with 'pending' status
// Client must accept/reject in their dashboard
exports.showInterest = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'job id');

    const message = toSafeString(req.body.message).trim();

    if (!message) {
      return res.status(400).json({ message: 'Proposal message is required' });
    }

    const job = await Job.findById(req.params.id);

    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    if (req.user.role !== 'seller') {
      return res.status(403).json({ message: 'Only sellers can apply to jobs' });
    }

    if (job.status !== 'open') {
      return res.status(400).json({ message: 'This job is no longer open' });
    }

    const alreadyApplied = job.interests.some(
      i => i.freelancer && i.freelancer.toString() === req.user.id
    );

    if (alreadyApplied) {
      return res.status(400).json({ message: 'You have already applied to this job' });
    }

    const proposedBudget = toNumber(req.body.proposedBudget);
    const price = Number.isFinite(proposedBudget) && proposedBudget > 0 ? proposedBudget : job.budget;
    const deliveryDays = toInt(req.body.deliveryDays, { def: 7, min: 1, max: 365 });

    job.interests.push({
      freelancer: req.user.id,
      message,
      status: 'pending'
    });

    await job.save();

    // Create a Proposal record for this interest
    const Proposal = require('../models/Proposal');
    const Order = require('../models/Order');

    await Proposal.create({
      job: job._id,
      seller: req.user.id,
      coverLetter: message,
      proposedPrice: price,
      deliveryDays
    });

    // Create Order with pending status
    const order = await Order.create({
      buyer: job.postedBy,
      seller: req.user.id,
      job: job._id,
      title: job.title,
      description: message,
      price,
      deliveryDays,
      status: 'pending'
    });

    const updatedJob = await job.populate('interests.freelancer', FREELANCER_FIELDS);

    res.json({
      success: true,
      message: 'Application submitted successfully',
      job: jobForViewer(updatedJob, req.user.id),
      order
    });
  } catch (err) {
    return sendServerError(res, err, 'Error in showInterest');
  }
};

// Accept job application (buyer/client only)
// This changes order status from 'pending' to 'activated'
// After this, client must pay (same flow as gig payment)
exports.acceptApplication = async (req, res) => {
  try {
    const freelancerId = toSafeString(req.body.freelancerId);
    const { id: jobId } = req.params;
    const userId = req.user.id;

    if (!isValidId(jobId)) return invalidId(res, 'job id');
    if (!isValidId(freelancerId)) return invalidId(res, 'freelancer id');

    const job = await Job.findById(jobId).populate('postedBy', 'name');
    if (!job || !job.postedBy || job.postedBy._id.toString() !== userId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    if (job.status !== 'open') {
      return res.status(400).json({ message: 'This job is no longer open' });
    }

    // Check if application exists
    const application = job.interests.find(
      i => i.freelancer && i.freelancer.toString() === freelancerId
    );

    if (!application) {
      return res.status(404).json({ message: 'Application not found' });
    }

    const Proposal = require('../models/Proposal');
    const Order = require('../models/Order');
    const Notification = require('../models/Notification');
    const { sendEmail } = require('../services/emailService');

    // Update proposal if it exists
    const proposal = await Proposal.findOne({ job: jobId, seller: freelancerId });
    if (proposal) {
      proposal.status = 'accepted';
      await proposal.save();
    }

    // Mark this application as accepted and take the job off the open list
    application.status = 'accepted';
    job.hiredFreelancer = freelancerId;
    job.status = 'in-progress';
    await job.save();

    // Find and update the pending order to activated (matching gig flow).
    // Only plain (non-encrypted) fields change, so an atomic update is fine.
    let order = await Order.findOneAndUpdate(
      { job: jobId, seller: freelancerId, status: 'pending' },
      {
        status: 'activated',
        activatedAt: new Date(),
        paymentDeadline: new Date(Date.now() + 7 * DAY_MS) // 7 days to pay
      },
      { new: true }
    ).populate('seller', 'name profile.avatar');

    if (!order) {
      // Fallback: create order if it doesn't exist
      order = await Order.create({
        buyer: userId,
        seller: freelancerId,
        job: jobId,
        title: job.title,
        description: job.description,
        price: proposal?.proposedPrice || job.budget,
        deliveryDays: proposal?.deliveryDays || 7,
        status: 'activated',
        activatedAt: new Date(),
        paymentDeadline: new Date(Date.now() + 7 * DAY_MS)
      });
    }

    // Create notification for accepted application
    try {
      await Notification.create({
        recipient: freelancerId,
        type: 'proposal_accepted',
        title: 'Application Accepted!',
        message: `${job.postedBy.name} accepted your application for "${job.title}". Waiting for payment.`,
        relatedId: order._id,
        relatedModel: 'Order'
      });

      // Send email notification (email is read server-side only, never returned)
      const freelancer = await User.findById(freelancerId).select('name email emailNotifications');
      if (freelancer && freelancer.emailNotifications !== false) {
        await sendEmail(freelancer.email, 'order_activated', {
          freelancerName: freelancer.name,
          clientName: job.postedBy.name,
          jobTitle: job.title
        });
      }
    } catch (notifErr) {
      console.error('Error creating notification:', notifErr);
    }

    res.json({
      success: true,
      message: 'Application accepted! Waiting for payment to start work.',
      order
    });
  } catch (err) {
    return sendServerError(res, err, 'Hire freelancer error');
  }
};

// Reject job application (buyer/client only)
// Legacy hire function - redirects to acceptApplication
exports.hireFreelancer = async (req, res) => {
  return exports.acceptApplication(req, res);
};

exports.rejectApplication = async (req, res) => {
  try {
    const freelancerId = toSafeString(req.body.freelancerId);
    const { id: jobId } = req.params;
    const userId = req.user.id;

    if (!isValidId(jobId)) return invalidId(res, 'job id');
    if (!isValidId(freelancerId)) return invalidId(res, 'freelancer id');

    const job = await Job.findById(jobId);
    if (!job || job.postedBy.toString() !== userId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    // Mark as rejected instead of removing
    const application = job.interests.find(
      i => i.freelancer && i.freelancer.toString() === freelancerId
    );

    if (application) {
      application.status = 'rejected';
      await job.save();
    }

    const Proposal = require('../models/Proposal');
    const Order = require('../models/Order');
    const Notification = require('../models/Notification');

    // Update proposal if it exists
    const proposal = await Proposal.findOne({ job: jobId, seller: freelancerId });
    if (proposal) {
      proposal.status = 'rejected';
      await proposal.save();
    }

    // Cancel the pending order (status only: plain field, atomic update is fine)
    await Order.findOneAndUpdate(
      { job: jobId, seller: freelancerId, status: 'pending' },
      { status: 'cancelled' },
      { new: true }
    );

    // Create notification
    try {
      await Notification.create({
        recipient: freelancerId,
        type: 'proposal_rejected',
        title: 'Application Not Selected',
        message: `Your application for "${job.title}" was not selected this time.`,
        relatedId: jobId,
        relatedModel: 'Job'
      });
    } catch (notifErr) {
      console.error('Error creating notification:', notifErr);
    }

    res.json({
      success: true,
      message: 'Application rejected'
    });
  } catch (err) {
    return sendServerError(res, err, 'Error rejecting application');
  }
};

// Unhire a freelancer (buyer only)
exports.unhireFreelancer = async (req, res) => {
  try {
    const { id: jobId } = req.params;
    const userId = req.user.id;

    if (!isValidId(jobId)) return invalidId(res, 'job id');

    const job = await Job.findById(jobId);
    if (!job || job.postedBy.toString() !== userId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const freelancerId = job.hiredFreelancer;
    if (!freelancerId) {
      return res.status(400).json({ message: 'No freelancer is hired for this job' });
    }

    // Find and cancel the hired freelancer's order
    const Order = require('../models/Order');
    const order = await Order.findOne({ job: jobId, seller: freelancerId, status: { $ne: 'completed' } });
    if (order) {
      order.status = 'cancelled';
      await order.save();
    }

    // Re-open the job
    job.hiredFreelancer = null;
    job.status = 'open';
    await job.save();

    // Re-open the proposal (status only: plain field, atomic update is fine)
    const Proposal = require('../models/Proposal');
    await Proposal.findOneAndUpdate(
      { job: jobId, seller: freelancerId },
      { status: 'pending' }
    );

    res.json({
      success: true,
      message: 'Freelancer unhired and job re-opened',
      job
    });
  } catch (err) {
    return sendServerError(res, err, 'Unhire freelancer error');
  }
};

// Complete a job (buyer only)
exports.completeJob = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'job id');

    const job = await Job.findById(req.params.id);

    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    if (job.postedBy.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Only the job poster can complete' });
    }

    job.status = 'completed';
    await job.save();

    res.json({
      success: true,
      message: 'Job marked as completed',
      job
    });
  } catch (err) {
    return sendServerError(res, err, 'Complete job error');
  }
};

// Update a job (buyer only, with edit restriction)
exports.updateJob = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'job id');

    const job = await Job.findById(req.params.id);

    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    if (job.postedBy.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    // Check if user can edit (once per week restriction)
    if (job.lastEditedAt) {
      const oneWeekAgo = new Date(Date.now() - 7 * DAY_MS);
      if (job.lastEditedAt > oneWeekAgo) {
        const nextEditDate = new Date(job.lastEditedAt.getTime() + 7 * DAY_MS);
        return res.status(403).json({
          message: 'You can only edit your job once per week',
          nextEditDate: nextEditDate.toISOString()
        });
      }
    }

    // Whitelisted fields only (no owner/status/stats from the client)
    const title = toSafeString(req.body.title, 200).trim();
    const description = toSafeString(req.body.description).trim();
    const category = toSafeString(req.body.category, 100).trim();
    const deadline = toSafeString(req.body.deadline, 100);
    const budget = toNumber(req.body.budget);

    // Title cannot be edited
    if (title && title !== job.title) {
      return res.status(400).json({ message: 'Title cannot be edited' });
    }

    if (req.body.budget !== undefined && req.body.budget !== '' && (!Number.isFinite(budget) || budget <= 0)) {
      return res.status(400).json({ message: 'Budget must be a positive number' });
    }

    // Update allowed fields (encrypted ones are re-encrypted by save())
    if (description) job.description = description;
    if (Number.isFinite(budget) && budget > 0) job.budget = budget;
    if (deadline) job.deadline = deadline;
    if (category) job.category = category;
    if (req.body.skills !== undefined) job.skills = toStringArray(req.body.skills);

    // Update last edited timestamp
    job.lastEditedAt = new Date();
    await job.save();

    res.json({
      success: true,
      message: 'Job updated successfully',
      job
    });
  } catch (err) {
    return sendServerError(res, err, 'Update job error');
  }
};

// Delete a job (buyer only)
exports.deleteJob = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'job id');

    const job = await Job.findById(req.params.id);

    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    if (job.postedBy.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    // Don't allow deletion if job has a hired freelancer
    if (job.hiredFreelancer) {
      return res.status(400).json({
        message: 'Cannot delete a job with a hired freelancer. Please unhire first.'
      });
    }

    await Job.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'Job deleted successfully'
    });
  } catch (err) {
    return sendServerError(res, err, 'Delete job error');
  }
};
