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

/** Aléatoire injecté par le serveur : entier dans [min, max[. */
export interface Dice { int(minInclusive: number, maxExclusive: number): number }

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

export type EffectKind = 'piege' | 'defi' | 'hasard' | 'attribution';
export type EffectPhase = 'trap' | 'ready' | 'memo' | 'play' | 'wait' | 'reveal' | 'show' | 'give' | 'result';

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
  /** Fin de la phase de jeu (heure serveur), pour afficher le temps restant. */
  playUntil?: number | null;
  result?: EffectResult | null;
}

export type EffectAct =
  | { type: 'answer'; answer: DefiAnswer }
  | { type: 'go' }
  | { type: 'pick'; value: 0 | 1 }
  | { type: 'give'; to: string };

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
  const others = s.order.filter((id) => id !== e.player);
  if (others.length === 1) return giveTo(s, others[0]!, now, t, out);
  e.phase = 'give';
  s.deadline = null;
}

function giveTo(s: BoardState, to: string, now: number, t: Timing, out: BoardOut) {
  const e = s.effect!;
  e.recipient = to;
  out.awards.push({ resolutionId: e.id, list: [{ playerId: to, points: e.outcome!.amount, from: e.player, label: e.title, reason: `${e.title} : distribution` }] });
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
export function effectAct(s: BoardState, act: EffectAct, now: number, t: Timing, rng: Dice, out: BoardOut) {
  const e = s.effect;
  if (!e) throw new EffectError('Aucune case à résoudre.');
  if (act.type === 'answer') {
    if (e.kind !== 'defi' || e.phase !== 'play') throw new EffectError('Le défi n’attend pas de réponse.');
    return resolveDefi(s, judgeDefi(e.defi!, s.secret ?? {}, act.answer, now), now, t, out);
  }
  if (act.type === 'give') {
    if (e.phase !== 'give') throw new EffectError('Aucune distribution en attente.');
    if (act.to === e.player || !s.order.includes(act.to)) throw new EffectError('Choisis un autre joueur.');
    return giveTo(s, act.to, now, t, out);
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
  switch (e.phase) {
    case 'trap': return 'animation du piège';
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
