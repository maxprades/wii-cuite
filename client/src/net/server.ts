import { io } from 'socket.io-client';
import type { GameSocket, Reply } from './types.ts';

/** Serveur Node local par Socket.IO : développement et tests automatiques seulement. */
export function serverSocket(): GameSocket {
  const s = io({ transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 });
  return {
    get connected() { return s.connected; },
    on: (event, fn) => { s.on(event as string, fn as never); },
    off: (event, fn) => { s.off(event as string, fn as never); },
    connect: () => { s.connect(); },
    request: async (event, payload) => {
      try { return await s.timeout(8000).emitWithAck(event, payload) as Reply; }
      catch { return { ok: false, offline: true, error: 'Le serveur ne répond pas. Vérifie la connexion.' }; }
    },
  };
}
