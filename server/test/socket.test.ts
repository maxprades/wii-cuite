import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { PublicRoom } from '@wii-cuite/shared';
import { createApp } from '../src/app.ts';

const PORT = 39123;
const app = createApp({ port: PORT });
const sockets: Socket[] = [];

function client() {
  const s = connect(`http://localhost:${PORT}`, { transports: ['websocket'], forceNew: true });
  sockets.push(s);
  return s;
}
const call = <T = any>(s: Socket, ev: string, p: unknown = {}) => s.timeout(3000).emitWithAck(ev, p) as Promise<T>;
const nextState = (s: Socket, pred: (r: PublicRoom) => boolean) =>
  new Promise<PublicRoom>((resolve) => {
    const h = (r: PublicRoom) => { if (pred(r)) { s.off('room:state', h); resolve(r); } };
    s.on('room:state', h);
  });

beforeAll(() => app.listen());
afterAll(async () => { sockets.forEach((s) => s.close()); await app.close(); });

describe('trajet réel Mac + 6 téléphones (Socket.IO)', () => {
  it('salle, 7e refusé, reconnexion sans doublon, lancement et ordre au dé', async () => {
    const mac = client();
    const created = await call(mac, 'host:create');
    expect(created.ok).toBe(true);
    const code: string = created.code;

    const avatars = ['petit-patron', 'humain-grenouille', 'pigeon-boxeur', 'chat-agent-secret', 'loutre-championne', 'mouton-pdg'];
    const phones = avatars.map(() => client());
    const joined = [];
    for (const [i, ph] of phones.entries()) {
      const r = await call(ph, 'player:join', { code: code.toLowerCase(), name: `Tel ${i + 1}`, avatarId: avatars[i] });
      expect(r.ok, r.error).toBe(true);
      joined.push(r);
    }
    const seventh = await call(client(), 'player:join', { code, name: 'Tel 7', avatarId: 'requin-timide' });
    expect(seventh).toEqual({ ok: false, error: 'La partie est complète (6 joueurs maximum).' });

    // Le Mac ne peut pas être usurpé avec un mauvais jeton.
    expect((await call(client(), 'host:attach', { code, hostToken: 'x'.repeat(32) })).ok).toBe(false);
    // Un pseudo HTML est refusé.
    expect((await call(client(), 'player:join', { code, name: '<b>x</b>', avatarId: 'requin-timide' })).ok).toBe(false);

    // Rafraîchissement du téléphone 1 : nouvelle connexion, même joueur.
    phones[0]!.close();
    const again = client();
    const resumed = await call(again, 'player:resume', { code, token: joined[0].token });
    expect(resumed).toEqual({ ok: true, playerId: joined[0].playerId });
    phones[0] = again;

    // Le code de salle seul ne permet pas d'usurper un joueur.
    expect((await call(client(), 'player:resume', { code, token: 'faux-jeton-de-reconnexion' })).ok).toBe(false);

    const notReady = await call(mac, 'host:start', { actionId: 'start-000001' });
    expect(notReady.ok).toBe(false);

    const allReady = nextState(mac, (r) => r.players.every((p) => p.ready));
    for (const ph of phones) expect((await call(ph, 'player:ready', { ready: true })).ok).toBe(true);
    const lobbyState = await allReady;
    expect(lobbyState.players).toHaveLength(6);
    expect(lobbyState.players.every((p) => p.connected)).toBe(true);

    const started = nextState(phones[3]!, (r) => r.phase === 'order');
    expect((await call(mac, 'host:start', { actionId: 'start-000001' })).ok).toBe(true);
    let state = await started;

    // Les téléphones lancent jusqu'à ce que l'ordre soit établi (égalités comprises).
    const done = nextState(mac, (r) => r.phase === 'order-done');
    let guard = 0;
    while (state.phase === 'order' && guard++ < 50) {
      const pending = state.order!.rollers.filter((id) => state.order!.current[id] === undefined);
      const roundNo = state.order!.round;
      const waitNext = nextState(mac, (r) => r.version > state.version);
      const idx = joined.findIndex((j) => j.playerId === pending[0]);
      const r1 = await call(phones[idx]!, 'player:roll', { actionId: `roll-${roundNo}-${idx}-a`, round: roundNo });
      const r2 = await call(phones[idx]!, 'player:roll', { actionId: `roll-${roundNo}-${idx}-a`, round: roundNo });
      expect(r1.ok).toBe(true);
      expect(r2.value).toBe(r1.value);
      state = await waitNext;
    }
    const final = await done;
    expect(final.order!.result).toHaveLength(6);
    expect(new Set(final.order!.result)).toEqual(new Set(joined.map((j) => j.playerId)));
    expect(JSON.stringify(final)).not.toContain(joined[0].token);
  }, 20000);
});
