import { useEffect, useRef } from 'react';
import type { PublicRoom } from '@wii-cuite/shared';
import { sfx } from '../common/sound.ts';

/** Bruitages du Mac déclenchés par les changements d'état publics (jamais par les téléphones). */
export function useTvSounds(room: PublicRoom | null) {
  const prev = useRef<Record<string, unknown>>({});
  useEffect(() => {
    if (!room) return;
    const b = room.board;
    const now: Record<string, unknown> = {
      roll: b?.roll ? `${b.turn}:${b.roll.at}` : null,
      game: b?.game ? `${b.turn}:${b.game.phase}` : null,
      gives: b?.game?.gives.length ?? 0,
      pause: room.pause.manual,
      effect: b?.effect?.result ? b.effect.id : null,
      victory: b?.step === 'victory',
    };
    const p = prev.current;
    if (now.roll && now.roll !== p.roll) sfx('dice');
    if (now.game && now.game !== p.game) {
      const phase = b!.game!.phase;
      sfx(phase === 'select' ? 'select' : phase === 'intro' ? 'intro' : phase === 'end' ? 'win' : 'reveal');
    }
    if ((now.gives as number) > ((p.gives as number) ?? 0)) sfx('give');
    if (now.pause !== p.pause && p.pause !== undefined) sfx('pause');
    if (now.effect && now.effect !== p.effect) sfx(b!.effect!.result!.success === false ? 'fail' : b!.effect!.result!.success ? 'win' : 'reveal');
    if (now.victory && !p.victory) sfx('win');
    prev.current = now;
  }, [room]);
}
