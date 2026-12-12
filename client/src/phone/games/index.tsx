import type { ComponentType } from 'react';
import type { GameId } from '@wii-cuite/shared';
import type { PhoneGameProps } from './GameScreen.tsx';
import { QuizPhone } from './QuizPhone.tsx';
import { ImposteurPhone, JamaisPhone, TribunalPhone } from './PartyPhone.tsx';
import { PmuPhone, RoulettePhone } from './CasinoPhone.tsx';
import { CarrePhone, NonantePhone, PyramidePhone } from './CardsPhone.tsx';

export const PHONE_GAMES: Partial<Record<GameId, ComponentType<PhoneGameProps>>> = {
  quiz: QuizPhone,
  jamais: JamaisPhone,
  imposteur: ImposteurPhone,
  tribunal: TribunalPhone,
  roulette: RoulettePhone,
  pmu: PmuPhone,
  nonante: NonantePhone,
  pyramide: PyramidePhone,
  carre: CarrePhone,
};
