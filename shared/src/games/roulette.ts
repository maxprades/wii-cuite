/**
 * Roulette de casino (section 8.9) — Casino bling-bling de pacotille.
 *
 * Roue européenne 0–36, trois lancers par défaut, tirage uniforme indépendant fixé par
 * le serveur à la fermeture des paris. Budget de 1 à 3 jetons au total par
 * humain et par lancer, répartissables entre plusieurs paris valides sur le
 * tapis. Règlement : la somme des mises perdantes est reçue par le parieur ;
 * la somme des retours gagnants (mise + gain) est à distribuer. On ne
 * compense pas l'un par l'autre. Zéro : les chances simples, douzaines et
 * colonnes perdent ; un plein (ou un pari contenant le 0) gagne.
 * Jetons virtuels, aucune monnaie réelle.
 */
import { fail, type GameDef, type GameIO } from './framework.ts';
import { MAX_PLAYERS } from '../protocol.ts';

export const RED_NUMBERS: ReadonlySet<number> = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const MAX_STAKE = 3;
const BET_MS = 45_000;
const SPIN_MS = 7000;
const PAYOUT_MS = 6500;

export type BetKind = 'plein' | 'cheval' | 'transversale' | 'carre' | 'sixain' | 'douzaine' | 'colonne' | 'rouge' | 'noir' | 'pair' | 'impair' | 'manque' | 'passe';

/** Bénéfice pour 1 misé (le retour gagnant vaut bénéfice + mise). */
export const PAYOUT: Record<BetKind, number> = {
  plein: 35, cheval: 17, transversale: 11, carre: 8, sixain: 5, douzaine: 2, colonne: 2,
  rouge: 1, noir: 1, pair: 1, impair: 1, manque: 1, passe: 1,
};

export const BET_LABELS: Record<BetKind, string> = {
  plein: 'Plein', cheval: 'Cheval', transversale: 'Transversale', carre: 'Carré', sixain: 'Sixain', douzaine: 'Douzaine', colonne: 'Colonne',
  rouge: 'Rouge', noir: 'Noir', pair: 'Pair', impair: 'Impair', manque: '1 à 18', passe: '19 à 36',
};

export interface Bet { kind: BetKind; numbers: number[]; stake: number }

const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
const same = (a: number[], b: number[]) => a.length === b.length && sorted(a).every((x, i) => x === sorted(b)[i]);

/** Toutes les combinaisons valides du tapis, par type (pour valider et pour l'interface). */
export function validCombos(kind: BetKind): number[][] {
  const out: number[][] = [];
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  switch (kind) {
    case 'plein': for (let n = 0; n <= 36; n++) out.push([n]); break;
    case 'cheval':
      for (let n = 1; n <= 36; n++) { if (n % 3 !== 0) out.push([n, n + 1]); if (n <= 33) out.push([n, n + 3]); }
      out.push([0, 1], [0, 2], [0, 3]);
      break;
    case 'transversale':
      for (let r = 0; r < 12; r++) out.push(range(3 * r + 1, 3 * r + 3));
      out.push([0, 1, 2], [0, 2, 3]);
      break;
    case 'carre':
      for (let n = 1; n <= 32; n++) if (n % 3 !== 0) out.push([n, n + 1, n + 3, n + 4]);
      out.push([0, 1, 2, 3]);
      break;
    case 'sixain': for (let r = 0; r < 11; r++) out.push(range(3 * r + 1, 3 * r + 6)); break;
    case 'douzaine': for (let d = 0; d < 3; d++) out.push(range(12 * d + 1, 12 * d + 12)); break;
    case 'colonne': for (let c = 1; c <= 3; c++) out.push(range(0, 11).map((r) => 3 * r + c)); break;
    case 'rouge': out.push([...RED_NUMBERS]); break;
    case 'noir': out.push(range(1, 36).filter((n) => !RED_NUMBERS.has(n))); break;
    case 'pair': out.push(range(1, 36).filter((n) => n % 2 === 0)); break;
    case 'impair': out.push(range(1, 36).filter((n) => n % 2 === 1)); break;
    case 'manque': out.push(range(1, 18)); break;
    case 'passe': out.push(range(19, 36)); break;
  }
  return out;
}

export function isValidBet(b: Bet): boolean {
  if (!(b.kind in PAYOUT) || !Number.isInteger(b.stake) || b.stake < 1 || b.stake > MAX_STAKE) return false;
  if (!Array.isArray(b.numbers) || !b.numbers.every((n) => Number.isInteger(n))) return false;
  return validCombos(b.kind).some((c) => same(c, b.numbers));
}

/** Retour d'un pari (mise + gain) ou 0 s'il perd. */
export function betReturn(b: Bet, result: number): number {
  return b.numbers.includes(result) ? b.stake * (PAYOUT[b.kind] + 1) : 0;
}

export function settleBets(bets: Bet[], result: number): { lost: number; won: number } {
  let lost = 0, won = 0;
  for (const b of bets) { const r = betReturn(b, result); if (r) won += r; else lost += b.stake; }
  return { lost, won };
}

export interface RouletteState {
  players: string[];
  spins: number;
  spin: number;
  phase: 'bet' | 'spin' | 'payout' | 'done';
  deadline: number | null;
  bets: Record<string, Bet[] | null>;
  result: number | null;
  history: number[];
  /** Solde virtuel de jetons (retours gagnants − mises perdues), pour le classement du jeu. */
  chips: Record<string, number>;
  last: Record<string, { lost: number; won: number }>;
}

function openBets(s: RouletteState, io: GameIO) {
  s.phase = 'bet';
  s.bets = {};
  s.result = null;
  s.last = {};
  s.deadline = io.now + BET_MS;
}

function close(s: RouletteState, io: GameIO) {
  // Résultat fixé une seule fois, à la fermeture des paris.
  s.result = io.rng.int(0, 37);
  s.phase = 'spin';
  s.deadline = io.now + io.ms(SPIN_MS);
}

function payout(s: RouletteState, io: GameIO) {
  const r = s.result!;
  s.phase = 'payout';
  s.history.push(r);
  const losers: { playerId: string; points: number; reason: string }[] = [];
  for (const p of s.players) {
    const bets = s.bets[p];
    if (!bets?.length) continue;
    const res = settleBets(bets, r);
    s.last[p] = res;
    s.chips[p] = (s.chips[p] ?? 0) + res.won - res.lost;
    if (res.lost) losers.push({ playerId: p, points: res.lost, reason: `Roulette : ${res.lost} jeton${res.lost > 1 ? 's' : ''} perdu${res.lost > 1 ? 's' : ''} sur le ${r}` });
    if (res.won) io.give(`l${s.spin}:${p}`, p, res.won, `Roulette : le ${r} rapporte ${res.won} (mise comprise)`);
  }
  io.award(`l${s.spin}`, losers);
  s.deadline = io.now + io.ms(PAYOUT_MS);
}

export const ROULETTE: GameDef<RouletteState> = {
  id: 'roulette',
  title: 'Roulette du Casino Bling',
  universe: 'Casino bling-bling de pacotille : velours, dorures excessives et croupier muet prétentieux.',
  rules: (opts) => [
    `${opts.rouletteSpins} lancer${opts.rouletteSpins > 1 ? 's' : ''}. À chaque lancer, mise 1 à 3 jetons au total, répartis comme tu veux.`,
    'Pari gagnant : tu distribues ta mise + ton gain (1 sur rouge qui gagne = 2).',
    'Mise perdue : tu reçois ce que tu as perdu. Le zéro fait perdre les chances simples.',
  ],
  min: 2, max: MAX_PLAYERS,
  start(players, _teams, io) {
    const s: RouletteState = { players, spins: io.opts.rouletteSpins, spin: 0, phase: 'bet', deadline: null, bets: {}, result: null, history: [], chips: Object.fromEntries(players.map((p) => [p, 0])), last: {} };
    openBets(s, io);
    return s;
  },
  deadline: (s) => s.deadline,
  tick(s, io) {
    if (s.phase === 'bet') close(s, io);
    else if (s.phase === 'spin') payout(s, io);
    else if (s.phase === 'payout') {
      s.spin++;
      if (s.spin >= s.spins) { s.phase = 'done'; s.deadline = null; } else openBets(s, io);
    }
  },
  act(s, playerId, act: { bets?: Bet[]; pass?: boolean }, io) {
    if (s.phase !== 'bet') fail('Les jeux sont faits : plus rien ne va.');
    if (!s.players.includes(playerId)) fail('Tu ne participes pas.');
    if (s.bets[playerId] !== undefined) fail('Tes paris sont déjà verrouillés.');
    if (act.pass) s.bets[playerId] = null;
    else {
      const bets = Array.isArray(act.bets) ? act.bets.map((b) => ({ kind: b.kind, numbers: sorted(b.numbers ?? []), stake: Number(b.stake) })) : [];
      if (!bets.length) fail('Place au moins un pari, ou passe.');
      if (!bets.every(isValidBet)) fail('Un pari n’existe pas sur le tapis.');
      const total = bets.reduce((a, b) => a + b.stake, 0);
      if (total < 1 || total > MAX_STAKE) fail(`Mise totale de 1 à ${MAX_STAKE} jetons par lancer.`);
      s.bets[playerId] = bets;
    }
    if (s.players.every((p) => s.bets[p] !== undefined)) close(s, io);
  },
  skipLabel: (s) => ({ bet: 'fermeture des paris', spin: 'rotation de la roue', payout: 'lancer suivant', done: null } as const)[s.phase],
  skip(s, io) { ROULETTE.tick(s, io); },
  over: (s) => s.phase === 'done',
  pub(s) {
    const locked = s.phase !== 'bet';
    return {
      phase: s.phase, spin: s.spin, spins: s.spins, deadline: s.deadline, history: s.history,
      ready: s.players.filter((p) => s.bets[p] !== undefined),
      // Les paris sont montrés une fois verrouillés (fermeture), jamais avant.
      bets: locked ? s.bets : null,
      result: s.phase === 'spin' || s.phase === 'payout' ? s.result : null,
      last: s.phase === 'payout' ? s.last : null,
      chips: s.chips,
    };
  },
  priv(s, playerId) {
    return { bets: s.bets[playerId] ?? null, locked: s.bets[playerId] !== undefined };
  },
};
