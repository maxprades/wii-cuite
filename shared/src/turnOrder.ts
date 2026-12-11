/**
 * Tirage de l'ordre de passage (cahier des charges, section 4.2).
 *
 * Tous les humains lancent un dé à six faces. Le plus haut commence, l'ordre
 * suit les valeurs décroissantes. Seules les personnes à égalité relancent,
 * et uniquement pour se départager entre elles.
 *
 * Fonctions pures : le serveur leur fournit les valeurs tirées.
 */
export interface TurnOrderState {
  /** Groupes classés du premier au dernier ; un groupe de taille > 1 est une égalité à départager. */
  groups: string[][];
  /** Numéro de la manche de lancers en cours (1 = premier lancer). */
  round: number;
  /** Valeurs de la manche en cours, par joueur. */
  current: Record<string, number>;
  /** Historique complet de tous les lancers. */
  history: { round: number; playerId: string; value: number }[];
}

export function startTurnOrder(playerIds: string[]): TurnOrderState {
  if (playerIds.length < 1) throw new Error('Aucun joueur');
  return { groups: [[...playerIds]], round: 1, current: {}, history: [] };
}

/** Joueurs qui doivent encore lancer pendant la manche en cours. */
export function pendingRollers(state: TurnOrderState): string[] {
  return state.groups.filter((g) => g.length > 1).flat().filter((id) => state.current[id] === undefined);
}

/** Joueurs concernés par la manche en cours (qu'ils aient déjà lancé ou non). */
export function rollersOfRound(state: TurnOrderState): string[] {
  return state.groups.filter((g) => g.length > 1).flat();
}

export function isTurnOrderDone(state: TurnOrderState): boolean {
  return state.groups.every((g) => g.length === 1);
}

export function finalOrder(state: TurnOrderState): string[] | null {
  return isTurnOrderDone(state) ? state.groups.map((g) => g[0]!) : null;
}

export type RollOutcome =
  | { ok: true; state: TurnOrderState; roundClosed: boolean; ties: string[][] }
  | { ok: false; reason: 'not-expected' | 'already-rolled' | 'done' | 'bad-value' };

/**
 * Applique un lancer. Quand tous les joueurs attendus ont lancé, la manche est
 * close : chaque groupe à égalité est re-trié, les nouvelles égalités relancent.
 */
export function applyRoll(state: TurnOrderState, playerId: string, value: number): RollOutcome {
  if (isTurnOrderDone(state)) return { ok: false, reason: 'done' };
  if (!Number.isInteger(value) || value < 1 || value > 6) return { ok: false, reason: 'bad-value' };
  if (!rollersOfRound(state).includes(playerId)) return { ok: false, reason: 'not-expected' };
  if (state.current[playerId] !== undefined) return { ok: false, reason: 'already-rolled' };

  const next: TurnOrderState = {
    groups: state.groups.map((g) => [...g]),
    round: state.round,
    current: { ...state.current, [playerId]: value },
    history: [...state.history, { round: state.round, playerId, value }],
  };
  if (pendingRollers(next).length > 0) return { ok: true, state: next, roundClosed: false, ties: [] };

  const groups: string[][] = [];
  for (const g of next.groups) {
    if (g.length === 1) {
      groups.push(g);
      continue;
    }
    const byValue = new Map<number, string[]>();
    for (const id of g) {
      const v = next.current[id]!;
      byValue.set(v, [...(byValue.get(v) ?? []), id]);
    }
    for (const v of [...byValue.keys()].sort((x, y) => y - x)) groups.push(byValue.get(v)!);
  }
  const closed: TurnOrderState = { groups, round: next.round + 1, current: {}, history: next.history };
  return { ok: true, state: closed, roundClosed: true, ties: groups.filter((g) => g.length > 1) };
}
