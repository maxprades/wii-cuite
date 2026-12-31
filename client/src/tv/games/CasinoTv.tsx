import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { HORSE_NAMES, PMU_STEPS, RED_NUMBERS, type Bet } from '@wii-cuite/shared';
import type { AvatarAnim } from '../../common/avatar3d/Avatar3D.tsx';
import { Box, Cone, Cyl, G, Sph } from '../../common/avatar3d/parts.tsx';
import { PlayingCardView } from '../../common/effectUi.tsx';
import { nameOf } from '../../common/gameNet.ts';
import { reduceMotion } from '../board/Island.tsx';
import { defaultCast, GameTimer, ScoreBoard, type TvGameDef, type TvGameProps } from './GameStage.tsx';
import { Faces, SpinWheel } from './widgets.tsx';

/* ---------------- Roulette ---------------- */

export const EURO_WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const numColor = (n: number) => (n === 0 ? '#1e9e55' : RED_NUMBERS.has(n) ? '#c0392b' : '#1b1b1b');
const KIND_SHORT: Record<string, string> = { plein: 'Plein', cheval: 'Cheval', transversale: 'Transv.', carre: 'Carré', sixain: 'Sixain', douzaine: 'Douz.', colonne: 'Col.', rouge: 'Rouge', noir: 'Noir', pair: 'Pair', impair: 'Impair', manque: '1-18', passe: '19-36' };
const betShort = (b: Bet) => (['rouge', 'noir', 'pair', 'impair', 'manque', 'passe'].includes(b.kind) ? KIND_SHORT[b.kind] : b.kind === 'douzaine' ? `${KIND_SHORT[b.kind]} ${b.numbers[0]}-${b.numbers.at(-1)}` : b.kind === 'colonne' ? `Col. ${b.numbers[0]}` : `${KIND_SHORT[b.kind]} ${b.numbers.join('-')}`);

interface RouView {
  phase: 'bet' | 'spin' | 'payout' | 'done'; spin: number; spins: number; deadline: number | null; history: number[]; ready: string[];
  bets: Record<string, Bet[] | null> | null; result: number | null; last: Record<string, { lost: number; won: number }> | null; chips: Record<string, number>;
}

function RouView({ room, view, now }: TvGameProps) {
  const v = view as RouView;
  const order = room.board!.order;
  const target = v.result === null ? null : EURO_WHEEL.indexOf(v.result);
  return (
    <div className="gs-roulette">
      <div className="gs-wheelbox">
        <SpinWheel labels={EURO_WHEEL.map(String)} colors={EURO_WHEEL.map(numColor)} target={v.phase === 'bet' ? null : target} idle size={420} spinMs={6000} fontSize={8} />
        {v.phase === 'payout' && v.result !== null && <div className="gs-ballres" style={{ background: numColor(v.result) }}>{v.result}</div>}
      </div>
      <div className="panel gs-side">
        <div className="gs-qhead"><span className="gs-kicker">Lancer {Math.min(v.spin + 1, v.spins)}/{v.spins}</span>{v.phase === 'bet' && <GameTimer now={now} until={v.deadline} total={45_000} />}</div>
        {v.phase === 'bet' && <><h3 className="gs-h3">Faites vos jeux !</h3><Faces room={room} ids={order} dim={(id) => !v.ready.includes(id)} mood={(id) => (v.ready.includes(id) ? 'happy' : 'still')} /></>}
        {v.bets && (
          <div className="gs-bets">
            {order.map((id) => {
              const b = v.bets![id];
              const l = v.last?.[id];
              return (
                <div key={id} className="gs-betrow">
                  <b>{nameOf(room, id)}</b>
                  <span>{b?.length ? b.map((x) => `${betShort(x)} ×${x.stake}`).join(' · ') : 'ne mise pas'}</span>
                  {l && <em className={l.won ? 'ok' : 'ko'}>{l.won ? `distribue ${l.won}` : ''}{l.won && l.lost ? ' · ' : ''}{l.lost ? `reçoit ${l.lost}` : ''}</em>}
                </div>
              );
            })}
          </div>
        )}
        {v.history.length > 0 && <div className="gs-history">{v.history.map((n, i) => <span key={i} style={{ background: numColor(n) }}>{n}</span>)}</div>}
      </div>
    </div>
  );
}

export const ROULETTE_TV: TvGameDef = {
  View: RouView,
  fx: (v: RouView) => ({ level: v.phase === 'spin' ? 1 : 0, event: v.phase === 'payout' && Object.values(v.last ?? {}).some((l) => l.won > 0) }),
  camera: [0, 7, 18],
  End: ({ room, view }) => <div className="panel g-end"><div className="gs-kicker">Le casino ferme</div><h2>Le croupier compte les jetons imaginaires</h2><ScoreBoard room={room} scores={(view as RouView).chips} unit="jetons" /></div>,
  cast: (p) => {
    const v = p.view as RouView;
    return defaultCast(p).map((c) => {
      let anim: AvatarAnim = v.phase === 'spin' ? 'surprise' : 'idle';
      const l = v.last?.[c.id];
      if (v.phase === 'payout' && l) anim = l.won ? 'joy' : l.lost ? 'defeat' : 'idle';
      return { ...c, anim };
    });
  },
};

/* ---------------- PMU ---------------- */

const SUITS = ['♠', '♥', '♦', '♣'];
const HORSE_COLORS = ['#2d3436', '#d63031', '#e17055', '#00a86b'];
const COATS = ['#4b3621', '#c8a165', '#f2f2f2', '#7a4a2a'];

interface PmuView {
  phase: 'pick' | 'race' | 'finish' | 'done'; race: number; races: number; deadline: number | null; ready: string[];
  picks: Record<string, { horse: number; cards: { rank: number; suit: number }[] } | null> | null;
  pos: number[]; last: { card: { rank: number; suit: number }; kind: 'draw' | 'obstacle'; horse: number } | null; winner: number | null;
  obstacles: ({ rank: number; suit: number } | null)[]; drawnCount: number; wins: Record<string, number>;
}

const TRACK_X0 = -10.5, TRACK_X1 = 10.5;
const stepX = (k: number) => TRACK_X0 + ((TRACK_X1 - TRACK_X0) * k) / PMU_STEPS;

function Horse({ lane, pos, winner, color, coat }: { lane: number; pos: number; winner: boolean; color: string; coat: string }) {
  const g = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const dust = useRef<THREE.Group>(null);
  const puff = useRef(0);
  useFrame((st, dt) => {
    if (!g.current || !body.current) return;
    const tx = stepX(pos);
    const x = g.current.position.x;
    g.current.position.x = reduceMotion ? tx : x + (tx - x) * Math.min(1, dt * 3.2);
    const moving = Math.abs(tx - x) > 0.05;
    const t = st.clock.elapsedTime;
    body.current.position.y = moving ? Math.abs(Math.sin(t * 14)) * 0.3 : winner ? Math.abs(Math.sin(t * 6)) * 0.4 : 0;
    body.current.rotation.z = moving ? Math.sin(t * 14) * 0.08 : 0;
    // Nuage de poussière derrière les sabots, tant que le cheval avance.
    puff.current += ((moving && !reduceMotion ? 1 : 0) - puff.current) * Math.min(1, dt * 5);
    dust.current?.children.forEach((c, i) => {
      const k = (t * 1.6 + i / 5) % 1;
      c.position.set(-0.8 - k * 1.5, 0.1 + k * 0.6, Math.sin(i * 3) * 0.2);
      c.scale.setScalar(Math.max(0.001, puff.current * (0.12 + k * 0.28) * (k > 0.7 ? (1 - k) / 0.3 : 1)));
    });
  });
  return (
    <group ref={g} position={[stepX(0), 3.45, -3.8 - lane * 1.15]}>
      <group ref={dust}>{[0, 1, 2, 3, 4].map((i) => <Sph key={i} c="#e6d3a3" s={0.001} />)}</group>
      <group ref={body}>
        <Box p={[0, 0.75, 0]} s={[1.3, 0.55, 0.45]} c={coat} />
        <Box p={[0.75, 1.15, 0]} r={[0, 0, -0.7]} s={[0.35, 0.7, 0.3]} c={coat} />
        <Box p={[1.0, 1.45, 0]} s={[0.55, 0.28, 0.28]} c={coat} />
        {[-0.45, 0.45].map((x) => [-0.14, 0.14].map((z) => <Cyl key={`${x}${z}`} p={[x, 0.3, z]} s={[0.08, 0.6, 0.08]} c={coat} />))}
        <Box p={[-0.75, 0.85, 0]} r={[0, 0, 0.6]} s={[0.4, 0.12, 0.12]} c="#222" />
        {/* Jockey aux couleurs de l'enseigne */}
        <Box p={[0, 1.25, 0]} s={[0.45, 0.5, 0.36]} c={color} />
        <Sph p={[0.05, 1.65, 0]} s={0.2} c="#f1c27d" />
        <Sph p={[0.05, 1.75, 0]} s={[0.22, 0.13, 0.22]} c={color} />
      </group>
    </group>
  );
}

function PmuScene({ view }: TvGameProps) {
  const v = view as PmuView;
  return (
    <group>
      {/* Piste miniature sur une estrade, visible au-dessus des joueurs */}
      <Box p={[0, 1.7, -5.5]} s={[24, 3.4, 5.6]} c="#7a5230" />
      <Box p={[0, 3.42, -5.5]} s={[24, 0.06, 5.4]} c="#5aa84a" />
      {[0, 1, 2, 3, 4].map((k) => <Box key={k} p={[0, 3.46, -3.2 - k * 1.15]} s={[23, 0.02, 0.05]} c="#ffffff" />)}
      {Array.from({ length: PMU_STEPS + 1 }, (_, k) => <Box key={k} p={[stepX(k), 3.47, -5.5]} s={[0.05, 0.02, 4.8]} c={k === PMU_STEPS ? '#ffe14d' : '#e8f5e0'} />)}
      {/* Haies des obstacles (étapes 1 à 6) */}
      {v.obstacles.map((o, k) => (
        <G key={k} p={[stepX(k + 1) - 0.4, 3.45, -2.7]}>
          <Cyl p={[0, 0.35, 0]} s={[0.06, 0.7, 0.06]} c="#ffffff" />
          <Box p={[0, 0.75, 0]} s={[0.5, 0.5, 0.05]} c={o ? '#ffffff' : '#c0392b'} />
          {!o && <Cone p={[0, 1.12, 0]} s={[0.12, 0.2, 0.12]} c="#ffe14d" />}
        </G>
      ))}
      <G p={[stepX(PMU_STEPS) + 0.2, 3.45, -5.5]}><Cyl p={[0, 1.2, -2.6]} s={[0.08, 2.4, 0.08]} c="#ddd" /><Cyl p={[0, 1.2, 2.6]} s={[0.08, 2.4, 0.08]} c="#ddd" /><Box p={[0, 2.4, 0]} s={[0.1, 0.4, 5.4]} c="#ffe14d" /></G>
      {[0, 1, 2, 3].map((h) => <Horse key={h} lane={h} pos={v.pos[h] ?? 0} winner={v.winner === h} color={HORSE_COLORS[h]!} coat={COATS[h]!} />)}
    </group>
  );
}

function PmuView({ room, view, now }: TvGameProps) {
  const v = view as PmuView;
  const order = room.board!.order;
  return (
    <div className="gs-pmu">
      <div className="panel gs-pmubar">
        <div className="gs-qhead"><span className="gs-kicker">Course {Math.min(v.race + 1, v.races)}/{v.races}</span>{v.phase === 'pick' && <GameTimer now={now} until={v.deadline} total={60_000} />}</div>
        {v.phase === 'pick' ? (
          <><h3 className="gs-h3">Prenez vos tickets !</h3><Faces room={room} ids={order} dim={(id) => !v.ready.includes(id)} mood={(id) => (v.ready.includes(id) ? 'happy' : 'still')} /></>
        ) : (
          <div className="gs-pmurow">
            <div className="gs-obst">{v.obstacles.map((o, k) => <div key={k}><small>Étape {k + 1}</small><PlayingCardView card={o ?? undefined} hidden={!o} size={46} /></div>)}</div>
            {v.last && <div className={`gs-last ${v.last.kind}`}><PlayingCardView card={v.last.card} size={70} /><span>{v.last.kind === 'obstacle' ? `Obstacle : ${HORSE_NAMES[v.last.horse]} recule !` : `${SUITS[v.last.horse]} ${HORSE_NAMES[v.last.horse]} avance`}</span></div>}
          </div>
        )}
      </div>
      {v.picks && (
        <div className="panel gs-tickets">
          {order.map((id) => {
            const p = v.picks![id];
            return <div key={id} className={v.winner !== null && p ? (p.horse === v.winner ? 'ok' : 'ko') : ''}><b>{nameOf(room, id)}</b>{p ? <span style={{ color: HORSE_COLORS[p.horse] }}>{SUITS[p.horse]}</span> : '—'}{p?.cards.map((c, i) => <PlayingCardView key={i} card={c} size={26} tone={v.obstacles.some((o) => o && o.rank === c.rank && o.suit === c.suit) ? 'ok' : undefined} />)}</div>;
          })}
        </div>
      )}
      {v.winner !== null && <div className="panel gs-banner">🏆 {SUITS[v.winner]} {HORSE_NAMES[v.winner]} gagne ! Ses parieurs distribuent 2, les autres reçoivent 2.</div>}
    </div>
  );
}

export const PMU_TV: TvGameDef = {
  View: PmuView,
  fx: (v: PmuView) => ({ level: v.phase === 'race' ? 1 : 0, event: v.winner !== null }),
  Scene: PmuScene,
  camera: [0, 9, 17],
  End: ({ room, view }) => <div className="panel g-end"><div className="gs-kicker">Le PMU ferme</div><h2>Le patron essuie le comptoir. Palmarès des turfistes :</h2><ScoreBoard room={room} scores={(view as PmuView).wins} unit="course(s)" /></div>,
  cast: (p) => {
    const v = p.view as PmuView;
    return defaultCast(p).map((c) => {
      const pick = v.picks?.[c.id];
      let anim: AvatarAnim = v.phase === 'race' ? 'surprise' : 'idle';
      if (v.winner !== null && pick) anim = pick.horse === v.winner ? 'joy' : 'defeat';
      return { ...c, anim };
    });
  },
};
