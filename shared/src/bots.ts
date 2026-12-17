/**
 * Bots du salon : des joueurs à part entière, ajoutés sur le Mac avant la
 * partie (2 humains + jusqu'à 2 bots). Ils lancent leur dé, choisissent leur
 * chemin, résolvent leurs cases, participent aux mystères et aux mini-jeux
 * (sauf l'Imposteur, qui se joue à voix haute).
 *
 * Ce module ne fait que décider : il liste les décisions attendues d'un bot à
 * l'instant présent (« intentions »), chacune avec une clé stable et un délai
 * de réflexion. Le serveur fixe l'heure d'exécution la première fois qu'il voit
 * une clé, puis exécute l'action par le même chemin qu'un téléphone.
 *
 * Les bots propres à un jeu (Tribunal, 99) gardent leur fonctionnement : ces
 * jeux font déjà jouer tout identifiant `bot:…`, bots du salon compris.
 */
import type { BoardState } from './board/game.ts';
import type { Choice } from './board/rules.ts';
import type { Dice, EffectAct } from './board/effects.ts';
import { isBot, type GameId } from './games/framework.ts';
import type { QuizState } from './games/quiz.ts';
import type { JamaisState } from './games/jamais.ts';
import type { PmuState } from './games/pmu.ts';
import type { Bet, BetKind, RouletteState } from './games/roulette.ts';
import { validCombos } from './games/roulette.ts';
import type { PyramideState } from './games/pyramide.ts';
import type { CarreState } from './games/carre.ts';

/** Au plus deux bots dans le salon. */
export const MAX_LOBBY_BOTS = 2;
/** Identifiants des bots du salon : distincts de ceux qu'ajoutent le Tribunal et le 99 (bot:0 à bot:2). */
export const LOBBY_BOT_IDS = ['bot:4', 'bot:5'] as const;
export const LOBBY_BOT_NAMES = ['Robo-Gérard', 'Josiane 2.0'] as const;
/** Avatars préférés des bots (pris s'ils sont libres). */
export const LOBBY_BOT_AVATARS = ['canard-notaire', 'chien-maitre-hotel', 'loutre-championne', 'capybara-peignoir', 'grenouille-culturiste', 'mouton-pdg'];

/** Temps de réflexion des bots : environ 2,5 fois plus courts qu'avant (retour de partie test), sauf réflexes. */
/** Bonne réponse d'un bot aux questions et calculs (il n'est pas infaillible). */
export const BOT_ACCURACY = 0.55;

export type BotDo =
  | { kind: 'roll' }
  | { kind: 'choose'; choice: Choice }
  | { kind: 'effect'; act: EffectAct }
  | { kind: 'game'; act: unknown };

export interface BotIntent {
  /** Identifie la décision : une même clé n'est exécutée qu'une fois. */
  key: string;
  bot: string;
  /** Temps de réflexion (ms, avant accélération de test), tiré une fois par clé. */
  delay: [number, number];
  /** Heure absolue minimale (réflexe : après le passage au vert). */
  after?: number;
  /** Décide au moment d'agir (`waited` : temps de réflexion écoulé depuis que la décision est attendue). */
  decide(rng: Dice, now: number, waited: number): BotDo;
}

const chance = (rng: Dice, p: number) => rng.int(0, 1000) < p * 1000;
const pickOne = <T>(rng: Dice, arr: readonly T[]): T => arr[rng.int(0, arr.length)]!;
/** Réponse parmi quatre : juste avec la probabilité donnée, sinon une autre au hasard. */
function answer(rng: Dice, correct: number | undefined, n = 4): number {
  if (correct === undefined) return rng.int(0, n);
  if (chance(rng, BOT_ACCURACY)) return correct;
  const wrong = Array.from({ length: n }, (_, i) => i).filter((i) => i !== correct);
  return pickOne(rng, wrong);
}

/** Toutes les décisions attendues d'un bot du salon sur le plateau, maintenant. */
export function boardBotIntents(b: BoardState, bots: ReadonlySet<string>): BotIntent[] {
  const active = b.order[b.current]!;
  const out: BotIntent[] = [];
  if (b.step === 'roll' && bots.has(active)) {
    out.push({ key: `roll:${b.turn}`, bot: active, delay: [500, 1050], decide: () => ({ kind: 'roll' }) });
  }
  if (b.step === 'fork' && b.fork && bots.has(active)) {
    out.push({ key: `fork:${b.turn}:${b.fork.at}`, bot: active, delay: [600, 1200], decide: (rng) => ({ kind: 'choose', choice: rng.int(0, 2) as Choice }) });
  }
  if (b.step === 'effect' && b.effect) out.push(...effectIntents(b, bots));
  if (b.step === 'minigame' && b.game && b.game.phase === 'play' && !b.game.gives.length) out.push(...gameIntents(b.game.id, b.game.key, b.game.state, bots));
  return out;
}

function effectIntents(b: BoardState, bots: ReadonlySet<string>): BotIntent[] {
  const e = b.effect!;
  const key = `fx:${e.id}`;
  const out: BotIntent[] = [];
  if (e.phase === 'give') {
    const giver = e.giver ?? e.player;
    if (bots.has(giver)) {
      out.push({
        key: `${key}:give`, bot: giver, delay: [600, 1200],
        decide: (rng) => ({ kind: 'effect', act: { type: 'give', to: pickOne(rng, b.order.filter((id) => id !== giver && !isBot(id))) } }),
      });
    }
    return out;
  }
  if (e.kind === 'mystere') {
    const m = e.mystery!;
    if (e.phase !== 'play') return out;
    const players = m.type === 'des' ? m.round?.players ?? [] : m.participants;
    for (const bot of players) {
      if (!bots.has(bot) || m.done.includes(bot)) continue;
      const k = `${key}:mys:${m.rounds?.length ?? 0}:${bot}`;
      if (m.type === 'buzzer') {
        const goAt = m.goAt ?? 0;
        out.push({
          key: k, bot, delay: [280, 750], after: goAt,
          decide: (_rng, now) => ({ kind: 'effect', act: { type: 'buzz', reactionMs: Math.max(150, now - goAt) } }),
        });
      } else if (m.type === 'des') {
        out.push({ key: k, bot, delay: [400, 1200], decide: () => ({ kind: 'effect', act: { type: 'roll' } }) });
      } else if (m.type === 'question' || m.type === 'calcul') {
        const correct = b.secret?.mys?.correct;
        out.push({
          key: k, bot, delay: [1000, 3600],
          decide: (rng, _now, waited) => ({ kind: 'effect', act: { type: 'answer', answer: { choice: answer(rng, correct), reactionMs: waited } } }),
        });
      } else {
        out.push({ key: k, bot, delay: [600, 2000], decide: (rng) => ({ kind: 'effect', act: { type: 'chest', value: rng.int(0, 3) as 0 | 1 | 2 } }) });
      }
    }
    return out;
  }
  if (!bots.has(e.player)) return out;
  const bot = e.player;
  if (e.kind === 'autoroute' && e.phase === 'play') {
    const a = e.autoroute!;
    const ref = a.cards[a.cards.length - 1]!;
    out.push({
      key: `${key}:ar:${a.attempt}:${a.cards.length}`, bot, delay: [550, 1100],
      decide: (rng) => ({ kind: 'effect', act: { type: 'guess', value: ref.rank > 8 ? 'moins' : ref.rank < 8 ? 'plus' : pickOne(rng, ['plus', 'moins'] as const) } }),
    });
  }
  if (e.kind === 'hasard' && e.phase === 'wait') {
    const env = e.hasard?.game === 'enveloppes';
    out.push({
      key: `${key}:wait`, bot, delay: [600, 1300],
      decide: (rng) => ({ kind: 'effect', act: env ? { type: 'pick', value: rng.int(0, 2) as 0 | 1 } : { type: 'go' } }),
    });
  }
  if (e.kind === 'defi' && e.phase === 'play' && e.defi) {
    const d = e.defi;
    const secret = b.secret ?? {};
    if (d.game === 'reflexe') {
      const goAt = d.goAt ?? 0;
      out.push({
        key: `${key}:defi`, bot, delay: [300, 950], after: goAt,
        decide: (_rng, now) => ({ kind: 'effect', act: { type: 'answer', answer: { reactionMs: Math.max(150, now - goAt) } } }),
      });
    } else if (d.game === 'memoire') {
      out.push({
        key: `${key}:defi`, bot, delay: [1200, 2400],
        decide: (rng) => {
          const seq = [...(secret.sequence ?? [])];
          // Un trou de mémoire de temps en temps.
          if (!chance(rng, BOT_ACCURACY + 0.15) && seq.length) seq[rng.int(0, seq.length)] = (seq[0]! + 1 + rng.int(0, 3)) % 4;
          return { kind: 'effect', act: { type: 'answer', answer: { sequence: seq } } };
        },
      });
    } else {
      out.push({
        key: `${key}:defi`, bot, delay: [1000, 2800],
        decide: (rng) => ({ kind: 'effect', act: { type: 'answer', answer: { choice: answer(rng, secret.correct, d.choices?.length ?? 4) } } }),
      });
    }
  }
  return out;
}

const ROULETTE_SIMPLE: BetKind[] = ['rouge', 'noir', 'pair', 'impair', 'manque', 'passe'];

/** Paris d'un bot à la roulette : une chance simple, parfois une douzaine ou un plein. */
function rouletteBets(rng: Dice): Bet[] {
  const simple = (stake: number): Bet => { const kind = pickOne(rng, ROULETTE_SIMPLE); return { kind, numbers: validCombos(kind)[0]!, stake }; };
  const r = rng.int(0, 10);
  if (r < 6) return [simple(rng.int(1, 4))];
  if (r < 8) return [{ kind: 'douzaine', numbers: pickOne(rng, validCombos('douzaine')), stake: rng.int(1, 3) }];
  return [{ kind: 'plein', numbers: [rng.int(0, 37)], stake: 1 }, simple(1)];
}

/** Décisions attendues des bots du salon dans le mini-jeu en cours. */
export function gameIntents(id: GameId, slotKey: string, state: unknown, bots: ReadonlySet<string>): BotIntent[] {
  const out: BotIntent[] = [];
  const k = (x: string, bot: string) => `g:${slotKey}:${id}:${x}:${bot}`;
  const play = (act: unknown): BotDo => ({ kind: 'game', act });
  if (id === 'quiz') {
    const s = state as QuizState;
    if (s.phase !== 'question') return out;
    const q = s.questions[s.i]!;
    for (const bot of s.players) if (bots.has(bot) && !s.answers[bot]) {
      out.push({ key: k(`q${s.i}`, bot), bot, delay: [1200, 5200], decide: (rng) => play({ choice: answer(rng, q.correct) }) });
    }
  } else if (id === 'jamais') {
    const s = state as JamaisState;
    if (s.phase !== 'vote') return out;
    for (const bot of s.players) if (bots.has(bot) && !s.votes[bot]) {
      out.push({ key: k(`a${s.i}`, bot), bot, delay: [800, 3200], decide: (rng) => play({ vote: rng.int(0, 2) ? 'deja' : 'jamais' }) });
    }
  } else if (id === 'pmu') {
    const s = state as PmuState;
    if (s.phase !== 'pick') return out;
    for (const bot of s.players) if (bots.has(bot) && !(bot in s.picks)) {
      out.push({
        key: k(`c${s.race}`, bot), bot, delay: [1200, 3600],
        decide: (rng) => {
          const a = { rank: rng.int(2, 14), suit: rng.int(0, 4) };
          let c = { rank: rng.int(2, 14), suit: rng.int(0, 4) };
          while (c.rank === a.rank && c.suit === a.suit) c = { rank: rng.int(2, 14), suit: rng.int(0, 4) };
          return play({ horse: rng.int(0, 4), cards: [a, c] });
        },
      });
    }
  } else if (id === 'roulette') {
    const s = state as RouletteState;
    if (s.phase !== 'bet') return out;
    for (const bot of s.players) if (bots.has(bot) && s.bets[bot] === undefined) {
      out.push({ key: k(`l${s.spin}`, bot), bot, delay: [1200, 4000], decide: (rng) => play({ bets: rouletteBets(rng) }) });
    }
  } else if (id === 'pyramide') {
    const s = state as PyramideState;
    if (s.phase !== 'choose' || !bots.has(s.active)) return out;
    out.push({
      key: k(`p${s.turn}`, s.active), bot: s.active, delay: [800, 1800],
      decide: (rng) => {
        const hidden = s.slots.map((x, i) => (x.open ? -1 : i)).filter((i) => i >= 0);
        return play({ slot: pickOne(rng, hidden), color: rng.int(0, 2) ? 'rouge' : 'noir' });
      },
    });
  } else if (id === 'carre') {
    const s = state as CarreState;
    if (s.phase === 'announce') {
      const card = s.grid[s.idx]!.card;
      for (const bot of s.players) if (bots.has(bot) && !s.answered.includes(bot)) {
        out.push({
          key: k(`c${s.idx}`, bot), bot, delay: [800, 2800],
          decide: (rng) => {
            const hand = s.hands[bot] ?? [];
            const slot = hand.findIndex((c) => c.rank === card.rank);
            const others = s.players.filter((p) => p !== bot);
            // Il annonce s'il a la valeur ; il bluffe parfois.
            if (slot >= 0 || chance(rng, 0.2)) return play({ claim: { target: pickOne(rng, others), slot: slot >= 0 ? slot : rng.int(0, hand.length || 1) } });
            return play({ pass: true });
          },
        });
      }
    } else if (s.phase === 'decide') {
      const claim = s.claims[s.qi];
      if (claim && bots.has(claim.target)) {
        out.push({ key: k(`d${s.idx}-${s.qi}`, claim.target), bot: claim.target, delay: [800, 2000], decide: (rng) => play({ verdict: chance(rng, 0.45) ? 'menteur' : 'crois' }) });
      }
    }
  }
  // Tribunal et 99 : le jeu fait jouer lui-même tout `bot:…`. Imposteur : réservé aux humains.
  return out;
}
