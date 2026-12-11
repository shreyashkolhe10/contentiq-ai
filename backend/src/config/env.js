import dotenv from 'dotenv';

dotenv.config();

const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI; // MONGODB_URI = old name, still accepted

/** Fail fast if mandatory configuration is missing. */
export function validateEnv() {
  const missing = [];
  if (!mongoUri) missing.push('MONGO_URI');
  if (!process.env.JWT_SECRET) missing.push('JWT_SECRET');
  if (!process.env.AI_ENGINE_TOKEN) missing.push('AI_ENGINE_TOKEN');
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongoUri,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  // Python AI engine (FastAPI, ai-engine/server.py). Keep it on localhost; the token must equal ai-engine/.env.
  aiEngineUrl: (process.env.AI_ENGINE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, ''),
  aiEngineToken: process.env.AI_ENGINE_TOKEN,
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS) || 120000,
  // Summarizing long content runs many model calls, so it gets a much longer limit.
  aiSummarizeTimeoutMs: Number(process.env.AI_SUMMARIZE_TIMEOUT_MS) || 600000,
  // One chat turn may load the embedding model and generate an answer.
  aiChatTimeoutMs: Number(process.env.AI_CHAT_TIMEOUT_MS) || 180000,
  aiMaxConcurrency: Number(process.env.AI_MAX_CONCURRENCY) || 2,
};
