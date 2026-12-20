import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import validate from '../middleware/validate.js';
import originCheck from '../middleware/originCheck.js';
import requireAuth from '../middleware/requireAuth.js';
import { loginSchema, registerSchema, updateMeSchema } from '../validators/auth.validators.js';
import { login, logout, me, refresh, register, updateMe } from '../controllers/auth.controller.js';

const router = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AUTH_RATE_LIMIT_MAX ?? 10),
  standardHeaders: true,
  legacyHeaders: false,
  // Dedicated test file opts in via AUTH_RATE_LIMIT_ENABLED=1.
  skip: () => env.isTest && process.env.AUTH_RATE_LIMIT_ENABLED !== '1',
  message: { success: false, message: 'Too many attempts. Please try again later.' },
});

router.post('/register', limiter, validate(registerSchema), register);
router.post('/login', limiter, validate(loginSchema), login);
router.post('/refresh', limiter, originCheck, refresh);
router.post('/logout', originCheck, logout);
router.get('/me', requireAuth, me);
router.patch('/me', requireAuth, validate(updateMeSchema), updateMe);

export default router;
