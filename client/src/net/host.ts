import { createHub, type HubConn } from '@wii-cuite/server/src/hub.ts';
import { RoomRegistry, type RoomSaver, type RoomSnapshot } from '@wii-cuite/server/src/room.ts';
import { cryptoRng } from '@wii-cuite/server/src/rng.ts';
import { openChannel, type Channel } from './channel.ts';
import { SAVE_KEY } from './saved.ts';
import { BEAT_MS, Emitter, SILENCE_MS, type GameSocket, type Reply } from './types.ts';


export interface HostOptions {
  relays: string[];
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  /** Boutons de démonstration (adresse terminée par ?demo). */
  demo?: boolean;
}

interface Sent { n: number; payload: unknown; at: number; key?: string }
/** Copie figée : les règles modifient l'état en place, l'écran et les renvois ne doivent pas le voir bouger. */
const freeze = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

interface Phone {
  conn: HubConn;
  /** Identifiant de cette connexion : le téléphone voit s'il doit se réidentifier. */
  serial: string;
  seen: number;
  zip: boolean;
  /** Dernier envoi de chaque type, pour le renvoyer s'il s'est perdu. */
  last: Map<string, Sent>;
  /** Heure du dernier renvoi de chaque type. */
  resent: Map<string, number>;
  /** Réponses déjà données : une demande répétée n'est jamais rejouée. */
  replies: Map<string, Reply>;
}

/**
 * Le Mac fait tourner la partie dans sa page. Lui-même appelle les règles
 * directement ; les téléphones passent par le canal de la salle.
 * La partie est enregistrée dans le navigateur ; `host:attach` la reprend.
 */
export class HostSocket extends Emitter implements GameSocket {
  readonly connected = true;
  private registry: RoomRegistry;
  private hub: ReturnType<typeof createHub>;
  private local: HubConn;
  private phones = new Map<string, Phone>();
  private channel: Channel | null = null;
  private code: string | null = null;
  private state: Sent = { n: 0, payload: null, at: 0 };
  private stateSource: unknown = null;
  private n = 0;
  /** La partie enregistrée reste figée tant que l'écran ne l'a pas reprise (page de garde affichée). */
  private restored = false;
  private stopped = false;
  private wasUp = true;
  private timer: ReturnType<typeof setInterval>;

  constructor(private o: HostOptions) {
    super();
    const saver: RoomSaver = {
      save: (snap) => { if (!this.stopped) o.storage.setItem(SAVE_KEY, JSON.stringify(snap)); },
      remove: (code) => { if (!this.stopped && this.load()?.code === code) o.storage.removeItem(SAVE_KEY); },
      loadAll: () => { const s = this.load(); return s ? [s] : []; },
    };
    this.registry = new RoomRegistry(cryptoRng, { demo: o.demo ?? false }, saver);
    this.hub = createHub(this.registry);
    this.local = this.hub.connect('mac', (event, payload) => this.fire(event, freeze(payload)));
    this.timer = setInterval(() => this.housekeeping(), BEAT_MS);
  }

  private load(): RoomSnapshot | null {
    try {
      const s = JSON.parse(this.o.storage.getItem(SAVE_KEY) ?? 'null') as RoomSnapshot | null;
      return s?.format === 1 ? s : null;
    } catch { return null; }
  }

  connect() { this.channel?.poke(); this.hub.wake(); }

  async request(event: string, payload: unknown): Promise<Reply> {
    if (this.stopped) return { ok: false, error: 'La partie continue dans un autre onglet.' };
    if (event === 'host:attach' && !this.restored) { this.restored = true; this.registry.restore(); this.hub.wake(); }
    const r = this.local.handle(event, payload);
    if (r.ok && event === 'host:create') {
      this.restored = true;
      // Une page = une salle : la précédente s'arrête.
      for (const room of this.registry.all()) if (room.code !== r.code) this.registry.remove(room.code);
      await this.listen(r.code as string);
    } else if (r.ok && event === 'host:attach') {
      await this.listen((payload as { code: string }).code);
    }
    return r;
  }

  /** Ouvre le canal de la salle aux téléphones. */
  private async listen(code: string) {
    if (this.code === code) return;
    this.code = code;
    this.channel?.close();
    this.channel = null;
    for (const p of this.phones.values()) p.conn.close();
    this.phones.clear();
    const ch = await openChannel({ relays: this.o.relays, code, listen: ['mac'], onMessage: (m) => { if (this.code === code) this.receive(m); }, onUp: () => {} });
    if (this.code !== code || this.stopped) return ch.close();
    this.channel = ch;
    this.zipCheck();
  }

  private zipCheck() {
    if (this.channel) this.channel.compress = [...this.phones.values()].every((p) => p.zip);
  }

  private phone(cid: string, zip: boolean): Phone {
    let p = this.phones.get(cid);
    if (!p) {
      p = { conn: null!, serial: cryptoRng.token().slice(0, 12), seen: 0, zip, last: new Map(), resent: new Map(), replies: new Map() };
      p.conn = this.hub.connect(cid, (event, payload) => this.emitTo(cid, event, payload));
      this.phones.set(cid, p);
      this.zipCheck();
    }
    p.seen = Date.now();
    return p;
  }

  private emitTo(cid: string, event: string, payload: unknown) {
    const at = Date.now();
    if (event === 'room:state') {
      // Même vue pour tous : un seul envoi pour toute la salle.
      if (payload === this.stateSource) return;
      this.stateSource = payload;
      this.state = { n: ++this.n, payload: freeze(payload), at };
      this.channel?.send('tous', { t: 'ev', event, n: this.n, payload });
      return;
    }
    const p = this.phones.get(cid);
    if (!p) return;
    // Vue privée inchangée (hors horloge) : inutile de la renvoyer.
    const key = JSON.stringify({ ...(payload as object), serverNow: 0 });
    if (event === 'player:private' && p.last.get(event)?.key === key) return;
    p.last.set(event, { n: ++this.n, payload: freeze(payload), at, key });
    this.channel?.send(cid, { t: 'ev', event, n: this.n, payload });
  }

  private receive(m: Record<string, unknown>) {
    const cid = m.cid;
    if (typeof cid !== 'string' || !/^[0-9a-f]{16,64}$/.test(cid) || this.stopped) return;
    this.hub.wake();
    const p = this.phone(cid, m.zip !== false);
    if (m.t === 'req' && typeof m.id === 'string' && typeof m.event === 'string' && m.serial === p.serial) {
      let reply = p.replies.get(m.id);
      if (!reply) {
        // Un téléphone ne peut jamais commander le Mac.
        reply = /^(player|room):/.test(m.event) ? p.conn.handle(m.event, m.payload) : { ok: false, error: 'Action réservée au grand écran.' };
        p.replies.set(m.id, reply);
        if (p.replies.size > 60) p.replies.delete(p.replies.keys().next().value!);
      }
      this.channel?.send(cid, { t: 'ack', id: m.id, reply });
      return;
    }
    this.channel?.send(cid, { t: 'yo', serial: p.serial });
    // Rattrapage : ce que le téléphone n'a pas reçu lui est renvoyé (sauf si c'est encore en route).
    if (m.t !== 'hi' || m.serial !== p.serial) return;
    const got = (m.got ?? {}) as Record<string, number>;
    for (const [event, s] of [['room:state', this.state] as const, ...p.last]) {
      if (s.n <= (got[event] ?? 0) || Date.now() - Math.max(s.at, p.resent.get(event) ?? 0) < 800) continue;
      p.resent.set(event, Date.now());
      this.channel?.send(cid, { t: 'ev', event, n: s.n, payload: s.payload });
    }
  }

  private housekeeping() {
    const now = Date.now();
    for (const [cid, p] of this.phones) {
      if (now - p.seen < SILENCE_MS) continue;
      this.phones.delete(cid);
      p.conn.close();
      this.zipCheck();
    }
    this.hub.wake();
    const up = !this.channel || this.channel.up;
    if (up !== this.wasUp) { this.wasUp = up; this.fire(up ? 'connect' : 'disconnect'); }
  }

  /** Arrêt définitif (le jeu a été ouvert dans un autre onglet). */
  stop() {
    if (this.stopped) return;
    this.stopped = true;
    clearInterval(this.timer);
    this.hub.stop();
    this.channel?.close();
    this.fire('taken');
  }
}
