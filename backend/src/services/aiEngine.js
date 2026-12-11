import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { ENGINE_ERROR_MAP, GENERIC_ENGINE_ERROR } from '../utils/aiErrors.js';

/**
 * Bridge to the Python AI engine (ai-engine/server.py, a FastAPI service).
 *
 * One HTTP request per call:
 *   POST {AI_ENGINE_URL}/run   header X-Engine-Token
 *   body  <- { action, user_id?, content_id?, payload? }
 *   reply -> { success: true, data } | { success: false, error: { code, message } }
 * Engine logs stay in the engine's own console; they are never sent to users.
 *
 * Safety notes
 *  - The engine only listens on 127.0.0.1 and rejects calls without the shared AI_ENGINE_TOKEN.
 *  - user_id / content_id are supplied by the caller (a controller that already authenticated
 *    the user and verified ownership), never copied from the request body.
 *  - Nothing from the engine's reply is forwarded to users except through ENGINE_ERROR_MAP.
 */

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const MAX_REPLY_BYTES = 10 * 1024 * 1024;
const MAX_QUEUED = 20;

// ---- concurrency: a local LLM is heavy, so run at most N engine processes at once ----
let active = 0;
const waiting = [];

function acquireSlot() {
  if (active < env.aiMaxConcurrency) {
    active += 1;
    return Promise.resolve();
  }
  if (waiting.length >= MAX_QUEUED) {
    return Promise.reject(new AppError('The AI is busy right now. Please try again in a moment.', 503));
  }
  return new Promise((resolve) => waiting.push(resolve));
}

function releaseSlot() {
  const next = waiting.shift();
  if (next) next(); // hand the slot straight to the next waiter
  else active -= 1;
}

function engineFailure(code, logDetail) {
  const [status, message] = ENGINE_ERROR_MAP[code] || GENERIC_ENGINE_ERROR;
  console.error(`[ai-engine] ${code || 'UNKNOWN'}${logDetail ? `: ${logDetail}` : ''}`);
  return new AppError(message, status);
}

/** Checks the reply really follows the protocol before anything else uses it. */
function validReply(reply) {
  if (!reply || typeof reply !== 'object' || Array.isArray(reply) || typeof reply.success !== 'boolean') return false;
  if (reply.success && (reply.data === null || typeof reply.data !== 'object')) return false;
  if (!reply.success && (!reply.error || typeof reply.error.code !== 'string')) return false;
  return true;
}

async function callEngine(request, { timeoutMs, baseUrl, token }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let res;
    try {
      res = await fetch(`${baseUrl}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Engine-Token': token },
        body: JSON.stringify(request),
        signal: controller.signal,
        redirect: 'error',
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw engineFailure('TIMEOUT', `no reply within ${timeoutMs}ms`);
      // ECONNREFUSED etc. Details go to the log, not to the user.
      throw engineFailure('ENGINE_UNREACHABLE', `cannot reach the AI engine at ${baseUrl} (${err?.cause?.code || err.message}). Is "uvicorn server:app" running?`);
    }

    if (res.status === 401) throw engineFailure('INTERNAL_ERROR', 'engine rejected AI_ENGINE_TOKEN: backend/.env and ai-engine/.env must match');

    const declared = Number(res.headers.get('content-length'));
    if (declared > MAX_REPLY_BYTES) throw engineFailure('OUTPUT_TOO_LARGE', 'engine output exceeded the limit');
    let text;
    try {
      text = await res.text();
    } catch (err) {
      if (err?.name === 'AbortError') throw engineFailure('TIMEOUT', `no reply within ${timeoutMs}ms`);
      throw engineFailure('BAD_REPLY', `could not read reply (${err.message})`);
    }
    if (text.length > MAX_REPLY_BYTES) throw engineFailure('OUTPUT_TOO_LARGE', 'engine output exceeded the limit');

    let reply;
    try {
      reply = JSON.parse(text);
    } catch {
      reply = null;
    }
    if (!validReply(reply)) throw engineFailure('BAD_REPLY', `invalid reply (HTTP ${res.status})`);
    return reply;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Run one engine action.
 * @param {string} action   e.g. 'health', 'ping', later 'summarize', 'ingest', 'chat'
 * @param {object} ctx      { userId, contentId, payload }, set by trusted server code
 * @param {object} options  { timeoutMs } (baseUrl / token overrides exist for tests)
 * @returns {Promise<object>} the engine's `data`
 */
export async function runEngine(action, { userId, contentId, payload } = {}, options = {}) {
  if (typeof action !== 'string' || !/^[a-z_]{1,40}$/.test(action)) {
    throw new AppError('Invalid AI action', 500);
  }
  if (userId !== undefined && !OBJECT_ID_RE.test(String(userId))) throw new AppError('Invalid user id', 500);
  if (contentId !== undefined && !OBJECT_ID_RE.test(String(contentId))) throw new AppError('Invalid content id', 500);

  const request = { action };
  if (userId !== undefined) request.user_id = String(userId).toLowerCase();
  if (contentId !== undefined) request.content_id = String(contentId).toLowerCase();
  if (payload !== undefined) request.payload = payload;

  const settings = {
    timeoutMs: options.timeoutMs ?? env.aiTimeoutMs,
    baseUrl: options.baseUrl ?? env.aiEngineUrl,
    token: options.token ?? env.aiEngineToken,
  };

  await acquireSlot();
  let reply;
  try {
    reply = await callEngine(request, settings);
  } finally {
    releaseSlot();
  }

  if (!reply.success) throw engineFailure(reply.error.code, reply.error.message);
  return reply.data;
}
