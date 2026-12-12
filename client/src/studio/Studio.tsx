import { Canvas } from '@react-three/fiber';
import { AVATARS } from '@wii-cuite/shared';
import { Avatar3D, type AvatarAnim } from '../common/avatar3d/Avatar3D.tsx';

/**
 * Atelier des personnages (outil de développement, /studio).
 * - /studio : les 30 personnages côte à côte, avec ?anim=walk|joy|…
 * - /studio?a=<id>&thumb=1 : portrait seul sur fond transparent, utilisé pour
 *   fabriquer les vignettes PNG des téléphones (scripts/thumbs.mjs).
 */
export default function Studio() {
  const q = new URLSearchParams(window.location.search);
  const anim = (q.get('anim') ?? 'idle') as AvatarAnim;
  const one = q.get('a');
  if (one) {
    return (
      <div style={{ width: 256, height: 256 }} id="thumb">
        <Canvas dpr={1} gl={{ preserveDrawingBuffer: true, alpha: true, antialias: true }} camera={{ position: [0.9, 2.1, 4.9], fov: 30 }} onCreated={({ camera }) => camera.lookAt(0, 1.42, 0)}>
          <Lights />
          <group rotation={[0, -0.25, 0]}><Avatar3D id={one} anim={anim === 'idle' ? 'still' : anim} /></group>
        </Canvas>
      </div>
    );
  }
  return (
    <div style={{ width: '100vw', height: '100vh', background: '#9fd8ef' }}>
      <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 7, 21], fov: 38 }} onCreated={({ camera }) => camera.lookAt(0, 3.2, 0)}>
        <Lights />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[60, 60]} /><meshStandardMaterial color="#e9d9a6" /></mesh>
        {AVATARS.map((av, i) => {
          const row = Math.floor(i / 10), col = i % 10;
          return (
            <group key={av.id} position={[(col - 4.5) * 2.4, 0, (row - 1) * -3.2]}>
              <Avatar3D id={av.id} anim={anim} seed={i} />
            </group>
          );
        })}
      </Canvas>
    </div>
  );
}

function Lights() {
  return (
    <>
      <hemisphereLight args={['#ffffff', '#c9b78a', 1.3]} />
      <directionalLight position={[4, 9, 6]} intensity={2.1} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-14} shadow-camera-right={14} shadow-camera-top={10} shadow-camera-bottom={-10} />
    </>
  );
}
