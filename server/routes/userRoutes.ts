import { Router } from 'express';
import {
  getProfile,
  getDashboardSummary,
  updateProfile,
  changePassword,
  getPublicProfile,
} from '../controllers/userController';
import { authenticate } from '../middleware/authMiddleware';

const router = Router();

router.get('/profile', authenticate, getProfile);
router.get('/dashboard-summary', authenticate, getDashboardSummary);
router.put('/profile', authenticate, updateProfile);
router.put('/change-password', authenticate, changePassword);
router.get('/:id', getPublicProfile);

export default router;
