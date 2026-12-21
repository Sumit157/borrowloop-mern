import Item from '../models/Item.js';
import User from '../models/User.js';
import Report from '../models/Report.js';
import AdminAudit from '../models/AdminAudit.js';
import { withReservation, httpError } from '../utils/borrowRules.js';

async function targetExists(type, id) {
  return type === 'item' ? Item.exists({ _id: id }) : User.exists({ _id: id, isActive: true });
}

export async function createReport(req, res, next) {
  try {
    if (req.body.targetType === 'user' && String(req.body.targetId) === String(req.user._id)) {
      throw httpError(400, 'You cannot report yourself');
    }
    if (!(await targetExists(req.body.targetType, req.body.targetId))) {
      throw httpError(404, 'Report target not found');
    }
    const report = await Report.create({ ...req.body, reporter: req.user._id });
    return res.status(201).json({ success: true, data: { report } });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: 'A pending report for this target already exists' });
    return next(error);
  }
}

export async function listMyReports(req, res, next) {
  try {
    const { page, limit } = req.query;
    const filter = { reporter: req.user._id };
    const [reports, total] = await Promise.all([
      Report.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
        .select('targetType targetId reason description status reviewedAt adminNote createdAt updatedAt').lean(),
      Report.countDocuments(filter),
    ]);
    return res.json({ success: true, data: { reports, page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) {
    return next(error);
  }
}

export async function listAdminReports(req, res, next) {
  try {
    const { page, limit, status } = req.query;
    const filter = status ? { status } : {};
    const [reports, total] = await Promise.all([
      Report.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
        .populate('reporter', 'name').select('-__v').lean(),
      Report.countDocuments(filter),
    ]);
    const safeReports = await Promise.all(reports.map(async (report) => {
      const target = report.targetType === 'item'
        ? await Item.findById(report.targetId).select('title status').lean()
        : await User.findOne({ _id: report.targetId, isActive: true }).select('name').lean();
      return { ...report, target };
    }));
    return res.json({ success: true, data: { reports: safeReports, page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) {
    return next(error);
  }
}

export async function updateAdminReport(req, res, next) {
  try {
    const { status, note } = req.body;
    const action = status === 'reviewed' ? 'report_reviewed' : status === 'resolved' ? 'report_resolved' : 'report_dismissed';
    const result = await withReservation(async (session) => {
      const report = await Report.findOne({ _id: req.params.id, status: { $in: ['pending', 'reviewed'] } }).session(session);
      if (!report) throw httpError(409, 'Report is no longer actionable');
      if (report.status === 'reviewed' && status === 'reviewed') throw httpError(409, 'Report is already reviewed');
      const previousStatus = report.status;
      report.status = status;
      report.reviewedBy = req.user._id;
      report.reviewedAt = new Date();
      report.adminNote = note;
      await report.save({ session });
      const [audit] = await AdminAudit.create([{
        actor: req.user._id, action, targetType: 'report', targetId: report._id,
        previousStatus, newStatus: status, note,
      }], session ? { session } : {});
      if (!audit) throw httpError(500, 'Audit record was not persisted');
      return report;
    });
    if (!result) throw httpError(500, 'Report action was not recorded');
    return res.json({ success: true, data: { report: result } });
  } catch (error) {
    return next(error);
  }
}

export async function archiveAdminItem(req, res, next) {
  try {
    const result = await withReservation(async (session) => {
      const item = await Item.findById(req.params.id).session(session);
      if (!item) throw httpError(404, 'Item not found');
      const previousStatus = item.status;
      if (previousStatus === 'archived') throw httpError(409, 'Item is already archived');
      item.status = 'archived';
      await item.save({ session });
      const [audit] = await AdminAudit.create([{
        actor: req.user._id, action: 'item_archived', targetType: 'item', targetId: item._id,
        previousStatus, newStatus: 'archived', note: req.body.note ?? '',
      }], session ? { session } : {});
      if (!audit) throw httpError(500, 'Audit record was not persisted');
      return item;
    });
    return res.json({ success: true, data: { item: result } });
  } catch (error) {
    return next(error);
  }
}
