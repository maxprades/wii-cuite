import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Room, RoomRegistry } from '../src/room.ts';
import { RoomStore } from '../src/store.ts';
import { scriptedRng } from './helpers.ts';

/** Salle de 3 joueurs sur le plateau, au dé du premier joueur, horloge manuelle. */
function onBoard(dice: number[] = [], opts: { demo?: boolean } = {}) {
  let now = 1_000_000;
  const rng = scriptedRng([6, 4, 2, ...dice]);
  const room = new Room('ABCD', rng, { clock: () => now, demo: opts.demo ?? true });
  const ps = [room.join('Alice', 'petit-patron'), room.join('Bob', 'humain-grenouille'), room.join('Chloé', 'pigeon-boxeur')];
  ps.forEach((p) => room.setReady(p.id, true));
  room.start('start-0001');
  ps.forEach((p, i) => room.roll(p.id, `order-${i}-0001`, 1));
  const clock = {
    get now() { return now; },
    set: (t: number) => { now = t; room.tick(now); },
    flushOne: () => { const d = room.nextDeadline(); if (d !== null) { now = d; room.tick(now); } },
  };
  clock.flushOne(); // ordre affiché → plateau
  clock.flushOne(); // fin de l'intro
  const [a, b, c] = ps.map((p) => p.id) as [string, string, string];
  return { room, rng, a, b, c, clock };
}

const award = (room: Room, res: string, list: [string, number][]) =>
  room.award(res, list.map(([playerId, points]) => ({ playerId, points, origin: { kind: 'event' as const, label: 'Test' }, reason: 'test' })));

describe('pause générale et fiches', () => {
  it('fige les animations pendant les fiches puis reprend avec le temps restant', () => {
    const { room, a, clock } = onBoard([3]);
    room.boardRoll(a, 'roll-a-0001', 1);
    const deadline = room.board!.deadline!;
    clock.set(clock.now + 500);
    award(room, 'r1', [[a, 2]]);
    expect(room.frozen).toBe(true);
    expect(room.nextDeadline()).toBeNull();
    clock.set(clock.now + 60_000); // une minute de pause : rien n'avance
    expect(room.board!.step).toBe('move');
    expect(() => room.boardRoll(a, 'roll-a-0002', 2)).toThrow(/fiches/);
    const sheet = room.privateView(a).sheets[0]!;
    room.answerSheet(a, sheet.id, 'validated');
    expect(room.frozen).toBe(false);
    expect(room.board!.deadline).toBe(deadline + 60_000);
  });

  it('attend les fiches de toutes les personnes concernées (critère 35)', () => {
    const { room, a, b, c } = onBoard();
    award(room, 'r1', [[a, 1], [b, 2], [b, 3], [c, 1]]);
    expect(room.publicView().pause.sheets).toEqual([{ playerId: a, count: 1 }, { playerId: b, count: 2 }, { playerId: c, count: 1 }]);
    for (const p of [a, c]) room.answerSheet(p, room.privateView(p).sheets[0]!.id, 'skipped');
    expect(room.frozen).toBe(true);
    const [b1, b2] = room.privateView(b).sheets;
    expect(() => room.answerSheet(b, b2!.id, 'validated')).toThrow(/précédente/);
    room.answerSheet(b, b1!.id, 'validated');
    expect(room.frozen).toBe(true);
    room.answerSheet(b, b2!.id, 'skipped');
    expect(room.frozen).toBe(false);
  });

  it('projection privée : chacun ne reçoit que ses fiches', () => {
    const { room, a, b } = onBoard();
    award(room, 'r1', [[a, 2], [b, 3]]);
    expect(room.privateView(a).sheets.map((s) => s.amount)).toEqual([2]);
    expect(room.privateView(b).sheets.map((s) => s.amount)).toEqual([3]);
    const pub = JSON.stringify(room.publicView());
    expect(pub).not.toContain('"amount"');
    expect(pub).not.toContain('"reason"');
  });

  it('mode points seuls : aucune pause, points publiés', () => {
    let now = 0;
    const room = new Room('ABCD', scriptedRng([6, 2]), { clock: () => now });
    const [p, q] = [room.join('Alice', 'petit-patron'), room.join('Bob', 'humain-grenouille')];
    room.setSettings({ drinkMode: 'points', cap: 10 });
    [p, q].forEach((x) => room.setReady(x.id, true));
    room.start('start-0001');
    award(room, 'r', [[p.id, 12]]);
    expect(room.frozen).toBe(false);
    expect(room.publicView().players.find((x) => x.id === p.id)!.points).toBe(12);
    expect(() => room.setSettings({ drinkMode: 'drinks', cap: 10 })).toThrow(/nouvelle partie/);
  });
});

describe('pause manuelle', () => {
  it('ne disparaît pas quand les fiches sont finies, et Reprendre ne valide pas les fiches (critère 38)', () => {
    const { room, a, clock } = onBoard();
    room.setPause('pause-00001', true);
    award(room, 'r1', [[a, 2]]);
    room.answerSheet(a, room.privateView(a).sheets[0]!.id, 'validated');
    expect(room.frozen).toBe(true);
    expect(room.pause.manual).toBe(true);
    award(room, 'r2', [[a, 1]]);
    room.setPause('resume-0001', false);
    expect(room.frozen).toBe(true); // la fiche reste à traiter
    expect(room.privateView(a).sheets).toHaveLength(1);
    room.answerSheet(a, room.privateView(a).sheets[0]!.id, 'skipped');
    expect(room.frozen).toBe(false);
    clock.set(clock.now + 1);
  });

  it('pendant la pause, le dé est refusé et rien n’arrive à échéance', () => {
    const { room, a } = onBoard();
    room.setPause('pause-00001', true);
    expect(() => room.boardRoll(a, 'roll-a-0001', 1)).toThrow(/pause/);
    expect(room.nextDeadline()).toBeNull();
    room.setPause('pause-00001', true); // même action rejouée : sans effet
    room.setPause('resume-0001', false);
    expect(room.boardRoll(a, 'roll-a-0001', 1)).toBeGreaterThan(0);
  });
});

describe('Passer (section 11.1)', () => {
  it('passe uniquement la fiche courante (la plus ancienne), sans toucher aux points', () => {
    const { room, a, b } = onBoard();
    award(room, 'r1', [[a, 2], [b, 3]]);
    const pts = room.publicView().players.map((p) => p.points);
    const skip = room.publicView().skip!;
    expect(skip.label).toBe('fiche de Alice');
    room.skip('skip-000001', skip.target);
    expect(room.privateView(a).sheets).toHaveLength(0);
    expect(room.privateView(b).sheets).toHaveLength(1);
    expect(room.frozen).toBe(true);
    expect(room.publicView().players.map((p) => p.points)).toEqual(pts);
  });

  it('dé d’un absent : tiré pour lui ; second appui sur la même étape refusé (critère 40)', () => {
    const { room, a, rng } = onBoard();
    rng.push(4);
    const target = room.publicView().skip!.target;
    expect(target).toBe('board:1:roll');
    room.skip('skip-000001', target);
    expect(room.board!.roll!.value).toBe(4);
    expect(room.board!.pawns[a]!.tile).toBe(4);
    expect(room.skip('skip-000001', target)).toMatch(/dé de Alice/); // retransmission : même réponse
    expect(() => room.skip('skip-000002', target)).toThrow(/déjà passée/);
  });

  it('animation : finie tout de suite, conséquence inchangée', () => {
    const { room, a, rng } = onBoard();
    rng.push(2);
    room.boardRoll(a, 'roll-a-0001', 1);
    expect(room.board!.step).toBe('move');
    room.skip('skip-000001', room.publicView().skip!.target);
    expect(room.board!.step).toBe('landed');
    expect(room.board!.pawns[a]!.tile).toBe(2);
    room.skip('skip-000002', room.publicView().skip!.target);
    expect(room.board!.step).toBe('roll');
    expect(room.board!.current).toBe(1);
    expect(room.board!.pawns[a]!.tile).toBe(2);
  });

  it('bifurcation bloquée : Chemin 1, le plus prudent, puis les cases restantes', () => {
    const { room, rng } = onBoard();
    // Jusqu'à la première bifurcation, en passant les tours des autres.
    for (let i = 0; i < 200 && room.board!.step !== 'fork'; i++) {
      rng.push(6);
      room.skip(`skip-loop-${i}`, room.publicView().skip!.target);
    }
    expect(room.board!.step).toBe('fork');
    const who = room.board!.order[room.board!.current]!;
    const prudent = room.board!.fork!.options[0].tiles[0];
    expect(room.publicView().skip!.label).toMatch(/Chemin 1/);
    room.skip('skip-fork-01', room.publicView().skip!.target);
    expect(room.board!.choice).toBe(0);
    expect(room.board!.step).toBe('move');
    // Le pion repart par la première case du Chemin 1.
    expect(room.board!.anim!.path[1]).toBe(prudent);
    expect(room.board!.pawns[who]!.trail).toContain(prudent);
  });

  it('pendant une pause manuelle, Passer ne fait rien (sauf une fiche)', () => {
    const { room, a } = onBoard();
    room.setPause('pause-00001', true);
    expect(room.publicView().skip).toBeNull();
    award(room, 'r1', [[a, 1]]);
    expect(room.publicView().skip!.label).toMatch(/fiche/);
  });
});

describe('sauvegarde et reprise après redémarrage', () => {
  it('reprend la partie, ses fiches et ses actions déjà jouées depuis le disque', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wii-cuite-'));
    let now = 5_000_000;
    const opts = { clock: () => now, demo: true };
    const reg1 = new RoomRegistry(scriptedRng([6, 4, 3]), opts, new RoomStore(dir));
    const room = reg1.create();
    const [p, q] = [room.join('Alice', 'petit-patron'), room.join('Bob', 'humain-grenouille')];
    [p, q].forEach((x) => room.setReady(x.id, true));
    room.start('start-0001');
    room.roll(p.id, 'order-p-0001', 1);
    room.roll(q.id, 'order-q-0001', 1);
    now = room.nextDeadline()!; room.tick(now);
    now = room.nextDeadline()!; room.tick(now);
    const v1 = room.boardRoll(p.id, 'roll-p-0001', 1);
    const deadline = room.board!.deadline!;
    room.award('r1', [{ playerId: q.id, points: 3, origin: { kind: 'player', playerId: p.id, label: 'Alice' }, reason: 'cadeau' }]);
    reg1.persist(room);
    const saved = JSON.parse(readFileSync(join(dir, `${room.code}.json`), 'utf8'));
    expect(saved.log.length).toBeGreaterThan(3);

    // Redémarrage : 30 s plus tard, nouveau registre, mêmes fichiers.
    now += 30_000;
    const reg2 = new RoomRegistry(scriptedRng([1]), opts, new RoomStore(dir));
    const [back] = reg2.restore(now);
    expect(back!.code).toBe(room.code);
    expect(back!.hostToken).toBe(room.hostToken);
    expect(back!.byToken(q.token)!.id).toBe(q.id);
    expect(back!.publicView().players.every((x) => !x.connected)).toBe(true);
    expect(back!.board!.roll!.value).toBe(v1);
    expect(back!.privateView(q.id).sheets[0]!.origin.name).toBe('Alice');
    // Le dé déjà joué n'est pas rejoué par une retransmission.
    expect(back!.boardRoll(p.id, 'roll-p-0001', 1)).toBe(v1);
    // Encore figée par la fiche : l'échéance reprendra là où elle en était.
    expect(back!.frozen).toBe(true);
    back!.answerSheet(q.id, back!.privateView(q.id).sheets[0]!.id, 'validated');
    expect(back!.board!.deadline).toBe(deadline + 30_000);
  });

  it('le temps serveur arrêté compte comme une pause', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wii-cuite-'));
    let now = 1_000;
    const reg1 = new RoomRegistry(scriptedRng([6, 4, 2]), { clock: () => now }, new RoomStore(dir));
    const room = reg1.create();
    const [p, q] = [room.join('Alice', 'petit-patron'), room.join('Bob', 'humain-grenouille')];
    [p, q].forEach((x) => room.setReady(x.id, true));
    room.start('start-0001');
    room.roll(p.id, 'order-p-0001', 1);
    room.roll(q.id, 'order-q-0001', 1);
    now = room.nextDeadline()!; room.tick(now);
    const introEnd = room.nextDeadline()!;
    reg1.persist(room);
    now += 600_000;
    const [back] = new RoomRegistry(scriptedRng([]), { clock: () => now }, new RoomStore(dir)).restore(now);
    expect(back!.nextDeadline()).toBe(introEnd + 600_000);
    expect(back!.board!.step).toBe('intro');
  });

  it('supprime les instantanés expirés', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wii-cuite-'));
    const reg = new RoomRegistry(scriptedRng([]), {}, new RoomStore(dir));
    const r = reg.create();
    r.lastActivity = Date.now() - 3 * 3600_000;
    reg.persist(r);
    expect(new RoomRegistry(scriptedRng([]), {}, new RoomStore(dir)).restore()).toHaveLength(0);
  });
});

describe('Réglages des mini-jeux', () => {
  it('bornés par le serveur, et partie refusée si aucun jeu n’est jouable', () => {
    let now = 1_000_000;
    const room = new Room('WXYZ', scriptedRng([]), { clock: () => now });
    const ps = [room.join('Alice', 'petit-patron'), room.join('Bob', 'humain-grenouille')];
    ps.forEach((p) => room.setReady(p.id, true));
    room.setSettings({ drinkMode: 'drinks', cap: 10, games: { pyramidRows: 99, enabled: ['imposteur'] } });
    expect(room.settings.games).toMatchObject({ pyramidRows: 9, enabled: ['imposteur'] });
    expect(room.canStart()).toMatchObject({ ok: false, reason: expect.stringMatching(/Imposteur demande 3/) });
    room.setSettings({ drinkMode: 'points', cap: 5, games: { enabled: ['quiz', 'imposteur'] } });
    expect(room.canStart().ok).toBe(true);
    expect(room.settings.games!.pyramidRows).toBe(9);
    now += 1;
  });
});
