import { useEffect, useState } from 'react';
import { ROULETTE_SEGMENTS, type Outcome } from '@wii-cuite/shared';
import './effects.css';

/** Couleurs du défi mémoire (rouge, bleu, vert, jaune), dans l'ordre des boutons. */
export const MEMORY_HEX = ['#e8453c', '#2e7de1', '#2fb456', '#f5b400'];
/** Quatre réponses : couleurs franches + lettres, jamais la couleur seule. */
export const CHOICE_STYLE = [
  { c: '#e8453c', l: 'A' }, { c: '#2e7de1', l: 'B' }, { c: '#2fb456', l: 'C' }, { c: '#f5b400', l: 'D' },
];

/** Heure serveur, rafraîchie à l'écran (figée pendant une pause). */
export function useServerNow(offset: number, frozenAt: number | null, every = 100) {
  const [now, setNow] = useState(() => frozenAt ?? Date.now() + offset);
  useEffect(() => {
    if (frozenAt !== null) { setNow(frozenAt); return; }
    const id = setInterval(() => setNow(Date.now() + offset), every);
    setNow(Date.now() + offset);
    return () => clearInterval(id);
  }, [offset, frozenAt, every]);
  return now;
}

/** Barre de temps restant d'un défi. */
export function TimeBar({ now, until, total }: { now: number; until: number; total: number }) {
  const left = Math.max(0, until - now);
  return (
    <div className="timebar" aria-label={`${Math.ceil(left / 1000)} secondes`}>
      <i style={{ width: `${Math.min(100, (left / total) * 100)}%` }} />
      <span>{Math.ceil(left / 1000)} s</span>
    </div>
  );
}

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

/**
 * Face de dé. Quand la valeur arrive, le dé roule `rollMs` puis la montre
 * (une seule fois : un rechargement en pleine révélation montre la valeur).
 */
export function DieFace({ value, size = 120, rollMs = 1100, roll = false }: { value?: number; size?: number; rollMs?: number; roll?: boolean }) {
  const [shown, setShown] = useState<number | undefined>(undefined);
  // `roll` : le dé roule aussi quand sa valeur est déjà connue au montage (téléphones).
  const [first] = useState(roll ? undefined : value);
  useEffect(() => {
    if (value === undefined) { setShown(undefined); return; }
    if (first === value) { setShown(value); return; }
    const id = setTimeout(() => setShown(value), rollMs);
    return () => clearTimeout(id);
  }, [value, first, rollMs]);
  const rolling = value !== undefined && shown !== value;
  const pips = value && !rolling ? PIPS[value]! : [];
  return (
    <div className={`die2d ${rolling ? 'rolling' : ''}`} style={{ width: size, height: size }} aria-label={value && !rolling ? `Dé : ${value}` : 'Dé'}>
      {value && !rolling ? Array.from({ length: 9 }, (_, i) => <i key={i} className={pips.includes(i) ? 'pip' : ''} />) : <b>?</b>}
    </div>
  );
}

const SEG_COLORS: Record<Outcome['mode'], string> = { take: '#e8453c', give: '#2fb456', none: '#9aa7b5' };
const short = (o: Outcome) => (o.mode === 'take' ? `Prends ${o.amount}` : o.mode === 'give' ? `Distribue ${o.amount}` : 'Rien');

/**
 * Petite roulette à six cases. `target` = case tirée par le serveur ; la roue
 * tourne une seule fois vers elle (au montage, ou quand le tirage arrive).
 */
export function RouletteWheel({ target, size = 260, spinMs = 3400 }: { target?: number; size?: number; spinMs?: number }) {
  const n = ROULETTE_SEGMENTS.length;
  const seg = 360 / n;
  const r = 100;
  const angle = target === undefined ? 0 : 360 * 5 + (360 - (target * seg + seg / 2));
  const [rot, setRot] = useState(0);
  useEffect(() => {
    if (target === undefined) return;
    const id = requestAnimationFrame(() => setRot(angle));
    return () => cancelAnimationFrame(id);
  }, [target, angle]);
  return (
    <div className="wheel" style={{ width: size, height: size }}>
      <svg viewBox="-110 -110 220 220" style={{ transform: `rotate(${rot}deg)`, transition: target === undefined ? 'none' : `transform ${spinMs}ms cubic-bezier(.15,.85,.25,1)` }}>
        {ROULETTE_SEGMENTS.map((o, i) => {
          const a0 = ((i * seg - 90) * Math.PI) / 180, a1 = (((i + 1) * seg - 90) * Math.PI) / 180;
          const mid = (((i + 0.5) * seg - 90) * Math.PI) / 180;
          return (
            <g key={i}>
              <path d={`M0 0 L${r * Math.cos(a0)} ${r * Math.sin(a0)} A${r} ${r} 0 0 1 ${r * Math.cos(a1)} ${r * Math.sin(a1)} Z`} fill={SEG_COLORS[o.mode]} stroke="#fff" strokeWidth="3" />
              <text x={62 * Math.cos(mid)} y={62 * Math.sin(mid)} transform={`rotate(${(i + 0.5) * seg} ${62 * Math.cos(mid)} ${62 * Math.sin(mid)})`}
                textAnchor="middle" dominantBaseline="middle" fill="#fff" fontWeight="900" fontSize="13">{short(o)}</text>
            </g>
          );
        })}
        <circle r="16" fill="#fff" stroke="#203040" strokeWidth="3" />
      </svg>
      <div className="wheel-pin" />
    </div>
  );
}

const SUIT_SIGNS = ['♠', '♥', '♦', '♣'];
const RANK_SIGNS: Record<number, string> = { 11: 'V', 12: 'D', 13: 'R', 14: 'A' };

/** Carte à jouer (Autoroute et jeux de cartes) ; `hidden` = dos de carte. */
export function PlayingCardView({ card, hidden, size = 90, tone }: { card?: { rank: number; suit: number }; hidden?: boolean; size?: number; tone?: 'ok' | 'ko' }) {
  if (hidden || !card) return <div className="pcard back" style={{ width: size, height: size * 1.4 }} aria-label="Carte cachée" />;
  if (card.rank === 0) {
    return (
      <div className={`pcard joker ${tone ?? ''}`} style={{ width: size, height: size * 1.4, fontSize: size / 90 + 'em' }} aria-label="Joker">
        <span className="pc-corner">J<br />★</span><span className="pc-mid">🃏</span><span className="pc-rank">Joker</span>
      </div>
    );
  }
  const red = card.suit === 1 || card.suit === 2;
  const r = RANK_SIGNS[card.rank] ?? String(card.rank);
  return (
    <div className={`pcard ${red ? 'red' : ''} ${tone ?? ''}`} style={{ width: size, height: size * 1.4, fontSize: size / 90 + 'em' }} aria-label={`${r}${SUIT_SIGNS[card.suit]}`}>
      <span className="pc-corner">{r}<br />{SUIT_SIGNS[card.suit]}</span>
      <span className="pc-mid">{SUIT_SIGNS[card.suit]}</span>
      <span className="pc-rank">{r}</span>
    </div>
  );
}

/** Coffre au trésor (Trois Coffres). */
export function Chest({ n, open, trapped, size = 110 }: { n: number; open?: boolean; trapped?: boolean; size?: number }) {
  return (
    <div className={`chest ${open ? 'open' : ''} ${open && trapped ? 'trapped' : ''}`} style={{ width: size, height: size * 0.85 }}>
      <div className="chest-lid" />
      <div className="chest-body"><b>{n}</b></div>
      {open && <div className="chest-out">{trapped ? '💥 Piégé !' : '✨ Vide'}</div>}
    </div>
  );
}
