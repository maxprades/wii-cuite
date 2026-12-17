import { describe, expect, it } from 'vitest';
import {
  BOARD, DISTANCE_TO_FINISH, advance, describePaths, pathRisk, riskLevel, startPawn,
  boardChoose, boardRoll, boardTick, startBoard, DEFAULT_TIMING, type Pawn,
} from '../src/index.ts';

const T = BOARD.tiles;
const F1 = BOARD.forks[0]!;

/** Pion placé sur une case, avec un historique plausible (chemin le plus court depuis le départ). */
function pawnAt(tile: number, via: 0 | 1 = 0): Pawn {
  let p = startPawn();
  let guard = 0;
  while (p.tile !== tile && guard++ < 500) {
    const r = advance(p, 1, via);
    p = r.pawn;
    if (r.kind === 'fork') p = advance(p, 1, via).pawn;
  }
  if (p.tile !== tile) throw new Error(`case ${tile} introuvable sur le chemin ${via}`);
  return p;
}

describe('carte de l’île', () => {
  it('a un départ, un sommet, et environ 60 déplacements sur le chemin le plus court', () => {
    expect(T[BOARD.start]!.kind).toBe('depart');
    expect(T[BOARD.finish]!.kind).toBe('arrivee');
    expect(T[BOARD.finish]!.next).toEqual([]);
    expect(DISTANCE_TO_FINISH[BOARD.start]).toBeGreaterThanOrEqual(55);
    expect(DISTANCE_TO_FINISH[BOARD.start]).toBeLessThanOrEqual(70);
  });

  it('traverse plage, jungle, ruines, volcan et sommet en montant', () => {
    const zones = [...new Set(T.map((t) => t.zone))];
    expect(zones).toEqual(['plage', 'jungle', 'ruines', 'volcan', 'sommet']);
    expect(T[BOARD.finish]!.pos[1]).toBeGreaterThan(T[BOARD.start]!.pos[1] + 10);
  });

  it('a des bifurcations à exactement deux choix, qui se rejoignent', () => {
    expect(BOARD.forks.length).toBeGreaterThanOrEqual(3);
    for (const t of T) expect(t.next.length).toBeLessThanOrEqual(2);
    for (const f of BOARD.forks) {
      expect(T[f.at]!.next).toHaveLength(2);
      expect(T[f.merge]!.prev).toHaveLength(2);
      for (const path of f.paths) {
        expect(T[f.at]!.next).toContain(path[0]);
        expect(T[path[path.length - 1]!]!.next).toEqual([f.merge]);
      }
      // Le chemin risqué (2) est plus court que le prudent (1).
      expect(f.paths[1].length).toBeLessThan(f.paths[0].length);
    }
  });

  it('est entièrement reliée : chaque case mène au sommet', () => {
    for (const t of T) expect(Number.isFinite(DISTANCE_TO_FINISH[t.id])).toBe(true);
  });

  it('a des cases régulièrement espacées et qui ne se chevauchent pas', () => {
    for (const t of T) {
      for (const n of t.next) {
        const u = T[n]!;
        const d = Math.hypot(u.pos[0] - t.pos[0], u.pos[2] - t.pos[2]);
        expect(d, `écart ${t.id}→${n}`).toBeGreaterThan(2.0);
        // Dernière marche d'un escalier → terrasse du haut : le pion grimpe par le palier collé à la falaise.
        const climb = t.deck === 'escalier' && u.deck !== 'escalier';
        expect(d, `écart ${t.id}→${n}`).toBeLessThan(climb ? 6.5 : 3.6);
      }
      for (const u of T) {
        if (u.id <= t.id) continue;
        const d = Math.hypot(u.pos[0] - t.pos[0], u.pos[1] - t.pos[1], u.pos[2] - t.pos[2]);
        expect(d, `chevauchement ${t.id}/${u.id}`).toBeGreaterThan(1.95);
      }
    }
  });

  it('place les cases personnelles surtout sur les chemins risqués', () => {
    const personal = (ids: number[]) => ids.filter((id) => ['piege', 'defi', 'hasard', 'attribution', 'autoroute'].includes(T[id]!.kind)).length / ids.length;
    for (const f of BOARD.forks) expect(personal(f.paths[1])).toBeGreaterThan(personal(f.paths[0]));
  });
});

describe('déplacements', () => {
  it('critère 5 : dé de 5, bifurcation après 2 cases, puis 3 cases sur le chemin choisi', () => {
    const p = pawnAt(F1.at - 2);
    const r = advance(p, 5);
    expect(r.kind).toBe('fork');
    if (r.kind !== 'fork') return;
    expect(r.path).toEqual([F1.at - 2, F1.at - 1, F1.at]);
    expect(r.remaining).toBe(3);
    const after = advance(r.pawn, r.remaining, 1);
    expect(after.kind).toBe('done');
    expect(after.path).toEqual([F1.at, ...F1.paths[1].slice(0, 3)]);
    expect(after.pawn.tile).toBe(F1.paths[1][2]);
  });

  it('critère 6 : intersection atteinte avec 0 restant → aucun choix, puis nouveau dé avant de choisir', () => {
    const p = pawnAt(F1.at - 3);
    const r = advance(p, 3);
    expect(r.kind).toBe('done');
    expect(r.pawn.tile).toBe(F1.at);
    // Tour suivant : le dé est lancé, le choix est demandé avant tout déplacement.
    const next = advance(r.pawn, 4);
    expect(next.kind).toBe('fork');
    if (next.kind === 'fork') {
      expect(next.path).toEqual([F1.at]);
      expect(next.remaining).toBe(4);
      expect(advance(next.pawn, 4, 0).pawn.tile).toBe(F1.paths[0][3]);
    }
  });

  it('ne passe jamais deux bifurcations avec un seul dé', () => {
    for (let i = 1; i < BOARD.forks.length; i++) {
      expect(DISTANCE_TO_FINISH[BOARD.forks[i - 1]!.merge]! - DISTANCE_TO_FINISH[BOARD.forks[i]!.at]!).toBeGreaterThanOrEqual(6);
    }
  });

  it('critère 8 : arrivée exacte = victoire', () => {
    const p = pawnAt(BOARD.finish - 4);
    const r = advance(p, 4);
    expect(r.kind === 'done' && r.won).toBe(true);
    expect(r.pawn.tile).toBe(BOARD.finish);
  });

  it('critère 8 : dépassement → recul du surplus sur le chemin réellement emprunté', () => {
    const p = pawnAt(BOARD.finish - 2);
    const r = advance(p, 5);
    expect(r.kind).toBe('done');
    if (r.kind !== 'done') return;
    expect(r.won).toBe(false);
    expect(r.bounced).toBe(3);
    expect(r.path).toEqual([BOARD.finish - 2, BOARD.finish - 1, BOARD.finish, BOARD.finish - 1, BOARD.finish - 2, BOARD.finish - 3]);
    expect(r.pawn.tile).toBe(BOARD.finish - 3);
    expect(r.pawn.trail[r.pawn.trail.length - 1]).toBe(r.pawn.tile);
  });

  it('rebond près d’une bifurcation : recule sur le chemin emprunté, pas sur l’autre', () => {
    // On fabrique un sommet fictif : on vérifie la règle sur l'historique, quel que soit le chemin.
    const f = BOARD.forks[BOARD.forks.length - 1]!;
    for (const via of [0, 1] as const) {
      const p = pawnAt(f.merge, via);
      const lastOnPath = f.paths[via][f.paths[via].length - 1]!;
      expect(p.trail[p.trail.length - 2]).toBe(lastOnPath);
    }
  });

  it('est déterministe : mêmes entrées, même résultat', () => {
    const p = pawnAt(F1.at - 1);
    expect(advance(p, 6, 1)).toEqual(advance(p, 6, 1));
  });
});

describe('risque estimé', () => {
  it('donne une probabilité entre 0 et 1 et un niveau, plus élevé sur le chemin risqué', () => {
    for (const f of BOARD.forks) {
      for (let r = 1; r <= 6; r++) {
        const [a, b] = describePaths(f, r);
        for (const x of [a, b]) {
          expect(x.risk).toBeGreaterThanOrEqual(0);
          expect(x.risk).toBeLessThanOrEqual(1);
          expect(x.level).toBe(riskLevel(x.risk));
        }
        expect(b.length).toBeLessThan(a.length);
      }
      const avg = (c: 0 | 1) => [1, 2, 3, 4, 5, 6].reduce((s, r) => s + pathRisk(f, c, r), 0) / 6;
      expect(avg(1)).toBeGreaterThan(avg(0));
    }
  });

  it('tient compte du dé connu : tomber pile sur un piège = risque certain', () => {
    const idx = F1.paths[1].findIndex((id) => T[id]!.kind === 'piege');
    expect(pathRisk(F1, 1, idx + 1)).toBe(1);
  });

  it('classe faible / moyen / fort', () => {
    expect(riskLevel(0.1)).toBe('faible');
    expect(riskLevel(0.4)).toBe('moyen');
    expect(riskLevel(0.8)).toBe('fort');
  });
});

describe('machine à états du plateau', () => {
  const t = DEFAULT_TIMING;

  it('enchaîne intro → dé → déplacement → bifurcation → choix → case → joueur suivant', () => {
    const s = startBoard(['a', 'b'], 0, t);
    expect(s.step).toBe('intro');
    expect(() => boardRoll(s, 'a', 1, 4, 10, t)).toThrow(/Aucun lancer/);
    boardTick(s, t.introMs, t);
    expect(s.step).toBe('roll');
    expect(() => boardRoll(s, 'b', 1, 4, 10, t)).toThrow(/pas ton tour/);
    // Départ → bifurcation 1 à la case F1.at : un 6 ne suffit pas, on prend deux tours.
    s.pawns.a = pawnAt(F1.at - 2);
    boardRoll(s, 'a', 1, 5, 6000, t);
    expect(s.step).toBe('move');
    expect(s.then).toBe('fork');
    expect(s.fork?.options.map((o) => o.length)).toEqual([F1.paths[0].length + 1, F1.paths[1].length + 1]);
    boardTick(s, s.deadline!, t);
    expect(s.step).toBe('fork');
    expect(() => boardChoose(s, 'a', 2, 0, 9000, t)).toThrow(/tour terminé/);
    boardChoose(s, 'a', 1, 0, 9000, t);
    expect(s.pawns.a!.tile).toBe(F1.paths[0][2]);
    boardTick(s, s.deadline!, t);
    expect(s.step).toBe('landed');
    boardTick(s, s.deadline!, t);
    expect(s.step).toBe('roll');
    expect(s.order[s.current]).toBe('b');
    expect(s.turn).toBe(2);
  });

  it('termine sur la victoire en cas d’arrivée exacte', () => {
    const s = startBoard(['a', 'b'], 0, t);
    boardTick(s, t.introMs, t);
    s.pawns.a = pawnAt(BOARD.finish - 3);
    boardRoll(s, 'a', 1, 3, 6000, t);
    boardTick(s, s.deadline!, t);
    expect(s.step).toBe('victory');
    expect(s.winner).toBe('a');
    expect(boardTick(s, 10 ** 9, t)).toBe(false);
  });
});
