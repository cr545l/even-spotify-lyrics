import type { EvenAppBridge } from '@evenrealities/even_hub_sdk';
// Settings live in the WebView's localStorage, which a package update clears. Every write is mirrored to the Even app's
// own storage (bridge.setLocalStorage) and restored from it before the app reads settings (src/boot.ts).
// The bridge has no key listing, so every key the app writes is named here.
export const SETTINGS_KEY = 'g2-lyrics-spotify';
const KEYS = [SETTINGS_KEY];
let bridge: EvenAppBridge | undefined;
const latest = new Map<string, string>();
const sending = new Set<string>();
// One write per key at a time; values written meanwhile collapse into the newest.
function mirror(key: string, value: string) {
  if (!bridge) return;
  latest.set(key, value);
  if (sending.has(key)) return;
  sending.add(key);
  const send = () => {
    const next = latest.get(key)!; latest.delete(key);
    void bridge!.setLocalStorage(key, next).catch(() => false).finally(() => { if (latest.has(key)) send(); else sending.delete(key); });
  };
  send();
}
export function persist(key: string, value: string) { localStorage.setItem(key, value); mirror(key, value); }
// The bridge has no delete; an empty value counts as absent.
export function unpersist(key: string) { localStorage.removeItem(key); mirror(key, ''); }
// Boot: the Even app's copy wins, since every write reached it; keys it lacks are uploaded from localStorage.
export async function restoreStorage(next: EvenAppBridge) {
  bridge = next;
  const saved = await Promise.all(KEYS.map(key => next.getLocalStorage(key).catch(() => '')));
  KEYS.forEach((key, i) => {
    try {
      if (saved[i]) localStorage.setItem(key, saved[i]);
      else { const local = localStorage.getItem(key); if (local) mirror(key, local); }
    } catch { /* localStorage unavailable: the app runs on defaults. */ }
  });
}
// A bridge found only after boot (slow start) still receives later writes and the current values.
export function attachStorage(next: EvenAppBridge) {
  if (bridge) return;
  bridge = next;
  for (const key of KEYS) { try { const local = localStorage.getItem(key); if (local) mirror(key, local); } catch { /* Nothing to upload. */ } }
}
