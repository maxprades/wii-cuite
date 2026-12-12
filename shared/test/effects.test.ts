import { describe, expect, it } from 'vitest';
import {
  BOARD, TIERS, TRAPS, advance, startPawn, startBoard, boardTick, boardEffectAct, boardEffectSkip, boardRoll,
  makeCalc, judgeDefi, dieOutcome, ROULETTE_SEGMENTS, DEFAULT_TIMING, REFLEX_MAX_MS, newBoardOut,
  type BoardState, type Dice, type Pawn, type TileKind,
} from '../src/index.ts';

const T = DEFAULT_TIMING;
const tier = (id: number) => TIERS.findIndex((t) => t.zone === BOARD.tiles[id]!.zone);

/** Pion arrivé sur une case par un chemin donné (0 = prudent, 1 = risqué). */
function pawnAt(tile: number, via: 0 | 1 = 1): Pawn {
  let p = startPawn();
  let guard = 0;
  while (p.tile !== tile && guard++ < 500) {
    const r = advance(p, 1, via);
    p = r.kind === 'fork' ? advance(r.pawn, 1, via).pawn : r.pawn;
  }
  if (p.tile !== tile) throw new Error(`case ${tile} introuvable`);
  return p;
}

/** Aléatoire scripté : chaque appel prend la valeur suivante (ramenée dans l'intervalle). */
function dice(values: number[]): Dice {
  const q = [...values];
  return { int: (min, max) => { const v = q.length ? q.shift()! : min; return Math.min(max - 1, Math.max(min, v)); } };
}

/** Plateau à 3 joueurs (a, b, c), le joueur a vient de s'arrêter sur `tile`. */
function landedOn(tile: number, players = ['a', 'b', 'c']): BoardState {
  const s = startBoard(players, 0, T);
  s.step = 'landed';
  s.deadline = 1000;
  s.pawns.a = pawnAt(tile);
  s.landed = { tile, kind: BOARD.tiles[tile]!.kind, bounced: 0 };
  s.hidden = { spots: [], recent: [] }; // pas de mystère caché dans ces tests
  return s;
}

const firstOf = (kind: TileKind) => BOARD.tiles.find((t) => t.kind === kind)!.id;

describe('pièges', () => {
  it('chaque case Piège a un piège, et les trois sortes existent', () => {
    const pieges = BOARD.tiles.filter((t) => t.kind === 'piege');
    expect(TRAPS.size).toBe(pieges.length);
    expect(new Set([...TRAPS.values()].map((t) => t.kind))).toEqual(new Set(['recul', 'chute', 'retour']));
  });

  it('recule, tombe ou revient à la bifurcation sur le chemin réellement emprunté', () => {
    for (const [id, trap] of TRAPS) {
      const s = landedOn(id);
      boardTick(s, 1000, T);
      const to = s.pawns.a!.tile;
      expect(s.effect?.trap?.to).toBe(to);
      // L'historique reste un préfixe de l'ancien : l'arrivée exacte reste déterministe.
      expect(pawnAt(id).trail.slice(0, s.pawns.a!.trail.length)).toEqual(s.pawns.a!.trail);
      if (trap.kind === 'recul') expect(pawnAt(id).trail.length - s.pawns.a!.trail.length).toBe(trap.n);
      if (trap.kind === 'retour') expect(BOARD.forks.some((f) => f.at === to)).toBe(true);
      if (trap.kind === 'chute') {
        expect(tier(to)).toBe(tier(id) - 1);
        expect(BOARD.tiles[to]!.deck).not.toBe('escalier');
        expect(s.anim?.style).toBe('fall');
      }
    }
  });

  it('ne résout jamais la case où le piège fait atterrir : aucune boucle (critère 9)', () => {
    for (const id of TRAPS.keys()) {
      const s = landedOn(id);
      const out = newBoardOut();
      boardTick(s, 1000, T, dice([]), out);
      expect(s.step).toBe('effect');
      boardTick(s, s.deadline!, T, dice([]), out);
      expect(s.step).toBe('roll');
      expect(s.current).toBe(1);
      expect(s.effect).toBeNull();
      expect(out.awards).toEqual([]);
      // Un second passage ne rejoue rien.
      expect(boardTick(s, s.turn * 1e6, T)).toBe(false);
    }
  });

  it('après un retour à la bifurcation, le joueur choisit au tour suivant avec son nouveau dé', () => {
    const [id] = [...TRAPS].find(([, t]) => t.kind === 'retour')!;
    const s = landedOn(id, ['a']);
    boardTick(s, 1000, T);
    boardTick(s, s.deadline!, T);
    boardRoll(s, 'a', s.turn, 3, s.deadline ?? 50_000, T);
    expect(s.then).toBe('fork');
    expect(s.remaining).toBe(3);
  });
});

describe('défis solo', () => {
  it('le calcul mental propose quatre réponses distinctes dont la bonne', () => {
    for (let seed = 0; seed < 200; seed++) {
      const r = makeCalc(dice([seed % 3, 10 + seed, 7 + (seed % 9), seed % 4, seed % 2, seed % 3, 1, 0, 2, 1, 0]));
      expect(new Set(r.choices).size).toBe(4);
      const expr = r.text.replace('×', '*').replace('−', '-');
      expect(Number(r.choices[r.correct])).toBe(Function(`return ${expr}`)());
    }
  });

  it('réussite = rien ; échec = 2 ; l’échec ne fait pas reculer', () => {
    const tile = firstOf('defi');
    for (const ok of [true, false]) {
      const s = landedOn(tile);
      const rng = dice([1]); // calcul
      boardTick(s, 1000, T, rng);
      expect(s.effect?.defi?.game).toBe('calcul');
      expect(s.effect?.defi?.choices).toHaveLength(4);
      boardTick(s, s.deadline!, T, rng);
      expect(s.effect?.phase).toBe('play');
      const correct = s.secret!.correct!;
      const out = newBoardOut();
      boardEffectAct(s, 'a', s.turn, { type: 'answer', answer: { choice: ok ? correct : (correct + 1) % 4 } }, s.deadline! - 100, T, rng, out);
      expect(s.effect?.result?.success).toBe(ok);
      expect(out.awards.flatMap((x) => x.list)).toEqual(ok ? [] : [expect.objectContaining({ playerId: 'a', points: 2, from: null })]);
      expect(s.pawns.a!.tile).toBe(tile);
    }
  });

  it('le temps écoulé compte comme un échec ; Passer ne donne rien', () => {
    const tile = firstOf('defi');
    const s = landedOn(tile);
    boardTick(s, 1000, T, dice([3])); // question
    expect(s.effect?.defi?.game).toBe('question');
    boardTick(s, s.deadline!, T);
    const out = newBoardOut();
    boardTick(s, s.deadline!, T, dice([]), out);
    expect(s.effect?.result).toMatchObject({ success: false, given: null });
    expect(out.awards[0]!.list[0]!.points).toBe(2);

    const s2 = landedOn(tile);
    boardTick(s2, 1000, T, dice([3]));
    const out2 = newBoardOut();
    boardEffectSkip(s2, 2000, T, dice([]), out2);
    expect(s2.effect?.result?.skipped).toBe(true);
    expect(out2.awards).toEqual([]);
  });

  it('mémoire : la suite est visible pendant la mémorisation puis cachée pendant la réponse', () => {
    const s = landedOn(firstOf('defi'));
    const rng = dice([2, 0, 1, 2, 3, 1]);
    boardTick(s, 1000, T, rng);
    expect(s.effect?.defi?.sequence).toBeUndefined();
    boardTick(s, s.deadline!, T, rng);
    expect(s.effect?.phase).toBe('memo');
    expect(s.effect?.defi?.sequence).toEqual([0, 1, 2, 3, 1]);
    boardTick(s, s.deadline!, T, rng);
    expect(s.effect?.phase).toBe('play');
    expect(s.effect?.defi?.sequence).toBeUndefined();
    boardEffectAct(s, 'a', s.turn, { type: 'answer', answer: { sequence: [0, 1, 2, 3, 1] } }, s.deadline! - 1, T, rng, newBoardOut());
    expect(s.effect?.result?.success).toBe(true);
  });

  it('réflexe : faux départ, bon réflexe et réflexe trop lent', () => {
    const pub = { game: 'reflexe' as const, instruction: '' };
    const secret = { goAt: 10_000 };
    expect(judgeDefi(pub, secret, { early: true }, 9000).success).toBe(false);
    expect(judgeDefi(pub, secret, { reactionMs: 300 }, 9000).given).toBe('faux départ');
    expect(judgeDefi(pub, secret, { reactionMs: 40 }, 10_100).success).toBe(false);
    expect(judgeDefi(pub, secret, { reactionMs: 320 }, 10_400).success).toBe(true);
    expect(judgeDefi(pub, secret, { reactionMs: REFLEX_MAX_MS + 1 }, 11_000).success).toBe(false);
  });
});

describe('hasard et cartes', () => {
  it('dé du destin et roulette : prendre, rien ou distribuer', () => {
    expect([1, 2, 3, 4, 5, 6].map((v) => dieOutcome(v).mode)).toEqual(['take', 'take', 'none', 'none', 'give', 'give']);
    expect(ROULETTE_SEGMENTS).toHaveLength(6);
    expect(new Set(ROULETTE_SEGMENTS.map((o) => o.mode))).toEqual(new Set(['take', 'give', 'none']));
  });

  it('distribuer demande un destinataire à 3 joueurs, et refuse de se choisir soi-même', () => {
    const s = landedOn(firstOf('hasard'));
    const rng = dice([0, 6]); // dé du destin, puis 6
    boardTick(s, 1000, T, rng);
    expect(s.effect?.hasard?.game).toBe('de');
    expect(s.deadline).toBeNull();
    boardEffectAct(s, 'a', s.turn, { type: 'go' }, 2000, T, rng, newBoardOut());
    expect(s.effect?.hasard?.value).toBe(6);
    boardTick(s, s.deadline!, T, rng);
    expect(s.effect?.phase).toBe('give');
    expect(() => boardEffectAct(s, 'a', s.turn, { type: 'give', to: 'a' }, 9000, T, rng, newBoardOut())).toThrow();
    const out = newBoardOut();
    boardEffectAct(s, 'a', s.turn, { type: 'give', to: 'c' }, 9000, T, rng, out);
    expect(out.awards[0]!.list).toEqual([expect.objectContaining({ playerId: 'c', points: 2, from: 'a' })]);
    expect(s.effect?.phase).toBe('result');
  });

  it('à 2 joueurs, la distribution va directement à l’autre', () => {
    const s = landedOn(firstOf('hasard'), ['a', 'b']);
    const rng = dice([1]); // enveloppes
    boardTick(s, 1000, T, rng);
    s.secret = { envelopeGive: 1 };
    boardEffectAct(s, 'a', s.turn, { type: 'pick', value: 1 }, 2000, T, rng, newBoardOut());
    expect(s.effect?.hasard?.envelopes?.map((e) => e.mode)).toEqual(['take', 'give']);
    const out = newBoardOut();
    boardTick(s, s.deadline!, T, rng, out);
    expect(out.awards[0]!.list[0]).toMatchObject({ playerId: 'b', from: 'a' });
  });

  it('une seule action de hasard par case : un second lancer est refusé', () => {
    const s = landedOn(firstOf('hasard'));
    const rng = dice([2, 3]); // roulette
    boardTick(s, 1000, T, rng);
    boardEffectAct(s, 'a', s.turn, { type: 'go' }, 2000, T, rng, newBoardOut());
    expect(() => boardEffectAct(s, 'a', s.turn, { type: 'go' }, 2100, T, rng, newBoardOut())).toThrow();
    expect(() => boardEffectAct(s, 'b', s.turn, { type: 'go' }, 2100, T, rng, newBoardOut())).toThrow(/pas ton tour/);
  });

  it('une carte Attribution fait prendre après sa lecture', () => {
    const s = landedOn(firstOf('attribution'));
    boardTick(s, 1000, T, dice([0])); // Coup de soleil : prendre 2
    expect(s.effect).toMatchObject({ kind: 'attribution', phase: 'show', outcome: { mode: 'take', amount: 2 } });
    const out = newBoardOut();
    boardTick(s, s.deadline!, T, dice([]), out);
    expect(out.awards[0]!.list[0]).toMatchObject({ playerId: 'a', points: 2 });
  });
});
