import { getAvatar } from '@wii-cuite/shared';

export type ThumbMood = 'idle' | 'happy' | 'still' | 'sad';

/**
 * Vignette d'avatar : portrait PNG rendu à partir du modèle 3D du personnage
 * (scripts/thumbs.mjs), pour que téléphone et Mac montrent le même personnage
 * sans charger la 3D sur le téléphone. L'humeur anime l'image en CSS.
 */
export function AvatarThumb({ id, size = 64, mood = 'idle', className = '' }: { id: string; size?: number; mood?: ThumbMood; className?: string }) {
  const av = getAvatar(id);
  if (!av) return null;
  return (
    <span className={`avatar-thumb mood-${mood} ${className}`} style={{ width: size, height: size }} role="img" aria-label={av.nom}>
      <img src={`${import.meta.env.BASE_URL}avatars/${av.id}.png`} width={size} height={size} alt="" draggable={false} decoding="async" />
    </span>
  );
}
