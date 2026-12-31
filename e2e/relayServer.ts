import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Aedes } from 'aedes';
import { createWebSocketStream, WebSocketServer } from 'ws';

/** Vrai relais MQTT local pour les tests, qui peut perdre une partie des messages. */
export async function startRelay(port = 0) {
  const broker = await Aedes.createBroker();
  const relay = {
    url: '', loss: 0, published: 0, bytes: 0,
    /** Coupe toutes les connexions en cours. */
    cut: () => { for (const c of wss.clients) c.terminate(); },
    close: async () => { relay.cut(); wss.close(); await new Promise<void>((r) => broker.close(() => r())); await new Promise((r) => http.close(r)); },
  };
  broker.authorizePublish = (_c, p, done) => { relay.published++; relay.bytes += p.payload.length; done(null); };
  broker.authorizeForward = (_c, p) => (Math.random() < relay.loss ? null : p);
  const http: Server = createServer();
  const wss = new WebSocketServer({ server: http, handleProtocols: () => 'mqtt' });
  wss.on('connection', (ws, req) => { const s = createWebSocketStream(ws); s.on('error', () => {}); broker.handle(s as never, req as never); });
  await new Promise<void>((r) => http.listen(port, r));
  relay.url = `ws://127.0.0.1:${(http.address() as AddressInfo).port}`;
  return relay;
}
