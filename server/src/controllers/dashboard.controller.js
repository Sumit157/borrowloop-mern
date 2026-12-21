import BorrowRequest from '../models/BorrowRequest.js';
import Item from '../models/Item.js';
import Notification from '../models/Notification.js';

const ACTIVE_BORROWING = ['borrowed', 'return_requested', 'overdue', 'disputed'];
export const DASHBOARD_STATUSES = Object.freeze({
  activeBorrowing: ACTIVE_BORROWING,
  pendingReceived: ['pending'],
  awaitingConfirmation: ['handover_confirmed', 'return_requested', 'overdue'],
});

export async function getSummary(req, res, next) {
  try {
    const userId = req.user._id;
    const [activeListings, pendingReceived, activeBorrowing, completedTransactions, notifications, recentRequests] =
      await Promise.all([
        Item.countDocuments({ owner: userId, status: 'available' }),
        BorrowRequest.countDocuments({ lender: userId, status: { $in: DASHBOARD_STATUSES.pendingReceived } }),
        BorrowRequest.countDocuments({
          $or: [{ borrower: userId }, { lender: userId }],
          status: { $in: DASHBOARD_STATUSES.activeBorrowing },
        }),
        BorrowRequest.countDocuments({
          $or: [{ borrower: userId }, { lender: userId }],
          status: 'completed',
        }),
        Notification.find({ recipient: userId }).sort({ createdAt: -1 }).limit(5)
          .select('type title message isRead relatedItem relatedRequest createdAt').lean(),
        BorrowRequest.find({ $or: [{ borrower: userId }, { lender: userId }] })
          .sort({ updatedAt: -1 }).limit(5).populate('item', 'title')
          .populate('borrower', 'name').populate('lender', 'name')
          .select('status item borrower lender updatedAt requestedStartDate requestedEndDate').lean(),
      ]);

    const awaitingConfirmation = await BorrowRequest.countDocuments({
      $or: [
        { borrower: userId, status: { $in: DASHBOARD_STATUSES.awaitingConfirmation },
          $or: [{ handoverConfirmedByBorrower: false, status: 'handover_confirmed' },
            { returnConfirmedByBorrower: false, status: { $in: ['return_requested', 'overdue'] } }] },
        { lender: userId, status: { $in: DASHBOARD_STATUSES.awaitingConfirmation },
          $or: [{ handoverConfirmedByLender: false, status: 'handover_confirmed' },
            { returnConfirmedByLender: false, status: { $in: ['return_requested', 'overdue'] } }] },
      ],
    });

    return res.json({
      success: true,
      data: {
        stats: { activeListings, pendingReceived, activeBorrowing, completedTransactions, awaitingConfirmation },
        notifications,
        recentActivity: recentRequests.map((r) => ({
          id: r._id, status: r.status, item: r.item?.title ?? 'Item',
          counterparty: String(r.borrower?._id) === String(userId) ? r.lender?.name : r.borrower?.name,
          updatedAt: r.updatedAt,
        })),
      },
    });
  } catch (error) {
    return next(error);
  }
}
