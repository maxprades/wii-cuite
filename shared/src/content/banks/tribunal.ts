import { ANSWERS_RAW } from './tribunalAnswers.ts';
import { PROMPTS_RAW } from './tribunalPrompts.ts';

export interface TribunalPrompt { id: string; text: string }
export interface TribunalAnswer { id: string; text: string }

export const TRIBUNAL_PROMPTS: readonly TribunalPrompt[] = PROMPTS_RAW.map((text, i) => ({ id: `tq${String(i + 1).padStart(3, '0')}`, text }));
export const TRIBUNAL_ANSWERS: readonly TribunalAnswer[] = ANSWERS_RAW.map((text, i) => ({ id: `ta${String(i + 1).padStart(3, '0')}`, text }));
