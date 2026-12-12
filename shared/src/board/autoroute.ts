/**
 * L'Autoroute (cahier des charges, section 9) : case solo, 5 cartes.
 *
 * La première carte est visible ; il faut réussir 4 prédictions Plus/Moins
 * consécutives. Valeur identique = étape réussie quel que soit le choix.
 * Erreur = pénalité égale à la position de la carte ratée dans la série
 * (première comprise : 2 à 5), puis nouvelle autoroute depuis une nouvelle
 * première carte. Pas de limite de tentatives ; le plafond des fiches est
 * celui de la visite (même identifiant de résolution), le reste devient des points.
 */
import type { Dice } from './effects.ts';

/** Paquet de 52 sans joker. Rang 2 à 14 (11 Valet, 12 Dame, 13 Roi, 14 As, le plus haut). */
export interface PlayingCard { rank: number; suit: 0 | 1 | 2 | 3 }

export const AUTOROUTE_LENGTH = 5;
export const SUITS = ['♠', '♥', '♦', '♣'] as const;
export const rankLabel = (r: number) => (r <= 10 ? String(r) : ({ 11: 'V', 12: 'D', 13: 'R', 14: 'A' } as Record<number, string>)[r]!);
export const cardLabel = (c: PlayingCard) => `${rankLabel(c.rank)}${SUITS[c.suit]}`;
export const AUTOROUTE_RULE = 'Ordre : 2, 3, …, 10, Valet, Dame, Roi, As (l’As est le plus haut). Valeur identique = étape réussie.';

export function newDeck(rng: Dice): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) deck.push({ rank: r, suit: s as 0 | 1 | 2 | 3 });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng.int(0, i + 1);
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}

export type Guess = 'plus' | 'moins';

/** Une prédiction est-elle juste ? Égalité = toujours juste. */
export function guessOk(ref: PlayingCard, next: PlayingCard, g: Guess): boolean {
  if (next.rank === ref.rank) return true;
  return g === 'plus' ? next.rank > ref.rank : next.rank < ref.rank;
}

export interface AutoroutePublic {
  /** Cartes révélées de la série en cours ; la dernière est la référence. */
  cards: PlayingCard[];
  /** Numéro de l'autoroute en cours (1 = premier essai). */
  attempt: number;
  /** Dernière prédiction et son verdict (pour la révélation). */
  last: { guess: Guess; ok: boolean; card: PlayingCard; position: number; penalty: number } | null;
  /** Total des pénalités de la visite (points, jamais plafonné). */
  total: number;
}

/** Tire une carte ; reconstitue un paquet neuf s'il est vide. */
export function draw(deck: PlayingCard[], rng: Dice): PlayingCard {
  if (deck.length === 0) deck.push(...newDeck(rng));
  return deck.pop()!;
}
