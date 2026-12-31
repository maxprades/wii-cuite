import { describe, expect, it } from 'vitest';
import { QUIZ, QUIZ_BANK, quizPoints, teamScore, splitAmount, selectionWeights, availableGames, weightedPick, GAME_IDS } from '../src/index.ts';
import { harness, seeded } from './gameHarness.ts';

describe('Quiz', () => {
  it('score : 100 + bonus de vitesse 0 à 50', () => {
    expect(quizPoints(0)).toBe(150);
    expect(quizPoints(20_000)).toBe(100);
    expect(quizPoints(30_000)).toBe(100);
  });

  it('mauvaise réponse = 1, pas de réponse ni passage = rien', () => {
    const h = harness(QUIZ, ['a', 'b', 'c', 'd']);
    h.step(); // ready → question
    const q = h.s.questions[0]!;
    h.env.now += 1000;
    h.act('a', { choice: q.correct });
    h.act('b', { choice: (q.correct + 1) % 4 });
    h.act('c', { pass: true });
    expect(() => h.act('a', { choice: 0 })).toThrow(/verrouillée/);
    h.step(); // d ne répond pas : clôture
    expect(h.s.phase).toBe('reveal');
    expect(h.rec.awards).toEqual([expect.objectContaining({ playerId: 'b', points: 1 })]);
    expect(h.s.scores.a).toBe(quizPoints(1000));
    expect(h.s.scores.c).toBe(0);
    expect(h.pub().reveal.correct).toBe(q.correct);
  });

  it('se clôt dès que tout le monde a répondu, et dure 10 questions', () => {
    const h = harness(QUIZ, ['a', 'b']);
    for (let i = 0; i < 10; i++) {
      h.step();
      expect(h.pub().reveal).toBeNull();
      h.act('a', { choice: 0 }); h.act('b', { choice: 1 });
      expect(h.s.phase).toBe('reveal');
      h.step();
    }
    expect(QUIZ.over(h.s)).toBe(true);
    expect(new Set(h.s.questions.map((q) => q.id)).size).toBe(10);
  });

  it('les questions maison tombent à coup sûr au premier Quiz et ne reviennent pas ensuite', () => {
    const answers = { 'maison-tina': 'Oui, trop hâte !', 'maison-208': '29 (fait par Alex)' };
    for (const seed of [1, 2, 3, 4, 5]) {
      const h = harness(QUIZ, ['a', 'b'], {}, seed);
      expect(h.s.questions).toHaveLength(10);
      for (const [id, good] of Object.entries(answers)) {
        const mine = h.s.questions.filter((q) => q.id === id);
        expect(mine).toHaveLength(1);
        expect(mine[0]!.choices[mine[0]!.correct]).toBe(good);
      }
      for (let i = 0; i < 6; i++) {
        const again = QUIZ.start(['a', 'b'], null, h.io());
        expect(again.questions).toHaveLength(10);
        expect(again.questions.some((q) => q.id.startsWith('maison-'))).toBe(false);
      }
    }
  });

  it('aucune bonne réponse n’est publiée avant la révélation', () => {
    const h = harness(QUIZ, ['a', 'b']);
    h.step();
    const p = JSON.stringify(h.pub());
    expect(h.pub().reveal).toBeNull();
    expect(p).not.toContain('"correct"');
  });

  it('équipes : moyenne des scores individuels', () => {
    expect(teamScore(['a', 'b'], { a: 150, b: 0 })).toBe(75);
    expect(teamScore(['c'], { c: 100 })).toBe(100);
  });

  it('banque : quatre réponses uniques, source et explication', () => {
    for (const q of QUIZ_BANK) {
      expect(new Set([q.a, ...q.wrong]).size, q.id).toBe(4);
      expect(q.source, q.id).toMatch(/^https:\/\//);
      expect(q.explain.length, q.id).toBeGreaterThan(5);
    }
    expect(new Set(QUIZ_BANK.map((q) => q.id)).size).toBe(QUIZ_BANK.length);
  });
});

describe('équipes et sélection', () => {
  it('partage équitable avec reliquat tournant, somme conservée', () => {
    const m = splitAmount(7, ['a', 'b', 'c'], 1);
    expect([...m.values()].reduce((x, y) => x + y)).toBe(7);
    expect(m.get('b')).toBe(3);
    expect(m.get('a')).toBe(2);
  });

  it('poids de récence explicites, jamais nuls', () => {
    expect(selectionWeights(['quiz', 'pmu', 'carre', 'tribunal'], ['tribunal', 'carre', 'quiz'])).toEqual([0.25, 1, 0.5, 0.75]);
  });

  it('un jeu récent sort moins souvent mais sort encore', () => {
    const rng = seeded(9);
    const pool = ['quiz', 'pmu'] as const;
    let quiz = 0;
    for (let i = 0; i < 4000; i++) if (weightedPick(pool, selectionWeights([...pool], ['quiz']), rng) === 'quiz') quiz++;
    expect(quiz / 4000).toBeGreaterThan(0.15);
    expect(quiz / 4000).toBeLessThan(0.25);
  });

  it('les jeux incompatibles avec le nombre d’humains sont retirés', () => {
    expect(availableGames(['a', 'b', 'c', 'd', 'e', 'f'], GAME_IDS)).toContain('quiz');
    // Imposteur : 3 humains au moins, les bots du salon ne comptent pas.
    expect(availableGames(['a', 'b', 'bot:4'], GAME_IDS)).not.toContain('imposteur');
    expect(availableGames(['a', 'b', 'bot:4'], GAME_IDS)).toContain('quiz');
    expect(availableGames(['a', 'b', 'c', 'bot:4'], GAME_IDS)).toContain('imposteur');
  });
});
