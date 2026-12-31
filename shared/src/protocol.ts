/**
 * Contrats d'échange entre le serveur, l'écran Mac et les téléphones.
 * Les schémas zod valident chaque message entrant côté serveur.
 */
import { z } from 'zod';
import { AVATAR_IDS } from './avatars.ts';
import type { BoardState } from './board/game.ts';
import { MAX_CAP, type GameSettings, type SheetOrigin } from './engine/ledger.ts';
import type { PublicGame } from './games/session.ts';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 15;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 4;

export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`), 'Code de salle invalide');

/** Pseudo : 2 à 16 caractères, lettres, chiffres, espaces et ponctuation simple. Jamais interprété comme HTML. */
export const nameSchema = z
  .string()
  .transform((s) => s.normalize('NFC').replace(/\s+/g, ' ').trim())
  .pipe(
    z
      .string()
      .min(2, 'Pseudo trop court (2 caractères minimum)')
      .max(16, 'Pseudo trop long (16 caractères maximum)')
      .regex(/^[\p{L}\p{N} '’\-_.!?]+$/u, 'Utilise seulement des lettres, chiffres et ponctuation simple'),
  );

export const avatarIdSchema = z.string().refine((id) => AVATAR_IDS.has(id), 'Avatar inconnu');
const tokenSchema = z.string().min(16).max(128);
const actionIdSchema = z.string().min(8).max(64);

export const schemas = {
  hostAttach: z.object({ code: roomCodeSchema, hostToken: tokenSchema }),
  hostStart: z.object({ actionId: actionIdSchema }),
  hostKick: z.object({ playerId: z.string().min(1).max(64) }),
  hostBots: z.object({ count: z.number().int().min(0).max(6) }),
  peek: z.object({ code: roomCodeSchema }),
  playerJoin: z.object({ code: roomCodeSchema, name: nameSchema, avatarId: avatarIdSchema }),
  playerResume: z.object({ code: roomCodeSchema, token: tokenSchema }),
  playerUpdate: z.object({ name: nameSchema.optional(), avatarId: avatarIdSchema.optional() }),
  playerReady: z.object({ ready: z.boolean() }),
  playerRoll: z.object({ actionId: actionIdSchema, round: z.number().int().min(1) }),
  boardRoll: z.object({ actionId: actionIdSchema, turn: z.number().int().min(1) }),
  boardChoose: z.object({ actionId: actionIdSchema, turn: z.number().int().min(1), choice: z.union([z.literal(0), z.literal(1)]) }),
  hostSettings: z.object({
    drinkMode: z.enum(['drinks', 'points']), cap: z.number().int().min(1).max(MAX_CAP),
    /** Réglages des mini-jeux (bornés côté serveur). */
    games: z.record(z.string(), z.unknown()).optional(),
  }),
  hostPause: z.object({ actionId: actionIdSchema, paused: z.boolean() }),
  /** `target` = étape visée telle que le Mac la voit : un second appui sur une étape déjà passée est refusé. */
  hostSkip: z.object({ actionId: actionIdSchema, target: z.string().min(1).max(120) }),
  /** Arrêt total du mini-jeu en cours. */
  hostAbortGame: z.object({ actionId: actionIdSchema }),
  hostEnd: z.object({ actionId: actionIdSchema }),
  hostDemo: z.object({
    actionId: actionIdSchema,
    /** Démonstration d'une case : le joueur actif est posé dessus (WII_DEMO=1). */
    land: z.object({
      kind: z.enum(['piege', 'defi', 'hasard', 'attribution', 'autoroute', 'mystere', 'minijeu']),
      game: z.enum(['reflexe', 'calcul', 'memoire', 'question', 'de', 'enveloppes', 'roulette', 'buzzer', 'des', 'coffres',
        'nonante', 'pyramide', 'carre', 'tribunal', 'jamais', 'quiz', 'pmu', 'imposteur']).optional(),
      /** Mini-jeu : forcer le mode équipes. */
      teams: z.boolean().optional(),
    }).optional(),
  }),
  boardEffect: z.object({
    actionId: actionIdSchema,
    turn: z.number().int().min(1),
    act: z.discriminatedUnion('type', [
      z.object({
        type: z.literal('answer'),
        answer: z.object({
          choice: z.number().int().min(0).max(3).optional(),
          sequence: z.array(z.number().int().min(0).max(3)).max(12).optional(),
          reactionMs: z.number().min(0).max(60_000).optional(),
          early: z.boolean().optional(),
        }),
      }),
      z.object({ type: z.literal('go') }),
      z.object({ type: z.literal('pick'), value: z.union([z.literal(0), z.literal(1)]) }),
      z.object({ type: z.literal('give'), to: z.string().min(1).max(64) }),
      z.object({ type: z.literal('guess'), value: z.enum(['plus', 'moins']) }),
      z.object({ type: z.literal('buzz'), reactionMs: z.number().min(0).max(60_000).optional(), early: z.boolean().optional() }),
      z.object({ type: z.literal('roll') }),
      z.object({ type: z.literal('chest'), value: z.union([z.literal(0), z.literal(1), z.literal(2)]) }),
    ]),
  }),
  boardGame: z.object({
    actionId: actionIdSchema,
    turn: z.number().int().min(1),
    act: z.discriminatedUnion('type', [
      z.object({ type: z.literal('give'), to: z.string().min(1).max(64) }),
      // Le contenu est validé par les règles du jeu en cours.
      z.object({ type: z.literal('play'), act: z.record(z.string(), z.unknown()) }),
    ]),
  }),
  playerSheet: z.object({ sheetId: z.string().min(1).max(64), decision: z.enum(['validated', 'skipped']) }),
};

export type Phase = 'lobby' | 'order' | 'order-done' | 'board';

export interface PublicPlayer {
  id: string;
  name: string;
  avatarId: string;
  ready: boolean;
  connected: boolean;
  /** Points de jeu (jamais plafonnés). Aucun compteur de consommation n'est publié. */
  points: number;
  /** Bot ajouté dans le salon (joue tout seul, sans téléphone). */
  bot?: boolean;
}

/** État de pause : deux raisons distinctes, la partie ne reprend que quand aucune ne subsiste. */
export interface PublicPause {
  /** Pause demandée sur le Mac : seule une reprise sur le Mac la lève. */
  manual: boolean;
  /** Joueurs qui ont encore des fiches à traiter (pause générale). */
  sheets: { playerId: string; count: number }[];
  /** Heure serveur à laquelle le temps de jeu s'est figé, ou null si la partie tourne. */
  frozenAt: number | null;
}

/** Ce que ferait Passer maintenant : le Mac l'affiche discrètement à côté du bouton. */
export interface PublicSkip {
  target: string;
  label: string;
}

/** Fiche personnelle telle que son destinataire la reçoit. */
export interface PrivateSheet {
  id: string;
  amount: number;
  origin: SheetOrigin & { name?: string };
  reason: string;
  createdAt: number;
}

export interface PublicOrder {
  round: number;
  /** Groupes classés ; une égalité = groupe de plusieurs joueurs. */
  groups: string[][];
  /** Joueurs attendus pour la manche en cours. */
  rollers: string[];
  /** Lancers de la manche en cours. */
  current: Record<string, number>;
  history: { round: number; playerId: string; value: number }[];
  /** Ordre final quand il est établi. */
  result: string[] | null;
}

/** Plateau tel que tout le monde le voit : positions, tour, animation et choix en cours. */
export type PublicBoard = Omit<BoardState, 'pawns' | 'secret' | 'hidden' | 'game' | 'seen'> & { pawns: Record<string, { tile: number }>; secret?: undefined; hidden?: undefined; seen?: undefined; game: PublicGame };

/** Projection publique : seule information envoyée au Mac et diffusée à la salle. */
export interface PublicRoom {
  code: string;
  phase: Phase;
  version: number;
  /** Heure du serveur à l'envoi : permet de recaler les animations après un rechargement. */
  serverNow: number;
  /** Fin de l'affichage de l'ordre de passage (phase order-done). */
  orderShownUntil: number | null;
  players: PublicPlayer[];
  order: PublicOrder | null;
  board: PublicBoard | null;
  limits: { min: number; max: number };
  settings: GameSettings;
  pause: PublicPause;
  skip: PublicSkip | null;
  /** Bouton de démonstration des fiches (serveur lancé avec WII_DEMO=1). */
  demo: boolean;
}

/** Projection privée envoyée uniquement au téléphone concerné. */
export interface PrivateView {
  playerId: string;
  /** Mes fiches en attente, à traiter l'une après l'autre. */
  sheets: PrivateSheet[];
  serverNow: number;
  /** Ma vue privée du mini-jeu en cours (main, mot secret, choix verrouillé…). */
  game: unknown;
}

export type Ack<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export interface ServerToClient {
  'room:state': (room: PublicRoom) => void;
  'player:private': (view: PrivateView) => void;
  /** `ended` : l'hôte a arrêté toute la partie, la salle n'existe plus. */
  'player:removed': (info: { reason: string; ended?: boolean }) => void;
}

export interface ClientToServer {
  'host:create': (_: object, ack: (r: Ack<{ code: string; hostToken: string }>) => void) => void;
  'host:attach': (p: unknown, ack: (r: Ack) => void) => void;
  'host:start': (p: unknown, ack: (r: Ack) => void) => void;
  'host:kick': (p: unknown, ack: (r: Ack) => void) => void;
  'host:bots': (p: unknown, ack: (r: Ack) => void) => void;
  'host:settings': (p: unknown, ack: (r: Ack) => void) => void;
  'host:pause': (p: unknown, ack: (r: Ack) => void) => void;
  'host:skip': (p: unknown, ack: (r: Ack<{ label: string }>) => void) => void;
  'host:abortGame': (p: unknown, ack: (r: Ack) => void) => void;
  'host:end': (p: unknown, ack: (r: Ack) => void) => void;
  'host:demo': (p: unknown, ack: (r: Ack) => void) => void;
  'player:sheet': (p: unknown, ack: (r: Ack<{ status: string }>) => void) => void;
  'room:peek': (p: unknown, ack: (r: Ack<{ phase: Phase; takenAvatars: string[]; count: number; full: boolean }>) => void) => void;
  'player:join': (p: unknown, ack: (r: Ack<{ playerId: string; token: string }>) => void) => void;
  'player:resume': (p: unknown, ack: (r: Ack<{ playerId: string }>) => void) => void;
  'player:update': (p: unknown, ack: (r: Ack) => void) => void;
  'player:ready': (p: unknown, ack: (r: Ack) => void) => void;
  'player:leave': (p: unknown, ack: (r: Ack) => void) => void;
  'player:roll': (p: unknown, ack: (r: Ack<{ value: number }>) => void) => void;
  'player:boardRoll': (p: unknown, ack: (r: Ack<{ value: number }>) => void) => void;
  'player:choose': (p: unknown, ack: (r: Ack<{ choice: 0 | 1 }>) => void) => void;
  'player:effect': (p: unknown, ack: (r: Ack) => void) => void;
  'player:game': (p: unknown, ack: (r: Ack) => void) => void;
}
