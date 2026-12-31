import { useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { BOARD, type PublicBoard, type PublicPlayer } from '@wii-cuite/shared';
import { Island, occlusion, reduceMotion } from './Island.tsx';
import { Tiles, tilePos } from './Tiles.tsx';
import { Fireworks } from './ReveillonProps.tsx';
import { Critters } from './Critters.tsx';
import { Avatar3D, type AvatarAnim } from '../../common/avatar3d/Avatar3D.tsx';
import { dieQuaternion, makeDieFaces } from '../textures.ts';

export interface Live {
  board: PublicBoard;
  /** Décalage horloge serveur − horloge locale. */
  offset: number;
  /** Heure serveur figée pendant une pause : pions, dé et animations s'arrêtent net. */
  frozenAt: number | null;
}

const serverTime = (live: Live) => live.frozenAt ?? Date.now() + live.offset;
const FIG_SCALE = 0.62;

/**
 * Position entre deux cases en suivant la spirale de l'île (angle et rayon
 * interpolés, pas la corde qui coupe la montagne). En montée, le pion prend sa
 * hauteur tôt ; en descente, il la garde jusqu'au bout : il ne traverse jamais
 * la falaise de la terrasse du dessus.
 */
export function alongSpiral(A: THREE.Vector3, B: THREE.Vector3, f: number, out: THREE.Vector3) {
  const thA = Math.atan2(A.x, A.z), thB = Math.atan2(B.x, B.z);
  let d = thB - thA;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  const rA = Math.hypot(A.x, A.z), rB = Math.hypot(B.x, B.z);
  const th = thA + d * f, r = rA + (rB - rA) * f;
  const dy = B.y - A.y;
  const fy = Math.abs(dy) < 0.05 ? f : dy > 0 ? 1 - (1 - f) * (1 - f) : f * f;
  out.set(Math.sin(th) * r, A.y + dy * fy, Math.cos(th) * r);
  return out;
}

/** Où se trouve un pion à l'instant t : sur sa case, ou en plein saut pendant l'animation. */
export function pawnPlace(b: PublicBoard, playerId: string, t: number, out: THREE.Vector3): { facing: number | null; moving: boolean } {
  const active = b.order[b.current] === playerId;
  const anim = active ? b.anim : null;
  if (anim && anim.path.length > 1) {
    const steps = anim.path.length - 1;
    const k = Math.max(0, Math.min(steps, (t - anim.start) / anim.stepMs));
    const i = Math.min(steps - 1, Math.floor(k));
    const f = k - i;
    const A = tilePos(anim.path[i]!), B = tilePos(anim.path[i + 1]!);
    alongSpiral(A, B, f, out);
    const moving = k > 0 && k < steps;
    if (anim.style === 'fall') {
      // Chute : le pion est projeté vers l'extérieur de la montagne puis retombe à l'étage inférieur.
      if (moving) {
        const r = Math.hypot(out.x, out.z) || 1;
        const push = Math.sin(f * Math.PI) * 3;
        out.x += (out.x / r) * push;
        out.z += (out.z / r) * push;
        out.y += Math.sin(f * Math.PI) * 4.5;
      }
      return { facing: null, moving };
    }
    // Marche d'escalier : un saut un peu plus haut quand on change de hauteur.
    const climb = Math.abs(B.y - A.y);
    if (moving) out.y += Math.sin(f * Math.PI) * (anim.style === 'back' ? 0.55 : 0.9) + Math.sin(f * Math.PI) * Math.min(0.8, climb * 0.35);
    // Recul forcé : le pion garde le regard vers l'avant et recule.
    if (anim.style === 'back') return { facing: Math.atan2(A.x - B.x, A.z - B.z), moving };
    return { facing: Math.atan2(B.x - A.x, B.z - A.z), moving };
  }
  const tile = b.pawns[playerId]?.tile ?? BOARD.start;
  out.copy(tilePos(tile));
  // Plusieurs pions sur la même case : on les répartit autour du centre.
  const here = b.order.filter((id) => (b.pawns[id]?.tile ?? BOARD.start) === tile && !(b.order[b.current] === id && b.anim));
  if (here.length > 1) {
    const i = here.indexOf(playerId);
    // Jusqu'à 6 pions : un cercle. Au-delà : deux cercles concentriques (10 dehors, 5 dedans à 15 joueurs).
    const outer = here.length <= 6 ? here.length : Math.ceil((here.length * 2) / 3);
    const inside = i >= outer;
    const a = inside ? ((i - outer + 0.5) / (here.length - outer)) * Math.PI * 2 : (i / outer) * Math.PI * 2;
    const r = here.length <= 6 ? 0.55 : inside ? 0.52 : 1.2;
    out.x += Math.sin(a) * r;
    out.z += Math.cos(a) * r;
  }
  return { facing: null, moving: false };
}

/** Animation du personnage selon l'état public du plateau. */
export function pawnAnim(b: PublicBoard, playerId: string, moving: boolean, frozen: boolean): AvatarAnim {
  if (frozen) return 'still';
  const active = b.order[b.current] === playerId;
  if (b.step === 'victory') return b.winner === playerId ? 'joy' : 'defeat';
  if (moving && active) return b.anim?.style === 'fall' ? 'fall' : 'walk';
  const e = b.effect;
  if (b.step === 'effect' && e) {
    const involved = e.player === playerId || e.mystery?.participants.includes(playerId);
    if (!involved) return 'idle';
    if (e.phase === 'trap' || (e.kind === 'mystere' && e.phase === 'intro')) return 'surprise';
    if (e.kind === 'mystere' && (e.phase === 'result' || e.phase === 'give')) return e.giver === playerId ? 'joy' : 'idle';
    if (e.result && e.player === playerId) return e.result.success === false ? 'defeat' : e.result.success === true ? 'joy' : 'idle';
    if (e.kind === 'autoroute' && e.autoroute?.last) return e.autoroute.last.ok ? 'joy' : 'defeat';
  }
  return 'idle';
}

function Pawn({ player, color, live, anchor }: { player: PublicPlayer; color: string; live: MutableRefObject<Live>; anchor: (o: THREE.Object3D | null) => void }) {
  const g = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const v = useMemo(() => new THREE.Vector3(), []);
  const yaw = useRef(0);
  const anim = useRef<AvatarAnim>('idle');
  useFrame(({ clock, camera }, dt) => {
    const b = live.current.board;
    const t = serverTime(live.current);
    const { facing, moving } = pawnPlace(b, player.id, t, v);
    const grp = g.current, bod = body.current;
    if (!grp || !bod) return;
    grp.position.lerp(v, reduceMotion ? 1 : Math.min(1, dt * 18));
    // Au repos, le pion se tourne vers la caméra ; en marche, vers la case suivante.
    const want = facing ?? Math.atan2(camera.position.x - grp.position.x, camera.position.z - grp.position.z);
    let d = want - yaw.current;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    yaw.current += d * Math.min(1, dt * 8);
    bod.rotation.y = yaw.current;
    const time = clock.getElapsedTime();
    const won = b.step === 'victory' && b.winner === player.id;
    const falling = moving && b.anim?.style === 'fall' && b.order[b.current] === player.id;
    anim.current = reduceMotion ? 'still' : pawnAnim(b, player.id, moving, live.current.frozenAt !== null);
    bod.rotation.x = falling && !reduceMotion ? time * 9 : 0;
    if (won && !reduceMotion) bod.rotation.y += Math.sin(time * 1.5) * 0.6;
    bod.position.y = 0;
  });
  return (
    <group ref={g}>
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.5, 0.72, 28]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.5} />
      </mesh>
      <group ref={body} scale={FIG_SCALE}>
        <Avatar3D id={player.avatarId} animRef={anim} seed={player.id.length} />
      </group>
      <object3D ref={anchor} position={[0, 2.25, 0]} />
    </group>
  );
}

const DIE_FACES = (() => { let m: THREE.MeshStandardMaterial[] | null = null; return () => (m ??= makeDieFaces()); })();

/** Dé géant au-dessus du joueur actif : il tournoie puis montre la valeur fixée par le serveur. */
function BoardDie({ live }: { live: MutableRefObject<Live> }) {
  const holder = useRef<THREE.Group>(null);
  const die = useRef<THREE.Mesh>(null);
  const v = useMemo(() => new THREE.Vector3(), []);
  const spin = useMemo(() => new THREE.Vector3(0.7, 1, 0.3).normalize(), []);
  useFrame(({ camera }, dt) => {
    const b = live.current.board, h = holder.current, m = die.current;
    if (!h || !m) return;
    const t = serverTime(live.current);
    const roll = b.roll;
    const until = b.anim ? b.anim.start + 350 : 0;
    const visible = roll !== null && (b.step === 'move' || b.step === 'fork') && t < until && b.choice === null;
    h.visible = visible;
    if (!visible || !roll) return;
    pawnPlace(b, b.order[b.current]!, t, v);
    h.position.set(v.x, v.y + 3.4, v.z);
    h.rotation.y = Math.atan2(camera.position.x - v.x, camera.position.z - v.z);
    const since = t - roll.at;
    const tumble = (b.anim!.start - roll.at) * 0.6;
    if (since < tumble && !reduceMotion) {
      const k = since / tumble;
      m.position.y = Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k) * 1.4;
      m.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(spin, dt * 16 * (1 - k * 0.7)));
      m.scale.setScalar(1.25 + (1 - k) * 0.25);
    } else {
      m.position.y = 0;
      m.quaternion.slerp(dieQuaternion(roll.value, 0), reduceMotion ? 1 : Math.min(1, dt * 10));
      m.scale.setScalar(1.25);
    }
  });
  return (
    <group ref={holder} visible={false}>
      <mesh ref={die} material={DIE_FACES()} castShadow>
        <boxGeometry args={[1.1, 1.1, 1.1]} />
      </mesh>
    </group>
  );
}

/**
 * Caméra 100 % automatique (critère 43) : survol d'ouverture, suivi du joueur
 * actif, dézoom sur les deux chemins d'une bifurcation, plan serré à l'arrivée,
 * tour d'honneur au sommet. Aucune commande de caméra n'est exposée.
 */
function CameraDirector({ live }: { live: MutableRefObject<Live> }) {
  const { camera, size } = useThree();
  const look = useMemo(() => new THREE.Vector3(0, 5, 0), []);
  const goalPos = useMemo(() => new THREE.Vector3(0, 40, 60), []);
  const goalLook = useMemo(() => new THREE.Vector3(), []);
  const p = useMemo(() => new THREE.Vector3(), []);
  const first = useRef(true);
  useFrame(({ clock }, dt) => {
    const b = live.current.board;
    const t = serverTime(live.current);
    const time = reduceMotion ? 0 : clock.getElapsedTime();
    const wide = size.width / size.height < 1.4 ? 1.25 : 1;
    if (b.step === 'intro') {
      const a = time * 0.12 + 0.2;
      goalPos.set(Math.sin(a) * 52 * wide, 36, Math.cos(a) * 52 * wide);
      goalLook.set(0, 5, 0);
    } else if (b.step === 'victory') {
      const a = time * 0.3;
      goalLook.copy(tilePos(BOARD.finish)).add(new THREE.Vector3(0, 1, 0));
      goalPos.set(Math.sin(a) * 11, goalLook.y + 5.5, Math.cos(a) * 11);
    } else if (b.step === 'fork' && b.fork) {
      // Cadre les deux tronçons jusqu'à leur réunion.
      const ids = [b.fork.at, ...b.fork.options[0].tiles, ...b.fork.options[1].tiles];
      const box = new THREE.Box3();
      ids.forEach((id) => box.expandByPoint(tilePos(id)));
      const c = box.getCenter(new THREE.Vector3());
      const radius = box.getSize(new THREE.Vector3()).length() / 2;
      const out = new THREE.Vector3(c.x, 0, c.z);
      if (out.lengthSq() < 1) out.set(0, 0, 1);
      out.normalize();
      const dist = (radius * 1.35 + 6) * wide;
      // Vue plongeante (on voit les chemins même derrière une falaise) ; le panneau
      // de choix occupe la droite de l'écran, on décale donc le cadrage vers la gauche.
      const right = new THREE.Vector3(out.z, 0, -out.x);
      goalLook.copy(c).addScaledVector(right, radius * 0.3);
      goalPos.copy(goalLook).addScaledVector(out, dist * 0.62).add(new THREE.Vector3(0, dist * 1.05, 0));
    } else {
      const active = b.order[b.current]!;
      pawnPlace(b, active, t, p);
      const out = new THREE.Vector3(p.x, 0, p.z);
      if (out.lengthSq() < 1) out.set(0, 0, 1);
      out.normalize();
      // Légèrement en avance sur la marche (sens de la spirale) pour voir la suite du chemin.
      out.applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.25);
      const close = b.step === 'landed' ? 0.72 : 1;
      goalLook.copy(p).add(new THREE.Vector3(0, 1.2, 0));
      goalPos.copy(p).addScaledVector(out, 11.5 * close * wide).add(new THREE.Vector3(0, 7.5 * close, 0));
    }
    const k = first.current || reduceMotion ? 1 : 1 - Math.exp(-dt * (b.step === 'move' ? 3.2 : 2));
    first.current = false;
    camera.position.lerp(goalPos, k);
    look.lerp(goalLook, k);
    camera.lookAt(look);
    // Le décor entre la caméra et le joueur suivi s'efface (sauf survol d'ouverture et bifurcation).
    occlusion.on = b.step !== 'intro' && b.step !== 'fork';
    occlusion.focus.copy(goalLook);
  });
  return null;
}

export function BoardScene({ live, players, colors, anchor }: {
  live: MutableRefObject<Live>; players: PublicPlayer[]; colors: Record<string, string>;
  anchor: (id: string) => (o: THREE.Object3D | null) => void;
}) {
  const b = live.current.board;
  return (
    <>
      <color attach="background" args={['#86d3fb']} />
      <fog attach="fog" args={['#bfe9ff', 70, 170]} />
      <hemisphereLight args={['#e4f6ff', '#d9b46a', 0.95]} />
      <directionalLight position={[30, 45, 25]} intensity={2.2} color="#fff3d6" castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-34} shadow-camera-right={34} shadow-camera-top={34} shadow-camera-bottom={-34} shadow-camera-far={140} shadow-bias={-0.0004} shadow-normalBias={0.06} />
      <CameraDirector live={live} />
      <Island />
      <Tiles fork={b.step === 'fork' ? b.fork : null} />
      {players.filter((p) => b.order.includes(p.id)).map((p) => (
        <Pawn key={p.id} player={p} color={colors[p.id]!} live={live} anchor={anchor(p.id)} />
      ))}
      <BoardDie live={live} />
      <Critters live={live} />
      {b.step === 'intro' && <Fireworks center={[0, 15, 0]} spread={17} size={7} />}
      {b.step === 'victory' && <Fireworks center={[tilePos(BOARD.finish).x, tilePos(BOARD.finish).y + 1, tilePos(BOARD.finish).z]} spread={7} size={2.4} />}
    </>
  );
}
