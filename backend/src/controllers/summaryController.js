import Summary, { SUMMARY_FORMATS, TRANSLATION_LANGUAGES } from '../models/Summary.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import ChatMessage from '../models/ChatMessage.js';
import { getReadyContent, runContentAction } from '../services/contentAccess.js';
import { runEngine } from '../services/aiEngine.js';
import { parseLanguageResult, parseSummarizeResult, toSummaryDto } from '../utils/summaryDto.js';
import { buildPdf, buildTxt, contentDisposition, pickSections, safeFileBase } from '../services/exportService.js';

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']);
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Light check so obviously bad input is rejected before any AI work. The engine validates again. */
function parseUrlInput(body) {
  const raw = typeof body?.url === 'string' ? body.url.trim() : '';
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new AppError('Please enter a valid URL', 400);
  }
  if (!['http:', 'https:'].includes(url.protocol) || raw.length > 2048) {
    throw new AppError('Please enter a valid http(s) URL', 400);
  }
  return { url: raw, sourceType: YOUTUBE_HOSTS.has(url.hostname.toLowerCase()) ? 'youtube' : 'website' };
}

/**
 * POST /api/summaries { url, format? }
 *  1. create a placeholder document (gives the engine a real content id, owned by this user)
 *  2. run the engine (extract -> chunk -> summarize in all three formats)
 *  3. save the result, or delete the placeholder if anything fails
 */
export const createSummary = asyncHandler(async (req, res) => {
  const { url, sourceType } = parseUrlInput(req.body);
  const format = req.body.format ?? 'short';
  if (!SUMMARY_FORMATS.includes(format)) throw new AppError('Unknown summary format', 400);

  const doc = await Summary.create({
    userId: req.user._id,
    status: 'processing',
    sourceType,
    sourceUrl: url,
    title: 'Processing…',
    defaultFormat: format,
  });

  try {
    const { data } = await runContentAction(req.user, String(doc._id), 'summarize', { url }, { timeoutMs: env.aiSummarizeTimeoutMs });
    doc.set({ ...parseSummarizeResult(data), status: 'ready' });
    await doc.save();
  } catch (err) {
    await Summary.deleteOne({ _id: doc._id, userId: req.user._id }).catch(() => {});
    throw err;
  }

  res.status(201).json({ success: true, summary: toSummaryDto(doc) });
});

/** GET /api/summaries?q=&page=&limit= : this user's saved summaries, newest first. */
export const listSummaries = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
  const filter = { userId: req.user._id, status: 'ready' };

  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i'); // escaped: user text is never a regex
    filter.$or = [{ title: rx }, { sourceUrl: rx }, { 'summaries.short': rx }, { 'summaries.detailed': rx }, { 'summaries.bullets': rx }];
  }

  const [total, items] = await Promise.all([
    Summary.countDocuments(filter),
    Summary.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('title sourceType sourceUrl defaultFormat createdAt summaries.short'),
  ]);

  res.json({
    success: true,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    total,
    items: items.map((d) => ({
      id: d._id,
      title: d.title,
      sourceType: d.sourceType,
      sourceUrl: d.sourceUrl,
      defaultFormat: d.defaultFormat,
      createdAt: d.createdAt,
      preview: d.summaries?.short || '',
    })),
  });
});

const getReadySummary = (req) => getReadyContent(req.user._id, req.params.id);

export const getSummary = asyncHandler(async (req, res) => {
  res.json({ success: true, summary: toSummaryDto(await getReadySummary(req)) });
});

export const deleteSummary = asyncHandler(async (req, res) => {
  const doc = await getReadySummary(req);
  await Summary.deleteOne({ _id: doc._id, userId: req.user._id });
  await ChatMessage.deleteMany({ userId: req.user._id, contentId: doc._id });

  // Remove the search index too. Best effort: if the engine is down, the orphaned vectors are unreachable
  // (every query filters by user + content id) and harmless, so the delete itself must not fail.
  try {
    await runEngine('delete_content', { userId: req.user._id, contentId: doc._id }, { timeoutMs: 60000 });
  } catch (err) {
    console.error(`Could not remove vectors for deleted content ${doc._id}: ${err.message}`);
  }
  res.json({ success: true });
});

// Translations being generated right now ("userId:contentId:language"): stops double clicks from running the model twice.
const inFlight = new Set();

/**
 * POST /api/summaries/:id/languages { language: 'hindi' | 'marathi' }
 * Writes the summaries in another language from the stored English notes and saves them. Idempotent.
 */
export const generateLanguage = asyncHandler(async (req, res) => {
  const language = typeof req.body?.language === 'string' ? req.body.language.toLowerCase() : '';
  if (!TRANSLATION_LANGUAGES.includes(language)) throw new AppError('Please choose Hindi or Marathi', 400);

  const content = await getReadySummary(req);
  if (content.translations?.[language]?.short) return res.json({ success: true, summary: toSummaryDto(content) });

  const key = `${req.user._id}:${content._id}:${language}`;
  if (inFlight.has(key)) throw new AppError('This language is already being generated. Please wait a moment.', 409);
  inFlight.add(key);
  try {
    const full = await Summary.findOne({ _id: content._id, userId: req.user._id }).select('+summarySource +contentText');
    // Items saved before notes existed have no stored notes: fall back to the full text.
    const payload = full.summarySource ? { language, notes: full.summarySource } : { language, text: full.contentText };
    if (!payload.notes && !payload.text) throw new AppError('This summary cannot be translated', 409);

    const { data } = await runContentAction(req.user, String(content._id), 'summarize_language', payload, { timeoutMs: env.aiSummarizeTimeoutMs });
    const result = parseLanguageResult(data, language);

    content.set(`translations.${language}`, { ...result.summaries, generatedAt: new Date() });
    if (result.notes && !full.summarySource) content.summarySource = result.notes;
    await content.save();
  } finally {
    inFlight.delete(key);
  }
  res.status(201).json({ success: true, summary: toSummaryDto(content) });
});

/**
 * GET /api/summaries/:id/export?type=txt|pdf&language=english|hindi|marathi&format=all|short|detailed|bullets
 */
export const exportSummary = asyncHandler(async (req, res) => {
  const type = req.query.type;
  const language = req.query.language ?? 'english';
  const format = req.query.format ?? 'all';
  if (!['txt', 'pdf'].includes(type)) throw new AppError('Choose a download type: txt or pdf', 400);
  if (!['english', ...TRANSLATION_LANGUAGES].includes(language)) throw new AppError('Unknown language', 400);
  if (format !== 'all' && !SUMMARY_FORMATS.includes(format)) throw new AppError('Unknown summary format', 400);

  const summary = await getReadySummary(req);
  const sections = pickSections(summary, language, format);
  if (!sections) throw new AppError('That language has not been generated for this summary yet', 404);

  const body = type === 'pdf' ? await buildPdf(summary, language, sections) : buildTxt(summary, language, sections);
  res.set({
    'Content-Type': type === 'pdf' ? 'application/pdf' : 'text/plain; charset=utf-8',
    'Content-Disposition': contentDisposition(safeFileBase(summary.title), type),
    'Content-Length': body.length,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(body);
});
