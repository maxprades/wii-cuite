import { Relay } from './mqtt.ts';

/**
 * Canal d'une salle : les messages passent par tous les relais à la fois (un
 * relais en panne ne se voit pas), compressés puis chiffrés avec une clé tirée
 * du code de la salle, car les relais sont publics.
 * Rien n'est garanti à ce niveau : doublons et pertes sont gérés au-dessus
 * (host.ts et phone.ts).
 */
export interface Channel {
  /** Peut-on envoyer (au moins un relais ouvert) ? */
  readonly up: boolean;
  /** Certains vieux téléphones ne savent pas décompresser. */
  compress: boolean;
  send(to: string, msg: object): void;
  poke(): void;
  close(): void;
}

export const canZip = typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

const pipe = async (data: Uint8Array<ArrayBuffer>, via: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(via)).arrayBuffer());

async function secrets(code: string) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('wii-cuite/salle/1'), iterations: 100_000 }, base, 384);
  const topic = Array.from(new Uint8Array(bits, 0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  const key = await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { root: `wii-cuite/${topic}`, key };
}

export async function openChannel(o: {
  relays: string[];
  code: string;
  /** Boîtes écoutées : `mac`, `tous`, ou l'identifiant d'un téléphone. */
  listen: string[];
  onMessage: (msg: Record<string, unknown>) => void;
  onUp: () => void;
}): Promise<Channel> {
  const { root, key } = await secrets(o.code);
  // Files d'attente : le chiffrement est asynchrone, l'ordre des messages doit rester celui des envois.
  let out = Promise.resolve();
  let inn = Promise.resolve();
  const receive = async (body: Uint8Array<ArrayBuffer>) => {
    try {
      let plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: body.slice(0, 12) }, key, body.slice(12)));
      const zipped = plain[0] === 1;
      plain = plain.slice(1);
      if (zipped) plain = await pipe(plain, new DecompressionStream('deflate-raw'));
      const msg: unknown = JSON.parse(new TextDecoder().decode(plain));
      if (msg && typeof msg === 'object') o.onMessage(msg as Record<string, unknown>);
    } catch { /* message étranger ou abîmé : ignoré */ }
  };
  const relays = o.relays.map((url) => new Relay(url, o.listen.map((l) => `${root}/${l}`), (_t, body) => { inn = inn.then(() => receive(body)); }, o.onUp));
  const channel: Channel = {
    get up() { return relays.some((r) => r.up); },
    compress: true,
    send(to, msg) {
      // Figé tout de suite : l'état de la partie continue de changer pendant le chiffrement.
      const text = JSON.stringify(msg);
      const zip = canZip && channel.compress;
      out = out.then(async () => {
        let body = new TextEncoder().encode(text);
        const small = body.length < 400;
        if (zip && !small) body = await pipe(body, new CompressionStream('deflate-raw'));
        const plain = new Uint8Array(body.length + 1);
        plain[0] = zip && !small ? 1 : 0;
        plain.set(body, 1);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
        const frame = new Uint8Array(12 + sealed.length);
        frame.set(iv);
        frame.set(sealed, 12);
        for (const r of relays) r.publish(`${root}/${to}`, frame);
      }).catch((e) => console.error('Envoi impossible :', e));
    },
    poke() { for (const r of relays) r.poke(); },
    close() { for (const r of relays) r.close(); },
  };
  return channel;
}
