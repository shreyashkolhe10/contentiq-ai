export const toMessageDto = (m) => ({
  id: m._id,
  role: m.role,
  content: m.content,
  sources: m.sources || [],
  grounded: m.grounded,
  createdAt: m.createdAt,
});

/** Validates the engine's `chat` reply before it is stored or shown. */
export function parseChatResult(data) {
  const isInt = (v) => Number.isInteger(v);
  const ok =
    data &&
    typeof data.answer === 'string' &&
    data.answer.trim().length > 0 &&
    data.answer.length <= 8000 &&
    typeof data.grounded === 'boolean' &&
    Array.isArray(data.sources) &&
    data.sources.length <= 8 &&
    data.sources.every(
      (s) =>
        s &&
        isInt(s.index) &&
        typeof s.text === 'string' &&
        s.text.length <= 3100 &&
        isInt(s.chunk_index) &&
        (s.start_seconds === null || isInt(s.start_seconds)) &&
        Number.isFinite(s.score)
    );
  if (!ok) throw new Error('AI engine returned a malformed chat result');

  return {
    answer: data.answer.trim(),
    grounded: data.grounded,
    indexedNow: Number.isInteger(data.indexed_now) && data.indexed_now > 0,
    sources: data.sources.map((s) => ({
      index: s.index,
      text: s.text,
      chunkIndex: s.chunk_index,
      startSeconds: s.start_seconds,
      score: s.score,
    })),
  };
}
