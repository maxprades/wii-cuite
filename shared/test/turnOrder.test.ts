import { describe, expect, it } from 'vitest';
import { applyRoll, finalOrder, pendingRollers, startTurnOrder, type TurnOrderState } from '../src/turnOrder.ts';

function roll(s: TurnOrderState, id: string, v: number) {
  const out = applyRoll(s, id, v);
  if (!out.ok) throw new Error(out.reason);
  return out;
}

describe('tirage de l’ordre de passage', () => {
  it('classe par valeurs décroissantes sans égalité', () => {
    let s = startTurnOrder(['a', 'b', 'c']);
    s = roll(s, 'a', 2).state;
    s = roll(s, 'b', 6).state;
    const out = roll(s, 'c', 4);
    expect(out.roundClosed).toBe(true);
    expect(finalOrder(out.state)).toEqual(['b', 'c', 'a']);
  });

  it('égalité partielle : seuls les ex æquo relancent, et seulement entre eux', () => {
    let s = startTurnOrder(['a', 'b', 'c', 'd']);
    s = roll(s, 'a', 5).state;
    s = roll(s, 'b', 3).state;
    s = roll(s, 'c', 5).state;
    const closed = roll(s, 'd', 1);
    expect(closed.ties).toEqual([['a', 'c']]);
    s = closed.state;
    expect(pendingRollers(s).sort()).toEqual(['a', 'c']);
    expect(applyRoll(s, 'b', 6)).toEqual({ ok: false, reason: 'not-expected' });
    s = roll(s, 'a', 2).state;
    // c fait 1 : il reste devant b car il avait 5 au premier lancer.
    s = roll(s, 'c', 1).state;
    expect(finalOrder(s)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('deux égalités distinctes se résolvent dans la même manche', () => {
    let s = startTurnOrder(['a', 'b', 'c', 'd']);
    for (const [id, v] of [['a', 6], ['b', 6], ['c', 2], ['d', 2]] as const) s = roll(s, id, v).state;
    expect(pendingRollers(s).sort()).toEqual(['a', 'b', 'c', 'd']);
    for (const [id, v] of [['a', 1], ['b', 4], ['c', 3], ['d', 5]] as const) s = roll(s, id, v).state;
    expect(finalOrder(s)).toEqual(['b', 'a', 'd', 'c']);
  });

  it('égalité totale : tout le groupe relance', () => {
    let s = startTurnOrder(['a', 'b', 'c']);
    for (const id of ['a', 'b', 'c']) s = roll(s, id, 4).state;
    expect(s.round).toBe(2);
    expect(pendingRollers(s).sort()).toEqual(['a', 'b', 'c']);
    expect(finalOrder(s)).toBeNull();
  });

  it('refuse un deuxième lancer dans la même manche et les valeurs hors 1–6', () => {
    let s = startTurnOrder(['a', 'b']);
    s = roll(s, 'a', 3).state;
    expect(applyRoll(s, 'a', 4)).toEqual({ ok: false, reason: 'already-rolled' });
    expect(applyRoll(s, 'b', 7)).toEqual({ ok: false, reason: 'bad-value' });
    expect(applyRoll(s, 'b', 0)).toEqual({ ok: false, reason: 'bad-value' });
  });
});
