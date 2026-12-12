export type QuizCat = 'histoire' | 'geo' | 'sciences' | 'arts' | 'sport' | 'pop' | 'quotidien';
export interface QuizEntry { id: string; cat: QuizCat; level: 1 | 2 | 3; q: string; a: string; wrong: [string, string, string]; explain: string; source: string }

const W = 'https://fr.wikipedia.org/wiki/';
/** Raccourci : la source est un titre d'article de Wikipédia en français, ou une URL complète. */
export const e = (id: string, cat: QuizCat, level: 1 | 2 | 3, q: string, a: string, wrong: [string, string, string], explain: string, source: string): QuizEntry =>
  ({ id, cat, level, q, a, wrong, explain, source: source.startsWith('http') ? source : W + source });
