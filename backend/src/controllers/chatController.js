import ChatMessage from '../models/ChatMessage.js';
import Summary from '../models/Summary.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getReadyContent, runContentAction } from '../services/contentAccess.js';
import { parseChatResult, toMessageDto } from '../utils/chatDto.js';

const MAX_QUESTION_CHARS = 1000;
const HISTORY_TURNS_FOR_MODEL = 6;
const HISTORY_RETURNED = 200;

/** GET /api/summaries/:id/chat : the saved conversation for one content item. */
export const listMessages = asyncHandler(async (req, res) => {
  const content = await getReadyContent(req.user._id, req.params.id);
  const messages = await ChatMessage.find({ userId: req.user._id, contentId: content._id })
    .sort({ createdAt: -1 })
    .limit(HISTORY_RETURNED);
  res.json({ success: true, messages: messages.reverse().map(toMessageDto) });
});

/**
 * POST /api/summaries/:id/chat { message }
 *  - ownership is verified first (getReadyContent / runContentAction)
 *  - conversation history comes from OUR database, never from the request body
 *  - if the content isn't indexed yet, its text is sent along so the engine indexes it first
 */
export const sendMessage = asyncHandler(async (req, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message || message.length > MAX_QUESTION_CHARS) {
    throw new AppError(`Please enter a question (up to ${MAX_QUESTION_CHARS} characters)`, 400);
  }

  const content = await getReadyContent(req.user._id, req.params.id);

  const recent = await ChatMessage.find({ userId: req.user._id, contentId: content._id })
    .sort({ createdAt: -1 })
    .limit(HISTORY_TURNS_FOR_MODEL)
    .select('role content');
  const payload = {
    question: message,
    history: recent.reverse().map((m) => ({ role: m.role, content: m.content })),
  };

  const withIngest = async () => {
    const full = await Summary.findOne({ _id: content._id, userId: req.user._id }).select('+contentText +segments');
    if (!full?.contentText) throw new AppError('This content cannot be chatted with', 409);
    return { text: full.contentText, segments: full.segments || [], source_type: full.sourceType };
  };

  if (content.chatStatus !== 'ready') payload.ingest = await withIngest();

  let { data } = await runContentAction(req.user, String(content._id), 'chat', payload, { timeoutMs: env.aiChatTimeoutMs });
  if (data?.needs_index === true && !payload.ingest) {
    // The engine has no vectors for this item under the CURRENT embedding model (for example the model was
    // changed in ai-engine/.env). Send the text once so it is re-indexed, then ask again.
    payload.ingest = await withIngest();
    ({ data } = await runContentAction(req.user, String(content._id), 'chat', payload, { timeoutMs: env.aiChatTimeoutMs }));
  }
  const reply = parseChatResult(data);

  if (reply.indexedNow) {
    content.chatStatus = 'ready';
    await content.save();
  }

  // Saved only after a successful answer, so a failed attempt leaves no dangling question.
  const now = Date.now();
  const userMsg = await ChatMessage.create({ userId: req.user._id, contentId: content._id, role: 'user', content: message, createdAt: new Date(now) });
  const botMsg = await ChatMessage.create({
    userId: req.user._id,
    contentId: content._id,
    role: 'assistant',
    content: reply.answer,
    sources: reply.sources,
    grounded: reply.grounded,
    createdAt: new Date(now + 1),
  });

  res.status(201).json({ success: true, messages: [toMessageDto(userMsg), toMessageDto(botMsg)] });
});

/** DELETE /api/summaries/:id/chat : clear this conversation. */
export const clearChat = asyncHandler(async (req, res) => {
  const content = await getReadyContent(req.user._id, req.params.id);
  await ChatMessage.deleteMany({ userId: req.user._id, contentId: content._id });
  res.json({ success: true });
});

/** GET /api/chats : every content item the user has chatted about, most recent first. */
export const listConversations = asyncHandler(async (req, res) => {
  const groups = await ChatMessage.aggregate([
    { $match: { userId: req.user._id } },
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: '$contentId',
        messageCount: { $sum: 1 },
        lastAt: { $first: '$createdAt' },
        lastMessage: { $first: '$content' },
        lastRole: { $first: '$role' },
      },
    },
    { $sort: { lastAt: -1 } },
    { $limit: 100 },
  ]);

  const contents = await Summary.find({ _id: { $in: groups.map((g) => g._id) }, userId: req.user._id, status: 'ready' }).select(
    'title sourceType'
  );
  const byId = new Map(contents.map((c) => [String(c._id), c]));

  const conversations = groups
    .filter((g) => byId.has(String(g._id)))
    .map((g) => {
      const c = byId.get(String(g._id));
      return {
        contentId: g._id,
        title: c.title,
        sourceType: c.sourceType,
        messageCount: g.messageCount,
        lastAt: g.lastAt,
        lastMessage: g.lastMessage.slice(0, 160),
        lastRole: g.lastRole,
      };
    });

  res.json({ success: true, conversations });
});
