/** Partie enregistrée dans le navigateur du grand écran (page en ligne). */
export const SAVE_KEY = 'wii-cuite:partie';

/** Ce que la page de garde doit savoir de la partie enregistrée, sans la réveiller. */
export function savedGame(storage: Pick<Storage, 'getItem'>): { code: string; started: boolean; players: number } | null {
  try {
    const s = JSON.parse(storage.getItem(SAVE_KEY) ?? 'null') as { format: number; code: string; phase: string; players: unknown[] } | null;
    return s?.format === 1 ? { code: s.code, started: s.phase !== 'lobby', players: s.players.length } : null;
  } catch { return null; }
}
