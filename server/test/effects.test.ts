import { describe, expect, it } from 'vitest';
import { BOARD, TRAPS, advance, startPawn, type Pawn, type TileKind } from '@wii-cuite/shared';
import { Room } from '../src/room.ts';
import { scriptedRng } from './helpers.ts';

function pawnAt(tile: number): Pawn {
  let p = startPawn();
  for (let g = 0; p.tile !== tile && g < 500; g++) {
    const r = advance(p, 1, 1);
    p = r.kind === 'fork' ? advance(r.pawn, 1, 1).pawn : r.pawn;
  }
  return p;
}

/** Salle de 3 joueurs ; le premier vient de s'arrêter sur une case du type demandé. */
function landed(kind: TileKind) {
  let now = 1_000_000;
  const rng = scriptedRng([6, 4, 2]);
  const room = new Room('ABCD', rng, { clock: () => now });
  const ps = [room.join('Alice', 'petit-patron'), room.join('Bob', 'humain-grenouille'), room.join('Chloé', 'pigeon-boxeur')];
  ps.forEach((p) => room.setReady(p.id, true));
  room.start('start-0001');
  ps.forEach((p, i) => room.roll(p.id, `order-${i}-0001`, 1));
  const flush = () => { const d = room.nextDeadline(); if (d !== null) { now = d; room.tick(now); } };
  flush(); flush();
  const b = room.board!;
  const a = b.order[0]!;
  const tile = BOARD.tiles.find((t) => t.kind === kind)!.id;
  b.pawns[a] = pawnAt(tile);
  b.step = 'landed';
  b.landed = { tile, kind, bounced: 0 };
  b.deadline = now;
  room.tick(now);
  return { room, a, others: b.order.slice(1), flush, get now() { return now; }, set now(v) { now = v; } };
}

describe('cases du plateau côté serveur', () => {
  it('ne publie jamais la réponse attendue d’un défi', () => {
    const { room } = landed('defi');
    expect(room.board!.step).toBe('effect');
    expect(room.board!.secret).not.toBeNull();
    const pub = room.publicView();
    expect(pub.board!.secret).toBeUndefined();
    expect(JSON.stringify(pub)).not.toContain('"correct"');
    expect(JSON.stringify(pub)).not.toContain('envelopeGive');
  });

  it('un défi raté crée une fiche de 2 et met la partie en pause', () => {
    const ctx = landed('defi');
    const { room, a } = ctx;
    // Va jusqu'à la phase de jeu (en sautant la mémorisation éventuelle).
    while (room.board!.effect!.phase !== 'play') ctx.flush();
    const e = room.board!.effect!;
    const wrong = e.defi!.game === 'memoire' ? { sequence: [9 % 4] } : e.defi!.game === 'reflexe' ? { early: true } : { choice: (room.board!.secret!.correct! + 1) % 4 };
    room.boardEffect(a, 'fx-a-00000001', room.board!.turn, { type: 'answer', answer: wrong });
    // Double appui : même identifiant, aucune seconde fiche.
    room.boardEffect(a, 'fx-a-00000001', room.board!.turn, { type: 'answer', answer: wrong });
    const sheets = room.privateView(a).sheets;
    expect(sheets).toHaveLength(1);
    expect(sheets[0]).toMatchObject({ amount: 2, origin: { kind: 'event' } });
    expect(room.frozen).toBe(true);
    room.answerSheet(a, sheets[0]!.id, 'skipped');
    expect(room.frozen).toBe(false);
    ctx.flush();
    expect(room.board!.step).toBe('roll');
    expect(room.board!.current).toBe(1);
  });

  it('en mode points seuls, un échec donne des points et aucune fiche', () => {
    const ctx = landed('attribution');
    const { room, a } = ctx;
    room.settings = { drinkMode: 'points', cap: 10 };
    const e = room.board!.effect!;
    ctx.flush();
    if (e.outcome!.mode === 'take') {
      expect(room.publicView().players.find((p) => p.id === a)!.points).toBe(e.outcome!.amount);
      expect(room.frozen).toBe(false);
    }
    expect(room.privateView(a).sheets).toEqual([]);
  });

  it('une distribution crée la fiche du destinataire, avec le nom du donneur', () => {
    const ctx = landed('hasard');
    const { room, a, others } = ctx;
    const b = room.board!;
    b.effect!.hasard = { game: 'de' };
    ctx.room['rng' as never] = scriptedRng([6]) as never;
    room.boardEffect(a, 'fx-a-00000002', b.turn, { type: 'go' });
    ctx.flush();
    expect(b.effect!.phase).toBe('give');
    expect(() => room.boardEffect(others[0]!, 'fx-b-00000001', b.turn, { type: 'give', to: others[1]! })).toThrow(/pas ton tour/);
    room.boardEffect(a, 'fx-a-00000003', b.turn, { type: 'give', to: others[1]! });
    const sheet = room.privateView(others[1]!).sheets[0]!;
    expect(sheet).toMatchObject({ amount: 2, origin: { kind: 'player', playerId: a, name: 'Alice' } });
  });

  it('Passer annule une distribution et ne vise que l’étape affichée', () => {
    const ctx = landed('hasard');
    const { room, a } = ctx;
    const b = room.board!;
    b.effect!.hasard = { game: 'de' };
    ctx.room['rng' as never] = scriptedRng([5]) as never;
    const waitTarget = room.publicView().skip!.target;
    room.skip('skip-00000001', waitTarget); // tirage fait pour lui
    expect(b.effect!.hasard!.value).toBe(5);
    expect(() => room.skip('skip-00000002', waitTarget)).toThrow(/déjà passée/);
    ctx.flush();
    expect(b.effect!.phase).toBe('give');
    room.skip('skip-00000003', room.publicView().skip!.target);
    expect(b.effect!.result).toMatchObject({ skipped: true });
    expect(room.privateView(a).sheets).toEqual([]);
    expect(room.frozen).toBe(false);
  });

  it('un piège recule le pion et passe au joueur suivant sans autre effet', () => {
    const ctx = landed('piege');
    const { room, a } = ctx;
    const tile = BOARD.tiles.find((t) => t.kind === 'piege')!.id;
    expect(room.board!.effect!.title).toBe(TRAPS.get(tile)!.title);
    expect(room.board!.pawns[a]!.tile).not.toBe(tile);
    ctx.flush();
    expect(room.board!.step).toBe('roll');
    expect(room.board!.current).toBe(1);
  });

  it('reprend une partie enregistrée au bloc 3 (sans effet de case)', () => {
    const { room } = landed('normal');
    const snap = JSON.parse(JSON.stringify(room.snapshot()));
    delete snap.board.effect;
    delete snap.board.secret;
    const r = Room.restore(snap, scriptedRng([]), {});
    expect(r.board!.effect).toBeNull();
    expect(r.board!.secret).toBeNull();
  });
});

describe('démonstration des cases (WII_DEMO=1)', () => {
  it('pose le joueur actif sur chaque sorte de case, y compris sur un chemin prudent', () => {
    let now = 1_000_000;
    const room = new Room('ABCD', scriptedRng([6, 4, 2]), { clock: () => now, demo: true });
    const ps = [room.join('Alice', 'petit-patron'), room.join('Bob', 'humain-grenouille')];
    ps.forEach((p) => room.setReady(p.id, true));
    room.start('start-0001');
    ps.forEach((p, i) => room.roll(p.id, `order-${i}-0001`, 1));
    const flush = () => { const d = room.nextDeadline(); if (d !== null) { now = d; room.tick(now); } };
    flush(); flush();
    const kinds = ['defi', 'hasard', 'attribution', 'piege', 'hasard', 'defi', 'hasard', 'attribution', 'hasard'] as const;
    kinds.forEach((kind, i) => {
      room.demoLand(`demo-${i}-0000000`, kind);
      expect(room.board!.step).toBe('effect');
      expect(room.board!.effect!.kind).toBe(kind);
      for (let g = 0; g < 30 && room.board!.step !== 'roll'; g++) {
        const sk = room.publicView().skip;
        if (sk) room.skip(`skip-${i}-${g}-000000`, sk.target);
        flush();
      }
      expect(room.board!.step).toBe('roll');
    });
  });
});
