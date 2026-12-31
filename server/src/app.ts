import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Server } from 'socket.io';
import { scaledTiming, type ClientToServer, type ServerToClient } from '@wii-cuite/shared';
import { createHub } from './hub.ts';
import { RoomRegistry } from './room.ts';
import { cryptoRng, type Rng } from './rng.ts';
import { RoomStore } from './store.ts';

export interface AppOptions {
  port: number;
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

export function createApp(opts: AppOptions) {
  const rng = opts.rng ?? cryptoRng;
  const store = opts.dataDir ? new RoomStore(opts.dataDir) : undefined;
  const registry = new RoomRegistry(rng, { timing: scaledTiming(opts.speed ?? 1), demo: opts.demo ?? false }, store);
  registry.restore();
  const app = express();
  const http = createServer(app);
  const io = new Server<ClientToServer, ServerToClient>(http, {
    cors: { origin: false },
  });

  app.disable('x-powered-by');
  app.get('/api/health', (_req, res) => res.json({ ok: true, rooms: registry.size }));

  if (opts.staticDir && existsSync(opts.staticDir)) {
    app.use(express.static(opts.staticDir, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/(api|socket\.io)\/).*/, (_req, res) => res.sendFile(join(opts.staticDir!, 'index.html')));
  }

  const hub = createHub(registry);
  io.on('connection', (s) => {
    const conn = hub.connect(s.id, (event, payload) => { (s as { emit(ev: string, p: unknown): unknown }).emit(event, payload); });
    s.onAny((event: string, payload: unknown, ack: unknown) => {
      const r = conn.handle(event, payload);
      if (typeof ack === 'function') ack(r);
    });
    s.on('disconnect', () => conn.close());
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
      hub.stop();
      io.close();
      await new Promise((r) => http.close(() => r(null)));
    },
  };
}
