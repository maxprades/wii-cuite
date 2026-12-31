/** Source d'aléatoire injectable : crypto en production, déterministe dans les tests. */
export interface Rng {
  int(minInclusive: number, maxExclusive: number): number;
  token(): string;
  id(): string;
}

export const cryptoRng: Rng = {
  // Web Crypto, présent dans Node comme dans le navigateur. Rejet des valeurs hautes : tirage sans biais.
  int: (min, max) => {
    const range = max - min;
    const limit = Math.floor(2 ** 32 / range) * range;
    const buf = new Uint32Array(1);
    do crypto.getRandomValues(buf); while (buf[0]! >= limit);
    return min + (buf[0]! % range);
  },
  token: () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join(''),
  id: () => crypto.randomUUID(),
};

/**
 * Dés reproductibles pour les tests de bout en bout uniquement (variable WII_SEED).
 * Les jetons et identifiants restent cryptographiques.
 */
export function seededDiceRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { ...cryptoRng, int: (min, max) => min + Math.floor(next() * (max - min)) };
}
