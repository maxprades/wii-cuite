/**
 * Premier lot de questions de culture générale pour les défis solo « Question »
 * des cases du plateau. La banque complète (250 questions sourcées) arrive au
 * bloc des contenus ; ici, des faits stables et vérifiables, la bonne réponse
 * toujours en premier (`choices[0]`) : le serveur mélange l'ordre à chaque tirage.
 */
export interface Question {
  id: string;
  text: string;
  /** La première est la bonne réponse. */
  choices: [string, string, string, string];
  /** Où vérifier (sources générales et stables). */
  source: string;
}

export const SOLO_QUESTIONS: readonly Question[] = [
  { id: 'q-planete-rouge', text: 'Quelle planète surnomme-t-on la planète rouge ?', choices: ['Mars', 'Vénus', 'Jupiter', 'Mercure'], source: 'NASA, fiche Mars' },
  { id: 'q-capitale-australie', text: 'Quelle est la capitale de l’Australie ?', choices: ['Canberra', 'Sydney', 'Melbourne', 'Perth'], source: 'Gouvernement australien' },
  { id: 'q-coeur-pieuvre', text: 'Combien de cœurs possède une pieuvre ?', choices: ['3', '1', '2', '8'], source: 'Encyclopædia Britannica, Octopus' },
  { id: 'q-joconde', text: 'Qui a peint La Joconde ?', choices: ['Léonard de Vinci', 'Michel-Ange', 'Raphaël', 'Botticelli'], source: 'Musée du Louvre' },
  { id: 'q-symbole-or', text: 'Quel est le symbole chimique de l’or ?', choices: ['Au', 'Or', 'Ag', 'Go'], source: 'Tableau périodique (IUPAC)' },
  { id: 'q-plus-long-fleuve-france', text: 'Quel est le plus long fleuve entièrement français ?', choices: ['La Loire', 'La Seine', 'Le Rhône', 'La Garonne'], source: 'Sandre / Géoportail' },
  { id: 'q-cotes-hexagone', text: 'Combien de côtés a un hexagone ?', choices: ['6', '5', '7', '8'], source: 'Définition géométrique' },
  { id: 'q-ocean-plus-grand', text: 'Quel est le plus grand océan du monde ?', choices: ['Pacifique', 'Atlantique', 'Indien', 'Arctique'], source: 'NOAA' },
  { id: 'q-auteur-miserables', text: 'Qui a écrit Les Misérables ?', choices: ['Victor Hugo', 'Émile Zola', 'Alexandre Dumas', 'Honoré de Balzac'], source: 'BnF' },
  { id: 'q-jours-annee-bissextile', text: 'Combien de jours compte une année bissextile ?', choices: ['366', '365', '364', '360'], source: 'Calendrier grégorien' },
  { id: 'q-plus-haute-montagne', text: 'Quel est le plus haut sommet du monde ?', choices: ['L’Everest', 'Le K2', 'Le mont Blanc', 'Le Kilimandjaro'], source: 'National Geographic' },
  { id: 'q-pays-tulipes', text: 'Quel pays est célèbre pour ses moulins et ses champs de tulipes ?', choices: ['Les Pays-Bas', 'La Belgique', 'Le Danemark', 'La Suisse'], source: 'Office du tourisme néerlandais' },
  { id: 'q-eau-ebullition', text: 'À quelle température l’eau bout-elle au niveau de la mer ?', choices: ['100 °C', '90 °C', '80 °C', '120 °C'], source: 'Bureau international des poids et mesures' },
  { id: 'q-premier-homme-lune', text: 'Qui a été le premier homme à marcher sur la Lune ?', choices: ['Neil Armstrong', 'Buzz Aldrin', 'Youri Gagarine', 'Michael Collins'], source: 'NASA, Apollo 11' },
  { id: 'q-joueurs-foot', text: 'Combien de joueurs une équipe de football aligne-t-elle sur le terrain ?', choices: ['11', '10', '12', '9'], source: 'Lois du jeu, IFAB' },
  { id: 'q-monnaie-japon', text: 'Quelle est la monnaie du Japon ?', choices: ['Le yen', 'Le yuan', 'Le won', 'Le baht'], source: 'Banque du Japon' },
  { id: 'q-animal-plus-rapide', text: 'Quel est l’animal terrestre le plus rapide ?', choices: ['Le guépard', 'Le lion', 'L’antilope', 'Le lévrier'], source: 'Smithsonian’s National Zoo' },
  { id: 'q-couleurs-arc-en-ciel', text: 'Combien de couleurs compte-t-on traditionnellement dans l’arc-en-ciel ?', choices: ['7', '5', '6', '8'], source: 'Newton, Opticks' },
  { id: 'q-tour-eiffel', text: 'En quelle année la tour Eiffel a-t-elle été inaugurée ?', choices: ['1889', '1900', '1855', '1925'], source: 'Société d’exploitation de la tour Eiffel' },
  { id: 'q-gaz-plantes', text: 'Quel gaz les plantes absorbent-elles pour la photosynthèse ?', choices: ['Le dioxyde de carbone', 'L’oxygène', 'L’azote', 'L’hélium'], source: 'Encyclopædia Britannica, Photosynthesis' },
  { id: 'q-pattes-araignee', text: 'Combien de pattes a une araignée ?', choices: ['8', '6', '10', '12'], source: 'Muséum national d’histoire naturelle' },
  { id: 'q-capitale-canada', text: 'Quelle est la capitale du Canada ?', choices: ['Ottawa', 'Toronto', 'Montréal', 'Vancouver'], source: 'Gouvernement du Canada' },
  { id: 'q-instrument-touches', text: 'Combien de touches compte un piano classique ?', choices: ['88', '76', '96', '64'], source: 'Steinway & Sons' },
  { id: 'q-desert-plus-grand-chaud', text: 'Quel est le plus grand désert chaud du monde ?', choices: ['Le Sahara', 'Le Gobi', 'Le Kalahari', 'L’Atacama'], source: 'National Geographic' },
];
