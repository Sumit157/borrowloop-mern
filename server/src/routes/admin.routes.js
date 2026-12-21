import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import requireRole from '../middleware/requireRole.js';
import validate from '../middleware/validate.js';
import { reportIdSchema, reportListSchema, reportUpdateSchema, itemIdSchema, archiveItemSchema } from '../validators/phase6.validators.js';
import { archiveAdminItem, listAdminReports, updateAdminReport } from '../controllers/reports.controller.js';

const router = Router();
router.use(requireAuth, requireRole('admin'));
router.get('/reports', validate(reportListSchema, 'query'), listAdminReports);
router.patch('/reports/:id', validate(reportIdSchema, 'params'), validate(reportUpdateSchema), updateAdminReport);
router.patch('/items/:id/archive', validate(itemIdSchema, 'params'), validate(archiveItemSchema), archiveAdminItem);
export default router;
