import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BOARD, TIERS, type Tile, type TileKind } from '@wii-cuite/shared';
import { makePlanks, makeTileSide, makeTileTop } from './boardTextures.ts';
import { makeStone } from '../textures.ts';
import { reduceMotion } from './Island.tsx';
import { STAIR_STYLE, SandTower, StairPillarMat } from './Passages.tsx';

export const TILE_R = 0.9;
const TILE_H = 0.5;
export const PATH_COLORS = ['#2e7de1', '#ff7b22'] as const;

/** Hauteur de la terrasse sous une case (pour les piliers d'escalier). */
function groundBelow(t: Tile) {
  let y = -0.7;
  for (const tier of TIERS) if (tier.y < t.pos[1] - 0.1) y = tier.y;
  return y;
}

function TileMesh({ tile, top, side }: { tile: Tile; top: THREE.Material; side: THREE.Material }) {
  const [x, y, z] = tile.pos;
  const below = groundBelow(tile);
  const big = tile.kind === 'arrivee' || tile.kind === 'depart';
  const r = big ? TILE_R * 1.35 : TILE_R;
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, -TILE_H / 2, 0]} material={[side, top, side]} castShadow receiveShadow>
        <cylinderGeometry args={[r, r * 1.06, TILE_H, 28]} />
      </mesh>
      {tile.deck === 'escalier' && STAIR_STYLE.get(tile.id) === 'lave' && (
        // Coulée de lave : la case repose sur un gros caillou.
        <mesh position={[0, (below - y) / 2 - TILE_H / 2 - 0.1, 0]} rotation={[0.15, tile.id, 0.1]} scale={[1.05, (y - below) / 2 + 0.05, 1.05]} castShadow receiveShadow>
          <dodecahedronGeometry args={[1, 0]} />
          <StairPillarMat style="lave" />
        </mesh>
      )}
      {tile.deck === 'escalier' && STAIR_STYLE.get(tile.id) === 'sable' && (
        <group position={[0, -TILE_H, 0]} rotation={[0, Math.atan2(x, z), 0]}>
          <SandTower height={y - TILE_H - below} flag={tile.id % 2 ? '#ff4d6d' : '#2e7de1'} />
        </group>
      )}
      {tile.deck === 'escalier' && STAIR_STYLE.get(tile.id) !== 'lave' && STAIR_STYLE.get(tile.id) !== 'sable' && (
        // Pilier sous la case : rond pour la pierre, poteau carré pour l'échafaudage de bois.
        <mesh position={[0, (below - y) / 2 - TILE_H / 2, 0]} rotation={[0, Math.atan2(x, z), 0]} castShadow receiveShadow>
          {STAIR_STYLE.has(tile.id) && STAIR_STYLE.get(tile.id) !== 'bois' ? <cylinderGeometry args={[0.95, 1.0, y - below, 28]} /> : <boxGeometry args={[1.9, y - below, 1.9]} />}
          {STAIR_STYLE.has(tile.id) ? <StairPillarMat style={STAIR_STYLE.get(tile.id)!} /> : <StoneMat />}
        </mesh>
      )}
      {(tile.deck === 'ponton' || tile.deck === 'pont') && <Posts deck={tile.deck} y={y} />}
    </group>
  );
}

let stoneTex: THREE.Texture | null = null;
function StoneMat() {
  stoneTex ??= makeStone();
  return <meshStandardMaterial map={stoneTex} roughness={0.95} />;
}

/** Pieux du ponton (jusqu'au fond de l'eau) ou poteaux du pont de corde. */
function Posts({ deck, y }: { deck: 'ponton' | 'pont'; y: number }) {
  const len = deck === 'ponton' ? y + 2.2 : 1.6;
  const dy = deck === 'ponton' ? -len / 2 - 0.1 : 0.55;
  return (
    <>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 1.05, dy, 0]} castShadow>
          <cylinderGeometry args={[0.12, 0.14, len, 6]} />
          <meshStandardMaterial color="#6e4a2a" />
        </mesh>
      ))}
    </>
  );
}

/** Liaisons entre cases : pas japonais sur le sol, planches sur ponton et pont. */
function Links({ planks }: { planks: THREE.Texture }) {
  const links = useMemo(() => {
    const out: { a: Tile; b: Tile }[] = [];
    for (const a of BOARD.tiles) for (const n of a.next) out.push({ a, b: BOARD.tiles[n]! });
    return out;
  }, []);
  return (
    <>
      {links.map(({ a, b }) => {
        const A = new THREE.Vector3(...a.pos), B = new THREE.Vector3(...b.pos);
        const wooden = (a.deck === 'ponton' || a.deck === 'pont') && (b.deck === 'ponton' || b.deck === 'pont');
        const halfWood = (a.deck === 'ponton') !== (b.deck === 'ponton') && (a.deck === 'ponton' || b.deck === 'ponton');
        if (wooden || halfWood) {
          const mid = A.clone().add(B).multiplyScalar(0.5);
          const len = A.distanceTo(B);
          const yaw = Math.atan2(B.x - A.x, B.z - A.z);
          const pitch = Math.atan2(B.y - A.y, Math.hypot(B.x - A.x, B.z - A.z));
          const rope = a.deck === 'pont' || b.deck === 'pont';
          return (
            <group key={`${a.id}-${b.id}`} position={[mid.x, mid.y - 0.42, mid.z]} rotation={[0, yaw, 0]}>
              <mesh rotation={[-pitch, 0, 0]} castShadow receiveShadow>
                <boxGeometry args={[1.5, 0.14, len]} />
                <meshStandardMaterial map={planks} />
              </mesh>
              {rope && [-1, 1].map((s) => (
                <mesh key={s} position={[s * 1.05, 1.05, 0]} rotation={[Math.PI / 2 - pitch, 0, 0]}>
                  <cylinderGeometry args={[0.04, 0.04, len, 5]} />
                  <meshStandardMaterial color="#d9b77a" />
                </mesh>
              ))}
            </group>
          );
        }
        return [1 / 3, 2 / 3].map((f) => {
          const p = A.clone().lerp(B, f);
          return (
            <mesh key={`${a.id}-${b.id}-${f}`} position={[p.x, p.y - 0.36, p.z]} receiveShadow>
              <cylinderGeometry args={[0.28, 0.32, 0.18, 10]} />
              <meshStandardMaterial color="#efe6d2" roughness={1} />
            </mesh>
          );
        });
      })}
    </>
  );
}

export function Tiles({ fork }: { fork: { at: number; options: { tiles: number[] }[] } | null }) {
  const mats = useMemo(() => {
    const side = new THREE.MeshStandardMaterial({ map: makeTileSide(), roughness: 0.9 });
    const tops = {} as Record<TileKind, THREE.MeshStandardMaterial>;
    for (const k of ['depart', 'normal', 'minijeu', 'piege', 'defi', 'hasard', 'attribution', 'autoroute', 'arrivee'] as TileKind[]) {
      tops[k] = new THREE.MeshStandardMaterial({ map: makeTileTop(k), roughness: 0.45 });
    }
    return { side, tops };
  }, []);
  const planks = useMemo(makePlanks, []);
  return (
    <group>
      {BOARD.tiles.map((t) => <TileMesh key={t.id} tile={t} top={mats.tops[t.kind]} side={mats.side} />)}
      <Links planks={planks} />
      {fork && fork.options.map((o, i) => <PathHighlight key={`${fork.at}-${i}`} tiles={o.tiles} color={PATH_COLORS[i]!} />)}
    </group>
  );
}

/** Pendant une bifurcation : anneaux colorés et pulsants sur chaque case du chemin. */
function PathHighlight({ tiles, color }: { tiles: number[]; color: string }) {
  const ring = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    ring.current?.children.forEach((c, i) => {
      const k = reduceMotion ? 0 : Math.sin(t * 4 - i * 0.6);
      c.position.y = tilePos(tiles[i]!).y + 0.14 + k * 0.08;
      c.scale.setScalar(1 + k * 0.05);
    });
  });
  return (
    <group ref={ring}>
      {tiles.map((id) => {
        const p = tilePos(id);
        return (
          <mesh key={id} position={[p.x, p.y + 0.14, p.z]} rotation={[-Math.PI / 2, 0, 0]}>
            <torusGeometry args={[TILE_R + 0.1, 0.2, 8, 32]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.1} />
          </mesh>
        );
      })}
    </group>
  );
}

const tmp = BOARD.tiles.map((t) => new THREE.Vector3(...t.pos));
export const tilePos = (id: number) => tmp[id]!;
