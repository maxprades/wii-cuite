/**
 * Banque du Quiz de culture générale (section 8.6). Chaque entrée : la bonne
 * réponse `a`, trois propositions fausses, une courte explication et une
 * source vérifiable (article encyclopédique stable). Catégories équilibrées,
 * niveaux 1 (facile) à 3. Le serveur mélange l'ordre des propositions.
 * Ajouter une question : voir docs/CONTENU.md.
 */
import type { QuizEntry } from './quizKit.ts';
import { QUIZ_A } from './quizA.ts';
import { QUIZ_B } from './quizB.ts';
import { QUIZ_C } from './quizC.ts';
import { QUIZ_FUN, QUIZ_HOUSE } from './quizFun.ts';

export { QUIZ_HOUSE } from './quizFun.ts';
export type { QuizCat, QuizEntry } from './quizKit.ts';
export const QUIZ_BANK: readonly QuizEntry[] = [...QUIZ_A, ...QUIZ_B, ...QUIZ_C, ...QUIZ_FUN, ...QUIZ_HOUSE];
/** Questions simples et drôles, jouées en priorité ; les questions faciles classiques complètent. */
export const QUIZ_FUN_BANK: readonly QuizEntry[] = QUIZ_FUN;
export const QUIZ_EASY_BANK: readonly QuizEntry[] = [...QUIZ_A, ...QUIZ_B, ...QUIZ_C].filter((q) => q.level === 1);
