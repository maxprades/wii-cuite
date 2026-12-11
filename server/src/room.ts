import {
  MAX_PLAYERS, MIN_PLAYERS, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH,
  applyRoll, finalOrder, pendingRollers, rollersOfRound, startTurnOrder,
  boardChoose, boardRoll, boardTick, startBoard, DEFAULT_TIMING,
  type BoardState, type Choice, type Phase, type PublicRoom, type Timing, type TurnOrderState,
} from '@wii-cuite/shared';
import type { Rng } from './rng.ts';

export interface Player {
  id: string;
  /** Jeton secret de reconnexion, distinct de l'identifiant public et de la connexion réseau. */
  token: string;
  name: string;
  avatarId: string;
  ready: boolean;
  /** Identifiants des connexions réseau temporaires (sockets) actuellement ouvertes. */
  sockets: Set<string>;
  joinedAt: number;
}

export class GameError extends Error {}

export interface RoomOptions {
  /** Horloge injectable (tests). */
  clock?: () => number;
  timing?: Timing;
}

const ACTION_MEMORY = 500;

export class Room {
  readonly code: string;
  readonly hostToken: string;
  phase: Phase = 'lobby';
  version = 0;
  players: Player[] = [];
  order: TurnOrderState | null = null;
  board: BoardState | null = null;
  orderShownUntil: number | null = null;
  lastActivity = Date.now();
  readonly clock: () => number;
  readonly timing: Timing;
  /** Résultats des actions déjà traitées (idempotence : un double appui renvoie le même résultat). */
  private actions = new Map<string, unknown>();

  constructor(code: string, private rng: Rng, opts: RoomOptions = {}) {
    this.clock = opts.clock ?? Date.now;
    this.timing = opts.timing ?? DEFAULT_TIMING;
    this.code = code;
    this.hostToken = rng.token();
  }

  private touch() {
    this.version++;
    this.lastActivity = Date.now();
  }

  private remember<T>(actionId: string, result: T): T {
    this.actions.set(actionId, result);
    if (this.actions.size > ACTION_MEMORY) this.actions.delete(this.actions.keys().next().value!);
    return result;
  }

  player(id: string) {
    return this.players.find((p) => p.id === id);
  }

  byToken(token: string) {
    return this.players.find((p) => p.token === token);
  }

  join(name: string, avatarId: string): Player {
    if (this.phase !== 'lobby') throw new GameError('La partie a déjà commencé : seuls les joueurs inscrits peuvent revenir.');
    if (this.players.length >= MAX_PLAYERS) throw new GameError(`La partie est complète (${MAX_PLAYERS} joueurs maximum).`);
    this.assertNameFree(name);
    this.assertAvatarFree(avatarId);
    const p: Player = { id: this.rng.id(), token: this.rng.token(), name, avatarId, ready: false, sockets: new Set(), joinedAt: Date.now() };
    this.players.push(p);
    this.touch();
    return p;
  }

  update(playerId: string, change: { name?: string; avatarId?: string }) {
    if (this.phase !== 'lobby') throw new GameError('Pseudo et avatar sont verrouillés pendant la partie.');
    const p = this.mustPlayer(playerId);
    if (change.name !== undefined && change.name !== p.name) {
      this.assertNameFree(change.name, p.id);
      p.name = change.name;
    }
    if (change.avatarId !== undefined && change.avatarId !== p.avatarId) {
      this.assertAvatarFree(change.avatarId, p.id);
      p.avatarId = change.avatarId;
    }
    this.touch();
  }

  setReady(playerId: string, ready: boolean) {
    if (this.phase !== 'lobby') throw new GameError('La partie a déjà commencé.');
    this.mustPlayer(playerId).ready = ready;
    this.touch();
  }

  remove(playerId: string) {
    if (this.phase !== 'lobby') throw new GameError('On ne peut plus retirer de joueur une fois la partie lancée.');
    const before = this.players.length;
    this.players = this.players.filter((p) => p.id !== playerId);
    if (this.players.length === before) throw new GameError('Joueur introuvable.');
    this.touch();
  }

  canStart(): { ok: true } | { ok: false; reason: string } {
    if (this.phase !== 'lobby') return { ok: false, reason: 'La partie est déjà lancée.' };
    if (this.players.length < MIN_PLAYERS) return { ok: false, reason: `Il faut au moins ${MIN_PLAYERS} joueurs.` };
    const notReady = this.players.filter((p) => !p.ready);
    if (notReady.length) return { ok: false, reason: `En attente de : ${notReady.map((p) => p.name).join(', ')}` };
    return { ok: true };
  }

  start(actionId: string) {
    if (this.actions.has(actionId)) return;
    const can = this.canStart();
    if (!can.ok) throw new GameError(can.reason);
    this.phase = 'order';
    this.order = startTurnOrder(this.players.map((p) => p.id));
    this.remember(actionId, true);
    this.touch();
  }

  /** Lancer de dé pour l'ordre de passage. Le serveur seul fixe la valeur, une seule fois. */
  roll(playerId: string, actionId: string, round: number): number {
    const key = `${playerId}:${actionId}`;
    if (this.actions.has(key)) return this.actions.get(key) as number;
    if (this.phase !== 'order' || !this.order) throw new GameError('Aucun lancer attendu.');
    const already = this.order.current[playerId];
    if (round !== this.order.round) {
      throw new GameError('Ce lancer correspond à une manche terminée.');
    }
    if (already !== undefined) return already;
    if (!pendingRollers(this.order).includes(playerId)) throw new GameError('Ce n’est pas à toi de lancer.');
    const value = this.rng.int(1, 7);
    const out = applyRoll(this.order, playerId, value);
    if (!out.ok) throw new GameError('Lancer refusé.');
    this.order = out.state;
    if (finalOrder(this.order)) {
      this.phase = 'order-done';
      this.orderShownUntil = this.clock() + this.timing.orderShowMs;
    }
    this.touch();
    return this.remember(key, value);
  }

  /** Lancer du dé de déplacement. Valeur tirée par le serveur, une seule fois par tour. */
  boardRoll(playerId: string, actionId: string, turn: number): number {
    const key = `${playerId}:${actionId}`;
    if (this.actions.has(key)) return this.actions.get(key) as number;
    const b = this.mustBoard();
    // Un second appui avec un autre identifiant sur le même tour renvoie le dé déjà fixé.
    if (b.turn === turn && b.roll && b.order[b.current] === playerId) return b.roll.value;
    const value = this.rng.int(1, 7);
    this.guard(() => boardRoll(b, playerId, turn, value, this.clock(), this.timing));
    this.touch();
    return this.remember(key, value);
  }

  /** Choix Chemin 1 (0) ou Chemin 2 (1) à une bifurcation. */
  boardChoose(playerId: string, actionId: string, turn: number, choice: Choice): Choice {
    const key = `${playerId}:${actionId}`;
    if (this.actions.has(key)) return this.actions.get(key) as Choice;
    const b = this.mustBoard();
    if (b.turn === turn && b.choice !== null && b.order[b.current] === playerId) return b.choice;
    this.guard(() => boardChoose(b, playerId, turn, choice, this.clock(), this.timing));
    this.touch();
    return this.remember(key, choice);
  }

  /** Prochaine échéance (fin d'animation, fin d'affichage), ou null. */
  nextDeadline(): number | null {
    if (this.phase === 'order-done') return this.orderShownUntil;
    if (this.phase === 'board') return this.board?.deadline ?? null;
    return null;
  }

  /** Applique les transitions arrivées à échéance. Renvoie vrai si l'état a changé. */
  tick(now = this.clock()): boolean {
    let changed = false;
    if (this.phase === 'order-done' && this.orderShownUntil !== null && now >= this.orderShownUntil) {
      this.phase = 'board';
      this.board = startBoard(finalOrder(this.order!)!, this.orderShownUntil, this.timing);
      changed = true;
    }
    if (this.phase === 'board' && this.board && boardTick(this.board, now, this.timing)) changed = true;
    if (changed) this.touch();
    return changed;
  }

  private mustBoard(): BoardState {
    if (this.phase !== 'board' || !this.board) throw new GameError('La partie n’est pas encore sur le plateau.');
    return this.board;
  }

  private guard(fn: () => void) {
    try { fn(); } catch (e) { throw new GameError((e as Error).message); }
  }

  publicView(): PublicRoom {
    const o = this.order;
    return {
      code: this.code,
      phase: this.phase,
      version: this.version,
      serverNow: this.clock(),
      orderShownUntil: this.orderShownUntil,
      board: this.board && {
        ...this.board,
        pawns: Object.fromEntries(Object.entries(this.board.pawns).map(([id, p]) => [id, { tile: p.tile }])),
      },
      limits: { min: MIN_PLAYERS, max: MAX_PLAYERS },
      players: this.players.map((p) => ({ id: p.id, name: p.name, avatarId: p.avatarId, ready: p.ready, connected: p.sockets.size > 0 })),
      order: o && {
        round: o.round,
        groups: o.groups,
        rollers: rollersOfRound(o),
        current: o.current,
        history: o.history,
        result: finalOrder(o),
      },
    };
  }

  private mustPlayer(id: string) {
    const p = this.player(id);
    if (!p) throw new GameError('Joueur introuvable.');
    return p;
  }

  private assertNameFree(name: string, self?: string) {
    const n = name.toLocaleLowerCase('fr');
    if (this.players.some((p) => p.id !== self && p.name.toLocaleLowerCase('fr') === n)) throw new GameError('Ce pseudo est déjà pris dans la salle.');
  }

  private assertAvatarFree(avatarId: string, self?: string) {
    if (this.players.some((p) => p.id !== self && p.avatarId === avatarId)) throw new GameError('Cet avatar est déjà pris : choisis-en un autre.');
  }
}

export class RoomRegistry {
  private rooms = new Map<string, Room>();
  constructor(private rng: Rng, private roomOptions: RoomOptions = {}) {}

  create(): Room {
    for (let attempt = 0; attempt < 1000; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[this.rng.int(0, ROOM_CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) {
        const room = new Room(code, this.rng, this.roomOptions);
        this.rooms.set(code, room);
        return room;
      }
    }
    throw new Error('Impossible de générer un code de salle libre');
  }

  get(code: string) {
    return this.rooms.get(code);
  }

  get size() {
    return this.rooms.size;
  }

  /**
   * Expiration : une salle en attente sans activité depuis 2 h, ou une partie
   * sans activité depuis 12 h, est supprimée. Une partie active n'est jamais supprimée.
   */
  sweep(now = Date.now()) {
    for (const [code, r] of this.rooms) {
      const idle = now - r.lastActivity;
      const limit = r.phase === 'lobby' ? 2 * 3600_000 : 12 * 3600_000;
      if (idle > limit) this.rooms.delete(code);
    }
  }
}
