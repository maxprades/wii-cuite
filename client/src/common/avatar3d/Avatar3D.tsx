import { useMemo, useRef, type MutableRefObject, type ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { HeadKind } from '@wii-cuite/shared';
import { BUILDS, lookOf, type Look } from './looks.ts';
import { Arc, Box, Cone, Cyl, G, Hemi, Ring, shade, Sph, Star, type V3 } from './parts.tsx';

/** Animations communes à tous les personnages (cahier 2.4). */
export type AvatarAnim = 'idle' | 'walk' | 'joy' | 'surprise' | 'fall' | 'defeat' | 'still';

const INK = '#1d2433';
const WHITE = '#ffffff';
const BEAKS: HeadKind[] = ['pigeon', 'canard', 'poulet', 'manchot'];

interface Rig {
  root: THREE.Group | null; torso: THREE.Group | null; head: THREE.Group | null;
  armL: THREE.Group | null; armR: THREE.Group | null; legL: THREE.Group | null; legR: THREE.Group | null;
  eyes: THREE.Group | null; browL: THREE.Group | null; browR: THREE.Group | null;
  mouthBase: THREE.Group | null; mouthJoy: THREE.Group | null; mouthO: THREE.Group | null; mouthSad: THREE.Group | null;
}

/** Dimensions calculées une fois par personnage. */
function dims(look: Look) {
  const b = BUILDS[look.build];
  const legLen = 0.46 * b.leg;
  const hip = legLen + 0.1;
  const th = 0.6 * b.h;
  const rw = 0.34 * b.w;
  const R = 0.6 * b.head * look.headScale;
  const neck = hip + th + 0.04;
  return { b, legLen, hip, th, rw, R, neck, armLen: 0.36 * b.arm, headY: neck + R * 0.82 };
}

/**
 * Personnage 3D modulaire. La pose suit `anim` (ou `animRef` pour un pilotage
 * image par image sans rendu React). Hauteur totale ≈ 2,4 unités.
 */
export function Avatar3D({ id, anim = 'idle', animRef, seed = 0 }: { id: string; anim?: AvatarAnim; animRef?: MutableRefObject<AvatarAnim>; seed?: number }) {
  const look = lookOf(id);
  const d = useMemo(() => dims(look), [look]);
  const rig = useRef<Rig>({ root: null, torso: null, head: null, armL: null, armR: null, legL: null, legR: null, eyes: null, browL: null, browR: null, mouthBase: null, mouthJoy: null, mouthO: null, mouthSad: null });
  const time = useRef(seed * 1.7);
  const since = useRef({ anim: anim as AvatarAnim, t: 0 });
  const set = <K extends keyof Rig>(k: K) => (o: Rig[K]) => { rig.current[k] = o; };

  useFrame((_, dtRaw) => {
    const r = rig.current;
    if (!r.root || !r.armL || !r.armR || !r.legL || !r.legR || !r.head || !r.torso) return;
    const a = animRef?.current ?? anim;
    const still = a === 'still';
    const dt = Math.min(0.05, dtRaw);
    if (!still) time.current += dt;
    if (since.current.anim !== a) since.current = { anim: a, t: time.current };
    const t = time.current;
    const age = t - since.current.t;
    const k = still ? 0 : Math.min(1, dt * 12);
    const L = THREE.MathUtils.lerp;
    // Cibles de pose
    let rootY = 0, rootRx = 0, rootRz = 0, torsoX = 0, headX = 0, headZ = 0, headY = 0;
    let aLx = 0, aLz = 0.18, aRx = 0, aRz = -0.18, lLx = 0, lRx = 0;
    let eyeS = 1, browUp = 0, browTilt = 0;
    let mouth: 'base' | 'joy' | 'o' | 'sad' = 'base';
    const idle = look.idle;
    switch (a) {
      case 'walk': {
        const w = Math.sin(t * 11);
        lLx = w * 0.7; lRx = -w * 0.7; aLx = -w * 0.6; aRx = w * 0.6;
        rootY = Math.abs(Math.cos(t * 11)) * 0.07; headZ = Math.sin(t * 5.5) * 0.05;
        break;
      }
      case 'joy': {
        const j = Math.abs(Math.sin(t * 6.5));
        rootY = j * 0.38; aLz = 2.5 + Math.sin(t * 13) * 0.25; aRz = -2.5 - Math.sin(t * 13 + 1) * 0.25;
        lLx = -j * 0.35; lRx = -j * 0.35; headX = -0.15; mouth = 'joy'; eyeS = 1.05; browUp = 0.06;
        break;
      }
      case 'surprise': {
        const hop = age < 0.35 ? Math.sin((age / 0.35) * Math.PI) * 0.25 : 0;
        rootY = hop; aLz = 1.3; aRz = -1.3; aLx = -0.4; aRx = -0.4; headX = -0.12;
        mouth = 'o'; eyeS = 1.35; browUp = 0.1; torsoX = -0.08;
        break;
      }
      case 'fall': {
        aLz = 2 + Math.sin(t * 22) * 0.7; aRz = -2 - Math.sin(t * 22 + 2) * 0.7;
        lLx = Math.sin(t * 18) * 0.8; lRx = -Math.sin(t * 18) * 0.8; mouth = 'o'; eyeS = 1.4; browUp = 0.1;
        break;
      }
      case 'defeat': {
        torsoX = 0.28; headX = 0.42; aLz = 0.05; aRz = -0.05; aLx = 0.15; aRx = 0.15;
        rootY = Math.sin(t * 1.4) * 0.01; mouth = 'sad'; eyeS = 0.85; browTilt = -0.4;
        break;
      }
      default: {
        // Attente : respiration + tic propre au personnage.
        const br = Math.sin(t * 2.1);
        rootY = br * 0.015; headZ = Math.sin(t * 0.9) * 0.05;
        if (idle === 'timide') { torsoX = 0.12; headX = 0.2; aLx = -0.5; aRx = -0.5; aLz = 0.45; aRz = -0.45; headZ = Math.sin(t * 0.7) * 0.12; }
        else if (idle === 'fier') { torsoX = -0.1; headX = -0.12; aLz = 0.55; aRz = -0.55; }
        else if (idle === 'bras-croises') { aLx = -1.25; aRx = -1.25; aLz = -0.75; aRz = 0.75; headY = Math.sin(t * 0.6) * 0.3; }
        else if (idle === 'danse') { rootRz = Math.sin(t * 5) * 0.14; rootY = Math.abs(Math.sin(t * 5)) * 0.08; aLz = 0.9 + Math.sin(t * 5) * 0.6; aRz = -0.9 + Math.sin(t * 5) * 0.6; headZ = -Math.sin(t * 5) * 0.15; }
        else if (idle === 'sautille') { rootY = Math.abs(Math.sin(t * 6)) * 0.08; aLx = -0.9 + Math.sin(t * 12) * 0.2; aRx = -0.9 - Math.sin(t * 12) * 0.2; aLz = 0.35; aRz = -0.35; }
        else if (idle === 'pose') { const p = Math.sin(t * 0.8) > 0.3; aRz = p ? -2.6 : -0.2; aLz = p ? 0.9 : 0.2; aLx = p ? -0.4 : 0; headZ = p ? 0.15 : 0; mouth = p ? 'joy' : 'base'; }
        else if (idle === 'regard') { headY = Math.sin(t * 0.7) > 0 ? 0.45 : -0.45; }
        // Clignement
        if (!still && (t + seed) % 4.1 > 3.98) eyeS = 0.15;
      }
    }
    const lerpTo = (o: THREE.Object3D, x: number, y: number, z: number) => {
      o.rotation.x = L(o.rotation.x, x, k); o.rotation.y = L(o.rotation.y, y, k); o.rotation.z = L(o.rotation.z, z, k);
    };
    r.root.position.y = L(r.root.position.y, rootY, k);
    lerpTo(r.root, rootRx, 0, rootRz);
    lerpTo(r.torso, torsoX, 0, 0);
    lerpTo(r.head, headX, headY, headZ);
    lerpTo(r.armL, aLx, 0, -aLz);
    lerpTo(r.armR, aRx, 0, -aRz);
    lerpTo(r.legL, lLx, 0, 0);
    lerpTo(r.legR, lRx, 0, 0);
    if (r.eyes) r.eyes.scale.y = eyeS < 0.5 ? eyeS : L(r.eyes.scale.y, eyeS, k);
    if (r.browL && r.browR) {
      r.browL.position.y = L(r.browL.position.y, browUp, k); r.browR.position.y = r.browL.position.y;
      r.browL.rotation.z = L(r.browL.rotation.z, browTilt, k); r.browR.rotation.z = -r.browL.rotation.z;
    }
    if (r.mouthBase) r.mouthBase.visible = mouth === 'base';
    if (r.mouthJoy) r.mouthJoy.visible = mouth === 'joy';
    if (r.mouthO) r.mouthO.visible = mouth === 'o';
    if (r.mouthSad) r.mouthSad.visible = mouth === 'sad';
  });

  const { legLen, hip, th, rw, R, neck, armLen } = d;
  const body = look.top === 'nu' ? look.topColor : look.topColor;
  const legColor = look.legs ?? look.skin;
  const bare = look.top === 'nu' || look.legs === null;
  const sleeveShort = look.top === 'chemise' || look.top === 'nu';
  const armColor = look.top === 'nu' ? look.skin : look.top === 'sport' ? look.top2 : look.top === 'gilet' ? look.top2 : look.topColor;
  const has = (x: Look['acc'][number]) => look.acc.includes(x);
  const shoulderX = rw + 0.06;
  const shoulderY = th * 0.78;

  return (
    <group ref={set('root')}>
      {/* Jambes */}
      {[-1, 1].map((sgn) => (
        <G key={sgn} p={[sgn * rw * 0.5, hip, 0]} gref={set(sgn < 0 ? 'legL' : 'legR')}>
          <Sph p={[0, -legLen * 0.5, 0]} s={[0.13 * d.b.w, legLen * 0.58, 0.13 * d.b.w]} c={look.shorts && !bare ? look.skin : legColor} />
          {look.shorts && <Sph p={[0, -legLen * 0.18, 0]} s={[0.17 * d.b.w, legLen * 0.32, 0.17 * d.b.w]} c={look.legs ?? look.skin} />}
          {look.shorts && bare && <Sph p={[0, -legLen * 0.55, 0]} s={[0.1, legLen * 0.45, 0.1]} c={look.shoes === 'palme' || look.shoes === 'patte' ? look.shoeColor : look.skin} />}
          {has('chaussettes') && <Cyl p={[0, -legLen + 0.12, 0]} s={[0.12, 0.2, 0.12]} c={WHITE} />}
          <Shoe look={look} y={-legLen - 0.02} />
        </G>
      ))}
      {/* Tronc */}
      <G p={[0, hip, 0]} gref={set('torso')}>
        <Sph p={[0, th * 0.5, 0]} s={[rw, th * 0.6, rw * 0.82]} c={body} shadow />
        <TopDetails look={look} rw={rw} th={th} />
        {/* Bras */}
        {[-1, 1].map((sgn) => (
          <G key={sgn} p={[sgn * shoulderX, shoulderY, 0]} gref={set(sgn < 0 ? 'armL' : 'armR')}>
            <Sph p={[0, -armLen * 0.5, 0]} s={[0.1 * d.b.w, armLen * 0.6, 0.1 * d.b.w]} c={sleeveShort ? look.skin === look.hand ? look.skin : look.hand : armColor} />
            {sleeveShort && <Sph p={[0, -armLen * 0.2, 0]} s={[0.13 * d.b.w, armLen * 0.32, 0.13 * d.b.w]} c={look.top === 'nu' ? look.skin : look.topColor} />}
            {look.top === 'survet' && <Box p={[sgn * 0.08 * d.b.w, -armLen * 0.45, 0]} s={[0.025, armLen * 0.9, 0.06]} c={look.top2} />}
            {has('serviette') && sgn < 0 && <Box p={[0, -armLen * 0.55, 0.06]} s={[0.24, 0.3, 0.05]} c={WHITE} />}
            <Hand look={look} y={-armLen - 0.06} sgn={sgn} />
          </G>
        ))}
      </G>
      {/* Tête */}
      <G p={[0, neck, 0]} gref={set('head')}>
        <G p={[0, R * 0.82, 0]} s={R}>
          <Head look={look} set={set} />
        </G>
      </G>
      {/* Ombre de contact douce */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <circleGeometry args={[0.42 * d.b.w, 20]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.18} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Shoe({ look, y }: { look: Look; y: number }) {
  const c = look.shoeColor;
  switch (look.shoes) {
    case 'claquette': return <G p={[0, y, 0.06]}><Box s={[0.18, 0.04, 0.32]} c={c} /><Box p={[0, 0.05, 0.03]} s={[0.19, 0.05, 0.08]} c={c} /><Sph p={[0, 0.05, 0.1]} s={[0.1, 0.05, 0.08]} c={look.skin} /></G>;
    case 'pantoufle': return <Sph p={[0, y + 0.05, 0.07]} s={[0.15, 0.1, 0.24]} c={c} />;
    case 'basket': return <G p={[0, y, 0.06]}><Sph p={[0, 0.06, 0]} s={[0.13, 0.09, 0.2]} c={c} /><Box p={[0, 0.01, 0]} s={[0.22, 0.04, 0.36]} c={shade(c, -0.25)} /></G>;
    case 'patte': return <G p={[0, y + 0.02, 0.08]}>{[-0.45, 0, 0.45].map((a) => <Sph key={a} p={[Math.sin(a) * 0.08, 0, Math.cos(a) * 0.08]} s={[0.05, 0.035, 0.13]} r={[0, a, 0]} c={c} />)}</G>;
    case 'palme': return <G p={[0, y + 0.02, 0.14]}><Cone r={[Math.PI / 2, 0, 0]} s={[0.17, 0.42, 0.04]} c={c} /></G>;
    default: return <Sph p={[0, y + 0.05, 0.06]} s={[0.13, 0.08, 0.2]} c={c} />;
  }
}

function Hand({ look, y, sgn }: { look: Look; y: number; sgn: number }) {
  if (look.acc.includes('gants-boxe')) return <Sph p={[0, y - 0.04, 0.02]} s={0.2} c={look.accent} shadow />;
  if (look.acc.includes('pinces')) {
    return (
      <G p={[0, y - 0.04, 0]}>
        <Sph p={[sgn * 0.04, 0.02, 0]} s={[0.1, 0.14, 0.08]} r={[0, 0, sgn * 0.5]} c={look.skin} />
        <Sph p={[-sgn * 0.05, -0.02, 0]} s={[0.07, 0.12, 0.07]} r={[0, 0, -sgn * 0.6]} c={look.skin} />
      </G>
    );
  }
  return (
    <G p={[0, y, 0]}>
      <Sph s={0.1} c={look.hand} />
      {look.acc.includes('calculette') && sgn > 0 && <Box p={[0, -0.04, 0.1]} s={[0.13, 0.18, 0.04]} r={[0.4, 0, 0]} c="#dcdde1" />}
    </G>
  );
}

/** Détails du haut : col, revers, chemise, cravate, gilet de sécurité… */
function TopDetails({ look, rw, th }: { look: Look; rw: number; th: number }) {
  const has = (x: Look['acc'][number]) => look.acc.includes(x);
  const fz = rw * 0.78; // surface avant
  const top = th * 0.98;
  const els: ReactElement[] = [];
  const shirtV = look.top === 'costume' || look.top === 'veste' || look.top === 'brillant';
  if (shirtV) {
    els.push(<Sph key="v" p={[0, top - 0.12, fz - 0.03]} s={[rw * 0.36, th * 0.3, 0.06]} c={look.top2} />);
    els.push(<Box key="l1" p={[-rw * 0.28, top - 0.14, fz - 0.01]} s={[0.05, th * 0.42, 0.03]} r={[0, 0, -0.35]} c={shade(look.topColor, -0.25)} />);
    els.push(<Box key="l2" p={[rw * 0.28, top - 0.14, fz - 0.01]} s={[0.05, th * 0.42, 0.03]} r={[0, 0, 0.35]} c={shade(look.topColor, -0.25)} />);
    els.push(<Sph key="b" p={[0, th * 0.35, fz + 0.02]} s={0.03} c={shade(look.topColor, -0.4)} />);
  }
  if (look.top === 'brillant') {
    for (let i = 0; i < 9; i++) els.push(<Star key={`s${i}`} p={[Math.sin(i * 2.4) * rw * 0.7, th * (0.2 + (i % 3) * 0.22), Math.cos(Math.sin(i * 2.4)) * fz * 0.95]} s={0.04} c={look.accent} k="glow" />);
  }
  if (look.top === 'chemise' || look.top === 'gilet') {
    els.push(<Cone key="c1" p={[-0.07, top - 0.02, fz * 0.75]} r={[0.5, 0, -2.5]} s={[0.07, 0.12, 0.03]} c={look.top2} />);
    els.push(<Cone key="c2" p={[0.07, top - 0.02, fz * 0.75]} r={[0.5, 0, 2.5]} s={[0.07, 0.12, 0.03]} c={look.top2} />);
  }
  if (look.top === 'gilet' && !has('gilet-secu')) {
    els.push(<Sph key="gv" p={[0, top - 0.14, fz - 0.03]} s={[rw * 0.3, th * 0.3, 0.05]} c={look.top2} />);
    els.push(<Sph key="gb" p={[0, th * 0.35, fz + 0.01]} s={0.025} c={look.accent} />);
  }
  if (look.top === 'pull' || look.top === 'survet') els.push(<Ring key="col" p={[0, top, 0]} r={[Math.PI / 2, 0, 0]} s={[rw * 0.42, rw * 0.42, 0.6]} c={shade(look.topColor, -0.2)} />);
  if (look.top === 'survet') {
    els.push(<Box key="zip" p={[0, th * 0.55, fz + 0.01]} s={[0.02, th * 0.75, 0.02]} c={look.top2} />);
    els.push(<Box key="b1" p={[-rw * 0.93, th * 0.5, 0]} s={[0.03, th * 0.6, rw * 0.4]} c={look.top2} />);
    els.push(<Box key="b2" p={[rw * 0.93, th * 0.5, 0]} s={[0.03, th * 0.6, rw * 0.4]} c={look.top2} />);
  }
  if (look.top === 'peignoir' || look.top === 'manteau') {
    // Pan long qui descend sur les jambes.
    els.push(<Cone key="hem" p={[0, -0.05, 0]} s={[rw * 1.12, th * 0.75, rw * 0.95]} c={look.topColor} />);
    els.push(<Box key="l1" p={[-rw * 0.25, top - 0.12, fz]} s={[0.07, th * 0.5, 0.03]} r={[0, 0, -0.4]} c={look.top === 'manteau' ? look.top2 : shade(look.topColor, 0.25)} />);
    els.push(<Box key="l2" p={[rw * 0.25, top - 0.12, fz]} s={[0.07, th * 0.5, 0.03]} r={[0, 0, 0.4]} c={look.top === 'manteau' ? look.top2 : shade(look.topColor, 0.25)} />);
    if (look.top === 'peignoir') els.push(<Ring key="belt" p={[0, th * 0.3, 0]} r={[Math.PI / 2, 0, 0]} s={[rw * 1.02, rw * 0.84, 0.5]} c={look.accent} />);
    if (look.top === 'manteau') els.push(<Ring key="fur" p={[0, top - 0.02, 0]} r={[Math.PI / 2, 0, 0]} s={[rw * 0.55, rw * 0.5, 1.8]} c={look.top2} />);
  }
  if (look.top === 'sport') els.push(<Box key="st" p={[0, th * 0.55, fz + 0.005]} s={[rw * 1.6, 0.06, 0.02]} c={look.accent} />);
  if (has('ventre-clair')) els.push(<Sph key="belly" p={[0, th * 0.42, fz * 0.55]} s={[rw * 0.68, th * 0.45, rw * 0.5]} c={look.top2} />);
  if (has('fleurs')) for (let i = 0; i < 8; i++) els.push(<Sph key={`f${i}`} p={[Math.sin(i * 2.3) * rw * 0.62, th * (0.18 + ((i * 37) % 7) / 10), fz * 0.92 * Math.cos(Math.sin(i * 2.3) * 0.9)]} s={[0.045, 0.045, 0.02]} c={look.accent} />);
  if (has('cravate') || has('cravate-lache')) {
    const loose = has('cravate-lache');
    els.push(
      <G key="tie" p={[0, top - (loose ? 0.1 : 0.04), fz + 0.03]} r={[0, 0, loose ? 0.25 : 0]}>
        <Sph s={[0.045, 0.04, 0.03]} c={look.accent} />
        <Box p={[0, -th * 0.25, 0]} r={[0, 0, Math.PI / 4]} s={[0.075, 0.075, 0.02]} c={look.accent} />
        <Box p={[0, -th * 0.15, 0]} s={[0.06, th * 0.25, 0.02]} c={look.accent} />
      </G>,
    );
  }
  if (has('noeud') || has('noeud-travers')) {
    els.push(
      <G key="bow" p={[0, top - 0.02, fz + 0.04]} r={[0, 0, has('noeud-travers') ? 0.45 : 0]}>
        <Cone p={[-0.06, 0, 0]} r={[0, 0, -Math.PI / 2]} s={[0.05, 0.1, 0.03]} c={look.accent} />
        <Cone p={[0.06, 0, 0]} r={[0, 0, Math.PI / 2]} s={[0.05, 0.1, 0.03]} c={look.accent} />
        <Sph s={0.03} c={shade(look.accent, -0.2)} />
      </G>,
    );
  }
  if (has('pochette')) els.push(<Box key="po" p={[rw * 0.45, th * 0.72, fz * 0.9]} s={[0.08, 0.05, 0.02]} c={look.accent} />);
  if (has('badge')) els.push(<Box key="ba" p={[-rw * 0.45, th * 0.62, fz * 0.92]} r={[0, 0, 0.3]} s={[0.12, 0.08, 0.02]} c={look.accent} />);
  if (has('sifflet')) {
    els.push(<Ring key="cord" p={[0, top - 0.12, fz * 0.4]} r={[1.25, 0, 0]} s={[0.17, 0.22, 0.3]} c={look.accent} />);
    els.push(<Cyl key="whi" p={[0, th * 0.55, fz + 0.03]} r={[Math.PI / 2, 0, 0]} s={[0.035, 0.09, 0.035]} c="#c8d6e5" k="shiny" />);
  }
  if (has('chaine')) {
    els.push(<Ring key="ch" p={[0, top - 0.1, fz * 0.35]} r={[1.15, 0, 0]} s={[0.22, 0.28, 1.4]} c={look.accent} k="shiny" />);
    els.push(<Cyl key="pend" p={[0, th * 0.52, fz + 0.03]} r={[Math.PI / 2, 0, 0]} s={[0.07, 0.02, 0.07]} c={look.accent} k="shiny" />);
  }
  if (has('medaille')) {
    els.push(<Box key="rb" p={[0, th * 0.75, fz + 0.01]} s={[0.05, 0.2, 0.01]} c="#e74c3c" />);
    els.push(<Cyl key="md" p={[0, th * 0.6, fz + 0.04]} r={[Math.PI / 2, 0, 0]} s={[0.08, 0.02, 0.08]} c={look.accent} k="shiny" />);
  }
  if (has('ceinture')) {
    els.push(<Ring key="be" p={[0, th * 0.12, 0]} r={[Math.PI / 2, 0, 0]} s={[rw * 0.98, rw * 0.8, 0.8]} c="#5d3a1a" />);
    els.push(<Box key="bp" p={[0, th * 0.12, fz * 0.95]} s={[0.2, 0.13, 0.03]} c={look.accent} k="shiny" />);
  }
  if (has('gilet-secu')) {
    els.push(<Box key="hv1" p={[0, th * 0.55, fz - 0.02]} s={[rw * 1.6, 0.05, 0.05]} c="#f1f2f6" k="glow" />);
    els.push(<Box key="hv2" p={[0, th * 0.32, fz - 0.04]} s={[rw * 1.65, 0.05, 0.05]} c="#f1f2f6" k="glow" />);
  }
  if (has('foulard')) {
    els.push(<Ring key="fo" p={[0, top - 0.01, 0]} r={[Math.PI / 2, 0, 0]} s={[rw * 0.45, rw * 0.45, 1.5]} c={look.accent} />);
    els.push(<Cone key="ft" p={[0.12, top - 0.12, fz * 0.6]} r={[0, 0, 2.8]} s={[0.06, 0.16, 0.03]} c={look.accent} />);
  }
  if (has('sacoche')) {
    els.push(<Ring key="sst" p={[0, th * 0.55, 0]} r={[0, 0, 0.75]} s={[rw * 1.15, th * 0.75, rw * 0.9]} c="#6d4c41" />);
    els.push(<Box key="sac" p={[rw * 0.85, th * 0.08, fz * 0.4]} s={[0.18, 0.14, 0.1]} c="#8d6e63" />);
  }
  if (has('carapace')) {
    els.push(<G key="shell" p={[0, th * 0.5, -rw * 0.62]} r={[-Math.PI / 2, 0, 0]}>
      <Hemi s={[rw * 1.15, rw * 0.55, th * 0.72]} c="#5b8c3a" shadow />
      <Hemi p={[0, 0.02, 0]} s={[rw * 0.6, rw * 0.6, th * 0.4]} c="#7cab4c" />
    </G>);
  }
  return <>{els}</>;
}

/** Positions des yeux par type de tête (repère unité, rayon 1). */
const EYE: Record<HeadKind, { x: number; y: number; z: number; s: number }> = {
  humain: { x: 0.32, y: 0.12, z: 0.84, s: 1 },
  pigeon: { x: 0.42, y: 0.18, z: 0.66, s: 0.85 },
  grenouille: { x: 0.45, y: 0.62, z: 0.42, s: 1.15 },
  raton: { x: 0.32, y: 0.18, z: 0.82, s: 0.9 },
  capybara: { x: 0.36, y: 0.3, z: 0.72, s: 0.8 },
  canard: { x: 0.3, y: 0.25, z: 0.8, s: 0.9 },
  mouton: { x: 0.26, y: 0.1, z: 0.9, s: 0.85 },
  chat: { x: 0.33, y: 0.12, z: 0.82, s: 1 },
  hamster: { x: 0.3, y: 0.18, z: 0.84, s: 0.85 },
  chien: { x: 0.3, y: 0.2, z: 0.84, s: 0.95 },
  tortue: { x: 0.32, y: 0.22, z: 0.84, s: 0.85 },
  crabe: { x: 0.32, y: 1.12, z: 0.2, s: 0.95 },
  requin: { x: 0.42, y: 0.25, z: 0.72, s: 0.8 },
  poulet: { x: 0.3, y: 0.22, z: 0.8, s: 0.9 },
  manchot: { x: 0.28, y: 0.22, z: 0.8, s: 0.9 },
  loutre: { x: 0.3, y: 0.2, z: 0.82, s: 0.9 },
};

/** Forme du crâne par type de tête. */
const SKULL: Record<HeadKind, V3> = {
  humain: [1, 1, 0.95], pigeon: [0.82, 0.9, 0.88], grenouille: [1.18, 0.78, 0.95], raton: [1, 0.9, 0.92],
  capybara: [0.92, 0.88, 0.95], canard: [0.92, 0.95, 0.92], mouton: [0.9, 0.95, 0.88], chat: [1, 0.9, 0.9],
  hamster: [1.02, 0.95, 0.92], chien: [0.95, 0.95, 0.92], tortue: [0.82, 0.85, 0.95], crabe: [1.25, 0.72, 0.85],
  requin: [0.88, 1.05, 1], poulet: [0.85, 0.95, 0.88], manchot: [0.9, 0.95, 0.88], loutre: [0.95, 0.86, 0.88],
};

function Head({ look, set }: { look: Look; set: <K extends keyof Rig>(k: K) => (o: Rig[K]) => void }) {
  const kind = look.head;
  const sk = look.skin;
  const e = EYE[kind];
  const has = (x: Look['acc'][number]) => look.acc.includes(x);
  const browColor = look.hair?.color ?? shade(sk, -0.55);
  const beak = BEAKS.includes(kind);
  const mouthY = kind === 'grenouille' ? -0.05 : kind === 'capybara' ? -0.32 : kind === 'crabe' ? -0.1 : -0.36;
  const mouthZ = kind === 'capybara' ? 1.12 : kind === 'chien' || kind === 'loutre' ? 0.98 : kind === 'grenouille' ? 0.92 : 0.88;
  const mw = kind === 'grenouille' ? 0.42 : kind === 'requin' ? 0.32 : 0.16;
  const pupilX = look.eyes === 'cote' ? 0.045 : 0;
  const eyeR = (look.eyes === 'rond' ? 0.2 : look.eyes === 'petit' ? 0.1 : 0.16) * e.s;
  return (
    <group>
      <Sph s={SKULL[kind]} c={sk} shadow />
      <Specials look={look} />
      {/* Yeux */}
      <G gref={set('eyes')} p={[0, e.y, 0]}>
        {[-1, 1].map((sgn) => (
          <G key={sgn} p={[sgn * e.x, 0, e.z]} r={[0, sgn * (kind === 'pigeon' || kind === 'requin' ? 0.6 : 0.25), 0]}>
            {kind === 'crabe' && <Cyl p={[0, -0.45, -0.02]} s={[0.06, 0.8, 0.06]} c={sk} />}
            {(kind === 'grenouille' || kind === 'crabe') && <Sph s={eyeR * 1.35} c={sk} />}
            {look.eyes !== 'petit' && <Sph p={[0, 0, 0.04]} s={[eyeR * 0.85, eyeR * 1.1, eyeR * 0.6]} c={WHITE} />}
            <Sph p={[pupilX * (look.eyes === 'cote' ? 1 : sgn), -0.01, 0.04 + eyeR * 0.45]} s={eyeR * (look.eyes === 'petit' ? 0.9 : 0.5)} c={INK} />
            <Sph p={[pupilX + 0.03, 0.04, 0.06 + eyeR * 0.65]} s={eyeR * 0.15} c={WHITE} />
            {look.eyes === 'mi-clos' && <Hemi p={[0, 0, 0.03]} r={[0.35, 0, 0]} s={[eyeR * 0.95, eyeR * 0.75, eyeR * 0.72]} c={shade(sk, -0.08)} />}
          </G>
        ))}
      </G>
      {/* Sourcils */}
      {look.brows !== 'aucun' && [-1, 1].map((sgn) => (
        <G key={sgn} gref={set(sgn < 0 ? 'browL' : 'browR')}>
          <Box
            p={[sgn * e.x, e.y + eyeR * 1.45 + (look.brows === 'haut' ? 0.08 : 0), e.z + 0.02]}
            r={[0, sgn * 0.25, sgn * (look.brows === 'autorite' ? 0.38 : look.brows === 'triste' ? -0.35 : 0.08)]}
            s={[0.22 * e.s, look.brows === 'epais' || look.brows === 'autorite' ? 0.075 : 0.045, 0.04]}
            c={browColor}
          />
        </G>
      ))}
      {/* Bouche */}
      {!beak && (
        <G p={[0, mouthY, mouthZ]}>
          <G gref={set('mouthBase')}><BaseMouth look={look} w={mw} /></G>
          <G gref={set('mouthJoy')}><Sph p={[0, -0.02, 0]} s={[mw * 1.1, mw * 0.75, 0.06]} c="#7b1d2a" /><Box p={[0, 0.06, 0.03]} s={[mw * 1.5, 0.05, 0.03]} c={WHITE} /></G>
          <G gref={set('mouthO')}><Sph s={[mw * 0.55, mw * 0.7, 0.06]} c="#5a1520" /></G>
          <G gref={set('mouthSad')}><Arc p={[0, -0.05, 0]} s={[mw * 0.8, mw * 0.55, 0.4]} c={INK} /></G>
        </G>
      )}
      {beak && <G gref={set('mouthBase')}><group /></G>}
      {look.moustache && <G p={[0, -0.2, 0.9]}>{[-1, 1].map((sgn) => <Sph key={sgn} p={[sgn * 0.13, 0, 0]} r={[0, 0, sgn * -0.35]} s={[0.2, 0.08, 0.08]} c={look.moustache!} />)}</G>}
      <HeadAcc look={look} has={has} />
    </group>
  );
}

function BaseMouth({ look, w }: { look: Look; w: number }) {
  switch (look.mouth) {
    case 'etonne': return <Sph s={[w * 0.45, w * 0.55, 0.05]} c="#5a1520" />;
    case 'serieux': return <Box s={[w * 1.3, 0.035, 0.03]} c={INK} />;
    case 'fixe': return <Arc r={[0, 0, Math.PI]} s={[w, w * 0.45, 0.4]} c={INK} />;
    case 'gene': return <G r={[0, 0, 0.18]}><Arc r={[0, 0, Math.PI]} p={[0.03, 0, 0]} s={[w * 0.6, w * 0.3, 0.4]} c={INK} /></G>;
    case 'satisfait': return <G r={[0, 0, -0.2]}><Arc r={[0, 0, Math.PI]} s={[w * 0.9, w * 0.5, 0.4]} c={INK} /></G>;
    default: return <Arc r={[0, 0, Math.PI]} s={[w * 0.85, w * 0.7, 0.4]} c={INK} />;
  }
}

/** Traits propres à chaque espèce : bec, museau, oreilles, crête, aileron… */
function Specials({ look }: { look: Look }) {
  const sk = look.skin;
  const hair = look.hair;
  switch (look.head) {
    case 'humain':
      return (
        <>
          <Sph p={[0, -0.08, 0.95]} s={[0.12, 0.11, 0.1]} c={shade(sk, -0.06)} />
          {[-1, 1].map((s) => <Sph key={s} p={[s * 0.97, 0.02, 0]} s={[0.12, 0.18, 0.1]} c={sk} />)}
          {[-1, 1].map((s) => <Sph key={`b${s}`} p={[s * 0.5, -0.2, 0.78]} s={[0.12, 0.07, 0.04]} c="#ff8a8a" />)}
          {hair && <HairPiece style={hair.style} c={hair.color} />}
        </>
      );
    case 'pigeon':
      return (
        <>
          <Cone p={[0, 0.02, 0.92]} r={[Math.PI / 2, 0, 0]} s={[0.11, 0.3, 0.09]} c="#3d3d3d" />
          <Sph p={[0, 0.12, 0.84]} s={[0.1, 0.06, 0.06]} c="#e8e8e8" />
          <Ring p={[0, -0.72, 0]} r={[Math.PI / 2, 0, 0]} s={[0.62, 0.62, 2.2]} c="#7bd389" k="shiny" />
        </>
      );
    case 'canard':
      return <Sph p={[0, -0.12, 0.92]} s={[0.36, 0.1, 0.32]} c="#ff9f1a" />;
    case 'poulet':
      return (
        <>
          <Cone p={[0, 0.0, 0.92]} r={[Math.PI / 2, 0, 0]} s={[0.12, 0.25, 0.1]} c="#f6b93b" />
          {[-0.25, 0, 0.25].map((x, i) => <Sph key={x} p={[0, 0.95 - Math.abs(x) * 0.4, x * 1.2 - 0.05]} s={[0.1, 0.16 - i * 0.01, 0.12]} c="#e74c3c" />)}
          <Sph p={[0, -0.22, 0.86]} s={[0.07, 0.13, 0.06]} c="#e74c3c" />
        </>
      );
    case 'manchot':
      return (
        <>
          <Sph p={[0, -0.05, 0.42]} s={[0.72, 0.72, 0.6]} c="#f5f6fa" />
          <Cone p={[0, -0.02, 0.98]} r={[Math.PI / 2, 0, 0]} s={[0.1, 0.24, 0.08]} c="#ff9f1a" />
        </>
      );
    case 'grenouille':
      return [-1, 1].map((s) => <Sph key={s} p={[s * 0.35, -0.25, 0.72]} s={[0.06, 0.04, 0.03]} c={shade(sk, -0.35)} />);
    case 'raton':
      return (
        <>
          <Sph p={[0, 0.17, 0.5]} s={[0.85, 0.22, 0.48]} c="#2f3640" />
          <Sph p={[0, -0.18, 0.75]} s={[0.36, 0.26, 0.3]} c="#e5e5e5" />
          <Sph p={[0, -0.1, 1.04]} s={0.08} c={INK} />
          {[-1, 1].map((s) => <G key={s} p={[s * 0.58, 0.72, -0.05]}><Sph s={[0.22, 0.26, 0.1]} c={sk} /><Sph p={[0, 0, 0.05]} s={[0.13, 0.16, 0.06]} c="#2f3640" /></G>)}
        </>
      );
    case 'capybara':
      return (
        <>
          <Sph p={[0, -0.18, 0.62]} s={[0.62, 0.48, 0.55]} c={sk} />
          <Sph p={[0, -0.05, 1.12]} s={[0.24, 0.1, 0.08]} c={shade(sk, -0.45)} />
          {[-1, 1].map((s) => <Sph key={s} p={[s * 0.55, 0.72, -0.1]} s={[0.13, 0.11, 0.08]} c={shade(sk, -0.25)} />)}
        </>
      );
    case 'mouton':
      return (
        <>
          {Array.from({ length: 11 }, (_, i) => {
            const a = (i / 11) * Math.PI * 2;
            return <Sph key={i} p={[Math.cos(a) * 0.72, 0.38 + Math.sin(a) * 0.5, -0.1 + (Math.sin(a) > 0 ? 0.15 : -0.1)]} s={0.42} c={sk} />;
          })}
          <Sph p={[0, 0.0, 0.3]} s={[0.66, 0.78, 0.7]} c="#3d3530" />
          <Sph p={[0, -0.32, 0.88]} s={[0.07, 0.05, 0.04]} c="#1a1513" />
          {[-1, 1].map((s) => <Sph key={s} p={[s * 0.82, 0.1, 0.1]} r={[0, 0, s * 0.5]} s={[0.28, 0.12, 0.13]} c="#3d3530" />)}
        </>
      );
    case 'chat':
      return (
        <>
          {[-1, 1].map((s) => <G key={s}><Cone p={[s * 0.52, 0.85, 0]} r={[0, 0, -s * 0.35]} s={[0.26, 0.45, 0.16]} c={sk} /><Cone p={[s * 0.5, 0.82, 0.07]} r={[0, 0, -s * 0.35]} s={[0.14, 0.28, 0.06]} c="#ffb8b8" /></G>)}
          <Sph p={[0, -0.18, 0.82]} s={[0.3, 0.2, 0.2]} c="#fff1e0" />
          <Sph p={[0, -0.07, 0.95]} s={[0.07, 0.05, 0.04]} c="#ff7675" />
          {[-1, 1].flatMap((s) => [0.04, -0.06].map((y) => <Box key={`${s}${y}`} p={[s * 0.45, -0.15 + y, 0.8]} r={[0, 0, s * y * 2]} s={[0.35, 0.012, 0.012]} c={INK} />))}
          {[0.35, 0.55].map((y) => <Box key={y} p={[0, y, 0.82]} r={[0.6, 0, 0]} s={[0.25, 0.06, 0.02]} c={shade(sk, -0.25)} />)}
        </>
      );
    case 'hamster':
      return (
        <>
          {[-1, 1].map((s) => <Sph key={s} p={[s * 0.62, -0.28, 0.42]} s={[0.48, 0.42, 0.45]} c={sk} />)}
          <Sph p={[0, -0.22, 0.78]} s={[0.32, 0.24, 0.2]} c="#fff1e0" />
          <Sph p={[0, -0.08, 0.95]} s={[0.07, 0.05, 0.04]} c="#e17055" />
          {[-1, 1].map((s) => <Sph key={`e${s}`} p={[s * 0.6, 0.72, 0]} s={[0.2, 0.2, 0.08]} c="#f8c291" />)}
        </>
      );
    case 'chien':
      return (
        <>
          <Sph p={[0, -0.2, 0.78]} s={[0.4, 0.3, 0.32]} c={shade(sk, 0.45)} />
          <Sph p={[0, -0.05, 1.06]} s={[0.13, 0.1, 0.09]} c={INK} />
          {[-1, 1].map((s) => <Sph key={s} p={[s * 0.88, -0.05, 0]} r={[0, 0, s * 0.25]} s={[0.18, 0.55, 0.28]} c={shade(sk, -0.35)} />)}
        </>
      );
    case 'tortue':
      return (
        <>
          <Sph p={[0, -0.25, 0.72]} s={[0.38, 0.22, 0.25]} c={shade(sk, 0.15)} />
          <Sph p={[-0.1, 0.55, 0.62]} s={[0.12, 0.08, 0.04]} c={shade(sk, -0.15)} />
          <Sph p={[0.2, 0.45, 0.7]} s={[0.09, 0.06, 0.04]} c={shade(sk, -0.15)} />
        </>
      );
    case 'crabe':
      return (
        <>
          {[-1, 1].map((s) => <Sph key={s} p={[s * 1.05, -0.1, 0.1]} s={[0.22, 0.12, 0.3]} c={shade(sk, -0.1)} />)}
          {[-0.4, 0, 0.4].map((x) => <Sph key={x} p={[x, 0.42, 0.55]} s={[0.07, 0.07, 0.04]} c={shade(sk, 0.35)} />)}
        </>
      );
    case 'requin':
      return (
        <>
          <Cone p={[0, 1.08, -0.15]} r={[-0.35, 0, 0]} s={[0.12, 0.55, 0.32]} c={sk} />
          <Sph p={[0, -0.35, 0.55]} s={[0.72, 0.5, 0.5]} c="#eef3f7" />
          {[-0.24, -0.12, 0, 0.12, 0.24].map((x) => <Cone key={x} p={[x, -0.3, 0.9]} r={[Math.PI, 0, 0]} s={[0.04, 0.08, 0.02]} c={WHITE} />)}
          {[-1, 1].map((s) => [0, 0.12].map((y) => <Box key={`${s}${y}`} p={[s * 0.82, -0.05 - y, 0.25]} r={[0, s * 0.9, 0]} s={[0.02, 0.2, 0.04]} c={shade(sk, -0.3)} />))}
        </>
      );
    case 'loutre':
      return (
        <>
          <Sph p={[0, -0.22, 0.72]} s={[0.45, 0.3, 0.32]} c="#e2c2a0" />
          <Sph p={[0, -0.08, 1.0]} s={[0.1, 0.07, 0.06]} c={INK} />
          {[-1, 1].map((s) => <Sph key={s} p={[s * 0.68, 0.55, -0.05]} s={[0.15, 0.13, 0.08]} c={shade(sk, -0.2)} />)}
          {[-1, 1].flatMap((s) => [0.03, -0.05].map((y) => <Box key={`${s}${y}`} p={[s * 0.48, -0.2 + y, 0.82]} r={[0, 0, s * y * 2.5]} s={[0.3, 0.012, 0.012]} c={INK} />))}
        </>
      );
    default:
      return null;
  }
}

function HairPiece({ style, c }: { style: NonNullable<Look['hair']>['style']; c: string }) {
  const cap = <Hemi p={[0, 0.12, -0.02]} r={[-0.42, 0, 0]} s={[1.06, 0.82, 1.04]} c={c} />;
  switch (style) {
    case 'raie': return <>{cap}<Sph p={[0.35, 0.68, 0.45]} r={[0, 0, -0.5]} s={[0.55, 0.2, 0.35]} c={c} /><Box p={[-0.32, 0.86, 0.3]} r={[0.3, 0, 0.35]} s={[0.04, 0.02, 0.5]} c={shade(c, 0.35)} /></>;
    case 'chignon': return <>{cap}<Sph p={[0, 1.15, -0.1]} s={0.4} c={c} /><Ring p={[0, 0.88, -0.07]} r={[Math.PI / 2, 0, 0]} s={[0.25, 0.25, 0.9]} c={shade(c, -0.3)} /></>;
    case 'volume': return <>{cap}<Sph p={[0, 0.25, -0.3]} s={[1.38, 1.12, 1.05]} c={c} />{[-1, 1].map((s) => <Sph key={s} p={[s * 0.95, -0.25, -0.1]} s={[0.45, 0.6, 0.55]} c={c} />)}</>;
    case 'meche': return <>{cap}<Sph p={[-0.2, 0.55, 0.72]} r={[0.4, 0, 0.6]} s={[0.55, 0.18, 0.28]} c={c} /></>;
    case 'boucle': return <>{cap}{Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return <Sph key={i} p={[Math.cos(a) * 0.85, 0.55 + Math.sin(a) * 0.35, Math.sin(a * 2) * 0.3 - 0.2]} s={0.36} c={c} />; })}</>;
    case 'degarni': return <>{[-1, 1].map((s) => <Sph key={s} p={[s * 0.88, 0.2, -0.15]} s={[0.25, 0.35, 0.55]} c={c} />)}<Sph p={[0, 0.15, -0.8]} s={[0.7, 0.4, 0.3]} c={c} /></>;
    default: return cap;
  }
}

function HeadAcc({ look, has }: { look: Look; has: (x: Look['acc'][number]) => boolean }) {
  const a = look.accent;
  const e = EYE[look.head];
  return (
    <>
      {has('bandeau') && <Ring p={[0, 0.5, -0.02]} r={[Math.PI / 2 - 0.25, 0, 0]} s={[1.1, 1.06, 1.6]} c={a} />}
      {has('bob') && <G p={[0, 0.55, 0]} r={[-0.12, 0, 0]}><Cyl s={[1.3, 0.05, 1.3]} c={a} /><Hemi p={[0, 0.02, 0]} s={[0.92, 0.55, 0.92]} c={a} /><Ring p={[0, 0.06, 0]} r={[Math.PI / 2, 0, 0]} s={[0.93, 0.93, 0.6]} c={look.topColor} /></G>}
      {has('haut-de-forme') && <G p={[0.05, 0.85, -0.05]} r={[-0.08, 0, 0.12]}><Cyl s={[1.05, 0.06, 1.05]} c="#111" /><Cyl p={[0, 0.65, 0]} s={[0.72, 1.3, 0.72]} c="#151515" /><Cyl p={[0, 0.15, 0]} s={[0.74, 0.18, 0.74]} c={a} /></G>}
      {has('lunettes-soleil') && <G p={[0, e.y, e.z + 0.14]}>{[-1, 1].map((s) => <Sph key={s} p={[s * e.x, 0, 0]} s={[0.26, 0.2, 0.06]} c="#1e272e" k="shiny" />)}<Box p={[0, 0.05, 0]} s={[0.2, 0.04, 0.03]} c={a} /><Box p={[0, 0.17, -0.02]} s={[1.1, 0.06, 0.04]} c={a} /></G>}
      {has('lunettes-etoile') && <G p={[0, e.y, e.z + 0.16]}>{[-1, 1].map((s) => <Star key={s} p={[s * e.x, 0, 0]} s={0.3} c={a} k="shiny" />)}</G>}
      {has('petites-lunettes') && <G p={[0, e.y - 0.04, e.z + 0.12]}>{[-1, 1].map((s) => <Ring key={s} p={[s * e.x * 0.85, 0, 0]} s={[0.12, 0.1, 0.4]} c="#2d3436" />)}<Box s={[0.2, 0.02, 0.02]} c="#2d3436" /></G>}
      {has('lunettes-nage') && <G p={[0, 0.62, 0.55]} r={[-0.6, 0, 0]}>{[-1, 1].map((s) => <Sph key={s} p={[s * 0.25, 0, 0]} s={[0.17, 0.13, 0.08]} c={a} k="shiny" />)}<Ring p={[0, 0, -0.55]} r={[Math.PI / 2, 0, 0]} s={[0.95, 0.75, 0.4]} c={a} /></G>}
      {has('oreillette') && <G p={[-0.98, -0.05, 0.1]}><Sph s={0.09} c="#2d3436" /><Cyl p={[0.08, -0.4, 0.05]} s={[0.012, 0.6, 0.012]} r={[0.1, 0, 0.15]} c="#2d3436" /></G>}
    </>
  );
}
