import { describe, expect, it } from 'vitest';
import { countdownLabel, isEve, justTurned, untilNewYear } from '../src/tv/Reveillon.tsx';

describe('compte à rebours du réveillon', () => {
  it('se compte jusqu’à minuit le 31, puis souhaite la bonne année quelques secondes', () => {
    const eve = new Date(2026, 11, 31, 23, 59, 50);
    expect(isEve(eve)).toBe(true);
    expect(untilNewYear(eve)).toBe(10_000);
    expect(justTurned(eve)).toBe(false);
    expect(justTurned(new Date(2027, 0, 1, 0, 0, 5))).toBe(true);
    expect(justTurned(new Date(2027, 0, 1, 0, 1, 0))).toBe(false);
    expect(isEve(new Date(2027, 0, 1))).toBe(false);
  });
  it('s’affiche en heures puis en minutes et secondes', () => {
    expect(countdownLabel((5 * 3600 + 7 * 60) * 1000)).toBe('5 h 07');
    expect(countdownLabel(65_000)).toBe('01:05');
  });
});
