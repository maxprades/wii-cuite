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

export type { QuizCat, QuizEntry } from './quizKit.ts';
export const QUIZ_BANK: readonly QuizEntry[] = [...QUIZ_A, ...QUIZ_B, ...QUIZ_C];
