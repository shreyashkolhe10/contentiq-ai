import Summary from '../models/Summary.js';
import { AppError } from '../utils/AppError.js';
import { runEngine } from './aiEngine.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;

/**
 * Loads a content item ONLY if it belongs to this user.
 * Someone else's content and non-existent content give the same 404, so ids can't be probed.
 */
export async function getOwnedContent(userId, contentId) {
  if (typeof contentId !== 'string' || !OBJECT_ID_RE.test(contentId)) throw new AppError('Content not found', 404);
  const content = await Summary.findOne({ _id: contentId, userId });
  if (!content) throw new AppError('Content not found', 404);
  return content;
}

/** Same as getOwnedContent, but also hides items that are still being processed. */
export async function getReadyContent(userId, contentId) {
  const content = await getOwnedContent(userId, contentId);
  if (content.status !== 'ready') throw new AppError('Content not found', 404);
  return content;
}

/**
 * The only way controllers should run an engine action on a content item:
 *   1. verify ownership in MongoDB,
 *   2. pass the *verified* user id and content id to Python (never values from the request body).
 */
export async function runContentAction(user, contentId, action, payload, options) {
  const content = await getOwnedContent(user._id, contentId);
  const data = await runEngine(action, { userId: user._id, contentId: content._id, payload }, options);
  return { content, data };
}
