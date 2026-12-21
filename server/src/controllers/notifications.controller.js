import Notification from '../models/Notification.js';

// Notifications are read-only for clients: creation happens server-side via
// utils/notify.js only — there is deliberately no POST endpoint.

export async function listNotifications(req, res, next) {
  try {
    const { page, limit } = req.query;
    const filter = { recipient: req.user._id };

    const [total, unreadCount, notifications] = await Promise.all([
      Notification.countDocuments(filter),
      Notification.countDocuments({ ...filter, isRead: false }),
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate([
          { path: 'relatedItem', select: 'title images' },
          { path: 'relatedRequest', select: 'status requestedStartDate requestedEndDate' },
        ])
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      data: { notifications, unreadCount, page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return next(error);
  }
}

export async function markNotificationRead(req, res, next) {
  try {
    // Own-only: someone else's id must look exactly like a missing one (404).
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipient: req.user._id },
      { $set: { isRead: true } },
      { returnDocument: 'after' }
    );
    if (!notification) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }
    // Idempotent: marking an already-read notification is still a 200.
    return res.status(200).json({ success: true, data: { notification } });
  } catch (error) {
    return next(error);
  }
}

export async function markAllRead(req, res, next) {
  try {
    const result = await Notification.updateMany(
      { recipient: req.user._id, isRead: false },
      { $set: { isRead: true } }
    );
    return res.status(200).json({ success: true, data: { updated: result.modifiedCount } });
  } catch (error) {
    return next(error);
  }
}
