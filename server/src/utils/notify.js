import Notification from '../models/Notification.js';

// Best-effort by design: this swallows and logs its own errors and is only
// ever called AFTER a state change has committed, so a notification failure
// can never change the outcome of a successful business transition
// (Phase 4 requirement — covered by tests).
export async function notify({ recipient, type, title, message, item = null, request = null }) {
  try {
    await Notification.create({
      recipient,
      type,
      title,
      message,
      relatedItem: item,
      relatedRequest: request,
    });
  } catch (error) {
    console.error(`[notify] failed to create ${type}:`, error.message);
  }
}
