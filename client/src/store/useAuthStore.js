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
// free of a circular import on the store.
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
