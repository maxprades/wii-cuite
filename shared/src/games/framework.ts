/**
 * Moteur commun des neuf mini-jeux collectifs (sections 5, 8 et 11).
 *
 * Chaque jeu est un module pur : état complet (secrets compris) côté serveur,
 * projection publique pour le Mac, projection privée par téléphone, actions
 * validées, échéances fixées par le serveur, Passer et décalage des heures
 * pendant une pause. Aucun rendu ici.
 *
 * Conventions :
 * - toute heure stockée dans un état de jeu est un nombre dont la clé finit
 *   par `At`, `Until` ou vaut `deadline` : `shiftTimes` les décale toutes
 *   pendant une pause, sans code spécifique à chaque jeu ;
 * - les bots ont un identifiant `bot:…` et ne reçoivent jamais de fiche ;
 * - une distribution (« distribue N ») passe par `io.give`, qui ouvre un choix
 *   de destinataire sur le téléphone du donneur (un bot choisit au hasard).
 */
import type { AwardDraft, BoardOut, Dice } from '../board/effects.ts';

export type GameId = 'nonante' | 'pyramide' | 'carre' | 'tribunal' | 'jamais' | 'quiz' | 'pmu' | 'roulette' | 'imposteur';
export const GAME_IDS: readonly GameId[] = ['nonante', 'pyramide', 'carre', 'tribunal', 'jamais', 'quiz', 'pmu', 'roulette', 'imposteur'];

/** Réglages des mini-jeux, choisis sur le Mac avant la partie (section 14). */
export interface GameOptions {
  enabled: GameId[];
  /** Pyramide : 3 à 9 rangées (défaut 6 = 21 cartes). */
  pyramidRows: number;
  /** Carré : côté de 3 à 5 (défaut 4 × 4). */
  carreSize: number;
  /** Quiz et Pyramide : tirage du mode équipes (50/50) autorisé. */
  teams: boolean;
  /** 99 : cartes en main (2 ou 3) et joker. */
  hand99: number;
  joker99: boolean;
  /** J'ai déjà / Je n'ai jamais : affirmations par session. */
  statements: number;
  /** Quiz : questions par session. */
  quizQuestions: number;
  /** Carré : mémorisation des cartes personnelles (ms). */
  memoMs: number;
  /** Nombre de manches : Imposteur, PMU (courses), Roulette (lancers). */
  imposteurRounds: number;
  pmuRaces: number;
  rouletteSpins: number;
  /** Fréquence des mystères : part des cases ordinaires qui en cachent un. */
  mysteryFreq: MysteryFreq;
}

export type MysteryFreq = 'rare' | 'normal' | 'frequent';
/** Calibré par simulation : normal ≈ un mystère tous les 2 à 3 tours de joueur. */
export const MYSTERY_FREQ_SHARE: Record<MysteryFreq, number> = { rare: 0.35, normal: 0.62, frequent: 0.85 };

/** Bornes des réglages (Mac, avant la partie). */
export const GAME_OPTION_LIMITS = {
  pyramidRows: [3, 9], carreSize: [3, 5], hand99: [2, 3], statements: [4, 30], quizQuestions: [5, 20],
  memoMs: [5000, 20000], imposteurRounds: [1, 5], pmuRaces: [1, 5], rouletteSpins: [1, 10],
} as const;

/** Valide et borne des réglages partiels venus du Mac. */
export function sanitizeGameOptions(o: Partial<GameOptions>): Partial<GameOptions> {
  const out: Partial<GameOptions> = {};
  if (Array.isArray(o.enabled)) out.enabled = GAME_IDS.filter((g) => o.enabled!.includes(g));
  for (const [k, [lo, hi]] of Object.entries(GAME_OPTION_LIMITS) as [keyof typeof GAME_OPTION_LIMITS, readonly [number, number]][]) {
    const v = o[k];
    if (typeof v === 'number' && Number.isFinite(v)) (out as Record<string, number>)[k] = Math.max(lo, Math.min(hi, Math.round(v)));
  }
  if (typeof o.teams === 'boolean') out.teams = o.teams;
  if (typeof o.joker99 === 'boolean') out.joker99 = o.joker99;
  if (o.mysteryFreq && o.mysteryFreq in MYSTERY_FREQ_SHARE) out.mysteryFreq = o.mysteryFreq;
  return out;
}

export const DEFAULT_GAME_OPTIONS: GameOptions = {
  enabled: [...GAME_IDS], pyramidRows: 6, carreSize: 4, teams: true, hand99: 2, joker99: false,
  statements: 10, quizQuestions: 10, memoMs: 10_000, imposteurRounds: 3, pmuRaces: 3, rouletteSpins: 3, mysteryFreq: 'normal',
};

/** Au-delà de ce nombre de joueurs, les jeux où l'on attend chacun son tour raccourcissent leurs manches. */
export const CROWD = 6;

export const isBot = (id: string) => id.startsWith('bot:');

/** Environnement fourni par le serveur à chaque appel d'un module. */
export interface GameIO {
  now: number;
  rng: Dice;
  opts: GameOptions;
  /** Accélération des animations (tests) : ms(x) = x / vitesse. Les temps de réponse ne sont jamais accélérés. */
  ms(x: number): number;
  name(id: string): string;
  online(id: string): boolean;
  /** Contenus déjà vus pendant la soirée pour une banque (évite les répétitions). */
  seen(bank: string): string[];
  /** Attribution directe (reçoit N). `key` identifie la résolution (plafond commun). */
  award(key: string, list: { playerId: string; points: number; reason: string; from?: string | null }[]): void;
  /** Ouvre une distribution : `giver` choisit un humain qui reçoit `amount`. */
  give(key: string, giver: string, amount: number, reason: string): void;
}

export interface GameDef<S = any> {
  id: GameId;
  title: string;
  /** Univers et accroche, affichés pendant l'introduction. */
  universe: string;
  /** Règles affichées ; une fonction quand le texte dépend des réglages. */
  rules: string[] | ((opts: GameOptions) => string[]);
  /** Humains requis. */
  min: number;
  max: number;
  /** Quiz et Pyramide seulement. */
  teamable?: boolean;
  /** Jeu réservé aux humains (les bots du salon n'y participent pas). */
  humansOnly?: boolean;
  start(players: string[], teams: string[][] | null, io: GameIO): S;
  deadline(s: S): number | null;
  /** Échéance atteinte : avance l'état. */
  tick(s: S, io: GameIO): void;
  act(s: S, playerId: string, act: any, io: GameIO): void;
  /** Ce que Passer ferait maintenant (null = rien à passer). */
  skipLabel(s: S): string | null;
  skip(s: S, io: GameIO): void;
  over(s: S): boolean;
  pub(s: S): unknown;
  priv(s: S, playerId: string): unknown;
}

export const rulesOf = (def: GameDef, opts: GameOptions): string[] => (typeof def.rules === 'function' ? def.rules(opts) : def.rules);

export class GameRuleError extends Error {}
export const fail = (msg: string): never => { throw new GameRuleError(msg); };

/** Décale toutes les heures d'un état de jeu (voir conventions). */
export function shiftTimes(o: unknown, d: number): void {
  if (!o || typeof o !== 'object' || d === 0) return;
  if (Array.isArray(o)) { for (const x of o) shiftTimes(x, d); return; }
  const rec = o as Record<string, unknown>;
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v === 'number' && (k === 'deadline' || k.endsWith('At') || k.endsWith('Until'))) rec[k] = v + d;
    else if (v && typeof v === 'object') shiftTimes(v, d);
  }
}

export function shuffle<T>(arr: readonly T[], rng: Dice): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(0, i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export const pick = <T>(arr: readonly T[], rng: Dice): T => arr[rng.int(0, arr.length)]!;

/**
 * Tire `n` éléments d'une banque en évitant ceux déjà vus dans la soirée
 * (tant qu'il en reste assez). `seen` est mis à jour.
 */
export function drawFresh<T extends { id: string }>(bank: readonly T[], n: number, seen: string[], rng: Dice): T[] {
  const fresh = bank.filter((x) => !seen.includes(x.id));
  const pool = fresh.length >= n ? fresh : bank;
  const out = shuffle(pool, rng).slice(0, n);
  for (const x of out) if (!seen.includes(x.id)) seen.push(x.id);
  while (seen.length > bank.length * 0.9) seen.shift();
  return out;
}

// ─── Équipes (section 5) ─────────────────────────────────────────────

/** Tire des équipes : 2 humains = individuel ; nombre impair : une personne de plus d'un côté. */
export function makeTeams(players: string[], rng: Dice): string[][] {
  if (players.some(isBot)) {
    // Bots du salon : humains et bots sont répartis à tour de rôle, pour mélanger les équipes.
    const dealt = [...shuffle(players.filter((p) => !isBot(p)), rng), ...shuffle(players.filter(isBot), rng)];
    return [dealt.filter((_, i) => i % 2 === 1), dealt.filter((_, i) => i % 2 === 0)];
  }
  const p = shuffle(players, rng);
  const half = Math.floor(p.length / 2);
  return [p.slice(0, half), p.slice(half)];
}

/**
 * Partage un montant entier entre membres : parts égales, reliquat tournant
 * (à partir de `offset`). La somme des parts vaut toujours le montant.
 */
export function splitAmount(amount: number, members: string[], offset: number): Map<string, number> {
  const n = members.length;
  const base = Math.floor(amount / n);
  let rest = amount - base * n;
  const out = new Map(members.map((m) => [m, base]));
  for (let i = 0; rest > 0; i++, rest--) {
    const m = members[(offset + i) % n]!;
    out.set(m, out.get(m)! + 1);
  }
  return out;
}

// ─── Roulette de sélection (section 5) ────────────────────────────────

/**
 * Poids de récence : le dernier jeu joué pèse 1/4, l'avant-dernier 1/2,
 * le précédent 3/4, les autres 1. Jamais zéro : un jeu n'est jamais exclu.
 */
export const RECENCY_WEIGHTS = [0.25, 0.5, 0.75] as const;

export function selectionWeights(pool: readonly GameId[], recent: readonly GameId[]): number[] {
  return pool.map((g) => {
    const i = recent.lastIndexOf(g);
    if (i < 0) return 1;
    const age = recent.length - 1 - i;
    return RECENCY_WEIGHTS[age] ?? 1;
  });
}

export function weightedPick<T>(items: readonly T[], weights: readonly number[], rng: Dice): T {
  const total = weights.reduce((a, b) => a + b, 0);
  // Tirage entier pour rester déterministe avec l'aléatoire injecté.
  const r = rng.int(0, 1_000_000) / 1_000_000 * total;
  let acc = 0;
  for (let i = 0; i < items.length; i++) {
    acc += weights[i]!;
    if (r < acc) return items[i]!;
  }
  return items[items.length - 1]!;
}

// ─── Distributions ──────────────────────────────────────────────────

export interface Give { id: string; key: string; giver: string; amount: number; reason: string; untilAt: number }

/** Destinataires possibles : les autres humains (jamais un bot). */
export const giveTargets = (players: string[], giver: string) => players.filter((h) => h !== giver && !isBot(h));

export function draftsToOut(out: BoardOut, resolutionId: string, label: string, list: AwardDraft[]) {
  if (list.length) out.awards.push({ resolutionId, list: list.map((d) => ({ ...d, label: d.label || label })) });
}
