import api from './api.js';

// Summarizing can take several minutes for long content on a local model.
const CREATE_TIMEOUT_MS = 11 * 60 * 1000;

export const createSummary = (url, format) =>
  api.post('/summaries', { url, format }, { timeout: CREATE_TIMEOUT_MS }).then((r) => r.data.summary);

export const listSummaries = ({ q = '', page = 1 } = {}) =>
  api.get('/summaries', { params: { q: q || undefined, page } }).then((r) => r.data);

export const getSummary = (id) => api.get(`/summaries/${id}`).then((r) => r.data.summary);
export const deleteSummary = (id) => api.delete(`/summaries/${id}`).then((r) => r.data);

/** Write the summaries in Hindi or Marathi (runs the local model for a minute or so). */
export const generateLanguage = (id, language) =>
  api.post(`/summaries/${id}/languages`, { language }, { timeout: CREATE_TIMEOUT_MS }).then((r) => r.data.summary);

/** The download name the server chose (Content-Disposition), or a plain fallback. */
function fileNameFrom(headers, fallback) {
  const header = headers?.['content-disposition'] || '';
  const utf8 = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8) { try { return decodeURIComponent(utf8[1]); } catch { /* fall through */ } }
  const plain = header.match(/filename="([^"]+)"/i);
  return plain ? plain[1] : fallback;
}

/** Download a TXT or PDF. Goes through axios so the login token is sent; then saves the blob. */
export async function downloadSummary(id, { type, language = 'english', format = 'all' }) {
  try {
    const res = await api.get(`/summaries/${id}/export`, { params: { type, language, format }, responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileNameFrom(res.headers, `contentiq-summary.${type}`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (error) {
    // Error bodies also arrive as a Blob when responseType is 'blob': turn them back into JSON.
    if (error.response?.data instanceof Blob) {
      try { error.response.data = JSON.parse(await error.response.data.text()); } catch { /* keep generic error */ }
    }
    throw error;
  }
}
