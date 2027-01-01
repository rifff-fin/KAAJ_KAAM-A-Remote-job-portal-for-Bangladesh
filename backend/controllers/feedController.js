const Feed = require('../models/Feed');
const cloudinary = require('../config/cloudinary');
const fs = require('fs');
const { toSafeString, toInt, isValidId, invalidId, sendServerError } = require('../utils/queryHelpers');

// Public author fields shown with posts and comments (never other users' email/phone).
const AUTHOR_FIELDS = 'name profile.avatar';
const AUTHOR_FIELDS_WITH_BIO = 'name profile.avatar profile.bio';

// Sorting is only allowed on plain (non-encrypted) fields.
const SORTABLE_FIELDS = new Set(['createdAt', 'updatedAt', 'share']);

const MAX_POST_LENGTH = 10000;
const MAX_COMMENT_LENGTH = 2000;

/** A post with its author and commenters populated (decrypted by the plugin). */
const findPopulatedPost = (id) => Feed.findById(id)
  .populate('createdBy', AUTHOR_FIELDS)
  .populate('comment.createdBy', AUTHOR_FIELDS);

/* ===============================
   CREATE A NEW FEED POST
================================ */
exports.createPost = async (req, res) => {
  try {
    const body = toSafeString(req.body.body, MAX_POST_LENGTH).trim();
    const createdBy = req.user.id;

    if (!body) {
      return res.status(400).json({ message: 'Post body is required' });
    }

    let media = [];
    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        try {
          const result = await cloudinary.uploader.upload(file.path, {
            folder: 'kaaj-kaam/feed',
            resource_type: 'auto'
          });

          let mediaType = 'image';
          if (result.resource_type === 'video') {
            mediaType = 'video';
          } else if (result.format === 'pdf' || result.resource_type === 'raw') {
            mediaType = 'document';
          }

          media.push({
            url: result.secure_url,
            type: mediaType
          });

          fs.unlink(file.path, () => {});
        } catch (err) {
          console.error('Media upload failed:', err);
        }
      }
    }

    const post = await Feed.create({
      createdBy,
      body,
      media
    });

    const populatedPost = await findPopulatedPost(post._id);

    res.status(201).json({
      success: true,
      message: 'Post created successfully',
      post: populatedPost
    });
  } catch (err) {
    return sendServerError(res, err, 'Create post error');
  }
};

/* ===============================
   GET ALL FEED POSTS
================================ */
exports.getAllPosts = async (req, res) => {
  try {
    const page = toInt(req.query.page, { def: 1, min: 1, max: 10000 });
    const limit = toInt(req.query.limit, { def: 10, min: 1, max: 50 });
    const requestedSort = toSafeString(req.query.sortBy);
    const sortBy = SORTABLE_FIELDS.has(requestedSort) ? requestedSort : 'createdAt';
    const skip = (page - 1) * limit;
    const userId = req.user?.id;

    const withPeople = (query) => query
      .populate('createdBy', AUTHOR_FIELDS_WITH_BIO)
      .populate('comment.createdBy', AUTHOR_FIELDS)
      .populate('upvote', 'name')
      .populate('downvote', 'name');

    let posts = [];

    // If user is logged in, prioritize posts from followed users
    if (userId) {
      const user = await require('../models/User').findById(userId).select('following');

      if (user && user.following.length > 0) {
        // Get posts from followed users
        const followingPosts = await withPeople(Feed.find({ createdBy: { $in: user.following } })
          .sort({ [sortBy]: -1 }));

        // Get remaining posts (not from followed users), including the user's own
        const remainingPostsCount = limit - followingPosts.length;
        let otherPosts = [];

        if (remainingPostsCount > 0) {
          otherPosts = await withPeople(Feed.find({
            createdBy: { $nin: user.following }
          })
            .sort({ [sortBy]: -1 })
            .limit(remainingPostsCount));
        }

        posts = [...followingPosts, ...otherPosts].slice(skip, skip + limit);
      } else {
        // User not following anyone, show all posts
        posts = await withPeople(Feed.find()
          .sort({ [sortBy]: -1 })
          .skip(skip)
          .limit(limit));
      }
    } else {
      // User not logged in, show all posts
      posts = await withPeople(Feed.find()
        .sort({ [sortBy]: -1 })
        .skip(skip)
        .limit(limit));
    }

    const total = await Feed.countDocuments();

    res.status(200).json({
      success: true,
      posts,
      pagination: {
        total,
        page,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    return sendServerError(res, err, 'Get posts error');
  }
};

/* ===============================
   GET A SINGLE POST
================================ */
exports.getPost = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'post id');

    const post = await Feed.findById(req.params.id)
      .populate('createdBy', AUTHOR_FIELDS_WITH_BIO)
      .populate('comment.createdBy', AUTHOR_FIELDS)
      .populate('upvote', 'name')
      .populate('downvote', 'name');

    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    res.status(200).json({
      success: true,
      post
    });
  } catch (err) {
    return sendServerError(res, err, 'Get post error');
  }
};

/* ===============================
   GET USER'S POSTS
================================ */
exports.getUserPosts = async (req, res) => {
  try {
    const userId = req.params.userId || req.user.id;
    if (!isValidId(userId)) return invalidId(res, 'user id');

    const page = toInt(req.query.page, { def: 1, min: 1, max: 10000 });
    const limit = toInt(req.query.limit, { def: 10, min: 1, max: 50 });
    const skip = (page - 1) * limit;

    const posts = await Feed.find({ createdBy: userId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('createdBy', AUTHOR_FIELDS)
      .populate('comment.createdBy', AUTHOR_FIELDS);

    const total = await Feed.countDocuments({ createdBy: userId });

    res.status(200).json({
      success: true,
      posts,
      pagination: {
        total,
        page,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    return sendServerError(res, err, 'Get user posts error');
  }
};

/* ===============================
   UPDATE A POST
================================ */
exports.updatePost = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'post id');

    const body = toSafeString(req.body.body, MAX_POST_LENGTH).trim();
    const post = await Feed.findById(req.params.id);

    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    if (post.createdBy.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Not authorized to update this post' });
    }

    // Only the body is editable; save() re-encrypts it and refreshes search tokens.
    if (body) post.body = body;

    await post.save();

    const updatedPost = await findPopulatedPost(post._id);

    res.status(200).json({
      success: true,
      message: 'Post updated successfully',
      post: updatedPost
    });
  } catch (err) {
    return sendServerError(res, err, 'Update post error');
  }
};

/* ===============================
   DELETE A POST
================================ */
exports.deletePost = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'post id');

    const post = await Feed.findById(req.params.id);

    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    if (post.createdBy.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized to delete this post' });
    }

    await Feed.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: 'Post deleted successfully'
    });
  } catch (err) {
    return sendServerError(res, err, 'Delete post error');
  }
};

/* ===============================
   UPVOTE A POST
================================ */
exports.upvotePost = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'post id');

    const post = await Feed.findById(req.params.id);
    const userId = req.user.id;

    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    // Check if user already upvoted
    const upvoteIndex = post.upvote.indexOf(userId);
    const downvoteIndex = post.downvote.indexOf(userId);

    // Remove from downvote if exists
    if (downvoteIndex > -1) {
      post.downvote.splice(downvoteIndex, 1);
    }

    // Toggle upvote
    if (upvoteIndex > -1) {
      post.upvote.splice(upvoteIndex, 1);
    } else {
      post.upvote.push(userId);
    }

    await post.save();

    const updatedPost = await findPopulatedPost(post._id);

    res.status(200).json({
      success: true,
      message: upvoteIndex > -1 ? 'Upvote removed' : 'Post upvoted',
      post: updatedPost
    });
  } catch (err) {
    return sendServerError(res, err, 'Upvote error');
  }
};

/* ===============================
   DOWNVOTE A POST
================================ */
exports.downvotePost = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'post id');

    const post = await Feed.findById(req.params.id);
    const userId = req.user.id;

    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    // Check if user already downvoted
    const downvoteIndex = post.downvote.indexOf(userId);
    const upvoteIndex = post.upvote.indexOf(userId);

    // Remove from upvote if exists
    if (upvoteIndex > -1) {
      post.upvote.splice(upvoteIndex, 1);
    }

    // Toggle downvote
    if (downvoteIndex > -1) {
      post.downvote.splice(downvoteIndex, 1);
    } else {
      post.downvote.push(userId);
    }

    await post.save();

    const updatedPost = await findPopulatedPost(post._id);

    res.status(200).json({
      success: true,
      message: downvoteIndex > -1 ? 'Downvote removed' : 'Post downvoted',
      post: updatedPost
    });
  } catch (err) {
    return sendServerError(res, err, 'Downvote error');
  }
};

/* ===============================
   ADD A COMMENT
================================ */
exports.addComment = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'post id');

    const body = toSafeString(req.body.body, MAX_COMMENT_LENGTH).trim();
    const post = await Feed.findById(req.params.id);

    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    if (!body) {
      return res.status(400).json({ message: 'Comment body is required' });
    }

    // push + save (not $push) so the comment body is encrypted
    post.comment.push({
      createdBy: req.user.id,
      body
    });

    await post.save();

    const updatedPost = await findPopulatedPost(post._id);

    res.status(200).json({
      success: true,
      message: 'Comment added successfully',
      post: updatedPost
    });
  } catch (err) {
    return sendServerError(res, err, 'Add comment error');
  }
};

/* ===============================
   EDIT A COMMENT (comment author only)
   Route (to be wired): PUT /api/feed/:id/comment/:commentId
================================ */
exports.updateComment = async (req, res) => {
  try {
    const { id, commentId } = req.params;
    if (!isValidId(id)) return invalidId(res, 'post id');
    if (!isValidId(commentId)) return invalidId(res, 'comment id');

    const body = toSafeString(req.body.body, MAX_COMMENT_LENGTH).trim();
    if (!body) {
      return res.status(400).json({ message: 'Comment body is required' });
    }

    const post = await Feed.findById(id);
    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    const comment = post.comment.id(commentId);
    if (!comment) {
      return res.status(404).json({ message: 'Comment not found' });
    }

    if (comment.createdBy.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Not authorized to edit this comment' });
    }

    // Change in memory + save (not 'comment.$.body') so it is re-encrypted.
    comment.body = body;
    await post.save();

    const updatedPost = await findPopulatedPost(post._id);

    res.status(200).json({
      success: true,
      message: 'Comment updated successfully',
      post: updatedPost
    });
  } catch (err) {
    return sendServerError(res, err, 'Update comment error');
  }
};

/* ===============================
   DELETE A COMMENT
================================ */
exports.deleteComment = async (req, res) => {
  try {
    const { commentId } = req.params;
    if (!isValidId(req.params.id)) return invalidId(res, 'post id');
    if (!isValidId(commentId)) return invalidId(res, 'comment id');

    const post = await Feed.findById(req.params.id);

    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    const comment = post.comment.id(commentId);
    if (!comment) {
      return res.status(404).json({ message: 'Comment not found' });
    }

    if (comment.createdBy.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized to delete this comment' });
    }

    post.comment.pull(commentId);
    await post.save();

    const updatedPost = await findPopulatedPost(post._id);

    res.status(200).json({
      success: true,
      message: 'Comment deleted successfully',
      post: updatedPost
    });
  } catch (err) {
    return sendServerError(res, err, 'Delete comment error');
  }
};

/* ===============================
   SHARE A POST
================================ */
exports.sharePost = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res, 'post id');

    // Plain counter: an atomic $inc avoids lost updates and touches no encrypted field.
    const post = await Feed.findByIdAndUpdate(
      req.params.id,
      { $inc: { share: 1 } },
      { new: true }
    ).select('share');

    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    res.status(200).json({
      success: true,
      message: 'Post shared successfully',
      shareCount: post.share
    });
  } catch (err) {
    return sendServerError(res, err, 'Share post error');
  }
};
