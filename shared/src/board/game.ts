/**
 * Machine à états du plateau, séparée du rendu (section 11).
 *
 * Étapes d'un tour : intro (première vue de l'île) → roll (attente du dé)
 * → move (animation du déplacement) → fork (choix du chemin) → move → landed
 * (résolution de la case) → joueur suivant. victory est terminale.
 *
 * Les temps d'animation sont fixés ici et transmis au Mac : le serveur décide
 * quand une animation est finie (échéance), le rendu ne bloque jamais la logique.
 */
import { BOARD, type TileKind } from './map.ts';
import { advance, describePaths, startPawn, type Choice, type PathInfo, type Pawn } from './rules.ts';

export type BoardStep = 'intro' | 'roll' | 'move' | 'fork' | 'landed' | 'victory';

export interface Timing {
  /** Affichage de l'ordre de passage avant l'arrivée sur l'île. */
  orderShowMs: number;
  introMs: number;
  /** Lancer du dé au-dessus du pion avant de partir. */
  diceMs: number;
  /** Durée d'un saut de case. */
  stepMs: number;
  /** Retour de la caméra après un choix de chemin, avant de repartir. */
  resumeMs: number;
  /** Affichage de la case d'arrivée. */
  landedMs: number;
}

export const DEFAULT_TIMING: Timing = { orderShowMs: 6000, introMs: 5000, diceMs: 1700, stepMs: 430, resumeMs: 900, landedMs: 2800 };

export function scaledTiming(speed: number): Timing {
  const s = speed > 0 ? speed : 1;
  // L'ordre affiché et le survol d'ouverture gardent leur durée : ce sont des temps de lecture.
  return Object.fromEntries(Object.entries(DEFAULT_TIMING).map(([k, v]) => [k, k === 'introMs' || k === 'orderShowMs' ? v : Math.round(v / s)])) as unknown as Timing;
}

export interface MoveAnim {
  /** Cases successives, la première est la case de départ du mouvement. */
  path: number[];
  /** Heure serveur de début du mouvement (après le dé ou le recadrage). */
  start: number;
  stepMs: number;
  /** Nombre de cases reculées à la fin (rebond). */
  bounced: number;
}

export interface BoardState {
  order: string[];
  current: number;
  /** Numéro de tour global (sert d'identifiant de phase pour les actions). */
  turn: number;
  step: BoardStep;
  deadline: number | null;
  pawns: Record<string, Pawn>;
  roll: { value: number; at: number } | null;
  remaining: number;
  anim: MoveAnim | null;
  fork: { at: number; name: string; options: [PathInfo, PathInfo] } | null;
  choice: Choice | null;
  /** Étape suivant l'animation en cours. */
  then: 'fork' | 'landed' | 'victory' | null;
  landed: { tile: number; kind: TileKind; bounced: number } | null;
  winner: string | null;
}

export class BoardError extends Error {}

export function startBoard(order: string[], now: number, t: Timing): BoardState {
  return {
    order: [...order], current: 0, turn: 1, step: 'intro', deadline: now + t.introMs,
    pawns: Object.fromEntries(order.map((id) => [id, startPawn()])),
    roll: null, remaining: 0, anim: null, fork: null, choice: null, then: null, landed: null, winner: null,
  };
}

export const activePlayer = (s: BoardState) => s.order[s.current]!;

function applyMove(s: BoardState, playerId: string, moves: number, choice: Choice | undefined, start: number, t: Timing) {
  const r = advance(s.pawns[playerId]!, moves, choice);
  s.pawns[playerId] = r.pawn;
  const steps = r.path.length - 1;
  s.anim = { path: r.path, start, stepMs: t.stepMs, bounced: r.kind === 'done' ? r.bounced : 0 };
  s.step = 'move';
  s.deadline = start + steps * t.stepMs + 350;
  if (r.kind === 'fork') {
    s.remaining = r.remaining;
    s.then = 'fork';
    s.fork = { at: r.fork.at, name: r.fork.name, options: describePaths(r.fork, r.remaining) };
  } else {
    s.remaining = 0;
    s.then = r.won ? 'victory' : 'landed';
    const tile = BOARD.tiles[r.pawn.tile]!;
    s.landed = { tile: tile.id, kind: tile.kind, bounced: r.bounced };
    if (r.won) s.winner = playerId;
  }
}

/** Lancer du dé du joueur actif : le serveur fournit `value`, fixée une seule fois. */
export function boardRoll(s: BoardState, playerId: string, turn: number, value: number, now: number, t: Timing) {
  if (turn !== s.turn) throw new BoardError('Ce lancer correspond à un tour terminé.');
  if (s.step !== 'roll') throw new BoardError('Aucun lancer attendu pour l’instant.');
  if (activePlayer(s) !== playerId) throw new BoardError('Ce n’est pas ton tour.');
  s.roll = { value, at: now };
  s.choice = null;
  s.fork = null;
  s.landed = null;
  applyMove(s, playerId, value, undefined, now + t.diceMs, t);
}

/** Choix de chemin à une bifurcation (0 = Chemin 1, 1 = Chemin 2). */
export function boardChoose(s: BoardState, playerId: string, turn: number, choice: Choice, now: number, t: Timing) {
  if (turn !== s.turn) throw new BoardError('Ce choix correspond à un tour terminé.');
  if (s.step !== 'fork' || !s.fork) throw new BoardError('Aucun choix de chemin attendu.');
  if (activePlayer(s) !== playerId) throw new BoardError('Ce n’est pas ton tour.');
  s.choice = choice;
  applyMove(s, playerId, s.remaining, choice, now + t.resumeMs, t);
}

/** Applique les transitions arrivées à échéance. Renvoie vrai si l'état a changé. */
export function boardTick(s: BoardState, now: number, t: Timing): boolean {
  let changed = false;
  while (s.deadline !== null && now >= s.deadline) {
    changed = true;
    if (s.step === 'intro') {
      s.step = 'roll'; s.deadline = null;
    } else if (s.step === 'move') {
      const then = s.then;
      s.then = null;
      if (then === 'fork') { s.step = 'fork'; s.deadline = null; }
      else if (then === 'victory') { s.step = 'victory'; s.deadline = null; }
      else { s.step = 'landed'; s.deadline = s.deadline + t.landedMs; }
    } else if (s.step === 'landed') {
      s.current = (s.current + 1) % s.order.length;
      s.turn++;
      s.step = 'roll';
      s.deadline = null;
      s.roll = null; s.anim = null; s.fork = null; s.choice = null; s.landed = null; s.remaining = 0;
    } else {
      s.deadline = null;
    }
  }
  return changed;
}

/**
 * Décale toutes les heures du plateau de `d` ms. Sert à geler la partie :
 * pendant une pause, rien n'avance ; à la reprise, on décale de la durée de
 * la pause et chaque animation repart avec son temps restant.
 */
export function shiftBoard(s: BoardState, d: number) {
  if (s.deadline !== null) s.deadline += d;
  if (s.anim) s.anim.start += d;
  if (s.roll) s.roll.at += d;
}

/**
 * Passer une animation (survol, dé, déplacement, annonce de case) : son rendu
 * se termine tout de suite, sa conséquence déjà calculée reste la même et
 * n'est pas rejouée. Renvoie faux s'il n'y a rien à écourter.
 */
export function boardFastForward(s: BoardState, now: number): boolean {
  if (s.step === 'intro' || s.step === 'landed') {
    if (s.deadline === null || s.deadline <= now) return false;
    s.deadline = now;
    return true;
  }
  if (s.step === 'move' && s.anim && s.deadline !== null) {
    const end = s.anim.start + (s.anim.path.length - 1) * s.anim.stepMs;
    if (end > now) shiftBoard(s, now - end);
    s.deadline = now;
    return true;
  }
  return false;
}
