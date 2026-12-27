import api from './api';

export type PushPermission = 'unsupported' | 'prompt' | 'granted' | 'denied';

export function pushPermission(): PushPermission {
  if (typeof window === 'undefined') {
    return 'unsupported';
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported';
  }
  const permission = Notification.permission;
  if (permission === 'granted') {
    return 'granted';
  }
  return permission === 'denied' ? 'denied' : 'prompt';
}

/** VAPID public keys arrive URL-safe base64; the browser wants raw bytes. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}

export async function getExistingPushSubscription(): Promise<PushSubscription | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return null;
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export interface PushActionResult {
  ok: boolean;
  message: string;
}

export async function enablePush(token: string): Promise<PushActionResult> {
  if (pushPermission() === 'unsupported') {
    return { ok: false, message: 'This browser or device does not support push notifications.' };
  }
  const config = await api.getPushConfig();
  if (!config.enabled || !config.publicKey) {
    return { ok: false, message: 'Push notifications are not switched on for this server yet.' };
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      message:
        permission === 'denied'
          ? 'Notifications are blocked. Allow them for Kimmie in your phone or browser settings, then try again.'
          : 'Notification permission was not granted.',
    };
  }
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(config.publicKey),
    });
  }
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) {
    return { ok: false, message: 'The browser returned an incomplete subscription. Try again.' };
  }
  await api.subscribePush(token, {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
  });
  return { ok: true, message: 'Notifications are on for this device.' };
}

export async function disablePush(token: string): Promise<void> {
  const subscription = await getExistingPushSubscription();
  if (!subscription) {
    return;
  }
  try {
    await api.unsubscribePush(token, subscription.endpoint);
  } catch {
    // The server may already have dropped it; still unsubscribe this browser.
  }
  try {
    await subscription.unsubscribe();
  } catch {
    // Already gone.
  }
}
