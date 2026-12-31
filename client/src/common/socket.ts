import type { ClientToServer } from '@wii-cuite/shared';
import type { GameSocket, Reply } from '../net/types.ts';
import { codeFromUrl } from './links.ts';

let socket: GameSocket | null = null;

/**
 * Prépare le lien avec la partie, avant le premier affichage.
 * - Page en ligne (VITE_RELAYS défini) : le Mac fait tourner la partie dans sa
 *   page, les téléphones le joignent par des relais Internet. Aucun serveur.
 * - Sinon (développement et tests) : serveur Node par Socket.IO.
 */
export async function initSocket(side: 'tv' | 'phone'): Promise<void> {
  const relays = (import.meta.env.VITE_RELAYS as string | undefined)?.split(',').filter(Boolean);
  if (!relays) {
    socket = (await import('../net/server.ts')).serverSocket();
  } else if (side === 'phone') {
    socket = new (await import('../net/phone.ts')).PhoneSocket(relays, codeFromUrl());
  } else {
    const { HostSocket } = await import('../net/host.ts');
    // Un seul onglet fait tourner la partie : le dernier ouvert prend la main.
    let lost = () => {};
    await new Promise<void>((ready) => {
      if (!navigator.locks) return ready();
      navigator.locks.request('wii-cuite:mac', { steal: true }, () => { ready(); return new Promise<void>(() => {}); }).catch(() => lost());
    });
    const host = new HostSocket({ relays, storage: localStorage, demo: new URLSearchParams(window.location.search).has('demo') });
    lost = () => host.stop();
    socket = host;
    // L'écran commun ne se met pas en veille.
    const awake = () => { if (document.visibilityState === 'visible') { host.connect(); navigator.wakeLock?.request('screen').catch(() => {}); } };
    document.addEventListener('visibilitychange', awake);
    awake();
  }
}

export function getSocket(): GameSocket {
  if (!socket) throw new Error('initSocket() doit être appelé avant le premier affichage');
  return socket;
}

/** Envoie une intention et attend son accusé de réception. `offline` : personne n'a répondu. */
export async function call<T = object>(event: keyof ClientToServer, payload: unknown = {}): Promise<({ ok: true } & T) | { ok: false; error: string; offline?: boolean }> {
  return await getSocket().request(event, payload) as Reply as never;
}

export function newActionId(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
