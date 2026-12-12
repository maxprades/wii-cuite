import * as THREE from 'three';
import type { ReactNode, Ref } from 'react';

/**
 * Pièces géométriques partagées par les 30 personnages : une seule géométrie
 * par forme et un seul matériau par couleur, quels que soient les joueurs.
 */
export const GEO = {
  sphere: new THREE.SphereGeometry(1, 22, 16),
  hemi: new THREE.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 18),
  cone: new THREE.ConeGeometry(1, 1, 16),
  box: new THREE.BoxGeometry(1, 1, 1),
  torus: new THREE.TorusGeometry(1, 0.12, 8, 28),
  halfTorus: new THREE.TorusGeometry(1, 0.16, 6, 16, Math.PI),
  star: (() => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.45 : 1;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: false });
    g.translate(0, 0, -0.12);
    return g;
  })(),
};

const MATS = new Map<string, THREE.MeshStandardMaterial>();
/** Matériau partagé : « shiny » pour les accessoires brillants (or, lunettes). */
export function mat(color: string, kind: 'mat' | 'shiny' | 'glow' = 'mat'): THREE.MeshStandardMaterial {
  const key = `${color}|${kind}`;
  let m = MATS.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: kind === 'shiny' ? 0.25 : 0.62,
      metalness: kind === 'shiny' ? 0.55 : 0.02,
      emissive: kind === 'glow' ? new THREE.Color(color) : new THREE.Color('#000000'),
      emissiveIntensity: kind === 'glow' ? 0.35 : 0,
    });
    MATS.set(key, m);
  }
  return m;
}

export type V3 = [number, number, number];
type S = number | V3;
const sc = (s: S): V3 => (typeof s === 'number' ? [s, s, s] : s);

interface P {
  p?: V3; s?: S; r?: V3; c: string; k?: 'mat' | 'shiny' | 'glow'; shadow?: boolean; mref?: Ref<THREE.Mesh>;
}
function make(geo: THREE.BufferGeometry) {
  return function Part({ p = [0, 0, 0], s = 1, r, c, k, shadow, mref }: P) {
    return <mesh ref={mref} geometry={geo} material={mat(c, k)} position={p} scale={sc(s)} rotation={r} castShadow={shadow} />;
  };
}
export const Sph = make(GEO.sphere);
export const Hemi = make(GEO.hemi);
export const Cyl = make(GEO.cyl);
export const Cone = make(GEO.cone);
export const Box = make(GEO.box);
export const Ring = make(GEO.torus);
export const Arc = make(GEO.halfTorus);
export const Star = make(GEO.star);

export function G({ p, r, s, children, gref }: { p?: V3; r?: V3; s?: S; children: ReactNode; gref?: Ref<THREE.Group> }) {
  return <group ref={gref} position={p} rotation={r} scale={s === undefined ? undefined : sc(s)}>{children}</group>;
}

/** Couleur légèrement assombrie ou éclaircie (ombre des sourcils, ventre clair…). */
export function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  if (k < 0) c.lerp(new THREE.Color('#000000'), -k); else c.lerp(new THREE.Color('#ffffff'), k);
  return `#${c.getHexString()}`;
}
