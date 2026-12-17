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
import {
  effectAct, effectSkip, effectTick, startEffect, newBoardOut,
  type BoardOut, type Dice, type Effect, type EffectAct, type EffectSecret,
} from './effects.ts';
import type { MysteryHidden } from './mysteries.ts';
import { gameAbort, gameAct, gameSkip, gameTick, startGameSlot, type GameAct, type GameSlot } from '../games/session.ts';
import { shiftTimes, type GameId } from '../games/framework.ts';

export type BoardStep = 'intro' | 'roll' | 'move' | 'fork' | 'landed' | 'effect' | 'minigame' | 'victory';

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
  // ── Effets des cases (bloc 4) ──
  /** Durée d'un saut de chute (piège « chute »). */
  fallMs: number;
  /** Pause après l'animation d'un piège. */
  trapAfterMs: number;
  /** « Prêt ? » avant un défi solo. */
  readyMs: number;
  /** Temps pour retenir la suite du défi mémoire. */
  memoMs: number;
  /** Temps de réponse des défis. */
  calcMs: number;
  questionMs: number;
  memoryMs: number;
  /** Attente aléatoire avant le feu vert du défi réflexe, puis fenêtre pour toucher. */
  reflexMinWaitMs: number;
  reflexMaxWaitMs: number;
  reflexWindowMs: number;
  /** Révélation d'un tirage (après le dé ou la roulette). */
  revealMs: number;
  /** Rotation de la petite roulette. */
  spinMs: number;
  /** Lecture d'une carte Attribution. */
  cardMs: number;
  /** Affichage du résultat d'une case. */
  resultMs: number;
  // ── Mystères (bloc 5) ──
  mysteryIntroMs: number;
  /** Buzzer : temps pour appuyer après le signal. */
  buzzerWindowMs: number;
  /** Dés collectifs : attente des lancers avant de lancer pour les absents. */
  diceWaitMs: number;
  /** Trois coffres : temps pour choisir. */
  chestMs: number;
}

export const DEFAULT_TIMING: Timing = {
  orderShowMs: 6000, introMs: 5000, diceMs: 1700, stepMs: 430, resumeMs: 900, landedMs: 2800,
  fallMs: 1300, trapAfterMs: 2600, readyMs: 2600, memoMs: 4500, calcMs: 10000, questionMs: 12000, memoryMs: 12000,
  reflexMinWaitMs: 1500, reflexMaxWaitMs: 4500, reflexWindowMs: 2500, revealMs: 2200, spinMs: 3600, cardMs: 4200, resultMs: 3400,
  mysteryIntroMs: 4500, buzzerWindowMs: 5000, diceWaitMs: 15000, chestMs: 15000,
};

/** Temps de lecture, de mémorisation et de réponse : jamais accélérés (même en test). */
const UNSCALED = new Set(['introMs', 'orderShowMs', 'memoMs', 'calcMs', 'questionMs', 'memoryMs', 'reflexMinWaitMs', 'reflexMaxWaitMs', 'reflexWindowMs', 'buzzerWindowMs', 'diceWaitMs', 'chestMs']);

export function scaledTiming(speed: number): Timing {
  const s = speed > 0 ? speed : 1;
  return Object.fromEntries(Object.entries(DEFAULT_TIMING).map(([k, v]) => [k, UNSCALED.has(k) ? v : Math.round(v / s)])) as unknown as Timing;
}

export interface MoveAnim {
  /** Cases successives, la première est la case de départ du mouvement. */
  path: number[];
  /** Heure serveur de début du mouvement (après le dé ou le recadrage). */
  start: number;
  stepMs: number;
  /** Nombre de cases reculées à la fin (rebond). */
  bounced: number;
  /** Rendu : marche normale, recul forcé (piège) ou chute vers l'étage inférieur. */
  style?: 'walk' | 'back' | 'fall';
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
  /** Effet de la case d'arrivée en cours de résolution (public). */
  effect: Effect | null;
  /** Réponses attendues de l'effet en cours : jamais publiées. */
  secret: EffectSecret | null;
  /** Emplacements secrets des mystères : jamais publiés. */
  hidden: MysteryHidden | null;
  /** Mini-jeu collectif en cours (case Mini-jeu). Son état interne n'est jamais publié tel quel. */
  game: GameSlot | null;
  /** Derniers jeux joués (poids de récence de la roulette). */
  recentGames: GameId[];
  /** Contenus déjà vus pendant la soirée, par banque. */
  seen: Record<string, string[]>;
  winner: string | null;
}

export class BoardError extends Error {}

export function startBoard(order: string[], now: number, t: Timing): BoardState {
  return {
    order: [...order], current: 0, turn: 1, step: 'intro', deadline: now + t.introMs,
    pawns: Object.fromEntries(order.map((id) => [id, startPawn()])),
    roll: null, remaining: 0, anim: null, fork: null, choice: null, then: null, landed: null, effect: null, secret: null, hidden: null, game: null, recentGames: [], seen: {}, winner: null,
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

function nextPlayer(s: BoardState) {
  s.current = (s.current + 1) % s.order.length;
  s.turn++;
  s.step = 'roll';
  s.deadline = null;
  s.roll = null; s.anim = null; s.fork = null; s.choice = null; s.landed = null; s.remaining = 0;
  s.effect = null; s.secret = null; s.game = null;
}

/** Aléatoire neutre (tests de déplacement sans effets de case). */
const NO_DICE: Dice = { int: (min) => min };

/**
 * Applique les transitions arrivées à échéance. Renvoie vrai si l'état a changé.
 * Les attributions produites par une case sont ajoutées à `out` ; la boucle
 * s'arrête juste après, pour que le serveur crée les fiches (et mette en pause)
 * avant toute autre transition.
 */
export function boardTick(s: BoardState, now: number, t: Timing, rng: Dice = NO_DICE, out: BoardOut = newBoardOut()): boolean {
  let changed = false;
  while (s.deadline !== null && now >= s.deadline) {
    changed = true;
    const at = s.deadline;
    if (s.step === 'intro') {
      s.step = 'roll'; s.deadline = null;
    } else if (s.step === 'move') {
      const then = s.then;
      s.then = null;
      if (then === 'fork') { s.step = 'fork'; s.deadline = null; }
      else if (then === 'victory') { s.step = 'victory'; s.deadline = null; }
      else { s.step = 'landed'; s.deadline = at + t.landedMs; }
    } else if (s.step === 'landed') {
      // Un seul effet de case par tour : celui de la case d'arrivée du dé.
      if (s.landed?.kind === 'minijeu') {
        if (startGameSlot(s, at, rng)) s.step = 'minigame';
        else nextPlayer(s);
      } else if (startEffect(s, at, t, rng)) s.step = 'effect';
      else nextPlayer(s);
    } else if (s.step === 'effect') {
      const before = out.awards.length;
      if (effectTick(s, at, t, rng, out)) nextPlayer(s);
      if (out.awards.length > before) break;
    } else if (s.step === 'minigame') {
      const before = out.awards.length;
      if (gameTick(s, at, rng, out)) nextPlayer(s);
      if (out.awards.length > before) break;
    } else {
      s.deadline = null;
    }
  }
  return changed;
}

function assertEffectTurn(s: BoardState, playerId: string, turn: number) {
  if (turn !== s.turn) throw new BoardError('Cette action correspond à un tour terminé.');
  if (s.step !== 'effect' || !s.effect) throw new BoardError('Aucune case à résoudre pour l’instant.');
  if (s.effect.kind !== 'mystere' && activePlayer(s) !== playerId) throw new BoardError('Ce n’est pas ton tour.');
}

/** Action du joueur actif sur la case en cours (réponse à un défi, lancer, enveloppe, destinataire). */
export function boardEffectAct(s: BoardState, playerId: string, turn: number, act: EffectAct, now: number, t: Timing, rng: Dice, out: BoardOut) {
  assertEffectTurn(s, playerId, turn);
  try { effectAct(s, act, now, t, rng, out, playerId); } catch (e) { throw new BoardError((e as Error).message); }
}

/** Passer sur la case en cours. */
export function boardEffectSkip(s: BoardState, now: number, t: Timing, rng: Dice, out: BoardOut) {
  if (s.step !== 'effect' || !s.effect) throw new BoardError('Aucune case à résoudre.');
  effectSkip(s, now, t, rng, out);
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
  const e = s.effect;
  if (e) {
    if (e.playUntil != null) e.playUntil += d;
    if (e.defi?.goAt !== undefined) e.defi.goAt += d;
    if (e.mystery?.goAt !== undefined) e.mystery.goAt += d;
  }
  if (s.secret?.goAt !== undefined) s.secret.goAt += d;
  if (s.game) shiftTimes(s.game, d);
}

/** Action d'un joueur dans le mini-jeu en cours. */
export function boardGameAct(s: BoardState, playerId: string, turn: number, act: GameAct, now: number, rng: Dice, out: BoardOut) {
  if (turn !== s.turn) throw new BoardError('Cette action correspond à un tour terminé.');
  if (s.step !== 'minigame' || !s.game) throw new BoardError('Aucun mini-jeu en cours.');
  if (!s.order.includes(playerId)) throw new BoardError('Tu ne participes pas.');
  try { gameAct(s, playerId, act, now, rng, out); } catch (e) { throw new BoardError((e as Error).message); }
}

/** Arrêt total du mini-jeu en cours : retour direct au plateau. */
export function boardGameAbort(s: BoardState, now: number): boolean {
  if (s.step !== 'minigame' || !s.game) return false;
  return gameAbort(s, now);
}

/** Passer dans le mini-jeu en cours. */
export function boardGameSkip(s: BoardState, now: number, rng: Dice, out: BoardOut): boolean {
  if (s.step !== 'minigame' || !s.game) return false;
  return gameSkip(s, now, rng, out);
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
