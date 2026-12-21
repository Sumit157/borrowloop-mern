// Lazy singleton for the visi-react store + component. The package is
// code-split out of the main bundle (D5.9) and is only fetched when WebGL is
// actually available; every failure path resolves to null so the companion
// degrades to a static avatar and the app never breaks (requirement 5).

const VISI_OPTIONS = {
  figure: 'visitor',
  colours: { tint: '#8B5CF6' },
  restingMood: 'calm',
  followPointer: false, // unobtrusive: the figure does not track the mouse
};

// visi-react's mount() throws without WebGL, so feature-detect before loading
// the chunk at all. Returns false when there is no DOM (SSR / tests).
export function webglSupported(doc = globalThis.document) {
  try {
    const canvas = doc.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

// Injectable so tests can fake the import and the WebGL probe.
export function createVisiRuntime({ importModule, detectWebgl }) {
  let cached = null;

  function getVisi() {
    if (!cached) {
      cached = Promise.resolve()
        .then(() => (detectWebgl() ? importModule() : null))
        .then((mod) => (mod ? { Visi: mod.Visi, visi: mod.createVisi(VISI_OPTIONS) } : null))
        // Unknown option names throw inside createVisi; chunk load can fail
        // too. Either way: fallback avatar, no error escapes to the app.
        .catch(() => null);
    }
    return cached;
  }

  return { getVisi };
}

// One runtime for the whole app: getVisi() resolves the same promise (and the
// same store) for every caller.
export const visiRuntime = createVisiRuntime({
  importModule: () => import('visi-react'),
  detectWebgl: webglSupported,
});
