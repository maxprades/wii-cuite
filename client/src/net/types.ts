import type { ServerToClient } from '@wii-cuite/shared';

export interface SocketEvents extends ServerToClient {
  connect: () => void;
  disconnect: () => void;
  /** Le jeu vient d'être ouvert dans un autre onglet du Mac : celui-ci s'arrête. */
  taken: () => void;
}

export type Reply = { ok: boolean; error?: string; offline?: boolean } & Record<string, unknown>;

/** Lien avec l'autorité de la partie, quel que soit le transport. */
export interface GameSocket {
  readonly connected: boolean;
  on<K extends keyof SocketEvents>(event: K, fn: SocketEvents[K]): void;
  off<K extends keyof SocketEvents>(event: K, fn: SocketEvents[K]): void;
  /** Retente tout de suite (réveil du téléphone). */
  connect(): void;
  request(event: string, payload: unknown): Promise<Reply>;
}

export class Emitter {
  private subs = new Map<string, Set<(p: never) => void>>();
  on<K extends keyof SocketEvents>(event: K, fn: SocketEvents[K]) {
    if (!this.subs.has(event)) this.subs.set(event, new Set());
    this.subs.get(event)!.add(fn as (p: never) => void);
  }
  off<K extends keyof SocketEvents>(event: K, fn: SocketEvents[K]) { this.subs.get(event)?.delete(fn as (p: never) => void); }
  protected fire(event: string, payload?: unknown) { for (const fn of [...(this.subs.get(event) ?? [])]) fn(payload as never); }
}

/** Rythme des signes de vie d'un téléphone, et silence au bout duquel l'autre est jugé parti. */
export const BEAT_MS = 3000;
export const SILENCE_MS = 13_000;
