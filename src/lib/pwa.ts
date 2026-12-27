import { registerSW } from 'virtual:pwa-register';

const UPDATE_CHECK_MS = 60_000;

/**
 * Register the service worker ourselves (instead of the plugin's plain registerSW.js)
 * so a newly deployed build takes over and reloads the page automatically.
 * Checks run on load, when the app returns to the foreground, when it comes online,
 * and once a minute while it stays open.
 */
export function setupPWAUpdates(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) {
        return;
      }
      const check = () => {
        if (document.visibilityState === 'hidden' || !navigator.onLine) {
          return;
        }
        void registration.update().catch(() => {
          // Offline or server unreachable — try again on the next tick.
        });
      };
      window.setInterval(check, UPDATE_CHECK_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          check();
        }
      });
      window.addEventListener('online', check);
    },
    onRegisterError(error) {
      console.warn('Kimmie could not register the service worker.', error);
    },
  });
}
