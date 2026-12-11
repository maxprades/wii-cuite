/**
 * Catalogue des 30 avatars de Wii Cuite (cahier des charges, section 2.4.1).
 *
 * Bloc 1 : seules les données (identité, famille, couleurs, type de tête) sont
 * utilisées pour des vignettes provisoires. Les modèles 3D modulaires dans le
 * style Wii d'origine arrivent au bloc 4 et réutiliseront ces identifiants.
 */
export type AvatarFamily = 'humain' | 'tete-animal' | 'animal';

export type HeadKind =
  | 'humain' | 'pigeon' | 'grenouille' | 'raton' | 'capybara' | 'canard' | 'mouton'
  | 'chat' | 'hamster' | 'chien' | 'tortue' | 'crabe' | 'requin' | 'poulet' | 'manchot' | 'loutre';

export interface AvatarDef {
  id: string;
  numero: number;
  nom: string;
  famille: AvatarFamily;
  description: string;
  tete: HeadKind;
  /** Couleur de peau, fourrure, plumes ou écailles de la tête. */
  peau: string;
  /** Couleur principale de la tenue. */
  tenue: string;
  /** Couleur d'accent (accessoire, cravate, bandeau…). */
  accent: string;
}

const a = (
  numero: number, id: string, nom: string, famille: AvatarFamily, tete: HeadKind,
  peau: string, tenue: string, accent: string, description: string,
): AvatarDef => ({ numero, id, nom, famille, tete, peau, tenue, accent, description });

export const AVATARS: readonly AvatarDef[] = [
  a(1, 'petit-patron', 'Le Petit Patron', 'humain', 'humain', '#f2c9a0', '#2f3b59', '#c0392b', 'Très grosse tête, petit corps, sourcils autoritaires et costume trop serré.'),
  a(2, 'sportif-dimanche', 'Le Sportif du Dimanche', 'humain', 'humain', '#e8b48a', '#e74c3c', '#f1c40f', 'Bandeau trop large, tenue de sport dépareillée et air excessivement confiant.'),
  a(3, 'diva-camping', 'La Diva du Camping', 'humain', 'humain', '#f5d0b5', '#ff5fa2', '#00c2d1', 'Coiffure volumineuse, grosses lunettes et tenue de vacances beaucoup trop voyante.'),
  a(4, 'grand-timide', 'Le Grand Timide', 'humain', 'humain', '#f0c8a8', '#7f8c8d', '#95a5a6', 'Silhouette longiligne, épaules rentrées et sourire maladroit.'),
  a(5, 'tonton-claquettes', 'Le Tonton en Claquettes', 'humain', 'humain', '#d9a27c', '#3a7d44', '#f4e2b8', 'Bob, chaussettes montantes, claquettes et moustache disproportionnée.'),
  a(6, 'star-meconnue', 'La Star Méconnue', 'humain', 'humain', '#c98b66', '#8e44ad', '#ffd700', 'Lunettes étoilées, petite veste brillante et poses de célébrité sans public.'),
  a(7, 'magicien-sans-talent', 'Le Magicien Sans Talent', 'humain', 'humain', '#f3d3bb', '#1b1b2f', '#d63031', 'Haut-de-forme trop grand, nœud papillon de travers et expression étonnée.'),
  a(8, 'vacancier-perdu', 'Le Vacancier Perdu', 'humain', 'humain', '#ffcfa8', '#ff8c2b', '#2ecc71', 'Chemise à fleurs, short, petite sacoche et air constamment désorienté.'),
  a(9, 'prof-sure-elle', 'La Prof Trop Sûre d’Elle', 'humain', 'humain', '#e9bfa0', '#6c5ce7', '#2d3436', 'Chignon très haut, petites lunettes, grands sourcils et posture professorale.'),
  a(10, 'cadre-demissionnaire', 'Le Cadre Démissionnaire', 'humain', 'humain', '#a86f4c', '#34495e', '#e67e22', 'Cravate desserrée, paupières tombantes et sourire satisfait au mauvais moment.'),

  a(11, 'pigeon-costard', 'Le Pigeon en Costard', 'tete-animal', 'pigeon', '#9aa5b1', '#3d4452', '#7bd389', 'Corps humain stylisé, tête de pigeon, costume trop grand et regard de côté.'),
  a(12, 'humain-grenouille', 'L’Humain Grenouille', 'tete-animal', 'grenouille', '#6ab04c', '#2980b9', '#f6e58d', 'Corps humain en tenue ordinaire, tête de grenouille aux yeux ronds et sourire fixe.'),
  a(13, 'raton-comptable', 'Le Raton Comptable', 'tete-animal', 'raton', '#8d8f94', '#7c5c3b', '#dcdde1', 'Corps humain, tête de raton laveur, lunettes minuscules et gilet trop sérieux.'),
  a(14, 'capybara-stagiaire', 'Le Capybara Stagiaire', 'tete-animal', 'capybara', '#b07d4f', '#dfe6e9', '#0984e3', 'Corps humain, tête de capybara placide et badge de bureau de travers.'),
  a(15, 'canard-notaire', 'Le Canard Notaire', 'tete-animal', 'canard', '#f9e04b', '#2d3436', '#e17055', 'Corps humain, tête de canard, petit nœud papillon et posture solennelle.'),
  a(16, 'mouton-pdg', 'Le Mouton PDG', 'tete-animal', 'mouton', '#f5f1e6', '#1e272e', '#b33939', 'Corps humain, tête de mouton, costume strict et expression impassible.'),
  a(17, 'chat-agent-secret', 'Le Chat Agent Secret', 'tete-animal', 'chat', '#f0932b', '#111111', '#eeeeee', 'Corps humain, tête de chat, petit costume noir et regard soupçonneux.'),
  a(18, 'hamster-videur', 'Le Hamster Videur', 'tete-animal', 'hamster', '#e1a95f', '#222f3e', '#feca57', 'Corps humain trapu, tête de hamster aux grosses joues et bras croisés.'),
  a(19, 'chien-maitre-hotel', 'Le Chien Maître d’Hôtel', 'tete-animal', 'chien', '#c68642', '#ecf0f1', '#8e1b1b', 'Corps humain, tête de chien aux oreilles tombantes et petite veste de serveur.'),
  a(20, 'tortue-pressee', 'La Tortue Pressée', 'tete-animal', 'tortue', '#7fb069', '#e84393', '#fdcb6e', 'Corps humain, tête de tortue, foulard court et posture faussement dynamique.'),

  a(21, 'pigeon-boxeur', 'Le Pigeon Boxeur', 'animal', 'pigeon', '#8395a7', '#8395a7', '#e74c3c', 'Pigeon debout sur deux pattes, poitrine bombée et gants de boxe trop gros.'),
  a(22, 'grenouille-culturiste', 'La Grenouille Culturiste', 'animal', 'grenouille', '#44bd32', '#44bd32', '#e1b12c', 'Grenouille bipède aux petits muscles exagérés, torse fier et jambes courtes.'),
  a(23, 'raton-faux-millionnaire', 'Le Raton Faux Millionnaire', 'animal', 'raton', '#7f8fa6', '#5d3a1a', '#f1c40f', 'Raton bipède, manteau trop long et accessoires manifestement bon marché.'),
  a(24, 'capybara-peignoir', 'Le Capybara en Peignoir', 'animal', 'capybara', '#a47148', '#fab1a0', '#ffffff', 'Capybara debout, peignoir ample, petites pantoufles et regard fatigué.'),
  a(25, 'canard-maitre-nageur', 'Le Canard Maître-Nageur', 'animal', 'canard', '#fdfdfd', '#e84118', '#00a8ff', 'Canard debout, petit sifflet, lunettes relevées et démarche déterminée.'),
  a(26, 'crabe-commercial', 'Le Crabe Commercial', 'animal', 'crabe', '#e55039', '#e55039', '#273c75', 'Crabe anthropomorphe à deux jambes stylisées, pinces comme des mains et cravate.'),
  a(27, 'requin-timide', 'Le Requin Timide', 'animal', 'requin', '#7f9cb5', '#7f9cb5', '#ff9ff3', 'Petit requin bipède aux épaules rentrées, sourire embarrassé et pieds minuscules.'),
  a(28, 'poulet-vigile', 'Le Poulet Vigile', 'animal', 'poulet', '#fffaf0', '#f39c12', '#c0392b', 'Poulet debout, petite veste de sécurité, air sévère et démarche ridicule.'),
  a(29, 'manchot-danseur', 'Le Manchot Danseur', 'animal', 'manchot', '#2f3640', '#2f3640', '#e84393', 'Manchot bipède, petit nœud papillon et mouvements d’attente trop enthousiastes.'),
  a(30, 'loutre-championne', 'La Loutre Championne', 'animal', 'loutre', '#8c5a3c', '#0652dd', '#ffffff', 'Loutre bipède, survêtement beaucoup trop grand et poses de victoire prématurées.'),
];

export const AVATAR_IDS = new Set(AVATARS.map((x) => x.id));

export const FAMILY_LABELS: Record<AvatarFamily, string> = {
  humain: 'Humains',
  'tete-animal': 'Têtes d’animal',
  animal: 'Animaux',
};

export function getAvatar(id: string | null | undefined): AvatarDef | undefined {
  return AVATARS.find((x) => x.id === id);
}
