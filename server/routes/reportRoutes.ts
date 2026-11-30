import { Router } from 'express';
import { createReport, getAdminReports, resolveReport } from '../controllers/reportController';
import { requireAuth, requireAdmin, optionalAuth } from '../middleware/authMiddleware';

const router = Router();

// Allow authenticated or guest report submissions while preserving logged-in reporter ID
router.post('/', optionalAuth, createReport);

// Admin moderation endpoints
router.get('/admin', requireAuth, requireAdmin, getAdminReports);
router.put('/admin/:id', requireAuth, requireAdmin, resolveReport);

export default router;
