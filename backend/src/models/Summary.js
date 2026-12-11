import mongoose from 'mongoose';

export const SUMMARY_FORMATS = ['short', 'detailed', 'bullets'];

export const TRANSLATION_LANGUAGES = ['hindi', 'marathi'];

// One language's three summaries. No default: a missing sub-document means "not generated yet".
const languageSummarySchema = new mongoose.Schema(
  { short: String, detailed: String, bullets: String, generatedAt: { type: Date, default: Date.now } },
  { _id: false }
);

/**
 * A summarized piece of content owned by exactly one user.
 * `status` is 'processing' while the AI engine runs; only 'ready' items are ever shown to users.
 */
const summarySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: { type: String, enum: ['processing', 'ready'], default: 'processing' },
    sourceType: { type: String, enum: ['youtube', 'website'], required: true },
    sourceUrl: { type: String, required: true },
    title: { type: String, required: true, trim: true, maxlength: 300 },
    language: { type: String, enum: ['english', 'hindi', 'marathi'], default: 'english' },
    defaultFormat: { type: String, enum: SUMMARY_FORMATS, default: 'short' },
    summaries: {
      short: { type: String, default: '' },
      detailed: { type: String, default: '' },
      bullets: { type: String, default: '' },
    },
    // `summaries` above is always English. Hindi/Marathi are generated on demand from `summarySource`.
    translations: {
      hindi: { type: languageSummarySchema, default: undefined },
      marathi: { type: languageSummarySchema, default: undefined },
    },
    // English working notes the summaries were written from (Phase 8). Lets a translation cost 3 model
    // calls instead of re-reading the whole document. Never returned by default.
    summarySource: { type: String, select: false },
    // 'ready' once this content's chunks are embedded in ChromaDB. If indexing failed at summary time,
    // the first chat message indexes it (the engine's chat action accepts the text to index).
    chatStatus: { type: String, enum: ['pending', 'ready'], default: 'pending' },
    truncated: { type: Boolean, default: false }, // very long content: only the first part was summarized
    charCount: { type: Number, default: 0 },
    // Extracted source text, kept for chat/RAG (Phases 6-7). Never returned by default.
    contentText: { type: String, select: false },
    // YouTube only: [{ start: seconds, text }] for timestamp links (Phase 8).
    segments: { type: [{ _id: false, start: Number, text: String }], select: false, default: undefined },
  },
  { timestamps: true }
);

summarySchema.index({ userId: 1, status: 1, createdAt: -1 });

export default mongoose.model('Summary', summarySchema);
