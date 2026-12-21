import { create } from 'zustand';
import api from '../services/api.js';

// Unread badge count shared by the Topbar bell and the Notifications page.
// Refreshed on shell mount, when the notifications page opens, and after
// any read action keeps the store in sync with local updates.
export const useNotificationsStore = create((set) => ({
  unreadCount: 0,
  refresh: async () => {
    try {
      const { data } = await api.get('/notifications', { params: { page: 1, limit: 1 } });
      set({ unreadCount: data.data.unreadCount });
    } catch {
      // Badge is decorative: auth/network failures keep the last known count.
    }
  },
  setUnread: (unreadCount) => set({ unreadCount: Math.max(0, unreadCount) }),
}));
