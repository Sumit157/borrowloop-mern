import { describe, it, expect, vi } from 'vitest';
import { createVisiRuntime, webglSupported } from './visiRuntime.js';

const fakeModule = () => {
  const store = { feel: vi.fn() };
  return {
    module: { Visi: function Visi() {}, createVisi: vi.fn(() => store) },
    store,
  };
};

describe('webglSupported', () => {
  it('is false without a document', () => {
    expect(webglSupported(undefined)).toBe(false);
  });

  it('is true when the canvas provides a webgl context', () => {
    const doc = { createElement: () => ({ getContext: () => ({}) }) };
    expect(webglSupported(doc)).toBe(true);
  });

  it('is false when webgl is unavailable or probing throws', () => {
    expect(webglSupported({ createElement: () => ({ getContext: () => null }) })).toBe(false);
    expect(
      webglSupported({
        createElement: () => {
          throw new Error('no canvas');
        },
      })
    ).toBe(false);
  });
});

describe('createVisiRuntime', () => {
  it('never loads the chunk without WebGL', async () => {
    const importModule = vi.fn();
    const runtime = createVisiRuntime({ importModule, detectWebgl: () => false });
    await expect(runtime.getVisi()).resolves.toBeNull();
    expect(importModule).not.toHaveBeenCalled();
  });

  it('loads once and hands every caller the same store (singleton)', async () => {
    const { module, store } = fakeModule();
    const importModule = vi.fn(async () => module);
    const runtime = createVisiRuntime({ importModule, detectWebgl: () => true });

    const first = await runtime.getVisi();
    const second = await runtime.getVisi();
    expect(importModule).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
    expect(first.visi).toBe(store);
    expect(first.Visi).toBe(module.Visi);
  });

  it('creates the store with the approved options (visitor, violet, calm)', async () => {
    const { module } = fakeModule();
    const runtime = createVisiRuntime({ importModule: async () => module, detectWebgl: () => true });
    await runtime.getVisi();
    expect(module.createVisi).toHaveBeenCalledWith({
      figure: 'visitor',
      colours: { tint: '#8B5CF6' },
      restingMood: 'calm',
      followPointer: false,
    });
  });

  it('resolves null when the chunk fails to load', async () => {
    const runtime = createVisiRuntime({
      importModule: async () => {
        throw new Error('chunk gone');
      },
      detectWebgl: () => true,
    });
    await expect(runtime.getVisi()).resolves.toBeNull();
  });

  it('resolves null when createVisi throws (bad option names)', async () => {
    const runtime = createVisiRuntime({
      importModule: async () => ({
        Visi: function Visi() {},
        createVisi: () => {
          throw new Error('unknown figure');
        },
      }),
      detectWebgl: () => true,
    });
    await expect(runtime.getVisi()).resolves.toBeNull();
  });
});
