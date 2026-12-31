/**
 * J'ai déjà / Je n'ai jamais (section 8.5) — Villa de téléréalité kitsch.
 *
 * Pour chaque affirmation : choix secret Déjà / Jamais / passer, verrouillé ;
 * révélation des deux groupes ; roulette Déjà ou Jamais dont les parts
 * suivent le nombre de joueurs de chaque groupe (une part par joueur, décidée
 * par le serveur à la fermeture ; deux groupes vides : moitié-moitié) ; chaque humain du groupe désigné
 * reçoit 2. Groupe vide : rien, pas de relance. Un passage ne place dans
 * aucun groupe. Pas de vote accusatoire ni de pénalité de passage.
 */
import { JAMAIS_BANK, JAMAIS_HARD_BANK, JAMAIS_HOUSE } from '../content/banks/jamais.ts';
import { drawFresh, fail, type GameDef, type GameIO } from './framework.ts';
import { MAX_PLAYERS } from '../protocol.ts';

export const JAMAIS_AMOUNT = 2;
const VOTE_MS = 25_000;
const REVEAL_MS = 4500;
const SPIN_MS = 4200;
const RESULT_MS = 3800;

type Vote = 'deja' | 'jamais' | 'pass';

export interface JamaisState {
  players: string[];
  items: { id: string; text: string }[];
  i: number;
  phase: 'vote' | 'reveal' | 'spin' | 'result' | 'done';
  deadline: number | null;
  votes: Record<string, Vote>;
  /** Groupe désigné par la roulette (fixé à la fermeture des choix, révélé après). */
  target: 'deja' | 'jamais' | null;
  /** Parts de la roulette (une par joueur de chaque groupe) et part tirée. */
  wheel: ('deja' | 'jamais')[];
  slice: number | null;
}

/** Parts de la roulette : une par joueur de chaque groupe, mélangées régulièrement (deux groupes vides : 1 et 1). */
export function jamaisWheel(deja: number, jamais: number): ('deja' | 'jamais')[] {
  if (deja + jamais === 0) return ['deja', 'jamais'];
  const out: ('deja' | 'jamais')[] = [];
  let d = 0, j = 0;
  // Répartition régulière : on place à chaque fois le groupe le plus « en retard » sur sa proportion.
  while (d + j < deja + jamais) {
    if (j >= jamais || (d < deja && (d + 1) / deja <= (j + 1) / jamais)) { out.push('deja'); d++; } else { out.push('jamais'); j++; }
  }
  return out;
}

function open(s: JamaisState, io: GameIO) {
  s.phase = 'vote';
  s.votes = {};
  s.target = null;
  s.wheel = [];
  s.slice = null;
  s.deadline = io.now + VOTE_MS;
}

function close(s: JamaisState, io: GameIO) {
  for (const p of s.players) s.votes[p] ??= 'pass';
  const count = (v: Vote) => s.players.filter((p) => s.votes[p] === v).length;
  s.wheel = jamaisWheel(count('deja'), count('jamais'));
  s.slice = io.rng.int(0, s.wheel.length);
  s.target = s.wheel[s.slice]!;
  s.phase = 'reveal';
  s.deadline = io.now + io.ms(REVEAL_MS);
}

export const JAMAIS: GameDef<JamaisState> = {
  id: 'jamais',
  title: 'J’ai déjà / Je n’ai jamais',
  universe: 'Villa de téléréalité kitsch : fauteuils de révélation, néons et dramatisation à outrance.',
  rules: [
    'Une affirmation : réponds en secret Déjà ou Jamais (ou passe).',
    'Les deux groupes sont révélés, puis la roulette désigne Déjà ou Jamais : plus un groupe est nombreux, plus sa part est grande.',
    `Chaque membre du groupe désigné reçoit ${JAMAIS_AMOUNT}.`,
  ],
  min: 2, max: MAX_PLAYERS,
  start(players, _teams, io) {
    // Banque hard d'abord ; la banque douce ne complète que si la hard est épuisée pour la soirée.
    const seen = io.seen('jamais');
    const hardLeft = JAMAIS_HARD_BANK.filter((x) => !seen.includes(x.id)).length;
    const bank = hardLeft >= io.opts.statements ? JAMAIS_HARD_BANK : [...JAMAIS_HARD_BANK, ...JAMAIS_BANK];
    const due = !seen.includes(JAMAIS_HOUSE.id);
    const picked = drawFresh(bank, io.opts.statements, seen, io.rng);
    // La phrase maison prend une place au hasard si le tirage l'a oubliée ; la phrase remplacée reste à jouer.
    if (due && !picked.includes(JAMAIS_HOUSE)) {
      const [out] = picked.splice(io.rng.int(0, picked.length), 1, JAMAIS_HOUSE);
      seen.splice(seen.indexOf(out!.id), 1, JAMAIS_HOUSE.id);
    }
    const items = picked.map((x) => ({ id: x.id, text: x.text }));
    const s: JamaisState = { players, items, i: 0, phase: 'vote', deadline: null, votes: {}, target: null, wheel: [], slice: null };
    open(s, io);
    return s;
  },
  deadline: (s) => s.deadline,
  tick(s, io) {
    if (s.phase === 'vote') close(s, io);
    else if (s.phase === 'reveal') { s.phase = 'spin'; s.deadline = io.now + io.ms(SPIN_MS); }
    else if (s.phase === 'spin') {
      s.phase = 'result';
      const group = s.players.filter((p) => s.votes[p] === s.target);
      const text = s.items[s.i]!.text;
      io.award(`a${s.i}`, group.map((p) => ({ playerId: p, points: JAMAIS_AMOUNT, reason: `${s.target === 'deja' ? 'Déjà' : 'Jamais'} : « ${text} »` })));
      s.deadline = io.now + io.ms(RESULT_MS);
    } else if (s.phase === 'result') {
      s.i++;
      if (s.i >= s.items.length) { s.phase = 'done'; s.deadline = null; } else open(s, io);
    }
  },
  act(s, playerId, act: { vote?: string }) {
    if (s.phase !== 'vote') fail('Les choix sont verrouillés.');
    if (!s.players.includes(playerId)) fail('Tu ne participes pas.');
    if (s.votes[playerId]) fail('Ton choix est déjà verrouillé.');
    const v = act.vote;
    if (v !== 'deja' && v !== 'jamais' && v !== 'pass') fail('Choix invalide.');
    s.votes[playerId] = v as Vote;
  },
  skipLabel: (s) => (s.phase === 'vote' ? 'fermeture des choix' : s.phase === 'done' ? null : 'révélation suivante'),
  skip(s, io) { JAMAIS.tick(s, io); },
  over: (s) => s.phase === 'done',
  pub(s) {
    const shown = s.phase !== 'vote';
    return {
      phase: s.phase, i: s.i, n: s.items.length, deadline: s.deadline,
      text: s.items[Math.min(s.i, s.items.length - 1)]?.text ?? '',
      voted: s.players.filter((p) => s.votes[p]),
      groups: shown ? {
        deja: s.players.filter((p) => s.votes[p] === 'deja'),
        jamais: s.players.filter((p) => s.votes[p] === 'jamais'),
        pass: s.players.filter((p) => s.votes[p] === 'pass'),
      } : null,
      // La roulette est fixée à la fermeture ; on ne la publie qu'à la fin de sa rotation.
      target: s.phase === 'result' || s.phase === 'done' ? s.target : null,
      spinning: s.phase === 'spin',
      spinTarget: s.phase === 'spin' ? s.target : null,
      wheel: shown ? s.wheel : null,
      slice: s.phase === 'spin' || s.phase === 'result' ? s.slice : null,
    };
  },
  priv(s, playerId) {
    return { vote: s.votes[playerId] ?? null };
  },
};
