import mongoose from 'mongoose';
import Item from '../models/Item.js';
import BorrowRequest from '../models/BorrowRequest.js';
import { notify } from './notify.js';

// ============================================================
// Canonical transition table (phase brief: "document the exact
// transitions"). No endpoint ever accepts a status from the client;
// every transition below runs through these rules on the server.
//
//   create                       -> pending        (any viewer who is not the owner)
//   pending   approve (lender)   -> approved       + atomic reservation claim
//   pending   reject  (lender)   -> rejected       + range released (idempotent)
//   pending   cancel  (borrower) -> cancelled
//   approved  cancel  (borrower) -> cancelled      + range released (D1: only
//                                                   before any handover flag)
//   approved  handover (either)  -> handover_confirmed   (first flag)
//   handover_confirmed handover (other) -> borrowed      (both flags)
//   borrowed  return  (either)   -> return_requested     (first return flag)
//   return_requested return (other) -> completed         (both flags) + release
//   overdue   return  (either)   -> completed | overdue  (overdue is sticky)
//   borrowed | return_requested | overdue  dispute (either) -> disputed (terminal)
//   borrowed | return_requested + endDate < now  (lazy) -> overdue, once
// ============================================================

export const ACTIONS = {
  approve: { from: ['pending'], actor: 'lender' },
  reject: { from: ['pending'], actor: 'lender' },
  // D1: cancel while pending, or while approved before either handover
  // confirmation (any confirmation moves the status to handover_confirmed).
  cancel: { from: ['pending', 'approved'], actor: 'borrower' },
  handover: { from: ['approved', 'handover_confirmed'], actor: 'either' },
  return: { from: ['borrowed', 'return_requested', 'overdue'], actor: 'either' },
  // D7: disputes only while the item is in the borrower's possession.
  dispute: { from: ['borrowed', 'return_requested', 'overdue'], actor: 'either' },
};

const CONFLICT_MESSAGES = {
  approve: 'Only pending requests can be approved',
  reject: 'Only pending requests can be rejected',
  cancel: 'Only pending or approved requests can be cancelled',
  handover: 'Handover is not available in the current state',
  return: 'Return is not available in the current state',
  dispute: 'Disputes can only be raised while the item is borrowed',
};

// Statuses that legitimately hold a range on the item; nothing else may.
const HOLDING_STATUSES = new Set([
  'approved',
  'handover_confirmed',
  'borrowed',
  'return_requested',
  'overdue',
  'disputed',
]);

export function holdsReservation(status) {
  return HOLDING_STATUSES.has(status);
}

export function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export function actorRole(request, userId) {
  if (String(request.borrower?._id ?? request.borrower) === String(userId)) return 'borrower';
  if (String(request.lender?._id ?? request.lender) === String(userId)) return 'lender';
  return null;
}

// Server-side permission gate. Outsider -> 404 (existence is never leaked,
// matching the items API); participant in the wrong role -> 403; wrong state
// -> 409. Frontend button visibility is display only — this is the authority.
export function canAct(request, userId, action) {
  const rule = ACTIONS[action];
  const role = actorRole(request, userId);
  if (!role) return { ok: false, status: 404, message: 'Borrow request not found' };
  if (rule.actor !== 'either' && rule.actor !== role) {
    return { ok: false, status: 403, message: `Only the ${rule.actor} can ${action} this request` };
  }
  if (!rule.from.includes(request.status)) {
    return { ok: false, status: 409, message: CONFLICT_MESSAGES[action] };
  }
  return { ok: true, role };
}

export function findSession(Model, id, session) {
  const query = Model.findById(id);
  if (session) query.session(session);
  return query;
}

function sessionOptions(session) {
  return session ? { session } : {};
}

// ---------- reservation claim / release ----------
//
// The overlap predicate is evaluated by the server inside a single atomic
// update on the item document (under its write lock), so concurrent approvals
// serialize here by construction — a check-then-save is impossible. Ranges
// belonging to this same request are excluded so duplicate approvals dedupe
// via $addToSet instead of conflicting with themselves. Returns the updateOne
// result; matchedCount 0 means "archived, deleted, or dates already reserved".
export function claimReservation(item, request, session) {
  return Item.updateOne(
    {
      _id: item._id,
      status: { $ne: 'archived' },
      reservedRanges: {
        $not: {
          $elemMatch: {
            request: { $ne: request._id },
            start: { $lte: request.requestedEndDate },
            // D2: inclusive — a request starting the day another ends overlaps.
            end: { $gte: request.requestedStartDate },
          },
        },
      },
    },
    {
      $addToSet: {
        reservedRanges: {
          start: request.requestedStartDate,
          end: request.requestedEndDate,
          request: request._id,
        },
      },
    },
    sessionOptions(session)
  );
}

// Idempotent cleanup: $pull on a range that does not exist is a no-op, so
// this is safe to retry any number of times (including re-running it after a
// crash between the status CAS and the release).
export function releaseReservation(itemId, requestId, session) {
  return Item.updateOne(
    { _id: itemId },
    { $pull: { reservedRanges: { request: requestId } } },
    sessionOptions(session)
  );
}

// ============================================================
// Single-document transition with an exact-status CAS and a
// re-evaluation loop.
//
// Exact status (not $in) matters: two-party flags are computed from the
// loaded document, so acting on a stale status could write a state the flags
// disagree with (e.g. both handover flags set while the status still says
// handover_confirmed). matchedCount 0 means the document changed between
// load and write — reload and decide again: guards throw 404/403/409, an
// allowed-but-different state (lazy overdue flip) retries with fresh values.
// ============================================================
export async function transition({ id, userId, action, build, session }) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const request = await findSession(BorrowRequest, id, session);
    if (!request) throw httpError(404, 'Borrow request not found');

    const check = canAct(request, userId, action);
    if (!check.ok) throw httpError(check.status, check.message);

    const plan = build(request, check.role); // may throw (duplicate-flag guard)
    const result = await BorrowRequest.updateOne(
      { _id: request._id, status: request.status, ...plan.filter },
      { $set: plan.set },
      sessionOptions(session)
    );
    if (result.matchedCount === 1) return findSession(BorrowRequest, id, session);
    // Lost the race — loop and re-evaluate against the fresh state.
  }
  throw httpError(409, 'The request changed while updating. Please try again.');
}

// ============================================================
// Transaction wrapper (D9 hybrid).
//
// On a replica set the whole approve/cancel/reject/return operation runs in
// one transaction, so the reservation claim, the status CAS and the release
// commit or abort together. The claim still writes the shared item document,
// which serializes concurrent transactions: the loser gets a transient
// WriteConflict, retries, and on the fresh snapshot sees the winner's
// committed range — the claim predicate then rejects it with a business 409.
//
// On standalone MongoDB (local dev) fn runs with a null session; callers
// perform explicit compensation instead (claim first, CAS second, release on
// a lost CAS) so a crash can only over-block a slot, never double-book.
// ============================================================
const TRANSIENT_CODES = new Set([112, 251]); // WriteConflict, NoSuchTransaction

function isTransient(error) {
  return Boolean(error?.errorLabels?.includes('TransientTransactionError')) || TRANSIENT_CODES.has(error?.code);
}

let topologySupportsTransactions; // undefined until probed

export async function transactionsSupported() {
  if (process.env.BORROW_FORCE_NO_TXN === '1') return false;
  if (topologySupportsTransactions !== undefined) return topologySupportsTransactions;
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    topologySupportsTransactions = Boolean(hello.setName);
  } catch {
    return false; // probe failure: never cache, retry next call
  }
  return topologySupportsTransactions;
}

export async function withReservation(fn) {
  if (!(await transactionsSupported())) return fn(null);

  const session = await mongoose.startSession();
  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        session.startTransaction();
        const result = await fn(session);
        await session.commitTransaction();
        return result;
      } catch (error) {
        await session.abortTransaction().catch(() => {});
        if (isTransient(error) && attempt < 2) continue;
        throw error;
      }
    }
    throw httpError(500, 'Transaction retries exhausted');
  } finally {
    await session.endSession();
  }
}

// ============================================================
// Lazy overdue transition (no scheduler in the MVP). The conditional update
// only matches while the status is still borrowed/return_requested, so under
// concurrent access exactly one caller gets matchedCount 1 — that caller
// persists the transition and notifies; everyone else observes it without a
// second notification (overdue detection + notification happen only once).
// ============================================================
export async function ensureNotOverdue(request) {
  if (!request || (request.status !== 'borrowed' && request.status !== 'return_requested')) return request;
  const now = new Date();
  if (request.requestedEndDate >= now) return request;

  const result = await BorrowRequest.updateOne(
    { _id: request._id, status: { $in: ['borrowed', 'return_requested'] }, requestedEndDate: { $lt: now } },
    { $set: { status: 'overdue' } }
  );
  if (result.matchedCount === 1) {
    request.status = 'overdue';
    await notify({
      recipient: request.borrower,
      type: 'overdue',
      title: 'Item is overdue',
      message: 'The return date has passed. Please arrange the return with the other party.',
      item: request.item,
      request: request._id,
    });
  } else {
    // Lost the flip to a concurrent reader: re-read so this response still
    // shows the true status (it may be overdue now, or already completed).
    const fresh = await BorrowRequest.findById(request._id);
    if (fresh) request.status = fresh.status;
  }
  return request;
}
