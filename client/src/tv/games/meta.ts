import type { GameId } from '@wii-cuite/shared';

/** Identité visuelle de chaque mini-jeu (roulette de sélection, bandeaux). */
export const GAME_META: Record<GameId, { emoji: string; color: string; short: string }> = {
  nonante: { emoji: '💯', color: '#22a6b3', short: 'Le 99' },
  pyramide: { emoji: '🔺', color: '#e1a33b', short: 'Pyramide' },
  carre: { emoji: '🃏', color: '#a0522d', short: 'Le Carré' },
  tribunal: { emoji: '⚖️', color: '#6c5ce7', short: 'Tribunal' },
  jamais: { emoji: '🙊', color: '#e84393', short: 'J’ai déjà' },
  quiz: { emoji: '🎓', color: '#2e7de1', short: 'Quiz' },
  pmu: { emoji: '🐎', color: '#27ae60', short: 'PMU' },
  roulette: { emoji: '🎰', color: '#c0392b', short: 'Roulette' },
  imposteur: { emoji: '🕵️', color: '#2d3436', short: 'Imposteur' },
};
