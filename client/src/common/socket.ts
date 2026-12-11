import { io, type Socket } from 'socket.io-client';
import type { ClientToServer, ServerToClient } from '@wii-cuite/shared';

export type GameSocket = Socket<ServerToClient, ClientToServer>;

let socket: GameSocket | null = null;

export function getSocket(): GameSocket {
  socket ??= io({ transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 });
  return socket;
}

/** Envoie une intention au serveur et attend son accusé de réception. */
export async function call<T = object>(event: keyof ClientToServer, payload: unknown = {}): Promise<({ ok: true } & T) | { ok: false; error: string }> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return await (getSocket().timeout(8000) as any).emitWithAck(event, payload);
  } catch {
    return { ok: false, error: 'Le serveur ne répond pas. Vérifie la connexion.' };
  }
}

export function newActionId(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
