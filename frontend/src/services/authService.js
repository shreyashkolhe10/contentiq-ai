import api from './api.js';

export const registerUser = (data) => api.post('/auth/register', data).then((r) => r.data);
export const loginUser = (data) => api.post('/auth/login', data).then((r) => r.data);
export const fetchMe = () => api.get('/auth/me').then((r) => r.data.user);
export const fetchDashboardStats = () => api.get('/dashboard/stats').then((r) => r.data.stats);
export const fetchAIStatus = () => api.get('/ai/status', { timeout: 40000 }).then((r) => r.data);
