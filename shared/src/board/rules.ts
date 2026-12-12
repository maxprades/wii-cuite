/**
 * Règles de déplacement sur le plateau (cahier des charges, sections 4.2 à 4.5).
 * Fonctions pures et déterministes : le serveur leur fournit le dé tiré.
 */
import { BOARD, type Fork, type TileKind } from './map.ts';

export interface Pawn {
  tile: number;
  /**
   * Chemin réellement emprunté depuis le départ (dernière case = position).
   * Sert au rebond de l'arrivée exacte : on recule sur ses propres pas.
   */
  trail: number[];
}

export type Choice = 0 | 1;

export type MoveResult =
  /** Le pion s'arrête devant une bifurcation avec des déplacements restants. */
  | { kind: 'fork'; path: number[]; remaining: number; pawn: Pawn; fork: Fork }
  /** Déplacement terminé ; `bounced` = cases reculées après avoir dépassé le sommet. */
  | { kind: 'done'; path: number[]; pawn: Pawn; won: boolean; bounced: number };

export function startPawn(): Pawn {
  return { tile: BOARD.start, trail: [BOARD.start] };
}

/**
 * Avance un pion de `moves` cases. `choice` sert à la bifurcation rencontrée
 * (au départ ou en chemin). Sans choix, on s'arrête devant elle.
 *
 * - Les cases traversées ne déclenchent rien : seule la dernière est résolue.
 * - Arriver pile sur une bifurcation n'impose aucun choix : il viendra au prochain tour.
 * - Dépasser le sommet fait reculer du surplus, sur le chemin réellement emprunté.
 */
export function advance(pawn: Pawn, moves: number, choice?: Choice): MoveResult {
  if (!Number.isInteger(moves) || moves < 0) throw new Error('Nombre de déplacements invalide');
  const trail = [...pawn.trail];
  let pos = pawn.tile;
  const path = [pos];
  let left = moves;
  let pending = choice;
  let bouncing = false;
  let bounced = 0;

  while (left > 0) {
    if (bouncing) {
      trail.pop();
      pos = trail[trail.length - 1]!;
      path.push(pos);
      left--;
      bounced++;
      continue;
    }
    const next = BOARD.tiles[pos]!.next;
    if (next.length === 0) {
      bouncing = true;
      continue;
    }
    let to: number;
    if (next.length > 1) {
      const fork = BOARD.forks.find((f) => f.at === pos)!;
      if (pending === undefined) return { kind: 'fork', path, remaining: left, pawn: { tile: pos, trail }, fork };
      to = fork.paths[pending][0]!;
      pending = undefined;
    } else {
      to = next[0]!;
    }
    pos = to;
    trail.push(pos);
    path.push(pos);
    left--;
  }
  return { kind: 'done', path, pawn: { tile: pos, trail }, won: pos === BOARD.finish, bounced };
}

/** Pion posé sur une case, arrivé par le chemin 1 ou 2 à chaque bifurcation (tests et démonstration). */
export function pawnOn(tile: number, via: Choice = 1): Pawn {
  let p = startPawn();
  for (let guard = 0; p.tile !== tile && guard < 500; guard++) {
    const r = advance(p, 1, via);
    p = r.kind === 'fork' ? advance(r.pawn, 1, via).pawn : r.pawn;
  }
  if (p.tile !== tile) throw new Error(`Case ${tile} inaccessible par le chemin ${via + 1}`);
  return p;
}

// ─── Estimation du risque d'un chemin (section 4.3) ──────────────────────
//
// Modèle documenté dans docs/risque.md. En résumé : on calcule la probabilité
// de s'arrêter au moins une fois, entre la bifurcation et la réunion des
// chemins, sur une case qui donne une pénalité, en tenant compte du dé déjà
// connu au moment du choix puis de dés équitables pour les tours suivants.

/** Probabilité qu'une case donne une pénalité au joueur qui s'y arrête (hypothèses explicites). */
export const PENALTY_CHANCE: Record<TileKind, number> = {
  piege: 1, // effet immédiat (recul, chute, retour)
  attribution: 0.5, // la case peut faire recevoir ou faire distribuer
  hasard: 0.5, // une chance sur deux d'un tirage défavorable
  defi: 0.4, // hypothèse : 60 % de réussite à un défi solo
  autoroute: 0.6, // hypothèse : 4 prédictions rarement toutes réussies du premier coup
  minijeu: 0, // collectif, pas une pénalité personnelle
  normal: 0,
  depart: 0,
  arrivee: 0,
};

export type RiskLevel = 'faible' | 'moyen' | 'fort';

export interface PathInfo {
  choice: Choice;
  /** Cases de ce chemin, entre la bifurcation et la réunion. */
  tiles: number[];
  /** Déplacements pour aller de la bifurcation à la réunion. */
  length: number;
  /** Probabilité estimée (0 à 1) de recevoir au moins une pénalité sur ce tronçon. */
  risk: number;
  level: RiskLevel;
}

export function riskLevel(p: number): RiskLevel {
  return p < 0.25 ? 'faible' : p < 0.55 ? 'moyen' : 'fort';
}

/**
 * Risque personnel estimé sur un chemin, sachant qu'il reste `remaining`
 * déplacements au moment du choix. Les tours suivants utilisent un dé équitable.
 */
export function pathRisk(fork: Fork, choice: Choice, remaining: number): number {
  const tiles = fork.paths[choice];
  const L = tiles.length;
  const p = (i: number) => (i >= 1 && i <= L ? PENALTY_CHANCE[BOARD.tiles[tiles[i - 1]!]!.kind] : 0);
  // safe[i] = probabilité de ne plus recevoir de pénalité sur le tronçon, arrêté en i.
  const safe = new Array<number>(L + 7).fill(1);
  for (let i = L; i >= 1; i--) {
    let s = 0;
    for (let d = 1; d <= 6; d++) {
      const j = i + d;
      s += j > L ? 1 : (1 - p(j)) * safe[j]!;
    }
    safe[i] = s / 6;
  }
  const first = remaining;
  const noPenalty = first > L ? 1 : (1 - p(first)) * safe[first]!;
  return 1 - noPenalty;
}

export function describePaths(fork: Fork, remaining: number): [PathInfo, PathInfo] {
  return ([0, 1] as Choice[]).map((c) => {
    const risk = pathRisk(fork, c, remaining);
    return { choice: c, tiles: [...fork.paths[c]], length: fork.paths[c].length + 1, risk, level: riskLevel(risk) };
  }) as [PathInfo, PathInfo];
}

/** Chemin le plus prudent (utilisé plus tard par la commande Passer). */
export function safestChoice(fork: Fork, remaining: number): Choice {
  const [a, b] = describePaths(fork, remaining);
  return b.risk < a.risk ? 1 : 0;
}
