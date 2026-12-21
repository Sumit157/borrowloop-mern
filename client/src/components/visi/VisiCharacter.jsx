import { Component, useEffect, useState } from 'react';
import { visiRuntime } from './visiRuntime.js';

// Static avatar used while the visi chunk loads, when WebGL is unavailable,
// or when the package fails: a violet-ringed face in our design tokens.
// No canvas, no animation — the app keeps working either way (requirement 5).
export function FallbackAvatar({ className = '', label = 'Visi companion (static)' }) {
  return (
    <svg
      viewBox="0 0 96 96"
      role="img"
      aria-label={label}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="48" cy="48" r="44" fill="#151B2B" stroke="#8B5CF6" strokeWidth="3" />
      <circle cx="48" cy="40" r="16" fill="#8B5CF6" fillOpacity="0.25" />
      <circle cx="41" cy="38" r="4" fill="#F1F5F9" />
      <circle cx="55" cy="38" r="4" fill="#F1F5F9" />
      <path d="M40 48c2.5 3 5.5 4.5 8 4.5S53.5 51 56 48" stroke="#22D3EE" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M28 68c6 6 13 9 20 9s14-3 20-9" stroke="#8B5CF6" strokeWidth="4" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}

// Catches any render-time failure of the <Visi> canvas so it degrades to the
// static avatar instead of unmounting the shell. (The package also catches
// its own mount()/shader errors internally — this is the second net.)
class VisiBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error('Visi failed to render; using the static avatar.', error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

// The floating character. Resolves the shared runtime once; shows the static
// avatar until (and unless) the visi package is ready.
export default function VisiCharacter() {
  const [runtime, setRuntime] = useState(undefined); // undefined = loading

  useEffect(() => {
    let alive = true;
    visiRuntime.getVisi().then((resolved) => {
      if (alive) setRuntime(resolved || false);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (runtime === undefined || runtime === false) {
    return <FallbackAvatar className="h-full w-full" />;
  }

  const { Visi, visi } = runtime;
  return (
    <VisiBoundary fallback={<FallbackAvatar className="h-full w-full" />}>
      <Visi
        visi={visi}
        framing="face"
        label="Visi, the BorrowLoop companion"
        className="h-full w-full"
      />
    </VisiBoundary>
  );
}
