import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { runEngine } from '../services/aiEngine.js';

/**
 * GET /api/ai/status: can the AI be used right now?
 * Always answers 200 with `ready` so the UI can show a friendly state instead of an error.
 * Messages are fixed strings: raw engine/Ollama details stay in the server log.
 */
export const aiStatus = asyncHandler(async (_req, res) => {
  try {
    const h = await runEngine('health', {}, { timeoutMs: 30000 });
    let message = null;
    if (!h.ollama_running) message = 'The AI model server (Ollama) is not running.';
    else if (!h.model_available) message = `The AI model "${h.model}" is not installed.`;
    if (!message && !h.embedding_available) message = `The search model "${h.embedding_model}" is not installed.`;
    res.json({ success: true, ready: Boolean(h.ready), model: h.model, message });
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    res.json({ success: true, ready: false, message: err.message });
  }
});
