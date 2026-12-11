import { randomInt, randomBytes, randomUUID } from 'node:crypto';

/** Source d'aléatoire injectable : crypto en production, déterministe dans les tests. */
export interface Rng {
  int(minInclusive: number, maxExclusive: number): number;
  token(): string;
  id(): string;
}

export const cryptoRng: Rng = {
  int: (min, max) => randomInt(min, max),
  token: () => randomBytes(24).toString('base64url'),
  id: () => randomUUID(),
};
