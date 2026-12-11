import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { createSummary, deleteSummary, exportSummary, generateLanguage, getSummary, listSummaries } from '../controllers/summaryController.js';
import { clearChat, listMessages, sendMessage } from '../controllers/chatController.js';
import { protect } from '../middleware/auth.js';

const router = Router();
router.use(protect);

// Each summary keeps the local model busy for a while, so limit how many one user can start.
const createLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'You have reached the hourly limit for new summaries. Please try again later.' },
});

// Each question keeps the local model busy too.
const chatLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 120,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'You have reached the hourly limit for chat questions. Please try again later.' },
});

// Writing a summary in another language also runs the local model (3 calls).
const languageLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'You have reached the hourly limit for new languages. Please try again later.' },
});

const exportLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many downloads. Please wait a few minutes.' },
});

router.post('/', createLimiter, createSummary);
router.get('/', listSummaries);
router.get('/:id', getSummary);
router.delete('/:id', deleteSummary);
router.post('/:id/languages', languageLimiter, generateLanguage);
router.get('/:id/export', exportLimiter, exportSummary);

router.get('/:id/chat', listMessages);
router.post('/:id/chat', chatLimiter, sendMessage);
router.delete('/:id/chat', clearChat);

export default router;
