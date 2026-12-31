/**
 * Une session de mini-jeu sur le plateau : roulette de sélection →
 * introduction → jeu → (distributions) → conclusion → retour au plateau.
 * Les pions ne bougent pas pendant un mini-jeu.
 */
import type { BoardOut, Dice } from '../board/effects.ts';
import {
  DEFAULT_GAME_OPTIONS, GameRuleError, giveTargets, isBot, makeTeams, pick, rulesOf, selectionWeights, shiftTimes, weightedPick,
  type GameDef, type GameId, type GameIO, type Give,
} from './framework.ts';
import { GAMES } from './registry.ts';

export type SlotPhase = 'select' | 'intro' | 'play' | 'end';

export interface GameSlot {
  id: GameId;
  phase: SlotPhase;
  /** Jeux présentés sur la roulette de sélection (compatibles et activés). */
  pool: GameId[];
  mode: 'solo' | 'equipes';
  teams: string[][] | null;
  deadline: number | null;
  /** Préfixe des résolutions (plafond des fiches). */
  key: string;
  /** Règles affichées, avec les réglages de la partie (absentes d'une ancienne sauvegarde). */
  rules?: string[];
  /** Introduction raccourcie si le jeu a déjà été présenté. */
  seenBefore: boolean;
  /** État complet du jeu, secrets compris : jamais publié tel quel. */
  state: unknown;
  gives: Give[];
  /** Début de l'attente des distributions (le jeu est figé pendant ce temps). */
  giveSinceAt: number | null;
  seq: number;
}

/** Durées propres à la session (ms, avant accélération de test). */
export const SLOT_TIMING = { selectMs: 6200, introMs: 9000, introShortMs: 4500, endMs: 7000, giveMs: 60_000 };

export interface GameHost {
  order: string[];
  turn: number;
  game: GameSlot | null;
  recentGames: GameId[];
  /** Contenus déjà vus pendant la soirée, par banque. */
  seen: Record<string, string[]>;
  deadline: number | null;
}

const ms = (rng: Dice, x: number) => Math.round(x / (rng.speed && rng.speed > 0 ? rng.speed : 1));

/**
 * Jeux jouables avec ces participants (bots du salon compris). Un jeu réservé
 * aux humains ne compte que les humains.
 */
export function availableGames(players: readonly string[], enabled: readonly GameId[]): GameId[] {
  const humans = players.filter((p) => !isBot(p)).length;
  return enabled.filter((g) => {
    const def = GAMES[g];
    const n = def?.humansOnly ? humans : players.length;
    return def && n >= def.min && n <= def.max;
  });
}

/** Participants d'un jeu : tout le monde, sauf les bots du salon pour un jeu réservé aux humains. */
export const gamePlayers = (def: GameDef, order: readonly string[]) => (def.humansOnly ? order.filter((p) => !isBot(p)) : [...order]);

/** Case Mini-jeu : tire le jeu (le serveur décide, l'animation révèle). Renvoie faux si aucun jeu possible. */
export function startGameSlot(s: GameHost, now: number, rng: Dice): boolean {
  const opts = rng.opts ?? DEFAULT_GAME_OPTIONS;
  const pool = availableGames(s.order, opts.enabled);
  if (!pool.length) return false;
  // Le premier mini-jeu de la partie est toujours le Quiz (demande de Maxime : ses questions maison doivent tomber).
  const first = !s.recentGames.length && !s.seen.quiz?.length && pool.includes('quiz');
  const id = first ? 'quiz' : weightedPick(pool, selectionWeights(pool, s.recentGames), rng);
  const def = GAMES[id]!;
  const players = gamePlayers(def, s.order);
  const teamMode = !!def.teamable && opts.teams && players.length >= 3 && rng.int(0, 2) === 1;
  s.game = {
    id, phase: 'select', pool, mode: teamMode ? 'equipes' : 'solo', teams: teamMode ? makeTeams(players, rng) : null,
    deadline: now + ms(rng, SLOT_TIMING.selectMs), key: `g${s.turn}`, rules: rulesOf(def, opts), seenBefore: s.recentGames.includes(id),
    state: null, gives: [], giveSinceAt: null, seq: 0,
  };
  s.deadline = s.game.deadline;
  return true;
}

function makeIO(s: GameHost, slot: GameSlot, now: number, rng: Dice, out: BoardOut): GameIO {
  const def = GAMES[slot.id]!;
  const opts = rng.opts ?? DEFAULT_GAME_OPTIONS;
  const name = (id: string) => rng.name?.(id) ?? id;
  const resolution = (key: string) => `${slot.key}:${slot.id}:${key}`;
  return {
    now, rng, opts, name,
    ms: (x) => ms(rng, x),
    online: (id) => (isBot(id) ? true : rng.online ? rng.online(id) : true),
    seen: (bank) => (s.seen[bank] ??= []),
    award(key, list) {
      // Les bots propres à un jeu (Tribunal, 99) ne reçoivent rien ; les bots du salon, si (fiche validée d'office).
      const humans = list.filter((x) => (!isBot(x.playerId) || s.order.includes(x.playerId)) && x.points > 0);
      if (!humans.length) return;
      out.awards.push({
        resolutionId: resolution(key),
        list: humans.map((x) => ({ playerId: x.playerId, points: x.points, from: x.from ?? null, label: def.title, reason: x.reason })),
      });
    },
    give(key, giver, amount, reason) {
      if (amount <= 0) return;
      const targets = giveTargets(s.order, giver);
      if (!targets.length) return;
      if (isBot(giver) || targets.length === 1) {
        const to = isBot(giver) ? pick(targets, rng) : targets[0]!;
        out.awards.push({ resolutionId: resolution(key), list: [{ playerId: to, points: amount, from: isBot(giver) ? null : giver, label: isBot(giver) ? `${def.title} (${name(giver)})` : def.title, reason }] });
        return;
      }
      slot.gives.push({ id: `${slot.key}:${++slot.seq}`, key, giver, amount, reason, untilAt: now + SLOT_TIMING.giveMs });
      if (slot.giveSinceAt === null) slot.giveSinceAt = now;
    },
  };
}

function syncDeadline(s: GameHost) {
  const g = s.game;
  if (!g) return;
  if (g.phase === 'play') {
    if (g.gives.length) g.deadline = Math.min(...g.gives.map((x) => x.untilAt));
    else g.deadline = GAMES[g.id]!.deadline(g.state);
  }
  s.deadline = g.deadline;
}

/** Fin des distributions : le jeu reprend avec son temps restant. */
function settleGives(g: GameSlot, now: number) {
  if (g.gives.length || g.giveSinceAt === null) return;
  shiftTimes(g.state, now - g.giveSinceAt);
  g.giveSinceAt = null;
}

function afterChange(s: GameHost, g: GameSlot, def: GameDef, now: number, rng: Dice) {
  settleGives(g, now);
  if (g.phase === 'play' && !g.gives.length && def.over(g.state)) {
    g.phase = 'end';
    g.deadline = now + ms(rng, SLOT_TIMING.endMs);
  }
  syncDeadline(s);
}

/** Échéance de la session. Renvoie vrai quand le mini-jeu est terminé (retour au plateau). */
export function gameTick(s: GameHost, now: number, rng: Dice, out: BoardOut): boolean {
  const g = s.game;
  if (!g) return true;
  const def = GAMES[g.id]!;
  if (g.phase === 'select') {
    g.phase = 'intro';
    g.deadline = now + (g.seenBefore ? SLOT_TIMING.introShortMs : SLOT_TIMING.introMs);
    s.deadline = g.deadline;
    return false;
  }
  if (g.phase === 'intro') {
    g.phase = 'play';
    const io = makeIO(s, g, now, rng, out);
    g.state = def.start(gamePlayers(def, s.order), g.teams, io);
    afterChange(s, g, def, now, rng);
    return false;
  }
  if (g.phase === 'end') {
    s.recentGames.push(g.id);
    if (s.recentGames.length > 6) s.recentGames.shift();
    s.game = null;
    return true;
  }
  // Jeu en cours
  if (g.gives.length) {
    // Distribution non faite à temps : elle est simplement abandonnée.
    const late = g.gives.filter((x) => x.untilAt <= now);
    g.gives = g.gives.filter((x) => x.untilAt > now);
  } else {
    const io = makeIO(s, g, now, rng, out);
    def.tick(g.state, io);
  }
  afterChange(s, g, def, now, rng);
  return false;
}

export type GameAct = { type: 'give'; to: string } | { type: 'play'; act: unknown };

export function gameAct(s: GameHost, playerId: string, act: GameAct, now: number, rng: Dice, out: BoardOut) {
  const g = s.game;
  if (!g || g.phase !== 'play') throw new GameRuleError('Aucun mini-jeu en cours.');
  const def = GAMES[g.id]!;
  const io = makeIO(s, g, now, rng, out);
  if (act.type === 'give') {
    const i = g.gives.findIndex((x) => x.giver === playerId);
    if (i < 0) throw new GameRuleError('Aucune distribution à faire.');
    const give = g.gives[i]!;
    if (!giveTargets(s.order, playerId).includes(act.to)) throw new GameRuleError('Choisis un autre joueur.');
    g.gives.splice(i, 1);
    out.awards.push({ resolutionId: `${g.key}:${g.id}:${give.key}`, list: [{ playerId: act.to, points: give.amount, from: playerId, label: def.title, reason: give.reason }] });
  } else {
    if (g.gives.length) throw new GameRuleError('On attend une distribution.');
    def.act(g.state, playerId, act.act, io);
  }
  afterChange(s, g, def, now, rng);
}

export function gameSkipLabel(s: GameHost): string | null {
  const g = s.game;
  if (!g) return null;
  if (g.phase === 'select') return 'roulette des jeux';
  if (g.phase === 'intro') return 'présentation du jeu';
  if (g.phase === 'end') return 'conclusion du jeu';
  if (g.gives.length) return 'distribution en attente';
  return GAMES[g.id]!.skipLabel(g.state);
}

export function gameSkip(s: GameHost, now: number, rng: Dice, out: BoardOut): boolean {
  const g = s.game;
  if (!g) return false;
  if (g.phase !== 'play') {
    // Animation : on termine son rendu, sans rien rejouer.
    g.deadline = now;
    s.deadline = now;
    return true;
  }
  if (g.gives.length) {
    g.gives.shift();
  } else {
    if (!GAMES[g.id]!.skipLabel(g.state)) return false;
    GAMES[g.id]!.skip(g.state, makeIO(s, g, now, rng, out));
  }
  afterChange(s, g, GAMES[g.id]!, now, rng);
  return true;
}

/**
 * Arrêt total du mini-jeu (bouton de l'hôte) : les distributions en attente
 * sont abandonnées, les fiches déjà créées restent, et on revient au plateau.
 */
export function gameAbort(s: GameHost, now: number): boolean {
  const g = s.game;
  if (!g) return false;
  g.gives = [];
  g.giveSinceAt = null;
  if (g.phase !== 'play' && g.phase !== 'end') g.state = null;
  g.phase = 'end';
  g.deadline = now;
  s.deadline = now;
  return true;
}

/** Projection publique de la session (aucun secret). */
export function gamePublic(g: GameSlot | null) {
  if (!g) return null;
  const def = GAMES[g.id]!;
  return {
    id: g.id, phase: g.phase, pool: g.pool, mode: g.mode, teams: g.teams, deadline: g.deadline, seenBefore: g.seenBefore,
    title: def.title, universe: def.universe, rules: g.rules ?? rulesOf(def, DEFAULT_GAME_OPTIONS),
    gives: g.gives.map(({ id, giver, amount, reason, untilAt }) => ({ id, giver, amount, reason, untilAt })),
    view: (g.phase === 'play' || g.phase === 'end') && g.state != null ? def.pub(g.state) : null,
  };
}
export type PublicGame = ReturnType<typeof gamePublic>;

export function gamePrivate(g: GameSlot | null, playerId: string): unknown {
  if (!g || (g.phase !== 'play' && g.phase !== 'end') || g.state == null) return null;
  return GAMES[g.id]!.priv(g.state, playerId);
}
