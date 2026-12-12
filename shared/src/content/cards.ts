/**
 * Cartes des cases « Attribution » : texte humoristique original et effet
 * personnel. `take` = le joueur reçoit ; `give` = il distribue à un autre
 * humain choisi par son avatar. L'effet ne concerne jamais que le joueur qui
 * s'arrête sur la case (et le destinataire qu'il choisit).
 */
export interface AttributionCard {
  id: string;
  title: string;
  text: string;
  mode: 'take' | 'give';
  amount: number;
}

export const ATTRIBUTION_CARDS: readonly AttributionCard[] = [
  { id: 'c-coup-de-soleil', title: 'Coup de soleil', text: 'Tu as oublié la crème. Hydrate-toi.', mode: 'take', amount: 2 },
  { id: 'c-noix-de-coco', title: 'Noix de coco', text: 'Une noix de coco te tombe dessus. Tu la partages… de force.', mode: 'give', amount: 2 },
  { id: 'c-selfie-rate', title: 'Selfie raté', text: 'Ton selfie avec un perroquet tourne mal : il t’a mordu le nez.', mode: 'take', amount: 1 },
  { id: 'c-guide-touristique', title: 'Guide touristique', text: 'Tu fais visiter l’île comme un pro. Pourboire : tu distribues.', mode: 'give', amount: 3 },
  { id: 'c-tong-perdue', title: 'Tong perdue', text: 'Une tong reste coincée dans le sable. L’autre ne sert plus à rien.', mode: 'take', amount: 2 },
  { id: 'c-tresor-plastique', title: 'Trésor en plastique', text: 'Tu déterres un coffre… plein de capsules. Fais-en profiter quelqu’un.', mode: 'give', amount: 2 },
  { id: 'c-moustique', title: 'Moustique tenace', text: 'Il t’a choisi, toi, parmi tout le monde. Honneur et démangeaisons.', mode: 'take', amount: 1 },
  { id: 'c-hamac', title: 'Sieste au hamac', text: 'Tu t’es endormi dans un hamac. Quelqu’un a dû veiller pour toi.', mode: 'give', amount: 1 },
  { id: 'c-danse-tribale', title: 'Danse improvisée', text: 'Tu tentes une danse de la pluie. Il pleut… uniquement sur toi.', mode: 'take', amount: 3 },
  { id: 'c-carte-au-tresor', title: 'Carte au trésor', text: 'Tu lis la carte à l’envers mais tu trouves quand même. Distribue !', mode: 'give', amount: 2 },
];
