import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Send, X, Bot } from 'lucide-react';
import { useAssistantStore } from '../../store/useAssistantStore.js';
import { useAuthStore } from '../../store/useAuthStore.js';
import { buildTarget } from '../../services/actionGuard.js';
import VisiMessage from './VisiMessage.jsx';
import VisiSuggestions from './VisiSuggestions.jsx';

const DEFAULT_SUGGESTIONS = [
  'Find a camera',
  'Show my requests',
  'How does borrowing work?',
  'Show notifications',
];

// The conversation drawer (role="dialog", non-modal: the app stays usable).
// It only ever returns a validated action from the store — navigation itself
// goes through React Router here, and the action guard has already run.
export default function VisiAssistant() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isOpen = useAssistantStore((state) => state.isOpen);
  const close = useAssistantStore((state) => state.close);
  const messages = useAssistantStore((state) => state.messages);
  const status = useAssistantStore((state) => state.status);
  const error = useAssistantStore((state) => state.error);
  const send = useAssistantStore((state) => state.send);
  const authReady = useAuthStore((state) => state.status === 'ready');

  const [draft, setDraft] = useState('');
  const inputRef = useRef(null);
  const logRef = useRef(null);

  // Focus the input when the drawer opens (keyboard users start typing).
  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);

  // D5.7: navigation closes the drawer so it never covers the target page.
  useEffect(() => {
    if (isOpen) close();
    // Only pathname matters; close is a stable zustand action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Keep the newest message in view.
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages, status]);

  if (!isOpen || !authReady) return null;

  async function submit(text) {
    const message = String(text ?? '').trim();
    if (!message || status === 'thinking') return;
    setDraft('');
    const result = await send(message, pathname);
    if (result?.action) {
      const target = buildTarget(result.action.payload);
      if (target) navigate(target);
    }
  }

  function closeFromControl() {
    close();
    // Return focus to the toggle after an explicit close (Escape / X).
    document.getElementById('visi-toggle')?.focus();
  }

  const lastAssistant = [...messages].reverse().find((message) => message.role === 'assistant');
  const suggestions = messages.length === 0 ? DEFAULT_SUGGESTIONS : (lastAssistant?.suggestions ?? []);

  return (
    <div
      id="visi-assistant-panel"
      role="dialog"
      aria-label="BorrowLoop assistant"
      onKeyDown={(event) => {
        if (event.key === 'Escape') closeFromControl();
      }}
      className="flex w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <p className="text-sm font-medium text-text">Assistant</p>
        <button
          type="button"
          onClick={closeFromControl}
          aria-label="Close assistant"
          className="rounded-lg p-1.5 text-muted transition-colors hover:bg-background hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label="Conversation"
        className="flex max-h-[45vh] min-h-40 flex-col gap-2.5 overflow-y-auto p-4"
      >
        {messages.length === 0 ? (
          <p className="text-sm text-muted">
            Hi! I can search items, open your listings or requests, show notifications, or explain how
            borrowing works.
          </p>
        ) : null}

        {messages.map((message, index) => (
          <VisiMessage key={`${message.role}-${index}`} message={message} />
        ))}

        {status === 'thinking' ? <p className="text-xs text-muted">Visi is thinking…</p> : null}

        {error ? (
          <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>

      {suggestions.length > 0 ? (
        <VisiSuggestions suggestions={suggestions} disabled={status === 'thinking'} onPick={submit} />
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(draft);
        }}
        className="flex items-center gap-2 border-t border-border p-3"
      >
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          aria-label="Message the assistant"
          placeholder="Ask me anything…"
          maxLength={300}
          className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-text placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary"
        />
        <button
          type="submit"
          disabled={!authReady || status === 'thinking' || !draft.trim()}
          aria-label="Send message"
          className="rounded-lg bg-primary p-2.5 text-white transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="size-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}

// Floating toggle: the persistent entry point, bottom-right, below the mobile
// nav overlay (z-30 < z-40) so it never covers navigation (requirement 7).
export function VisiToggleButton() {
  const isOpen = useAssistantStore((state) => state.isOpen);
  const toggle = useAssistantStore((state) => state.toggle);
  const authReady = useAuthStore((state) => state.status === 'ready');

  return (
    <button
      id="visi-toggle"
      type="button"
      onClick={toggle}
      disabled={!authReady}
      aria-expanded={isOpen}
      aria-controls="visi-assistant-panel"
      aria-label={isOpen ? 'Close assistant' : 'Open assistant'}
      className="flex size-12 items-center justify-center rounded-full border border-border bg-surface text-primary shadow-lg transition-colors hover:text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      {isOpen ? <X className="size-5" aria-hidden="true" /> : <Bot className="size-5" aria-hidden="true" />}
    </button>
  );
}
