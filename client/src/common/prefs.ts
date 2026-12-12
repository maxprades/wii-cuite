/**
 * Préférences locales du Mac (télévision) : volume et animations réduites.
 * Stockées dans le navigateur ; elles n'affectent ni les règles ni les téléphones.
 */
const KEY = 'wii-cuite:prefs';
export interface Prefs { volume: number; reduceMotion: boolean; highContrast: boolean }

const systemReduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function load(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Prefs> | null;
    return { volume: p?.volume ?? 0.6, reduceMotion: p?.reduceMotion ?? systemReduce, highContrast: p?.highContrast ?? false };
  } catch { return { volume: 0.6, reduceMotion: systemReduce, highContrast: false }; }
}

export let prefs: Prefs = typeof window !== 'undefined' ? load() : { volume: 0.6, reduceMotion: false, highContrast: false };
const listeners = new Set<() => void>();

function apply() {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('reduce-motion', prefs.reduceMotion);
  document.documentElement.classList.toggle('high-contrast', prefs.highContrast);
}
apply();

export function setPrefs(change: Partial<Prefs>) {
  prefs = { ...prefs, ...change };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* navigation privée */ }
  apply();
  for (const l of listeners) l();
}
export function onPrefs(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
