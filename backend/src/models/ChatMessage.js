import mongoose from 'mongoose';

/** One message in the conversation about one content item. Always scoped by userId + contentId. */
const sourceSchema = new mongoose.Schema(
  {
    index: Number,
    text: String,
    chunkIndex: Number,
    startSeconds: { type: Number, default: null }, // YouTube only
    score: Number,
  },
  { _id: false }
);

const chatMessageSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    contentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Summary', required: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true, maxlength: 10000 },
    sources: { type: [sourceSchema], default: undefined }, // assistant messages only
    grounded: { type: Boolean }, // assistant: false when the answer was "not in the content"
  },
  { timestamps: true }
);

chatMessageSchema.index({ userId: 1, contentId: 1, createdAt: 1 });
chatMessageSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model('ChatMessage', chatMessageSchema);
