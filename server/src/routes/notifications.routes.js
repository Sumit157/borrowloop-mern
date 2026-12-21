import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validate.js';
import {
  listNotifications,
  markAllRead,
  markNotificationRead,
} from '../controllers/notifications.controller.js';
import { listNotificationsQuerySchema, notificationIdParamSchema } from '../validators/borrow.validators.js';

const router = Router();

router.use(requireAuth);

// Static path before /:id.
router.patch('/read-all', markAllRead);
router.get('/', validate(listNotificationsQuerySchema, 'query'), listNotifications);
router.patch('/:id/read', validate(notificationIdParamSchema, 'params'), markNotificationRead);

export default router;
