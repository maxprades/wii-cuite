import type { Rng } from '../src/rng.ts';

/** Source déterministe pour les tests : rejoue une liste de dés puis repart au début. */
export function scriptedRng(dice: number[]): Rng & { push(...v: number[]): void } {
  const queue = [...dice];
  let n = 0;
  return {
    int: (min, max) => {
      if (max === 7 && min === 1 && queue.length) return queue.shift()!;
      return min + (n++ % (max - min));
    },
    token: () => `tok-${(n++).toString().padStart(20, '0')}`,
    id: () => `id-${n++}`,
    push: (...v) => queue.push(...v),
  };
}
