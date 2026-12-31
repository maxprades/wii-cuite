/**
 * L'Imposteur (section 8.8) — Réunion d'espions dans un train de luxe délabré.
 *
 * 3 humains ou plus, aucun bot. Chaque manche : une paire de mots proches, un
 * imposteur tiré au sort (pas deux fois de suite quand c'est possible) qui
 * reçoit le mot voisin sans étiquette de rôle. Indices à voix haute dans
 * l'ordre affiché, vote secret pour un autre humain, révélation.
 * Égalité : une nouvelle phase d'indices puis un second vote entre ex æquo ;
 * nouvelle égalité = l'imposteur s'échappe. Démasqué : il reçoit 2 ;
 * sinon il distribue 2. Les mots ne sont jamais publiés avant la révélation.
 */
import { IMPOSTEUR_PAIRS } from '../content/banks/imposteur.ts';
import { CROWD, drawFresh, fail, shuffle, type GameDef, type GameIO } from './framework.ts';
import { MAX_PLAYERS } from '../protocol.ts';

export const IMPOSTEUR_AMOUNT = 2;
const WORD_MS = 9000;
const CLUE_MS = 25_000;
/** À plus de 6 joueurs, chacun parle moins longtemps et on joue moins de manches. */
const CROWD_CLUE_MS = 15_000;
export const imposteurClueMs = (players: number) => (players > CROWD ? CROWD_CLUE_MS : CLUE_MS);
export const imposteurRoundsFor = (setting: number, players: number) => (players > 10 ? 1 : players > CROWD ? Math.min(2, setting) : setting);
const VOTE_MS = 45_000;
const REVEAL_MS = 5500;
const RESULT_MS = 7000;

export interface ImposteurState {
  players: string[];
  rounds: number;
  round: number;
  pairs: { id: string; a: string; b: string }[];
  impostor: string;
  lastImpostor: string | null;
  /** Mot de la majorité et mot de l'imposteur pour la manche. */
  words: { crowd: string; odd: string };
  phase: 'word' | 'clues' | 'vote' | 'reveal' | 'result' | 'done';
  /** Second tour après une égalité. */
  second: boolean;
  order: string[];
  speaker: number;
  candidates: string[];
  votes: Record<string, string | null>;
  deadline: number | null;
  outcome: { caught: boolean; accused: string | null; tie: boolean } | null;
}

function startRound(s: ImposteurState, io: GameIO) {
  const pair = s.pairs[s.round]!;
  const pool = s.players.length > 1 && s.lastImpostor ? s.players.filter((p) => p !== s.lastImpostor) : s.players;
  s.impostor = pool[io.rng.int(0, pool.length)]!;
  s.lastImpostor = s.impostor;
  const swap = io.rng.int(0, 2) === 1;
  s.words = swap ? { crowd: pair.b, odd: pair.a } : { crowd: pair.a, odd: pair.b };
  s.phase = 'word';
  s.second = false;
  s.order = shuffle(s.players, io.rng);
  s.speaker = 0;
  s.candidates = [...s.players];
  s.votes = {};
  s.outcome = null;
  s.deadline = io.now + WORD_MS;
}

function startClues(s: ImposteurState, io: GameIO) {
  s.phase = 'clues';
  s.speaker = 0;
  s.deadline = io.now + imposteurClueMs(s.players.length);
}

function nextSpeaker(s: ImposteurState, io: GameIO) {
  s.speaker++;
  if (s.speaker >= s.order.length) { s.phase = 'vote'; s.votes = {}; s.deadline = io.now + VOTE_MS; }
  else s.deadline = io.now + imposteurClueMs(s.players.length);
}

/** Les plus désignés (au moins un vote). */
export function topVoted(votes: Record<string, string | null>): string[] {
  const n = new Map<string, number>();
  for (const v of Object.values(votes)) if (v) n.set(v, (n.get(v) ?? 0) + 1);
  const max = Math.max(0, ...n.values());
  return max === 0 ? [] : [...n.entries()].filter(([, c]) => c === max).map(([id]) => id);
}

function closeVote(s: ImposteurState, io: GameIO) {
  for (const p of s.players) if (!(p in s.votes)) s.votes[p] = null;
  s.phase = 'reveal';
  s.deadline = io.now + io.ms(REVEAL_MS);
}

function settle(s: ImposteurState, io: GameIO) {
  const top = topVoted(s.votes);
  if (top.length > 1 && !s.second) {
    // Égalité : nouvelle phase d'indices puis second vote entre ex æquo.
    s.second = true;
    s.candidates = top;
    s.order = s.order.filter(() => true);
    startClues(s, io);
    return;
  }
  const accused = top.length === 1 ? top[0]! : null;
  const caught = accused === s.impostor;
  s.outcome = { caught, accused, tie: top.length > 1 };
  s.phase = 'result';
  s.deadline = io.now + io.ms(RESULT_MS);
  if (caught) io.award(`r${s.round}`, [{ playerId: s.impostor, points: IMPOSTEUR_AMOUNT, reason: `Imposteur démasqué (« ${s.words.odd} » au lieu de « ${s.words.crowd} »)` }]);
  else io.give(`r${s.round}`, s.impostor, IMPOSTEUR_AMOUNT, 'L’imposteur s’est échappé');
}

export const IMPOSTEUR: GameDef<ImposteurState> = {
  id: 'imposteur',
  title: 'L’Imposteur',
  universe: 'Réunion d’espions dans un train de luxe délabré : dossiers secrets et regards en coin.',
  rules: [
    'Chacun reçoit un mot secret ; l’un de vous a un mot proche, mais différent.',
    'Dans l’ordre affiché, donnez un indice court à voix haute.',
    'Votez en secret pour démasquer l’imposteur.',
    `Démasqué : il reçoit ${IMPOSTEUR_AMOUNT}. Sinon, il distribue ${IMPOSTEUR_AMOUNT}.`,
  ],
  min: 3, max: MAX_PLAYERS, humansOnly: true,
  start(players, _teams, io) {
    const pairs = drawFresh(IMPOSTEUR_PAIRS, imposteurRoundsFor(io.opts.imposteurRounds, players.length), io.seen('imposteur'), io.rng);
    const s: ImposteurState = {
      players, rounds: pairs.length, round: 0, pairs, impostor: players[0]!, lastImpostor: null, words: { crowd: '', odd: '' },
      phase: 'word', second: false, order: [], speaker: 0, candidates: [], votes: {}, deadline: null, outcome: null,
    };
    startRound(s, io);
    return s;
  },
  deadline: (s) => s.deadline,
  tick(s, io) {
    switch (s.phase) {
      case 'word': startClues(s, io); break;
      case 'clues': nextSpeaker(s, io); break;
      case 'vote': closeVote(s, io); break;
      case 'reveal': settle(s, io); break;
      case 'result':
        s.round++;
        if (s.round >= s.rounds) { s.phase = 'done'; s.deadline = null; } else startRound(s, io);
        break;
      default: s.deadline = null;
    }
  },
  act(s, playerId, act: { done?: boolean; vote?: string }, io) {
    if (!s.players.includes(playerId)) fail('Tu ne participes pas.');
    if (act.done) {
      if (s.phase !== 'clues' || s.order[s.speaker] !== playerId) fail('Ce n’est pas ton tour de parler.');
      nextSpeaker(s, io);
      return;
    }
    if (s.phase !== 'vote') fail('Le vote n’est pas ouvert.');
    if (playerId in s.votes) fail('Ton vote est déjà verrouillé.');
    const v = act.vote;
    if (typeof v !== 'string' || v === playerId || !s.candidates.includes(v)) fail('Vote invalide : choisis un autre joueur.');
    s.votes[playerId] = v!;
    if (s.players.every((p) => p in s.votes)) closeVote(s, io);
  },
  skipLabel: (s) => ({ word: 'lecture des mots', clues: 'indice suivant', vote: 'clôture du vote', reveal: 'révélation', result: 'manche suivante', done: null } as const)[s.phase],
  skip(s, io) { IMPOSTEUR.tick(s, io); },
  over: (s) => s.phase === 'done',
  pub(s) {
    const shownVotes = s.phase === 'reveal' || s.phase === 'result';
    return {
      phase: s.phase, round: s.round, rounds: s.rounds, deadline: s.deadline, second: s.second, clueMs: imposteurClueMs(s.players.length),
      order: s.order, speaker: s.speaker, candidates: s.candidates,
      voted: s.players.filter((p) => p in s.votes),
      votes: shownVotes ? s.votes : null,
      reveal: s.phase === 'result' ? { impostor: s.impostor, crowd: s.words.crowd, odd: s.words.odd, ...s.outcome! } : null,
    };
  },
  priv(s, playerId) {
    if (s.phase === 'done') return { word: null, vote: null };
    return { word: playerId === s.impostor ? s.words.odd : s.words.crowd, vote: s.votes[playerId] ?? null };
  },
};
