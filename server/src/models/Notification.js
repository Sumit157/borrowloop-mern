import mongoose from 'mongoose';

// One type per lifecycle event; titles/messages are written by notify().
export const NOTIFICATION_TYPES = [
  'borrow_requested',
  'borrow_approved',
  'borrow_rejected',
  'borrow_cancelled',
  'handover_confirmed',
  'borrowed',
  'return_requested',
  'completed',
  'overdue',
  'disputed',
];

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    message: { type: String, required: true, trim: true, maxlength: 300 },
    relatedItem: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', default: null },
    relatedRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'BorrowRequest', default: null },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 }); // unread count + filtered views
notificationSchema.index({ recipient: 1, createdAt: -1 }); // default listing order

export default mongoose.model('Notification', notificationSchema);
