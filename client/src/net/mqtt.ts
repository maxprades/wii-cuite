/**
 * Client MQTT 3.1.1 minimal sur WebSocket (publier / s'abonner, qualité 0) :
 * juste de quoi faire passer des messages par un relais public, sans
 * alourdir la page des téléphones. Se reconnecte tout seul.
 */
const enc = new TextEncoder();
const dec = new TextDecoder();

const str = (s: string) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };

function packet(type: number, ...parts: (number[] | Uint8Array)[]): Uint8Array<ArrayBuffer> {
  const size = parts.reduce((n, p) => n + p.length, 0);
  const head = [type];
  let n = size;
  do { const d = n % 128; n = Math.floor(n / 128); head.push(n ? d | 128 : d); } while (n);
  const out = new Uint8Array(head.length + size);
  out.set(head);
  let at = head.length;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

const PING_MS = 8000;
const DEAD_MS = 20_000;

export class Relay {
  /** Abonné et prêt à échanger. */
  up = false;
  private ws: WebSocket | null = null;
  private buf = new Uint8Array(0);
  private lastRx = 0;
  private tries = 0;
  private closed = false;
  private retry?: ReturnType<typeof setTimeout>;
  private beat: ReturnType<typeof setInterval>;

  constructor(
    readonly url: string,
    private topics: string[],
    private onMessage: (topic: string, body: Uint8Array<ArrayBuffer>) => void,
    private onUp: () => void,
  ) {
    this.beat = setInterval(() => this.check(DEAD_MS), PING_MS);
    this.open();
  }

  publish(topic: string, body: Uint8Array) {
    if (this.up) this.ws!.send(packet(0x30, str(topic), body));
  }

  /** Réveil de l'appareil : la connexion a pu mourir en silence pendant la veille. */
  poke() {
    if (this.closed) return;
    if (!this.ws) { this.tries = 0; clearTimeout(this.retry); this.open(); return; }
    const before = this.lastRx;
    this.check(DEAD_MS);
    setTimeout(() => { if (this.lastRx === before) this.drop(); }, 3000);
  }

  close() {
    this.closed = true;
    clearInterval(this.beat);
    clearTimeout(this.retry);
    this.drop();
  }

  private check(deadMs: number) {
    if (!this.ws) return;
    if (Date.now() - this.lastRx > deadMs) this.drop();
    else if (this.up) this.ws.send(packet(0xc0));
  }

  private open() {
    if (this.closed) return;
    let ws: WebSocket;
    try { ws = new WebSocket(this.url, 'mqtt'); } catch { return; }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.buf = new Uint8Array(0);
    this.lastRx = Date.now();
    ws.onopen = () => {
      const id = `wc${Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
      ws.send(packet(0x10, str('MQTT'), [4, 2, 0, 30], str(id)));
    };
    ws.onmessage = (e) => { if (this.ws === ws) this.read(new Uint8Array(e.data as ArrayBuffer)); };
    ws.onclose = () => { if (this.ws === ws) this.drop(); };
    ws.onerror = () => { if (this.ws === ws) this.drop(); };
  }

  private drop() {
    const ws = this.ws;
    this.ws = null;
    this.up = false;
    try { ws?.close(); } catch { /* déjà fermée */ }
    if (this.closed) return;
    clearTimeout(this.retry);
    this.retry = setTimeout(() => this.open(), Math.min(5000, 400 * 2 ** this.tries++) * (0.7 + Math.random() * 0.6));
  }

  /** Découpe le flux en paquets : un message WebSocket peut en contenir plusieurs, ou un morceau. */
  private read(chunk: Uint8Array) {
    this.lastRx = Date.now();
    const all = new Uint8Array(this.buf.length + chunk.length);
    all.set(this.buf);
    all.set(chunk, this.buf.length);
    let at = 0;
    for (;;) {
      let size = 0, mul = 1, i = at + 1, b = 128;
      while (b & 128 && i < all.length) { b = all[i++]!; size += (b & 127) * mul; mul *= 128; }
      if (b & 128 || i + size > all.length) break;
      this.handle(all[at]!, all.slice(i, i + size));
      at = i + size;
    }
    this.buf = all.slice(at);
  }

  private handle(head: number, body: Uint8Array<ArrayBuffer>) {
    const type = head >> 4;
    if (type === 2) {
      if (body[1] !== 0) return this.drop();
      this.ws!.send(packet(0x82, [0, 1], ...this.topics.map((t) => [...str(t), 0])));
    } else if (type === 9) {
      this.up = true;
      this.tries = 0;
      this.onUp();
    } else if (type === 3) {
      const len = (body[0]! << 8) | body[1]!;
      const skip = (head >> 1) & 3 ? 2 : 0;
      this.onMessage(dec.decode(body.subarray(2, 2 + len)), body.slice(2 + len + skip));
    }
  }
}
