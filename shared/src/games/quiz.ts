/**
 * Quiz de culture générale (section 8.6) — Université des génies autoproclamés.
 *
 * 10 questions, quatre propositions colorées, 20 s. Bonne réponse = 100 points
 * + bonus de vitesse 0 à 50 ; mauvaise = 0 point et 1 attribution. Pas de
 * réponse (déconnexion, passage, temps écoulé) = 0 point, sans attribution.
 * Le temps de réponse est mesuré à la réception par le serveur (heure serveur
 * d'ouverture → heure serveur de réception) : il inclut la latence réseau,
 * identique pour tous à quelques dizaines de ms près ; on ne prétend pas
 * mesurer finement quelques millisecondes.
 *
 * Équipes : chacun répond ; score d'équipe = moyenne des scores cumulés de
 * ses membres. Les attributions restent individuelles.
 */
import { QUIZ_EASY_BANK, QUIZ_FUN_BANK, QUIZ_HOUSE, type QuizCat } from '../content/banks/quiz.ts';
import { drawFresh, fail, shuffle, type GameDef, type GameIO } from './framework.ts';
import { MAX_PLAYERS } from '../protocol.ts';

export const QUIZ_ANSWER_MS = 20_000;
export const QUIZ_WRONG_AMOUNT = 1;
const READY_MS = 2600;
const REVEAL_MS = 7000;

export interface QuizQuestion { id: string; cat: QuizCat; level: number; q: string; choices: string[]; correct: number; explain: string; source: string }
type Answer = { choice: number; ms: number } | 'pass';

export interface QuizState {
  players: string[];
  teams: string[][] | null;
  questions: QuizQuestion[];
  i: number;
  phase: 'ready' | 'question' | 'reveal' | 'done';
  openAt: number;
  deadline: number | null;
  answers: Record<string, Answer>;
  scores: Record<string, number>;
  /** Gain de la dernière question, par joueur. */
  gains: Record<string, number>;
}

export function quizPoints(ms: number): number {
  return 100 + Math.max(0, Math.round(50 * (1 - ms / QUIZ_ANSWER_MS)));
}

/** Score d'équipe : moyenne des scores cumulés des membres. */
export function teamScore(team: string[], scores: Record<string, number>): number {
  return Math.round(team.reduce((a, id) => a + (scores[id] ?? 0), 0) / team.length);
}

function openQuestion(s: QuizState, io: GameIO) {
  s.phase = 'ready';
  s.answers = {};
  s.deadline = io.now + io.ms(READY_MS);
}

function reveal(s: QuizState, io: GameIO) {
  const q = s.questions[s.i]!;
  s.phase = 'reveal';
  s.gains = {};
  const wrong: string[] = [];
  for (const id of s.players) {
    const a = s.answers[id];
    if (!a || a === 'pass') { s.gains[id] = 0; continue; }
    if (a.choice === q.correct) {
      const g = quizPoints(a.ms);
      s.gains[id] = g;
      s.scores[id] = (s.scores[id] ?? 0) + g;
    } else {
      s.gains[id] = 0;
      wrong.push(id);
    }
  }
  io.award(`q${s.i}`, wrong.map((id) => ({ playerId: id, points: QUIZ_WRONG_AMOUNT, reason: `Quiz : mauvaise réponse (« ${q.choices[q.correct]} » était juste)` })));
  s.deadline = io.now + io.ms(REVEAL_MS);
}

export const QUIZ: GameDef<QuizState> = {
  id: 'quiz',
  title: 'Quiz des Génies',
  universe: 'Université des génies autoproclamés : amphithéâtre pompeux, professeur muet et diplômes douteux.',
  rules: (opts) => [
    `${opts.quizQuestions} questions, 4 réponses, 20 secondes.`,
    'Bonne réponse : 100 points + bonus de vitesse.',
    'Mauvaise réponse : 1 pour toi. Pas de réponse : rien.',
  ],
  min: 2, max: MAX_PLAYERS, teamable: true,
  start(players, teams, io) {
    // Simple et drôle d'abord ; les questions faciles classiques ne complètent que si la banque drôle est épuisée.
    const seen = io.seen('quiz');
    const funLeft = QUIZ_FUN_BANK.filter((x) => !seen.includes(x.id)).length;
    const bank = funLeft >= io.opts.quizQuestions ? QUIZ_FUN_BANK : [...QUIZ_FUN_BANK, ...QUIZ_EASY_BANK];
    // Les questions maison tombent à coup sûr pendant le premier Quiz de la soirée, puis ne reviennent plus.
    const house = QUIZ_HOUSE.filter((x) => !seen.includes(x.id)).slice(0, io.opts.quizQuestions);
    const picked = drawFresh(bank, io.opts.quizQuestions - house.length, seen, io.rng);
    for (const x of house) picked.splice(io.rng.int(0, picked.length + 1), 0, x);
    // Remises en fin de liste : drawFresh oublie les plus anciennes.
    for (const { id } of QUIZ_HOUSE) {
      const at = seen.indexOf(id);
      if (at >= 0) seen.splice(at, 1);
      if (at >= 0 || house.some((x) => x.id === id)) seen.push(id);
    }
    const questions = picked.map((x) => {
      const order = shuffle([0, 1, 2, 3], io.rng);
      const all = [x.a, ...x.wrong];
      return { id: x.id, cat: x.cat, level: x.level, q: x.q, choices: order.map((k) => all[k]!), correct: order.indexOf(0), explain: x.explain, source: x.source };
    });
    const s: QuizState = { players, teams, questions, i: 0, phase: 'ready', openAt: 0, deadline: null, answers: {}, scores: Object.fromEntries(players.map((p) => [p, 0])), gains: {} };
    openQuestion(s, io);
    return s;
  },
  deadline: (s) => s.deadline,
  tick(s, io) {
    if (s.phase === 'ready') {
      s.phase = 'question';
      s.openAt = io.now;
      s.deadline = io.now + QUIZ_ANSWER_MS;
    } else if (s.phase === 'question') {
      reveal(s, io);
    } else if (s.phase === 'reveal') {
      s.i++;
      if (s.i >= s.questions.length) { s.phase = 'done'; s.deadline = null; }
      else openQuestion(s, io);
    }
  },
  act(s, playerId, act: { choice?: number; pass?: boolean }, io) {
    if (s.phase !== 'question') fail('La question n’est pas ouverte.');
    if (!s.players.includes(playerId)) fail('Tu ne participes pas.');
    if (s.answers[playerId]) fail('Ta réponse est déjà verrouillée.');
    if (act.pass) s.answers[playerId] = 'pass';
    else {
      const c = act.choice;
      if (c === undefined || !Number.isInteger(c) || c < 0 || c > 3) fail('Réponse invalide.');
      s.answers[playerId] = { choice: c!, ms: Math.max(0, io.now - s.openAt) };
    }
    if (s.players.every((p) => s.answers[p])) reveal(s, io);
  },
  skipLabel: (s) => (s.phase === 'question' ? 'clôture de la question' : s.phase === 'reveal' || s.phase === 'ready' ? 'question suivante' : null),
  skip(s, io) {
    if (s.phase === 'question') reveal(s, io);
    else if (s.phase === 'ready' || s.phase === 'reveal') QUIZ.tick(s, io);
  },
  over: (s) => s.phase === 'done',
  pub(s) {
    const q = s.questions[Math.min(s.i, s.questions.length - 1)]!;
    const revealed = s.phase === 'reveal' || s.phase === 'done';
    return {
      phase: s.phase, i: s.i, n: s.questions.length, deadline: s.deadline, openAt: s.openAt,
      question: s.phase === 'ready' ? null : { q: q.q, choices: q.choices, cat: q.cat, level: q.level },
      answered: s.players.filter((p) => s.answers[p]),
      reveal: revealed ? {
        correct: q.correct, explain: q.explain, source: q.source, gains: s.gains,
        answers: Object.fromEntries(s.players.map((p) => { const a = s.answers[p]; return [p, !a || a === 'pass' ? null : a.choice]; })),
      } : null,
      scores: s.scores,
      teams: s.teams?.map((t) => ({ members: t, score: teamScore(t, s.scores) })) ?? null,
    };
  },
  priv(s, playerId) {
    const a = s.answers[playerId];
    return { choice: a && a !== 'pass' ? a.choice : null, passed: a === 'pass' };
  },
};
