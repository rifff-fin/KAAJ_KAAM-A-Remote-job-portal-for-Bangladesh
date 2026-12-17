const Gig = require('../models/Gig');
const cloudinary = require('../config/cloudinary');
const fs = require('fs');
const { searchFilter } = require('../security/blindIndex');
const {
  toSafeString, containsRegex, isValidId, invalidId, toNumber, sendServerError
} = require('../utils/queryHelpers');

// Public seller fields shown with a gig (never the seller's email or phone).
const SELLER_FIELDS = 'name profile.name profile.avatar profile.bio profile.level profile.skills profile.availability rating';

/* ===============================
   CREATE A NEW GIG
================================ */
exports.createGig = async (req, res) => {
  try {
    const title = toSafeString(req.body.title, 200).trim();
    const description = toSafeString(req.body.description).trim();
    const category = toSafeString(req.body.category, 100).trim();
    const price = toNumber(req.body.price);
    const deliveryTime = toNumber(req.body.deliveryTime);
    const seller = req.user.id;

    if (!title || !description || !category || !req.body.price || !req.body.deliveryTime) {
      return res.status(400).json({ message: 'All fields are required' });
    }

    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(deliveryTime) || deliveryTime <= 0) {
      return res.status(400).json({ message: 'Price and delivery time must be positive numbers' });
    }

    let image = '';
    if (req.file) {
      try {
        const result = await cloudinary.uploader.upload(req.file.path, {
          folder: 'kaaj-kaam/gigs'
        });
        image = result.secure_url;
        fs.unlink(req.file.path, () => {});
      } catch (err) {
        console.error('Gig image upload failed:', err);
        return res.status(500).json({ message: 'Image upload failed' });
      }
    }

    const gig = await Gig.create({
      title,
      description,
      category,
      basePrice: price,
      deliveryDays: deliveryTime,
      thumbnail: image,
      images: image ? [image] : [],
      seller
    });

    res.status(201).json({
      success: true,
      message: 'Gig created successfully',
      gig
    });
  } catch (err) {
    return sendServerError(res, err, 'Create gig error');
  }
};

/* ===============================
   GET ALL GIGS (ONLY AVAILABLE SELLERS)
================================ */
exports.getAllGigs = async (req, res) => {
  try {
    const search = toSafeString(req.query.search, 200).trim();
    const category = toSafeString(req.query.category, 100);
    const conditions = [];

    if (search) {
      // title/description are encrypted: whole-word match through blind-index
      // tokens (prefix/substring matching on ciphertext is impossible). Plain
      // fields keep an escaped substring match.
      const rx = containsRegex(search);
      conditions.push({ $or: [searchFilter(search), { category: rx }, { tags: rx }].filter(Boolean) });
    }

    if (category && category !== 'all') {
      conditions.push({ category });
    }

    const query = conditions.length ? { $and: conditions } : {};

    const gigs = await Gig.find(query)
      .populate('seller', SELLER_FIELDS);

    // ✅ FILTER UNAVAILABLE SELLERS
    const filteredGigs = gigs.filter(gig =>
      gig.seller &&
      gig.seller.profile &&
      gig.seller.profile.availability === 'available'
    );

    // ✅ CALCULATE KK RATING AND SORT
    // KK Rating = orders + clicks + (seller rating * 10)
    const gigsWithRating = filteredGigs.map(gig => {
      const orders = gig.stats?.orders || 0;
      const clicks = gig.stats?.views || 0;
      const sellerRating = gig.seller?.rating?.average || 0;
      const kkRating = orders + clicks + (sellerRating * 10);

      return {
        ...gig.toObject(),
        kkRating
      };
    });

    // Sort by KK rating (highest first)
    gigsWithRating.sort((a, b) => b.kkRating - a.kkRating);

    res.json(gigsWithRating);
  } catch (err) {
    return sendServerError(res, err, 'Get gigs error');
  }
};

/* ===============================
   GET MY GIGS (SELLER)
================================ */
exports.getMyGigs = async (req, res) => {
  try {
    const gigs = await Gig.find({ seller: req.user.id })
      .sort({ createdAt: -1 });

    res.json(gigs);
  } catch (err) {
    return sendServerError(res, err, 'Get my gigs error');
  }
};

/* ===============================
   GET SINGLE GIG
================================ */
exports.getGig = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'gig id');

    const gig = await Gig.findById(req.params.id)
      .populate('seller', SELLER_FIELDS);

    if (!gig) {
      return res.status(404).json({ message: 'Gig not found' });
    }

    // ❌ BLOCK IF SELLER IS UNAVAILABLE
    if (
      gig.seller?.profile?.availability &&
      gig.seller.profile.availability !== 'available'
    ) {
      return res.status(404).json({ message: 'Gig not available' });
    }

    // ✅ INCREMENT CLICK/VIEW COUNT (plain counter: atomic update is fine)
    await Gig.findByIdAndUpdate(req.params.id, {
      $inc: { 'stats.views': 1 }
    });

    res.json(gig);
  } catch (err) {
    return sendServerError(res, err, 'Get gig error');
  }
};

/* ===============================
   UPDATE GIG (WITH EDIT RESTRICTION)
================================ */
exports.updateGig = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'gig id');

    const gig = await Gig.findById(req.params.id);

    if (!gig) {
      return res.status(404).json({ message: 'Gig not found' });
    }

    if (gig.seller.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    // Check if user can edit (once per week restriction)
    if (gig.lastEditedAt) {
      const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      if (gig.lastEditedAt > oneWeekAgo) {
        const nextEditDate = new Date(gig.lastEditedAt.getTime() + 7 * 24 * 60 * 60 * 1000);
        return res.status(403).json({
          message: 'You can only edit your gig once per week',
          nextEditDate: nextEditDate.toISOString()
        });
      }
    }

    // Whitelisted fields only (no seller/stats/status from the client)
    const title = toSafeString(req.body.title, 200).trim();
    const description = toSafeString(req.body.description).trim();
    const category = toSafeString(req.body.category, 100).trim();
    const price = toNumber(req.body.price);
    const deliveryTime = toNumber(req.body.deliveryTime);

    // Title cannot be edited
    if (title && title !== gig.title) {
      return res.status(400).json({ message: 'Title cannot be edited' });
    }

    // Category cannot be edited
    if (category && category !== gig.category) {
      return res.status(400).json({ message: 'Category cannot be edited' });
    }

    // Update allowed fields (save() re-encrypts the description)
    if (description) gig.description = description;
    if (Number.isFinite(price) && price > 0) gig.basePrice = price;
    if (Number.isFinite(deliveryTime) && deliveryTime > 0) gig.deliveryDays = deliveryTime;

    if (req.file) {
      const result = await cloudinary.uploader.upload(req.file.path, {
        folder: 'kaaj-kaam/gigs'
      });
      gig.thumbnail = result.secure_url;
      gig.images = [result.secure_url];
      fs.unlink(req.file.path, () => {});
    }

    // Update last edited timestamp
    gig.lastEditedAt = new Date();
    await gig.save();

    res.json({
      success: true,
      message: 'Gig updated successfully',
      gig
    });
  } catch (err) {
    return sendServerError(res, err, 'Update gig error');
  }
};

/* ===============================
   DELETE GIG
================================ */
exports.deleteGig = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'gig id');

    const gig = await Gig.findById(req.params.id);

    if (!gig) {
      return res.status(404).json({ message: 'Gig not found' });
    }

    if (gig.seller.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    await Gig.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'Gig deleted successfully'
    });
  } catch (err) {
    return sendServerError(res, err, 'Delete gig error');
  }
};
