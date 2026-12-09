import { useEffect, useRef } from 'react';

let seq = 0;

// While `open`, the phone's back gesture (or browser Back) calls `close`
// instead of leaving the page. Closing from the UI removes the extra entry.
export default function useBackClose(open, close) {
  const ref = useRef(close);
  ref.current = close;
  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const id = ++seq;
    window.history.pushState({ ...(window.history.state || {}), backClose: id }, '');
    const onPop = (e) => {
      if (e.state?.backClose === id) return;
      ref.current?.();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      // Deferred so a re-run of this effect (React dev mode) keeps its entry.
      setTimeout(() => { if (window.history.state?.backClose === id) window.history.back(); }, 0);
    };
  }, [open]);
}
