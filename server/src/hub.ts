import { schemas, type ClientToServer, type ServerToClient } from '@wii-cuite/shared';
import { GameError, type Room, type RoomRegistry } from './room.ts';

/**
 * Autorité de la partie, indépendante du transport : le même code tourne dans
 * le navigateur du Mac (page GitHub, téléphones reliés par relais Internet) et
 * derrière Socket.IO (développement et tests).
 */
type Payload<K extends keyof ServerToClient> = Parameters<ServerToClient[K]>[0];
export type Emit = <K extends keyof ServerToClient>(event: K, payload: Payload<K>) => void;
export type Reply = { ok: boolean; error?: string } & Record<string, unknown>;

export interface HubConn {
  /** Traite une intention et renvoie son accusé de réception. */
  handle(event: string, payload: unknown): Reply;
  close(): void;
}

interface Conn {
  id: string;
  emit: Emit;
  data: { role?: 'host' | 'player'; code?: string; playerId?: string };
  bucket: { tokens: number; at: number };
}

/** Limite de rafales : 15 messages par seconde et par connexion, en seau à jetons. */
function allow({ bucket: b }: Conn): boolean {
  const now = Date.now();
  b.tokens = Math.min(15, b.tokens + ((now - b.at) / 1000) * 15);
  b.at = now;
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
}

function errMsg(e: unknown): string {
  if (e instanceof GameError) return e.message;
  if (e && typeof e === 'object' && 'issues' in e) {
    const issues = (e as { issues: { message: string }[] }).issues;
    return issues[0]?.message ?? 'Données invalides';
  }
  console.error(e);
  return 'Erreur inattendue du serveur';
}

export function createHub(registry: RoomRegistry) {
  const conns = new Set<Conn>();
  /** Minuteries des échéances (fins d'animation) : une par salle, réarmée à chaque changement. */
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const fire = (room: Room) => {
    if (registry.get(room.code) !== room) return;
    if (room.tick(Date.now())) broadcast(room);
    else arm(room);
  };
  const arm = (room: Room) => {
    clearTimeout(timers.get(room.code));
    timers.delete(room.code);
    const due = room.nextDeadline();
    if (due === null) return;
    timers.set(room.code, setTimeout(() => { timers.delete(room.code); fire(room); }, Math.max(0, due - Date.now()) + 5));
  };

  const inRoom = (room: Room) => [...conns].filter((c) => c.data.code === room.code);
  const playerConns = (room: Room, playerId: string) => inRoom(room).filter((c) => c.data.playerId === playerId);

  /** Diffuse la projection publique à la salle, chaque projection privée à son seul destinataire, puis sauvegarde. */
  const broadcast = (room: Room) => {
    const view = room.publicView();
    for (const c of inRoom(room)) {
      c.emit('room:state', view);
      if (c.data.playerId && room.player(c.data.playerId)) c.emit('player:private', room.privateView(c.data.playerId));
    }
    registry.persist(room);
    arm(room);
  };

  const attachPlayer = (s: Conn, room: Room, playerId: string) => {
    if (s.data.playerId && s.data.playerId !== playerId) room.player(s.data.playerId)?.sockets.delete(s.id);
    s.data = { role: 'player', code: room.code, playerId };
    room.player(playerId)!.sockets.add(s.id);
  };

  const hostRoom = (s: Conn) => {
    if (s.data.role !== 'host' || !s.data.code) throw new GameError('Grand écran non authentifié.');
    const r = registry.get(s.data.code);
    if (!r) throw new GameError('Salle introuvable ou expirée.');
    return r;
  };

  const playerRoom = (s: Conn) => {
    if (s.data.role !== 'player' || !s.data.code || !s.data.playerId) throw new GameError('Téléphone non inscrit.');
    const r = registry.get(s.data.code);
    if (!r || !r.player(s.data.playerId)) throw new GameError('Salle introuvable ou expirée.');
    return { room: r, playerId: s.data.playerId };
  };

  const connect = (id: string, emit: Emit): HubConn => {
    const s: Conn = { id, emit, data: {}, bucket: { tokens: 15, at: Date.now() } };
    conns.add(s);
    const handlers = new Map<string, (payload: unknown) => object | void>();
    const on = (event: keyof ClientToServer, handler: (payload: unknown) => object | void) => { handlers.set(event, handler); };

  on('host:create', () => {
    const room = registry.create();
    s.data.role = 'host';
    s.data.code = room.code;
    s.emit('room:state', room.publicView());
    registry.persist(room);
    return { code: room.code, hostToken: room.hostToken };
  });

  on('host:attach', (p) => {
    const { code, hostToken } = schemas.hostAttach.parse(p);
    const room = registry.get(code);
    if (!room || room.hostToken !== hostToken) throw new GameError('Salle introuvable ou expirée.');
    s.data.role = 'host';
    s.data.code = code;
    s.emit('room:state', room.publicView());
  });

  on('host:start', (p) => {
    const { actionId } = schemas.hostStart.parse(p);
    const room = hostRoom(s);
    room.start(actionId);
    broadcast(room);
  });

  on('host:kick', (p) => {
    const { playerId } = schemas.hostKick.parse(p);
    const room = hostRoom(s);
    room.remove(playerId);
    for (const c of playerConns(room, playerId)) {
      c.emit('player:removed', { reason: 'L’hôte t’a retiré de la salle.' });
      c.data = {};
    }
    broadcast(room);
  });

  on('host:bots', (p) => {
    const { count } = schemas.hostBots.parse(p);
    const room = hostRoom(s);
    room.setBots(count);
    broadcast(room);
  });

  on('host:settings', (p) => {
    const settings = schemas.hostSettings.parse(p);
    const room = hostRoom(s);
    room.setSettings(settings);
    broadcast(room);
  });

  on('host:pause', (p) => {
    const { actionId, paused } = schemas.hostPause.parse(p);
    const room = hostRoom(s);
    const before = room.version;
    room.setPause(actionId, paused);
    if (room.version !== before) broadcast(room);
  });

  on('host:skip', (p) => {
    const { actionId, target } = schemas.hostSkip.parse(p);
    const room = hostRoom(s);
    const before = room.version;
    const label = room.skip(actionId, target);
    if (room.version !== before) broadcast(room);
    return { label };
  });

  on('host:abortGame', (p) => {
    const { actionId } = schemas.hostAbortGame.parse(p);
    const room = hostRoom(s);
    room.abortGame(actionId);
    broadcast(room);
  });

  // Arrêt de la partie depuis la pause : la salle et sa sauvegarde disparaissent.
  on('host:end', (p) => {
    schemas.hostEnd.parse(p);
    const room = hostRoom(s);
    if (!room.publicView().pause.manual) throw new GameError('Mets d’abord la partie en pause.');
    clearTimeout(timers.get(room.code));
    timers.delete(room.code);
    registry.remove(room.code);
    for (const c of inRoom(room)) {
      if (c.data.playerId) c.emit('player:removed', { reason: 'L’hôte a arrêté la partie. Merci d’avoir joué !', ended: true });
      c.data = {};
    }
  });

  on('host:demo', (p) => {
    const { actionId, land } = schemas.hostDemo.parse(p);
    const room = hostRoom(s);
    const before = room.version;
    if (land) room.demoLand(actionId, land.kind, land.game, land.teams);
    else room.demoAwards(actionId);
    if (room.version !== before) broadcast(room);
  });

  on('player:sheet', (p) => {
    const { sheetId, decision } = schemas.playerSheet.parse(p);
    const { room, playerId } = playerRoom(s);
    const before = room.version;
    const status = room.answerSheet(playerId, sheetId, decision);
    if (room.version !== before) broadcast(room);
    return { status };
  });

  on('room:peek', (p) => {
    const { code } = schemas.peek.parse(p);
    const room = registry.get(code);
    if (!room) throw new GameError('Aucune partie avec ce code. Vérifie les lettres affichées sur le grand écran.');
    return {
      phase: room.phase,
      takenAvatars: room.players.filter((x) => !x.bot).map((x) => x.avatarId),
      count: room.players.length,
      full: room.players.length >= room.publicView().limits.max,
    };
  });

  on('player:join', (p) => {
    const { code, name, avatarId } = schemas.playerJoin.parse(p);
    const room = registry.get(code);
    if (!room) throw new GameError('Aucune partie avec ce code.');
    const player = room.join(name, avatarId);
    attachPlayer(s, room, player.id);
    broadcast(room);
    return { playerId: player.id, token: player.token };
  });

  on('player:resume', (p) => {
    const { code, token } = schemas.playerResume.parse(p);
    const room = registry.get(code);
    const player = room?.byToken(token);
    if (!room || !player) throw new GameError('Session introuvable : rejoins à nouveau la partie.');
    attachPlayer(s, room, player.id);
    room.lastActivity = Date.now();
    broadcast(room);
    return { playerId: player.id };
  });

  on('player:update', (p) => {
    const change = schemas.playerUpdate.parse(p);
    const { room, playerId } = playerRoom(s);
    room.update(playerId, change);
    broadcast(room);
  });

  on('player:ready', (p) => {
    const { ready } = schemas.playerReady.parse(p);
    const { room, playerId } = playerRoom(s);
    room.setReady(playerId, ready);
    broadcast(room);
  });

  on('player:leave', () => {
    const { room, playerId } = playerRoom(s);
    room.remove(playerId);
    s.data = {};
    broadcast(room);
  });

  on('player:roll', (p) => {
    const { actionId, round } = schemas.playerRoll.parse(p);
    const { room, playerId } = playerRoom(s);
    const before = room.version;
    const value = room.roll(playerId, actionId, round);
    if (room.version !== before) broadcast(room);
    return { value };
  });

  on('player:boardRoll', (p) => {
    const { actionId, turn } = schemas.boardRoll.parse(p);
    const { room, playerId } = playerRoom(s);
    const before = room.version;
    const value = room.boardRoll(playerId, actionId, turn);
    if (room.version !== before) broadcast(room);
    return { value };
  });

  on('player:choose', (p) => {
    const { actionId, turn, choice } = schemas.boardChoose.parse(p);
    const { room, playerId } = playerRoom(s);
    const before = room.version;
    const chosen = room.boardChoose(playerId, actionId, turn, choice);
    if (room.version !== before) broadcast(room);
    return { choice: chosen };
  });

  on('player:effect', (p) => {
    const { actionId, turn, act } = schemas.boardEffect.parse(p);
    const { room, playerId } = playerRoom(s);
    const before = room.version;
    room.boardEffect(playerId, actionId, turn, act);
    if (room.version !== before) broadcast(room);
  });

  on('player:game', (p) => {
    const { actionId, turn, act } = schemas.boardGame.parse(p);
    const { room, playerId } = playerRoom(s);
    const before = room.version;
    room.boardGame(playerId, actionId, turn, act);
    if (room.version !== before) broadcast(room);
  });

    return {
      handle(event, payload) {
        const handler = handlers.get(event);
        if (!handler) return { ok: false, error: 'Action inconnue.' };
        if (!allow(s)) return { ok: false, error: 'Trop d’actions d’un coup, patiente une seconde.' };
        try {
          return { ok: true, ...(handler(payload) ?? {}) };
        } catch (e) {
          return { ok: false, error: errMsg(e) };
        }
      },
      close() {
        if (!conns.delete(s) || s.data.role !== 'player' || !s.data.code || !s.data.playerId) return;
        const room = registry.get(s.data.code);
        const p = room?.player(s.data.playerId);
        // Pas de pause automatique ni de pénalité : on signale seulement la présence.
        if (room && p) { p.sockets.delete(s.id); broadcast(room); }
      },
    };
  };

  for (const room of registry.all()) arm(room);

  return {
    connect,
    /** Arme les salles restaurées et rattrape une échéance dépassée (minuteries ralenties par le navigateur quand l'onglet est caché). */
    wake() {
      for (const room of registry.all()) {
        const due = room.nextDeadline();
        if (due !== null && due <= Date.now()) fire(room);
        else if (due !== null && !timers.has(room.code)) arm(room); // salle restaurée après coup
      }
    },
    stop() {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
      for (const room of registry.all()) registry.persist(room);
    },
  };
}
