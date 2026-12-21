import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validate.js';
import { reportCreateSchema, reportListSchema } from '../validators/phase6.validators.js';
import { createReport, listMyReports } from '../controllers/reports.controller.js';

const router = Router();
router.use(requireAuth);
router.post('/', validate(reportCreateSchema), createReport);
router.get('/mine', validate(reportListSchema, 'query'), listMyReports);
export default router;
