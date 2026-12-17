import { useMemo } from 'react';
import type { PublicRoom } from '@wii-cuite/shared';
import { useServerNow } from '../../common/effectUi.tsx';
import { GAME_META } from './meta.ts';
import './games.css';

const ITEM = 13; // largeur d'une case, en em
const LAPS = 4;

/**
 * Roulette visuelle de sélection (section 5). Le serveur a déjà choisi le
 * jeu ; la bande défile et ralentit pour s'arrêter dessus, à l'heure fixée.
 */
export function SelectRoulette({ room }: { room: PublicRoom }) {
  const g = room.board!.game!;
  // Décalage d'horloge figé à la réception de l'état : recalculé à chaque rendu, il annulait
  // l'avance du temps local et la roue restait bloquée jusqu'au prochain message du serveur.
  const offset = useMemo(() => room.serverNow - Date.now(), [room.serverNow]);
  const now = useServerNow(offset, room.pause.frozenAt, 33);
  const pool = g.pool;
  const target = LAPS * pool.length + pool.indexOf(g.id);
  const end = (g.deadline ?? now) - 1500;
  const total = 4200;
  const k = Math.min(1, Math.max(0, 1 - (end - now) / total));
  const eased = 1 - Math.pow(1 - k, 3);
  const pos = eased * target;
  const done = k >= 1;
  const items = Array.from({ length: target + 3 }, (_, i) => pool[i % pool.length]!);
  return (
    <div className="sel-wrap">
      <div className="panel sel-card">
        <div className="gs-kicker" style={{ ['--gc' as string]: '#2e7de1' }}>Case Mini-jeu</div>
        <h2>Roulette des mini-jeux</h2>
        <div className="sel-strip">
          <div className="sel-items" style={{ transform: `translateX(${-(pos + 0.5) * ITEM}em)` }}>
            {items.map((id, i) => (
              <div key={i} className={`sel-item ${done && i === target ? 'win' : ''}`} style={{ background: GAME_META[id].color }}>
                <span className="e">{GAME_META[id].emoji}</span>{GAME_META[id].short}
              </div>
            ))}
          </div>
        </div>
        <div className="sel-result">{done ? `C’est parti pour ${g.title} !` : ' '}</div>
      </div>
    </div>
  );
}
