import { describe, expect, it } from 'vitest';
import { AVATARS, type PrivateView, type PublicRoom } from '@wii-cuite/shared';
import { startRelay } from '../../e2e/relayServer.ts';
import { HostSocket } from '../src/net/host.ts';
import { PhoneSocket } from '../src/net/phone.ts';

/** Mac et téléphones reliés seulement par un relais (vrai MQTT sur WebSocket), comme en 4G/5G. */
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
const wait = async (what: string, ok: () => unknown, ms = 20_000) => {
  const end = Date.now() + ms;
  while (!ok()) { if (Date.now() > end) throw new Error(`Trop long : ${what}`); await new Promise((r) => setTimeout(r, 20)); }
};
let n = 0;
const aid = () => `action-${(n++).toString().padStart(6, '0')}`;

type Phone = ReturnType<Awaited<ReturnType<typeof setup>>['phone']>;
/** Un relais et des appareils propres à chaque test : ils tournent en parallèle. */
async function setup(onTestFinished: (fn: () => Promise<void>) => void) {
  const relay = await startRelay();
  const open: { stop?: () => void; close?: () => void }[] = [];
  onTestFinished(async () => { for (const x of open) { x.stop?.(); x.close?.(); } await relay.close(); });
  const relays = () => ['ws://127.0.0.1:9', relay.url]; // le premier relais est toujours en panne
  function mac(storage: ReturnType<typeof memory>) {
    const s = new HostSocket({ relays: relays(), storage });
    open.push(s);
    const seen = { s, room: null as PublicRoom | null };
    s.on('room:state', (r) => { seen.room = r; });
    return seen;
  }
  function phone(code: string) {
    const s = new PhoneSocket(relays(), code);
    open.push(s);
    const seen = { s, room: null as PublicRoom | null, priv: null as PrivateView | null, removed: '', id: '', token: '' };
    s.on('room:state', (r) => { if (!seen.room || r.version >= seen.room.version) seen.room = r; });
    s.on('player:private', (v) => { seen.priv = v; });
    s.on('player:removed', (r) => { seen.removed = r.reason; });
    // Comme PhoneApp : on se réidentifie à chaque (re)connexion.
    s.on('connect', () => { if (seen.token) void s.request('player:resume', { code, token: seen.token }); });
    return seen;
  }
  return { relay, mac, phone };
}
async function join(p: Phone, code: string, i: number) {
  const r = await p.s.request('player:join', { code, name: `Tel ${i}`, avatarId: AVATARS[i]!.id });
  expect(r.ok, r.error).toBe(true);
  p.id = r.playerId as string; p.token = r.token as string;
}

describe('partie sans serveur : le Mac et les téléphones par relais Internet', () => {
  it.concurrent('à 15, avec un relais en panne et 10 % de messages perdus : tout le monde voit la même partie', async ({ onTestFinished, expect }) => {
    const { relay, mac, phone } = await setup(onTestFinished);
    relay.loss = 0.1;
    const m = mac(memory());
    const { code } = await m.s.request('host:create', {}) as unknown as { code: string };
    const phones = Array.from({ length: 15 }, () => phone(code));
    await Promise.all(phones.map((p, i) => join(p, code, i)));
    await Promise.all(phones.map((p) => p.s.request('player:ready', { ready: true })));
    expect(m.room!.players).toHaveLength(15);
    expect((await m.s.request('host:start', { actionId: aid() })).ok).toBe(true);
    await wait('phase ordre partout', () => phones.every((p) => p.room?.phase === 'order'));
    while (m.room!.phase === 'order') {
      const o = m.room!.order!;
      await Promise.all(o.rollers.filter((id) => o.current[id] === undefined).map(async (id) => {
        const r = await phones.find((p) => p.id === id)!.s.request('player:roll', { actionId: aid(), round: o.round });
        expect(r.ok, r.error).toBe(true);
      }));
    }
    await wait('même état partout', () => phones.every((p) => p.room!.version === m.room!.version && p.room!.order!.result?.length === 15));
    // Chaque dé n'a compté qu'une fois malgré les renvois.
    const h = m.room!.order!.history.map((x) => `${x.round}:${x.playerId}`);
    expect(new Set(h).size).toBe(h.length);
  }, 60_000);

  it.concurrent('Mac rechargé, relais coupé : chacun retrouve sa place et ses fiches', async ({ onTestFinished, expect }) => {
    const { relay, mac, phone } = await setup(onTestFinished);
    const storage = memory();
    let m = mac(storage);
    const { code, hostToken } = await m.s.request('host:create', {}) as unknown as { code: string; hostToken: string };
    const [a, b] = [phone(code), phone(code)];
    await join(a, code, 0); await join(b, code, 1);
    await wait('relais', () => a.room?.players.length === 2);

    m.s.stop();
    m = mac(storage);
    expect((await m.s.request('host:attach', { code, hostToken })).ok).toBe(true);
    await wait('téléphones de retour', () => m.room?.players.every((p) => p.connected));
    expect(m.room!.players.map((p) => p.id)).toEqual([a.id, b.id]);

    relay.cut();
    await wait('reconnexion', () => a.s.connected);
    expect((await a.s.request('player:ready', { ready: true })).ok).toBe(true);
    await wait('état à jour', () => b.room?.players[0]!.ready);
  }, 40_000);

  it.concurrent('un téléphone ne peut pas commander le Mac ; un retiré est prévenu ; un parti est vu hors ligne', async ({ onTestFinished, expect }) => {
    const { relay, mac, phone } = await setup(onTestFinished);
    const m = mac(memory());
    const { code } = await m.s.request('host:create', {}) as unknown as { code: string };
    const [a, b] = [phone(code), phone(code)];
    await join(a, code, 0); await join(b, code, 1);
    expect((await a.s.request('host:create', {})).ok).toBe(false);
    expect((await a.s.request('host:kick', { playerId: b.id })).ok).toBe(false);
    await m.s.request('host:kick', { playerId: a.id });
    await wait('retrait', () => a.removed);
    b.s.close();
    await wait('hors ligne', () => m.room!.players[0]!.connected === false);
  }, 40_000);

  it.concurrent('mauvais code : réponse claire, sans perdre sa place', async ({ onTestFinished, expect }) => {
    const { relay, mac, phone } = await setup(onTestFinished);
    const r = await phone('ZZZZ').s.request('room:peek', { code: 'ZZZZ' });
    expect(r).toMatchObject({ ok: false, offline: true });
  }, 15_000);
});
