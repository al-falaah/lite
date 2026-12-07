import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

const CHECK_EVERY_MS = 60 * 60 * 1000; // hourly

/**
 * UpdatePrompt — registers the service worker and, when a new version of the
 * app has been downloaded, shows a small notice in the bottom-right corner. Refresh
 * activates the new service worker and reloads into the latest build,
 * so installed (PWA) users update without reinstalling.
 *
 * Installed apps can stay open for days, so besides the normal check on load
 * it also checks hourly and whenever the app returns to the foreground.
 */
export default function UpdatePrompt() {
  const [reloading, setReloading] = useState(false);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      const check = () => {
        // Skip while offline or mid-install; a failed check is harmless.
        if (!navigator.onLine || registration.installing) return;
        registration.update().catch(() => {});
      };
      setInterval(check, CHECK_EVERY_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    },
  });

  // Reload once the new worker has taken control (covers browsers where
  // updateServiceWorker's own reload doesn't fire).
  useEffect(() => {
    if (!reloading || !('serviceWorker' in navigator)) return undefined;
    const onChange = () => window.location.reload();
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
    const fallback = setTimeout(onChange, 4000);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onChange);
      clearTimeout(fallback);
    };
  }, [reloading]);

  if (!needRefresh) return null;

  const reload = () => {
    setReloading(true);
    updateServiceWorker(true);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-4 z-[200] w-[calc(100%-2rem)] max-w-sm rounded-lg border border-gray-200 bg-white p-4 text-sm shadow-lg"
      style={{ bottom: 'max(1rem, env(safe-area-inset-bottom))' }}
    >
      <p className="text-gray-700">A new version of this page is available. Refresh to see the latest changes.</p>
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          className="rounded-md px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100"
        >
          Later
        </button>
        <button
          type="button"
          onClick={reload}
          disabled={reloading}
          className="rounded-md bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700 disabled:opacity-60"
        >
          {reloading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
    </div>
  );
}
