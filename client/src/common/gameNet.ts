import { useRef, useState } from 'react';
import type { PublicRoom } from '@wii-cuite/shared';
import { call, newActionId } from './socket.ts';

export type GamePub = NonNullable<NonNullable<PublicRoom['board']>['game']>;

/**
 * Envoi d'une action de mini-jeu. Un même point de décision (`stamp`) garde
 * le même identifiant d'action : un double appui ou un renvoi après coupure
 * ne joue jamais deux fois.
 */
export function useGameSend(room: PublicRoom) {
  const ids = useRef(new Map<string, string>());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (stamp: string, act: { type: 'give'; to: string } | { type: 'play'; act: Record<string, unknown> }) => {
    const turn = room.board!.turn;
    const key = `${turn}:${stamp}`;
    let id = ids.current.get(key);
    if (!id) { id = newActionId(); ids.current.set(key, id); }
    setBusy(true); setErr(null);
    navigator.vibrate?.(25);
    const r = await call('player:game', { actionId: id, turn, act });
    setBusy(false);
    if (!r.ok) { setErr(r.error); ids.current.delete(key); }
    return r.ok;
  };
  return { send, err, busy, setErr };
}

export const playersById = (room: PublicRoom) => new Map(room.players.map((p) => [p.id, p]));

/** Nom d'un participant, bots compris. */
export function nameOf(room: PublicRoom, id: string): string {
  const p = room.players.find((x) => x.id === id);
  if (p) return p.name;
  return BOT_LABELS[(Number(id.split(':')[1]) || 0) % BOT_LABELS.length]!;
}
const BOT_LABELS = ['Robert le Bot', 'Gisèle 3000', 'Bernard-Tron', 'Mamie Puce'];
export const BOT_AVATARS = ['crabe-commercial', 'poulet-vigile', 'requin-timide', 'manchot-danseur'];
/** Avatar d'un bot : pris parmi ceux qu'aucun humain n'a choisis. */
export function avatarOf(room: PublicRoom, id: string): string {
  const p = room.players.find((x) => x.id === id);
  if (p) return p.avatarId;
  const taken = new Set(room.players.map((x) => x.avatarId));
  const free = [...BOT_AVATARS, 'raton-comptable', 'mouton-pdg', 'tortue-pressee', 'pigeon-costard'].filter((a) => !taken.has(a));
  return free[(Number(id.split(':')[1]) || 0) % free.length]!;
}
