import {
  MAX_PLAYERS, MIN_PLAYERS, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH,
  applyRoll, finalOrder, pendingRollers, rollersOfRound, startTurnOrder,
  boardChoose, boardRoll, boardTick, startBoard, DEFAULT_TIMING, shiftBoard, boardFastForward, activePlayer,
  DEFAULT_SETTINGS, clampCap, emptyLedger, award, pendingSheets, resolveSheet, LedgerError,
  boardEffectAct, boardEffectSkip, effectSkipLabel, newBoardOut, startEffect, pawnOn, BOARD, DISTANCE_TO_FINISH, DEFI_GAMES, HASARD_GAMES,
  placeMysteries, occupiedTiles, MYSTERY_TYPES, MYSTERY_TITLES, MYSTERY_RULES, type MysteryType,
  type Award, type BoardOut, type EffectAct, type BoardState, type Choice, type GameSettings, type Ledger, type Phase, type PrivateView, type PublicRoom,
  type PublicSkip, type Timing, type TurnOrderState,
  boardGameAct, boardGameAbort, boardGameSkip, gameSkipLabel, gamePublic, gamePrivate, DEFAULT_GAME_OPTIONS, startGameSlot, makeTeams, GAMES, sanitizeGameOptions, availableGames, MYSTERY_FREQ_SHARE, type GameAct, type GameOptions, type GameId,
  boardBotIntents, isBot, gamePlayers, LOBBY_BOT_AVATARS, LOBBY_BOT_IDS, LOBBY_BOT_NAMES, MAX_LOBBY_BOTS, AVATARS, type BotDo, type BotIntent,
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
  /** Bot ajouté sur le Mac dans le salon : joue tout seul, sans téléphone. */
  bot?: boolean;
}

export class GameError extends Error {}

const BOT_NAMES = ['Robert le Bot', 'Gisèle 3000', 'Bernard-Tron', 'Mamie Puce'];
export const botName = (id: string) => BOT_NAMES[(Number(id.split(':')[1]) || 0) % BOT_NAMES.length]!;

export interface RoomOptions {
  /** Horloge injectable (tests). */
  clock?: () => number;
  timing?: Timing;
  /** Autorise le bouton de démonstration des fiches (WII_DEMO=1). */
  demo?: boolean;
  /** Présence d'un joueur (tests) ; par défaut : au moins un téléphone connecté. */
  presence?: (playerId: string) => boolean;
}

const ACTION_MEMORY = 500;
const LOG_SIZE = 150;

export interface LogEntry { v: number; at: number; ev: string; info?: string }

/** Instantané d'une salle sur disque : tout ce qu'il faut pour reprendre après un redémarrage. */
export interface RoomSnapshot {
  format: 1;
  savedAt: number;
  code: string;
  hostToken: string;
  phase: Phase;
  version: number;
  players: Omit<Player, 'sockets'>[];
  order: TurnOrderState | null;
  board: BoardState | null;
  orderShownUntil: number | null;
  lastActivity: number;
  actions: [string, unknown][];
  settings: GameSettings;
  ledger: Ledger;
  pause: { manual: boolean; frozenAt: number | null };
  log: LogEntry[];
}

interface SkipPlan extends PublicSkip { run: (now: number) => void }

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
  settings: GameSettings = { ...DEFAULT_SETTINGS };
  ledger: Ledger = emptyLedger();
  /**
   * Deux raisons de pause distinctes : manuelle (Mac) et fiches en attente.
   * `frozenAt` : heure à laquelle le temps de jeu s'est figé (null = la partie tourne).
   */
  pause: { manual: boolean; frozenAt: number | null } = { manual: false, frozenAt: null };
  /** Journal technique court (diagnostic d'un blocage). Aucune réponse personnelle n'y est écrite. */
  log: LogEntry[] = [];
  readonly clock: () => number;
  readonly timing: Timing;
  readonly demo: boolean;
  private presence?: (playerId: string) => boolean;
  /** Résultats des actions déjà traitées (idempotence : un double appui renvoie le même résultat). */
  private actions = new Map<string, unknown>();

  constructor(code: string, private rng: Rng, opts: RoomOptions = {}, hostToken?: string) {
    this.clock = opts.clock ?? Date.now;
    this.timing = opts.timing ?? DEFAULT_TIMING;
    this.demo = opts.demo ?? false;
    this.presence = opts.presence;
    this.code = code;
    this.hostToken = hostToken ?? rng.token();
  }

  private touch(ev = 'change', info?: string) {
    this.version++;
    this.lastActivity = Date.now();
    this.log.push({ v: this.version, at: this.clock(), ev, ...(info ? { info } : {}) });
    if (this.log.length > LOG_SIZE) this.log.splice(0, this.log.length - LOG_SIZE);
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
    // Les bots restent en fin de liste : un humain prend sa place devant eux.
    const firstBot = this.players.findIndex((x) => x.bot);
    if (firstBot < 0) this.players.push(p); else this.players.splice(firstBot, 0, p);
    this.touch();
    return p;
  }

  get humans() {
    return this.players.filter((p) => !p.bot);
  }

  get bots() {
    return this.players.filter((p) => p.bot);
  }

  /** Bots du salon (Mac) : 0 à 2, sans dépasser le nombre maximal de joueurs. */
  setBots(count: number) {
    if (this.phase !== 'lobby') throw new GameError('Les bots s’ajoutent dans le salon, avant la partie.');
    const want = Math.max(0, Math.min(MAX_LOBBY_BOTS, Math.round(count)));
    if (want > this.bots.length && this.players.length >= MAX_PLAYERS) throw new GameError(`La partie est complète (${MAX_PLAYERS} joueurs maximum).`);
    while (this.bots.length > want) this.players.splice(this.players.lastIndexOf(this.bots[this.bots.length - 1]!), 1);
    while (this.bots.length < want && this.players.length < MAX_PLAYERS) {
      const id = LOBBY_BOT_IDS.find((x) => !this.player(x))!;
      const i = LOBBY_BOT_IDS.indexOf(id as (typeof LOBBY_BOT_IDS)[number]);
      this.players.push({ id, token: this.rng.token(), name: LOBBY_BOT_NAMES[i]!, avatarId: this.freeAvatar(), ready: true, sockets: new Set(), joinedAt: Date.now(), bot: true });
    }
    this.touch('bots', String(this.bots.length));
  }

  /** Un avatar libre pour un bot (ses préférés d'abord). */
  private freeAvatar(): string {
    return this.freeAvatarExcept();
  }

  private freeAvatarExcept(reserved?: string): string {
    const taken = new Set(this.players.map((p) => p.avatarId));
    if (reserved) taken.add(reserved);
    return [...LOBBY_BOT_AVATARS, ...AVATARS.map((a) => a.id)].find((a) => !taken.has(a))!;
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
    if (this.player(playerId)?.bot) { this.players = this.players.filter((p) => p.id !== playerId); this.touch('bots', String(this.bots.length)); return; }
    const before = this.players.length;
    this.players = this.players.filter((p) => p.id !== playerId);
    if (this.players.length === before) throw new GameError('Joueur introuvable.');
    this.touch();
  }

  canStart(): { ok: true } | { ok: false; reason: string } {
    if (this.phase !== 'lobby') return { ok: false, reason: 'La partie est déjà lancée.' };
    if (this.humans.length < MIN_PLAYERS) return { ok: false, reason: `Il faut au moins ${MIN_PLAYERS} joueurs${this.bots.length ? ' (sans compter les bots)' : ''}.` };
    const notReady = this.players.filter((p) => !p.ready);
    if (notReady.length) return { ok: false, reason: `En attente de : ${notReady.map((p) => p.name).join(', ')}` };
    if (!availableGames(this.players.map((p) => p.id), this.gameOptions.enabled).length) {
      return { ok: false, reason: `Aucun mini-jeu activé n’est jouable à ${this.players.length} joueurs : active-en au moins un (l’Imposteur demande 3 joueurs).` };
    }
    return { ok: true };
  }

  start(actionId: string) {
    if (this.actions.has(actionId)) return;
    const can = this.canStart();
    if (!can.ok) throw new GameError(can.reason);
    this.phase = 'order';
    this.order = startTurnOrder(this.players.map((p) => p.id));
    this.ledger = emptyLedger(this.players.map((p) => p.id));
    this.remember(actionId, true);
    this.touch('start', `${this.players.length} joueurs`);
  }

  /** Réglages avant partie (Mac uniquement) : mode boissons facultatives ou points seuls, plafond ≤ 10. */
  setSettings(change: GameSettings) {
    if (this.phase !== 'lobby') throw new GameError('Les réglages reviennent pour une nouvelle partie.');
    const games = change.games ? { ...(this.settings.games ?? {}), ...sanitizeGameOptions(change.games) } : this.settings.games;
    this.settings = { drinkMode: change.drinkMode, cap: clampCap(change.cap), ...(games ? { games } : {}) };
    this.touch('settings', `${this.settings.drinkMode}/${this.settings.cap}`);
  }

  /** Aléatoire du serveur + présence des téléphones, pour les règles du plateau. */
  private get ctx() {
    return {
      int: (min: number, max: number) => this.rng.int(min, max),
      online: (id: string) => (isBot(id) ? true : this.presence ? this.presence(id) : (this.player(id)?.sockets.size ?? 0) > 0),
      opts: this.gameOptions,
      name: (id: string) => this.player(id)?.name ?? (id.startsWith('bot:') ? botName(id) : '?'),
      speed: DEFAULT_TIMING.diceMs / this.timing.diceMs,
    };
  }

  /** Réglages des mini-jeux (défauts complétés). */
  get gameOptions(): GameOptions {
    return { ...DEFAULT_GAME_OPTIONS, ...(this.settings.games ?? {}) };
  }

  /* ---------------- Pause ---------------- */

  /** La partie est-elle figée (pause manuelle ou fiches en attente) ? */
  get frozen() {
    return this.pause.frozenAt !== null;
  }

  private shiftTimes(d: number) {
    if (d <= 0) return;
    for (const x of this.botDue.values()) { x.at += d; x.seen += d; }
    if (this.orderShownUntil !== null) this.orderShownUntil += d;
    if (this.board) shiftBoard(this.board, d);
  }

  /** Fige ou relance le temps de jeu selon les raisons de pause encore présentes. */
  private syncFreeze(now: number) {
    const blocked = this.pause.manual || pendingSheets(this.ledger).length > 0;
    if (blocked && this.pause.frozenAt === null) {
      this.pause.frozenAt = now;
    } else if (!blocked && this.pause.frozenAt !== null) {
      this.shiftTimes(now - this.pause.frozenAt);
      this.pause.frozenAt = null;
    }
  }

  private assertRunning() {
    if (!this.frozen) return;
    throw new GameError(this.pause.manual ? 'La partie est en pause.' : 'Pause : on attend que les fiches soient traitées.');
  }

  /** Pause / Reprendre sur le Mac. Reprendre ne valide jamais les fiches en attente. */
  setPause(actionId: string, paused: boolean) {
    if (this.actions.has(actionId)) return;
    if (this.phase === 'lobby') throw new GameError('La partie n’a pas commencé.');
    if (this.pause.manual !== paused) {
      this.pause.manual = paused;
      this.syncFreeze(this.clock());
      this.touch(paused ? 'pause' : 'resume');
    }
    this.remember(actionId, true);
  }

  /* ---------------- Fiches ---------------- */

  /**
   * Point d'entrée commun des attributions (cases, mini-jeux, événements) :
   * une résolution produit ses fiches d'un coup, puis la partie se met en
   * pause générale jusqu'à ce que toutes soient validées ou passées.
   */
  award(resolutionId: string, awards: Award[]) {
    const now = this.clock();
    const created = award(this.ledger, this.settings, resolutionId, awards, now, () => this.rng.id());
    // Un bot ne boit pas : ses fiches sont validées d'office (ses points comptent quand même).
    for (const sh of created) if (this.player(sh.playerId)?.bot) resolveSheet(this.ledger, sh.id, 'validated', now, 'player', sh.playerId);
    this.syncFreeze(now);
    this.touch('award', `${resolutionId} → ${created.length} fiche(s)`);
    return created;
  }

  /** Valider ou Passer sa fiche : même effet sur la partie. Idempotent par identifiant de fiche. */
  answerSheet(playerId: string, sheetId: string, decision: 'validated' | 'skipped') {
    const before = this.ledger.sheets.find((x) => x.id === sheetId)?.status;
    const s = this.guardLedger(() => resolveSheet(this.ledger, sheetId, decision, this.clock(), 'player', playerId));
    if (before === 'pending') {
      this.syncFreeze(this.clock());
      this.touch('sheet', `${s.id} ${s.status}`);
    }
    return s.status;
  }

  /** Démonstration des fiches (bloc 3) : plusieurs personnes, plusieurs fiches, plafond. */
  demoAwards(actionId: string) {
    if (!this.demo) throw new GameError('Démonstration désactivée sur ce serveur.');
    if (this.actions.has(actionId)) return;
    if (this.phase !== 'board') throw new GameError('La démonstration se lance sur le plateau.');
    const ids = this.board!.order;
    const name = (id: string) => this.player(id)?.name ?? '?';
    const [a, b] = [ids[0]!, ids[1]!];
    const awards: Award[] = [
      { playerId: a, points: 8, origin: { kind: 'event', label: 'Démo du bloc 3' }, reason: 'Fiche de test : grosse note' },
      { playerId: a, points: 5, origin: { kind: 'player', playerId: b, label: name(b) }, reason: 'Fiche de test : cadeau (plafond atteint)' },
      ...ids.slice(1).map((id) => ({ playerId: id, points: 2, origin: { kind: 'event' as const, label: 'Démo du bloc 3' }, reason: 'Fiche de test : tournée générale' })),
    ];
    this.award(`demo:${actionId}`, awards);
    this.remember(actionId, true);
  }

  /**
   * Démonstration d'une case (WII_DEMO=1) : le joueur actif, au moment de
   * lancer son dé, est posé sur une case du type demandé, qui se résout
   * normalement. Sert à essayer chaque effet sans attendre le hasard du dé.
   */
  demoLand(actionId: string, kind: 'piege' | 'defi' | 'hasard' | 'attribution' | 'autoroute' | 'mystere' | 'minijeu', game?: string, teams?: boolean) {
    if (!this.demo) throw new GameError('Démonstration désactivée sur ce serveur.');
    if (this.actions.has(actionId)) return;
    const b = this.mustBoard();
    if (b.step !== 'roll') throw new GameError('La démonstration se lance quand un joueur doit lancer le dé.');
    this.assertRunning();
    const player = activePlayer(b);
    const here = DISTANCE_TO_FINISH[b.pawns[player]!.tile]!;
    // Emplacements des mystères posés d'avance : le tirage truqué de la démo vise l'effet, pas ce placement.
    if (!b.hidden) b.hidden = placeMysteries(this.ctx, occupiedTiles(b), MYSTERY_FREQ_SHARE[this.gameOptions.mysteryFreq]);
    const tiles = BOARD.tiles.filter((t) => (kind === 'mystere' ? b.hidden!.spots.includes(t.id) : t.kind === kind));
    const tile = (tiles.find((t) => DISTANCE_TO_FINISH[t.id]! < here) ?? tiles[0]!).id;
    const tileKind = BOARD.tiles[tile]!.kind;
    const now = this.clock();
    // Par le chemin risqué si la case s'y trouve, sinon par le chemin prudent.
    b.pawns[player] = (() => { try { return pawnOn(tile, 1); } catch { return pawnOn(tile, 0); } })();
    b.roll = null; b.anim = null; b.fork = null; b.choice = null; b.remaining = 0;
    b.landed = { tile, kind: tileKind, bounced: 0 };
    b.step = 'landed';
    const games: Record<string, string[]> = { defi: DEFI_GAMES, hasard: HASARD_GAMES };
    const forced = game ? (games[kind] ?? []).indexOf(game) : -1;
    let first = true;
    const rigged = { int: (min: number, max: number) => { if (first && forced >= 0) { first = false; return forced; } first = false; return this.rng.int(min, max); } };
    if (kind === 'minijeu') {
      // Mini-jeu imposé : la roulette s'arrête dessus (s'il est jouable à ce nombre de joueurs).
      if (startGameSlot(b, now, this.ctx)) {
        b.step = 'minigame';
        const g = b.game!;
        if (game && g.pool.includes(game as GameId)) g.id = game as GameId;
        const def = GAMES[g.id]!;
        if (teams !== undefined) {
          const on = teams && !!def.teamable && b.order.length >= 3;
          g.mode = on ? 'equipes' : 'solo';
          g.teams = on ? makeTeams(b.order, this.ctx) : null;
        }
        g.seenBefore = b.recentGames.includes(g.id);
      }
    } else if (startEffect(b, now, this.timing, kind === 'mystere' ? this.ctx : rigged)) b.step = 'effect';
    const m = b.effect?.mystery;
    if (m && game && MYSTERY_TYPES.includes(game as MysteryType)) {
      m.type = game as MysteryType;
      b.effect!.title = MYSTERY_TITLES[m.type];
      b.effect!.text = MYSTERY_RULES[m.type];
      if (m.type === 'coffres') b.secret!.mys!.trapped ??= this.rng.int(0, 3);
    }
    this.touch('demo-land', `${kind}${game ? `/${game}` : ''} case ${tile}`);
    this.remember(actionId, true);
  }

  /* ---------------- Passer ---------------- */

  /** L'étape qui bloque maintenant, et ce que Passer ferait. */
  private skipPlan(): SkipPlan | null {
    const name = (id: string) => this.player(id)?.name ?? '?';
    const sheet = pendingSheets(this.ledger).sort((x, y) => x.createdAt - y.createdAt)[0];
    if (sheet) {
      return {
        target: `sheet:${sheet.id}`, label: `fiche de ${name(sheet.playerId)}`,
        run: (now) => { resolveSheet(this.ledger, sheet.id, 'skipped', now, 'host'); },
      };
    }
    if (this.pause.manual) return null;
    if (this.phase === 'order' && this.order) {
      const who = pendingRollers(this.order)[0];
      if (!who) return null;
      return { target: `order:${this.order.round}:${who}`, label: `lancer de ${name(who)} (dé tiré pour lui)`, run: () => { this.orderRoll(who); } };
    }
    if (this.phase === 'order-done') {
      return { target: 'order-done', label: 'affichage de l’ordre', run: (now) => { this.orderShownUntil = now; } };
    }
    const b = this.board;
    if (this.phase !== 'board' || !b) return null;
    const active = activePlayer(b);
    const key = `board:${b.turn}:${b.step}`;
    switch (b.step) {
      case 'intro': return { target: key, label: 'présentation de l’île', run: (now) => { boardFastForward(b, now); } };
      case 'roll': return {
        target: key, label: `dé de ${name(active)} (tiré pour lui)`,
        run: (now) => { boardRoll(b, active, b.turn, this.rng.int(1, 7), now, this.timing); },
      };
      case 'move': return { target: key, label: 'animation du déplacement', run: (now) => { boardFastForward(b, now); } };
      case 'fork': return {
        target: key, label: `choix de ${name(active)} : Chemin 1, le plus prudent`,
        run: (now) => { boardChoose(b, active, b.turn, 0, now, this.timing); },
      };
      case 'landed': return { target: key, label: 'annonce de la case', run: (now) => { boardFastForward(b, now); } };
      case 'effect': {
        const label = effectSkipLabel(b);
        if (!label || !b.effect) return null;
        return {
          target: `${key}:${b.effect.phase}`, label,
          run: (now) => { const out = newBoardOut(); boardEffectSkip(b, now, this.timing, this.ctx, out); this.applyOut(out); },
        };
      }
      case 'minigame': {
        const label = gameSkipLabel(b);
        const g = b.game;
        if (!label || !g) return null;
        const st = g.state as { phase?: string } | null;
        return {
          target: `${key}:${g.phase}:${g.gives.length}:${st?.phase ?? ''}:${g.deadline ?? ''}`, label,
          run: (now) => { const out = newBoardOut(); boardGameSkip(b, now, this.ctx, out); this.applyOut(out); },
        };
      }
      default: return null;
    }
  }

  /**
   * Passer : traite uniquement l'étape bloquante visée, une seule fois.
   * Si une autre étape a pris sa place entre-temps, le second appui est refusé.
   */
  skip(actionId: string, target: string): string {
    if (this.actions.has(actionId)) return this.actions.get(actionId) as string;
    const plan = this.skipPlan();
    if (!plan) throw new GameError(this.pause.manual ? 'Reprends d’abord la partie.' : 'Rien à passer pour l’instant.');
    if (plan.target !== target) throw new GameError('Cette étape est déjà passée.');
    const now = this.clock();
    this.guard(() => plan.run(now));
    this.syncFreeze(now);
    this.touch('skip', plan.target);
    this.tick(now);
    return this.remember(actionId, plan.label);
  }

  /** Arrêt total du mini-jeu en cours (bouton de l'hôte). */
  abortGame(actionId: string) {
    if (this.actions.has(actionId)) return;
    const b = this.board;
    if (this.phase !== 'board' || !b || b.step !== 'minigame') throw new GameError('Aucun mini-jeu en cours.');
    const now = this.clock();
    this.guard(() => { boardGameAbort(b, now); });
    this.syncFreeze(now);
    this.touch('abort-game', b.game?.id ?? '');
    this.tick(now);
    this.remember(actionId, true);
  }

  /* ---------------- Ordre et plateau ---------------- */

  private orderRoll(playerId: string): number {
    const value = this.rng.int(1, 7);
    const out = applyRoll(this.order!, playerId, value);
    if (!out.ok) throw new GameError('Lancer refusé.');
    this.order = out.state;
    if (finalOrder(this.order)) {
      this.phase = 'order-done';
      this.orderShownUntil = this.clock() + this.timing.orderShowMs;
    }
    return value;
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
    this.assertRunning();
    const value = this.orderRoll(playerId);
    this.touch('order-roll', `${playerId}=${value}`);
    return this.remember(key, value);
  }

  /** Lancer du dé de déplacement. Valeur tirée par le serveur, une seule fois par tour. */
  boardRoll(playerId: string, actionId: string, turn: number): number {
    const key = `${playerId}:${actionId}`;
    if (this.actions.has(key)) return this.actions.get(key) as number;
    const b = this.mustBoard();
    // Un second appui avec un autre identifiant sur le même tour renvoie le dé déjà fixé.
    if (b.turn === turn && b.roll && b.order[b.current] === playerId) return b.roll.value;
    this.assertRunning();
    const value = this.rng.int(1, 7);
    this.guard(() => boardRoll(b, playerId, turn, value, this.clock(), this.timing));
    this.touch('roll', `tour ${turn} : ${value}`);
    return this.remember(key, value);
  }

  /** Choix Chemin 1 (0) ou Chemin 2 (1) à une bifurcation. */
  boardChoose(playerId: string, actionId: string, turn: number, choice: Choice): Choice {
    const key = `${playerId}:${actionId}`;
    if (this.actions.has(key)) return this.actions.get(key) as Choice;
    const b = this.mustBoard();
    if (b.turn === turn && b.choice !== null && b.order[b.current] === playerId) return b.choice;
    this.assertRunning();
    this.guard(() => boardChoose(b, playerId, turn, choice, this.clock(), this.timing));
    this.touch('choose', `tour ${turn} : chemin ${choice + 1}`);
    return this.remember(key, choice);
  }

  /** Action du joueur actif sur la case en cours : réponse à un défi, lancer, enveloppe, destinataire. */
  boardEffect(playerId: string, actionId: string, turn: number, act: EffectAct): true {
    const key = `${playerId}:${actionId}`;
    if (this.actions.has(key)) return true;
    const b = this.mustBoard();
    this.assertRunning();
    const out = newBoardOut();
    this.guard(() => boardEffectAct(b, playerId, turn, act, this.clock(), this.timing, this.ctx, out));
    this.touch('effect', `tour ${turn} : ${act.type}`);
    this.applyOut(out);
    return this.remember(key, true);
  }

  /** Action d'un joueur dans le mini-jeu en cours (réponse, carte, pari, vote, distribution). */
  boardGame(playerId: string, actionId: string, turn: number, act: GameAct): true {
    const key = `${playerId}:${actionId}`;
    if (this.actions.has(key)) return true;
    const b = this.mustBoard();
    this.assertRunning();
    const out = newBoardOut();
    this.guard(() => boardGameAct(b, playerId, turn, act, this.clock(), this.ctx, out));
    this.touch('game', `tour ${turn} : ${act.type}`);
    this.applyOut(out);
    return this.remember(key, true);
  }

  /** Transforme les attributions d'une case en fiches (et pause générale). */
  private applyOut(out: BoardOut) {
    for (const { resolutionId, list } of out.awards) {
      this.award(resolutionId, list.map((d): Award => ({
        playerId: d.playerId,
        points: d.points,
        origin: d.from ? { kind: 'player', playerId: d.from, label: this.player(d.from)?.name ?? '?' } : { kind: 'event', label: d.label },
        reason: d.reason,
      })));
    }
    out.awards = [];
  }

  /** Prochaine échéance (fin d'animation, fin d'affichage), ou null. Rien n'arrive à échéance pendant une pause. */
  nextDeadline(): number | null {
    if (this.frozen) return null;
    const bot = this.planBots(this.clock());
    const base = this.phase === 'order-done' ? this.orderShownUntil : this.phase === 'board' ? this.board?.deadline ?? null : null;
    if (bot === null) return base;
    return base === null ? bot : Math.min(base, bot);
  }

  /* ---------------- Bots du salon ---------------- */

  /** Heure d'action fixée pour chaque décision de bot attendue (clé → heure serveur). */
  private botDue = new Map<string, { at: number; seen: number }>();

  /** Décisions attendues des bots du salon, maintenant. */
  private botIntents(): BotIntent[] {
    const bots = new Set(this.bots.map((p) => p.id));
    if (!bots.size || this.pause.manual) return [];
    if (this.phase === 'order' && this.order) {
      return pendingRollers(this.order).filter((id) => bots.has(id)).map((bot) => ({
        key: `order:${this.order!.round}:${bot}`, bot, delay: [900, 2400] as [number, number], decide: (): BotDo => ({ kind: 'roll' }),
      }));
    }
    if (this.phase === 'board' && this.board) return boardBotIntents(this.board, bots);
    return [];
  }

  /** Fixe l'heure des nouvelles décisions, oublie celles qui ne sont plus attendues. Renvoie la plus proche. */
  private planBots(now: number): number | null {
    const intents = this.botIntents();
    const keys = new Set(intents.map((i) => i.key));
    for (const k of this.botDue.keys()) if (!keys.has(k)) this.botDue.delete(k);
    const speed = this.ctx.speed > 0 ? this.ctx.speed : 1;
    for (const i of intents) {
      if (this.botDue.has(i.key)) continue;
      const think = Math.round(this.rng.int(i.delay[0], i.delay[1] + 1) / speed);
      this.botDue.set(i.key, { at: Math.max(now + think, i.after !== undefined ? i.after + think : 0), seen: now });
    }
    let next: number | null = null;
    for (const { at } of this.botDue.values()) if (next === null || at < next) next = at;
    return next;
  }

  /** Fait agir les bots dont l'heure est venue, par le même chemin qu'un téléphone. */
  private runBots(now: number): boolean {
    let acted = false;
    for (let guard = 0; guard < 12 && !this.frozen; guard++) {
      this.planBots(now);
      const due = this.botIntents().find((i) => (this.botDue.get(i.key)?.at ?? Infinity) <= now);
      if (!due) break;
      const { seen } = this.botDue.get(due.key)!;
      this.botDue.delete(due.key);
      try {
        this.botAct(due, now, now - seen);
        acted = true;
      } catch (e) {
        // Action devenue impossible (l'état a bougé) : on la réessaiera si elle est encore attendue.
        this.log.push({ v: this.version, at: now, ev: 'bot-error', info: `${due.key} : ${(e as Error).message}` });
      }
    }
    return acted;
  }

  private botAct(i: BotIntent, now: number, waited: number) {
    const d = i.decide(this.ctx, now, Math.max(0, waited));
    if (this.frozen) throw new GameError('Partie en pause.');
    if (this.phase === 'order') {
      const v = this.orderRoll(i.bot);
      this.touch('bot', `${i.bot} ordre=${v}`);
      return;
    }
    const b = this.mustBoard();
    const out = newBoardOut();
    if (d.kind === 'roll') {
      const v = this.rng.int(1, 7);
      this.guard(() => boardRoll(b, i.bot, b.turn, v, now, this.timing));
    } else if (d.kind === 'choose') {
      this.guard(() => boardChoose(b, i.bot, b.turn, d.choice, now, this.timing));
    } else if (d.kind === 'effect') {
      this.guard(() => boardEffectAct(b, i.bot, b.turn, d.act, now, this.timing, this.ctx, out));
    } else {
      this.guard(() => boardGameAct(b, i.bot, b.turn, { type: 'play', act: d.act }, now, this.ctx, out));
    }
    this.touch('bot', `${i.bot} ${i.key}`);
    this.applyOut(out);
  }

  /** Applique les transitions arrivées à échéance. Renvoie vrai si l'état a changé. */
  tick(now = this.clock()): boolean {
    if (this.frozen) return false;
    let changed = false;
    if (this.phase === 'order-done' && this.orderShownUntil !== null && now >= this.orderShownUntil) {
      this.phase = 'board';
      this.board = startBoard(finalOrder(this.order!)!, this.orderShownUntil, this.timing);
      changed = true;
    }
    const out = newBoardOut();
    if (this.phase === 'board' && this.board && boardTick(this.board, now, this.timing, this.ctx, out)) changed = true;
    if (changed) this.touch('tick', this.board ? `${this.board.turn}:${this.board.step}` : this.phase);
    this.applyOut(out);
    if (this.runBots(now)) changed = true;
    return changed;
  }

  private mustBoard(): BoardState {
    if (this.phase !== 'board' || !this.board) throw new GameError('La partie n’est pas encore sur le plateau.');
    return this.board;
  }

  private guard(fn: () => void) {
    try { fn(); } catch (e) { throw new GameError((e as Error).message); }
  }

  private guardLedger<T>(fn: () => T): T {
    try { return fn(); } catch (e) { if (e instanceof LedgerError) throw new GameError(e.message); throw e; }
  }

  /* ---------------- Projections ---------------- */

  publicView(): PublicRoom {
    const o = this.order;
    const plan = this.skipPlan();
    const counts = new Map<string, number>();
    for (const sh of pendingSheets(this.ledger)) counts.set(sh.playerId, (counts.get(sh.playerId) ?? 0) + 1);
    return {
      code: this.code,
      phase: this.phase,
      version: this.version,
      serverNow: this.clock(),
      orderShownUntil: this.orderShownUntil,
      board: this.board && {
        ...this.board,
        secret: undefined,
        hidden: undefined,
        seen: undefined,
        game: gamePublic(this.board.game),
        pawns: Object.fromEntries(Object.entries(this.board.pawns).map(([id, p]) => [id, { tile: p.tile }])),
      },
      limits: { min: MIN_PLAYERS, max: MAX_PLAYERS },
      players: this.players.map((p) => ({
        id: p.id, name: p.name, avatarId: p.avatarId, ready: p.ready, connected: p.bot ? true : p.sockets.size > 0, points: this.ledger.points[p.id] ?? 0,
        ...(p.bot ? { bot: true } : {}),
      })),
      order: o && {
        round: o.round,
        groups: o.groups,
        rollers: rollersOfRound(o),
        current: o.current,
        history: o.history,
        result: finalOrder(o),
      },
      settings: { ...this.settings },
      pause: {
        manual: this.pause.manual,
        sheets: this.players.filter((p) => counts.has(p.id)).map((p) => ({ playerId: p.id, count: counts.get(p.id)! })),
        frozenAt: this.pause.frozenAt,
      },
      skip: plan && { target: plan.target, label: plan.label },
      demo: this.demo,
    };
  }

  /** Projection privée : uniquement ce que ce joueur a le droit de voir. */
  privateView(playerId: string): PrivateView {
    return {
      playerId,
      game: this.board ? gamePrivate(this.board.game, playerId) : null,
      serverNow: this.clock(),
      sheets: pendingSheets(this.ledger, playerId).map((s) => ({
        id: s.id, amount: s.amount, reason: s.reason, createdAt: s.createdAt,
        origin: { ...s.origin, ...(s.origin.playerId ? { name: this.player(s.origin.playerId)?.name } : {}) },
      })),
    };
  }

  /* ---------------- Persistance ---------------- */

  snapshot(): RoomSnapshot {
    return {
      format: 1,
      savedAt: this.clock(),
      code: this.code,
      hostToken: this.hostToken,
      phase: this.phase,
      version: this.version,
      players: this.players.map(({ sockets: _s, ...p }) => p),
      order: this.order,
      board: this.board,
      orderShownUntil: this.orderShownUntil,
      lastActivity: this.lastActivity,
      actions: [...this.actions],
      settings: this.settings,
      ledger: this.ledger,
      pause: this.pause,
      log: this.log,
    };
  }

  /**
   * Recrée une salle depuis son instantané. Le temps passé serveur arrêté
   * compte comme une pause : chaque animation reprend avec son temps restant.
   * Aucun téléphone n'est connecté tant qu'il ne s'est pas réidentifié.
   */
  static restore(snap: RoomSnapshot, rng: Rng, opts: RoomOptions = {}): Room {
    const r = new Room(snap.code, rng, opts, snap.hostToken);
    r.phase = snap.phase;
    r.version = snap.version;
    r.players = snap.players.map((p) => ({ ...p, sockets: new Set<string>() }));
    r.order = snap.order;
    r.board = snap.board && { ...snap.board, effect: snap.board.effect ?? null, secret: snap.board.secret ?? null, hidden: snap.board.hidden ?? null, game: snap.board.game ?? null, recentGames: snap.board.recentGames ?? [], seen: snap.board.seen ?? {} };
    r.orderShownUntil = snap.orderShownUntil;
    r.lastActivity = snap.lastActivity;
    r.actions = new Map(snap.actions);
    r.settings = snap.settings;
    r.ledger = snap.ledger;
    r.pause = snap.pause;
    r.log = snap.log;
    if (!r.frozen) r.shiftTimes(r.clock() - snap.savedAt);
    r.touch('restore', `instantané v${snap.version}`);
    return r;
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
    // Un humain a priorité sur un bot : le bot change d'avatar.
    const bot = this.players.find((p) => p.bot && p.avatarId === avatarId);
    if (bot) bot.avatarId = this.freeAvatarExcept(avatarId);
    if (this.players.some((p) => p.id !== self && p.avatarId === avatarId)) throw new GameError('Cet avatar est déjà pris : choisis-en un autre.');
  }
}

/** Expiration : salle en attente inactive depuis 2 h, partie inactive depuis 12 h. */
export function isExpired(phase: Phase, lastActivity: number, now: number) {
  return now - lastActivity > (phase === 'lobby' ? 2 : 12) * 3600_000;
}

/** Sauvegarde des salles : fichiers (serveur Node) ou navigateur du Mac. */
export interface RoomSaver {
  save(snap: RoomSnapshot): void;
  remove(code: string): void;
  loadAll(): RoomSnapshot[];
}

export class RoomRegistry {
  private rooms = new Map<string, Room>();
  constructor(private rng: Rng, private roomOptions: RoomOptions = {}, private store?: RoomSaver) {}

  /** Recharge les parties enregistrées (après un redémarrage du serveur). */
  restore(now = Date.now()): Room[] {
    if (!this.store) return [];
    const out: Room[] = [];
    for (const snap of this.store.loadAll()) {
      if (isExpired(snap.phase, snap.lastActivity, now)) { this.store.remove(snap.code); continue; }
      const room = Room.restore(snap, this.rng, this.roomOptions);
      this.rooms.set(room.code, room);
      this.persist(room);
      out.push(room);
    }
    return out;
  }

  persist(room: Room) {
    if (!this.store || this.rooms.get(room.code) !== room) return;
    try { this.store.save(room.snapshot()); } catch (e) { console.error(`Sauvegarde de ${room.code} impossible :`, e); }
  }

  create(): Room {
    for (let attempt = 0; attempt < 1000; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[this.rng.int(0, ROOM_CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) {
        const room = new Room(code, this.rng, this.roomOptions);
        this.rooms.set(code, room);
        this.persist(room);
        return room;
      }
    }
    throw new Error('Impossible de générer un code de salle libre');
  }

  get(code: string) {
    return this.rooms.get(code);
  }

  all() {
    return [...this.rooms.values()];
  }

  /** Oublie une salle et sa sauvegarde. */
  remove(code: string) {
    this.rooms.delete(code);
    this.store?.remove(code);
  }

  get size() {
    return this.rooms.size;
  }

  /**
   * Expiration : une salle en attente sans activité depuis 2 h, ou une partie
   * sans activité depuis 12 h, est supprimée (avec son instantané).
   * Une partie active n'est jamais supprimée.
   */
  sweep(now = Date.now()) {
    for (const [code, r] of this.rooms) {
      if (isExpired(r.phase, r.lastActivity, now)) {
        this.remove(code);
      }
    }
  }
}
