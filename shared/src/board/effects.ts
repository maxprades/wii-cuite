/**
 * Effets des cases personnelles (cahier des charges, section 4.4), sans rendu.
 *
 * - Piège : reculer, tomber à l'étage inférieur, revenir à la bifurcation.
 *   Le déplacement forcé fait partie de la résolution : la case d'arrivée du
 *   piège n'est pas résolue (un seul effet de case par tour, aucune boucle).
 * - Défi solo : réflexe, calcul mental, mémoire ou question.
 *   Réussite = aucune attribution ; échec = 2. L'échec ne fait pas reculer.
 * - Hasard : dé, deux enveloppes ou petite roulette.
 * - Attribution : une carte qui fait recevoir, ou distribuer à un autre humain.
 *
 * Tout est déterministe à partir de l'aléatoire fourni par le serveur.
 * Les réponses attendues restent dans `BoardState.secret`, jamais publiées.
 */
import { ATTRIBUTION_CARDS } from '../content/cards.ts';
import { SOLO_QUESTIONS } from '../content/questions.ts';
import { BOARD, TIERS } from './map.ts';
import type { Pawn } from './rules.ts';
import type { BoardState, Timing } from './game.ts';
import { AUTOROUTE_LENGTH, AUTOROUTE_RULE, draw, guessOk, newDeck, type AutoroutePublic, type Guess, type PlayingCard } from './autoroute.ts';
import { MYSTERY_FREQ_SHARE, isBot } from '../games/framework.ts';
import {
  MYSTERY_RULES, MYSTERY_TITLES, emptyMysterySecret, moveMystery, mysteryQuestion, occupiedTiles, pickMystery, placeMysteries,
  type MysteryPublic, type MysteryReveal, type MysterySecret,
} from './mysteries.ts';

/**
 * Aléatoire injecté par le serveur : entier dans [min, max[.
 * `online` dit si un joueur a un téléphone connecté (un absent n'est jamais perdant d'office).
 */
export interface Dice {
  int(minInclusive: number, maxExclusive: number): number;
  online?(playerId: string): boolean;
  /** Mini-jeux : réglages, noms et vitesse des animations (fournis par le serveur). */
  opts?: import('../games/framework.ts').GameOptions;
  name?(playerId: string): string;
  speed?: number;
}

/** Montant d'un défi solo raté (section 4.4). */
export const DEFI_FAIL_AMOUNT = 2;
/** Temps de réaction maximal pour réussir le défi réflexe. */
export const REFLEX_MAX_MS = 700;
/** En dessous, l'appui est jugé anticipé (personne ne réagit aussi vite). */
export const REFLEX_MIN_MS = 90;
/** Tolérance d'horloge entre le téléphone et le serveur pour juger un faux départ. */
export const REFLEX_CLOCK_TOLERANCE_MS = 250;

// ─── Pièges ────────────────────────────────────────────────────────────

export type TrapKind = 'recul' | 'chute' | 'retour';
export interface Trap { kind: TrapKind; n: number; title: string; text: string }

/** Un piège par case Piège, dans l'ordre de la carte (de la plage au volcan). */
const TRAP_LIST: Trap[] = [
  { kind: 'recul', n: 2, title: 'Crabe pinceur', text: 'Un crabe t’attrape l’orteil : recule de 2 cases.' },
  { kind: 'retour', n: 0, title: 'Marée montante', text: 'La mer recouvre la falaise : retour à la bifurcation.' },
  { kind: 'chute', n: 0, title: 'La planche cède !', text: 'Le pont de corde lâche : chute jusqu’en bas de l’escalier.' },
  { kind: 'recul', n: 3, title: 'Liane glissante', text: 'Tu glisses sur une liane : recule de 3 cases.' },
  { kind: 'chute', n: 0, title: 'Trappe secrète', text: 'Le sol du couloir s’ouvre : chute dans la jungle.' },
  { kind: 'retour', n: 0, title: 'Rocher roulant', text: 'Un rocher dévale le couloir : retour à la bifurcation.' },
  { kind: 'recul', n: 3, title: 'Geyser', text: 'Un geyser te souffle en arrière : recule de 3 cases.' },
  { kind: 'chute', n: 0, title: 'Éboulement', text: 'La coulée de lave fait tout trembler : chute dans les ruines.' },
];

export const TRAPS: ReadonlyMap<number, Trap> = (() => {
  const ids = BOARD.tiles.filter((t) => t.kind === 'piege').map((t) => t.id);
  if (ids.length !== TRAP_LIST.length) throw new Error(`Pièges : ${ids.length} cases pour ${TRAP_LIST.length} définitions`);
  return new Map(ids.map((id, i) => [id, TRAP_LIST[i]!]));
})();

const tierOf = (tile: number) => TIERS.findIndex((t) => t.zone === BOARD.tiles[tile]!.zone);

/**
 * Où mène un piège, en reculant sur le chemin réellement emprunté (l'historique
 * reste cohérent pour l'arrivée exacte). `path` = cases parcourues, départ inclus.
 */
export function trapTarget(pawn: Pawn, trap: Trap): { pawn: Pawn; path: number[] } {
  const trail = [...pawn.trail];
  const path = [pawn.tile];
  const back = () => { trail.pop(); path.push(trail[trail.length - 1]!); };
  if (trap.kind === 'recul') {
    for (let i = 0; i < trap.n && trail.length > 1; i++) back();
  } else if (trap.kind === 'retour') {
    const fork = BOARD.forks.find((f) => f.paths.some((p) => p.includes(pawn.tile)));
    if (fork) while (trail.length > 1 && trail[trail.length - 1] !== fork.at) back();
    else for (let i = 0; i < 2 && trail.length > 1; i++) back();
  } else {
    // Chute : jusqu'à la dernière case de terrasse (hors escalier) de l'étage inférieur.
    const from = tierOf(pawn.tile);
    const landing = (id: number) => tierOf(id) < from && BOARD.tiles[id]!.deck !== 'escalier';
    while (trail.length > 1 && !landing(trail[trail.length - 1]!)) trail.pop();
    path.push(trail[trail.length - 1]!);
  }
  return { pawn: { tile: trail[trail.length - 1]!, trail }, path };
}

// ─── Défis solo ────────────────────────────────────────────────────────

export type DefiGame = 'reflexe' | 'calcul' | 'memoire' | 'question';
export const DEFI_GAMES: DefiGame[] = ['reflexe', 'calcul', 'memoire', 'question'];
export const DEFI_TITLES: Record<DefiGame, string> = {
  reflexe: 'Défi réflexe', calcul: 'Calcul mental', memoire: 'Défi mémoire', question: 'Question express',
};
/** Couleurs du défi mémoire (index 0 à 3), dans l'ordre des boutons du téléphone. */
export const MEMORY_COLORS = ['rouge', 'bleu', 'vert', 'jaune'] as const;
export const MEMORY_LENGTH = 5;

/** Ce que tout le monde voit du défi (Mac et téléphone). */
export interface DefiPublic {
  game: DefiGame;
  instruction: string;
  /** Calcul ou question : énoncé et quatre réponses. */
  text?: string;
  choices?: string[];
  /** Mémoire : longueur, et la suite seulement pendant la phase de mémorisation. */
  length?: number;
  sequence?: number[];
  /** Réflexe : heure serveur du passage au vert (publiée au début de la phase de jeu). */
  goAt?: number;
}

export interface DefiAnswer { choice?: number; sequence?: number[]; reactionMs?: number; early?: boolean }

export interface EffectSecret {
  correct?: number;
  sequence?: number[];
  goAt?: number;
  /** Enveloppe qui fait distribuer (l'autre fait recevoir). */
  envelopeGive?: 0 | 1;
  /** Autoroute : paquet restant. */
  deck?: PlayingCard[];
  /** Mystère : réponses, lancers et choix pas encore révélés. */
  mys?: MysterySecret;
}

function shuffle<T>(items: T[], rng: Dice): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(0, i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Opération de calcul mental et trois réponses proches et plausibles. */
export function makeCalc(rng: Dice): { text: string; choices: string[]; correct: number } {
  const op = rng.int(0, 3);
  let a: number, b: number, res: number, text: string;
  if (op === 0) { a = rng.int(14, 69); b = rng.int(12, 49); res = a + b; text = `${a} + ${b}`; }
  else if (op === 1) { a = rng.int(40, 99); b = rng.int(11, a - 5); res = a - b; text = `${a} − ${b}`; }
  else { a = rng.int(3, 10); b = rng.int(6, 13); res = a * b; text = `${a} × ${b}`; }
  const near = new Set<number>();
  const offsets = op === 2 ? [a, -a, b, -b, 1, -1, 2] : [10, -10, 1, -1, 2, -2, 9, 11];
  for (const o of shuffle(offsets, rng)) {
    const v = res + o;
    if (v > 0 && v !== res) near.add(v);
    if (near.size === 3) break;
  }
  const values = shuffle([res, ...near], rng);
  return { text, choices: values.map(String), correct: values.indexOf(res) };
}

export function makeDefi(game: DefiGame, rng: Dice): { pub: DefiPublic; secret: EffectSecret } {
  if (game === 'calcul') {
    const c = makeCalc(rng);
    return { pub: { game, instruction: 'Calcule de tête et touche la bonne réponse.', text: c.text, choices: c.choices }, secret: { correct: c.correct } };
  }
  if (game === 'question') {
    const q = SOLO_QUESTIONS[rng.int(0, SOLO_QUESTIONS.length)]!;
    const order = shuffle([0, 1, 2, 3], rng);
    return {
      pub: { game, instruction: 'Touche la bonne réponse avant la fin du temps.', text: q.text, choices: order.map((i) => q.choices[i]!) },
      secret: { correct: order.indexOf(0) },
    };
  }
  if (game === 'memoire') {
    const sequence = Array.from({ length: MEMORY_LENGTH }, () => rng.int(0, 4));
    return { pub: { game, instruction: 'Retiens la suite de couleurs, puis refais-la sur ton téléphone.', length: MEMORY_LENGTH }, secret: { sequence } };
  }
  return { pub: { game, instruction: 'Touche dès que le feu passe au VERT. Pas avant !' }, secret: {} };
}

export interface DefiVerdict { success: boolean; answer: string; given: string | null }

const colorsLabel = (seq: number[]) => seq.map((c) => MEMORY_COLORS[c] ?? '?').join(', ');

/** Juge une réponse. `receivedAt` = heure serveur de réception (faux départ du réflexe). */
export function judgeDefi(pub: DefiPublic, secret: EffectSecret, a: DefiAnswer, receivedAt: number): DefiVerdict {
  if (pub.game === 'calcul' || pub.game === 'question') {
    const answer = pub.choices![secret.correct!]!;
    const given = a.choice !== undefined ? pub.choices![a.choice] ?? null : null;
    return { success: a.choice === secret.correct, answer, given };
  }
  if (pub.game === 'memoire') {
    const seq = secret.sequence!;
    const given = a.sequence ?? [];
    return { success: given.length === seq.length && given.every((c, i) => c === seq[i]), answer: colorsLabel(seq), given: colorsLabel(given) };
  }
  const goAt = secret.goAt ?? 0;
  const early = a.early === true || receivedAt < goAt - REFLEX_CLOCK_TOLERANCE_MS || (a.reactionMs ?? 0) < REFLEX_MIN_MS;
  if (early) return { success: false, answer: `moins de ${REFLEX_MAX_MS} ms`, given: 'faux départ' };
  const ms = Math.round(a.reactionMs ?? Infinity);
  return { success: ms <= REFLEX_MAX_MS, answer: `moins de ${REFLEX_MAX_MS} ms`, given: `${ms} ms` };
}

// ─── Hasard et cartes ──────────────────────────────────────────────────

export type HasardGame = 'de' | 'enveloppes' | 'roulette';
export const HASARD_GAMES: HasardGame[] = ['de', 'enveloppes', 'roulette'];
export const HASARD_TITLES: Record<HasardGame, string> = { de: 'Le dé du destin', enveloppes: 'Les deux enveloppes', roulette: 'La petite roulette' };

export interface Outcome { mode: 'take' | 'give' | 'none'; amount: number; label: string }
const take = (n: number): Outcome => ({ mode: 'take', amount: n, label: `Tu prends ${n}` });
const give = (n: number): Outcome => ({ mode: 'give', amount: n, label: `Tu distribues ${n}` });
const none: Outcome = { mode: 'none', amount: 0, label: 'Rien cette fois' };

/** Dé du destin : 1–2 tu prends 2, 3–4 rien, 5–6 tu distribues 2. */
export const dieOutcome = (v: number): Outcome => (v <= 2 ? take(2) : v <= 4 ? none : give(2));
/** Six cases de la petite roulette, dans l'ordre du cadran. */
export const ROULETTE_SEGMENTS: readonly Outcome[] = [take(1), give(2), take(2), none, give(3), take(3)];
export const ENVELOPES: readonly [Outcome, Outcome] = [give(2), take(2)];

// ─── Effet en cours sur le plateau ─────────────────────────────────────

export type EffectKind = 'piege' | 'defi' | 'hasard' | 'attribution' | 'autoroute' | 'mystere';
export type EffectPhase = 'trap' | 'intro' | 'ready' | 'memo' | 'play' | 'wait' | 'reveal' | 'show' | 'give' | 'result';

export interface EffectResult {
  /** null = sans enjeu (hasard, carte) ; vrai/faux pour un défi. */
  success: boolean | null;
  skipped: boolean;
  summary: string;
  answer?: string | null;
  given?: string | null;
}

/** Effet public de la case : tout le monde le voit (sauf les réponses attendues). */
export interface Effect {
  /** Identifiant de résolution (plafond des fiches). */
  id: string;
  kind: EffectKind;
  player: string;
  tile: number;
  phase: EffectPhase;
  title: string;
  text: string;
  trap?: { kind: TrapKind; from: number; to: number };
  defi?: DefiPublic;
  hasard?: { game: HasardGame; value?: number; picked?: 0 | 1; envelopes?: [Outcome, Outcome] };
  /** Résultat tiré (hasard après le tirage, carte dès le début). */
  outcome?: Outcome | null;
  recipient?: string | null;
  /** Qui distribue (mystère : le gagnant ; sinon le joueur actif). */
  giver?: string | null;
  autoroute?: AutoroutePublic;
  mystery?: MysteryPublic;
  /** Fin de la phase de jeu (heure serveur), pour afficher le temps restant. */
  playUntil?: number | null;
  result?: EffectResult | null;
}

export type EffectAct =
  | { type: 'answer'; answer: DefiAnswer }
  | { type: 'go' }
  | { type: 'pick'; value: 0 | 1 }
  | { type: 'give'; to: string }
  | { type: 'guess'; value: Guess }
  | { type: 'buzz'; reactionMs?: number; early?: boolean }
  | { type: 'roll' }
  | { type: 'chest'; value: 0 | 1 | 2 };

/** Attribution produite par une case ; le serveur la transforme en fiche. */
export interface AwardDraft { playerId: string; points: number; from: string | null; label: string; reason: string }
export interface BoardOut { awards: { resolutionId: string; list: AwardDraft[] }[] }
export const newBoardOut = (): BoardOut => ({ awards: [] });

export class EffectError extends Error {}

/** Démarre l'effet de la case d'arrivée. Renvoie faux si la case n'a pas d'effet personnel. */
export function startEffect(s: BoardState, now: number, t: Timing, rng: Dice): boolean {
  const landed = s.landed;
  if (!landed) return false;
  const player = s.order[s.current]!;
  const base = { id: `fx:${s.turn}`, player, tile: landed.tile, outcome: null, recipient: null, result: null, playUntil: null };
  s.secret = null;
  if (!s.hidden) s.hidden = placeMysteries(rng, occupiedTiles(s), MYSTERY_FREQ_SHARE[rng.opts?.mysteryFreq ?? 'normal']);
  if (landed.kind === 'normal' && s.hidden.spots.includes(landed.tile)) return startMystery(s, now, t, rng);
  if (landed.kind === 'autoroute') {
    const deck = newDeck(rng);
    s.secret = { deck };
    s.effect = {
      ...base, kind: 'autoroute', phase: 'play', title: 'L’Autoroute', text: `Réussis 4 prédictions Plus ou Moins d’affilée. ${AUTOROUTE_RULE}`,
      autoroute: { cards: [draw(deck, rng)], attempt: 1, last: null, total: 0 },
    };
    s.deadline = null;
    return true;
  }
  if (landed.kind === 'piege') {
    const trap = TRAPS.get(landed.tile)!;
    const r = trapTarget(s.pawns[player]!, trap);
    s.pawns[player] = r.pawn;
    const fall = trap.kind === 'chute';
    const stepMs = fall ? t.fallMs : t.stepMs;
    s.anim = { path: r.path, start: now, stepMs, bounced: 0, style: fall ? 'fall' : 'back' };
    s.effect = { ...base, kind: 'piege', phase: 'trap', title: trap.title, text: trap.text, trap: { kind: trap.kind, from: landed.tile, to: r.pawn.tile } };
    s.deadline = now + (r.path.length - 1) * stepMs + t.trapAfterMs;
    return true;
  }
  if (landed.kind === 'defi') {
    const game = DEFI_GAMES[rng.int(0, DEFI_GAMES.length)]!;
    const d = makeDefi(game, rng);
    s.secret = d.secret;
    s.effect = { ...base, kind: 'defi', phase: 'ready', title: DEFI_TITLES[game], text: d.pub.instruction, defi: d.pub };
    s.deadline = now + t.readyMs;
    return true;
  }
  if (landed.kind === 'hasard') {
    const game = HASARD_GAMES[rng.int(0, HASARD_GAMES.length)]!;
    const text = game === 'de' ? 'Lance le dé : 1–2 tu prends 2 · 3–4 rien · 5–6 tu distribues 2.'
      : game === 'enveloppes' ? 'Une enveloppe fait distribuer 2, l’autre fait prendre 2. Choisis !'
      : 'Lance la roulette et croise les doigts.';
    if (game === 'enveloppes') s.secret = { envelopeGive: rng.int(0, 2) as 0 | 1 };
    s.effect = { ...base, kind: 'hasard', phase: 'wait', title: HASARD_TITLES[game], text, hasard: { game } };
    s.deadline = null;
    return true;
  }
  if (landed.kind === 'attribution') {
    const card = ATTRIBUTION_CARDS[rng.int(0, ATTRIBUTION_CARDS.length)]!;
    const outcome = card.mode === 'take' ? take(card.amount) : give(card.amount);
    s.effect = { ...base, kind: 'attribution', phase: 'show', title: card.title, text: card.text, outcome };
    s.deadline = now + t.cardMs;
    return true;
  }
  return false;
}

function finish(s: BoardState, result: EffectResult, now: number, t: Timing) {
  const e = s.effect!;
  e.phase = 'result';
  e.result = result;
  e.playUntil = null;
  s.deadline = now + t.resultMs;
}

/** Le hasard ou la carte a parlé : on reçoit, on distribue, ou rien. */
function settle(s: BoardState, now: number, t: Timing, out: BoardOut) {
  const e = s.effect!;
  const o = e.outcome!;
  if (o.mode === 'none') return finish(s, { success: null, skipped: false, summary: o.label }, now, t);
  if (o.mode === 'take') {
    out.awards.push({ resolutionId: e.id, list: [{ playerId: e.player, points: o.amount, from: null, label: e.title, reason: e.title }] });
    return finish(s, { success: null, skipped: false, summary: o.label }, now, t);
  }
  const giver = e.giver ?? e.player;
  // On ne distribue jamais à un bot du salon.
  const others = s.order.filter((id) => id !== giver && !isBot(id));
  if (others.length === 0) return finish(s, { success: null, skipped: false, summary: o.label }, now, t);
  if (others.length === 1) return giveTo(s, others[0]!, now, t, out);
  e.phase = 'give';
  s.deadline = null;
}

function giveTo(s: BoardState, to: string, now: number, t: Timing, out: BoardOut) {
  const e = s.effect!;
  e.recipient = to;
  out.awards.push({ resolutionId: e.id, list: [{ playerId: to, points: e.outcome!.amount, from: e.giver ?? e.player, label: e.title, reason: `${e.title} : distribution` }] });
  finish(s, { success: null, skipped: false, summary: `${e.outcome!.amount} pour le joueur choisi` }, now, t);
}

function resolveDefi(s: BoardState, v: DefiVerdict, now: number, t: Timing, out: BoardOut, timeout = false) {
  const e = s.effect!;
  if (!v.success) {
    out.awards.push({ resolutionId: e.id, list: [{ playerId: e.player, points: DEFI_FAIL_AMOUNT, from: null, label: e.title, reason: `${e.title} raté` }] });
  }
  const summary = v.success ? 'Réussi ! Rien à boire.' : timeout ? `Temps écoulé : ${DEFI_FAIL_AMOUNT} pour toi` : `Raté : ${DEFI_FAIL_AMOUNT} pour toi`;
  // La suite de couleurs redevient visible avec le résultat.
  if (e.defi?.game === 'memoire') e.defi.sequence = s.secret?.sequence;
  finish(s, { success: v.success, skipped: false, summary, answer: v.answer, given: v.given }, now, t);
}

/** Transition d'un effet arrivé à échéance. Renvoie vrai si l'effet est terminé (joueur suivant). */
export function effectTick(s: BoardState, now: number, t: Timing, rng: Dice, out: BoardOut): boolean {
  const e = s.effect;
  if (!e || e.phase === 'trap' || e.phase === 'result') return true;
  if (e.kind === 'autoroute') { autorouteNext(s, now, t, rng); return false; }
  if (e.kind === 'mystere') { mysteryTick(s, now, t, rng, out); return false; }
  if (e.phase === 'ready' && e.defi) {
    if (e.defi.game === 'memoire') {
      e.phase = 'memo';
      e.defi.sequence = [...s.secret!.sequence!];
      s.deadline = now + t.memoMs;
      return false;
    }
    startPlay(s, now, t, rng);
    return false;
  }
  if (e.phase === 'memo' && e.defi) {
    delete e.defi.sequence;
    startPlay(s, now, t, rng);
    return false;
  }
  if (e.phase === 'play' && e.defi) {
    const v = judgeDefi(e.defi, s.secret ?? {}, {}, now);
    resolveDefi(s, { success: false, answer: v.answer, given: null }, now, t, out, true);
    return false;
  }
  if (e.phase === 'reveal' || e.phase === 'show') {
    settle(s, now, t, out);
    return false;
  }
  s.deadline = null;
  return false;
}

function startPlay(s: BoardState, now: number, t: Timing, rng: Dice) {
  const e = s.effect!;
  e.phase = 'play';
  const game = e.defi!.game;
  if (game === 'reflexe') {
    const goAt = now + rng.int(t.reflexMinWaitMs, t.reflexMaxWaitMs + 1);
    s.secret = { ...s.secret, goAt };
    e.defi!.goAt = goAt;
    e.playUntil = goAt + t.reflexWindowMs;
  } else {
    e.playUntil = now + (game === 'calcul' ? t.calcMs : game === 'question' ? t.questionMs : t.memoryMs);
  }
  s.deadline = e.playUntil;
}

/** Action du joueur actif sur l'effet en cours (réponse, lancer, enveloppe, destinataire). */
export function effectAct(s: BoardState, act: EffectAct, now: number, t: Timing, rng: Dice, out: BoardOut, playerId?: string) {
  const e = s.effect;
  if (!e) throw new EffectError('Aucune case à résoudre.');
  const who = playerId ?? e.player;
  if (act.type === 'give') {
    if (e.phase !== 'give') throw new EffectError('Aucune distribution en attente.');
    const giver = e.giver ?? e.player;
    if (who !== giver) throw new EffectError('C’est à l’autre joueur de choisir.');
    if (act.to === giver || !s.order.includes(act.to) || isBot(act.to)) throw new EffectError('Choisis un autre joueur.');
    return giveTo(s, act.to, now, t, out);
  }
  if (e.kind === 'mystere') return mysteryAct(s, who, act, now, t, rng, out);
  if (who !== e.player) throw new EffectError('Ce n’est pas ton tour.');
  if (act.type === 'guess') {
    if (e.kind !== 'autoroute' || e.phase !== 'play') throw new EffectError('L’Autoroute n’attend pas de choix.');
    return autorouteGuess(s, act.value, now, t, rng, out);
  }
  if (act.type === 'answer') {
    if (e.kind !== 'defi' || e.phase !== 'play') throw new EffectError('Le défi n’attend pas de réponse.');
    return resolveDefi(s, judgeDefi(e.defi!, s.secret ?? {}, act.answer, now), now, t, out);
  }
  if (e.kind !== 'hasard' || e.phase !== 'wait') throw new EffectError('Le hasard n’attend rien de toi.');
  const h = e.hasard!;
  if (h.game === 'enveloppes') {
    if (act.type !== 'pick') throw new EffectError('Choisis une enveloppe.');
    const g = s.secret?.envelopeGive ?? 0;
    const envelopes: [Outcome, Outcome] = g === 0 ? [ENVELOPES[0], ENVELOPES[1]] : [ENVELOPES[1], ENVELOPES[0]];
    h.picked = act.value;
    h.envelopes = envelopes;
    e.outcome = envelopes[act.value];
    e.phase = 'reveal';
    s.deadline = now + t.revealMs;
    return;
  }
  if (act.type !== 'go') throw new EffectError('Action inattendue.');
  if (h.game === 'de') {
    h.value = rng.int(1, 7);
    e.outcome = dieOutcome(h.value);
    s.deadline = now + t.diceMs + t.revealMs;
  } else {
    h.value = rng.int(0, ROULETTE_SEGMENTS.length);
    e.outcome = ROULETTE_SEGMENTS[h.value]!;
    s.deadline = now + t.spinMs + t.revealMs;
  }
  e.phase = 'reveal';
}

/** Ce que ferait Passer sur l'effet en cours (libellé), ou null. */
export function effectSkipLabel(s: BoardState): string | null {
  const e = s.effect;
  if (!e) return null;
  if (e.kind === 'autoroute') return e.phase === 'play' ? 'fin de l’Autoroute (sans pénalité de plus)' : e.phase === 'result' ? 'annonce du résultat' : 'révélation de la carte';
  if (e.kind === 'mystere') {
    const m = e.mystery!;
    if (e.phase === 'intro') return 'présentation du mystère';
    if (e.phase === 'play') return m.type === 'des' ? 'dés lancés pour les absents' : 'clôture du mystère (sans pénalité pour les absents)';
    if (e.phase === 'reveal') return 'révélation des dés';
  }
  switch (e.phase) {
    case 'trap': return 'animation du piège';
    case 'intro': return 'présentation';
    case 'ready': case 'memo': case 'play': return 'défi passé (aucune attribution)';
    case 'wait': return e.hasard?.game === 'enveloppes' ? 'enveloppe de gauche choisie pour lui' : 'tirage fait pour lui';
    case 'reveal': return 'révélation du hasard';
    case 'show': return 'lecture de la carte';
    case 'give': return 'distribution annulée';
    case 'result': return 'annonce du résultat';
  }
}

/** Passer sur l'effet en cours : jamais de punition, le jeu reste cohérent. */
export function effectSkip(s: BoardState, now: number, t: Timing, rng: Dice, out: BoardOut) {
  const e = s.effect!;
  if (e.kind === 'autoroute' && e.phase === 'play') {
    return finish(s, { success: null, skipped: true, summary: 'Autoroute terminée, sans pénalité supplémentaire.' }, now, t);
  }
  if (e.kind === 'mystere' && e.phase === 'play') return mysteryClose(s, now, t, rng, out, true);
  switch (e.phase) {
    case 'trap': {
      const a = s.anim;
      if (a) {
        const end = a.start + (a.path.length - 1) * a.stepMs;
        if (end > now) a.start -= end - now;
      }
      s.deadline = now;
      return;
    }
    case 'ready': case 'memo': case 'play':
      if (e.defi) delete e.defi.sequence;
      return finish(s, { success: null, skipped: true, summary: 'Défi passé : aucune attribution.' }, now, t);
    case 'wait':
      return effectAct(s, e.hasard?.game === 'enveloppes' ? { type: 'pick', value: 0 } : { type: 'go' }, now, t, rng, out);
    case 'give':
      return finish(s, { success: null, skipped: true, summary: 'Distribution annulée.' }, now, t);
    default:
      s.deadline = now;
  }
}

// ─── Autoroute ─────────────────────────────────────────────────────────

function autorouteGuess(s: BoardState, g: Guess, now: number, t: Timing, rng: Dice, out: BoardOut) {
  const e = s.effect!;
  const a = e.autoroute!;
  const ref = a.cards[a.cards.length - 1]!;
  const card = draw(s.secret!.deck ??= newDeck(rng), rng);
  const ok = guessOk(ref, card, g);
  const position = a.cards.length + 1;
  a.cards.push(card);
  a.last = { guess: g, ok, card, position, penalty: ok ? 0 : position };
  if (!ok) {
    a.total += position;
    out.awards.push({ resolutionId: e.id, list: [{ playerId: e.player, points: position, from: null, label: e.title, reason: `Autoroute : erreur à la carte ${position}` }] });
  }
  e.phase = 'reveal';
  s.deadline = now + t.revealMs;
}

/** Après la révélation : carte suivante, autoroute réussie, ou nouvelle autoroute après une erreur. */
function autorouteNext(s: BoardState, now: number, t: Timing, rng: Dice) {
  const e = s.effect!;
  const a = e.autoroute!;
  if (e.phase !== 'reveal' || !a.last) { s.deadline = null; return; }
  if (a.last.ok && a.cards.length >= AUTOROUTE_LENGTH) {
    const summary = a.attempt === 1 ? 'Autoroute réussie du premier coup !' : `Autoroute réussie après ${a.attempt} essais (${a.total} au total).`;
    return finish(s, { success: true, skipped: false, summary }, now, t);
  }
  if (!a.last.ok) {
    a.cards = [draw(s.secret!.deck ??= newDeck(rng), rng)];
    a.attempt++;
  }
  e.phase = 'play';
  s.deadline = null;
}

// ─── Mystères ──────────────────────────────────────────────────────────

function startMystery(s: BoardState, now: number, t: Timing, rng: Dice): boolean {
  const landed = s.landed!;
  const h = s.hidden!;
  const type = pickMystery(h, rng);
  moveMystery(h, landed.tile, occupiedTiles(s), rng);
  const mys = emptyMysterySecret();
  s.secret = { mys };
  if (type === 'coffres') mys.trapped = rng.int(0, 3);
  s.effect = {
    id: `fx:${s.turn}`, kind: 'mystere', player: s.order[s.current]!, tile: landed.tile, phase: 'intro',
    title: MYSTERY_TITLES[type], text: MYSTERY_RULES[type], outcome: null, recipient: null, giver: null, result: null, playUntil: null,
    mystery: { type, participants: [...s.order], done: [] },
  };
  s.deadline = now + t.mysteryIntroMs;
  return true;
}

function mysteryTick(s: BoardState, now: number, t: Timing, rng: Dice, out: BoardOut) {
  const e = s.effect!;
  const m = e.mystery!;
  const mys = s.secret!.mys!;
  if (e.phase === 'intro') {
    e.phase = 'play';
    m.done = [];
    if (m.type === 'buzzer') {
      m.goAt = now + rng.int(t.reflexMinWaitMs, t.reflexMaxWaitMs + 1);
      e.playUntil = m.goAt + t.buzzerWindowMs;
    } else if (m.type === 'des') {
      m.rounds = [];
      m.round = { purpose: 'all', players: [...m.participants] };
      e.playUntil = now + t.diceWaitMs;
    } else if (m.type === 'question' || m.type === 'calcul') {
      const q = m.type === 'calcul' ? makeCalc(rng) : mysteryQuestion(rng);
      m.question = { text: q.text, choices: q.choices };
      mys.correct = q.correct;
      e.playUntil = now + (m.type === 'calcul' ? t.calcMs : t.questionMs);
    } else {
      e.playUntil = now + t.chestMs;
    }
    s.deadline = e.playUntil;
    return;
  }
  if (e.phase === 'play') return mysteryClose(s, now, t, rng, out, false);
  if (e.phase === 'reveal' && m.type === 'des') return diceNext(s, now, t, out);
  s.deadline = null;
}

const isOnline = (rng: Dice, id: string) => rng.online?.(id) ?? true;

function mysteryAct(s: BoardState, who: string, act: EffectAct, now: number, t: Timing, rng: Dice, out: BoardOut) {
  const e = s.effect!;
  const m = e.mystery!;
  const mys = s.secret!.mys!;
  if (e.phase !== 'play') throw new EffectError('Le mystère n’attend rien pour l’instant.');
  if (!m.participants.includes(who)) throw new EffectError('Tu ne participes pas à ce mystère.');
  const players = m.type === 'des' ? m.round!.players : m.participants;
  if (!players.includes(who)) throw new EffectError('Pas de relance pour toi : attends les autres.');
  if (m.done.includes(who)) return;
  if (m.type === 'buzzer') {
    if (act.type !== 'buzz') throw new EffectError('Appuie sur le buzzer.');
    // Les pressions avant le vrai départ sont ignorées (pas de pénalité de feinte).
    const early = act.early === true || now < (m.goAt ?? 0) - REFLEX_CLOCK_TOLERANCE_MS || (act.reactionMs ?? 0) < REFLEX_MIN_MS;
    if (early) return;
    mys.pressed[who] = Math.round(act.reactionMs ?? 9999);
  } else if (m.type === 'des') {
    if (act.type !== 'roll') throw new EffectError('Lance tes dés.');
    mys.rolls[who] = [rng.int(1, 7), rng.int(1, 7)];
  } else if (m.type === 'question' || m.type === 'calcul') {
    if (act.type !== 'answer' || act.answer.choice === undefined) throw new EffectError('Choisis une réponse.');
    mys.answers[who] = { choice: act.answer.choice, ms: Math.max(0, Math.round(act.answer.reactionMs ?? 99_999)) };
  } else {
    if (act.type !== 'chest') throw new EffectError('Choisis un coffre.');
    mys.picks[who] = act.value;
  }
  m.done.push(who);
  const waiting = players.filter((id) => !m.done.includes(id) && isOnline(rng, id));
  if (waiting.length === 0) mysteryClose(s, now, t, rng, out, false);
}

/** Fin de la phase de jeu : tout le monde a agi, le temps est écoulé, ou Passer (forced). */
function mysteryClose(s: BoardState, now: number, t: Timing, rng: Dice, out: BoardOut, forced: boolean) {
  const e = s.effect!;
  const m = e.mystery!;
  const mys = s.secret!.mys!;
  const name = e.id;
  const take = (ids: string[], n: number, reason: string) => {
    if (ids.length) out.awards.push({ resolutionId: name, list: ids.map((id) => ({ playerId: id, points: n, from: null, label: e.title, reason })) });
  };
  const lines: MysteryReveal['lines'] = [];
  if (m.type === 'des') {
    // Les absents (ou Passer) : le serveur lance pour eux, c'est du pur hasard.
    for (const id of m.round!.players) if (!mys.rolls[id]) mys.rolls[id] = [rng.int(1, 7), rng.int(1, 7)];
    m.rounds!.push({ ...m.round!, rolls: Object.fromEntries(m.round!.players.map((id) => [id, mys.rolls[id]!])) });
    e.phase = 'reveal';
    e.playUntil = null;
    s.deadline = now + t.diceMs + t.revealMs;
    return;
  }
  if (m.type === 'buzzer') {
    const ranked = Object.entries(mys.pressed).sort((a, b) => a[1] - b[1]);
    const missing = m.participants.filter((id) => mys.pressed[id] === undefined);
    // Sans appui alors que le téléphone est connecté : dernier (sauf Passer). Hors ligne : jamais perdant d'office.
    const slow = forced ? [] : missing.filter((id) => isOnline(rng, id));
    const losers = slow.length ? slow : ranked.length >= 2 ? [ranked[ranked.length - 1]![0]] : [];
    ranked.forEach(([id, ms], i) => lines.push({ playerId: id, text: `${i + 1}. ${ms} ms`, tone: losers.includes(id) ? 'bad' : i === 0 ? 'good' : 'neutral' }));
    for (const id of missing) lines.push({ playerId: id, text: slow.includes(id) ? 'pas appuyé' : 'absent', tone: slow.includes(id) ? 'bad' : 'neutral' });
    take(losers, 2, 'Buzzer : le plus lent');
    m.reveal = { lines, star: ranked[0]?.[0], note: losers.length ? undefined : 'Pas assez de réactions pour désigner un dernier.' };
    return finish(s, { success: null, skipped: forced, summary: losers.length ? 'Le plus lent reçoit 2.' : 'Résultat neutre.' }, now, t);
  }
  if (m.type === 'question' || m.type === 'calcul') {
    const right = Object.entries(mys.answers).filter(([, a]) => a.choice === mys.correct).sort((a, b) => a[1].ms - b[1].ms);
    const wrong = Object.entries(mys.answers).filter(([, a]) => a.choice !== mys.correct).map(([id]) => id);
    for (const id of m.participants) {
      const a = mys.answers[id];
      if (!a) lines.push({ playerId: id, text: 'pas de réponse', tone: 'neutral' });
      else if (a.choice === mys.correct) lines.push({ playerId: id, text: `juste · ${(a.ms / 1000).toFixed(1)} s`, tone: 'good' });
      else lines.push({ playerId: id, text: 'faux : 1', tone: 'bad' });
    }
    take(wrong, 1, `${e.title} : mauvaise réponse`);
    const winner = right[0]?.[0];
    m.reveal = { lines, star: winner, correct: mys.correct, answers: Object.fromEntries(Object.entries(mys.answers).map(([id, a]) => [id, a.choice])), note: winner ? undefined : 'Personne n’a trouvé.' };
    if (winner) {
      e.giver = winner;
      e.outcome = { mode: 'give', amount: 2, label: 'Distribue 2' };
      return settle(s, now, t, out);
    }
    return finish(s, { success: null, skipped: forced, summary: 'Personne n’a trouvé.' }, now, t);
  }
  // Trois coffres : un seul piégé, commun à tous.
  const trapped = mys.trapped ?? 0;
  const losers = Object.entries(mys.picks).filter(([, c]) => c === trapped).map(([id]) => id);
  for (const id of m.participants) {
    const c = mys.picks[id];
    lines.push({ playerId: id, text: c === undefined ? 'aucun coffre' : `coffre ${c + 1}${c === trapped ? ' : piégé !' : ''}`, tone: c === undefined ? 'neutral' : c === trapped ? 'bad' : 'good' });
  }
  take(losers, 2, 'Trois Coffres : coffre piégé');
  m.reveal = { lines, trapped, picks: { ...mys.picks } };
  finish(s, { success: null, skipped: forced, summary: losers.length ? 'Le coffre piégé donne 2.' : 'Personne n’a ouvert le coffre piégé !' }, now, t);
}

const total = (r: [number, number]) => r[0] + r[1];

/** Dés collectifs : après une manche révélée, relance des égalités ou règlement. */
function diceNext(s: BoardState, now: number, t: Timing, out: BoardOut) {
  const e = s.effect!;
  const m = e.mystery!;
  const mys = s.secret!.mys!;
  const r = m.rounds![m.rounds!.length - 1]!;
  const sums = r.players.map((id) => [id, total(r.rolls[id]!)] as const);
  const min = Math.min(...sums.map(([, v]) => v)), max = Math.max(...sums.map(([, v]) => v));
  const lows = sums.filter(([, v]) => v === min).map(([id]) => id);
  const highs = sums.filter(([, v]) => v === max).map(([id]) => id);
  const queue = m.queue ?? [];
  const again = (purpose: 'all' | 'low' | 'high', players: string[]) => {
    m.round = { purpose, players };
    m.done = [];
    mys.rolls = {};
    e.phase = 'play';
    e.playUntil = now + t.diceWaitMs;
    s.deadline = e.playUntil;
  };
  if (min === max && r.players.length > 1) return again(r.purpose, r.players);
  if (r.purpose === 'all' || r.purpose === 'low') { if (lows.length === 1) m.low = lows[0]; else queue.unshift({ purpose: 'low', players: lows }); }
  if (r.purpose === 'all' || r.purpose === 'high') { if (highs.length === 1) m.high = highs[0]; else queue.push({ purpose: 'high', players: highs }); }
  // Une relance pour le plus bas ne doit pas annuler une relance déjà prévue pour le plus haut.
  const next = queue.shift();
  m.queue = queue;
  if (next) return again(next.purpose, next.players);
  const lines: MysteryReveal['lines'] = m.participants.map((id) => {
    const last = [...m.rounds!].reverse().find((x) => x.rolls[id]);
    const v = last ? total(last.rolls[id]!) : 0;
    return { playerId: id, text: `${v}`, tone: id === m.low ? 'bad' : id === m.high ? 'good' : 'neutral' };
  });
  m.reveal = { lines, star: m.high };
  // Le plus bas reçoit 2 ; le plus haut distribue 2.
  if (m.low) out.awards.push({ resolutionId: e.id, list: [{ playerId: m.low, points: 2, from: null, label: e.title, reason: 'Dés collectifs : plus petit total' }] });
  e.giver = m.high ?? null;
  e.outcome = { mode: 'give', amount: 2, label: 'Distribue 2' };
  if (m.high) return settle(s, now, t, out);
  finish(s, { success: null, skipped: false, summary: 'Fin des dés.' }, now, t);
}
