/**
 * La Pyramide — couleur et cumul (section 8.2) — Égypte antique absurde.
 *
 * Aucune main personnelle. R rangées (3 à 9, défaut 6 = 21 cartes) ; la
 * rangée du bas vaut 1, le sommet vaut R. À son tour, le joueur choisit
 * n'importe quelle carte cachée puis annonce rouge ou noir. Juste : la
 * valeur de la rangée s'ajoute au cumul transmis. Faux : il reçoit cumul
 * précédent + valeur de la rangée, et le cumul repart à zéro.
 * En équipes : les équipes alternent, le joueur actif tourne dans l'équipe,
 * un échec est partagé entre les membres (parts entières, reliquat tournant).
 * Fin quand tout est révélé ; un cumul jamais perdu est effacé.
 * Joueur absent (temps écoulé ou Passer) : une carte est retournée pour lui,
 * sans annonce ni pénalité, et le cumul passe tel quel.
 */
import type { PlayingCard } from '../board/autoroute.ts';
import { fail, shuffle, splitAmount, type GameDef, type GameIO } from './framework.ts';
import { MAX_PLAYERS } from '../protocol.ts';

export const PYRAMID_MIN_ROWS = 3;
export const PYRAMID_MAX_ROWS = 9;
export const pyramidCards = (rows: number) => (rows * (rows + 1)) / 2;
const CHOOSE_MS = 45_000;
const REVEAL_MS = 3800;

export const isRed = (c: PlayingCard) => c.suit === 1 || c.suit === 2;

export interface PyramidSlot { row: number; value: number; card: PlayingCard; open: boolean }

export interface PyramideState {
  players: string[];
  teams: string[][] | null;
  rows: number;
  slots: PyramidSlot[];
  cumul: number;
  /** Tour courant : index de l'équipe (ou du joueur en individuel). */
  turn: number;
  /** Rotation des joueurs dans chaque équipe. */
  inTeam: number[];
  active: string;
  phase: 'choose' | 'reveal' | 'done';
  deadline: number | null;
  last: { slot: number; guess: 'rouge' | 'noir' | null; ok: boolean | null; amount: number; by: string; shares: Record<string, number> | null } | null;
  /** Points de pénalité reçus pendant le jeu (classement : le moins est le mieux). */
  taken: Record<string, number>;
  splitOffset: number;
}

/** Rangées jouées : le réglage, agrandi si besoin pour que chacun retourne au moins une carte. */
export function pyramidRowsFor(setting: number, players: number): number {
  let rows = Math.max(PYRAMID_MIN_ROWS, Math.min(PYRAMID_MAX_ROWS, Math.round(setting)));
  while (rows < PYRAMID_MAX_ROWS && pyramidCards(rows) < players) rows++;
  return rows;
}

function setActive(s: PyramideState) {
  if (s.teams) {
    const t = s.turn % s.teams.length;
    const team = s.teams[t]!;
    s.active = team[s.inTeam[t]! % team.length]!;
  } else s.active = s.players[s.turn % s.players.length]!;
}

function advanceTurn(s: PyramideState) {
  if (s.teams) { const t = s.turn % s.teams.length; s.inTeam[t]!++; }
  s.turn++;
  setActive(s);
}

function teamOf(s: PyramideState, id: string): string[] {
  return s.teams?.find((t) => t.includes(id)) ?? [id];
}

function reveal(s: PyramideState, io: GameIO, slot: number, guess: 'rouge' | 'noir' | null) {
  const sl = s.slots[slot]!;
  sl.open = true;
  const by = s.active;
  if (guess === null) {
    s.last = { slot, guess, ok: null, amount: 0, by, shares: null };
  } else if ((guess === 'rouge') === isRed(sl.card)) {
    s.cumul += sl.value;
    s.last = { slot, guess, ok: true, amount: s.cumul, by, shares: null };
  } else {
    const amount = s.cumul + sl.value;
    const members = teamOf(s, by);
    const shares = splitAmount(amount, members, s.splitOffset++);
    const reason = `Pyramide : mauvaise couleur (cumul ${s.cumul} + rangée ${sl.value})`;
    io.award(`p${slot}`, [...shares].map(([playerId, points]) => ({ playerId, points, reason })));
    for (const [id, pts] of shares) s.taken[id] = (s.taken[id] ?? 0) + pts;
    s.last = { slot, guess, ok: false, amount, by, shares: s.teams ? Object.fromEntries(shares) : null };
    s.cumul = 0;
  }
  s.phase = 'reveal';
  s.deadline = io.now + io.ms(REVEAL_MS);
}

export const PYRAMIDE: GameDef<PyramideState> = {
  id: 'pyramide',
  title: 'La Pyramide de Khéops-Bar',
  universe: 'Égypte antique absurde : vraie pyramide, sphinx sarcastique et momies maladroites.',
  rules: [
    'À ton tour : choisis n’importe quelle carte cachée, annonce rouge ou noir.',
    'Juste : la valeur de la rangée s’ajoute au cumul, transmis au suivant.',
    'Faux : tu reçois le cumul + la valeur de ta rangée, et le cumul repart à zéro.',
  ],
  min: 2, max: MAX_PLAYERS, teamable: true,
  start(players, teams, io) {
    const rows = pyramidRowsFor(io.opts.pyramidRows, players.length);
    const deck: PlayingCard[] = [];
    for (let su = 0; su < 4; su++) for (let r = 2; r <= 14; r++) deck.push({ rank: r, suit: su as 0 | 1 | 2 | 3 });
    const cards = shuffle(deck, io.rng);
    const slots: PyramidSlot[] = [];
    // Rangée 1 (en bas) = rows cartes valant 1 ; sommet = 1 carte valant rows.
    for (let row = 1; row <= rows; row++) for (let k = 0; k < rows - row + 1; k++) slots.push({ row, value: row, card: cards[slots.length]!, open: false });
    const s: PyramideState = {
      players, teams, rows, slots, cumul: 0, turn: 0, inTeam: (teams ?? []).map(() => 0), active: players[0]!,
      phase: 'choose', deadline: io.now + CHOOSE_MS, last: null, taken: Object.fromEntries(players.map((p) => [p, 0])), splitOffset: 0,
    };
    setActive(s);
    return s;
  },
  deadline: (s) => s.deadline,
  tick(s, io) {
    if (s.phase === 'choose') {
      // Absent : une carte est retournée pour lui, sans annonce.
      const hidden = s.slots.map((x, i) => (x.open ? -1 : i)).filter((i) => i >= 0);
      reveal(s, io, hidden[io.rng.int(0, hidden.length)]!, null);
    } else if (s.phase === 'reveal') {
      if (s.slots.every((x) => x.open)) { s.cumul = 0; s.phase = 'done'; s.deadline = null; return; }
      advanceTurn(s);
      s.phase = 'choose';
      s.deadline = io.now + CHOOSE_MS;
    }
  },
  act(s, playerId, act: { slot?: number; color?: string }, io) {
    if (s.phase !== 'choose') fail('Attends ton tour.');
    if (playerId !== s.active) fail('Ce n’est pas ton tour.');
    const i = Number(act.slot);
    if (!Number.isInteger(i) || !s.slots[i] || s.slots[i]!.open) fail('Cette carte est déjà retournée.');
    if (act.color !== 'rouge' && act.color !== 'noir') fail('Annonce rouge ou noir.');
    reveal(s, io, i, act.color as 'rouge' | 'noir');
  },
  skipLabel: (s) => (s.phase === 'choose' ? 'carte retournée pour le joueur absent' : s.phase === 'reveal' ? 'tour suivant' : null),
  skip(s, io) { PYRAMIDE.tick(s, io); },
  over: (s) => s.phase === 'done',
  pub(s) {
    return {
      phase: s.phase, rows: s.rows, deadline: s.deadline, cumul: s.cumul, active: s.active,
      activeTeam: s.teams ? s.turn % s.teams.length : null,
      slots: s.slots.map((x) => ({ row: x.row, value: x.value, card: x.open ? x.card : null })),
      last: s.last, taken: s.taken,
    };
  },
  priv: () => null,
};
