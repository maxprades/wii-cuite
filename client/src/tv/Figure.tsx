import { getAvatar } from '@wii-cuite/shared';

/**
 * Personnage 3D provisoire (bloc 1) : grosse tête aux couleurs de l'avatar choisi.
 * Les 30 modèles définitifs dans le style Wii arrivent au bloc 4.
 */
export function ProvisionalFigure({ avatarId }: { avatarId: string }) {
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

