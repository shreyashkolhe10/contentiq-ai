/** What the API reveals about a summary. Never includes contentText/segments. */
const pickSummaries = (t) => (t?.short ? { short: t.short, detailed: t.detailed, bullets: t.bullets } : undefined);

export function toSummaryDto(doc) {
  const translations = {};
  for (const lang of ['hindi', 'marathi']) {
    const t = pickSummaries(doc.translations?.[lang]);
    if (t) translations[lang] = t;
  }
  return {
    id: doc._id,
    title: doc.title,
    sourceType: doc.sourceType,
    sourceUrl: doc.sourceUrl,
    language: doc.language,
    defaultFormat: doc.defaultFormat,
    summaries: doc.summaries,
    translations, // only languages that have been generated
    truncated: doc.truncated,
    charCount: doc.charCount,
    createdAt: doc.createdAt,
  };
}

/**
 * Checks the engine's `summarize` reply has the expected shape before it is written to MongoDB.
 * Throws a plain Error (turned into a generic 500 by the error handler) if anything is off.
 */
export function parseSummarizeResult(data) {
  const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
  const ok =
    data &&
    ['youtube', 'website'].includes(data.source_type) &&
    str(data.source_url, 2048) &&
    str(data.title, 1000) &&
    data.summaries &&
    ['short', 'detailed', 'bullets'].every((k) => str(data.summaries[k], 20000)) &&
    (data.notes === undefined || str(data.notes, 20000)) &&
    typeof data.content_text === 'string' &&
    data.content_text.length <= 500000;
  if (!ok) throw new Error('AI engine returned a malformed summarize result');

  const segments = Array.isArray(data.segments)
    ? data.segments
        .filter((s) => s && Number.isFinite(s.start) && typeof s.text === 'string')
        .map((s) => ({ start: Math.max(0, Math.floor(s.start)), text: s.text }))
    : [];

  return {
    sourceType: data.source_type,
    sourceUrl: data.source_url,
    title: data.title.trim().slice(0, 300),
    summaries: { short: data.summaries.short, detailed: data.summaries.detailed, bullets: data.summaries.bullets },
    chatStatus: data.indexed === true ? 'ready' : 'pending',
    truncated: Boolean(data.truncated),
    charCount: Number.isFinite(data.char_count) ? data.char_count : data.content_text.length,
    summarySource: typeof data.notes === 'string' ? data.notes : undefined,
    contentText: data.content_text,
    segments: segments.length ? segments : undefined,
  };
}

/** Validates the engine's `summarize_language` reply. */
export function parseLanguageResult(data, language) {
  const str = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 20000;
  const ok =
    data &&
    data.language === language &&
    data.summaries &&
    ['short', 'detailed', 'bullets'].every((k) => str(data.summaries[k])) &&
    (data.notes === undefined || str(data.notes));
  if (!ok) throw new Error('AI engine returned a malformed language result');
  return {
    summaries: { short: data.summaries.short, detailed: data.summaries.detailed, bullets: data.summaries.bullets },
    notes: typeof data.notes === 'string' ? data.notes : undefined,
  };
}
