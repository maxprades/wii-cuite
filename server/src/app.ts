import express from 'express';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Server, type Socket } from 'socket.io';
import { schemas, scaledTiming, type ClientToServer, type ServerToClient } from '@wii-cuite/shared';
import { GameError, RoomRegistry, type Room } from './room.ts';
import { cryptoRng, type Rng } from './rng.ts';
import { RoomStore } from './store.ts';

export interface AppOptions {
  port: number;
  /** URL publique HTTPS à encoder dans le QR code (ex. adresse du tunnel). */
  publicUrl?: string;
  /** Dossier du client compilé à servir. */
  staticDir?: string;
  rng?: Rng;
  /** Accélère toutes les animations du plateau (tests de bout en bout). 1 = normal. */
  speed?: number;
  /** Dossier des instantanés de salle. Sans dossier, les parties vivent en mémoire seulement. */
  dataDir?: string;
  /** Active le bouton de démonstration des fiches (WII_DEMO=1). */
  demo?: boolean;
}

interface SocketData {
  role?: 'host' | 'player';
  code?: string;
  playerId?: string;
  bucket: { tokens: number; at: number };
}

type IoSocket = Socket<ClientToServer, ServerToClient, Record<string, never>, SocketData>;

function lanUrl(port: number): string | null {
  for (const list of Object.values(networkInterfaces())) {
    for (const i of list ?? []) {
      if (i.family === 'IPv4' && !i.internal) return `http://${i.address}:${port}`;
    }
  }
  return null;
}

/** Limite de rafales : 15 messages par seconde et par connexion, en seau à jetons. */
function allow(s: IoSocket): boolean {
  const b = s.data.bucket;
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

export function createApp(opts: AppOptions) {
  const rng = opts.rng ?? cryptoRng;
  const store = opts.dataDir ? new RoomStore(opts.dataDir) : undefined;
  const registry = new RoomRegistry(rng, { timing: scaledTiming(opts.speed ?? 1), demo: opts.demo ?? false }, store);
  const restored = registry.restore();
  const app = express();
  const http = createServer(app);
  const io = new Server<ClientToServer, ServerToClient, Record<string, never>, SocketData>(http, {
    cors: { origin: false },
    connectionStateRecovery: { maxDisconnectionDuration: 2 * 60_000 },
  });

  app.disable('x-powered-by');
  app.get('/api/config', (_req, res) => {
    res.json({ publicUrl: opts.publicUrl ?? null, lanUrl: lanUrl(opts.port) });
  });
  app.get('/api/health', (_req, res) => res.json({ ok: true, rooms: registry.size }));

  if (opts.staticDir && existsSync(opts.staticDir)) {
    app.use(express.static(opts.staticDir, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/(api|socket\.io)\/).*/, (_req, res) => res.sendFile(join(opts.staticDir!, 'index.html')));
  }

  /** Minuteries des échéances (fins d'animation) : une par salle, réarmée à chaque changement. */
  const timers = new Map<string, NodeJS.Timeout>();
  const arm = (room: Room) => {
    clearTimeout(timers.get(room.code));
    timers.delete(room.code);
    const due = room.nextDeadline();
    if (due === null) return;
    timers.set(room.code, setTimeout(() => {
      timers.delete(room.code);
      if (registry.get(room.code) !== room) return;
      if (room.tick(Date.now())) broadcast(room);
      else arm(room);
    }, Math.max(0, due - Date.now()) + 5));
  };

  /** Diffuse la projection publique à la salle, chaque projection privée à son seul destinataire, puis sauvegarde. */
  const broadcast = (room: Room) => {
    io.to(`room:${room.code}`).emit('room:state', room.publicView());
    for (const p of room.players) io.to(`player:${room.code}:${p.id}`).emit('player:private', room.privateView(p.id));
    registry.persist(room);
    arm(room);
  };
  for (const room of restored) arm(room);

  const attachPlayer = (s: IoSocket, room: Room, playerId: string) => {
    const p = room.player(playerId)!;
    if (s.data.playerId && s.data.playerId !== playerId) room.player(s.data.playerId)?.sockets.delete(s.id);
    s.data.role = 'player';
    s.data.code = room.code;
    s.data.playerId = playerId;
    p.sockets.add(s.id);
    s.join(`room:${room.code}`);
    s.join(`player:${room.code}:${playerId}`);
    s.emit('player:private', room.privateView(playerId));
  };

  const hostRoom = (s: IoSocket) => {
    if (s.data.role !== 'host' || !s.data.code) throw new GameError('Écran Mac non authentifié.');
    const r = registry.get(s.data.code);
    if (!r) throw new GameError('Salle introuvable ou expirée.');
    return r;
  };

  const playerRoom = (s: IoSocket) => {
    if (s.data.role !== 'player' || !s.data.code || !s.data.playerId) throw new GameError('Téléphone non inscrit.');
    const r = registry.get(s.data.code);
    if (!r || !r.player(s.data.playerId)) throw new GameError('Salle introuvable ou expirée.');
    return { room: r, playerId: s.data.playerId };
  };

  io.on('connection', (raw) => {
    const s = raw as IoSocket;
    s.data.bucket ??= { tokens: 15, at: Date.now() };

    /** Enveloppe commune : limite de débit, validation, gestion d'erreur, accusé de réception. */
    const on = <K extends keyof ClientToServer>(event: K, handler: (payload: unknown) => object | void) => {
      s.on(event, ((payload: unknown, ack: unknown) => {
        const reply = typeof ack === 'function' ? (ack as (r: unknown) => void) : () => {};
        if (!allow(s)) return reply({ ok: false, error: 'Trop d’actions d’un coup, patiente une seconde.' });
        try {
          reply({ ok: true, ...(handler(payload) ?? {}) });
        } catch (e) {
          reply({ ok: false, error: errMsg(e) });
        }
      }) as never);
    };

    on('host:create', () => {
      const room = registry.create();
      s.data.role = 'host';
      s.data.code = room.code;
      s.join(`room:${room.code}`);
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
      s.join(`room:${code}`);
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
      io.to(`player:${room.code}:${playerId}`).emit('player:removed', { reason: 'L’hôte t’a retiré de la salle.' });
      io.in(`player:${room.code}:${playerId}`).socketsLeave(`room:${room.code}`);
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
      if (!room) throw new GameError('Aucune partie avec ce code. Vérifie les lettres affichées sur le Mac.');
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
      s.leave(`room:${room.code}`);
      s.leave(`player:${room.code}:${playerId}`);
      s.data.role = undefined;
      s.data.playerId = undefined;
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

    s.on('disconnect', () => {
      if (s.data.role === 'player' && s.data.code && s.data.playerId) {
        const room = registry.get(s.data.code);
        const p = room?.player(s.data.playerId);
        if (room && p) {
          p.sockets.delete(s.id);
          // Pas de pause automatique ni de pénalité : on signale seulement la présence.
          broadcast(room);
        }
      }
    });
  });

  const sweeper = setInterval(() => registry.sweep(), 10 * 60_000);
  sweeper.unref();

  return {
    http,
    io,
    registry,
    listen: () => new Promise<void>((resolve) => http.listen(opts.port, resolve)),
    close: async () => {
      clearInterval(sweeper);
      for (const room of registry.all()) registry.persist(room);
      for (const t of timers.values()) clearTimeout(t);
      io.close();
      await new Promise((r) => http.close(() => r(null)));
    },
  };
}
