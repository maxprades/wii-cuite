/**
 * Tribunal du mauvais goût (section 8.4) : phrases à compléter et réponses
 * absurdes, textes originaux.
 *
 * Participants : complétés à 4 par des bots (2 humains : 2 bots ; 3 : 1).
 * Seuls les humains jugent, à tour de rôle. Manche : phrase révélée, chacun
 * (hors juge) pose une carte de sa main privée, le serveur verrouille et
 * mélange, le Mac présente les réponses anonymes et numérotées, le juge
 * choisit, le gagnant distribue 2 (un bot choisit un humain au hasard).
 * Les auteurs ne sont jamais publiés avant le verdict.
 */
import { TRIBUNAL_ANSWERS, TRIBUNAL_PROMPTS } from '../content/banks/tribunal.ts';
import { CROWD, drawFresh, fail, isBot, shuffle, type GameDef, type GameIO } from './framework.ts';
import { MAX_PLAYERS } from '../protocol.ts';

export const TRIBUNAL_AMOUNT = 2;
export const TRIBUNAL_HAND = 7;
/** À plus de 6 joueurs : nombre d'audiences (les juges sont tirés au sort), sinon chacun juge. */
export const TRIBUNAL_CROWD_ROUNDS = 6;
const PROMPT_MS = 3500;
const PICK_MS = 60_000;
const JUDGE_MS = 75_000;
const VERDICT_MS = 7500;
/** Les bots posent leur carte après un court délai. */
const BOT_DELAY_MS = 1200;

export interface TribunalState {
  humans: string[];
  /** Ordre des juges (humains seulement). */
  judges: string[];
  players: string[];
  rounds: number;
  round: number;
  prompts: { id: string; text: string }[];
  deck: string[];
  discard: string[];
  hands: Record<string, string[]>;
  judge: string;
  phase: 'prompt' | 'pick' | 'judge' | 'verdict' | 'done';
  deadline: number | null;
  botAt: number | null;
  submitted: Record<string, string>;
  /** Ordre de présentation anonyme (identifiants de cartes). */
  shown: string[];
  winner: { card: string; author: string } | null;
  scores: Record<string, number>;
}

/** Bots nécessaires pour atteindre 4 participants. */
export const tribunalBots = (humans: number) => Math.max(0, 4 - humans);

function draw(s: TribunalState, io: GameIO): string {
  if (!s.deck.length) { s.deck = shuffle(s.discard, io.rng); s.discard = []; }
  return s.deck.pop()!;
}

function refill(s: TribunalState, io: GameIO) {
  for (const p of s.players) while (s.hands[p]!.length < TRIBUNAL_HAND) s.hands[p]!.push(draw(s, io));
}

/** Juges : les humains seulement (les bots du salon posent des cartes mais ne jugent pas). */
const judgesOf = (s: TribunalState) => s.judges ?? s.humans.filter((h) => !isBot(h));

function startRound(s: TribunalState, io: GameIO) {
  const j = judgesOf(s);
  s.judge = j[s.round % j.length]!;
  s.phase = 'prompt';
  s.submitted = {};
  s.shown = [];
  s.winner = null;
  s.deadline = io.now + io.ms(PROMPT_MS);
  s.botAt = null;
}

function botsPlay(s: TribunalState, io: GameIO) {
  for (const b of s.players.filter(isBot)) {
    if (s.submitted[b]) continue;
    const hand = s.hands[b]!;
    s.submitted[b] = hand.splice(io.rng.int(0, hand.length), 1)[0]!;
  }
  s.botAt = null;
}

const pickers = (s: TribunalState) => s.players.filter((p) => p !== s.judge);

function lock(s: TribunalState, io: GameIO) {
  botsPlay(s, io);
  s.shown = shuffle(Object.values(s.submitted), io.rng);
  s.phase = s.shown.length ? 'judge' : 'verdict';
  s.deadline = io.now + (s.shown.length ? JUDGE_MS : io.ms(VERDICT_MS));
}

function verdict(s: TribunalState, io: GameIO, card: string | null) {
  s.phase = 'verdict';
  s.deadline = io.now + io.ms(VERDICT_MS);
  if (card) {
    const author = Object.entries(s.submitted).find(([, c]) => c === card)![0];
    s.winner = { card, author };
    s.scores[author] = (s.scores[author] ?? 0) + 1;
    io.give(`m${s.round}`, author, TRIBUNAL_AMOUNT, 'Tribunal : réponse préférée du juge');
  }
  for (const c of Object.values(s.submitted)) s.discard.push(c);
  refill(s, io);
}

export const TRIBUNAL: GameDef<TribunalState> = {
  id: 'tribunal',
  title: 'Tribunal du mauvais goût',
  universe: 'Juge surdimensionné, réponses comme pièces à conviction, bots témoins et verdict au marteau.',
  rules: [
    'Une phrase à compléter : pose la réponse la plus drôle de ta main.',
    'Le juge choisit sa préférée parmi les réponses anonymes.',
    `L’auteur de la réponse choisie distribue ${TRIBUNAL_AMOUNT}.`,
  ],
  min: 2, max: MAX_PLAYERS,
  start(humans, _teams, io) {
    const bots = Array.from({ length: tribunalBots(humans.length) }, (_, i) => `bot:${i}`);
    const players = [...humans, ...bots];
    const real = humans.filter((h) => !isBot(h));
    const crowd = real.length > CROWD;
    const judges = crowd ? shuffle(real, io.rng) : real;
    const rounds = real.length < 4 ? real.length * 2 : crowd ? TRIBUNAL_CROWD_ROUNDS : real.length;
    const prompts = drawFresh(TRIBUNAL_PROMPTS, rounds, io.seen('tribunal-q'), io.rng).map((p) => ({ id: p.id, text: p.text }));
    const deck = shuffle(TRIBUNAL_ANSWERS.map((a) => a.id), io.rng);
    const s: TribunalState = {
      humans, judges, players, rounds: prompts.length, round: 0, prompts, deck, discard: [],
      hands: Object.fromEntries(players.map((p) => [p, []])), judge: humans[0]!, phase: 'prompt', deadline: null, botAt: null,
      submitted: {}, shown: [], winner: null, scores: Object.fromEntries(players.map((p) => [p, 0])),
    };
    refill(s, io);
    startRound(s, io);
    return s;
  },
  deadline: (s) => (s.botAt !== null && s.deadline !== null ? Math.min(s.botAt, s.deadline) : s.deadline),
  tick(s, io) {
    if (s.botAt !== null && io.now >= s.botAt && s.phase === 'pick') {
      botsPlay(s, io);
      if (pickers(s).every((p) => s.submitted[p])) lock(s, io);
      return;
    }
    switch (s.phase) {
      case 'prompt':
        s.phase = 'pick';
        s.deadline = io.now + PICK_MS;
        s.botAt = s.players.some(isBot) ? io.now + io.ms(BOT_DELAY_MS) : null;
        break;
      case 'pick': lock(s, io); break;
      case 'judge': verdict(s, io, null); break;
      case 'verdict':
        s.round++;
        if (s.round >= s.rounds) { s.phase = 'done'; s.deadline = null; } else startRound(s, io);
        break;
      default: s.deadline = null;
    }
  },
  act(s, playerId, act: { card?: string; pick?: number }, io) {
    if (act.card !== undefined) {
      if (s.phase !== 'pick') fail('Les réponses sont verrouillées.');
      if (playerId === s.judge) fail('Le juge ne pose pas de carte.');
      if (s.submitted[playerId]) fail('Ta réponse est déjà posée.');
      const hand = s.hands[playerId];
      const i = hand ? hand.indexOf(String(act.card)) : -1;
      if (i < 0) fail('Cette carte n’est pas dans ta main.');
      s.submitted[playerId] = hand!.splice(i, 1)[0]!;
      // Tous les humains ont posé : les bots posent aussitôt et on verrouille.
      if (pickers(s).every((p) => s.submitted[p] || isBot(p))) lock(s, io);
      return;
    }
    if (act.pick !== undefined) {
      if (s.phase !== 'judge') fail('Le jugement n’est pas ouvert.');
      if (playerId !== s.judge) fail('Seul le juge choisit.');
      const n = Number(act.pick);
      if (!Number.isInteger(n) || n < 0 || n >= s.shown.length) fail('Choix invalide.');
      verdict(s, io, s.shown[n]!);
      return;
    }
    fail('Action inconnue.');
  },
  skipLabel: (s) => ({ prompt: 'lecture de la phrase', pick: 'clôture des réponses', judge: 'jugement (aucun gagnant)', verdict: 'manche suivante', done: null } as const)[s.phase],
  skip(s, io) { if (s.phase === 'pick') lock(s, io); else TRIBUNAL.tick(s, io); },
  over: (s) => s.phase === 'done',
  pub(s) {
    const text = (id: string) => TRIBUNAL_ANSWERS_BY_ID.get(id) ?? '?';
    return {
      phase: s.phase, round: s.round, rounds: s.rounds, deadline: s.deadline, judge: s.judge, players: s.players,
      prompt: s.prompts[Math.min(s.round, s.prompts.length - 1)]!.text,
      submitted: s.players.filter((p) => s.submitted[p]),
      answers: s.phase === 'judge' || s.phase === 'verdict' ? s.shown.map(text) : null,
      verdict: s.phase === 'verdict' ? {
        winner: s.winner ? { text: text(s.winner.card), author: s.winner.author, index: s.shown.indexOf(s.winner.card) } : null,
        authors: s.shown.map((c) => Object.entries(s.submitted).find(([, x]) => x === c)![0]),
      } : null,
      scores: s.scores,
    };
  },
  priv(s, playerId) {
    const text = (id: string) => ({ id, text: TRIBUNAL_ANSWERS_BY_ID.get(id) ?? '?' });
    return {
      hand: (s.hands[playerId] ?? []).map(text),
      submitted: s.submitted[playerId] ? text(s.submitted[playerId]!) : null,
      judge: s.judge === playerId,
    };
  },
};

const TRIBUNAL_ANSWERS_BY_ID = new Map(TRIBUNAL_ANSWERS.map((a) => [a.id, a.text]));
