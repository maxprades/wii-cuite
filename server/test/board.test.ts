import { describe, expect, it } from 'vitest';
import { BOARD, DEFAULT_TIMING } from '@wii-cuite/shared';
import { Room } from '../src/room.ts';
import { scriptedRng } from './helpers.ts';

/** Salle de 2 joueurs arrivée sur le plateau, horloge manuelle. */
function onBoard(dice: number[]) {
  let now = 1_000_000;
  const rng = scriptedRng([5, 2, ...dice]); // ordre : A fait 5, B fait 2
  const room = new Room('ABCD', rng, { clock: () => now });
  const a = room.join('Alice', 'petit-patron');
  const b = room.join('Bob', 'humain-grenouille');
  [a, b].forEach((p) => room.setReady(p.id, true));
  room.start('start-0001');
  room.roll(a.id, 'order-a-01', 1);
  room.roll(b.id, 'order-b-01', 1);
  expect(room.phase).toBe('order-done');
  const advanceTo = (t: number) => { now = t; room.tick(now); };
  const flush = () => { while (room.nextDeadline() !== null) advanceTo(room.nextDeadline()!); };
  advanceTo(room.nextDeadline()!);
  expect(room.phase).toBe('board');
  advanceTo(room.nextDeadline()!); // fin de l'intro
  return { room, a: a.id, b: b.id, advanceTo, flush, now: () => now };
}

describe('plateau côté serveur', () => {
  it('passe de l’ordre de passage à l’île, puis au dé du premier joueur', () => {
    const { room, a } = onBoard([]);
    const v = room.publicView();
    expect(v.board?.step).toBe('roll');
    expect(v.board?.order[v.board.current]).toBe(a);
    expect(Object.values(v.board!.pawns).every((p) => p.tile === BOARD.start)).toBe(true);
  });

  it('fixe le dé une seule fois : double appui, autre identifiant, reconnexion', () => {
    const { room, a, b } = onBoard([3, 6]);
    expect(room.boardRoll(a, 'roll-a-001', 1)).toBe(3);
    expect(room.boardRoll(a, 'roll-a-001', 1)).toBe(3);
    expect(room.boardRoll(a, 'roll-a-002', 1)).toBe(3);
    expect(room.board!.pawns[a]!.tile).toBe(3);
    expect(() => room.boardRoll(b, 'roll-b-001', 1)).toThrow(/pas ton tour|Aucun lancer/);
  });

  it('un choix tardif ou répété ne rejoue rien', () => {
    const F1 = BOARD.forks[0]!;
    // A fait 6 (case 6), B fait 1, puis A fait 4 : arrêt à la bifurcation (case 8) avec 2 déplacements restants.
    const { room, a, b, flush } = onBoard([6, 1, 4]);
    // Pas de case mystère sur le trajet : leur tirage dépend du nombre de cases ordinaires de la carte.
    room.board!.hidden = { spots: [], recent: [] };
    room.boardRoll(a, 'roll-a-001', 1);
    flush();
    room.boardRoll(b, 'roll-b-001', 2);
    flush();
    room.boardRoll(a, 'roll-a-002', 3);
    flush();
    expect(room.board!.step).toBe('fork');
    expect(room.board!.pawns[a]!.tile).toBe(F1.at);
    expect(room.board!.remaining).toBe(2);
    expect(room.boardChoose(a, 'choose-a-1', 3, 1)).toBe(1);
    // Double appui, puis appui sur l'autre bouton : le premier choix reste.
    expect(room.boardChoose(a, 'choose-a-1', 3, 1)).toBe(1);
    expect(room.boardChoose(a, 'choose-a-2', 3, 0)).toBe(1);
    expect(room.board!.pawns[a]!.tile).toBe(F1.paths[1][1]);
    flush();
    expect(() => room.boardChoose(a, 'choose-a-3', 3, 0)).toThrow();
    expect(room.board!.order[room.board!.current]).toBe(b);
  });

  it('la projection publique expose positions et animation, sans historique privé ni jeton', () => {
    const { room, a } = onBoard([4]);
    room.boardRoll(a, 'roll-a-001', 1);
    const v = room.publicView();
    expect(v.board?.anim?.path).toEqual([0, 1, 2, 3, 4]);
    expect(v.board?.anim?.start).toBe(v.serverNow + DEFAULT_TIMING.diceMs);
    expect(JSON.stringify(v)).not.toMatch(/trail|token/);
  });
});
