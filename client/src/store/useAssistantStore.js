import { create } from 'zustand';
import api from '../services/api.js';
import { apiError } from '../utils/apiError.js';
import { validateAssistantAction } from '../services/actionGuard.js';
import { emitVisiEvent } from '../components/visi/VisiEventHandler.js';
import { useAuthStore } from './useAuthStore.js';

// Speak-animation length after a reply lands (seconds to idle).
const SPEAK_SECONDS = 2500;

let speakTimer = null;

function speakThenIdle() {
  emitVisiEvent('assistant-speaking');
  if (speakTimer) clearTimeout(speakTimer);
  speakTimer = setTimeout(() => emitVisiEvent('assistant-idle'), SPEAK_SECONDS);
}

// Conversation state for the companion drawer. The store never navigates:
// it returns the validated action and the drawer component executes it, so
// React Router stays the only thing that moves the user.
export const useAssistantStore = create((set, get) => ({
  isOpen: false,
  messages: [],
  status: 'idle', // idle | thinking
  error: '',
  lastIntent: null,

  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
  toggle: () => set((state) => ({ isOpen: !state.isOpen })),
  reset: () => {
    if (speakTimer) clearTimeout(speakTimer);
    set({ messages: [], status: 'idle', error: '', lastIntent: null });
  },

  async send(text, page) {
    const message = String(text ?? '').trim();
    if (!message || get().status === 'thinking' || useAuthStore.getState().status !== 'ready') return null;

    // History is the conversation BEFORE this turn, so the current message
    // never appears twice in the payload. Server contract: at most 6 turns,
    // each text <= 300 chars (our own long replies would otherwise 400).
    const history = get()
      .messages.slice(-6)
      .map(({ role, text: turn }) => ({ role, text: String(turn).slice(0, 300) }));

    set((state) => ({
      messages: [...state.messages, { role: 'user', text: message }],
      status: 'thinking',
      error: '',
    }));
    emitVisiEvent('assistant-thinking');

    try {
      const { data } = await api.post('/assistant', {
        message,
        context: { page, lastIntent: get().lastIntent ?? undefined },
        history,
      });
      const result = data.data;

      // Second validation layer: only an allowlisted NAVIGATE survives.
      const action = validateAssistantAction(result.action);

      set((state) => ({
        messages: [
          ...state.messages,
          { role: 'assistant', text: result.reply, suggestions: result.suggestions ?? [] },
        ],
        status: 'idle',
        lastIntent: result.intent ?? null,
      }));
      speakThenIdle();
      if (result.emotion) emitVisiEvent('assistant-feeling', { feeling: result.emotion });

      return { ...result, action };
    } catch (err) {
      const parsed = apiError(err, 'I could not reach the assistant. Please try again.');
      set({ status: 'idle', error: parsed.message });
      return null;
    }
  },
}));
