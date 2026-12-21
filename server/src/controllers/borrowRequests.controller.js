import Item from '../models/Item.js';
import BorrowRequest from '../models/BorrowRequest.js';
import { canViewItem, viewerMembershipIds } from '../utils/itemVisibility.js';
import {
  actorRole,
  claimReservation,
  ensureNotOverdue,
  findSession,
  holdsReservation,
  httpError,
  releaseReservation,
  transition,
  withReservation,
} from '../utils/borrowRules.js';
import { notify } from '../utils/notify.js';

const LIST_POPULATE = [
  { path: 'borrower', select: 'name' },
  { path: 'lender', select: 'name' },
  { path: 'item', select: 'title images pricing status' },
];

const DETAIL_POPULATE = [
  { path: 'borrower', select: 'name' },
  { path: 'lender', select: 'name' },
  { path: 'item' },
];

function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

// D5: agreedAmount is computed server-side at creation and never accepted
// from the client. Inclusive day count; paid listings bill whole units.
function computeAgreedAmount(pricing, startDate, endDate) {
  if (pricing.type !== 'paid') return 0;
  const days = Math.round((endDate - startDate) / 86400000) + 1;
  const units = pricing.unit === 'week' ? Math.ceil(days / 7) : days;
  return Math.round(pricing.amount * units * 100) / 100;
}

// Fresh post-commit read: never populate a session-bound document after the
// session has ended.
async function reloadRequest(id) {
  return BorrowRequest.findById(id).populate(DETAIL_POPULATE);
}

export async function createBorrowRequest(req, res, next) {
  try {
    const { item: itemId, startDate, endDate } = req.body;

    const item = await Item.findById(itemId);
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });
    if (String(item.owner) === String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'You cannot request your own listing' });
    }

    // Same D1 visibility rule as detail and image access.
    const myIds = await viewerMembershipIds(req.user._id);
    if (!canViewItem(item, myIds)) {
      return res.status(404).json({ success: false, message: 'Item not found' });
    }
    if (item.status === 'archived') {
      return res.status(409).json({ success: false, message: 'This listing is archived' }); // D6
    }
    if (item.status !== 'available') {
      return res.status(409).json({ success: false, message: 'This listing is not available' });
    }
    // D3: requested dates must fall inside the availability window.
    if (startDate < item.availability.startDate || endDate > item.availability.endDate) {
      return res.status(400).json({
        success: false,
        message: 'Requested dates must fall within the listing\'s availability window',
      });
    }

    let request;
    try {
      request = await BorrowRequest.create({
        item: item._id,
        borrower: req.user._id,
        lender: item.owner,
        requestedStartDate: startDate,
        requestedEndDate: endDate,
        agreedAmount: computeAgreedAmount(item.pricing, startDate, endDate),
      });
    } catch (error) {
      // Partial unique index: two concurrent duplicates -> one E11000 -> 409.
      if (error.code === 11000) {
        return res.status(409).json({ success: false, message: 'You already have a pending request for this listing' });
      }
      throw error;
    }

    await notify({
      recipient: item.owner,
      type: 'borrow_requested',
      title: 'New borrow request',
      message: `${req.user.name} requested to borrow "${item.title}".`,
      item: item._id,
      request: request._id,
    });

    await request.populate(DETAIL_POPULATE);
    return res.status(201).json({ success: true, data: { request } });
  } catch (error) {
    return next(error);
  }
}

function makeListHandler(side) {
  return async function listBorrowRequests(req, res, next) {
    try {
      const { status, item, page, limit } = req.query;
      const filter = side === 'sent' ? { borrower: req.user._id } : { lender: req.user._id };
      if (status) filter.status = status;
      if (item) filter.item = item;

      const [total, requests] = await Promise.all([
        BorrowRequest.countDocuments(filter),
        BorrowRequest.find(filter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .populate(LIST_POPULATE)
          .lean(),
      ]);

      // Lists show the effective overdue status but never persist it:
      // persistence and the single overdue notification happen only on
      // detail/return/dispute reads through ensureNotOverdue().
      const now = Date.now();
      for (const row of requests) {
        if (
          (row.status === 'borrowed' || row.status === 'return_requested') &&
          new Date(row.requestedEndDate).getTime() < now
        ) {
          row.status = 'overdue';
        }
      }

      return res.status(200).json({
        success: true,
        data: { requests, page, limit, total, pages: Math.ceil(total / limit) },
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const listSent = makeListHandler('sent');
export const listReceived = makeListHandler('received');

export async function getBorrowRequest(req, res, next) {
  try {
    const request = await BorrowRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ success: false, message: 'Borrow request not found' });
    // Outsiders get the same 404 as a missing id: existence is never leaked.
    if (!actorRole(request, req.user._id)) {
      return res.status(404).json({ success: false, message: 'Borrow request not found' });
    }

    await ensureNotOverdue(request);
    await request.populate(DETAIL_POPULATE);
    return res.status(200).json({ success: true, data: { request } });
  } catch (error) {
    return next(error);
  }
}

export async function approveRequest(req, res, next) {
  try {
    const outcome = await withReservation(async (session) => {
      const request = await findSession(BorrowRequest, req.params.id, session);
      if (!request) throw httpError(404, 'Borrow request not found');

      const role = actorRole(request, req.user._id);
      if (!role) throw httpError(404, 'Borrow request not found');
      if (role !== 'lender') throw httpError(403, 'Only the lender can approve this request');
      // Idempotent double-approve: this request already holds its slot.
      // alreadyApproved suppresses a duplicate borrower notification below.
      if (request.status === 'approved') return { id: request._id, alreadyApproved: true };
      if (request.status !== 'pending') throw httpError(409, 'Only pending requests can be approved');

      const item = await findSession(Item, request.item, session);
      if (!item) throw httpError(404, 'Item not found');
      if (item.status === 'archived') throw httpError(409, 'This listing is archived'); // D6
      if (request.requestedEndDate < startOfToday()) {
        throw httpError(409, 'The requested dates have passed');
      }

      // Atomic overlap claim (see borrowRules.claimReservation).
      const claimed = await claimReservation(item, request, session);
      if (claimed.matchedCount === 0) {
        const fresh = await findSession(Item, request.item, session);
        if (!fresh) throw httpError(404, 'Item not found');
        if (fresh.status === 'archived') throw httpError(409, 'This listing is archived');
        throw httpError(409, 'This item is already reserved for the requested dates');
      }

      const cas = await BorrowRequest.updateOne(
        { _id: request._id, status: 'pending' },
        { $set: { status: 'approved', approvedAt: new Date() } },
        session ? { session } : {}
      );
      if (cas.matchedCount === 0) {
        const fresh = await findSession(BorrowRequest, req.params.id, session);
        if (!fresh) throw httpError(404, 'Borrow request not found');
        // Duplicate-approve race: the winner's range is legitimate — keep it.
        if (fresh.status === 'approved') return { id: fresh._id, alreadyApproved: true };
        // Standalone fallback: hand the slot back unless the fresh status
        // still legitimately holds it (a concurrent approval owns it now).
        if (!session && !holdsReservation(fresh.status)) {
          await releaseReservation(request.item, request._id);
        }
        throw httpError(409, 'Only pending requests can be approved');
      }
      return { id: request._id };
    });

    const final = await reloadRequest(outcome.id);
    if (!final) return res.status(404).json({ success: false, message: 'Borrow request not found' });

    if (!outcome.alreadyApproved) {
      await notify({
        recipient: final.borrower._id,
        type: 'borrow_approved',
        title: 'Request approved',
        message: `Your request to borrow "${final.item.title}" was approved.`,
        item: final.item._id,
        request: final._id,
      });
    }

    return res.status(200).json({ success: true, data: { request: final } });
  } catch (error) {
    return next(error);
  }
}

export async function rejectRequest(req, res, next) {
  try {
    const outcome = await withReservation(async (session) => {
      const request = await transition({
        id: req.params.id,
        userId: req.user._id,
        action: 'reject',
        build: () => ({ filter: {}, set: { status: 'rejected', rejectedAt: new Date() } }),
        session,
      });
      // Terminal state: release unconditionally — idempotent, and it also
      // cleans up an orphan range left by a crashed standalone approval.
      await releaseReservation(request.item, request._id, session);
      return { id: request._id };
    });

    const final = await reloadRequest(outcome.id);
    if (!final) return res.status(404).json({ success: false, message: 'Borrow request not found' });

    await notify({
      recipient: final.borrower._id,
      type: 'borrow_rejected',
      title: 'Request rejected',
      message: `The lender declined your request to borrow "${final.item.title}".`,
      item: final.item._id,
      request: final._id,
    });

    return res.status(200).json({ success: true, data: { request: final } });
  } catch (error) {
    return next(error);
  }
}

export async function cancelRequest(req, res, next) {
  try {
    const outcome = await withReservation(async (session) => {
      const request = await transition({
        id: req.params.id,
        userId: req.user._id,
        action: 'cancel',
        build: () => ({ filter: {}, set: { status: 'cancelled', cancelledAt: new Date() } }),
        session,
      });
      // We just moved out of every holding status: release (no-op for a
      // pending request that never claimed, idempotent if run twice).
      await releaseReservation(request.item, request._id, session);
      return { id: request._id };
    });

    const final = await reloadRequest(outcome.id);
    if (!final) return res.status(404).json({ success: false, message: 'Borrow request not found' });

    await notify({
      recipient: final.lender._id,
      type: 'borrow_cancelled',
      title: 'Request cancelled',
      message: `The borrower cancelled the request to borrow "${final.item.title}".`,
      item: final.item._id,
      request: final._id,
    });

    return res.status(200).json({ success: true, data: { request: final } });
  } catch (error) {
    return next(error);
  }
}

function flagPair(role, prefix) {
  const mine = `${prefix}ConfirmedBy${role === 'borrower' ? 'Borrower' : 'Lender'}`;
  const theirs = `${prefix}ConfirmedBy${role === 'borrower' ? 'Lender' : 'Borrower'}`;
  return { mine, theirs };
}

export async function handoverRequest(req, res, next) {
  try {
    const outcome = await withReservation(async (session) => {
      const request = await transition({
        id: req.params.id,
        userId: req.user._id,
        action: 'handover',
        build: (doc, role) => {
          const { mine, theirs } = flagPair(role, 'handover');
          if (doc[mine]) throw httpError(409, 'You already confirmed handover');
          const nextStatus = doc[theirs] ? 'borrowed' : 'handover_confirmed';
          return {
            filter: { [mine]: false },
            set: {
              [mine]: true,
              status: nextStatus,
              ...(nextStatus === 'borrowed' ? { handoverAt: new Date() } : {}),
            },
          };
        },
        session,
      });
      // No release: the range stays held from approved through completion.
      return { id: request._id };
    });

    const final = await reloadRequest(outcome.id);
    if (!final) return res.status(404).json({ success: false, message: 'Borrow request not found' });

    const role = actorRole(final, req.user._id);
    const counterParty = role === 'borrower' ? final.lender : final.borrower;
    const bothConfirmed = final.status === 'borrowed';
    await notify({
      recipient: counterParty._id,
      type: bothConfirmed ? 'borrowed' : 'handover_confirmed',
      title: bothConfirmed ? 'Handover complete' : 'Handover confirmation',
      message: bothConfirmed
        ? 'Both parties confirmed the handover — the item is now with the borrower.'
        : `${req.user.name} confirmed the handover — waiting for your confirmation.`,
      item: final.item._id,
      request: final._id,
    });

    return res.status(200).json({ success: true, data: { request: final } });
  } catch (error) {
    return next(error);
  }
}

export async function returnRequest(req, res, next) {
  try {
    // Persist the lazy overdue flip first (once — guarded by its own
    // conditional update) so the transition below sees the real status.
    const preloaded = await BorrowRequest.findById(req.params.id);
    if (preloaded) await ensureNotOverdue(preloaded);

    const outcome = await withReservation(async (session) => {
      const request = await transition({
        id: req.params.id,
        userId: req.user._id,
        action: 'return',
        build: (doc, role) => {
          const { mine, theirs } = flagPair(role, 'return');
          if (doc[mine]) throw httpError(409, 'You already confirmed return');
          // Overdue is sticky: never downgrade it to return_requested, or the
          // lazy transition could flip it back and notify a second time.
          const nextStatus = doc[theirs]
            ? 'completed'
            : doc.status === 'overdue'
              ? 'overdue'
              : 'return_requested';
          return {
            filter: { [mine]: false },
            set: {
              [mine]: true,
              status: nextStatus,
              ...(nextStatus === 'completed' ? { returnAt: new Date() } : {}),
            },
          };
        },
        session,
      });
      if (request.status === 'completed') {
        await releaseReservation(request.item, request._id, session);
      }
      return { id: request._id };
    });

    const final = await reloadRequest(outcome.id);
    if (!final) return res.status(404).json({ success: false, message: 'Borrow request not found' });

    const role = actorRole(final, req.user._id);
    const counterParty = role === 'borrower' ? final.lender : final.borrower;
    const bothConfirmed = final.status === 'completed';
    await notify({
      recipient: counterParty._id,
      type: bothConfirmed ? 'completed' : 'return_requested',
      title: bothConfirmed ? 'Item returned' : 'Return confirmation',
      message: bothConfirmed
        ? 'Both parties confirmed the return. The borrowing is complete.'
        : `${req.user.name} confirmed the return — waiting for your confirmation.`,
      item: final.item._id,
      request: final._id,
    });

    return res.status(200).json({ success: true, data: { request: final } });
  } catch (error) {
    return next(error);
  }
}

export async function disputeRequest(req, res, next) {
  try {
    const preloaded = await BorrowRequest.findById(req.params.id);
    if (preloaded) await ensureNotOverdue(preloaded);

    const outcome = await withReservation(async (session) => {
      const request = await transition({
        id: req.params.id,
        userId: req.user._id,
        action: 'dispute',
        build: () => ({ filter: {}, set: { status: 'disputed', disputedAt: new Date() } }),
        session,
      });
      // disputed stays in the holding set: the item's whereabouts are
      // unresolved, so its range must keep blocking re-bookings.
      return { id: request._id };
    });

    const final = await reloadRequest(outcome.id);
    if (!final) return res.status(404).json({ success: false, message: 'Borrow request not found' });

    const role = actorRole(final, req.user._id);
    const counterParty = role === 'borrower' ? final.lender : final.borrower;
    await notify({
      recipient: counterParty._id,
      type: 'disputed',
      title: 'Dispute raised',
      message: `${req.user.name} raised a dispute for "${final.item.title}".`,
      item: final.item._id,
      request: final._id,
    });

    return res.status(200).json({ success: true, data: { request: final } });
  } catch (error) {
    return next(error);
  }
}
