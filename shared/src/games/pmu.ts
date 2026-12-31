/**
 * PMU — chevaux et paris sur les obstacles (section 8.7) — Bar-PMU beauf.
 *
 * Les quatre As sont les chevaux (♠ ♥ ♦ ♣). Chaque humain choisit un cheval
 * et deux cartes précises distinctes parmi les 48 autres. Six obstacles
 * cachés bordent les étapes 1 à 6 ; 7 étapes pour gagner.
 * Chaque carte tirée fait avancer le cheval de sa couleur. Quand tous les
 * chevaux ont atteint une étape, son obstacle est révélé une seule fois :
 * le cheval de sa couleur recule d'une étape (jamais sous le départ), et
 * chaque parieur dont une carte correspond distribue 5. Premier à franchir
 * l'arrivée : ses supporters distribuent 2 chacun, les autres reçoivent 2.
 * Trois courses, nouveaux paris et nouveau mélange à chaque fois.
 */
import type { PlayingCard } from '../board/autoroute.ts';
import { fail, shuffle, type GameDef, type GameIO } from './framework.ts';
import { MAX_PLAYERS } from '../protocol.ts';

export const PMU_STEPS = 7;
export const PMU_OBSTACLES = 6;
export const PMU_OBSTACLE_AMOUNT = 5;
export const PMU_RESULT_AMOUNT = 2;
const PICK_MS = 60_000;
const DRAW_MS = 1700;
const OBSTACLE_MS = 2600;
const FINISH_MS = 6500;

type Suit = 0 | 1 | 2 | 3;
export const HORSE_NAMES = ['Pique-Assiette', 'Cœur d’Artichaut', 'Carreau Cassé', 'Trèfle à Trois Pattes'] as const;

export interface PmuState {
  players: string[];
  races: number;
  race: number;
  phase: 'pick' | 'race' | 'finish' | 'done';
  deadline: number | null;
  picks: Record<string, { horse: Suit; cards: [PlayingCard, PlayingCard] } | null>;
  pile: PlayingCard[];
  drawn: PlayingCard[];
  obstacles: PlayingCard[];
  revealed: boolean[];
  pos: [number, number, number, number];
  last: { card: PlayingCard; kind: 'draw' | 'obstacle'; horse: Suit } | null;
  winner: Suit | null;
  wins: Record<string, number>;
}

const sameCard = (a: PlayingCard, b: PlayingCard) => a.rank === b.rank && a.suit === b.suit;

function freshDeck(io: GameIO): PlayingCard[] {
  const d: PlayingCard[] = [];
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 13; r++) d.push({ rank: r, suit: s as Suit });
  return shuffle(d, io.rng);
}

function openPicks(s: PmuState, io: GameIO) {
  s.phase = 'pick';
  s.picks = {};
  s.pos = [0, 0, 0, 0];
  s.winner = null;
  s.last = null;
  const deck = freshDeck(io);
  s.obstacles = deck.slice(0, PMU_OBSTACLES);
  s.pile = deck.slice(PMU_OBSTACLES);
  s.drawn = [];
  s.revealed = Array(PMU_OBSTACLES).fill(false);
  s.deadline = io.now + PICK_MS;
}

function startRace(s: PmuState, io: GameIO) {
  for (const p of s.players) if (!(p in s.picks)) s.picks[p] = null;
  s.phase = 'race';
  s.deadline = io.now + io.ms(DRAW_MS);
}

/** Révèle le premier obstacle atteint par tous les chevaux, s'il y en a un. */
function revealObstacle(s: PmuState, io: GameIO): boolean {
  const minPos = Math.min(...s.pos);
  for (let k = 0; k < PMU_OBSTACLES; k++) {
    if (s.revealed[k] || minPos < k + 1) continue;
    s.revealed[k] = true;
    const card = s.obstacles[k]!;
    const h = card.suit as Suit;
    s.pos[h] = Math.max(0, s.pos[h] - 1);
    s.last = { card, kind: 'obstacle', horse: h };
    for (const p of s.players) {
      const pick = s.picks[p];
      if (pick?.cards.some((c) => sameCard(c, card))) io.give(`c${s.race}:o${k}:${p}`, p, PMU_OBSTACLE_AMOUNT, `PMU : ton pari d’obstacle est sorti`);
    }
    return true;
  }
  return false;
}

function finish(s: PmuState, io: GameIO, winner: Suit) {
  s.winner = winner;
  s.phase = 'finish';
  s.deadline = io.now + io.ms(FINISH_MS);
  const losers: { playerId: string; points: number; reason: string }[] = [];
  for (const p of s.players) {
    const pick = s.picks[p];
    if (!pick) continue;
    if (pick.horse === winner) {
      s.wins[p] = (s.wins[p] ?? 0) + 1;
      io.give(`c${s.race}:w:${p}`, p, PMU_RESULT_AMOUNT, `PMU : ${HORSE_NAMES[winner]} gagne la course !`);
    } else losers.push({ playerId: p, points: PMU_RESULT_AMOUNT, reason: `PMU : ${HORSE_NAMES[pick.horse]} n’a pas gagné` });
  }
  io.award(`c${s.race}:l`, losers);
}

function step(s: PmuState, io: GameIO) {
  // Un obstacle atteint par tous passe avant la carte suivante.
  if (revealObstacle(s, io)) { s.deadline = io.now + io.ms(OBSTACLE_MS); return; }
  if (!s.pile.length) { s.pile = shuffle(s.drawn, io.rng); s.drawn = []; }
  const card = s.pile.pop()!;
  s.drawn.push(card);
  const h = card.suit as Suit;
  s.pos[h]++;
  s.last = { card, kind: 'draw', horse: h };
  if (s.pos[h] >= PMU_STEPS) { finish(s, io, h); return; }
  s.deadline = io.now + io.ms(DRAW_MS);
}

export const PMU: GameDef<PmuState> = {
  id: 'pmu',
  title: 'Le Tiercé du Comptoir',
  universe: 'Bar-PMU beauf : Formica, tickets froissés, vieille télé et chevaux aux noms ridicules.',
  rules: [
    'Choisis ton cheval (♠ ♥ ♦ ♣) et deux cartes pour les obstacles.',
    'Chaque carte tirée fait avancer son cheval ; un obstacle révélé fait reculer le sien.',
    `Obstacle sur une de tes cartes : tu distribues ${PMU_OBSTACLE_AMOUNT}.`,
    `Ton cheval gagne : tu distribues ${PMU_RESULT_AMOUNT}. Sinon tu reçois ${PMU_RESULT_AMOUNT}.`,
  ],
  min: 2, max: MAX_PLAYERS,
  start(players, _teams, io) {
    const s: PmuState = {
      players, races: io.opts.pmuRaces, race: 0, phase: 'pick', deadline: null, picks: {}, pile: [], drawn: [], obstacles: [],
      revealed: [], pos: [0, 0, 0, 0], last: null, winner: null, wins: Object.fromEntries(players.map((p) => [p, 0])),
    };
    openPicks(s, io);
    return s;
  },
  deadline: (s) => s.deadline,
  tick(s, io) {
    if (s.phase === 'pick') startRace(s, io);
    else if (s.phase === 'race') step(s, io);
    else if (s.phase === 'finish') {
      s.race++;
      if (s.race >= s.races) { s.phase = 'done'; s.deadline = null; } else openPicks(s, io);
    }
  },
  act(s, playerId, act: { horse?: number; cards?: PlayingCard[] }, io) {
    if (s.phase !== 'pick') fail('Les paris sont fermés.');
    if (!s.players.includes(playerId)) fail('Tu ne participes pas.');
    if (playerId in s.picks) fail('Ton ticket est déjà validé.');
    const h = Number(act.horse);
    if (![0, 1, 2, 3].includes(h)) fail('Choisis un cheval.');
    const cards = Array.isArray(act.cards) ? act.cards.map((c) => ({ rank: Number(c.rank), suit: Number(c.suit) as Suit })) : [];
    if (cards.length !== 2) fail('Choisis deux cartes.');
    if (!cards.every((c) => Number.isInteger(c.rank) && c.rank >= 2 && c.rank <= 13 && [0, 1, 2, 3].includes(c.suit))) fail('Carte invalide (pas d’As : ce sont les chevaux).');
    if (sameCard(cards[0]!, cards[1]!)) fail('Deux cartes différentes.');
    s.picks[playerId] = { horse: h as Suit, cards: [cards[0]!, cards[1]!] };
    if (s.players.every((p) => p in s.picks)) startRace(s, io);
  },
  skipLabel: (s) => ({ pick: 'fermeture des paris', race: 'carte suivante', finish: 'course suivante', done: null } as const)[s.phase],
  skip(s, io) { PMU.tick(s, io); },
  over: (s) => s.phase === 'done',
  pub(s) {
    return {
      phase: s.phase, race: s.race, races: s.races, deadline: s.deadline,
      ready: s.players.filter((p) => p in s.picks),
      picks: s.phase === 'pick' ? null : s.picks,
      pos: s.pos, last: s.last, winner: s.winner,
      obstacles: s.obstacles.map((c, k) => (s.revealed[k] ? c : null)),
      drawnCount: s.drawn.length,
      wins: s.wins,
    };
  },
  priv(s, playerId) {
    return { pick: s.picks[playerId] ?? null };
  },
};
