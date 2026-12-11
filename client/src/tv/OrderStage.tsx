import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getAvatar, type PublicPlayer, type PublicRoom } from '@wii-cuite/shared';
import { dieQuaternion, makeBark, makeDieFaces, makeGrass, makeSand, makeStone } from './textures.ts';

const COLORS = ['#e8453c', '#2e7de1', '#2fb456', '#f5b400', '#a55eea', '#ff7f50'];
const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Étiquettes HTML ancrées sur la scène 3D : chaque socle déclare un point 3D,
 * projeté à chaque image sur l'écran. Texte net et lisible à distance.
 */
type Anchors = Map<string, { obj: THREE.Object3D | null; el: HTMLDivElement | null }>;
const AnchorCtx = createContext<Anchors>(new Map());

function LabelProjector() {
  const anchors = useContext(AnchorCtx);
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    for (const a of anchors.values()) {
      if (!a.obj || !a.el) continue;
      a.obj.getWorldPosition(v).project(camera);
      const x = (v.x * 0.5 + 0.5) * size.width;
      const y = (-v.y * 0.5 + 0.5) * size.height;
      a.el.style.transform = `translate(-50%, 0) translate(${x}px, ${y}px)`;
      a.el.style.opacity = v.z < 1 ? '1' : '0';
    }
  });
  return null;
}

function Label({ id, children, color }: { id: string; children: ReactNode; color: string }) {
  const anchors = useContext(AnchorCtx);
  return (
    <div className="tag3d" style={{ ['--c' as string]: color }} ref={(el) => {
      const a = anchors.get(id) ?? { obj: null, el: null };
      a.el = el; anchors.set(id, a);
    }}>{children}</div>
  );
}

/** Mise en scène 3D du tirage de l'ordre : chaque joueur sur son socle, son dé au-dessus de la tête. */
export function OrderStage({ room, onNewGame }: { room: PublicRoom; onNewGame: () => void }) {
  const order = room.order!;
  const done = room.phase === 'order-done';
  const byId = new Map(room.players.map((p) => [p.id, p]));
  const pending = order.rollers.filter((id) => order.current[id] === undefined);
  const names = (ids: string[]) => ids.map((id) => byId.get(id)?.name ?? '?').join(', ').replace(/, ([^,]*)$/, ' et $1');
  const tieGroups = order.groups.filter((g) => g.length > 1);

  let sub = 'Lancez le dé sur vos téléphones !';
  if (done) sub = `${byId.get(order.result![0]!)?.name} commence la partie !`;
  else if (order.round > 1) sub = `Égalité ! ${tieGroups.map(names).join(' / ')} relance${pending.length > 1 ? 'nt' : ''}`;
  else if (pending.length && pending.length < order.rollers.length) sub = `On attend ${names(pending)}…`;

  const anchors = useRef<Anchors>(new Map()).current;
  const order0 = room.order!;
  const rankOf = (id: string) => (order0.result ? order0.result.indexOf(id) + 1 : 0);

  return (
    <AnchorCtx.Provider value={anchors}>
    <div className="stage">
      <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 9, 19], fov: 40 }} gl={{ antialias: true }}>
        <AnchorCtx.Provider value={anchors}>
          <Scene room={room} />
          <LabelProjector />
        </AnchorCtx.Provider>
      </Canvas>
      <div className="labels">
        {room.players.map((p, i) => {
          const st = spotStatus(room, p);
          const rank = rankOf(p.id);
          return (
            <Label key={p.id} id={p.id} color={COLORS[i % COLORS.length]!}>
              {rank > 0 && <div className="rank">{rank}</div>}
              <div className="n">{p.name}</div>
              {st.text && <div className={`s ${st.wait ? 'wait' : ''}`}>{st.text}</div>}
              {!st.text && !rank && <div className="s">{getAvatar(p.avatarId)?.nom}</div>}
            </Label>
          );
        })}
      </div>
      <div className="stage-banner">
        <div className="title">{done ? 'Ordre de passage' : 'Qui commence ?'}</div>
        <div className="sub"><span className={order.round > 1 && !done ? 'tie anim' : ''}>{sub}</span></div>
      </div>
      {done && (
        <div className="panel order-panel">
          <h3>Ordre de passage</h3>
          <ol>
            {order.result!.map((id, i) => (
              <li key={id}><span className="r">{i + 1}</span>{byId.get(id)?.name}</li>
            ))}
          </ol>
          <div className="next">
            <span>Le plateau de l’île arrive au bloc 2.</span>
            <button className="btn small" onClick={onNewGame}>Nouvelle partie</button>
          </div>
        </div>
      )}
    </div>
    </AnchorCtx.Provider>
  );
}

function spotStatus(room: PublicRoom, p: PublicPlayer): { text: string; wait: boolean } {
  const o = room.order!;
  if (room.phase === 'order-done') return { text: '', wait: false };
  const awaiting = o.rollers.includes(p.id) && o.current[p.id] === undefined;
  if (awaiting) return { text: p.connected ? 'Doit lancer…' : 'Hors ligne', wait: true };
  const h = o.history.filter((x) => x.playerId === p.id);
  const last = h[h.length - 1];
  if (!last) return { text: '', wait: false };
  const settled = o.groups.some((g) => g.length === 1 && g[0] === p.id);
  return { text: settled ? `A fait ${last.value}` : `A fait ${last.value} · en attente`, wait: false };
}

function Scene({ room }: { room: PublicRoom }) {
  const players = room.players;
  const order = room.order!;
  const n = players.length;
  const spots = useMemo(() => {
    const span = Math.min(Math.PI * 0.75, 0.34 * (n - 1) + 0.0001);
    return players.map((_, i) => {
      const a = n === 1 ? 0 : -span / 2 + (span * i) / (n - 1);
      return new THREE.Vector3(Math.sin(a) * 9, 0, -Math.cos(a) * 9 + 9);
    });
  }, [n]);
  const lastValue = (id: string) => {
    const h = order.history.filter((x) => x.playerId === id);
    return h.length ? h[h.length - 1]! : null;
  };
  const rank = (id: string) => (order.result ? order.result.indexOf(id) + 1 : 0);

  return (
    <>
      <color attach="background" args={['#8fd8ff']} />
      <fog attach="fog" args={['#bfe9ff', 40, 120]} />
      <hemisphereLight args={['#dff4ff', '#e2c27a', 0.9]} />
      <directionalLight position={[12, 20, 10]} intensity={2.1} color="#fff3d6" castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-18} shadow-camera-right={18} shadow-camera-top={18} shadow-camera-bottom={-18} />
      <CameraRig done={room.phase === 'order-done'} />
      <Island />
      {players.map((p, i) => {
        const lv = lastValue(p.id);
        const awaiting = order.rollers.includes(p.id) && order.current[p.id] === undefined && room.phase === 'order';
        return (
          <PlayerSpot key={p.id} player={p} color={COLORS[i % COLORS.length]!} pos={spots[i]!} awaiting={awaiting}
            roll={lv} rollCount={order.history.filter((x) => x.playerId === p.id).length} rank={rank(p.id)}
            settled={order.groups.some((g) => g.length === 1 && g[0] === p.id)} done={room.phase === 'order-done'} />
        );
      })}
    </>
  );
}

function CameraRig({ done }: { done: boolean }) {
  useFrame(({ camera, clock }) => {
    const t = reduceMotion ? 0 : clock.getElapsedTime();
    const target = done ? new THREE.Vector3(Math.sin(t * 0.15) * 2.5, 6.8, 16.5) : new THREE.Vector3(Math.sin(t * 0.12) * 3, 9 + Math.sin(t * 0.2) * 0.4, 19);
    camera.position.lerp(target, 0.03);
    camera.lookAt(0, 2.2, 3);
  });
  return null;
}

function Island() {
  const sand = useMemo(makeSand, []);
  const grass = useMemo(makeGrass, []);
  const sea = useRef<THREE.Mesh>(null);
  const seaGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(260, 260, 56, 56);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const base = useMemo(() => Float32Array.from(seaGeo.attributes.position!.array as Float32Array), [seaGeo]);
  useFrame(({ clock }) => {
    if (reduceMotion) return;
    const t = clock.getElapsedTime();
    const pos = seaGeo.attributes.position!;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3]!, z = base[i * 3 + 2]!;
      pos.setY(i, Math.sin(x * 0.18 + t * 1.1) * 0.18 + Math.cos(z * 0.21 + t * 0.9) * 0.18);
    }
    pos.needsUpdate = true;
    seaGeo.computeVertexNormals();
  });
  const palms = useMemo(() => [[-13, -3, 0.2], [-9, -9, -0.3], [11, -6, 0.4], [14, 1, -0.2], [3, -12, 0.1], [-4, -13, 0.5]] as const, []);
  return (
    <group>
      <mesh ref={sea} geometry={seaGeo} position={[0, -0.6, 0]} receiveShadow>
        <meshStandardMaterial color="#1593d8" roughness={0.25} metalness={0.05} flatShading />
      </mesh>
      {/* lagon clair autour de la plage */}
      <mesh position={[0, -0.45, 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[24, 48]} />
        <meshStandardMaterial color="#4fd1e8" transparent opacity={0.55} />
      </mesh>
      <mesh position={[0, -0.4, 2]} receiveShadow>
        <cylinderGeometry args={[19, 21, 1, 48]} />
        <meshStandardMaterial map={sand} roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.25, 2]} receiveShadow>
        <cylinderGeometry args={[18.2, 19, 0.4, 48]} />
        <meshStandardMaterial map={sand} roughness={0.95} />
      </mesh>
      {/* colline de jungle à l'arrière : annonce l'ascension de l'île */}
      <mesh position={[0, -1, -14]} scale={[1.6, 1, 1]} castShadow receiveShadow>
        <sphereGeometry args={[11, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial map={grass} roughness={0.9} />
      </mesh>
      <mesh position={[6, 7, -22]} castShadow>
        <coneGeometry args={[7, 14, 9]} />
        <meshStandardMaterial color="#7a5c48" flatShading roughness={1} />
      </mesh>
      <mesh position={[6, 13.2, -22]}>
        <coneGeometry args={[2.2, 2, 9]} />
        <meshStandardMaterial color="#ff6a2b" emissive="#ff4500" emissiveIntensity={0.6} flatShading />
      </mesh>
      {palms.map(([x, z, lean], i) => <Palm key={i} position={[x, 0.4, z]} lean={lean} />)}
    </group>
  );
}

function Palm({ position, lean }: { position: [number, number, number]; lean: number }) {
  const bark = useMemo(makeBark, []);
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current && !reduceMotion) ref.current.rotation.z = lean + Math.sin(clock.getElapsedTime() * 0.8 + position[0]) * 0.04;
  });
  return (
    <group ref={ref} position={position} rotation={[0, 0, lean]}>
      {Array.from({ length: 6 }, (_, i) => (
        <mesh key={i} position={[0, 0.55 + i * 1.0, 0]} castShadow>
          <cylinderGeometry args={[0.32 - i * 0.02, 0.38 - i * 0.02, 1.02, 10]} />
          <meshStandardMaterial map={bark} />
        </mesh>
      ))}
      {Array.from({ length: 7 }, (_, i) => (
        <mesh key={`l${i}`} position={[0, 6.2, 0]} rotation={[0, (i / 7) * Math.PI * 2, 0]} castShadow>
          <mesh position={[1.6, -0.35, 0]} rotation={[0, 0, -0.45]} scale={[2.2, 0.12, 0.7]}>
            <sphereGeometry args={[1, 12, 8]} />
            <meshStandardMaterial color={i % 2 ? '#2f9e44' : '#3dbb5a'} flatShading />
          </mesh>
        </mesh>
      ))}
      <mesh position={[0.2, 5.9, 0.3]}><sphereGeometry args={[0.3, 10, 8]} /><meshStandardMaterial color="#6b4423" /></mesh>
      <mesh position={[-0.25, 5.85, 0.1]}><sphereGeometry args={[0.3, 10, 8]} /><meshStandardMaterial color="#6b4423" /></mesh>
    </group>
  );
}

interface SpotProps {
  player: PublicPlayer; color: string; pos: THREE.Vector3; awaiting: boolean; settled: boolean; done: boolean;
  roll: { value: number; round: number } | null; rollCount: number; rank: number;
}

function Anchor({ id }: { id: string }) {
  const anchors = useContext(AnchorCtx);
  return <object3D position={[0, 0.5, 1.45]} ref={(o) => { const a = anchors.get(id) ?? { obj: null, el: null }; a.obj = o; anchors.set(id, a); }} />;
}

function PlayerSpot({ player, pos, awaiting, roll, rollCount, rank, done, color }: SpotProps) {
  const stone = useMemo(makeStone, []);
  const figure = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = figure.current;
    if (!g || reduceMotion) return;
    const t = clock.getElapsedTime() + pos.x;
    if (done && rank === 1) { g.position.y = 1.2 + Math.abs(Math.sin(t * 4)) * 0.9; g.rotation.y = Math.sin(t * 2) * 0.4; }
    else if (done) { g.position.y = 1.2 + Math.abs(Math.sin(t * 2.5)) * 0.25 * (1 / rank); g.rotation.y = 0; }
    else { g.position.y = 1.2 + Math.sin(t * 2) * 0.06; g.rotation.y = Math.sin(t * 0.9) * 0.25; }
  });
  return (
    <group position={pos}>
      <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.35, 1.55, 1.1, 20]} />
        <meshStandardMaterial map={stone} roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.12, 0]} receiveShadow>
        <cylinderGeometry args={[1.38, 1.38, 0.06, 20]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <group ref={figure} position={[0, 1.2, 0]}>
        <ProvisionalFigure avatarId={player.avatarId} />
      </group>
      <Die value={roll?.value ?? null} rollCount={rollCount} awaiting={awaiting} visible={!done || true} />
      <Anchor id={player.id} />
    </group>
  );
}

/**
 * Personnage 3D provisoire (bloc 1) : grosse tête aux couleurs de l'avatar choisi.
 * Les 30 modèles définitifs dans le style Wii arrivent au bloc 4.
 */
function ProvisionalFigure({ avatarId }: { avatarId: string }) {
  const av = getAvatar(avatarId)!;
  const isAnimal = av.famille === 'animal';
  const limb = isAnimal ? av.peau : av.tete === 'humain' ? av.peau : '#f2c9a0';
  const beak = ['pigeon', 'canard', 'poulet', 'manchot'].includes(av.tete);
  const ears = ['chat', 'raton', 'hamster', 'loutre', 'capybara'].includes(av.tete);
  return (
    <group>
      {/* jambes */}
      <mesh position={[-0.22, 0.25, 0]} castShadow><capsuleGeometry args={[0.13, 0.3, 4, 8]} /><meshStandardMaterial color={isAnimal ? av.peau : '#2d3436'} /></mesh>
      <mesh position={[0.22, 0.25, 0]} castShadow><capsuleGeometry args={[0.13, 0.3, 4, 8]} /><meshStandardMaterial color={isAnimal ? av.peau : '#2d3436'} /></mesh>
      {/* corps */}
      <mesh position={[0, 0.85, 0]} castShadow><capsuleGeometry args={[0.38, 0.45, 6, 14]} /><meshStandardMaterial color={av.tenue} roughness={0.7} /></mesh>
      <mesh position={[0, 1.05, 0.33]}><boxGeometry args={[0.16, 0.36, 0.05]} /><meshStandardMaterial color={av.accent} /></mesh>
      {/* bras */}
      <mesh position={[-0.5, 0.85, 0]} rotation={[0, 0, 0.35]} castShadow><capsuleGeometry args={[0.1, 0.35, 4, 8]} /><meshStandardMaterial color={av.tenue} /></mesh>
      <mesh position={[0.5, 0.85, 0]} rotation={[0, 0, -0.35]} castShadow><capsuleGeometry args={[0.1, 0.35, 4, 8]} /><meshStandardMaterial color={av.tenue} /></mesh>
      <mesh position={[-0.62, 0.58, 0]}><sphereGeometry args={[0.13, 10, 8]} /><meshStandardMaterial color={limb} /></mesh>
      <mesh position={[0.62, 0.58, 0]}><sphereGeometry args={[0.13, 10, 8]} /><meshStandardMaterial color={limb} /></mesh>
      {/* tête : très grosse, style console */}
      <group position={[0, 1.85, 0]}>
        <mesh castShadow><sphereGeometry args={[0.68, 28, 20]} /><meshStandardMaterial color={av.peau} roughness={0.6} /></mesh>
        {[-0.24, 0.24].map((x) => (
          <group key={x} position={[x, 0.08, 0.58]}>
            <mesh scale={[1, 1.25, 0.6]}><sphereGeometry args={[0.15, 14, 10]} /><meshStandardMaterial color="#ffffff" /></mesh>
            <mesh position={[0, 0, 0.08]}><sphereGeometry args={[0.075, 10, 8]} /><meshStandardMaterial color="#1d2433" /></mesh>
          </group>
        ))}
        {beak && <mesh position={[0, -0.12, 0.68]} rotation={[Math.PI / 2, 0, 0]}><coneGeometry args={[0.14, 0.32, 10]} /><meshStandardMaterial color="#ff9f1a" /></mesh>}
        {!beak && <mesh position={[0, -0.27, 0.6]} rotation={[0, 0, Math.PI]}><torusGeometry args={[0.13, 0.03, 6, 12, Math.PI]} /><meshStandardMaterial color="#1d2433" /></mesh>}
        {ears && [-0.42, 0.42].map((x) => <mesh key={x} position={[x, 0.55, 0]}><sphereGeometry args={[0.17, 10, 8]} /><meshStandardMaterial color={av.peau} /></mesh>)}
        {av.tete === 'grenouille' && [-0.28, 0.28].map((x) => <mesh key={x} position={[x, 0.55, 0.25]}><sphereGeometry args={[0.2, 12, 10]} /><meshStandardMaterial color={av.peau} /></mesh>)}
        {av.tete === 'humain' && <mesh position={[0, 0.38, -0.05]} scale={[1, 0.55, 1]}><sphereGeometry args={[0.66, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#4a3426" /></mesh>}
      </group>
    </group>
  );
}

const DIE_FACES = (() => { let m: THREE.MeshStandardMaterial[] | null = null; return () => (m ??= makeDieFaces()); })();

function Die({ value, rollCount, awaiting }: { value: number | null; rollCount: number; awaiting: boolean; visible: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  // Un lancer déjà connu au chargement (Mac rechargé) n'est pas rejoué : seul un nouveau lancer anime.
  const anim = useRef<{ start: number; seen: number; yaw: number; axis: THREE.Vector3 }>({ start: -10, seen: rollCount, yaw: 0, axis: new THREE.Vector3(1, 0.4, 0.2).normalize() });
  useEffect(() => {
    if (rollCount > anim.current.seen) {
      anim.current = { start: performance.now() / 1000, seen: rollCount, yaw: (Math.random() - 0.5) * 0.8, axis: new THREE.Vector3(Math.random(), Math.random(), Math.random()).normalize() };
    }
  }, [rollCount]);
  useFrame(({ clock }, dt) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.getElapsedTime();
    const since = performance.now() / 1000 - anim.current.start;
    const ROLL = reduceMotion ? 0 : 1.3;
    if (awaiting && value === null) {
      m.position.y = 4.6 + Math.sin(t * 2.4) * 0.18;
      m.rotation.x += dt * 0.9; m.rotation.y += dt * 1.3;
      m.scale.setScalar(1);
    } else if (awaiting) {
      // Nouvelle manche d'égalité : le dé reprend son attente en flottant.
      m.position.y = 4.6 + Math.sin(t * 2.4) * 0.18;
      m.rotation.x += dt * 0.9; m.rotation.y += dt * 1.3;
    } else if (value !== null && since < ROLL) {
      const k = since / ROLL;
      m.position.y = 4.4 + Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k) * 2.2;
      m.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(anim.current.axis, dt * 18 * (1 - k)));
      m.scale.setScalar(1 + (1 - k) * 0.2);
    } else if (value !== null) {
      const k = 1 - Math.exp(-dt * 9);
      const target = dieQuaternion(value, anim.current.yaw);
      if (since > ROLL + 1.2) { m.quaternion.copy(target); m.position.y = 4.5; }
      else { m.position.y += (4.5 - m.position.y) * k; m.quaternion.slerp(target, k); }
      m.scale.setScalar(1);
    } else {
      m.scale.setScalar(0);
    }
  });
  return (
    <mesh ref={ref} position={[0, 4.4, 0]} material={DIE_FACES()} castShadow>
      <boxGeometry args={[1.1, 1.1, 1.1]} />
    </mesh>
  );
}
