import { Router } from 'express';
import mongoose from 'mongoose';

const router = Router();

router.get('/', (_req, res) => {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  res.json({
    success: true,
    service: 'contentiq-backend',
    uptime: process.uptime(),
    database: states[mongoose.connection.readyState] || 'unknown',
  });
});

export default router;
