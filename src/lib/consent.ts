import { useSyncExternalStore } from 'react';

/**
 * Согласие на необязательную аналитику. Хранится только на устройстве.
 * null — пользователь ещё не выбрал: аналитика не запускается.
 */
export type ConsentValue = 'granted' | 'denied';

const KEY = 'washflow:consent';
const listeners = new Set<() => void>();
let cached: ConsentValue | null | undefined;

function read(): ConsentValue | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { analytics?: boolean };
    return v.analytics === true ? 'granted' : v.analytics === false ? 'denied' : null;
  } catch {
    return null;
  }
}

export function getConsent(): ConsentValue | null {
  if (cached === undefined) cached = read();
  return cached;
}

export function setConsent(value: ConsentValue) {
  cached = value;
  try {
    localStorage.setItem(KEY, JSON.stringify({ analytics: value === 'granted', at: new Date().toISOString(), v: 1 }));
  } catch {
    /* приватный режим — выбор действует до закрытия */
  }
  listeners.forEach((l) => l());
}

export function __resetConsentForTests() {
  cached = undefined;
}

function subscribe(callback: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === KEY || event.key === null) {
      cached = read();
      callback();
    }
  }
  listeners.add(callback);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', onStorage);
  };
}

export function useConsent(): ConsentValue | null {
  return useSyncExternalStore(subscribe, getConsent, () => null);
}
