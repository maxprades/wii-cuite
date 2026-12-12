import { describe, expect, it } from 'vitest';
import {
  BOARD, DEFAULT_TIMING, NORMAL_TILES, MYSTERY_SPOTS, advance, boardEffectAct, boardEffectSkip, boardTick, guessOk, moveMystery, newBoardOut,
  pawnOn, placeMysteries, startBoard, type BoardState, type Dice, type MysteryType,
} from '../src/index.ts';

const T = DEFAULT_TIMING;
const seeded = (seed: number): Dice => {
  let a = seed >>> 0;
  return {
    int: (min, max) => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return min + Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * (max - min));
    },
  };
};
function dice(values: number[], online?: (id: string) => boolean): Dice {
  const q = [...values];
  return { int: (min, max) => { const v = q.length ? q.shift()! : min; return Math.min(max - 1, Math.max(min, v)); }, online };
}

const tileOf = (kind: string) => BOARD.tiles.find((t) => t.kind === kind)!.id;

/** Le joueur a vient de s'arrêter sur `tile` (3 joueurs a, b, c). */
function landed(tile: number, hidden: number[] = []): BoardState {
  const s = startBoard(['a', 'b', 'c'], 0, T);
  s.step = 'landed';
  s.deadline = 1000;
  s.pawns.a = (() => { try { return pawnOn(tile, 1); } catch { return pawnOn(tile, 0); } })();
  s.landed = { tile, kind: BOARD.tiles[tile]!.kind, bounced: 0 };
  s.hidden = { spots: hidden, recent: [] };
  return s;
}

describe('Autoroute', () => {
  it('égalité = étape réussie, quel que soit le choix', () => {
    const seven = { rank: 7, suit: 0 as const }, seven2 = { rank: 7, suit: 2 as const };
    expect(guessOk(seven, seven2, 'plus')).toBe(true);
    expect(guessOk(seven, seven2, 'moins')).toBe(true);
    expect(guessOk(seven, { rank: 14, suit: 1 }, 'plus')).toBe(true);
    expect(guessOk(seven, { rank: 2, suit: 1 }, 'plus')).toBe(false);
  });

  /** Joue une autoroute en imposant les cartes tirées. */
  function play(cards: number[], guesses: ('plus' | 'moins')[]) {
    const s = landed(tileOf('autoroute'));
    boardTick(s, 1000, T, dice([]));
    expect(s.effect?.kind).toBe('autoroute');
    // Paquet imposé : la première carte est déjà tirée, on remplace la série.
    s.effect!.autoroute!.cards = [{ rank: cards[0]!, suit: 0 }];
    s.secret!.deck = cards.slice(1).reverse().map((rank) => ({ rank, suit: 1 as const }));
    const out = newBoardOut();
    let now = 2000;
    for (const g of guesses) {
      boardEffectAct(s, 'a', s.turn, { type: 'guess', value: g }, now, T, dice([]), out);
      now = s.deadline!;
      boardTick(s, now, T, dice([]), out);
    }
    return { s, out };
  }

  it('première carte visible, quatre prédictions à réussir (critère 26)', () => {
    const { s, out } = play([5, 9, 3, 3, 12], ['plus', 'moins', 'plus', 'plus']);
    expect(s.effect!.phase).toBe('result');
    expect(s.effect!.result!.success).toBe(true);
    expect(out.awards).toEqual([]);
  });

  it('7 puis 7 valide l’étape pour Plus comme pour Moins (critère 27)', () => {
    for (const g of ['plus', 'moins'] as const) {
      const { s } = play([7, 7], [g]);
      expect(s.effect!.autoroute!.cards).toHaveLength(2);
      expect(s.effect!.autoroute!.last!.ok).toBe(true);
      expect(s.effect!.phase).toBe('play');
    }
  });

  it('erreur à la troisième carte : 3, puis nouvelle autoroute (critère 28)', () => {
    const { s, out } = play([5, 9, 13, 4], ['plus', 'moins']);
    expect(out.awards[0]!.list[0]).toMatchObject({ playerId: 'a', points: 3 });
    expect(s.effect!.autoroute!.attempt).toBe(2);
    expect(s.effect!.autoroute!.cards).toHaveLength(1);
    expect(s.effect!.autoroute!.cards[0]!.rank).toBe(4);
    expect(s.effect!.phase).toBe('play');
  });

  it('Passer termine la visite sans pénalité supplémentaire', () => {
    const { s } = play([5], []);
    const out = newBoardOut();
    boardEffectSkip(s, 5000, T, dice([]), out);
    expect(s.effect!.result!.skipped).toBe(true);
    expect(out.awards).toEqual([]);
  });
});

describe('mystères cachés', () => {
  it('se cachent seulement sur des cases ordinaires, puis se déplacent ailleurs (critère 11)', () => {
    const h = placeMysteries(seeded(3));
    expect(h.spots).toHaveLength(MYSTERY_SPOTS);
    expect(new Set(h.spots).size).toBe(MYSTERY_SPOTS);
    for (const id of h.spots) expect(BOARD.tiles[id]!.kind).toBe('normal');
    const from = h.spots[0]!;
    moveMystery(h, from, [from], seeded(4));
    expect(h.spots).not.toContain(from);
    expect(new Set(h.spots).size).toBe(MYSTERY_SPOTS);
    expect(NORMAL_TILES).toContain(h.spots[0]);
  });

  it('un mystère tous les 2 à 3 tours de joueur environ (simulation de 400 parties)', () => {
    const rng = seeded(42);
    let turns = 0, hits = 0;
    for (let g = 0; g < 400; g++) {
      const h = placeMysteries(rng);
      let p = pawnOn(BOARD.start);
      for (let k = 0; k < 40 && p.tile !== BOARD.finish; k++) {
        const r = advance(p, rng.int(1, 7), rng.int(0, 2) as 0 | 1);
        p = r.kind === 'fork' ? advance(r.pawn, r.remaining, rng.int(0, 2) as 0 | 1).pawn : r.pawn;
        turns++;
        if (h.spots.includes(p.tile)) { hits++; moveMystery(h, p.tile, [p.tile], rng); }
      }
    }
    const rate = hits / turns;
    expect(rate).toBeGreaterThan(1 / 3.2);
    expect(rate).toBeLessThan(1 / 1.8);
  });

  /** Lance un mystère imposé et passe l'introduction. */
  function mystery(type: MysteryType, online?: (id: string) => boolean) {
    const tile = NORMAL_TILES.find((id) => id > 3)!;
    const s = landed(tile, [tile]);
    boardTick(s, 1000, T, dice([]));
    expect(s.effect?.kind).toBe('mystere');
    s.effect!.mystery!.type = type;
    if (type === 'coffres') s.secret!.mys!.trapped = 1;
    boardTick(s, s.deadline!, T, dice([3, 2, 1, 0]));
    expect(s.effect!.phase).toBe('play');
    expect(s.hidden!.spots).not.toContain(tile);
    return { s, rng: dice([], online) };
  }

  it('Buzzer : les appuis avant le départ sont ignorés, le plus lent reçoit 2', () => {
    const { s, rng } = mystery('buzzer');
    const goAt = s.effect!.mystery!.goAt!;
    const out = newBoardOut();
    boardEffectAct(s, 'b', s.turn, { type: 'buzz', early: true }, goAt - 800, T, rng, out);
    expect(s.effect!.mystery!.done).toEqual([]);
    boardEffectAct(s, 'b', s.turn, { type: 'buzz', reactionMs: 250 }, goAt + 300, T, rng, out);
    boardEffectAct(s, 'a', s.turn, { type: 'buzz', reactionMs: 410 }, goAt + 450, T, rng, out);
    boardEffectAct(s, 'c', s.turn, { type: 'buzz', reactionMs: 330 }, goAt + 500, T, rng, out);
    expect(s.effect!.phase).toBe('result');
    expect(out.awards[0]!.list).toEqual([expect.objectContaining({ playerId: 'a', points: 2 })]);
    expect(s.effect!.mystery!.reveal!.star).toBe('b');
  });

  it('Buzzer : un téléphone hors ligne n’est jamais perdant d’office', () => {
    const { s, rng } = mystery('buzzer', (id) => id !== 'c');
    const goAt = s.effect!.mystery!.goAt!;
    const out = newBoardOut();
    boardEffectAct(s, 'a', s.turn, { type: 'buzz', reactionMs: 300 }, goAt + 300, T, rng, out);
    boardEffectAct(s, 'b', s.turn, { type: 'buzz', reactionMs: 500 }, goAt + 500, T, rng, out);
    expect(s.effect!.phase).toBe('result');
    expect(out.awards[0]!.list.map((x) => x.playerId)).toEqual(['b']);
  });

  it('Dés collectifs : relance du seul groupe à égalité, plus bas reçoit 2, plus haut distribue', () => {
    const { s } = mystery('des');
    const out = newBoardOut();
    // a = 3+3, b = 3+3 (égalité au plus bas), c = 6+6.
    const r = dice([3, 3, 3, 3, 6, 6]);
    for (const id of ['a', 'b', 'c']) boardEffectAct(s, id, s.turn, { type: 'roll' }, 5000, T, r, out);
    expect(s.effect!.phase).toBe('reveal');
    boardTick(s, s.deadline!, T, r, out);
    expect(s.effect!.mystery!.round).toEqual({ purpose: 'low', players: ['a', 'b'] });
    expect(() => boardEffectAct(s, 'c', s.turn, { type: 'roll' }, 9000, T, r, out)).toThrow(/relance/);
    const r2 = dice([1, 1, 2, 2]);
    boardEffectAct(s, 'a', s.turn, { type: 'roll' }, 9000, T, r2, out);
    boardEffectAct(s, 'b', s.turn, { type: 'roll' }, 9000, T, r2, out);
    boardTick(s, s.deadline!, T, r2, out);
    expect(s.effect!.mystery!.low).toBe('a');
    expect(s.effect!.mystery!.high).toBe('c');
    expect(out.awards[0]!.list[0]).toMatchObject({ playerId: 'a', points: 2 });
    expect(s.effect!.phase).toBe('give');
    expect(() => boardEffectAct(s, 'a', s.turn, { type: 'give', to: 'b' }, 9500, T, r2, out)).toThrow();
    boardEffectAct(s, 'c', s.turn, { type: 'give', to: 'b' }, 9500, T, r2, out);
    expect(out.awards[1]!.list[0]).toMatchObject({ playerId: 'b', points: 2, from: 'c' });
  });

  it('Question éclair : la plus rapide bonne réponse distribue, les erreurs reçoivent 1, les absents rien', () => {
    const { s, rng } = mystery('question');
    const good = s.secret!.mys!.correct!;
    const out = newBoardOut();
    boardEffectAct(s, 'a', s.turn, { type: 'answer', answer: { choice: good, reactionMs: 2400 } }, 6000, T, rng, out);
    boardEffectAct(s, 'b', s.turn, { type: 'answer', answer: { choice: (good + 1) % 4, reactionMs: 900 } }, 6100, T, rng, out);
    boardEffectAct(s, 'c', s.turn, { type: 'answer', answer: { choice: good, reactionMs: 1800 } }, 6200, T, rng, out);
    expect(out.awards[0]!.list).toEqual([expect.objectContaining({ playerId: 'b', points: 1 })]);
    expect(s.effect!.giver).toBe('c');
    expect(s.effect!.phase).toBe('give');
  });

  it('Calcul éclair : personne ne trouve, correction sans gagnant inventé', () => {
    const { s } = mystery('calcul');
    expect(s.effect!.mystery!.question!.choices).toHaveLength(4);
    const out = newBoardOut();
    boardTick(s, s.deadline!, T, dice([]), out);
    expect(s.effect!.phase).toBe('result');
    expect(s.effect!.mystery!.reveal!.note).toMatch(/Personne/);
    expect(out.awards).toEqual([]);
  });

  it('Trois Coffres : un seul piège commun ; même choix, même résultat (critère 34)', () => {
    const { s, rng } = mystery('coffres');
    const out = newBoardOut();
    boardEffectAct(s, 'a', s.turn, { type: 'chest', value: 1 }, 5000, T, rng, out);
    boardEffectAct(s, 'a', s.turn, { type: 'chest', value: 0 }, 5001, T, rng, out); // choix verrouillé
    boardEffectAct(s, 'b', s.turn, { type: 'chest', value: 1 }, 5100, T, rng, out);
    boardEffectAct(s, 'c', s.turn, { type: 'chest', value: 2 }, 5200, T, rng, out);
    expect(s.effect!.mystery!.reveal!.trapped).toBe(1);
    expect(out.awards[0]!.list.map((x) => [x.playerId, x.points])).toEqual([['a', 2], ['b', 2]]);
  });

  it('le coffre piégé est tiré uniformément (1 chance sur 3)', () => {
    const rng = seeded(9);
    const counts = [0, 0, 0];
    for (let i = 0; i < 3000; i++) {
      const s = landed(NORMAL_TILES[5]!, [NORMAL_TILES[5]!]);
      boardTick(s, 1000, T, rng);
      if (s.effect!.mystery!.type === 'coffres') counts[s.secret!.mys!.trapped!]!++;
    }
    const n = counts.reduce((a, b) => a + b, 0);
    expect(n).toBeGreaterThan(300);
    for (const c of counts) expect(c / n).toBeGreaterThan(0.27);
  });
});
