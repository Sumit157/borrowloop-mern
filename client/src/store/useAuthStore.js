import { create } from 'zustand';
import api from '../services/api.js';

export const useAuthStore = create((set, get) => ({
  user: null,
  accessToken: null,
  status: 'idle', // idle -> loading -> ready

  async bootstrap() {
    if (get().status !== 'idle') return;
    set({ status: 'loading' });
    try {
      const { data } = await api.post('/auth/refresh');
      set({ user: data.data.user, accessToken: data.data.accessToken, status: 'ready' });
    } catch {
      set({ user: null, accessToken: null, status: 'ready' });
    }
  },

  async login(email, password) {
    const { data } = await api.post('/auth/login', { email, password });
    set({ user: data.data.user, accessToken: data.data.accessToken, status: 'ready' });
    return data.data.user;
  },

  async register(payload) {
    const { data } = await api.post('/auth/register', payload);
    set({ user: data.data.user, accessToken: data.data.accessToken, status: 'ready' });
    return data.data.user;
  },

  async logout() {
    try {
      await api.post('/auth/logout');
    } finally {
      set({ user: null, accessToken: null, status: 'ready' });
    }
  },

  async updateProfile(patch) {
    const { data } = await api.patch('/auth/me', patch);
    set({ user: data.data.user });
    return data.data.user;
  },
}));

// Access token lives in memory only; attached here so services/api.js stays
// free of an import cycle on the store.
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// ---- Automatic access-token refresh (single-flight) ----
// A 401 caused by expiry triggers one shared refresh; every waiting request
// retries once with the new token. Guards against loops: one retry per
// request (_retry), auth endpoints never re-enter this path, only the exact
// expiry message is refreshable, and a failed refresh clears the user so the
// guard below blocks further attempts (ProtectedRoute then redirects).
const REFRESHABLE_MESSAGE = 'Access token expired';
const AUTH_URLS = ['/auth/refresh', '/auth/login', '/auth/register'];
let refreshPromise = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { response, config } = error;
    const store = useAuthStore.getState();

    const shouldRefresh =
      response?.status === 401 &&
      response?.data?.message === REFRESHABLE_MESSAGE &&
      config &&
      !config._retry &&
      config.url &&
      !AUTH_URLS.some((url) => config.url.includes(url)) &&
      Boolean(store.accessToken);

    if (!shouldRefresh) return Promise.reject(error);

    config._retry = true;
    try {
      if (!refreshPromise) {
        // Concurrent 401s share one refresh: two rotations with the same
        // cookie would trip the server's reuse detection and log both out.
        refreshPromise = api.post('/auth/refresh').finally(() => {
          refreshPromise = null;
        });
      }
      const { data } = await refreshPromise;
      useAuthStore.setState({ user: data.data.user, accessToken: data.data.accessToken });
      return api(config); // request interceptor re-attaches the new Bearer
    } catch (refreshError) {
      useAuthStore.setState({ user: null, accessToken: null, status: 'ready' });
      return Promise.reject(refreshError);
    }
  }
);
