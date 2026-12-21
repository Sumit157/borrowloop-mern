import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validate.js';
import { assistantRequestSchema } from '../validators/assistant.validators.js';
import { assist } from '../controllers/assistant.controller.js';

const router = Router();

// Read-only but chattier than a write: same in-process limiter pattern as
// auth/items, 60 messages per 15 min by default. Dedicated test opts in via
// ASSISTANT_RATE_LIMIT_ENABLED=1.
const assistLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.ASSISTANT_RATE_LIMIT_MAX ?? 60),
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.isTest && process.env.ASSISTANT_RATE_LIMIT_ENABLED !== '1',
  message: { success: false, message: 'Too many assistant messages. Please try again later.' },
});

router.use(requireAuth);

router.post('/', assistLimiter, validate(assistantRequestSchema), assist);

export default router;
