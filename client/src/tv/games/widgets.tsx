import { useEffect, useState } from 'react';
import type { PublicRoom } from '@wii-cuite/shared';
import { AvatarThumb, type ThumbMood } from '../../common/AvatarThumb.tsx';
import { avatarOf, nameOf } from '../../common/gameNet.ts';

/**
 * Roue générique : `target` = secteur tiré par le serveur ; la roue tourne
 * une seule fois vers lui. Sans cible : immobile (ou rotation lente d'attente).
 */
export function SpinWheel({ labels, colors, target, size = 340, spinMs = 4000, idle, textColor = '#fff', fontSize = 13 }: {
  labels: string[]; colors: string[]; target?: number | null; size?: number; spinMs?: number; idle?: boolean; textColor?: string; fontSize?: number;
}) {
  const n = labels.length;
  const seg = 360 / n;
  const r = 100;
  const angle = target === undefined || target === null ? 0 : 360 * 6 + (360 - (target * seg + seg / 2));
  const [rot, setRot] = useState(0);
  useEffect(() => {
    if (target === undefined || target === null) return;
    const id = requestAnimationFrame(() => setRot(angle));
    return () => cancelAnimationFrame(id);
  }, [target, angle]);
  return (
    <div className={`wheel big ${idle && (target === undefined || target === null) ? 'idle' : ''}`} style={{ width: size, height: size }}>
      <svg viewBox="-110 -110 220 220" style={{ transform: `rotate(${rot}deg)`, transition: target === undefined || target === null ? 'none' : `transform ${spinMs}ms cubic-bezier(.12,.8,.22,1)` }}>
        <circle r="108" fill="#5a3a14" />
        {labels.map((l, i) => {
          const a0 = ((i * seg - 90) * Math.PI) / 180, a1 = (((i + 1) * seg - 90) * Math.PI) / 180;
          const mid = (((i + 0.5) * seg - 90) * Math.PI) / 180;
          const tr = n > 12 ? 88 : 62;
          return (
            <g key={i}>
              {n === 1 ? <circle r={r} fill={colors[0]} stroke="#e9c46a" strokeWidth={2.5} /> : <path d={`M0 0 L${r * Math.cos(a0)} ${r * Math.sin(a0)} A${r} ${r} 0 0 1 ${r * Math.cos(a1)} ${r * Math.sin(a1)} Z`} fill={colors[i % colors.length]} stroke="#e9c46a" strokeWidth={n > 12 ? 0.8 : 2.5} />}
              <text x={tr * Math.cos(mid)} y={tr * Math.sin(mid)} transform={`rotate(${(i + 0.5) * seg + (n > 12 ? 0 : 0)} ${tr * Math.cos(mid)} ${tr * Math.sin(mid)})`}
                textAnchor="middle" dominantBaseline="middle" fill={textColor} fontWeight="900" fontSize={fontSize}>{l}</text>
            </g>
          );
        })}
        <circle r={n > 12 ? 62 : 18} fill={n > 12 ? '#7a4f1d' : '#fff'} stroke="#e9c46a" strokeWidth="3" />
        {n > 12 && <circle r="16" fill="#e9c46a" />}
      </svg>
      <div className="wheel-pin" />
    </div>
  );
}

/** Rangée d'avatars avec nom. */
export function Faces({ room, ids, mood = 'still', size = 44, dim }: { room: PublicRoom; ids: string[]; mood?: ThumbMood | ((id: string) => ThumbMood); size?: number; dim?: (id: string) => boolean }) {
  return (
    <div className="gs-faces">
      {ids.map((id) => (
        <span key={id} className={dim?.(id) ? 'dim' : ''}>
          <AvatarThumb id={avatarOf(room, id)} size={size} mood={typeof mood === 'function' ? mood(id) : mood} />
          <b>{nameOf(room, id)}</b>
        </span>
      ))}
    </div>
  );
}
