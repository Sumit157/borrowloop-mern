import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import communityRoutes from './communities.routes.js';
import itemRoutes from './items.routes.js';
import borrowRequestRoutes from './borrowRequests.routes.js';
import notificationRoutes from './notifications.routes.js';
import assistantRoutes from './assistant.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/communities', communityRoutes);
router.use('/items', itemRoutes);
router.use('/borrow-requests', borrowRequestRoutes);
router.use('/notifications', notificationRoutes);
router.use('/assistant', assistantRoutes);

export default router;
