import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { AVATARS } from '@wii-cuite/shared';
import { LOOKS } from '../src/common/avatar3d/looks.ts';

describe('apparence des 30 personnages', () => {
  it('chaque avatar du catalogue a une apparence et une vignette', () => {
    for (const av of AVATARS) {
      const look = LOOKS[av.id];
      expect(look, av.id).toBeDefined();
      expect(look!.head, av.id).toBe(av.tete);
      expect(existsSync(new URL(`../public/avatars/${av.id}.png`, import.meta.url)), av.id).toBe(true);
    }
    expect(Object.keys(LOOKS)).toHaveLength(30);
  });

  it('les apparences sont toutes différentes', () => {
    const sig = new Set(Object.values(LOOKS).map((l) => JSON.stringify(l)));
    expect(sig.size).toBe(30);
  });
});
