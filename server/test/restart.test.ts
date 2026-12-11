import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io as connect, type Socket } from 'socket.io-client';
import type { PrivateView, PublicRoom } from '@wii-cuite/shared';
import { createApp } from '../src/app.ts';

const PORT = 39177;
const dir = mkdtempSync(join(tmpdir(), 'wii-cuite-restart-'));
const sockets: Socket[] = [];
const client = () => { const s = connect(`http://localhost:${PORT}`, { transports: ['websocket'], forceNew: true, reconnection: false }); sockets.push(s); return s; };
const call = <T = any>(s: Socket, ev: string, p: unknown = {}) => s.timeout(3000).emitWithAck(ev, p) as Promise<T>;
const until = <T>(s: Socket, ev: string, pred: (x: T) => boolean) => new Promise<T>((resolve) => {
  const h = (x: T) => { if (pred(x)) { s.off(ev, h); resolve(x); } };
  s.on(ev, h);
});
let n = 0;
const aid = () => `action-${(n++).toString().padStart(6, '0')}`;

afterAll(() => sockets.forEach((s) => s.close()));

describe('reconnexion complète et reprise après redémarrage du serveur (Socket.IO)', () => {
  it('fiches retrouvées après reconnexion, puis après redémarrage ; Mac rattaché sans rien rejouer', async () => {
    let app = createApp({ port: PORT, dataDir: dir, demo: true });
    await app.listen();
    const mac = client();
    const { code, hostToken } = await call(mac, 'host:create');
    const [sa, sb] = [client(), client()];
    const ja = await call(sa, 'player:join', { code, name: 'Alice', avatarId: 'petit-patron' });
    const jb = await call(sb, 'player:join', { code, name: 'Bob', avatarId: 'humain-grenouille' });
    await call(sa, 'player:ready', { ready: true });
    await call(sb, 'player:ready', { ready: true });
    expect((await call(mac, 'host:start', { actionId: aid() })).ok).toBe(true);

    // Passer, étape par étape : les deux lancers d'ordre, l'affichage de l'ordre, l'intro.
    let state = app.registry.get(code)!.publicView();
    for (let i = 0; i < 10 && !(state.phase === 'board' && state.board?.step === 'roll'); i++) {
      const r = await call(mac, 'host:skip', { actionId: aid(), target: state.skip!.target });
      expect(r.ok, r.error).toBe(true);
      state = app.registry.get(code)!.publicView();
    }
    expect(state.board?.step).toBe('roll');
    // Les dés de l'ordre sont aléatoires : p1 = premier joueur (celui qui reçoit 8 puis 5), p2 = second.
    const aliceFirst = state.board!.order[0] === ja.playerId;
    const [p1, p2] = aliceFirst ? [sa, sb] : [sb, sa];
    const [j1, j2] = aliceFirst ? [ja, jb] : [jb, ja];
    const [first, second] = aliceFirst ? ['Alice', 'Bob'] : ['Bob', 'Alice'];

    // Fiches de démonstration : Alice en a deux (8 puis 2 à cause du plafond), Bob une.
    const gotSheets = until<PrivateView>(p1, 'player:private', (v) => v.sheets.length === 2);
    expect((await call(mac, 'host:demo', { actionId: aid() })).ok).toBe(true);
    const v1 = await gotSheets;
    expect(v1.sheets.map((s) => s.amount)).toEqual([8, 2]);
    expect(v1.sheets[1]!.origin.name).toBe(second);

    // Le premier joueur valide sa première fiche, double appui compris.
    const firstSheet = v1.sheets[0]!.id;
    const [a, b] = await Promise.all([
      call(p1, 'player:sheet', { sheetId: firstSheet, decision: 'validated' }),
      call(p1, 'player:sheet', { sheetId: firstSheet, decision: 'validated' }),
    ]);
    expect([a.status, b.status]).toEqual(['validated', 'validated']);

    // Téléphone verrouillé puis réveillé : nouvelle connexion, il retrouve sa fiche restante.
    p1.close();
    const p1b = client();
    const back = until<PrivateView>(p1b, 'player:private', () => true);
    expect((await call(p1b, 'player:resume', { code, token: j1.token })).ok).toBe(true);
    expect((await back).sheets.map((s) => s.amount)).toEqual([2]);

    // Redémarrage du serveur en pleine pause de fiches.
    const versionBefore = app.registry.get(code)!.version;
    await app.close();
    app = createApp({ port: PORT, dataDir: dir, demo: true });
    await app.listen();

    const mac2 = client();
    const macState = until<PublicRoom>(mac2, 'room:state', () => true);
    expect((await call(mac2, 'host:attach', { code, hostToken })).ok).toBe(true);
    const ms = await macState;
    expect(ms.version).toBeGreaterThan(versionBefore);
    expect(ms.phase).toBe('board');
    expect(ms.pause.sheets.map((s) => s.count)).toEqual([1, 1]);
    const pts = (r: PublicRoom) => Object.fromEntries(r.players.map((p) => [p.name, p.points]));
    expect(pts(ms)).toEqual({ [first]: 13, [second]: 2 });

    const p2b = client();
    const bobView = until<PrivateView>(p2b, 'player:private', () => true);
    expect((await call(p2b, 'player:resume', { code, token: j2.token })).ok).toBe(true);
    const bob = await bobView;
    expect(bob.sheets).toHaveLength(1);
    expect((await call(p2b, 'player:sheet', { sheetId: bob.sheets[0]!.id, decision: 'skipped' })).status).toBe('skipped');

    // L'hôte passe la dernière fiche du premier joueur (hors ligne) : la partie repart.
    const s2 = app.registry.get(code)!.publicView();
    expect(s2.skip!.label).toBe(`fiche de ${first}`);
    await call(mac2, 'host:skip', { actionId: aid(), target: s2.skip!.target });
    const after = app.registry.get(code)!.publicView();
    expect(after.pause.frozenAt).toBeNull();
    expect(after.board!.step).toBe('roll');
    expect(pts(after)).toEqual({ [first]: 13, [second]: 2 });
    await app.close();
  }, 20_000);
});
