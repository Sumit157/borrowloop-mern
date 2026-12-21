import mongoose from 'mongoose';

const adminAuditSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, enum: ['report_reviewed', 'report_resolved', 'report_dismissed', 'item_archived'], required: true },
    targetType: { type: String, enum: ['report', 'item'], required: true },
    targetId: { type: mongoose.Schema.Types.ObjectId, required: true },
    previousStatus: { type: String, default: null },
    newStatus: { type: String, default: null },
    note: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { timestamps: true }
);
adminAuditSchema.index({ createdAt: -1 });

export default mongoose.model('AdminAudit', adminAuditSchema);
