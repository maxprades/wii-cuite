import type { GameId } from '@wii-cuite/shared';
import type { TvGameDef } from './GameStage.tsx';
import { QUIZ_TV } from './QuizTv.tsx';
import { IMPOSTEUR_TV, JAMAIS_TV, TRIBUNAL_TV } from './PartyTv.tsx';
import { PMU_TV, ROULETTE_TV } from './CasinoTv.tsx';
import { CARRE_TV, NONANTE_TV, PYRAMIDE_TV } from './CardsTv.tsx';

export const TV_GAMES: Partial<Record<GameId, TvGameDef>> = {
  quiz: QUIZ_TV,
  jamais: JAMAIS_TV,
  imposteur: IMPOSTEUR_TV,
  tribunal: TRIBUNAL_TV,
  roulette: ROULETTE_TV,
  pmu: PMU_TV,
  nonante: NONANTE_TV,
  pyramide: PYRAMIDE_TV,
  carre: CARRE_TV,
};
