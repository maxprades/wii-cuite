import { describe, expect, it } from 'vitest';
import { Room, RoomRegistry } from '../src/room.ts';
import { scriptedRng } from './helpers.ts';
import { AVATARS, MAX_PLAYERS } from '@wii-cuite/shared';

const AV = ['petit-patron', 'humain-grenouille', 'pigeon-boxeur', 'chat-agent-secret', 'loutre-championne', 'mouton-pdg', 'requin-timide'];

function lobby(n: number, dice: number[] = []) {
  const rng = scriptedRng(dice);
  const room = new Room('ABCD', rng);
  const players = Array.from({ length: n }, (_, i) => room.join(`Joueur ${i + 1}`, AV[i]!));
  return { room, players, rng };
}

describe('salle', () => {
  it('accepte 15 joueurs et refuse le seizième', () => {
    expect(MAX_PLAYERS).toBe(15);
    const room = new Room('ABCD', scriptedRng([]));
    for (let i = 0; i < 15; i++) room.join(`Joueur ${i + 1}`, AVATARS[i]!.id);
    expect(() => room.join('Seizième', AVATARS[15]!.id)).toThrow(/complète \(15/);
  });

  it('refuse un pseudo ou un avatar déjà pris', () => {
    const { room } = lobby(2);
    expect(() => room.join('joueur 1', 'requin-timide')).toThrow(/pseudo/);
    expect(() => room.join('Nouveau', AV[0]!)).toThrow(/avatar/);
  });

  it('ne lance pas à 1 joueur ni tant que quelqu’un n’est pas prêt', () => {
    const solo = lobby(1);
    solo.room.setReady(solo.players[0]!.id, true);
    expect(solo.room.canStart().ok).toBe(false);
    const { room, players } = lobby(3);
    players.slice(0, 2).forEach((p) => room.setReady(p.id, true));
    expect(room.canStart()).toEqual({ ok: false, reason: 'En attente de : Joueur 3' });
    room.setReady(players[2]!.id, true);
    expect(room.canStart().ok).toBe(true);
  });

  it('refuse les nouveaux venus après le lancement', () => {
    const { room, players } = lobby(2);
    players.forEach((p) => room.setReady(p.id, true));
    room.start('action-start-1');
    expect(() => room.join('Retard', AV[5]!)).toThrow(/déjà commencé/);
    expect(room.byToken(players[0]!.token)?.id).toBe(players[0]!.id);
  });

  it('un lancement répété avec le même identifiant d’action est sans effet', () => {
    const { room, players } = lobby(2);
    players.forEach((p) => room.setReady(p.id, true));
    room.start('action-start-1');
    const v = room.version;
    room.start('action-start-1');
    expect(room.version).toBe(v);
  });

  it('le serveur fixe chaque dé une seule fois, même après un double appui', () => {
    const { room, players } = lobby(3, [4, 6, 4, 2, 5]);
    players.forEach((p) => room.setReady(p.id, true));
    room.start('action-start-1');
    const [a, b, c] = players.map((p) => p.id) as [string, string, string];
    expect(room.roll(a, 'roll-a-0001', 1)).toBe(4);
    expect(room.roll(a, 'roll-a-0001', 1)).toBe(4);
    expect(room.roll(a, 'roll-a-0002', 1)).toBe(4); // autre appui, même manche : même valeur
    expect(room.roll(b, 'roll-b-0001', 1)).toBe(6);
    expect(room.roll(c, 'roll-c-0001', 1)).toBe(4);
    // a et c à égalité sur 4 : ils relancent en manche 2, b est déjà premier.
    expect(() => room.roll(b, 'roll-b-0002', 2)).toThrow(/pas à toi/);
    expect(room.roll(a, 'roll-a-0003', 2)).toBe(2);
    expect(room.roll(c, 'roll-c-0002', 2)).toBe(5);
    expect(room.phase).toBe('order-done');
    expect(room.publicView().order?.result).toEqual([b, c, a]);
  });

  it('la projection publique ne contient aucun jeton', () => {
    const { room } = lobby(2);
    expect(JSON.stringify(room.publicView())).not.toMatch(/tok-|hostToken|token/);
  });
});

describe('registre des salles', () => {
  it('génère des codes distincts et expire une salle en attente inactive', () => {
    const reg = new RoomRegistry(scriptedRng([]));
    const r1 = reg.create();
    const r2 = reg.create();
    expect(r1.code).not.toBe(r2.code);
    expect(r1.code).toMatch(/^[A-Z]{4}$/);
    r1.lastActivity = Date.now() - 3 * 3600_000;
    reg.sweep();
    expect(reg.get(r1.code)).toBeUndefined();
    expect(reg.get(r2.code)).toBeDefined();
  });
});
