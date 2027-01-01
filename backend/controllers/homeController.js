// backend/controllers/homeController.js
// Real figures and content for the public landing page. Only data that visitors can
// already see elsewhere (jobs, gigs, feed posts, public reviews) plus totals is returned:
// never contact details, messages, or what one person paid or earned.
const Feed = require('../models/Feed');
const Gig = require('../models/Gig');
const Job = require('../models/Job');
const Order = require('../models/Order');
const Review = require('../models/Review');
const { sendServerError } = require('../utils/queryHelpers');

const PERSON_FIELDS = 'name profile.name profile.avatar';
const HIRED_STATUSES = ['activated', 'in_progress', 'delivered', 'completed'];
const ACTIVITY_LIMIT = 4;

const person = (user) => (user
  ? { _id: user._id, name: user.profile?.name || user.name, avatar: user.profile?.avatar || '' }
  : null);

exports.getHome = async (req, res) => {
  try {
    const [
      freelancers, jobCount, gigGroups, paid, openJob, posts, latestJobs, latestGigs, hires, reviews
    ] = await Promise.all([
      Gig.distinct('seller', { status: 'active' }),
      Job.countDocuments(),
      Gig.aggregate([{ $match: { status: 'active' } }, { $group: { _id: '$category', count: { $sum: 1 } } }]),
      Order.aggregate([
        { $match: { paymentStatus: 'completed', status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$price' } } }
      ]),
      Job.findOne({ status: 'open' }).sort({ createdAt: -1 }).populate('postedBy', PERSON_FIELDS),
      Feed.find().sort({ createdAt: -1 }).limit(1).populate('createdBy', PERSON_FIELDS),
      Job.find().sort({ createdAt: -1 }).limit(2).select('title postedBy createdAt').populate('postedBy', PERSON_FIELDS),
      Gig.find({ status: 'active' }).sort({ createdAt: -1 }).limit(2).select('title seller createdAt').populate('seller', PERSON_FIELDS),
      Order.find({ job: { $ne: null }, status: { $in: HIRED_STATUSES } }).sort({ activatedAt: -1 }).limit(2)
        .select('job seller status paymentStatus activatedAt completionDate')
        .populate('job', 'title').populate('seller', PERSON_FIELDS),
      Review.find({ isAnonymous: { $ne: true } }).sort({ createdAt: -1 }).limit(3)
        .select('rating comment reviewer order createdAt').populate('reviewer', `${PERSON_FIELDS} role`)
    ]);

    const categories = Object.fromEntries(gigGroups.map((g) => [g._id, g.count]));
    const post = posts[0];

    const activity = [
      ...hires.filter((o) => o.job && o.seller).map((o) => (o.status === 'completed'
        ? { type: 'completed', name: person(o.seller).name, title: o.job.title, at: o.completionDate || o.activatedAt }
        : { type: o.paymentStatus === 'completed' ? 'paid' : 'hired', name: person(o.seller).name, title: o.job.title, at: o.activatedAt })),
      ...latestJobs.filter((j) => j.postedBy)
        .map((j) => ({ type: 'job', name: person(j.postedBy).name, title: j.title, at: j.createdAt })),
      ...latestGigs.filter((g) => g.seller)
        .map((g) => ({ type: 'gig', name: person(g.seller).name, title: g.title, at: g.createdAt }))
    ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, ACTIVITY_LIMIT);

    res.json({
      stats: {
        freelancers: freelancers.length,
        jobs: jobCount,
        gigs: Object.values(categories).reduce((sum, n) => sum + n, 0),
        paid: paid[0]?.total || 0
      },
      categories,
      job: openJob && {
        _id: openJob._id,
        title: openJob.title,
        description: openJob.description,
        budget: openJob.budget,
        skills: openJob.skills || [],
        applicants: openJob.interests?.length || 0,
        postedBy: person(openJob.postedBy),
        createdAt: openJob.createdAt
      },
      post: post && post.createdBy
        ? { _id: post._id, body: post.body, author: person(post.createdBy), createdAt: post.createdAt }
        : null,
      activity,
      reviews: reviews.filter((r) => r.reviewer).map((r) => ({
        _id: r._id, rating: r.rating, comment: r.comment, author: person(r.reviewer), role: r.reviewer.role
      }))
    });
  } catch (err) {
    return sendServerError(res, err, 'Get home error');
  }
};
