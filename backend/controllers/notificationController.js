// backend/controllers/notificationController.js
const Notification = require('../models/Notification');
const { toInt, isValidId, invalidId, sendServerError } = require('../utils/queryHelpers');

// ────── Get Notifications ──────
const getNotifications = async (req, res) => {
  try {
    const userId = req.user.id;
    const limit = toInt(req.query.limit, { def: 20, min: 1, max: 100 });
    const skip = toInt(req.query.skip, { def: 0, min: 0, max: 100000 });

    const query = { recipient: userId };
    if (req.query.unreadOnly === 'true') query.isRead = false;

    // Normal (non-lean) query: title/message come back decrypted.
    const notifications = await Notification.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skip);

    const total = await Notification.countDocuments(query);
    const unreadCount = await Notification.countDocuments({
      recipient: userId,
      isRead: false
    });

    res.json({
      notifications,
      total,
      unreadCount,
      hasMore: skip + limit < total
    });
  } catch (err) {
    return sendServerError(res, err, 'Error in getNotifications');
  }
};

// ────── Mark as Read ──────
const markAsRead = async (req, res) => {
  try {
    const { notificationId } = req.params;
    const userId = req.user.id;
    if (!isValidId(notificationId)) return invalidId(res, 'notification id');

    const notification = await Notification.findById(notificationId);
    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    if (notification.recipient.toString() !== userId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    notification.isRead = true;
    notification.readAt = new Date();
    await notification.save();

    res.json(notification);
  } catch (err) {
    return sendServerError(res, err, 'Error in markAsRead');
  }
};

// ────── Mark All as Read ──────
const markAllAsRead = async (req, res) => {
  try {
    const userId = req.user.id;

    // isRead/readAt are plain fields: atomic update is fine
    await Notification.updateMany(
      { recipient: userId, isRead: false },
      {
        isRead: true,
        readAt: new Date()
      }
    );

    res.json({ message: 'All notifications marked as read' });
  } catch (err) {
    return sendServerError(res, err, 'Error in markAllAsRead');
  }
};

// ────── Delete Notification ──────
const deleteNotification = async (req, res) => {
  try {
    const { notificationId } = req.params;
    const userId = req.user.id;
    if (!isValidId(notificationId)) return invalidId(res, 'notification id');

    const notification = await Notification.findById(notificationId);
    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    if (notification.recipient.toString() !== userId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    await Notification.findByIdAndDelete(notificationId);

    res.json({ message: 'Notification deleted' });
  } catch (err) {
    return sendServerError(res, err, 'Error in deleteNotification');
  }
};

// ────── Get Unread Count ──────
const getUnreadCount = async (req, res) => {
  try {
    const userId = req.user.id;

    const unreadCount = await Notification.countDocuments({
      recipient: userId,
      isRead: false
    });

    res.json({ unreadCount });
  } catch (err) {
    return sendServerError(res, err, 'Error in getUnreadCount');
  }
};

module.exports = {
  getNotifications,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  getUnreadCount
};
