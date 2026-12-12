import type { GameDef, GameId } from './framework.ts';
import { CARRE } from './carre.ts';
import { IMPOSTEUR } from './imposteur.ts';
import { JAMAIS } from './jamais.ts';
import { NONANTE } from './nonante.ts';
import { PMU } from './pmu.ts';
import { PYRAMIDE } from './pyramide.ts';
import { QUIZ } from './quiz.ts';
import { ROULETTE } from './roulette.ts';
import { TRIBUNAL } from './tribunal.ts';

/** Jeux disponibles pour la roulette de sélection. */
export const GAMES: Partial<Record<GameId, GameDef>> = {
  nonante: NONANTE,
  pyramide: PYRAMIDE,
  carre: CARRE,
  tribunal: TRIBUNAL,
  jamais: JAMAIS,
  quiz: QUIZ,
  pmu: PMU,
  roulette: ROULETTE,
  imposteur: IMPOSTEUR,
};
