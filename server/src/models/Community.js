import mongoose from 'mongoose';

const communitySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    type: { type: String, enum: ['campus', 'neighbourhood'], required: true },
    description: { type: String, trim: true, maxlength: 500 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    area: { type: String, required: true, trim: true, maxlength: 80 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

communitySchema.index({ isActive: 1, createdAt: -1 });

export default mongoose.model('Community', communitySchema);
