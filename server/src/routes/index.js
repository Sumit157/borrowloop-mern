import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import communityRoutes from './communities.routes.js';
import itemRoutes from './items.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/communities', communityRoutes);
router.use('/items', itemRoutes);

export default router;
