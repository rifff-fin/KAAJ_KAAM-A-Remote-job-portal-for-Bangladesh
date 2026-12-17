const User = require('../models/User');
const cloudinary = require('../config/cloudinary');
const {
  toSafeString, toNumber, toInt, isValidId, invalidId, sendServerError
} = require('../utils/queryHelpers');

// CSE447: name, contact fields, bio, experience and education are encrypted by the
// User model plugin on save(), so every profile change below is made on a loaded
// document followed by user.save() (never findByIdAndUpdate with these fields).

const AVAILABILITY = ['available', 'unavailable', 'part-time'];
const PROFICIENCY = ['native', 'fluent', 'conversational', 'basic'];
const PROJECT_SIZES = ['small', 'medium', 'large', 'long-term'];

// Public profile fields for seller listings (no email, phone or company contact).
const SELLER_LIST_FIELDS = 'name profile.name profile.avatar profile.bio profile.skills profile.level ' +
  'profile.location profile.hourlyRate profile.availability profile.languages profile.responseTime ' +
  'rating stats createdAt';
const FOLLOW_FIELDS = 'name profile.avatar profile.bio';

/** Trimmed plain string from request input ('' for objects/arrays). */
const str = (value, max = 500) => toSafeString(value, max).trim();

const toDate = (value) => {
  const s = toSafeString(value, 100);
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

const toFlag = (value) => value === true || value === 'true';

/** Whitelisted language entries. */
function cleanLanguages(list) {
  return list.slice(0, 20)
    .map((l) => ({
      name: str(l && l.name, 100),
      proficiency: PROFICIENCY.includes(l && l.proficiency) ? l.proficiency : undefined
    }))
    .filter((l) => l.name);
}

/** Whitelisted experience entries (title/company/description are encrypted on save). */
function cleanExperience(list) {
  return list.slice(0, 30)
    .map((e) => ({
      title: str(e && e.title, 200),
      company: str(e && e.company, 200),
      type: ['freelance', 'company'].includes(e && e.type) ? e.type : undefined,
      startDate: toDate(e && e.startDate),
      endDate: toDate(e && e.endDate),
      current: toFlag(e && e.current),
      description: str(e && e.description, 5000)
    }))
    .filter((e) => e.title || e.company);
}

/** Whitelisted education entries (degree/institute are encrypted on save). */
function cleanEducation(list) {
  return list.slice(0, 20)
    .map((e) => ({
      degree: str(e && e.degree, 200),
      institute: str(e && e.institute, 200),
      year: toInt(e && e.year, { def: undefined, min: 1900, max: 2100 })
    }))
    .filter((e) => e.degree || e.institute);
}

/** Applies a validated hourly rate; returns an error message or null. */
function applyHourlyRate(user, value, max) {
  if (value === undefined || value === null || value === '') return null; // left unchanged
  const rate = toNumber(value);
  if (!Number.isFinite(rate) || rate < 0 || rate > max) {
    return max === Infinity ? 'Hourly rate must be positive' : `Hourly rate must be between 0 and ${max}`;
  }
  user.profile.hourlyRate = rate;
  return null;
}

// Get user profile (the logged-in user's own, full profile)
const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Remove sensitive information
    const userProfile = user.toObject();
    delete userProfile.password;
    delete userProfile.verificationToken;
    delete userProfile.verificationTokenExpiry;
    delete userProfile.emailIndex;
    delete userProfile.searchTokens;
    delete userProfile.reportedBy; // who reported this user (and why) stays with admins

    res.status(200).json({
      success: true,
      user: userProfile
    });
  } catch (error) {
    return sendServerError(res, error, 'Get profile error');
  }
};

// Update user profile
const updateProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const name = str(req.body.name, 100);
    const bio = str(req.body.bio, 5000);
    const location = str(req.body.location, 200);
    const phone = str(req.body.phone, 50);
    const website = str(req.body.website, 500);
    const { skills, hourlyRate, availability } = req.body;

    // Update basic profile fields
    if (name) user.profile.name = name;
    if (bio) user.profile.bio = bio;
    if (location) user.profile.location = location;
    if (phone) user.profile.phone = phone;
    if (website) user.profile.website = website;

    // Seller-specific fields
    if (user.role === 'seller') {
      if (Array.isArray(skills)) {
        user.profile.skills = skills.map((s) => str(s, 100)).filter(Boolean).slice(0, 15);
      }
      const rateError = applyHourlyRate(user, hourlyRate, Infinity);
      if (rateError) {
        return res.status(400).json({ message: rateError });
      }
      if (AVAILABILITY.includes(availability)) {
        user.profile.availability = availability;
      }
    }

    await user.save();

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profile: user.profile,
        rating: user.rating,
        stats: user.stats
      }
    });
  } catch (error) {
    return sendServerError(res, error, 'Update profile error');
  }
};

// Update profile avatar
const updateAvatar = async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'No image file provided' });
    }

    // Delete old avatar from cloudinary if it exists
    if (user.profile.avatar) {
      try {
        const publicId = user.profile.avatar.split('/').pop().split('.')[0];
        await cloudinary.uploader.destroy(`avatars/${publicId}`);
      } catch (err) {
        console.error('Error deleting old avatar:', err);
      }
    }

    // Upload new avatar to cloudinary
    const result = await cloudinary.uploader.upload(req.file.path, {
      folder: 'avatars',
      width: 300,
      height: 300,
      crop: 'fill',
      quality: 'auto'
    });

    user.profile.avatar = result.secure_url;
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Avatar updated successfully',
      avatar: user.profile.avatar
    });
  } catch (error) {
    return sendServerError(res, error, 'Update avatar error');
  }
};

/** Name change shared by the seller/buyer handlers; returns an error message or null. */
function applyName(user, value) {
  if (value === undefined) return null;
  const name = str(value, 100);
  if (!name) return 'Name cannot be empty';
  user.name = name;
  user.profile.name = name; // Keep profile.name in sync
  return null;
}

/** Common contact/bio fields; `undefined` leaves a field unchanged, '' clears it. */
function applyCommonFields(user, body) {
  if (body.bio !== undefined) user.profile.bio = str(body.bio, 5000);
  if (body.location !== undefined) user.profile.location = str(body.location, 200);
  if (body.phone !== undefined) user.profile.phone = str(body.phone, 50);
  if (body.website !== undefined) user.profile.website = str(body.website, 500);
}

// Update seller-specific profile fields
const updateSellerProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.role !== 'seller') {
      return res.status(403).json({ message: 'Only sellers can update seller profile' });
    }

    const { skills, hourlyRate, availability, languages, experience, education, responseTime } = req.body;

    // Update top-level name field
    const nameError = applyName(user, req.body.name);
    if (nameError) {
      return res.status(400).json({ message: nameError });
    }

    // Update common profile fields
    applyCommonFields(user, req.body);

    // Update seller-specific fields
    if (Array.isArray(skills)) {
      if (skills.length > 15) {
        return res.status(400).json({ message: 'Maximum 15 skills allowed' });
      }
      user.profile.skills = skills.map((s) => str(s, 100)).filter(Boolean);
    }

    const rateError = applyHourlyRate(user, hourlyRate, 10000);
    if (rateError) {
      return res.status(400).json({ message: rateError });
    }

    if (AVAILABILITY.includes(availability)) {
      user.profile.availability = availability;
    }

    // Update new fields (whitelisted sub-fields only)
    if (Array.isArray(languages)) user.profile.languages = cleanLanguages(languages);
    if (Array.isArray(experience)) user.profile.experience = cleanExperience(experience);
    if (Array.isArray(education)) user.profile.education = cleanEducation(education);
    if (responseTime) user.profile.responseTime = str(responseTime, 100);

    await user.save();

    res.status(200).json({
      success: true,
      message: 'Seller profile updated successfully',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profile: user.profile,
        rating: user.rating,
        stats: user.stats,
        badges: user.badges,
        wallet: user.wallet,
        isVerified: user.isVerified,
        isActive: user.isActive,
        lastActive: user.lastActive,
        createdAt: user.createdAt
      }
    });
  } catch (error) {
    return sendServerError(res, error, 'Update seller profile error');
  }
};

// Update buyer-specific profile fields
const updateBuyerProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.role !== 'buyer') {
      return res.status(403).json({ message: 'Only buyers can update buyer profile' });
    }

    const { companyName, industry, projectPreferences } = req.body;

    // Update top-level name field
    const nameError = applyName(user, req.body.name);
    if (nameError) {
      return res.status(400).json({ message: nameError });
    }

    // Update buyer profile fields
    applyCommonFields(user, req.body);
    if (companyName !== undefined) user.profile.companyName = str(companyName, 200);
    if (industry !== undefined) user.profile.industry = str(industry, 100);
    if (projectPreferences && typeof projectPreferences === 'object' && !Array.isArray(projectPreferences)) {
      user.profile.projectPreferences = {
        budgetRange: str(projectPreferences.budgetRange, 100) || undefined,
        projectSize: PROJECT_SIZES.includes(projectPreferences.projectSize) ? projectPreferences.projectSize : undefined
      };
    }

    await user.save();

    res.status(200).json({
      success: true,
      message: 'Buyer profile updated successfully',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profile: user.profile,
        rating: user.rating,
        stats: user.stats,
        badges: user.badges,
        wallet: user.wallet,
        isVerified: user.isVerified,
        isActive: user.isActive,
        lastActive: user.lastActive,
        createdAt: user.createdAt
      }
    });
  } catch (error) {
    return sendServerError(res, error, 'Update buyer profile error');
  }
};

// Get public profile (for viewing other users)
const getPublicProfile = async (req, res) => {
  try {
    if (!isValidId(req.params.userId)) return invalidId(res, 'user id');

    const user = await User.findById(req.params.userId);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (!user.isActive || user.isSuspended) {
      return res.status(403).json({ message: 'User profile is not available' });
    }

    // Return only public information (no email or phone)
    const publicProfile = {
      id: user._id,
      name: user.name,
      role: user.role,
      profile: {
        name: user.profile.name,
        bio: user.profile.bio,
        avatar: user.profile.avatar,
        skills: user.profile.skills,
        level: user.profile.level,
        location: user.profile.location,
        website: user.profile.website,
        hourlyRate: user.profile.hourlyRate,
        availability: user.profile.availability,
        languages: user.profile.languages,
        experience: user.profile.experience,
        education: user.profile.education,
        responseTime: user.profile.responseTime,
        companyName: user.profile.companyName,
        industry: user.profile.industry,
        projectPreferences: user.profile.projectPreferences
      },
      rating: user.rating,
      stats: user.stats,
      badges: user.badges,
      isVerified: user.isVerified,
      lastActive: user.lastActive,
      createdAt: user.createdAt
    };

    res.status(200).json({
      success: true,
      user: publicProfile
    });
  } catch (error) {
    return sendServerError(res, error, 'Get public profile error');
  }
};

// Search sellers by skills or other criteria (plain fields only; no encrypted field is queried)
const searchSellers = async (req, res) => {
  try {
    const { skills, minRating, maxHourlyRate, availability } = req.query;
    const page = toInt(req.query.page, { def: 1, min: 1, max: 1000 });
    const limit = toInt(req.query.limit, { def: 10, min: 1, max: 50 });

    const query = {
      role: 'seller',
      isActive: true,
      isSuspended: false
    };

    const skillsArray = toSafeString(skills, 1000).split(',').map(s => s.trim()).filter(Boolean).slice(0, 20);
    if (skillsArray.length) {
      query['profile.skills'] = { $in: skillsArray };
    }

    const rating = toNumber(minRating);
    if (Number.isFinite(rating)) {
      query['rating.average'] = { $gte: rating };
    }

    const maxRate = toNumber(maxHourlyRate);
    if (Number.isFinite(maxRate)) {
      query['profile.hourlyRate'] = { $lte: maxRate };
    }

    if (AVAILABILITY.includes(availability)) {
      query['profile.availability'] = availability;
    }

    const skip = (page - 1) * limit;

    const sellers = await User.find(query)
      .select(SELLER_LIST_FIELDS)
      .sort({ 'rating.average': -1, 'stats.completedOrders': -1 })
      .skip(skip)
      .limit(limit);

    const total = await User.countDocuments(query);

    res.status(200).json({
      success: true,
      sellers,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    return sendServerError(res, error, 'Search sellers error');
  }
};

// Update user stats (internal use - should be called from other controllers)
const updateUserStats = async (userId, statsUpdate) => {
  try {
    const user = await User.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    if (statsUpdate.totalOrders !== undefined) {
      user.stats.totalOrders += statsUpdate.totalOrders;
    }
    if (statsUpdate.completedOrders !== undefined) {
      user.stats.completedOrders += statsUpdate.completedOrders;
    }
    if (statsUpdate.cancelledOrders !== undefined) {
      user.stats.cancelledOrders += statsUpdate.cancelledOrders;
    }
    if (statsUpdate.totalEarnings !== undefined) {
      user.stats.totalEarnings += statsUpdate.totalEarnings;
      user.profile.earnings += statsUpdate.totalEarnings;
    }
    if (statsUpdate.xp !== undefined) {
      user.stats.xp += statsUpdate.xp;
      // Level up logic (every 1000 XP = 1 level)
      user.profile.level = Math.floor(user.stats.xp / 1000) + 1;
    }

    await user.save();
    return user;
  } catch (error) {
    console.error('Update user stats error:', error);
    throw error;
  }
};

// Block a user
const blockUser = async (req, res) => {
  try {
    const userId = req.user.id;
    const targetUserId = toSafeString(req.body.targetUserId);
    if (!isValidId(targetUserId)) return invalidId(res, 'user id');

    if (userId === targetUserId) {
      return res.status(400).json({ message: 'You cannot block yourself' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.blockedUsers.includes(targetUserId)) {
      return res.status(400).json({ message: 'User already blocked' });
    }

    user.blockedUsers.push(targetUserId);
    await user.save();

    res.status(200).json({
      success: true,
      message: 'User blocked successfully'
    });
  } catch (error) {
    return sendServerError(res, error, 'Block user error');
  }
};

// Unblock a user
const unblockUser = async (req, res) => {
  try {
    const userId = req.user.id;
    const targetUserId = toSafeString(req.body.targetUserId);
    if (!isValidId(targetUserId)) return invalidId(res, 'user id');

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    user.blockedUsers = user.blockedUsers.filter(id => id.toString() !== targetUserId);
    await user.save();

    res.status(200).json({
      success: true,
      message: 'User unblocked successfully'
    });
  } catch (error) {
    return sendServerError(res, error, 'Unblock user error');
  }
};

// Report a user
const reportUser = async (req, res) => {
  try {
    const userId = req.user.id;
    const targetUserId = toSafeString(req.body.targetUserId);
    const reason = str(req.body.reason, 2000);
    if (!isValidId(targetUserId)) return invalidId(res, 'user id');

    if (userId === targetUserId) {
      return res.status(400).json({ message: 'You cannot report yourself' });
    }

    if (reason.length < 10) {
      return res.status(400).json({ message: 'Please provide a detailed reason (at least 10 characters)' });
    }

    const targetUser = await User.findById(targetUserId);
    if (!targetUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Check if already reported by this user
    const alreadyReported = targetUser.reportedBy.some(
      report => report.user && report.user.toString() === userId
    );

    if (alreadyReported) {
      return res.status(400).json({ message: 'You have already reported this user' });
    }

    // push + save (not $push) so the reason is encrypted
    targetUser.reportedBy.push({
      user: userId,
      reason,
      reportedAt: new Date()
    });

    await targetUser.save();

    res.status(200).json({
      success: true,
      message: 'User reported successfully. Our team will review this report.'
    });
  } catch (error) {
    return sendServerError(res, error, 'Report user error');
  }
};

// Follow a user
const followUser = async (req, res) => {
  try {
    const userId = req.user.id;
    const { targetUserId } = req.params;
    if (!isValidId(targetUserId)) return invalidId(res, 'user id');

    if (userId === targetUserId) {
      return res.status(400).json({ message: 'You cannot follow yourself' });
    }

    const user = await User.findById(userId);
    const targetUser = await User.findById(targetUserId);

    if (!user || !targetUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Check if already following
    const alreadyFollowing = user.following.includes(targetUserId);

    if (alreadyFollowing) {
      return res.status(400).json({ message: 'You are already following this user' });
    }

    // Add to following and followers
    user.following.push(targetUserId);
    targetUser.followers.push(userId);

    await user.save();
    await targetUser.save();

    res.status(200).json({
      success: true,
      message: 'User followed successfully',
      followingCount: user.following.length,
      followersCount: targetUser.followers.length
    });
  } catch (error) {
    return sendServerError(res, error, 'Follow user error');
  }
};

// Unfollow a user
const unfollowUser = async (req, res) => {
  try {
    const userId = req.user.id;
    const { targetUserId } = req.params;
    if (!isValidId(targetUserId)) return invalidId(res, 'user id');

    if (userId === targetUserId) {
      return res.status(400).json({ message: 'Invalid operation' });
    }

    const user = await User.findById(userId);
    const targetUser = await User.findById(targetUserId);

    if (!user || !targetUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Check if following
    const followingIndex = user.following.indexOf(targetUserId);
    const followerIndex = targetUser.followers.indexOf(userId);

    if (followingIndex === -1) {
      return res.status(400).json({ message: 'You are not following this user' });
    }

    // Remove from following and followers
    user.following.splice(followingIndex, 1);
    if (followerIndex !== -1) {
      targetUser.followers.splice(followerIndex, 1);
    }

    await user.save();
    await targetUser.save();

    res.status(200).json({
      success: true,
      message: 'User unfollowed successfully',
      followingCount: user.following.length,
      followersCount: targetUser.followers.length
    });
  } catch (error) {
    return sendServerError(res, error, 'Unfollow user error');
  }
};

// Get user's followers
const getFollowers = async (req, res) => {
  try {
    const userId = req.params.userId || req.user?.id;
    if (!isValidId(userId)) return invalidId(res, 'user id');

    const user = await User.findById(userId).select('followers').populate('followers', FOLLOW_FIELDS);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.status(200).json({
      success: true,
      followers: user.followers,
      count: user.followers.length
    });
  } catch (error) {
    return sendServerError(res, error, 'Get followers error');
  }
};

// Get user's following
const getFollowing = async (req, res) => {
  try {
    const userId = req.params.userId || req.user?.id;
    if (!isValidId(userId)) return invalidId(res, 'user id');

    const user = await User.findById(userId).select('following').populate('following', FOLLOW_FIELDS);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.status(200).json({
      success: true,
      following: user.following,
      count: user.following.length
    });
  } catch (error) {
    return sendServerError(res, error, 'Get following error');
  }
};

module.exports = {
  getProfile,
  updateProfile,
  updateAvatar,
  updateSellerProfile,
  updateBuyerProfile,
  getPublicProfile,
  searchSellers,
  updateUserStats,
  blockUser,
  unblockUser,
  reportUser,
  followUser,
  unfollowUser,
  getFollowers,
  getFollowing
};
