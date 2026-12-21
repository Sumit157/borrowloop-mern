import BorrowRequest from '../models/BorrowRequest.js';
import Review from '../models/Review.js';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { httpError } from '../utils/borrowRules.js';

export async function createReview(req, res, next) {
  try {
    const request = await BorrowRequest.findOne({ _id: req.body.borrowRequest, status: 'completed' });
    if (!request) throw httpError(404, 'Completed borrowing transaction not found');
    const reviewer = String(request.borrower) === String(req.user._id)
      ? request.borrower
      : String(request.lender) === String(req.user._id) ? request.lender : null;
    if (!reviewer) throw httpError(403, 'Only transaction participants can review');
    const reviewee = String(reviewer) === String(request.borrower) ? request.lender : request.borrower;
    if (String(reviewer) === String(reviewee)) throw httpError(403, 'You cannot review yourself');
    const review = await Review.create({
      borrowRequest: request._id, reviewer, reviewee,
      rating: req.body.rating, comment: req.body.comment,
    });
    return res.status(201).json({ success: true, data: { review } });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: 'You already reviewed this transaction' });
    return next(error);
  }
}

export async function listUserReviews(req, res, next) {
  try {
    const { page, limit } = req.query;
    const filter = { reviewee: req.params.id };
    const [reviews, total, aggregate] = await Promise.all([
      Review.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
        .populate('reviewer', 'name avatar').populate('borrowRequest', 'item')
        .select('rating comment createdAt reviewer borrowRequest').lean(),
      Review.countDocuments(filter),
      Review.aggregate([{ $match: { reviewee: new mongoose.Types.ObjectId(req.params.id) } }, { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } }]),
    ]);
    return res.json({ success: true, data: { reviews, average: aggregate[0]?.average ?? null,
      count: aggregate[0]?.count ?? 0, page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) {
    return next(error);
  }
}

export async function getPublicUser(req, res, next) {
  try {
    const user = await User.findOne({ _id: req.params.id, isActive: true })
      .select('name avatar bio createdAt').lean();
    if (!user) throw httpError(404, 'User not found');
    return res.json({ success: true, data: { user } });
  } catch (error) {
    return next(error);
  }
}
