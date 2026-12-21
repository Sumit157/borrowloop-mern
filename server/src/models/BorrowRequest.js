import mongoose from 'mongoose';

// Canonical status set from the phase brief. Transitions are enforced in
// server/src/utils/borrowRules.js — no endpoint ever accepts a status from
// the client.
export const BORROW_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'cancelled',
  'handover_confirmed',
  'borrowed',
  'return_requested',
  'completed',
  'overdue',
  'disputed',
];

const borrowRequestSchema = new mongoose.Schema(
  {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
    borrower: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    lender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    requestedStartDate: { type: Date, required: true },
    requestedEndDate: { type: Date, required: true },
    // Server-computed at creation from item.pricing (D5); never client-supplied.
    agreedAmount: { type: Number, min: 0, max: 100000, required: true },
    status: { type: String, enum: BORROW_STATUSES, default: 'pending' },

    // Two-party source of truth: `borrowed` requires both handover flags,
    // `completed` both return flags (phase brief rule).
    handoverConfirmedByBorrower: { type: Boolean, default: false },
    handoverConfirmedByLender: { type: Boolean, default: false },
    returnConfirmedByBorrower: { type: Boolean, default: false },
    returnConfirmedByLender: { type: Boolean, default: false },

    approvedAt: Date,
    rejectedAt: Date,
    cancelledAt: Date,
    handoverAt: Date,
    returnAt: Date,
    disputedAt: Date,
  },
  { timestamps: true }
);

borrowRequestSchema.index({ borrower: 1, createdAt: -1 }); // sent list
borrowRequestSchema.index({ lender: 1, createdAt: -1 }); // received list
// Race-safe duplicate prevention: two concurrent creates -> one E11000 -> 409.
// Partial: a new request is allowed again once the old one leaves `pending`.
borrowRequestSchema.index(
  { item: 1, borrower: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);

export default mongoose.model('BorrowRequest', borrowRequestSchema);
