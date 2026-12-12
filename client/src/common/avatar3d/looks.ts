import type { HeadKind } from '@wii-cuite/shared';

/**
 * Apparence modulaire des 30 personnages (cahier des charges 2.4 et 2.4.1).
 * Chaque avatar est assemblé à partir de pièces communes : silhouette, tête,
 * coiffure, yeux, sourcils, bouche, haut, bas, chaussures et accessoires.
 * Les formes sont simples et arrondies, dans l'esprit des consoles familiales
 * de salon, sans reprendre de personnage existant.
 */
export type Build = 'normal' | 'petit' | 'grand' | 'trapu' | 'rond' | 'muscle' | 'menu';
export type Hair = 'court' | 'raie' | 'chignon' | 'volume' | 'meche' | 'boucle' | 'degarni';
export type Brows = 'normal' | 'autorite' | 'haut' | 'triste' | 'epais' | 'aucun';
export type Eyes = 'normal' | 'rond' | 'mi-clos' | 'cote' | 'petit';
export type Mouth = 'sourire' | 'fixe' | 'gene' | 'satisfait' | 'etonne' | 'serieux';
export type Top = 'costume' | 'sport' | 'chemise' | 'veste' | 'gilet' | 'peignoir' | 'survet' | 'pull' | 'manteau' | 'nu' | 'brillant';
export type Shoes = 'chaussure' | 'claquette' | 'pantoufle' | 'basket' | 'patte' | 'palme';
export type Idle = 'calme' | 'timide' | 'fier' | 'danse' | 'bras-croises' | 'pose' | 'sautille' | 'regard';
export type Acc =
  | 'cravate' | 'cravate-lache' | 'noeud' | 'noeud-travers' | 'bandeau' | 'lunettes-soleil' | 'lunettes-etoile'
  | 'petites-lunettes' | 'haut-de-forme' | 'bob' | 'badge' | 'sacoche' | 'sifflet' | 'gants-boxe' | 'foulard'
  | 'chaine' | 'gilet-secu' | 'chaussettes' | 'fleurs' | 'lunettes-nage' | 'pochette' | 'serviette' | 'carapace'
  | 'ventre-clair' | 'bandes' | 'ceinture' | 'medaille' | 'oreillette' | 'pinces' | 'calculette';

export interface Look {
  build: Build;
  head: HeadKind;
  /** Taille relative de la tête : les personnages ont tous une grosse tête. */
  headScale: number;
  skin: string;
  /** Mains, pattes ou pinces. */
  hand: string;
  hair?: { style: Hair; color: string };
  brows: Brows;
  eyes: Eyes;
  mouth: Mouth;
  moustache?: string;
  top: Top;
  topColor: string;
  /** Deuxième couleur du haut (chemise sous la veste, bandes…). */
  top2: string;
  /** Couleur du pantalon ou du short ; « null » = jambes nues de la couleur du corps. */
  legs: string | null;
  shorts: boolean;
  shoes: Shoes;
  shoeColor: string;
  accent: string;
  acc: Acc[];
  idle: Idle;
}

const L = (l: Partial<Look> & Pick<Look, 'head' | 'skin' | 'top' | 'topColor' | 'accent'>): Look => ({
  build: 'normal', headScale: 1, hand: l.skin, brows: 'normal', eyes: 'normal', mouth: 'sourire',
  top2: '#ffffff', legs: '#2d3436', shorts: false, shoes: 'chaussure', shoeColor: '#2b2b2b', acc: [], idle: 'calme',
  ...l,
});

export const LOOKS: Record<string, Look> = {
  // ——— Humains ———
  'petit-patron': L({ build: 'petit', headScale: 1.28, head: 'humain', skin: '#f2c9a0', hair: { style: 'raie', color: '#2c2118' }, brows: 'autorite', mouth: 'serieux', top: 'costume', topColor: '#2f3b59', accent: '#c0392b', legs: '#2f3b59', acc: ['cravate'], idle: 'fier' }),
  'sportif-dimanche': L({ head: 'humain', skin: '#e8b48a', hair: { style: 'court', color: '#6b4226' }, brows: 'haut', mouth: 'satisfait', top: 'sport', topColor: '#e74c3c', top2: '#2e86de', accent: '#f1c40f', legs: '#2e86de', shorts: true, shoes: 'basket', shoeColor: '#ffffff', acc: ['bandeau', 'chaussettes'], idle: 'sautille' }),
  'diva-camping': L({ head: 'humain', skin: '#f5d0b5', hair: { style: 'volume', color: '#8a3b12' }, mouth: 'sourire', top: 'chemise', topColor: '#ff5fa2', top2: '#ffe066', accent: '#00c2d1', legs: '#ffe066', shorts: true, shoes: 'claquette', shoeColor: '#00c2d1', acc: ['lunettes-soleil', 'fleurs'], idle: 'pose' }),
  'grand-timide': L({ build: 'grand', head: 'humain', skin: '#f0c8a8', hair: { style: 'meche', color: '#7a5230' }, brows: 'triste', mouth: 'gene', top: 'pull', topColor: '#7f8c8d', accent: '#95a5a6', legs: '#3d4a5c', shoes: 'basket', shoeColor: '#bdc3c7', idle: 'timide' }),
  'tonton-claquettes': L({ build: 'rond', head: 'humain', skin: '#d9a27c', brows: 'epais', mouth: 'satisfait', moustache: '#3b2a1d', top: 'chemise', topColor: '#3a7d44', top2: '#f4e2b8', accent: '#f4e2b8', legs: '#c8b48a', shorts: true, shoes: 'claquette', shoeColor: '#1e1e1e', acc: ['bob', 'chaussettes'], idle: 'calme' }),
  'star-meconnue': L({ head: 'humain', skin: '#c98b66', hair: { style: 'boucle', color: '#f6d365' }, mouth: 'sourire', top: 'brillant', topColor: '#8e44ad', top2: '#1e1e2a', accent: '#ffd700', legs: '#1e1e2a', shoes: 'chaussure', shoeColor: '#ffd700', acc: ['lunettes-etoile'], idle: 'pose' }),
  'magicien-sans-talent': L({ head: 'humain', skin: '#f3d3bb', hair: { style: 'court', color: '#3b3b3b' }, brows: 'haut', eyes: 'rond', mouth: 'etonne', top: 'costume', topColor: '#1b1b2f', top2: '#ffffff', accent: '#d63031', legs: '#1b1b2f', acc: ['haut-de-forme', 'noeud-travers'], idle: 'regard' }),
  'vacancier-perdu': L({ head: 'humain', skin: '#ffcfa8', hair: { style: 'court', color: '#d9a441' }, brows: 'triste', eyes: 'cote', mouth: 'gene', top: 'chemise', topColor: '#ff8c2b', top2: '#ff8c2b', accent: '#2ecc71', legs: '#e9d8a6', shorts: true, shoes: 'basket', shoeColor: '#ffffff', acc: ['fleurs', 'sacoche'], idle: 'regard' }),
  'prof-sure-elle': L({ head: 'humain', skin: '#e9bfa0', hair: { style: 'chignon', color: '#4a2c1d' }, brows: 'epais', mouth: 'serieux', top: 'veste', topColor: '#6c5ce7', top2: '#ffffff', accent: '#2d3436', legs: '#2d3436', acc: ['petites-lunettes'], idle: 'fier' }),
  'cadre-demissionnaire': L({ head: 'humain', skin: '#a86f4c', hair: { style: 'degarni', color: '#2a2a2a' }, eyes: 'mi-clos', mouth: 'satisfait', top: 'costume', topColor: '#34495e', top2: '#ffffff', accent: '#e67e22', legs: '#34495e', acc: ['cravate-lache'], idle: 'calme' }),

  // ——— Humains à tête d'animal ———
  'pigeon-costard': L({ build: 'menu', head: 'pigeon', skin: '#9aa5b1', hand: '#f2c9a0', eyes: 'cote', top: 'costume', topColor: '#3d4452', top2: '#ffffff', accent: '#7bd389', legs: '#3d4452', acc: ['cravate', 'pochette'], idle: 'regard' }),
  'humain-grenouille': L({ head: 'grenouille', skin: '#6ab04c', hand: '#e7b98f', mouth: 'fixe', eyes: 'rond', top: 'chemise', topColor: '#2980b9', top2: '#2980b9', accent: '#f6e58d', legs: '#d1c7a3', shoes: 'basket', shoeColor: '#f6e58d', idle: 'calme' }),
  'raton-comptable': L({ head: 'raton', skin: '#8d8f94', hand: '#f0c8a8', mouth: 'serieux', top: 'gilet', topColor: '#7c5c3b', top2: '#ffffff', accent: '#dcdde1', legs: '#4b4b4b', acc: ['petites-lunettes', 'calculette'], idle: 'calme' }),
  'capybara-stagiaire': L({ head: 'capybara', skin: '#b07d4f', hand: '#e7b98f', eyes: 'mi-clos', mouth: 'fixe', top: 'chemise', topColor: '#dfe6e9', top2: '#dfe6e9', accent: '#0984e3', legs: '#2d3436', acc: ['badge'], idle: 'calme' }),
  'canard-notaire': L({ head: 'canard', skin: '#f9e04b', hand: '#f2c9a0', mouth: 'serieux', top: 'costume', topColor: '#2d3436', top2: '#ffffff', accent: '#e17055', legs: '#2d3436', acc: ['noeud'], idle: 'fier' }),
  'mouton-pdg': L({ head: 'mouton', skin: '#f5f1e6', hand: '#e9bfa0', mouth: 'serieux', eyes: 'mi-clos', top: 'costume', topColor: '#1e272e', top2: '#ffffff', accent: '#b33939', legs: '#1e272e', acc: ['cravate'], idle: 'fier' }),
  'chat-agent-secret': L({ head: 'chat', skin: '#f0932b', hand: '#f2c9a0', eyes: 'cote', mouth: 'serieux', top: 'costume', topColor: '#111111', top2: '#eeeeee', accent: '#eeeeee', legs: '#111111', acc: ['cravate', 'oreillette'], idle: 'regard' }),
  'hamster-videur': L({ build: 'trapu', head: 'hamster', skin: '#e1a95f', hand: '#e7b98f', brows: 'autorite', mouth: 'serieux', top: 'pull', topColor: '#222f3e', accent: '#feca57', legs: '#222f3e', acc: ['oreillette', 'badge'], idle: 'bras-croises' }),
  'chien-maitre-hotel': L({ head: 'chien', skin: '#c68642', hand: '#f0c8a8', top: 'veste', topColor: '#ecf0f1', top2: '#ffffff', accent: '#8e1b1b', legs: '#1e1e1e', acc: ['noeud', 'serviette'], idle: 'fier' }),
  'tortue-pressee': L({ head: 'tortue', skin: '#7fb069', hand: '#e7b98f', brows: 'haut', top: 'pull', topColor: '#e84393', accent: '#fdcb6e', legs: '#2d3436', shoes: 'basket', shoeColor: '#fdcb6e', acc: ['foulard', 'carapace'], idle: 'sautille' }),

  // ——— Animaux humanoïdes ———
  'pigeon-boxeur': L({ build: 'muscle', head: 'pigeon', skin: '#8395a7', brows: 'autorite', mouth: 'serieux', top: 'nu', topColor: '#8395a7', top2: '#b8c4d1', accent: '#e74c3c', legs: '#e74c3c', shorts: true, shoes: 'patte', shoeColor: '#e17055', acc: ['gants-boxe', 'ventre-clair'], idle: 'sautille' }),
  'grenouille-culturiste': L({ build: 'muscle', head: 'grenouille', skin: '#44bd32', mouth: 'satisfait', top: 'nu', topColor: '#44bd32', top2: '#c4e86b', accent: '#e1b12c', legs: null, shoes: 'patte', shoeColor: '#44bd32', acc: ['ceinture', 'ventre-clair'], idle: 'fier' }),
  'raton-faux-millionnaire': L({ head: 'raton', skin: '#7f8fa6', mouth: 'satisfait', top: 'manteau', topColor: '#5d3a1a', top2: '#c7a76c', accent: '#f1c40f', legs: '#3a2a1a', shoes: 'chaussure', shoeColor: '#f1c40f', acc: ['chaine', 'lunettes-soleil'], idle: 'pose' }),
  'capybara-peignoir': L({ build: 'rond', head: 'capybara', skin: '#a47148', eyes: 'mi-clos', mouth: 'fixe', top: 'peignoir', topColor: '#fab1a0', accent: '#ffffff', legs: null, shoes: 'pantoufle', shoeColor: '#ffffff', idle: 'calme' }),
  'canard-maitre-nageur': L({ head: 'canard', skin: '#fdfdfd', brows: 'autorite', mouth: 'serieux', top: 'nu', topColor: '#fdfdfd', accent: '#00a8ff', legs: '#e84118', shorts: true, shoes: 'palme', shoeColor: '#ff9f1a', acc: ['sifflet', 'lunettes-nage'], idle: 'regard' }),
  'crabe-commercial': L({ build: 'trapu', head: 'crabe', skin: '#e55039', mouth: 'sourire', top: 'nu', topColor: '#e55039', top2: '#f8c291', accent: '#273c75', legs: null, shoes: 'patte', shoeColor: '#c0392b', acc: ['cravate', 'pinces', 'ventre-clair'], idle: 'sautille' }),
  'requin-timide': L({ build: 'petit', head: 'requin', skin: '#7f9cb5', brows: 'triste', mouth: 'gene', top: 'nu', topColor: '#7f9cb5', top2: '#eef3f7', accent: '#ff9ff3', legs: null, shoes: 'patte', shoeColor: '#7f9cb5', acc: ['ventre-clair'], idle: 'timide' }),
  'poulet-vigile': L({ head: 'poulet', skin: '#fffaf0', brows: 'autorite', mouth: 'serieux', top: 'gilet', topColor: '#f39c12', top2: '#fffaf0', accent: '#c0392b', legs: null, shoes: 'patte', shoeColor: '#f6b93b', acc: ['gilet-secu', 'oreillette'], idle: 'regard' }),
  'manchot-danseur': L({ build: 'rond', head: 'manchot', skin: '#2f3640', mouth: 'sourire', top: 'nu', topColor: '#2f3640', top2: '#f5f6fa', accent: '#e84393', legs: null, shoes: 'patte', shoeColor: '#ff9f1a', acc: ['noeud', 'ventre-clair'], idle: 'danse' }),
  'loutre-championne': L({ head: 'loutre', skin: '#8c5a3c', mouth: 'satisfait', top: 'survet', topColor: '#0652dd', top2: '#ffffff', accent: '#ffd32a', legs: '#0652dd', shoes: 'basket', shoeColor: '#ffffff', acc: ['bandes', 'medaille'], idle: 'pose' }),
};

/** Figurants des décors (non jouables). */
export const EXTRA_LOOKS: Record<string, Look> = {
  momie: L({ build: 'menu', head: 'humain', skin: '#efe6cf', brows: 'aucun', eyes: 'rond', mouth: 'etonne', top: 'nu', topColor: '#efe6cf', top2: '#d9cfb4', accent: '#d9cfb4', legs: '#efe6cf', shoes: 'patte', shoeColor: '#e3d9bd', acc: ['bandes'], idle: 'regard' }),
  juge: L({ build: 'rond', head: 'humain', skin: '#f0c8a8', hair: { style: 'boucle', color: '#f4f4f4' }, brows: 'epais', mouth: 'serieux', top: 'peignoir', topColor: '#1e1e2a', accent: '#c0392b', legs: '#1e1e2a', acc: ['petites-lunettes'], idle: 'fier' }),
  'prof-muet': L({ build: 'grand', head: 'humain', skin: '#f3d3bb', hair: { style: 'degarni', color: '#d0d0d0' }, brows: 'haut', eyes: 'rond', mouth: 'etonne', moustache: '#d0d0d0', top: 'veste', topColor: '#7a5230', top2: '#f4e8c4', accent: '#c0392b', legs: '#4a3a2a', acc: ['noeud-travers', 'petites-lunettes'], idle: 'regard' }),
  croupier: L({ head: 'humain', skin: '#e9bfa0', hair: { style: 'raie', color: '#111111' }, brows: 'autorite', eyes: 'mi-clos', mouth: 'satisfait', moustache: '#111111', top: 'gilet', topColor: '#111111', top2: '#ffffff', accent: '#c0392b', legs: '#111111', acc: ['noeud'], idle: 'fier' }),
};

export function lookOf(id: string): Look {
  return LOOKS[id] ?? EXTRA_LOOKS[id] ?? LOOKS['petit-patron']!;
}

/** Proportions par silhouette. */
export const BUILDS: Record<Build, { w: number; h: number; leg: number; arm: number; head: number }> = {
  normal: { w: 1, h: 1, leg: 1, arm: 1, head: 1 },
  petit: { w: 0.92, h: 0.78, leg: 0.72, arm: 0.85, head: 1 },
  grand: { w: 0.82, h: 1.22, leg: 1.38, arm: 1.2, head: 0.92 },
  trapu: { w: 1.32, h: 0.92, leg: 0.8, arm: 1, head: 1 },
  rond: { w: 1.25, h: 0.98, leg: 0.85, arm: 0.95, head: 1 },
  muscle: { w: 1.2, h: 1.05, leg: 0.9, arm: 1.05, head: 0.95 },
  menu: { w: 0.88, h: 1.02, leg: 1.05, arm: 1, head: 1 },
};
