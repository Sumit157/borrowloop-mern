import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validate.js';
import { reviewCreateSchema } from '../validators/phase6.validators.js';
import { createReview } from '../controllers/reviews.controller.js';

const router = Router();
router.use(requireAuth);
router.post('/', validate(reviewCreateSchema), createReview);
export default router;
