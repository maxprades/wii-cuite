/**
 * Contrats d'échange entre le serveur, l'écran Mac et les téléphones.
 * Les schémas zod valident chaque message entrant côté serveur.
 */
import { z } from 'zod';
import { AVATAR_IDS } from './avatars.ts';
import type { BoardState } from './board/game.ts';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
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
  peek: z.object({ code: roomCodeSchema }),
  playerJoin: z.object({ code: roomCodeSchema, name: nameSchema, avatarId: avatarIdSchema }),
  playerResume: z.object({ code: roomCodeSchema, token: tokenSchema }),
  playerUpdate: z.object({ name: nameSchema.optional(), avatarId: avatarIdSchema.optional() }),
  playerReady: z.object({ ready: z.boolean() }),
  playerRoll: z.object({ actionId: actionIdSchema, round: z.number().int().min(1) }),
  boardRoll: z.object({ actionId: actionIdSchema, turn: z.number().int().min(1) }),
  boardChoose: z.object({ actionId: actionIdSchema, turn: z.number().int().min(1), choice: z.union([z.literal(0), z.literal(1)]) }),
};

export type Phase = 'lobby' | 'order' | 'order-done' | 'board';

export interface PublicPlayer {
  id: string;
  name: string;
  avatarId: string;
  ready: boolean;
  connected: boolean;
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
export type PublicBoard = Omit<BoardState, 'pawns'> & { pawns: Record<string, { tile: number }> };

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
}

/** Projection privée envoyée uniquement au téléphone concerné. */
export interface PrivateView {
  playerId: string;
}

export type Ack<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export interface ServerToClient {
  'room:state': (room: PublicRoom) => void;
  'player:private': (view: PrivateView) => void;
  'player:removed': (info: { reason: string }) => void;
}

export interface ClientToServer {
  'host:create': (_: object, ack: (r: Ack<{ code: string; hostToken: string }>) => void) => void;
  'host:attach': (p: unknown, ack: (r: Ack) => void) => void;
  'host:start': (p: unknown, ack: (r: Ack) => void) => void;
  'host:kick': (p: unknown, ack: (r: Ack) => void) => void;
  'room:peek': (p: unknown, ack: (r: Ack<{ phase: Phase; takenAvatars: string[]; count: number; full: boolean }>) => void) => void;
  'player:join': (p: unknown, ack: (r: Ack<{ playerId: string; token: string }>) => void) => void;
  'player:resume': (p: unknown, ack: (r: Ack<{ playerId: string }>) => void) => void;
  'player:update': (p: unknown, ack: (r: Ack) => void) => void;
  'player:ready': (p: unknown, ack: (r: Ack) => void) => void;
  'player:leave': (p: unknown, ack: (r: Ack) => void) => void;
  'player:roll': (p: unknown, ack: (r: Ack<{ value: number }>) => void) => void;
  'player:boardRoll': (p: unknown, ack: (r: Ack<{ value: number }>) => void) => void;
  'player:choose': (p: unknown, ack: (r: Ack<{ choice: 0 | 1 }>) => void) => void;
}
