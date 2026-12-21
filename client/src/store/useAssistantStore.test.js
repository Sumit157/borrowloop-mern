import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../services/api.js', () => ({
  default: {
    post: vi.fn(),
    interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
  },
}));

import api from '../services/api.js';
import { useAssistantStore } from './useAssistantStore.js';
import { useAuthStore } from './useAuthStore.js';

const GOOD_REPLY = {
  intent: 'SEARCH_ITEMS',
  reply: 'On it — searching for “camera” on Explore.',
  action: { type: 'NAVIGATE', payload: { path: '/explore', query: { search: 'camera' } } },
  emotion: 'curious',
  suggestions: ['Find a drill'],
};

function resetStore() {
  useAssistantStore.getState().reset();
  useAssistantStore.setState({ isOpen: false, error: '' });
  api.post.mockReset();
}

beforeEach(resetStore);
beforeEach(() => useAuthStore.setState({ status: 'ready', user: { _id: 'user-1' }, accessToken: 'token' }));

describe('send', () => {
  it('does not post until auth bootstrap is ready', async () => {
    useAuthStore.setState({ status: 'loading', user: null, accessToken: null });
    await expect(useAssistantStore.getState().send('find a camera', '/dashboard')).resolves.toBeNull();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('appends both messages and returns the response with a validated action', async () => {
    api.post.mockResolvedValue({ data: { data: GOOD_REPLY } });

    const result = await useAssistantStore.getState().send('find a camera', '/dashboard');

    expect(api.post).toHaveBeenCalledWith('/assistant', {
      message: 'find a camera',
      context: { page: '/dashboard', lastIntent: undefined },
      history: [],
    });
    expect(result.action).toEqual(GOOD_REPLY.action);
    expect(result.intent).toBe('SEARCH_ITEMS');

    const { messages, status, lastIntent } = useAssistantStore.getState();
    expect(status).toBe('idle');
    expect(lastIntent).toBe('SEARCH_ITEMS');
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({ role: 'user', text: 'find a camera' });
    expect(messages[1]).toMatchObject({ role: 'assistant', text: GOOD_REPLY.reply });
  });

  it('drops any action that fails the client-side allowlist', async () => {
    api.post.mockResolvedValue({
      data: {
        data: {
          intent: 'SEARCH_ITEMS',
          reply: 'Sure',
          action: { type: 'EXECUTE', payload: { path: '/login', run: 'now' } },
          emotion: 'curious',
        },
      },
    });

    const result = await useAssistantStore.getState().send('do something shady', '/dashboard');
    expect(result.action).toBeNull();
  });

  it('sends the prior turns as history, capped at six', async () => {
    api.post.mockResolvedValue({ data: { data: { ...GOOD_REPLY, action: null } } });
    const store = useAssistantStore.getState();

    await store.send('one', '/dashboard');
    for (let i = 0; i < 7; i += 1) {
      await useAssistantStore.getState().send(`turn ${i}`, '/dashboard');
    }

    const lastCall = api.post.mock.calls.at(-1)[1];
    // 16 prior messages exist; slice(-6) keeps the last three turns.
    expect(lastCall.history).toHaveLength(6);
    expect(lastCall.history[0]).toEqual({ role: 'user', text: 'turn 3' });
    expect(lastCall.history.some((turn) => turn.text === lastCall.message)).toBe(false);
  });

  it('truncates over-long turns so history never exceeds the server cap', async () => {
    const longReply = 'x'.repeat(400);
    api.post.mockResolvedValue({ data: { data: { ...GOOD_REPLY, reply: longReply, action: null } } });
    const store = useAssistantStore.getState();

    await store.send('one', '/dashboard');
    await useAssistantStore.getState().send('two', '/dashboard');

    const second = api.post.mock.calls[1][1];
    expect(second.history).toHaveLength(2);
    for (const turn of second.history) expect(turn.text.length).toBeLessThanOrEqual(300);
    expect(second.history[1].text).toHaveLength(300);
  });

  it('records the intent for context-aware follow-ups', async () => {
    api.post.mockResolvedValue({ data: { data: GOOD_REPLY } });
    await useAssistantStore.getState().send('find a camera', '/dashboard');
    await useAssistantStore.getState().send('tripod', '/explore');

    const second = api.post.mock.calls[1][1];
    expect(second.context.lastIntent).toBe('SEARCH_ITEMS');
  });

  it('surfaces failures without appending an assistant message', async () => {
    api.post.mockRejectedValue(new Error('network down'));

    const result = await useAssistantStore.getState().send('find a camera', '/dashboard');

    expect(result).toBeNull();
    const { messages, status, error } = useAssistantStore.getState();
    expect(status).toBe('idle');
    expect(error).toMatch(/could not reach the assistant/i);
    expect(messages).toHaveLength(1);
    expect(messages[0].role).toBe('user');
  });

  it('ignores empty messages and concurrent sends', async () => {
    const store = useAssistantStore.getState();
    expect(await store.send('   ', '/dashboard')).toBeNull();
    expect(api.post).not.toHaveBeenCalled();

    // While thinking, further sends are refused.
    let resolveFirst;
    api.post.mockReturnValue(new Promise((resolve) => (resolveFirst = resolve)));
    const first = useAssistantStore.getState().send('first', '/dashboard');
    expect(useAssistantStore.getState().status).toBe('thinking');
    expect(await useAssistantStore.getState().send('second', '/dashboard')).toBeNull();
    expect(api.post).toHaveBeenCalledTimes(1);

    resolveFirst({ data: { data: GOOD_REPLY } });
    await first;
  });
});

describe('open/close/reset', () => {
  it('toggles the drawer and resets the conversation', async () => {
    const store = useAssistantStore.getState();
    store.open();
    expect(useAssistantStore.getState().isOpen).toBe(true);
    store.toggle();
    expect(useAssistantStore.getState().isOpen).toBe(false);

    api.post.mockResolvedValue({ data: { data: GOOD_REPLY } });
    await useAssistantStore.getState().send('find a camera', '/dashboard');
    expect(useAssistantStore.getState().messages).toHaveLength(2);

    useAssistantStore.getState().reset();
    const after = useAssistantStore.getState();
    expect(after.messages).toHaveLength(0);
    expect(after.lastIntent).toBeNull();
    expect(after.error).toBe('');
  });
});
