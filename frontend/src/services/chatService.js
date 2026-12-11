import api from './api.js';

// The first question can be slow: the search model may have to load and index the content.
const CHAT_TIMEOUT_MS = 4 * 60 * 1000;

export const listMessages = (contentId) => api.get(`/summaries/${contentId}/chat`).then((r) => r.data.messages);
export const sendMessage = (contentId, message) =>
  api.post(`/summaries/${contentId}/chat`, { message }, { timeout: CHAT_TIMEOUT_MS }).then((r) => r.data.messages);
export const clearChat = (contentId) => api.delete(`/summaries/${contentId}/chat`).then((r) => r.data);
export const listConversations = () => api.get('/chats').then((r) => r.data.conversations);
