import { describe, it, expect, vi } from 'vitest';
import {
  ACTIVITIES,
  EVENT_MAP,
  FEELINGS,
  applyEvent,
  applyRouteEvent,
} from './VisiEventHandler.js';

function makeStore() {
  return {
    feel: vi.fn(),
    idle: vi.fn(),
    listen: vi.fn(),
    think: vi.fn(),
    speak: vi.fn(),
    work: vi.fn(),
  };
}

describe('allowlists match the installed visi-react package', () => {
  it('every feeling and activity we use exists in the package exports', async () => {
    const pkg = await import('visi-react');
    for (const feeling of FEELINGS) expect(pkg.FEELING_NAMES, feeling).toContain(feeling);
    for (const activity of ACTIVITIES) expect(pkg.ACTIVITY_NAMES, activity).toContain(activity);
  });
});

describe('applyEvent', () => {
  it('maps every named event to the expected store call', () => {
    const expectations = {
      'request-submitted': ['feel', 'warm', { hold: 2 }],
      'request-approved': ['feel', 'delighted', { hold: 2 }],
      'api-error': ['feel', 'unsure', undefined],
      'assistant-listening': ['listen'],
      'assistant-thinking': ['think'],
      'assistant-speaking': ['speak'],
      'assistant-idle': ['idle'],
    };
    expect(Object.keys(EVENT_MAP).sort()).toEqual(Object.keys(expectations).sort());

    for (const [name, call] of Object.entries(expectations)) {
      const store = makeStore();
      expect(applyEvent(store, { name }), name).toBe(true);
      const [method, ...args] = call;
      expect(store[method], name).toHaveBeenCalledWith(...args);
    }
  });

  it('applies a validated server feeling', () => {
    const store = makeStore();
    expect(applyEvent(store, { name: 'assistant-feeling', feeling: 'curious' })).toBe(true);
    expect(store.feel).toHaveBeenCalledWith('curious', undefined);
    expect(applyEvent(store, { name: 'assistant-feeling', feeling: 'delighted', hold: 2 })).toBe(true);
    expect(store.feel).toHaveBeenLastCalledWith('delighted', { hold: 2 });
  });

  it('ignores unknown events, unknown feelings and bad input', () => {
    const store = makeStore();
    expect(applyEvent(store, { name: 'approve-request' })).toBe(false);
    expect(applyEvent(store, { name: 'assistant-feeling', feeling: 'APPROVE' })).toBe(false);
    expect(applyEvent(store, null)).toBe(false);
    expect(applyEvent(undefined, { name: 'api-error' })).toBe(false);
    expect(store.feel).not.toHaveBeenCalled();
    expect(store.think).not.toHaveBeenCalled();
  });
});

describe('applyRouteEvent', () => {
  it('uses the two mapped route feelings', () => {
    const dashboard = makeStore();
    expect(applyRouteEvent(dashboard, '/dashboard')).toBe(true);
    expect(dashboard.feel).toHaveBeenCalledWith('warm');

    const explore = makeStore();
    expect(applyRouteEvent(explore, '/explore')).toBe(true);
    expect(explore.feel).toHaveBeenCalledWith('curious');
  });

  it('returns every other route to the resting mood', () => {
    const store = makeStore();
    expect(applyRouteEvent(store, '/borrowing')).toBe(true);
    expect(store.feel).toHaveBeenCalledWith(null);
    expect(applyRouteEvent(null, '/borrowing')).toBe(false);
  });
});
