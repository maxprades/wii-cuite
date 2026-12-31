import { describe, expect, it } from 'vitest';
import { BOARD } from '@wii-cuite/shared';
import { CRITTERS, planRun, runLength, type CritterId } from '../src/tv/board/Critters.tsx';

const ids = Object.keys(CRITTERS) as CritterId[];
const possible = (tile: number) => ids.filter((id) => CRITTERS[id].zones.includes(BOARD.tiles[tile]!.zone) && planRun(id, tile, false, 1));

describe('passages d’animaux', () => {
  it('chaque animal peut passer quelque part, sans durer trop longtemps', () => {
    for (const id of ids) {
      const runs = BOARD.tiles.map((t) => (CRITTERS[id].zones.includes(t.zone) ? planRun(id, t.id, false, 1) : null)).filter((r) => r !== null);
      expect(runs.length, id).toBeGreaterThan(5);
      for (const r of runs) { expect(runLength(r)).toBeGreaterThan(1); expect(runLength(r)).toBeLessThan(35); }
    }
  });
  it('presque toutes les cases avant le sommet ont un passage possible', () => {
    const empty = BOARD.tiles.filter((t) => t.zone !== 'sommet' && possible(t.id).length === 0).map((t) => t.id);
    expect(empty.length, empty.join(',')).toBeLessThan(12);
  });
  it('les animaux marins ne passent que devant le ponton', () => {
    for (const t of BOARD.tiles) if (t.deck !== 'ponton') expect(planRun('baleine', t.id)).toBeNull();
  });
});
