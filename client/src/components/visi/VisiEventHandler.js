// Pure mapping from app events to Visi state changes. No React, no DOM here
// so the table is unit-testable; useVisiEvents wires it to the window.

// Validated against visi-react's FEELING_NAMES/ACTIVITY_NAMES: the store
// throws on unknown names, so nothing unchecked ever reaches it. The server's
// emotion is re-checked here too — defense in depth.
export const FEELINGS = [
  'calm',
  'warm',
  'curious',
  'unsure',
  'delighted',
  'startled',
  'angry',
  'deflated',
  'docile',
  'disdainful',
  'neutral',
];

export const ACTIVITIES = ['idle', 'listening', 'thinking', 'speaking', 'working'];

// Store method per activity (the package's method names differ from the
// activity names it reports in state: listening -> listen(), etc).
const ACTIVITY_METHODS = {
  idle: 'idle',
  listening: 'listen',
  thinking: 'think',
  speaking: 'speak',
  working: 'work',
};

// App event name -> Visi change. Feelings are dispatched only from success
// callbacks at the call sites, so a failure never reads as delight.
export const EVENT_MAP = {
  'request-submitted': { feeling: 'warm', hold: 2 },
  'request-approved': { feeling: 'delighted', hold: 2 },
  'api-error': { feeling: 'unsure' },
  'assistant-listening': { activity: 'listening' },
  'assistant-thinking': { activity: 'thinking' },
  'assistant-speaking': { activity: 'speaking' },
  'assistant-idle': { activity: 'idle' },
};

// Route feelings: only the two the phase brief maps; everything else returns
// Visi to its resting mood (feel(null)).
const ROUTE_FEELINGS = {
  '/dashboard': 'warm',
  '/explore': 'curious',
};

export function applyRouteEvent(store, pathname) {
  if (!store) return false;
  const feeling = ROUTE_FEELINGS[pathname] ?? null;
  store.feel(feeling);
  return true;
}

// Applies one named event (EVENT_MAP) or a validated feeling from the server
// ({ name: 'assistant-feeling', feeling }). Unknown names and unknown
// feelings are ignored — never thrown.
export function applyEvent(store, detail) {
  if (!store || !detail || typeof detail !== 'object') return false;

  if (detail.name === 'assistant-feeling') {
    if (!FEELINGS.includes(detail.feeling)) return false;
    store.feel(detail.feeling, detail.hold ? { hold: detail.hold } : undefined);
    return true;
  }

  const mapped = EVENT_MAP[detail.name];
  if (!mapped) return false;

  if (mapped.feeling && FEELINGS.includes(mapped.feeling)) {
    store.feel(mapped.feeling, mapped.hold ? { hold: mapped.hold } : undefined);
  }
  if (mapped.activity && ACTIVITIES.includes(mapped.activity)) {
    store[ACTIVITY_METHODS[mapped.activity]]();
  }
  return true;
}

// One-line emit for app call sites (borrow success callbacks, api errors,
// the assistant store). Safe to call without any listener attached.
export function emitVisiEvent(name, extra = {}) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('borrowloop:visi', { detail: { name, ...extra } }));
}
