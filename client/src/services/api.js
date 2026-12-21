import axios from 'axios';

// Single Axios instance shared by every feature module.
// withCredentials is on from day one so the HttpOnly refresh cookie
// (Phase 2) works without touching each call site later.
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

// Additive: surfaces recoverable API failures to the Visi companion as an
// event (registered before useAuthStore's refresh interceptor, which runs
// later in the chain and still sees every error). 401s are skipped — they
// belong to the auth refresh flow, which may resolve them silently.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status !== 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('borrowloop:visi', { detail: { name: 'api-error' } }));
    }
    return Promise.reject(error);
  }
);

export default api;
