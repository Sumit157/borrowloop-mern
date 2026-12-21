import mongoose from 'mongoose';

// Fixed enum: keeps listings validated and filterable without an extra collection.
export const ITEM_CATEGORIES = [
  'electronics',
  'tools',
  'books_media',
  'sports_outdoors',
  'furniture',
  'kitchen',
  'clothing',
  'other',
];

const imageSchema = new mongoose.Schema(
  {
    // id is a uuid generated server-side; ext comes from magic-byte sniffing,
    // never from the client filename (no path traversal possible).
    id: { type: String, required: true },
    ext: { type: String, enum: ['jpg', 'png', 'webp'], required: true },
  },
  { _id: false }
);

// Explicit sub-schema: a plain nested object with a `type` key is ambiguous in Mongoose.
const pricingSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['free', 'paid'], required: true },
    // 0 for free listings so price sorting works without partial indexes.
    amount: { type: Number, min: 0, max: 100000, default: 0 },
    unit: { type: String, enum: ['day', 'week'], default: null },
  },
  { _id: false }
);

// Active reservations: ranges exist only while a request is in a
// reservation-holding status (approved -> disputed); terminal states pull
// their range. The overlap predicate on this array is the concurrency guard
// for approvals — see utils/borrowRules.js claimReservation().
const reservedRangeSchema = new mongoose.Schema(
  {
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    request: { type: mongoose.Schema.Types.ObjectId, ref: 'BorrowRequest', required: true },
  },
  { _id: false }
);

const itemSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    category: { type: String, enum: ITEM_CATEGORIES, required: true },
    images: { type: [imageSchema], default: [] },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    community: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', required: true },
    condition: { type: String, enum: ['new', 'good', 'fair'], required: true },
    // City + area only. No address field can ever exist here (PRD: never expose precise home address).
    city: { type: String, required: true, trim: true, maxlength: 80 },
    area: { type: String, required: true, trim: true, maxlength: 80 },
    pricing: { type: pricingSchema, required: true },
    visibility: { type: String, enum: ['community', 'wider'], default: 'community' },
    availability: {
      startDate: { type: Date, required: true },
      endDate: { type: Date, required: true },
    },
    reservedRanges: { type: [reservedRangeSchema], default: [] },
    borrowingRules: { type: String, trim: true, maxlength: 500, default: '' },
    status: { type: String, enum: ['available', 'unavailable', 'archived'], default: 'available' },
  },
  { timestamps: true }
);

itemSchema.index({ status: 1, createdAt: -1 }); // default discovery sort
itemSchema.index({ owner: 1, status: 1, createdAt: -1 }); // my-listings and newest sort
itemSchema.index({ community: 1, status: 1, createdAt: -1 }); // community filter and newest sort

export default mongoose.model('Item', itemSchema);
