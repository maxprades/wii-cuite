import { useEffect, useMemo, useRef, useState } from 'react';
import { sfx } from '../common/sound.ts';

/**
 * Habillage « réveillon » du grand écran : guirlande, confettis, compte à
 * rebours et vœux de minuit. Purement décoratif et local : rien ne passe par le
 * réseau, rien ne bloque la partie (aucun clic intercepté).
 */

/** Millisecondes avant le prochain 1er janvier, à l'heure de l'ordinateur. */
export const untilNewYear = (now: Date) => new Date(now.getFullYear() + 1, 0, 1).getTime() - now.getTime();
export const isEve = (now: Date) => now.getMonth() === 11 && now.getDate() === 31;
/** Durée des vœux affichés après minuit. */
export const WISHES_MS = 10_000;
export const justTurned = (now: Date) => now.getMonth() === 0 && now.getDate() === 1 && now.getTime() - new Date(now.getFullYear(), 0, 1).getTime() < WISHES_MS;

export function countdownLabel(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), two = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h} h ${two(m)}` : `${two(m)}:${two(s % 60)}`;
}

/** Pour vérifier l'affichage : ?minuit=20 fait comme s'il était minuit moins 20 secondes. */
const shift = (() => {
  const v = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('minuit');
  if (v === null || !Number.isFinite(Number(v))) return 0;
  const now = new Date();
  return untilNewYear(now) - Number(v) * 1000;
})();
const clock = () => new Date(Date.now() + shift);

function useClock() {
  const [now, setNow] = useState(clock);
  useEffect(() => {
    const id = setInterval(() => setNow(clock()), 500);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Pastille « Minuit dans… », seulement le soir du 31. */
export function Countdown({ className = '' }: { className?: string }) {
  const now = useClock();
  if (!isEve(now)) return null;
  return <div className={`rv-count ${className}`}>🥂 Minuit dans <b>{countdownLabel(untilNewYear(now))}</b></div>;
}

/** Dix dernières secondes en grand, puis « Bonne année ! » par-dessus n'importe quel écran. */
export function Midnight() {
  const now = useClock();
  const left = untilNewYear(now);
  const party = justTurned(now);
  const final = isEve(now) && left <= 10_000;
  const n = Math.max(1, Math.ceil(left / 1000));
  const rang = useRef(false);
  useEffect(() => { if (final) sfx('tick'); }, [final, n]);
  useEffect(() => { if (party && !rang.current) { rang.current = true; sfx('win'); } }, [party]);
  if (party) {
    return (
      <div className="rv-midnight wishes" role="status">
        <Confetti count={60} />
        <div className="rv-wish">Bonne année {now.getFullYear()} !<small>Bisous à tout le monde, même à celui qui triche.</small></div>
      </div>
    );
  }
  if (final) return <div className="rv-midnight" role="status"><b key={n} className="rv-num">{n}</b></div>;
  return null;
}

const BULBS = ['#ff4f6d', '#ffd23f', '#4be07a', '#46b7ff', '#ff8fd0'];

/** Guirlande lumineuse accrochée en haut de l'écran. */
export function Garland() {
  const swags = 6;
  return (
    <svg className="rv-garland" viewBox="0 0 1200 70" preserveAspectRatio="none" aria-hidden>
      <path d={Array.from({ length: swags }, (_, i) => `M${i * 200} 0 Q${i * 200 + 100} 80 ${i * 200 + 200} 0`).join(' ')} fill="none" stroke="#1d3b2a" strokeWidth="3" />
      {Array.from({ length: swags * 5 }, (_, i) => {
        const t = ((i % 5) + 0.5) / 5;
        const x = Math.floor(i / 5) * 200 + t * 200, y = 2 * t * (1 - t) * 80;
        return <ellipse key={i} cx={x} cy={y + 9} rx="6" ry="9" fill={BULBS[i % BULBS.length]} style={{ animationDelay: `${(i % 4) * 0.45}s` }} />;
      })}
    </svg>
  );
}

export function Confetti({ count = 26 }: { count?: number }) {
  const bits = useMemo(() => Array.from({ length: count }, (_, i) => ({
    left: `${(i * 61.8) % 100}%`, background: BULBS[i % BULBS.length], animationDelay: `${-((i * 1.37) % 9)}s`, animationDuration: `${7 + (i % 5)}s`,
  })), [count]);
  return <div className="rv-confetti" aria-hidden>{bits.map((s, i) => <i key={i} style={s} />)}</div>;
}

/** Ciel de fête derrière l'accueil et le salon. */
export function FestiveSky() {
  return (
    <div className="rv-sky" aria-hidden>
      {[[14, 20, '#ff6b8b', 0], [84, 16, '#ffd23f', 1.3], [66, 30, '#6fe0ff', 2.4], [32, 34, '#b98cff', 3.3]].map(([x, y, c, d], i) => (
        <svg key={i} className="rv-boom" viewBox="-50 -50 100 100" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${d}s` }}>
          {Array.from({ length: 12 }, (_, k) => <line key={k} x1="0" y1="-18" x2="0" y2="-44" stroke={String(c)} strokeWidth="3.5" strokeLinecap="round" strokeDasharray="12 6 3 9" transform={`rotate(${k * 30})`} />)}
        </svg>
      ))}
      <Confetti />
    </div>
  );
}

const WISECRACKS = [
  'Ce soir, le dress code c’est paillettes en haut, claquettes en bas.',
  'Tonton a dit « juste un petit fond ». Il parlait de la bouteille.',
  'Les huîtres, c’est vivant. Tonton, à cette heure-ci, on vérifie.',
  'Résolution 2027 : arrêter les résolutions bidons.',
  'Un verre d’eau entre deux coupes, et demain tu te souviendras de ta victoire.',
  'Celui qui lance « Les Lacs du Connemara » avant minuit range la table.',
  'Ce soir, personne ne conduit : même le dé roule mieux que vous.',
  'Le saumon est fumé. Le beau-frère aussi.',
  'On ne souffle pas dans la langue de belle-mère au nez de belle-maman.',
];

/** Une vanne à la fois, qui change toute seule. */
export function Wisecrack() {
  const [i, setI] = useState(() => Math.floor(Math.random() * WISECRACKS.length));
  useEffect(() => {
    const id = setInterval(() => setI((v) => (v + 1) % WISECRACKS.length), 9000);
    return () => clearInterval(id);
  }, []);
  return <div className="rv-crack" key={i}>{WISECRACKS[i]}</div>;
}

/** Bouteille qui saute et coupes qui trinquent, de part et d'autre du titre. */
export function Bubbly() {
  return (
    <svg className="rv-bottle" viewBox="0 0 120 300" aria-hidden>
      <g className="cork"><rect x="50" y="22" width="20" height="24" rx="5" fill="#d9a566" /><rect x="46" y="16" width="28" height="12" rx="6" fill="#c48d4e" /></g>
      <g className="foam" fill="#fff"><circle cx="60" cy="52" r="11" /><circle cx="46" cy="60" r="8" /><circle cx="75" cy="60" r="9" /></g>
      <path d="M48 58 h24 v52 q0 14 14 30 q12 14 12 34 v106 q0 14 -14 14 h-48 q-14 0 -14 -14 v-106 q0 -20 12 -34 q14 -16 14 -30 z" fill="#1f7a43" />
      <path d="M46 58 h28 v44 q-14 8 -28 0 z" fill="#ffd23f" />
      <rect x="22" y="186" width="76" height="62" fill="#fff6dc" />
      <text x="60" y="212" textAnchor="middle" fontSize="15" textLength="60" lengthAdjust="spacingAndGlyphs" fontWeight="900" fill="#b0305a">CUVÉE</text>
      <text x="60" y="234" textAnchor="middle" fontSize="15" textLength="60" lengthAdjust="spacingAndGlyphs" fontWeight="900" fill="#b0305a">TONTON</text>
      <path d="M32 160 q-4 6 -4 20 v90" stroke="#6fd091" strokeWidth="5" fill="none" strokeLinecap="round" opacity=".7" />
      {/* lunettes et moustache : la bouteille a déjà un coup dans le nez */}
      <circle cx="47" cy="156" r="10" fill="#1d2433" /><circle cx="73" cy="156" r="10" fill="#1d2433" /><path d="M37 154 h46" stroke="#1d2433" strokeWidth="4" />
      <path d="M60 170 q-10 -5 -20 5 q12 5 20 -1 q8 6 20 1 q-10 -10 -20 -5" fill="#5a3218" />
    </svg>
  );
}

function Flute({ flip = false }: { flip?: boolean }) {
  return (
    <g className={flip ? 'flute right' : 'flute left'}>
      <path d="M-20 -90 h40 l-5 62 q-3 20 -15 20 q-12 0 -15 -20 z" fill="rgba(255,255,255,.35)" stroke="#fff" strokeWidth="4" />
      <path d="M-18 -68 h36 l-4 40 q-3 16 -14 16 q-11 0 -14 -16 z" fill="#ffd45e" />
      <circle cx="-6" cy="-34" r="3" fill="#fff" /><circle cx="5" cy="-46" r="3" fill="#fff" /><circle cx="-2" cy="-58" r="2.5" fill="#fff" />
      <path d="M0 -8 v52 M-18 46 h36" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <circle cx="-7" cy="-50" r="2.6" fill="#1d2433" /><circle cx="7" cy="-50" r="2.6" fill="#1d2433" /><path d="M-6 -41 q6 7 12 0" stroke="#1d2433" strokeWidth="3" fill="none" strokeLinecap="round" />
    </g>
  );
}
export function Cheers() {
  return (
    <svg className="rv-cheers" viewBox="0 0 200 220" aria-hidden>
      <g transform="translate(62 130)"><Flute /></g>
      <g transform="translate(138 130)"><Flute flip /></g>
      <g className="clink" stroke="#ffd23f" strokeWidth="6" strokeLinecap="round"><path d="M100 26 v-18 M78 32 l-10 -14 M122 32 l10 -14" /></g>
    </svg>
  );
}
