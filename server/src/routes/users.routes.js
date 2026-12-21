import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validate.js';
import { userReviewsParamsSchema, userReviewsQuerySchema } from '../validators/phase6.validators.js';
import { listUserReviews } from '../controllers/reviews.controller.js';

const router = Router();
router.use(requireAuth);
router.get('/:id/reviews', validate(userReviewsParamsSchema, 'params'), validate(userReviewsQuerySchema, 'query'), listUserReviews);
export default router;
