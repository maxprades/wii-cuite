/**
 * Les cinq événements mystère (cahier des charges, section 10).
 *
 * Cachés dans des cases ordinaires (aucun marqueur), ils se déclenchent quand
 * un humain s'y arrête, font participer tout le monde, puis l'emplacement se
 * déplace secrètement vers une autre case ordinaire libre.
 *
 * Fréquence visée : environ un mystère tous les 2 à 3 tours de joueur. Le
 * mécanisme est transparent : une proportion fixe des cases ordinaires porte
 * un emplacement secret (MYSTERY_SHARE), calibrée par simulation (voir les
 * tests) ; après chaque déclenchement, l'emplacement change de case.
 * Aucun tirage ne vise une personne.
 */
import { SOLO_QUESTIONS } from '../content/questions.ts';
import { BOARD } from './map.ts';
import type { BoardState } from './game.ts';
import type { Dice } from './effects.ts';

export type MysteryType = 'buzzer' | 'des' | 'question' | 'calcul' | 'coffres';
export const MYSTERY_TYPES: MysteryType[] = ['buzzer', 'des', 'question', 'calcul', 'coffres'];
export const MYSTERY_TITLES: Record<MysteryType, string> = {
  buzzer: 'Le Buzzer', des: 'Les Dés collectifs', question: 'Question éclair', calcul: 'Calcul éclair', coffres: 'Les Trois Coffres',
};
export const MYSTERY_RULES: Record<MysteryType, string> = {
  buzzer: 'Au signal VERT, tout le monde appuie ! Le plus lent reçoit 2.',
  des: 'Chacun lance deux dés. Plus petit total : reçoit 2. Plus grand total : distribue 2.',
  question: 'Première bonne réponse : distribue 2. Mauvaise réponse : 1.',
  calcul: 'Première bonne réponse : distribue 2. Mauvaise réponse : 1.',
  coffres: 'Choisis un coffre en secret. Un seul est piégé : ceux qui l’ont choisi reçoivent 2.',
};

/** Part des cases ordinaires qui cachent un emplacement mystère (calibrée par simulation). */
export const MYSTERY_SHARE = 0.62;
export const NORMAL_TILES: readonly number[] = BOARD.tiles.filter((t) => t.kind === 'normal').map((t) => t.id);
export const MYSTERY_SPOTS = Math.max(1, Math.round(NORMAL_TILES.length * MYSTERY_SHARE));

/** Emplacements secrets des mystères et derniers événements joués (jamais publiés). */
export interface MysteryHidden { spots: number[]; recent: MysteryType[] }

export function placeMysteries(rng: Dice, occupied: number[] = [], share = MYSTERY_SHARE): MysteryHidden {
  const free = NORMAL_TILES.filter((id) => !occupied.includes(id));
  const spots: number[] = [];
  const n = Math.max(1, Math.round(NORMAL_TILES.length * share));
  while (spots.length < n && free.length) spots.push(free.splice(rng.int(0, free.length), 1)[0]!);
  return { spots, recent: [] };
}

/** Après un déclenchement : l'emplacement part vers une autre case ordinaire libre. */
export function moveMystery(h: MysteryHidden, from: number, occupied: number[], rng: Dice) {
  const free = NORMAL_TILES.filter((id) => id !== from && !h.spots.includes(id) && !occupied.includes(id));
  const i = h.spots.indexOf(from);
  if (i < 0) return;
  if (free.length) h.spots[i] = free[rng.int(0, free.length)]!;
}

/** Choix de l'événement : les deux derniers joués pèsent quatre fois moins (variété). */
export function pickMystery(h: MysteryHidden, rng: Dice): MysteryType {
  const weights = MYSTERY_TYPES.map((t) => (h.recent.slice(-2).includes(t) ? 1 : 4));
  let r = rng.int(0, weights.reduce((a, b) => a + b, 0));
  for (let i = 0; i < weights.length; i++) { r -= weights[i]!; if (r < 0) { h.recent.push(MYSTERY_TYPES[i]!); h.recent = h.recent.slice(-4); return MYSTERY_TYPES[i]!; } }
  return 'buzzer';
}

export interface DiceRound { purpose: 'all' | 'low' | 'high'; players: string[]; rolls: Record<string, [number, number]> }

/** Ce que tout le monde voit d'un mystère. */
export interface MysteryPublic {
  type: MysteryType;
  participants: string[];
  /** Qui a déjà agi dans la phase en cours (sans révéler quoi). */
  done: string[];
  goAt?: number;
  question?: { text: string; choices: string[] };
  /** Dés : manches révélées et manche en cours. */
  rounds?: DiceRound[];
  round?: { purpose: 'all' | 'low' | 'high'; players: string[] };
  low?: string;
  high?: string;
  /** Dés : relances encore prévues (plus bas puis plus haut). */
  queue?: { purpose: 'low' | 'high'; players: string[] }[];
  /** Résultat révélé à la fin. */
  reveal?: MysteryReveal;
}

export interface MysteryReveal {
  lines: { playerId: string; text: string; tone: 'good' | 'bad' | 'neutral' }[];
  /** Mis en valeur (première réaction, première bonne réponse, plus haut total). */
  star?: string;
  correct?: number;
  trapped?: number;
  picks?: Record<string, number>;
  answers?: Record<string, number>;
  note?: string;
}

export interface MysterySecret {
  pressed: Record<string, number>;
  rolls: Record<string, [number, number]>;
  answers: Record<string, { choice: number; ms: number }>;
  picks: Record<string, number>;
  correct?: number;
  trapped?: number;
}

export const emptyMysterySecret = (): MysterySecret => ({ pressed: {}, rolls: {}, answers: {}, picks: {} });

/** Question ou calcul : énoncé et quatre propositions sans doublon. */
export function mysteryQuestion(rng: Dice, avoid: string[] = []): { text: string; choices: string[]; correct: number; id: string } {
  const pool = SOLO_QUESTIONS.filter((q) => !avoid.includes(q.id));
  const q = (pool.length ? pool : SOLO_QUESTIONS)[rng.int(0, (pool.length ? pool : SOLO_QUESTIONS).length)]!;
  const order = [0, 1, 2, 3];
  for (let i = 3; i > 0; i--) { const j = rng.int(0, i + 1); [order[i], order[j]] = [order[j]!, order[i]!]; }
  return { text: q.text, choices: order.map((i) => q.choices[i]!), correct: order.indexOf(0), id: q.id };
}

/** Plateau occupé : cases où se trouve un pion. */
export const occupiedTiles = (s: BoardState) => Object.values(s.pawns).map((p) => p.tile);
