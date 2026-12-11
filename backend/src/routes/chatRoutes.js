import { Router } from 'express';
import { listConversations } from '../controllers/chatController.js';
import { protect } from '../middleware/auth.js';

const router = Router();
router.get('/', protect, listConversations);
export default router;
