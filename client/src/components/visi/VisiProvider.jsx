import { useEffect, useState } from 'react';
import { useAuthStore } from '../../store/useAuthStore.js';
import { useAssistantStore } from '../../store/useAssistantStore.js';
import { visiRuntime } from './visiRuntime.js';
import useVisiEvents from './useVisiEvents.js';
import VisiCharacter from './VisiCharacter.jsx';
import VisiAssistant, { VisiToggleButton } from './VisiAssistant.jsx';

// Owns the companion: resolves the shared visi singleton once (lazy,
// WebGL-gated, code-split), wires app events onto it, and renders the
// floating character + drawer. Mounted only inside AppShell (authenticated
// routes), so login/register never show it.
export default function VisiProvider() {
  const [runtime, setRuntime] = useState(undefined); // undefined = loading
  const userId = useAuthStore((state) => state.user?._id);
  const resetConversation = useAssistantStore((state) => state.reset);

  useEffect(() => {
    let alive = true;
    visiRuntime.getVisi().then((resolved) => {
      if (alive) setRuntime(resolved || false);
    });
    return () => {
      alive = false;
    };
  }, []);

  // A new session (login, re-login, user switch) starts a new conversation.
  useEffect(() => {
    resetConversation();
  }, [userId, resetConversation]);

  const store = runtime && runtime !== false ? runtime.visi : null;
  useVisiEvents(store);

  return (
    <div className="fixed bottom-4 right-4 z-30 flex flex-col items-end gap-3">
      <VisiAssistant />
      <div className="pointer-events-none h-22 w-22 lg:h-28 lg:w-28">
        <VisiCharacter />
      </div>
      <VisiToggleButton />
    </div>
  );
}
