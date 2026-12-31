import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Avatar3D } from '../../common/avatar3d/Avatar3D.tsx';
import { Arc, Box, Cone, Cyl, G, Hemi, Ring, Sph, Star } from '../../common/avatar3d/parts.tsx';
import { reduceMotion } from '../board/Island.tsx';
import { Bob, Extra, Floor, Palm, Picture, Wall, lines, tex, useDrawing, useTex, type Fx } from './kit.tsx';

/** Décors des jeux de parole : Quiz, Imposteur, J'ai déjà, Tribunal. */

/** Avions en papier lancés depuis les gradins. */
function PaperPlanes() {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    g.current?.children.forEach((c, i) => {
      const k = (clock.getElapsedTime() * 0.13 + i * 0.37) % 1, d = i % 2 ? -1 : 1;
      c.visible = !reduceMotion && k < 0.8;
      const f = k / 0.8;
      c.position.set(d * (-15 + f * 30), 4.6 + Math.sin(f * Math.PI) * 1.6 - f * 3 + Math.sin(f * 16) * 0.25, -9 + f * 5 + i);
      c.rotation.set(Math.sin(f * 16) * 0.2, d * 1.35, Math.sin(f * 9) * 0.35);
    });
  });
  return <group ref={g}>{[0, 1, 2].map((i) => <group key={i}>{[-1, 1].map((d) => <G key={d} r={[0, 0, d * 0.35]}><Box p={[d * 0.22, 0, 0]} r={[0, d * -0.3, 0]} s={[0.4, 0.03, 1]} c="#ffffff" /></G>)}<Box p={[0, -0.12, 0]} s={[0.04, 0.25, 0.95]} c="#dfe6e9" /></group>)}</group>;
}

/** « Zzz » qui montent au-dessus d'un étudiant endormi. */
function Snore({ p }: { p: [number, number, number] }) {
  const z = useDrawing(64, 64, (g) => lines(g, '900 56px Nunito, sans-serif', '#ffffff', [['Z', 12, 52]]));
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => g.current?.children.forEach((c, i) => {
    const k = reduceMotion ? (i + 1) / 4 : (clock.getElapsedTime() * 0.4 + i / 3) % 1;
    c.position.set(k * 0.9, k * 1.9, 0);
    c.scale.setScalar((0.35 + k * 0.6) * (k > 0.85 ? (1 - k) / 0.15 : 1) + 0.001);
  }));
  return <G p={p}><group ref={g}>{[0, 1, 2].map((i) => <sprite key={i}><spriteMaterial map={z} /></sprite>)}</group></G>;
}

export function Quiz() {
  const planks = useTex(() => tex.planks('#9a6a3c', '#6e4622', 5));
  const board = useDrawing(1024, 366, (g) => {
    g.fillStyle = '#1f3a2a'; g.fillRect(0, 0, 1024, 366);
    lines(g, '700 46px "Comic Sans MS", Nunito, cursive', '#f2f5ee', [['2 + 2 = 5 (à vérifier)', 40, 70, -0.02], ['E = MC Solaar', 60, 160, 0.02], ['π = 3 (arrondi soir de fête)', 40, 250], ['a² + b² = apéro²', 600, 90, 0.03]]);
    lines(g, '700 34px "Comic Sans MS", Nunito, cursive', '#ffe14d', [['Interdit de réfléchir', 640, 190, -0.04], ['après 22 h', 720, 240, -0.04]]);
  });
  const easel = useDrawing(512, 400, (g) => {
    g.fillStyle = '#1f3a2a'; g.fillRect(0, 0, 512, 400);
    lines(g, '700 56px "Comic Sans MS", Nunito, cursive', '#f2f5ee', [['E = MC Solaar', 36, 90, -0.03], ['2 + 2 = 5', 60, 185, 0.02]]);
    lines(g, '700 40px "Comic Sans MS", Nunito, cursive', '#ffb3c7', [['(à vérifier)', 210, 240, 0.02]]);
    lines(g, '700 52px "Comic Sans MS", Nunito, cursive', '#ffe14d', [['a² + b² = apéro²', 28, 335, -0.03]]);
  });
  const diploma = (who: string, what: string) => (g: CanvasRenderingContext2D) => {
    g.fillStyle = '#f4e8c4'; g.fillRect(0, 0, 384, 280); g.strokeStyle = '#b8860b'; g.lineWidth = 12; g.strokeRect(12, 12, 360, 256);
    g.fillStyle = '#5a3a18'; g.textAlign = 'center';
    g.font = '900 42px Georgia, serif'; g.fillText('DIPLÔME', 192, 80);
    g.font = '700 28px Georgia, serif'; g.fillText(who, 192, 140); g.fillText(what, 192, 185);
    g.fillStyle = '#c0392b'; g.beginPath(); g.arc(310, 225, 28, 0, 7); g.fill();
  };
  const d1 = useDrawing(384, 280, diploma('Bac + 2 pastis', 'mention « ça passe »'));
  const d2 = useDrawing(384, 280, diploma('Doctorat en sieste', 'obtenu en dormant'));
  return (
    <>
      <Floor map={planks} />
      <Wall color="#5c7896" />
      {/* Gradins de l'amphithéâtre */}
      {[0, 1, 2, 3].map((k) => <Box key={k} p={[0, 0.5 + k, -10 - k * 1.4]} s={[40, 1 + k * 0 + 1, 1.4]} c={k % 2 ? '#7a4a26' : '#8a5a32'} />)}
      {/* Tableau noir dans son cadre, et diplômes douteux */}
      <Box p={[0, 9.5, -13.9]} s={[14.6, 5.6, 0.1]} c="#8a5a32" />
      <Picture map={board} p={[0, 9.5, -13.8]} s={[14, 5]} />
      <Picture map={d1} p={[-12, 9, -13.7]} s={[3.6, 2.6]} />
      <Picture map={d2} p={[12, 9, -13.7]} s={[3.6, 2.6]} />
      {/* Tableau sur chevalet : lisible même quand la question cache le mur */}
      <G p={[-10.4, 0, -5]} r={[0, 0.35, 0]}>
        {[-1, 1].map((d) => <Cyl key={d} p={[d * 1.5, 1.8, -0.15]} r={[0, 0, d * 0.08]} s={[0.09, 3.7, 0.09]} c="#8a5a32" />)}
        <Box p={[0, 2.5, -0.08]} s={[4.1, 3.3, 0.12]} c="#8a5a32" />
        <Picture map={easel} p={[0, 2.5, 0]} s={[3.8, 3]} />
        <Box p={[0, 0.82, 0.12]} s={[4, 0.1, 0.35]} c="#6b4426" />
        {['#ffffff', '#ffb3c7', '#ffe14d'].map((c, i) => <Cyl key={c} p={[-0.8 + i * 0.5, 0.92, 0.15]} r={[0, 0, Math.PI / 2]} s={[0.05, 0.3, 0.05]} c={c} />)}
      </G>
      {/* Bureau du professeur : pile de livres, pomme */}
      <Extra p={[9, 0, -7]} id="prof-muet" anim="idle" s={1.3} ry={-0.4} />
      <Box p={[10.4, 1.1, -4.9]} s={[3.6, 2.2, 1.3]} c="#6b4426" />
      <Box p={[10.4, 2.25, -4.9]} s={[3.9, 0.14, 1.5]} c="#8a5a32" />
      {['#c0392b', '#2e86de', '#f39c12', '#27ae60', '#8e44ad'].map((c, i) => <Box key={c} p={[11.6, 2.45 + i * 0.24, -4.9]} r={[0, Math.sin(i * 3) * 0.4, 0]} s={[0.95, 0.22, 0.7]} c={c} />)}
      <Sph p={[9.2, 2.55, -4.6]} s={0.24} c="#e63e2c" /><Cyl p={[9.2, 2.83, -4.6]} s={[0.03, 0.18, 0.03]} c="#5a3a18" />
      {Array.from({ length: 5 }, (_, i) => <Extra key={i} p={[-14 + i * 7, 2.5, -11.6]} id={['mouton-pdg', 'chien-maitre-hotel', 'tortue-pressee', 'pigeon-costard', 'hamster-videur'][i]!} s={0.7} anim={i % 2 ? 'surprise' : 'idle'} />)}
      {/* Le cancre endormi sur son pupitre, bonnet d'âne sur la tête */}
      <G p={[-5.6, 0, -6.6]}>
        <Box p={[0, 1.15, 0.5]} s={[2, 0.12, 1.1]} c="#c98b4b" />
        {[-0.85, 0.85].map((x) => <Cyl key={x} p={[x, 0.57, 0.5]} s={[0.06, 1.15, 0.06]} c="#5f6b73" />)}
        <Bob amp={0.05} speed={1.6}>
          <Sph p={[0, 0.95, -0.35]} s={[0.55, 0.6, 0.45]} c="#e17055" />
          <Sph p={[0, 1.6, 0.35]} s={[0.5, 0.42, 0.45]} c="#b07d4f" />
          <Sph p={[0, 1.45, 0.72]} s={[0.26, 0.2, 0.2]} c="#8f6238" />
          {[-1, 1].map((d) => <G key={d}><Box p={[d * 0.22, 1.72, 0.76]} s={[0.2, 0.04, 0.04]} c="#2b1d12" /><Cone p={[d * 0.24, 2.3, 0.2]} r={[0, 0, d * -0.2]} s={[0.14, 0.85, 0.09]} c="#9aa3ab" /><Sph p={[d * 0.7, 1.27, 0.55]} s={[0.34, 0.13, 0.18]} c="#e17055" /></G>)}
          <Hemi p={[0, 1.86, 0.25]} s={[0.42, 0.24, 0.4]} c="#9aa3ab" />
        </Bob>
        <Snore p={[0.5, 2.5, 0.5]} />
      </G>
      <PaperPlanes />
      {/* Boulettes de papier au sol */}
      {Array.from({ length: 9 }, (_, i) => <Sph key={i} p={[Math.sin(i * 5.1) * 11, 0.12, -4 + Math.cos(i * 2.3) * 2.5]} s={[0.17, 0.13, 0.16]} c="#f4f1e6" />)}
    </>
  );
}

/** Ce qui défile derrière les vitres du train : chaque élément reboucle à son tour, sans trou. */
function Landscape() {
  const g = useRef<THREE.Group>(null);
  const sign = useDrawing(384, 128, (c) => {
    c.fillStyle = '#1d5fbf'; c.fillRect(0, 0, 384, 128); c.strokeStyle = '#ffffff'; c.lineWidth = 8; c.strokeRect(8, 8, 368, 112);
    lines(c, '900 44px Nunito, sans-serif', '#ffffff', [['Apéro-les-Bains', 24, 58]]); lines(c, '700 34px Nunito, sans-serif', '#ffe14d', [['encore 3 712 km', 60, 102]]);
  });
  useFrame((_, dt) => {
    if (reduceMotion) return;
    g.current?.children.forEach((c) => { c.position.x -= Math.min(dt, 0.1) * (c.userData.v as number); if (c.position.x < -34) c.position.x += 68; });
  });
  const near = 6;
  return (
    <group position={[0, 0, -14]}>
      <mesh position={[0, 7, -4]}><planeGeometry args={[90, 18]} /><meshBasicMaterial color="#9fd4f2" /></mesh>
      <Box p={[0, 2.6, -1.6]} s={[90, 4.4, 0.4]} c="#6cbf5a" />
      <group ref={g}>
        {Array.from({ length: 14 }, (_, i) => <group key={i} position={[-34 + i * 4.86, 4.2, -2.8]} userData={{ v: 2.5 }}><Cone p={[0, 1, 0]} s={[2.6, 3.4 + (i % 3), 0.5]} c={i % 2 ? '#3f8f4a' : '#5aa85a'} /></group>)}
        {/* Vaches qui regardent passer le train */}
        {[-20, 4, 26].map((x) => (
          <group key={x} position={[x, 4.75, -0.7]} userData={{ v: near }} scale={0.85}>
            <Sph p={[0, 0.9, 0]} s={[1, 0.6, 0.4]} c="#ffffff" /><Sph p={[-0.35, 1.1, 0.24]} s={[0.35, 0.28, 0.2]} c="#222222" /><Sph p={[0.45, 0.8, 0.28]} s={[0.25, 0.22, 0.16]} c="#222222" />
            {[-0.65, -0.35, 0.4, 0.7].map((k) => <Cyl key={k} p={[k, 0.25, 0]} s={[0.09, 0.7, 0.09]} c="#ffffff" />)}
            <Sph p={[1.05, 1.4, 0.2]} s={[0.36, 0.4, 0.34]} c="#ffffff" /><Sph p={[1.08, 1.22, 0.46]} s={[0.26, 0.17, 0.16]} c="#f3a6a6" />
            {[-1, 1].map((d) => <G key={d}><Sph p={[1.05 + d * 0.14, 1.52, 0.5]} s={0.09} c="#ffffff" /><Sph p={[1.05 + d * 0.14, 1.52, 0.57]} s={0.05} c="#111111" /><Cone p={[1.05 + d * 0.24, 1.85, 0.15]} s={[0.06, 0.25, 0.06]} c="#c9a46a" /></G>)}
          </group>
        ))}
        {/* Le voyageur qui a raté le train */}
        <group position={[14, 4.8, -0.6]} userData={{ v: 3.2 }}><group rotation={[0, 1.1, 0]} scale={0.95}><Avatar3D id="vacancier-perdu" anim="walk" seed={3} /></group></group>
        <group position={[-8, 4.6, -0.8]} userData={{ v: near }}><Cyl p={[0, 0.8, 0]} s={[0.07, 1.8, 0.07]} c="#dfe6e9" /><Picture map={sign} p={[0, 2.3, 0.08]} s={[4, 1.33]} /></group>
        {/* Soucoupe volante, personne ne pose de question */}
        <group position={[-26, 8, -2]} userData={{ v: 4.2 }}><Sph s={[1.1, 0.26, 0.6]} c="#b8c4d1" k="shiny" /><Hemi p={[0, 0.12, 0]} s={[0.5, 0.5, 0.4]} c="#7dffb0" k="glow" /></group>
      </group>
    </group>
  );
}

/** Espion « discret » : assis derrière un journal percé de deux trous. */
function PaperSpy({ p, ry }: { p: [number, number, number]; ry: number }) {
  const eyes = useRef<THREE.Group>(null);
  const paper = useDrawing(512, 360, (g) => {
    g.fillStyle = '#f1ead8'; g.fillRect(0, 0, 512, 360);
    g.fillStyle = '#222222'; g.textAlign = 'center'; g.font = '900 52px Georgia, serif'; g.fillText('LE DISCRET', 256, 58);
    g.fillRect(24, 74, 464, 4); g.font = '700 26px Georgia, serif'; g.fillText('« Aucun espion dans ce train »', 256, 108);
    g.fillStyle = '#b9b19c'; for (let x = 0; x < 2; x++) for (let y = 0; y < 6; y++) g.fillRect(30 + x * 236, 232 + y * 20, 216, 8);
    g.globalCompositeOperation = 'destination-out';
    for (const x of [190, 322]) { g.beginPath(); g.arc(x, 172, 38, 0, 7); g.fill(); }
  });
  useFrame(({ clock }) => { if (eyes.current && !reduceMotion) eyes.current.position.x = Math.sign(Math.sin(clock.getElapsedTime() * 0.9)) * 0.06; });
  return (
    <G p={p} r={[0, ry, 0]}>
      <Sph p={[0, 1.1, 0]} s={[0.75, 0.9, 0.5]} c="#c8a165" />
      <Sph p={[0, 2.35, 0]} s={0.62} c="#f2c9a0" />
      <Cyl p={[0, 2.78, 0]} s={[1, 0.08, 1]} c="#3b2f25" /><Cyl p={[0, 3.05, 0]} s={[0.6, 0.55, 0.6]} c="#3b2f25" /><Cyl p={[0, 2.88, 0]} s={[0.62, 0.14, 0.62]} c="#8e1b1b" />
      <G gref={eyes}>{[-0.38, 0.38].map((x) => <G key={x} p={[x * 0.95, 2.02, 0.64]}><Sph s={0.24} c="#ffffff" /><Sph p={[0, 0, 0.18]} s={0.1} c="#111111" /></G>)}</G>
      <Picture map={paper} p={[0, 1.98, 0.92]} s={[2.95, 2.07]} />
      {[-1, 1].map((d) => <G key={d}><Sph p={[d * 1.45, 1.6, 0.96]} s={0.17} c="#f2c9a0" /><Cyl p={[d * 0.4, 0.35, 0.6]} s={[0.16, 0.8, 0.16]} c="#2d3436" /><Sph p={[d * 0.4, 0.1, 0.8]} s={[0.2, 0.12, 0.34]} c="#111111" /></G>)}
    </G>
  );
}

export function Imposteur() {
  const planks = useTex(() => tex.planks('#6e4a2e', '#4a2e18', 3));
  const secret = useDrawing(256, 180, (g) => {
    g.fillStyle = '#d9b36c'; g.fillRect(0, 0, 256, 180); g.strokeStyle = '#c0392b'; g.lineWidth = 8; g.strokeRect(24, 44, 208, 92);
    g.fillStyle = '#c0392b'; g.textAlign = 'center'; g.font = '900 34px Nunito, sans-serif'; g.fillText('TOP SECRET', 128, 86); g.font = '700 22px Nunito, sans-serif'; g.fillText('(ou presque)', 128, 118);
  });
  const windows = [-10, 0, 10];
  return (
    <>
      <Floor map={planks} />
      {/* Paroi percée de trois vraies fenêtres : le paysage défile derrière */}
      <Box p={[0, 2.25, -12]} s={[60, 4.5, 0.2]} c="#7a2e2e" />
      <Box p={[0, 11.5, -12]} s={[60, 6, 0.2]} c="#7a2e2e" />
      {[[-21.5, 17], [-5, 4], [5, 4], [21.5, 17]].map(([x, w]) => <Box key={x} p={[x!, 6.5, -12]} s={[w!, 4, 0.2]} c="#7a2e2e" />)}
      <Box p={[0, 3.4, -11.85]} s={[60, 0.16, 0.12]} c="#c9a46a" />
      {windows.map((x) => (
        <G key={x} p={[x, 6.5, -11.85]}>
          {[-1, 1].map((d) => <G key={d}><Box p={[0, d * 2.05, 0]} s={[6.4, 0.24, 0.2]} c="#c9a46a" /><Box p={[d * 3.1, 0, 0]} s={[0.24, 4.3, 0.2]} c="#c9a46a" /><Box p={[d * 2.65, 0.2, 0.12]} s={[0.75, 3.8, 0.1]} c="#a03535" /></G>)}
        </G>
      ))}
      <Landscape />
      {/* Banquettes : à gauche une valise qui bouge toute seule, à droite l'espion */}
      {[-1, 1].map((sgn) => <G key={sgn} p={[sgn * 11, 0, -6.6]} r={[0, sgn * -0.3, 0]}><Box p={[0, 0.55, 0]} s={[4.4, 1.1, 2]} c="#8e2b2b" /><Box p={[0, 2.1, -0.85]} s={[4.4, 3, 0.4]} c="#a03535" /><Box p={[0, 3.7, -0.85]} s={[4.6, 0.2, 0.5]} c="#c9a46a" /></G>)}
      <PaperSpy p={[10.6, 0.65, -6]} ry={-0.35} />
      <Bob axis="rz" amp={0.06} speed={9}>
        <G p={[-11.4, 1.1, -6.2]} r={[0, 0.3, 0]}>
          <Box p={[0, 0.65, 0]} s={[2, 1.3, 0.8]} c="#7a4e26" /><Arc p={[0, 1.3, 0]} s={[0.3, 0.3, 0.5]} c="#2d1c0e" />
          {[-0.6, 0.6].map((x) => <Box key={x} p={[x, 0.65, 0.02]} s={[0.16, 1.34, 0.82]} c="#3a2412" />)}
          {/* Une moustache dépasse, et deux yeux dans l'entrebâillement */}
          <Box p={[0, 0.95, 0.41]} s={[0.95, 0.3, 0.02]} c="#120a05" />
          {[-0.2, 0.2].map((x) => <G key={x} p={[x, 0.95, 0.42]}><Sph s={[0.12, 0.12, 0.05]} c="#ffffff" /><Sph p={[0, 0, 0.04]} s={0.05} c="#111111" /></G>)}
          {[-1, 1].map((d) => <Sph key={d} p={[d * 0.2, 0.68, 0.45]} r={[0, 0, d * -0.3]} s={[0.24, 0.08, 0.06]} c="#111111" />)}
        </G>
      </Bob>
      <G p={[-9.6, 1.1, -5.9]} r={[0, 0.3, 0]}><Box p={[0, 0.4, 0]} s={[1, 0.8, 0.5]} c="#2d6a6a" /><Arc p={[0, 0.8, 0]} s={[0.18, 0.18, 0.4]} c="#112233" /></G>
      {/* Dossiers « secrets » étalés par terre */}
      {[[-7.4, -3.6, 0.4], [7.2, -3.4, -0.3]].map(([x, z, a]) => <Picture key={x} map={secret} p={[x!, 0.04, z!]} r={[-Math.PI / 2, 0, a!]} s={[2, 1.4]} />)}
      {/* Filets à bagages */}
      {[-1, 1].map((sgn) => <Box key={sgn} p={[sgn * 11, 9.4, -11]} s={[7, 0.12, 1.4]} c="#c9a46a" />)}
      <Box p={[-12.4, 10, -11]} s={[2, 1.1, 0.8]} c="#5a3a1a" /><Box p={[12.6, 9.95, -11]} s={[1.6, 1, 0.7]} c="#2d3436" />
      {[-8, 0, 8].map((x, i) => <Bob key={x} axis="rz" amp={0.1} speed={2.4} phase={i}><G p={[x, 10, -6]}><Cyl p={[0, 0.8, 0]} s={[0.03, 1.6, 0.03]} c="#222" /><Hemi r={[Math.PI, 0, 0]} s={[0.8, 0.5, 0.8]} c="#ffd8a0" k="glow" /></G></Bob>)}
    </>
  );
}


/** Flamant gonflable qui dérive dans la piscine. */
function Flamingo() {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!g.current || reduceMotion) return;
    const t = clock.getElapsedTime();
    g.current.position.set(-3 + Math.sin(t * 0.22) * 5, 0.32 + Math.sin(t * 1.7) * 0.07, -6.6 + Math.sin(t * 0.37) * 0.7);
    g.current.rotation.y = Math.sin(t * 0.3) * 0.9 + 0.4;
  });
  return (
    <group ref={g} position={[-3, 0.32, -6.6]} scale={1.25}>
      <Ring r={[Math.PI / 2, 0, 0]} s={[0.85, 1, 2.4]} c="#ff6fae" />
      <Cyl p={[0, 0.75, 0.85]} s={[0.17, 1.3, 0.17]} c="#ff6fae" />
      <Sph p={[0, 1.55, 0.95]} s={[0.3, 0.32, 0.36]} c="#ff6fae" /><Sph p={[0, 1.45, 1.3]} s={[0.13, 0.12, 0.22]} c="#ffffff" /><Sph p={[0, 1.36, 1.5]} s={[0.1, 0.13, 0.09]} c="#111111" />
      {[-1, 1].map((d) => <G key={d}><Box p={[d * 0.2, 1.63, 1.12]} s={[0.26, 0.17, 0.12]} c="#111111" k="shiny" /><Cone p={[d * 0.75, 0.4, -0.45]} r={[-0.8, 0, d * 0.5]} s={[0.3, 0.8, 0.12]} c="#ff9cc9" /></G>)}
      <Cyl p={[0.42, 0.45, 0.1]} s={[0.12, 0.4, 0.12]} c="#7ee0ff" k="shiny" /><Cyl p={[0.48, 0.75, 0.1]} r={[0, 0, -0.3]} s={[0.02, 0.4, 0.02]} c="#ffe14d" />
    </group>
  );
}

/** Caméra de télé-réalité : le voyant clignote, le flash part au résultat. */
function TvCamera({ p, ry, fx, phase }: { p: [number, number, number]; ry: number; fx: Fx; phase: number }) {
  const head = useRef<THREE.Group>(null), led = useRef<THREE.Mesh>(null), flash = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + phase;
    if (head.current && !reduceMotion) head.current.rotation.y = Math.sin(t * 0.7) * 0.35;
    if (led.current) led.current.visible = reduceMotion || t % 1 < 0.55;
    if (flash.current) flash.current.scale.setScalar(fx.event && !reduceMotion ? Math.max(0.001, Math.sin(t * 5)) * 0.9 : 0.001);
  });
  return (
    <G p={p} r={[0, ry, 0]}>
      {[0, 1, 2].map((i) => <Cyl key={i} p={[Math.sin(i * 2.1) * 0.45, 1.1, Math.cos(i * 2.1) * 0.45]} r={[Math.cos(i * 2.1) * -0.36, 0, Math.sin(i * 2.1) * 0.36]} s={[0.05, 2.3, 0.05]} c="#8a93a5" />)}
      <G gref={head} p={[0, 2.5, 0]}>
        <Box s={[0.8, 0.8, 1.4]} c="#3b4254" /><Cyl p={[0, 0, 0.95]} r={[Math.PI / 2, 0, 0]} s={[0.3, 0.6, 0.3]} c="#20242f" /><Cyl p={[0, 0, 1.27]} r={[Math.PI / 2, 0, 0]} s={[0.24, 0.04, 0.24]} c="#7ee0ff" k="glow" />
        {[-0.35, 0.35].map((z) => <Cyl key={z} p={[0, 0.65, z]} r={[0, 0, Math.PI / 2]} s={[0.35, 0.18, 0.35]} c="#20242f" />)}
        <Sph mref={led} p={[0.3, 0.28, 0.72]} s={0.1} c="#ff2d2d" k="glow" />
        <Star mref={flash} p={[0, 0, 1.5]} s={0.001} c="#ffffff" k="glow" />
      </G>
    </G>
  );
}

export function Jamais({ fx }: { fx: Fx }) {
  const tiles = useTex(() => tex.checker('#5b3a78', '#4a2d66', 14));
  const sign = useDrawing(512, 128, (g) => { g.fillStyle = '#ff4fa0'; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#fff04f'; g.lineWidth = 10; g.strokeRect(8, 8, 496, 112); g.textAlign = 'center'; g.fillStyle = '#ffffff'; g.font = '900 58px Nunito, sans-serif'; g.fillText('CONFESSIONNAL', 256, 84); });
  const villa = useDrawing(768, 128, (g) => { g.textAlign = 'center'; g.fillStyle = '#ff8ae2'; g.font = '900 80px Nunito, sans-serif'; g.fillText('La Villa des Aveux', 384, 92); });
  return (
    <>
      <Floor map={tiles} />
      <Wall color="#3d1457" />
      {/* Façade de la villa : murs clairs, baies illuminées, balcon et enseigne */}
      <Box p={[0, 5, -13]} s={[38, 10, 1]} c="#f3dcea" />
      <Box p={[0, 10.2, -12.8]} s={[39.5, 0.5, 2]} c="#ff8ae2" />
      <Box p={[0, 5.3, -12.1]} s={[38.5, 0.25, 1.6]} c="#ffffff" />
      {[-15.5, -9.5, -3.2, 3.2, 9.5, 15.5].map((x, i) => (
        <G key={x} p={[x, 0, -12.45]}>
          <Box p={[0, 2.2, 0]} s={[3.6, 4.4, 0.1]} c={i % 2 ? '#7be3ff' : '#ffe08a'} k="glow" /><Box p={[0, 2.2, 0.07]} s={[0.14, 4.4, 0.08]} c="#ffffff" />
          <Box p={[0, 7.6, 0]} s={[2.4, 2.6, 0.1]} c={i % 2 ? '#ffb3e6' : '#7be3ff'} k="glow" />
        </G>
      ))}
      {Array.from({ length: 25 }, (_, i) => <Cyl key={i} p={[-18 + i * 1.5, 5.85, -11.4]} s={[0.06, 0.9, 0.06]} c="#ff8ae2" />)}
      <Box p={[0, 6.35, -11.4]} s={[37, 0.12, 0.16]} c="#ff8ae2" />
      <Picture map={villa} p={[0, 9, -12.3]} s={[11, 1.85]} />
      {/* Piscine et son flamant */}
      <Box p={[0, 0.12, -6.8]} s={[17.6, 0.24, 5]} c="#ffffff" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.26, -6.8]}><planeGeometry args={[16.6, 4]} /><meshStandardMaterial color="#29c4e6" emissive="#1490b5" emissiveIntensity={0.55} roughness={0.15} /></mesh>
      {[-1, 1].map((d) => <G key={d}><Cyl p={[7 + d * 0.35, 1, -8.7]} s={[0.07, 1.6, 0.07]} c="#dfe6e9" k="shiny" /></G>)}
      <Flamingo />
      <Bob amp={0.06} speed={1.4}><Ring p={[5, 0.35, -6]} r={[Math.PI / 2, 0, 0]} s={[0.6, 0.6, 1.8]} c="#fff04f" /></Bob>
      {/* Confessionnal : rideau, fauteuil en velours, boîte de mouchoirs */}
      <G p={[11.8, 0, -5.2]} r={[0, -0.42, 0]}>
        <Box p={[0, 2.5, -1.1]} s={[4.4, 5, 0.2]} c="#8e1b5a" />
        {[-1, 1].map((d) => <G key={d}><Box p={[d * 2.2, 2.5, 0]} s={[0.25, 5, 2.4]} c="#6b1445" />{[0, 1, 2].map((k) => <Cyl key={k} p={[d * (1.95 - k * 0.3), 2.4, 1.1]} s={[0.19, 4.7, 0.19]} c={k % 2 ? '#c2185b' : '#e0357f'} />)}</G>)}
        <Box p={[0, 5.1, 0.1]} s={[4.8, 0.3, 2.8]} c="#ffd23f" />
        <Picture map={sign} p={[0, 5.75, 1.2]} s={[4.2, 1.05]} />
        <Sph p={[0, 0.8, -0.1]} s={[1, 0.6, 0.8]} c="#ff6ad5" /><Sph p={[0, 1.7, -0.6]} s={[1, 1, 0.35]} c="#ff8ae2" />
        <Extra p={[0, 0.85, 0.05]} id="diva-camping" s={0.8} anim="defeat" />
        <Box p={[1.35, 0.55, 0.8]} s={[0.6, 0.4, 0.4]} c="#7be3ff" /><Cone p={[1.35, 0.95, 0.8]} s={[0.2, 0.45, 0.12]} c="#ffffff" />
      </G>
      {/* Équipe de tournage */}
      <TvCamera p={[-10.6, 0, -3.6]} ry={0.9} fx={fx} phase={0} />
      <TvCamera p={[-13.4, 0, -6]} ry={0.7} fx={fx} phase={1.3} />
      <Extra p={[-12.2, 0, -4.6]} id="raton-comptable" anim={fx.event ? 'joy' : 'idle'} s={1.05} ry={0.8} />
      <Palm p={[-17, 0, -9]} />
      <Palm p={[17.5, 0, -9]} />
      {/* Boules à facettes et guirlande */}
      {[-7, 7].map((x, i) => <G key={x} p={[x, 8.8, -8]}><Cyl p={[0, 1.6, 0]} s={[0.03, 2, 0.03]} c="#dfe6e9" /><Bob axis="ry" amp={3} speed={0.35} phase={i}><Sph s={0.7} c="#dfe6ff" k="shiny" />{Array.from({ length: 10 }, (_, k) => <Box key={k} p={[Math.cos(k * 2.4) * 0.66, ((k % 5) - 2) * 0.2, Math.sin(k * 2.4) * 0.66]} r={[0, -k * 2.4, 0]} s={0.16} c={['#ff8ae2', '#8af4ff'][k % 2]!} k="glow" />)}</Bob></G>)}
      {Array.from({ length: 15 }, (_, i) => <Sph key={i} p={[-14 + i * 2, 7.6 - Math.sin((i / 14) * Math.PI) * 1.3, -8.5]} s={0.17} c={['#ff4fd8', '#4ff0ff', '#fff04f'][i % 3]!} k="glow" />)}
      <pointLight position={[-8, 6, -4]} intensity={55} color="#ff8ae2" />
      <pointLight position={[8, 6, -4]} intensity={55} color="#8af4ff" />
    </>
  );
}

export function Tribunal({ fx }: { fx: Fx }) {
  const planks = useTex(() => tex.planks('#7d5230', '#5a361c', 3));
  const gavel = useRef<THREE.Group>(null), bang = useRef<THREE.Mesh>(null);
  const since = useRef(9);
  const tag = (t: string) => (g: CanvasRenderingContext2D) => { g.fillStyle = '#ffe14d'; g.fillRect(0, 0, 256, 96); g.fillStyle = '#1d1b2e'; g.textAlign = 'center'; g.font = '900 44px Nunito, sans-serif'; g.fillText('PIÈCE', 128, 42); g.font = '900 40px Nunito, sans-serif'; g.fillText(t, 128, 84); };
  const tA = useDrawing(256, 96, tag('n° 1')), tB = useDrawing(256, 96, tag('n° 2')), tC = useDrawing(256, 96, tag('n° 3'));
  const motto = useDrawing(1024, 128, (g) => { g.fillStyle = '#d4a017'; g.textAlign = 'center'; g.font = '900 64px Georgia, serif'; g.fillText('LIBERTÉ · ÉGALITÉ · APÉRO', 512, 84); });
  // Au verdict : trois grands coups de marteau, puis le calme.
  useFrame((_, dt) => {
    since.current = fx.event ? since.current + Math.min(dt, 0.1) : -0.2;
    const s = since.current, hit = fx.event && s > 0 && s < 1.8;
    const k = (s % 0.6) / 0.6;
    if (gavel.current) gavel.current.rotation.x = reduceMotion ? 0 : hit ? (k < 0.6 ? -1.3 * Math.sin((k / 0.6) * Math.PI) : 0) : -0.35;
    if (bang.current) bang.current.scale.setScalar(hit && !reduceMotion && k > 0.55 ? 1.1 : 0.001);
  });
  return (
    <>
      <Floor map={planks} />
      <Wall color="#5d4a80" />
      <Box p={[0, 2.6, -13.7]} s={[60, 5.2, 0.4]} c="#6b4426" /><Box p={[0, 5.3, -13.6]} s={[60, 0.25, 0.6]} c="#8a5a32" />
      {[-15, -7, 7, 15].map((x) => <G key={x} p={[x, 0, -12]}><Cyl p={[0, 6, 0]} s={[0.9, 12, 0.9]} c="#e8e0d0" /><Box p={[0, 12.2, 0]} s={[2.2, 0.5, 2.2]} c="#d8d0c0" /><Box p={[0, 0.4, 0]} s={[2.3, 0.8, 2.3]} c="#d8d0c0" /></G>)}
      <Picture map={motto} p={[0, 9.4, -13.6]} s={[12.6, 1.58]} />
      {/* Le juge, sur le côté pour ne plus être caché par les cartes réponses */}
      <G p={[11.6, 0, -6.4]} r={[0, -0.42, 0]}>
        <Box p={[0, 1.5, 0]} s={[5.6, 3, 2]} c="#5a361c" /><Box p={[0, 3.05, 0]} s={[6, 0.22, 2.4]} c="#8a5a32" />
        {[-1.7, 0, 1.7].map((x) => <Box key={x} p={[x, 1.5, 1.03]} s={[1.3, 2, 0.08]} c="#7a4a26" />)}
        <Star p={[0, 1.5, 1.15]} s={0.6} c="#d4a017" k="shiny" />
        <Box p={[0, 4.4, -2.1]} s={[3.4, 5.4, 0.4]} c="#8e1b1b" /><Cone p={[0, 7.4, -2.1]} s={[1.9, 0.9, 0.3]} c="#d4a017" k="shiny" />
        <Extra p={[0, 1.7, -1.1]} id="juge" s={1.85} anim={fx.event ? 'surprise' : 'idle'} />
        <Cyl p={[1.9, 3.22, 0.5]} s={[0.55, 0.16, 0.55]} c="#6b3e1e" />
        <G gref={gavel} p={[1.9, 3.75, -0.7]}><Cyl p={[0, 0, 0.6]} r={[Math.PI / 2, 0, 0]} s={[0.1, 1.5, 0.1]} c="#a8713f" /><Cyl p={[0, 0, 1.25]} s={[0.36, 0.85, 0.36]} c="#6b3e1e" /><Cyl p={[0, 0, 1.25]} s={[0.38, 0.16, 0.38]} c="#d4a017" k="shiny" /></G>
        <Star mref={bang} p={[1.9, 3.6, 1.2]} s={0.001} c="#ffe14d" k="glow" />
        <Cyl p={[-1.9, 3.5, 0.4]} s={[0.2, 0.7, 0.2]} c="#f5b400" k="shiny" /><Sph p={[-1.9, 3.9, 0.4]} s={[0.24, 0.13, 0.24]} c="#ffffff" />
      </G>
      {/* Pièces à conviction : claquette-chaussette, canard en plastique, slip sous cloche */}
      <G p={[-10.6, 0, -5]} r={[0, 0.35, 0]}>
        <Box p={[0, 0.9, 0]} s={[6.2, 1.8, 1.6]} c="#5a361c" /><Box p={[0, 1.86, 0]} s={[6.5, 0.14, 1.9]} c="#2e7d4f" />
        <G p={[-2.1, 1.95, 0]}><Box p={[0, 0.08, 0.1]} s={[0.65, 0.14, 1.25]} c="#1d5fbf" /><Sph p={[0, 0.35, 0.15]} s={[0.29, 0.25, 0.55]} c="#ffffff" /><Cyl p={[0, 0.85, -0.25]} s={[0.27, 0.95, 0.27]} c="#ffffff" />{[0.95, 1.12].map((y) => <Cyl key={y} p={[0, y, -0.25]} s={[0.285, 0.07, 0.285]} c="#e63e2c" />)}<Box p={[0, 0.42, 0.25]} s={[0.68, 0.3, 0.34]} c="#1d5fbf" /></G>
        <G p={[0, 1.95, 0]}><Sph p={[0, 0.42, 0]} s={[0.55, 0.42, 0.62]} c="#ffd92e" /><Sph p={[0, 1.02, 0.25]} s={0.36} c="#ffd92e" /><Sph p={[0, 0.96, 0.62]} s={[0.2, 0.08, 0.16]} c="#ff7b22" />{[-1, 1].map((d) => <Sph key={d} p={[d * 0.14, 1.12, 0.55]} s={0.055} c="#111111" />)}<Box p={[0, 0.45, 0.58]} s={[0.75, 0.12, 0.08]} c="#7f8c8d" k="shiny" /></G>
        <G p={[2.1, 1.95, 0]}><Box p={[0, 0.72, 0]} s={[0.95, 0.24, 0.12]} c="#ffffff" /><Cone p={[0, 0.42, 0]} r={[Math.PI, 0, 0]} s={[0.46, 0.5, 0.09]} c="#ffffff" />{[-0.25, 0.05, 0.3].map((x, i) => <Sph key={x} p={[x, 0.6 - i * 0.05, 0.08]} s={0.09} c="#e84393" />)}<Cyl p={[0, 0.1, 0]} s={[0.05, 0.3, 0.05]} c="#aaaaaa" /><mesh position={[0, 0.05, 0]} scale={[0.75, 1.25, 0.75]}><sphereGeometry args={[1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#dff6ff" transparent opacity={0.25} roughness={0.1} /></mesh></G>
        {[tA, tB, tC].map((m, i) => <Picture key={i} map={m} p={[-2.1 + i * 2.1, 1.15, 0.83]} s={[1.5, 0.56]} />)}
      </G>
      {/* Balance de la justice : d'un côté la loi, de l'autre une saucisse */}
      <G p={[-14.2, 0, -8.4]} s={1.35}><Cyl p={[0, 2, 0]} s={[0.12, 4, 0.12]} c="#d4a017" k="shiny" /><Cyl p={[0, 0.12, 0]} s={[0.7, 0.24, 0.7]} c="#d4a017" k="shiny" /><Box p={[0, 4, 0]} s={[3, 0.1, 0.1]} c="#d4a017" k="shiny" />
        <Bob amp={0.2} speed={1}><Cyl p={[-1.4, 3.2, 0]} s={[0.7, 0.08, 0.7]} c="#d4a017" k="shiny" /><Box p={[-1.4, 3.4, 0]} s={[0.8, 0.3, 0.6]} c="#c0392b" /></Bob>
        <Bob amp={0.2} speed={1} phase={Math.PI}><Cyl p={[1.4, 3.2, 0]} s={[0.7, 0.08, 0.7]} c="#d4a017" k="shiny" /><Sph p={[1.4, 3.4, 0]} r={[0, 0, 0.1]} s={[0.55, 0.17, 0.17]} c="#c65a3a" /></Bob>
      </G>
      {/* Témoins sur leur banc */}
      <Box p={[1.2, 0.5, -7.6]} s={[7.4, 1, 1.2]} c="#6b4426" />
      {['poulet-vigile', 'mouton-pdg', 'canard-notaire'].map((id, i) => <Extra key={id} p={[-1.2 + i * 2.4, 0.9, -7.6]} id={id} s={0.95} anim={fx.event ? 'surprise' : 'idle'} />)}
    </>
  );
}
