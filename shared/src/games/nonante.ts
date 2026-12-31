/**
 * Le 99 (section 8.1) — Centrale de calcul en surchauffe.
 *
 * 2 humains : 1 bot ajouté (3 participants) ; dès 3 humains, aucun bot.
 * Paquet de 52 (joker en option), 2 cartes en main (option 3), total à 0.
 * As +1 ou +11 · 2 à 10 : valeur · Valet −10 · Dame : 0 et inverse le sens ·
 * Roi : total = 70 · Joker : +1 à +9 au choix. Le total ne dépasse jamais 99 :
 * sans coup légal (ou sur un coup illégal confirmé), le joueur perd.
 * Pénalité = valeur nominale la plus faible de la main avant repioche
 * (As 1, chiffres leur valeur, figures 10, joker 1). Fin au premier humain
 * perdant ; un bot perdant est éliminé et la partie continue.
 * Total qui tombe pile sur une dizaine X0 (10 à 90) : son auteur distribue X ;
 * total qui dépasse une dizaine X0 sans s'y arrêter : son auteur boit X
 * (de 18 à 23 : il boit 2) ; 99 pile : cul sec pour son auteur.
 */
import { CROWD, fail, isBot, shuffle, type GameDef, type GameIO } from './framework.ts';
import { MAX_PLAYERS } from '../protocol.ts';

export interface Card99 { id: string; rank: number; suit: number }
/** rank : 2..10, 11 Valet, 12 Dame, 13 Roi, 14 As, 0 Joker. */
const JOKER = 0;
const TURN_MS = 45_000;
const SHOW_MS = 1500;
const BOT_MS = 900;
const LOST_MS = 6000;
/** Deux paquets mélangés dès 7 joueurs : la pioche ne se vide pas en un tour de table. */
export const nonanteDecks = (players: number) => (players > CROWD ? 2 : 1);

/** Cul sec : compté comme le plafond d'une fiche. */
export const CUL_SEC_AMOUNT = 10;

/** Dizaine franchie vers le haut sans s'y arrêter (0 sinon). 99 pile est un cul sec, pas une dizaine franchie. */
export function crossedTens(from: number, to: number): number {
  if (to <= from || to === 99 || to % 10 === 0) return 0;
  const t = Math.floor(to / 10);
  return t > Math.floor(from / 10) ? t : 0;
}

export function penaltyValue(c: Card99): number {
  if (c.rank === JOKER || c.rank === 14) return 1;
  return c.rank >= 11 ? 10 : c.rank;
}

/** Total après la carte, ou null si l'effet n'est pas applicable (choix manquant). */
export function applyCard(total: number, c: Card99, choice?: number): number | null {
  if (c.rank === 14) return choice === 1 || choice === 11 ? total + choice : null;
  if (c.rank === JOKER) return Number.isInteger(choice) && choice! >= 1 && choice! <= 9 ? total + choice! : null;
  if (c.rank === 11) return total - 10;
  if (c.rank === 12) return total;
  if (c.rank === 13) return 70;
  return total + c.rank;
}

/** Coups légaux d'une carte : liste des (choix, nouveau total) ≤ 99. */
export function legalMoves(total: number, c: Card99): { choice?: number; total: number }[] {
  const opts = c.rank === 14 ? [1, 11] : c.rank === JOKER ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : [undefined];
  return opts.map((o) => ({ choice: o, total: applyCard(total, c, o)! })).filter((m) => m.total <= 99);
}

export interface NonanteState {
  humans: string[];
  players: string[];
  alive: string[];
  hand: number;
  deck: Card99[];
  discard: Card99[];
  hands: Record<string, Card99[]>;
  total: number;
  dir: 1 | -1;
  idx: number;
  phase: 'play' | 'show' | 'lost' | 'done';
  deadline: number | null;
  last: { by: string; card: Card99; choice?: number; from: number; to: number; tens: number | null; drink: number | null; ultime: boolean; auto: boolean } | null;
  loser: { id: string; penalty: number; hand: Card99[]; illegal: boolean } | null;
  botOut: string[];
}

const current = (s: NonanteState) => s.alive[s.idx]!;

function draw(s: NonanteState, io: GameIO): Card99 | undefined {
  if (!s.deck.length && s.discard.length) { s.deck = shuffle(s.discard, io.rng); s.discard = []; }
  return s.deck.pop();
}

function nextTurn(s: NonanteState, io: GameIO) {
  s.idx = (s.idx + s.dir + s.alive.length) % s.alive.length;
  s.phase = 'play';
  s.deadline = io.now + (isBot(current(s)) ? io.ms(BOT_MS) : TURN_MS);
}

function lose(s: NonanteState, io: GameIO, id: string, illegal: boolean) {
  const hand = s.hands[id]!;
  const penalty = Math.min(...hand.map(penaltyValue));
  if (isBot(id)) {
    // Le bot est éliminé ; le total légal reste, les humains continuent.
    s.botOut.push(id);
    s.discard.push(...hand);
    s.hands[id] = [];
    const at = s.idx;
    s.alive.splice(at, 1);
    s.idx = (at - (s.dir === 1 ? 1 : 0) + s.alive.length) % s.alive.length;
    s.last = null;
    s.loser = { id, penalty, hand, illegal };
    s.phase = 'show';
    s.deadline = io.now + io.ms(LOST_MS / 2);
    return;
  }
  s.loser = { id, penalty, hand, illegal };
  io.award('perdant', [{ playerId: id, points: penalty, reason: `Le 99 : plus de sortie, carte la plus faible = ${penalty}` }]);
  s.phase = 'lost';
  s.deadline = io.now + io.ms(LOST_MS);
}

function play(s: NonanteState, io: GameIO, id: string, cardId: string, choice: number | undefined, auto: boolean) {
  const hand = s.hands[id]!;
  const i = hand.findIndex((c) => c.id === cardId);
  if (i < 0) fail('Cette carte n’est pas dans ta main.');
  const card = hand[i]!;
  const to = applyCard(s.total, card, choice);
  if (to === null) fail(card.rank === 14 ? 'Choisis +1 ou +11.' : 'Choisis une valeur de 1 à 9.');
  if (to! > 99) { lose(s, io, id, true); return; }
  const from = s.total;
  s.total = to!;
  if (card.rank === 12) s.dir = s.dir === 1 ? -1 : 1;
  hand.splice(i, 1);
  s.discard.push(card);
  const changed = to !== from;
  const tens = changed && to! >= 10 && to! <= 90 && to! % 10 === 0 ? to! / 10 : null;
  const ultime = changed && to === 99;
  // Le bot propre au 99 ne boit pas (les bots du salon, si : ils sont dans « humans »).
  const drinker = s.humans.includes(id);
  const drink = crossedTens(from, to!) || null;
  s.last = { by: id, card, choice, from, to: to!, tens, drink, ultime, auto };
  s.loser = null;
  if (tens) io.give(`t${s.discard.length}`, id, tens, `Le 99 : total pile à ${to}`);
  if (drink && drinker) io.award(`d${s.discard.length}`, [{ playerId: id, points: drink, reason: `Le 99 : ${from} → ${to}, dizaine ${drink * 10} dépassée` }]);
  if (ultime && drinker) io.award(`u${s.discard.length}`, [{ playerId: id, points: CUL_SEC_AMOUNT, reason: 'Le 99 : 99 pile, CUL SEC !' }]);
  const c = draw(s, io);
  if (c) hand.push(c);
  s.phase = 'show';
  s.deadline = io.now + io.ms(SHOW_MS);
}

/** Choix du bot : un coup légal, en gardant parfois ses cartes de secours. */
export function botChoice(total: number, hand: Card99[], rng: { int(a: number, b: number): number }): { card: string; choice?: number } | null {
  const moves = hand.flatMap((c) => legalMoves(total, c).map((m) => ({ c, ...m })));
  if (!moves.length) return null;
  const rescue = (c: Card99) => c.rank >= 11 && c.rank <= 13;
  const keep = moves.filter((m) => !rescue(m.c));
  const pool = keep.length && rng.int(0, 4) > 0 ? keep : moves;
  // Préfère rester bas, avec un peu de hasard.
  pool.sort((a, b) => a.total - b.total);
  const pick = pool[Math.min(pool.length - 1, rng.int(0, 2))]!;
  return { card: pick.c.id, choice: pick.choice };
}

export const NONANTE: GameDef<NonanteState> = {
  id: 'nonante',
  title: 'Le 99',
  universe: 'Centrale de calcul en surchauffe : compteur géant, machines bricolées et employés dépassés.',
  rules: [
    'Pose une carte : As +1/+11, Valet −10, Dame inverse le sens, Roi met à 70.',
    'Le total ne doit jamais dépasser 99. Sans sortie, tu perds : ta carte la plus faible pour toi.',
    'Total pile sur une dizaine : tu distribues (30 → 3). Tu dépasses une dizaine : tu bois (de 18 à 23 → 2).',
    '99 pile : cul sec !',
  ],
  min: 2, max: MAX_PLAYERS,
  start(humans, _teams, io) {
    const players = humans.length === 2 ? [...humans, 'bot:0'] : [...humans];
    const deck: Card99[] = [];
    for (let d = 0; d < nonanteDecks(players.length); d++) {
      for (let su = 0; su < 4; su++) for (let r = 2; r <= 14; r++) deck.push({ id: `${r}-${su}${d ? `-${d}` : ''}`, rank: r, suit: su });
    }
    if (io.opts.joker99) deck.push({ id: 'joker-1', rank: JOKER, suit: 4 }, { id: 'joker-2', rank: JOKER, suit: 5 });
    const s: NonanteState = {
      humans, players, alive: [...players], hand: io.opts.hand99 === 2 ? 2 : 3, deck: shuffle(deck, io.rng), discard: [],
      hands: Object.fromEntries(players.map((p) => [p, []])), total: 0, dir: 1, idx: 0, phase: 'play', deadline: null, last: null, loser: null, botOut: [],
    };
    for (let k = 0; k < s.hand; k++) for (const p of players) s.hands[p]!.push(s.deck.pop()!);
    s.deadline = io.now + (isBot(current(s)) ? io.ms(BOT_MS) : TURN_MS);
    return s;
  },
  deadline: (s) => s.deadline,
  tick(s, io) {
    if (s.phase === 'show') { nextTurn(s, io); return; }
    if (s.phase === 'lost') { s.phase = 'done'; s.deadline = null; return; }
    if (s.phase !== 'play') return;
    const id = current(s);
    const hand = s.hands[id]!;
    const anyLegal = hand.some((c) => legalMoves(s.total, c).length);
    if (!anyLegal) { lose(s, io, id, false); return; }
    if (isBot(id)) {
      const m = botChoice(s.total, hand, io.rng)!;
      play(s, io, id, m.card, m.choice, false);
    } else {
      // Humain absent : on joue pour lui le coup légal le plus prudent.
      const m = hand.flatMap((c) => legalMoves(s.total, c).map((x) => ({ c, ...x }))).sort((a, b) => a.total - b.total)[0]!;
      play(s, io, id, m.c.id, m.choice, true);
    }
  },
  act(s, playerId, act: { card?: string; choice?: number; giveUp?: boolean }, io) {
    if (s.phase !== 'play') fail('Attends ton tour.');
    if (current(s) !== playerId) fail('Ce n’est pas ton tour.');
    if (act.giveUp) {
      if (s.hands[playerId]!.some((c) => legalMoves(s.total, c).length)) fail('Tu as encore une carte jouable.');
      lose(s, io, playerId, false);
      return;
    }
    play(s, io, playerId, String(act.card), act.choice === undefined ? undefined : Number(act.choice), false);
  },
  skipLabel: (s) => (s.phase === 'play' ? (isBot(current(s)) ? 'coup du bot' : 'coup joué pour le joueur absent') : s.phase === 'show' ? 'tour suivant' : s.phase === 'lost' ? 'fin du 99' : null),
  skip(s, io) { NONANTE.tick(s, io); },
  over: (s) => s.phase === 'done',
  pub(s) {
    return {
      phase: s.phase, deadline: s.deadline, total: s.total, dir: s.dir, players: s.players, alive: s.alive,
      current: s.phase === 'play' ? current(s) : null, last: s.last, loser: s.loser, botOut: s.botOut,
      handSizes: Object.fromEntries(s.players.map((p) => [p, s.hands[p]!.length])),
      deckLeft: s.deck.length,
    };
  },
  priv(s, playerId) {
    const hand = s.hands[playerId] ?? [];
    return {
      hand: hand.map((c) => ({ ...c, legal: legalMoves(s.total, c).map((m) => m.choice ?? null) })),
      myTurn: s.phase === 'play' && current(s) === playerId,
    };
  },
};
