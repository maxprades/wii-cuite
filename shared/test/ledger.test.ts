import { describe, expect, it } from 'vitest';
import { award, emptyLedger, pendingSheets, resolveSheet, type Award, type GameSettings } from '../src/engine/ledger.ts';

const drinks: GameSettings = { drinkMode: 'drinks', cap: 10 };
let n = 0;
const id = () => `s${n++}`;
const ev = (playerId: string, points: number, reason = 'test'): Award => ({ playerId, points, origin: { kind: 'event', label: 'Test' }, reason });

describe('fiches et points (section 7)', () => {
  it('une fiche par attribution, jamais fusionnées, et points toujours comptés', () => {
    const l = emptyLedger(['a', 'b']);
    const made = award(l, drinks, 'r1', [ev('a', 2), ev('a', 3), ev('b', 1)], 0, id);
    expect(made.map((s) => [s.playerId, s.amount])).toEqual([['a', 2], ['a', 3], ['b', 1]]);
    expect(l.points).toEqual({ a: 5, b: 1 });
  });

  it('plafond de 10 par personne et par résolution, points conservés (critère 33)', () => {
    const l = emptyLedger(['a']);
    const made = award(l, drinks, 'roulette', [ev('a', 108)], 0, id);
    expect(made).toHaveLength(1);
    expect(made[0]!.amount).toBe(10);
    expect(l.points.a).toBe(108);
  });

  it('le plafond couvre plusieurs appels d’une même résolution, pas les suivantes (critère 29)', () => {
    const l = emptyLedger(['a']);
    award(l, drinks, 'autoroute:visite1', [ev('a', 4)], 0, id);
    award(l, drinks, 'autoroute:visite1', [ev('a', 4)], 1, id);
    const third = award(l, drinks, 'autoroute:visite1', [ev('a', 4)], 2, id);
    const fourth = award(l, drinks, 'autoroute:visite1', [ev('a', 4)], 3, id);
    expect(third[0]!.amount).toBe(2);
    expect(fourth).toHaveLength(0);
    expect(l.points.a).toBe(16);
    expect(award(l, drinks, 'autoroute:visite2', [ev('a', 4)], 4, id)[0]!.amount).toBe(4);
  });

  it('le plafond peut être réduit, jamais dépassé', () => {
    const l = emptyLedger(['a']);
    expect(award(l, { drinkMode: 'drinks', cap: 3 }, 'r', [ev('a', 5)], 0, id)[0]!.amount).toBe(3);
    expect(award(l, { drinkMode: 'drinks', cap: 50 }, 'r2', [ev('a', 50)], 0, id)[0]!.amount).toBe(10);
  });

  it('mode points seuls : aucune fiche, seulement des points', () => {
    const l = emptyLedger(['a']);
    expect(award(l, { drinkMode: 'points', cap: 10 }, 'r', [ev('a', 7)], 0, id)).toEqual([]);
    expect(l.points.a).toBe(7);
    expect(pendingSheets(l)).toEqual([]);
  });

  it('fiches traitées une à une ; Valider et Passer ne touchent pas aux points (critères 36, 37)', () => {
    const l = emptyLedger(['a']);
    const [s1, s2] = award(l, drinks, 'r', [ev('a', 2), ev('a', 1)], 0, id);
    expect(() => resolveSheet(l, s2!.id, 'validated', 1, 'player', 'a')).toThrow(/précédente/);
    const pts = { ...l.points };
    resolveSheet(l, s1!.id, 'skipped', 1, 'player', 'a');
    resolveSheet(l, s2!.id, 'validated', 2, 'player', 'a');
    expect(l.points).toEqual(pts);
    expect(pendingSheets(l)).toEqual([]);
  });

  it('régler deux fois la même fiche ne change rien ; la fiche d’un autre est refusée (critère 39)', () => {
    const l = emptyLedger(['a', 'b']);
    const [s] = award(l, drinks, 'r', [ev('a', 2)], 0, id);
    expect(() => resolveSheet(l, s!.id, 'validated', 1, 'player', 'b')).toThrow(/appartient/);
    resolveSheet(l, s!.id, 'validated', 1, 'player', 'a');
    const again = resolveSheet(l, s!.id, 'skipped', 2, 'player', 'a');
    expect(again.status).toBe('validated');
    expect(again.resolvedAt).toBe(1);
  });
});
