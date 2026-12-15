import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

// Tiny store so any component can show "update available" without prop drilling.
type State = { needRefresh: boolean; checking: boolean; lastChecked: string | null; offlineReady: boolean };
let state: State = { needRefresh: false, checking: false, lastChecked: null, offlineReady: false };
const subs = new Set<() => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

let reg: ServiceWorkerRegistration | undefined;
let updateSW: ((reload?: boolean) => Promise<void>) | undefined;

export function startUpdater(): void {
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() { set({ needRefresh: true }); },
    onOfflineReady() { set({ offlineReady: true }); },
    onRegisteredSW(_url, r) { reg = r; },
  });
  // Look for a new version when the app is opened/returned to, when internet comes back, and every hour.
  const check = () => { void checkForUpdate(true); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  window.addEventListener('online', check);
  setInterval(check, 60 * 60 * 1000);
}

/** Returns true when a newer version has been found (it then waits for the ME to tap Update). */
export async function checkForUpdate(silent = false): Promise<boolean> {
  if (!reg || !navigator.onLine) return state.needRefresh;
  if (!silent) set({ checking: true });
  try { await reg.update(); } catch { /* offline or blocked – try again later */ }
  set({ checking: false, lastChecked: new Date().toISOString() });
  return state.needRefresh;
}

export const applyUpdate = () => updateSW?.(true);

export function useUpdater() {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => state);
}

export const APP_VERSION = __APP_VERSION__;
export const BUILD_TIME = __BUILD_TIME__;
