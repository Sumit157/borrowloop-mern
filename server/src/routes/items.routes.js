import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validate.js';
import uploadItemImages from '../middleware/upload.js';
import {
  createItemSchema,
  imageParamsSchema,
  itemIdParamSchema,
  listItemsQuerySchema,
  listMyListingsSchema,
  updateItemSchema,
} from '../validators/items.validators.js';
import {
  archiveItem,
  createItem,
  getItem,
  getItemImage,
  listItems,
  listMyListings,
  updateItem,
} from '../controllers/items.controller.js';

const router = Router();

// Listing writes are rate limited (uploads are the expensive path): same
// in-process limiter pattern as auth, 30 writes per 15 min by default.
const writeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.ITEM_RATE_LIMIT_MAX ?? 30),
  standardHeaders: true,
  legacyHeaders: false,
  // Dedicated test opts in via ITEM_RATE_LIMIT_ENABLED=1.
  skip: () => env.isTest && process.env.ITEM_RATE_LIMIT_ENABLED !== '1',
  message: { success: false, message: 'Too many listing changes. Please try again later.' },
});

router.use(requireAuth);

// Static paths must precede /:id.
router.get('/my-listings', validate(listMyListingsSchema, 'query'), listMyListings);
router.get('/', validate(listItemsQuerySchema, 'query'), listItems);
router.post('/', writeLimiter, uploadItemImages, validate(createItemSchema), createItem);
router.get('/:id', validate(itemIdParamSchema, 'params'), getItem);
router.patch('/:id', writeLimiter, uploadItemImages, validate(updateItemSchema), updateItem);
router.delete('/:id', validate(itemIdParamSchema, 'params'), archiveItem);
router.get('/:id/images/:imageId', validate(imageParamsSchema, 'params'), getItemImage);

export default router;
