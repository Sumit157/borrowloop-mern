import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validate.js';
import {
  approveRequest,
  cancelRequest,
  createBorrowRequest,
  disputeRequest,
  getBorrowRequest,
  handoverRequest,
  listReceived,
  listSent,
  rejectRequest,
  returnRequest,
} from '../controllers/borrowRequests.controller.js';
import {
  borrowIdParamSchema,
  createBorrowRequestSchema,
  listBorrowRequestsQuerySchema,
} from '../validators/borrow.validators.js';

const router = Router();

// Request creation is rate limited (same in-process pattern as items/auth).
const writeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.BORROW_RATE_LIMIT_MAX ?? 30),
  standardHeaders: true,
  legacyHeaders: false,
  // Dedicated test opts in via BORROW_RATE_LIMIT_ENABLED=1.
  skip: () => env.isTest && process.env.BORROW_RATE_LIMIT_ENABLED !== '1',
  message: { success: false, message: 'Too many borrow requests. Please try again later.' },
});

// Static paths must precede /:id (same convention as items.routes.js).
router.use(requireAuth);

router.post('/', writeLimiter, validate(createBorrowRequestSchema), createBorrowRequest);
router.get('/sent', validate(listBorrowRequestsQuerySchema, 'query'), listSent);
router.get('/received', validate(listBorrowRequestsQuerySchema, 'query'), listReceived);
router.get('/:id', validate(borrowIdParamSchema, 'params'), getBorrowRequest);

router.patch('/:id/approve', validate(borrowIdParamSchema, 'params'), approveRequest);
router.patch('/:id/reject', validate(borrowIdParamSchema, 'params'), rejectRequest);
router.patch('/:id/cancel', validate(borrowIdParamSchema, 'params'), cancelRequest);
router.patch('/:id/handover', validate(borrowIdParamSchema, 'params'), handoverRequest);
router.patch('/:id/return', validate(borrowIdParamSchema, 'params'), returnRequest);
router.patch('/:id/dispute', validate(borrowIdParamSchema, 'params'), disputeRequest);

export default router;
