import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { applyEvent, applyRouteEvent } from './VisiEventHandler.js';

// Wires route changes and window events (borrowloop:visi / borrowloop:api-error)
// onto the visi store. The store may be null while the chunk loads or when
// WebGL is missing — every apply call no-ops then.
export default function useVisiEvents(store) {
  const { pathname } = useLocation();

  useEffect(() => {
    applyRouteEvent(store, pathname);
  }, [store, pathname]);

  useEffect(() => {
    if (!store) return undefined;
    const onVisi = (event) => applyEvent(store, event.detail);
    window.addEventListener('borrowloop:visi', onVisi);
    return () => window.removeEventListener('borrowloop:visi', onVisi);
  }, [store]);
}
