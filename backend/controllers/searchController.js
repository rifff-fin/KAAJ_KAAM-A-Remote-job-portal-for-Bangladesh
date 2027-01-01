const User = require('../models/User');
const Gig = require('../models/Gig');
const Job = require('../models/Job');
const Feed = require('../models/Feed');
const { searchFilter, emailIndexCandidates } = require('../security/blindIndex');
const { toSafeString, containsRegex, toInt, looksLikeEmail, sendServerError } = require('../utils/queryHelpers');

// CSE447: names, titles, descriptions and post bodies are stored ENCRYPTED, so
// $regex/$text cannot match them. Free-text search uses the blind-index search
// tokens instead (searchFilter): every query word must match a WHOLE word of the
// record (case-insensitive). Prefix/substring matching on encrypted data is
// impossible by design. Plain fields (skills, tags, category) still get an escaped,
// length-capped "contains" regex. Results are sorted by plain fields only.

const MAX_QUERY_LENGTH = 200;

/** Builds an $or list, dropping null/empty alternatives. Returns null if nothing remains. */
function anyOf(...alternatives) {
  const list = alternatives.filter(Boolean);
  return list.length ? { $or: list } : null;
}

// Global search across all entities
const globalSearch = async (req, res) => {
  try {
    const { q, type, page, limit } = req.query;
    const searchQuery = toSafeString(q).trim().slice(0, MAX_QUERY_LENGTH);

    if (!searchQuery) {
      return res.status(400).json({
        success: false,
        message: 'Search query is required'
      });
    }

    const searchType = toSafeString(type);
    const pageNum = toInt(page, { def: 1, min: 1, max: 1000 });
    const limitNum = toInt(limit, { def: 10, min: 1, max: 50 });
    const skip = (pageNum - 1) * limitNum;

    const words = searchFilter(searchQuery); // whole-word match on encrypted fields
    const rx = containsRegex(searchQuery);    // substring match on plain fields

    const results = {
      users: [],
      gigs: [],
      jobs: [],
      posts: []
    };

    const counts = {
      users: 0,
      gigs: 0,
      jobs: 0,
      posts: 0
    };

    // Search users (both freelancers and buyers): name/profile.name by word,
    // exact email via the email blind index, skills by substring.
    if (!searchType || searchType === 'users') {
      const match = anyOf(
        words,
        looksLikeEmail(searchQuery) && { emailIndex: { $in: emailIndexCandidates(searchQuery) } },
        rx && { 'profile.skills': rx }
      );
      if (match) {
        const userQuery = { ...match, isActive: true, isSuspended: false };
        results.users = User.decryptLean(await User.find(userQuery)
          // email is never returned to other users
          .select('name profile.avatar profile.bio profile.skills role rating stats')
          .sort({ 'rating.average': -1 })
          .skip(skip)
          .limit(limitNum)
          .lean());
        counts.users = await User.countDocuments(userQuery);
      }
    }

    // Search gigs
    if (!searchType || searchType === 'gigs') {
      const match = anyOf(words, rx && { category: rx }, rx && { tags: rx });
      if (match) {
        const gigQuery = { ...match, status: 'active' };
        results.gigs = Gig.decryptLean(await Gig.find(gigQuery)
          .populate('seller', 'name profile.avatar rating')
          .sort({ 'stats.rating': -1, createdAt: -1 })
          .skip(skip)
          .limit(limitNum)
          .lean());
        results.gigs.forEach((g) => User.decryptLean(g.seller));
        counts.gigs = await Gig.countDocuments(gigQuery);
      }
    }

    // Search jobs
    if (!searchType || searchType === 'jobs') {
      const match = anyOf(words, rx && { category: rx }, rx && { skills: rx }, rx && { tags: rx });
      if (match) {
        const jobQuery = { ...match, status: { $in: ['open', 'active'] } };
        results.jobs = Job.decryptLean(await Job.find(jobQuery)
          .select('-interests') // applicants' messages are private to the job poster
          .populate('postedBy', 'name profile.avatar')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limitNum)
          .lean());
        results.jobs.forEach((j) => User.decryptLean(j.postedBy));
        counts.jobs = await Job.countDocuments(jobQuery);
      }
    }

    // Search posts (body is encrypted → word match only)
    if ((!searchType || searchType === 'posts') && words) {
      const postQuery = words;
      results.posts = Feed.decryptLean(await Feed.find(postQuery)
        .populate('createdBy', 'name profile.avatar')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean());
      results.posts.forEach((p) => User.decryptLean(p.createdBy));
      counts.posts = await Feed.countDocuments(postQuery);
    }

    res.status(200).json({
      success: true,
      query: searchQuery,
      results,
      counts,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: counts.users + counts.gigs + counts.jobs + counts.posts
      }
    });

  } catch (error) {
    return sendServerError(res, error, 'Global search error', { success: false });
  }
};

// Quick search suggestions (for dropdown autocomplete).
// Encrypted fields only match whole words, so suggestions appear once a full
// word has been typed (prefix autocomplete over ciphertext is not possible).
const searchSuggestions = async (req, res) => {
  try {
    const searchQuery = toSafeString(req.query.q).trim().slice(0, MAX_QUERY_LENGTH);

    if (!searchQuery) {
      return res.status(200).json({
        success: true,
        suggestions: []
      });
    }

    const limit = 5; // Limit suggestions to 5 per category
    const words = searchFilter(searchQuery);
    const rx = containsRegex(searchQuery);

    const suggestions = {
      users: [],
      gigs: [],
      jobs: [],
      posts: []
    };

    // Get user suggestions
    const userMatch = anyOf(words, rx && { 'profile.skills': rx });
    if (userMatch) {
      const users = User.decryptLean(await User.find({
        ...userMatch,
        isActive: true,
        isSuspended: false
      })
        .select('name profile.avatar role')
        .limit(limit)
        .lean());

      suggestions.users = users.map(u => ({
        id: u._id,
        name: u.name,
        avatar: u.profile?.avatar,
        role: u.role,
        type: 'user'
      }));
    }

    // Get gig suggestions
    const gigMatch = anyOf(words, rx && { tags: rx });
    if (gigMatch) {
      const gigs = Gig.decryptLean(await Gig.find({ ...gigMatch, status: 'active' })
        .select('title images')
        .limit(limit)
        .lean());

      suggestions.gigs = gigs.map(g => ({
        id: g._id,
        title: g.title,
        image: g.images?.[0],
        type: 'gig'
      }));
    }

    // Get job suggestions
    const jobMatch = anyOf(words, rx && { skills: rx });
    if (jobMatch) {
      const jobs = Job.decryptLean(await Job.find({
        ...jobMatch,
        status: { $in: ['open', 'active'] }
      })
        .select('title budget')
        .limit(limit)
        .lean());

      suggestions.jobs = jobs.map(j => ({
        id: j._id,
        title: j.title,
        budget: j.budget,
        type: 'job'
      }));
    }

    res.status(200).json({
      success: true,
      suggestions
    });

  } catch (error) {
    return sendServerError(res, error, 'Search suggestions error', { success: false });
  }
};

module.exports = {
  globalSearch,
  searchSuggestions
};
