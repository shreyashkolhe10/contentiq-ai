import { Router } from 'express';
import { aiStatus } from '../controllers/aiController.js';
import { protect } from '../middleware/auth.js';

const router = Router();
router.get('/status', protect, aiStatus);
export default router;
