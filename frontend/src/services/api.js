import axios from 'axios';

const TOKEN_KEY = 'contentiq_token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 120000, // AI calls with a local LLM can be slow
});

api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Expired/invalid token on a protected call: tell AuthContext to log out.
api.interceptors.response.use(
  (res) => res,
  (error) => {
    const isAuthCall = error.config?.url?.startsWith('/auth/login') || error.config?.url?.startsWith('/auth/register');
    if (error.response?.status === 401 && !isAuthCall && tokenStore.get()) {
      window.dispatchEvent(new Event('contentiq:unauthorized'));
    }
    return Promise.reject(error);
  }
);

/** Normalise API errors into a readable message. */
export function getErrorMessage(error) {
  if (error.response?.data?.message) return error.response.data.message;
  if (error.code === 'ECONNABORTED') return 'The request timed out. Please try again.';
  if (error.request) return 'Cannot reach the server. Is the backend running?';
  return error.message || 'Unexpected error';
}

export const healthCheck = () => api.get('/health').then((r) => r.data);

export default api;
