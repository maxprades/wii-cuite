/**
 * Le Carré — mémoire et bluff (section 8.3) — saloon de tricheurs.
 *
 * Grille N × N (3 à 5, défaut 4) de cartes communes face cachée ; la rangée
 * du bas vaut 1, celle du haut N. Chaque humain a trois emplacements
 * personnels, montrés pendant la mémorisation puis retournés : leur ordre ne
 * change jamais.
 *
 * Pour chaque carte commune retournée (de bas en haut, gauche à droite) :
 * 1. fenêtre d'annonce : chacun peut, une fois, prétendre posséder la même
 *    valeur (rang) sur l'un de ses emplacements et désigner un humain.
 *    Le bluff est permis : le serveur ne vérifie rien à ce moment ;
 * 2. les annonces sont résolues dans l'ordre des joueurs : la cible choisit
 *    « Je te crois » (elle reçoit la valeur de la rangée) ou « Menteur ! »
 *    (l'emplacement est montré : s'il correspond la cible reçoit, sinon
 *    l'annonceur reçoit) ;
 * 3. toute carte personnelle dévoilée est défaussée et remplacée au même
 *    emplacement, montrée brièvement à son seul propriétaire.
 * La pioche se reconstitue avec les cartes défaussées (cartes communes
 * résolues, cartes personnelles dévoilées), jamais avec une carte active.
 */
import type { PlayingCard } from '../board/autoroute.ts';
import { CROWD, fail, shuffle, type GameDef, type GameIO } from './framework.ts';
import { MAX_PLAYERS } from '../protocol.ts';

export const CARRE_MIN = 3;
export const CARRE_MAX = 5;
export const CARRE_HAND = 3;
/** À plus de 6 joueurs : annonces retenues par carte (les plus rapides), pour garder un rythme de jeu. */
export const CARRE_CROWD_CLAIMS = 3;
/** Cartes gardées en pioche pour remplacer celles qui sont dévoilées. */
const CARRE_SPARE = 8;
const ANNOUNCE_MS = 14_000;
const DECIDE_MS = 20_000;
const FLIP_MS = 2600;
const RESULT_MS = 4800;

export interface CarreCell { card: PlayingCard; value: number; open: boolean }
export interface CarreClaim { by: string; target: string; slot: number }
export interface CarreResult {
  claim: CarreClaim;
  verdict: 'crois' | 'menteur';
  /** Carte montrée si contestée. */
  shown: PlayingCard | null;
  truthful: boolean | null;
  loser: string;
  amount: number;
}

export interface CarreState {
  players: string[];
  size: number;
  grid: CarreCell[];
  /** Index de la carte commune en jeu (-1 avant la première). */
  idx: number;
  hands: Record<string, PlayingCard[]>;
  deck: PlayingCard[];
  discard: PlayingCard[];
  phase: 'memo' | 'flip' | 'announce' | 'decide' | 'result' | 'done';
  deadline: number | null;
  /** Annonces de la carte en cours (ordre de résolution). */
  claims: CarreClaim[];
  /** Joueurs ayant répondu pendant la fenêtre d'annonce (annonce ou rien). */
  answered: string[];
  qi: number;
  result: CarreResult | null;
  /** Remplacement montré au seul propriétaire jusqu'à la fin du résultat. */
  peek: Record<string, number | null>;
  taken: Record<string, number>;
  /** Nombre de cartes de la pioche reconstituée (affichage). */
  reshuffles: number;
}

export const clampSize = (n: number) => Math.max(CARRE_MIN, Math.min(CARRE_MAX, Math.round(n)));
/** Cartes nécessaires : grille + mains. */
export const carreCardsNeeded = (size: number, players: number) => size * size + players * CARRE_HAND;
/** Paquets de 52 cartes mélangés ensemble (un seul suffit jusqu'à 5 × 5 et 6 joueurs). */
export const carreDecks = (size: number, players: number) => Math.ceil((carreCardsNeeded(size, players) + CARRE_SPARE) / 52);
/** Annonces possibles par carte commune. */
export const carreMaxClaims = (players: number) => (players > CROWD ? CARRE_CROWD_CLAIMS : players);

function draw(s: CarreState, rng: GameIO['rng']): PlayingCard {
  if (s.deck.length === 0) {
    s.deck = shuffle(s.discard, rng);
    s.discard = [];
    s.reshuffles++;
  }
  const c = s.deck.pop();
  if (!c) fail('Pioche vide.');
  return c!;
}

function nextCard(s: CarreState, io: GameIO) {
  if (s.idx >= 0) s.discard.push(s.grid[s.idx]!.card);
  s.idx++;
  s.claims = []; s.answered = []; s.qi = 0; s.result = null;
  if (s.idx >= s.grid.length) { s.phase = 'done'; s.deadline = null; return; }
  s.grid[s.idx]!.open = true;
  s.phase = 'flip';
  s.deadline = io.now + io.ms(FLIP_MS);
}

function openDecide(s: CarreState, io: GameIO) {
  if (s.qi >= s.claims.length) { nextCard(s, io); return; }
  s.result = null;
  s.phase = 'decide';
  s.deadline = io.now + DECIDE_MS;
}

function resolve(s: CarreState, io: GameIO, verdict: 'crois' | 'menteur') {
  const claim = s.claims[s.qi]!;
  const cell = s.grid[s.idx]!;
  let shown: PlayingCard | null = null;
  let truthful: boolean | null = null;
  let loser = claim.target;
  if (verdict === 'menteur') {
    const hand = s.hands[claim.by]!;
    shown = hand[claim.slot]!;
    truthful = shown.rank === cell.card.rank;
    loser = truthful ? claim.target : claim.by;
    // Carte dévoilée : défaussée et remplacée au même emplacement.
    s.discard.push(shown);
    hand[claim.slot] = draw(s, io.rng);
    s.peek[claim.by] = claim.slot;
  }
  const amount = cell.value;
  const why = verdict === 'crois'
    ? `Carré : tu as cru ${io.name(claim.by)} (rangée ${amount})`
    : truthful ? `Carré : ${io.name(claim.by)} disait vrai (rangée ${amount})` : `Carré : bluff démasqué par ${io.name(claim.target)} (rangée ${amount})`;
  io.award(`c${s.idx}-${s.qi}`, [{ playerId: loser, points: amount, reason: why, from: loser === claim.target ? claim.by : claim.target }]);
  s.taken[loser] = (s.taken[loser] ?? 0) + amount;
  s.result = { claim, verdict, shown, truthful, loser, amount };
  s.phase = 'result';
  s.deadline = io.now + io.ms(RESULT_MS);
}

export const CARRE: GameDef<CarreState> = {
  id: 'carre',
  title: 'Le Carré du Saloon',
  universe: 'Saloon de tricheurs : table usée, regards suspects, portes battantes et accusations théâtrales.',
  rules: [
    'Mémorise tes trois cartes : elles se retournent ensuite, sans jamais changer de place.',
    'À chaque carte du Carré, annonce que tu as la même valeur et désigne quelqu’un. Tu peux bluffer.',
    'La cible choisit « Je te crois » (elle reçoit la valeur de la rangée) ou « Menteur ! ».',
    'Contesté : si l’annonce était vraie la cible reçoit, sinon c’est le menteur.',
    `À plus de ${CROWD} joueurs : seules les ${CARRE_CROWD_CLAIMS} premières annonces comptent à chaque carte.`,
  ],
  min: 2, max: MAX_PLAYERS,
  start(players, _teams, io) {
    const size = clampSize(io.opts.carreSize);
    const deck: PlayingCard[] = [];
    for (let d = 0; d < carreDecks(size, players.length); d++) for (let su = 0; su < 4; su++) for (let r = 2; r <= 14; r++) deck.push({ rank: r, suit: su as 0 | 1 | 2 | 3 });
    const cards = shuffle(deck, io.rng);
    const grid: CarreCell[] = [];
    for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) grid.push({ card: cards.pop()!, value: row + 1, open: false });
    const hands: Record<string, PlayingCard[]> = {};
    for (const p of players) hands[p] = Array.from({ length: CARRE_HAND }, () => cards.pop()!);
    return {
      players, size, grid, idx: -1, hands, deck: cards, discard: [],
      phase: 'memo', deadline: io.now + Math.max(3000, io.opts.memoMs),
      claims: [], answered: [], qi: 0, result: null,
      peek: Object.fromEntries(players.map((p) => [p, null])),
      taken: Object.fromEntries(players.map((p) => [p, 0])), reshuffles: 0,
    };
  },
  deadline: (s) => s.deadline,
  tick(s, io) {
    switch (s.phase) {
      case 'memo': nextCard(s, io); break;
      case 'flip': s.phase = 'announce'; s.deadline = io.now + ANNOUNCE_MS; break;
      case 'announce': s.qi = 0; openDecide(s, io); break;
      // Cible absente : elle croit l'annonceur.
      case 'decide': resolve(s, io, 'crois'); break;
      case 'result':
        for (const p of s.players) s.peek[p] = null;
        s.qi++;
        openDecide(s, io);
        break;
      default: break;
    }
  },
  act(s, playerId, act: { claim?: { target?: string; slot?: number }; pass?: boolean; verdict?: string }, io) {
    if (s.phase === 'announce') {
      if (!s.players.includes(playerId)) fail('Tu ne joues pas au Carré.');
      if (s.answered.includes(playerId)) fail('Une seule annonce par carte.');
      if (act.pass) { s.answered.push(playerId); }
      else {
        const target = String(act.claim?.target ?? '');
        const slot = Number(act.claim?.slot);
        if (!s.players.includes(target) || target === playerId) fail('Désigne un autre joueur.');
        if (!Number.isInteger(slot) || slot < 0 || slot >= CARRE_HAND) fail('Choisis un de tes emplacements.');
        s.answered.push(playerId);
        // Ordre de résolution déterministe : ordre des joueurs.
        s.claims.push({ by: playerId, target, slot });
        s.claims.sort((a, b) => s.players.indexOf(a.by) - s.players.indexOf(b.by));
      }
      if (s.claims.length >= carreMaxClaims(s.players.length) || s.players.every((p) => s.answered.includes(p) || !io.online(p))) { s.qi = 0; openDecide(s, io); }
      return;
    }
    if (s.phase === 'decide') {
      const claim = s.claims[s.qi]!;
      if (playerId !== claim.target) fail('Ce n’est pas à toi de répondre.');
      if (act.verdict !== 'crois' && act.verdict !== 'menteur') fail('Choisis « Je te crois » ou « Menteur ! ».');
      resolve(s, io, act.verdict as 'crois' | 'menteur');
      return;
    }
    fail('Attends la prochaine carte.');
  },
  skipLabel: (s) => ({
    memo: 'fin de la mémorisation', flip: 'fenêtre d’annonce', announce: 'fin des annonces',
    decide: '« Je te crois » pour la cible absente', result: 'suite', done: null,
  } as const)[s.phase],
  skip(s, io) { CARRE.tick(s, io); },
  over: (s) => s.phase === 'done',
  pub(s) {
    return {
      phase: s.phase, deadline: s.deadline, size: s.size, idx: s.idx,
      grid: s.grid.map((c) => ({ value: c.value, card: c.open ? c.card : null })),
      claims: s.claims, qi: s.qi, answered: s.answered, result: s.result, taken: s.taken,
      players: s.players, reshuffles: s.reshuffles,
    };
  },
  priv(s, playerId) {
    const hand = s.hands[playerId];
    if (!hand) return null;
    const peek = s.peek[playerId];
    return {
      // Valeurs visibles seulement pendant la mémorisation ; ensuite seul un remplacement est montré.
      slots: hand.map((c, i) => (s.phase === 'memo' || peek === i ? c : null)),
      answered: s.answered.includes(playerId),
      mustDecide: s.phase === 'decide' && s.claims[s.qi]?.target === playerId,
    };
  },
};
