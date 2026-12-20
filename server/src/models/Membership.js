import mongoose from 'mongoose';

// `pending` and `blocked` exist for future approval/moderation flows;
// joining is immediate (`active`) in the MVP.
const membershipSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  community: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', required: true },
  status: { type: String, enum: ['active', 'pending', 'blocked'], default: 'active' },
  joinedAt: { type: Date, default: Date.now },
});

// Race-safe duplicate prevention: two concurrent joins -> one E11000 -> HTTP 409.
membershipSchema.index({ user: 1, community: 1 }, { unique: true });
membershipSchema.index({ community: 1, status: 1 });

export default mongoose.model('Membership', membershipSchema);
