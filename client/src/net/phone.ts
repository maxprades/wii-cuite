import { canZip, openChannel, type Channel } from './channel.ts';
import { BEAT_MS, Emitter, SILENCE_MS, type GameSocket, type Reply } from './types.ts';

const hex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
const RETRY_MS = 1000;
const TIMEOUT_MS = 10_000;

interface Pending { msg: { id: string; event: string; payload: unknown }; sentAt: number; done: (r: Reply) => void }

/**
 * Téléphone : parle au Mac par le canal de la salle. Chaque demande est
 * répétée jusqu'à son accusé de réception (le Mac ne la joue qu'une fois) ;
 * les signes de vie disent aussi ce qui a été reçu, pour rattraper les pertes.
 */
export class PhoneSocket extends Emitter implements GameSocket {
  connected = false;
  private cid = hex(12);
  private code: string | null = null;
  private channel: Channel | null = null;
  private serial: string | null = null;
  private got: Record<string, number> = {};
  private lastRx = 0;
  private lastBeat = 0;
  private pending = new Map<string, Pending>();
  private timer: ReturnType<typeof setInterval>;

  constructor(private relays: string[], code?: string | null) {
    super();
    if (code) void this.join(code);
    this.timer = setInterval(() => this.tick(), 500);
  }

  connect() { this.channel?.poke(); this.beat(); }

  close() { clearInterval(this.timer); this.channel?.close(); }

  request(event: string, payload: unknown): Promise<Reply> {
    const code = (payload as { code?: unknown } | undefined)?.code;
    if (typeof code === 'string') void this.join(code);
    return new Promise((done) => {
      const id = hex(8);
      const p: Pending = { msg: { id, event, payload }, sentAt: 0, done };
      this.pending.set(id, p);
      setTimeout(() => {
        if (this.pending.delete(id)) done({ ok: false, offline: true, error: 'Pas de réponse du grand écran. Vérifie le code et que le jeu est bien ouvert sur l’ordinateur.' });
      }, TIMEOUT_MS);
      this.flush(p);
    });
  }

  private async join(raw: string) {
    const code = raw.trim().toUpperCase();
    if (this.code === code) return;
    this.code = code;
    this.channel?.close();
    this.channel = null;
    this.serial = null;
    this.got = {};
    const ch = await openChannel({
      relays: this.relays, code, listen: ['tous', this.cid],
      onMessage: (m) => { if (this.code === code) this.receive(m); },
      onUp: () => this.beat(),
    });
    if (this.code !== code) return ch.close();
    this.channel = ch;
    this.beat();
  }

  private beat() {
    if (!this.channel?.up) return;
    this.lastBeat = Date.now();
    this.channel.send('mac', { t: 'hi', cid: this.cid, serial: this.serial, got: this.got, zip: canZip });
  }

  private flush(p: Pending) {
    if (!this.connected || !this.serial || !this.channel?.up) return;
    p.sentAt = Date.now();
    this.channel.send('mac', { t: 'req', cid: this.cid, serial: this.serial, zip: canZip, ...p.msg });
  }

  private tick() {
    const now = Date.now();
    // Sans réponse au dernier signe de vie, on n'attend pas le suivant : le message a pu se perdre.
    const answered = this.connected && this.lastRx >= this.lastBeat;
    if (now - this.lastBeat > (answered ? BEAT_MS : 1000)) this.beat();
    for (const p of this.pending.values()) if (now - p.sentAt > RETRY_MS) this.flush(p);
    if (this.connected && now - this.lastRx > SILENCE_MS) { this.connected = false; this.fire('disconnect'); }
  }

  private receive(m: Record<string, unknown>) {
    if (m.t === 'yo' && typeof m.serial === 'string') {
      this.lastRx = Date.now();
      const fresh = m.serial !== this.serial;
      if (fresh) { this.serial = m.serial; this.got = {}; }
      if (fresh || !this.connected) {
        // Première réponse, retour de veille ou Mac rechargé : l'écran se réidentifie.
        this.connected = true;
        this.fire('connect');
        for (const p of this.pending.values()) this.flush(p);
      }
    } else if (m.t === 'ack' && typeof m.id === 'string') {
      this.lastRx = Date.now();
      const p = this.pending.get(m.id);
      if (p) { this.pending.delete(m.id); p.done(m.reply as Reply); }
    } else if (m.t === 'ev' && typeof m.event === 'string' && typeof m.n === 'number' && this.serial) {
      this.lastRx = Date.now();
      // Doublon (deux relais) ou message dépassé.
      if (m.n <= (this.got[m.event] ?? 0)) return;
      this.got[m.event] = m.n;
      this.fire(m.event, m.payload);
    }
  }
}
