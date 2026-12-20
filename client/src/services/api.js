import axios from 'axios';

// Single Axios instance shared by every feature module.
// withCredentials is on from day one so the HttpOnly refresh cookie
// (Phase 2) works without touching each call site later.
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

export default api;
