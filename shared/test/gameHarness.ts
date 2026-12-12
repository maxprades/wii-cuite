import { DEFAULT_GAME_OPTIONS, type Dice, type GameDef, type GameIO, type GameOptions } from '../src/index.ts';

/** Aléatoire reproductible (LCG) pour les tests de mini-jeux. */
export function seeded(seed = 1): Dice {
  let x = seed >>> 0 || 1;
  return { int: (min, max) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return min + (x % Math.max(1, max - min)); } };
}

export interface Recorded { awards: { key: string; playerId: string; points: number; reason: string; from?: string | null }[]; gives: { key: string; giver: string; amount: number; reason: string }[] }

/** Fait tourner un module de jeu seul, avec une horloge manuelle. */
export function harness<S>(def: GameDef<S>, players: string[], opts: Partial<GameOptions> = {}, seed = 3, teams: string[][] | null = null) {
  const rec: Recorded = { awards: [], gives: [] };
  const seen: Record<string, string[]> = {};
  const env = { now: 0 };
  const rng = seeded(seed);
  const io = (): GameIO => ({
    now: env.now, rng, opts: { ...DEFAULT_GAME_OPTIONS, ...opts }, ms: (x) => x, name: (id) => id, online: () => true,
    seen: (b) => (seen[b] ??= []),
    award: (key, list) => { for (const a of list) rec.awards.push({ key, ...a }); },
    give: (key, giver, amount, reason) => { rec.gives.push({ key, giver, amount, reason }); },
  });
  const s = def.start(players, teams, io());
  return {
    s, rec, env, io,
    act(player: string, act: unknown) { def.act(s, player, act, io()); },
    /** Avance l'horloge jusqu'à la prochaine échéance et l'applique. */
    step() { const d = def.deadline(s); if (d === null) throw new Error('aucune échéance'); env.now = Math.max(env.now, d); def.tick(s, io()); },
    skip() { def.skip(s, io()); },
    pub: () => def.pub(s) as any,
    priv: (id: string) => def.priv(s, id) as any,
  };
}
