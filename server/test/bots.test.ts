import { describe, expect, it } from 'vitest';
import { GAME_IDS, LOBBY_BOT_IDS, pendingSheets, type GameId } from '@wii-cuite/shared';
import { Room } from '../src/room.ts';
import { seededDiceRng } from '../src/rng.ts';

/** Salle : 2 humains + 2 bots du salon, horloge manuelle, téléphones des humains absents. */
function withBots(seed = 7, bots = 2) {
  let now = 1_000_000;
  const room = new Room('BOTS', seededDiceRng(seed), { clock: () => now, demo: true, presence: () => false });
  const a = room.join('Alice', 'petit-patron');
  const b = room.join('Bob', 'humain-grenouille');
  room.setBots(bots);
  [a, b].forEach((p) => room.setReady(p.id, true));
  const acts: string[] = [];
  const r = room as unknown as { botAct: (i: { key: string; bot: string }, ...x: unknown[]) => void };
  const orig = r.botAct.bind(room);
  r.botAct = (i, ...x) => { acts.push(i.key); orig(i, ...x); };
  /**
   * Fait avancer la partie : échéances (bots compris), fiches des humains
   * validées, et Passer pour les étapes qui attendent un humain.
   */
  const step = () => {
    const sheets = pendingSheets(room.ledger);
    if (sheets.length) { const s = sheets.sort((x, y) => x.createdAt - y.createdAt)[0]!; room.answerSheet(s.playerId, s.id, 'validated'); return; }
    const d = room.nextDeadline();
    if (d !== null) { now = Math.max(now, d); room.tick(now); return; }
    const plan = room.publicView().skip;
    if (plan) room.skip(`skip-${room.version}-${now}`, plan.target);
  };
  return { room, a: a.id, b: b.id, acts, step, get now() { return now; } };
}

describe('bots du salon', () => {
  it('s’ajoutent et se retirent sur le Mac, toujours prêts, sans compter comme humains', () => {
    let now = 1;
    const room = new Room('BOTS', seededDiceRng(1), { clock: () => now });
    const a = room.join('Alice', 'petit-patron');
    room.setBots(2);
    expect(room.players.map((p) => p.id)).toEqual([a.id, ...LOBBY_BOT_IDS]);
    expect(room.bots.every((p) => p.ready)).toBe(true);
    room.setReady(a.id, true);
    // Un humain + deux bots : pas assez d'humains.
    expect(room.canStart()).toMatchObject({ ok: false, reason: expect.stringMatching(/sans compter les bots/) });
    // Un nouvel humain se place devant les bots ; il peut prendre l'avatar d'un bot, qui en change.
    const botAvatar = room.bots[0]!.avatarId;
    const b = room.join('Bob', botAvatar);
    expect(room.players.map((p) => p.id)).toEqual([a.id, b.id, ...LOBBY_BOT_IDS]);
    expect(room.bots[0]!.avatarId).not.toBe(botAvatar);
    room.setReady(b.id, true);
    expect(room.canStart()).toEqual({ ok: true });
    const view = room.publicView().players;
    expect(view.filter((p) => p.bot).map((p) => p.connected)).toEqual([true, true]);
    room.setBots(1);
    expect(room.bots.map((p) => p.id)).toEqual([LOBBY_BOT_IDS[0]]);
    room.remove(LOBBY_BOT_IDS[0]);
    expect(room.bots).toHaveLength(0);
    now++;
  });

  it('jouent seuls toute une partie : ordre, dé, chemins, cases, mystères', () => {
    const t = withBots(11);
    t.room.start('start-0001');
    for (let i = 0; i < 6000 && !t.room.board?.winner; i++) t.step();
    expect(t.room.board?.winner).toBeTruthy();
    expect(t.acts.some((k) => k.startsWith('order:'))).toBe(true);
    expect(t.acts.some((k) => k.startsWith('roll:'))).toBe(true);
    // Les bots ne laissent jamais de fiche en attente.
    expect(pendingSheets(t.room.ledger).filter((s) => s.playerId.startsWith('bot:'))).toHaveLength(0);
  });

  it.each(GAME_IDS.filter((g) => g !== 'imposteur'))('participent au mini-jeu %s', (game: GameId) => {
    const t = withBots(23);
    t.room.start('start-0001');
    for (let i = 0; i < 200 && t.room.board?.step !== 'roll'; i++) t.step();
    expect(t.room.board?.step).toBe('roll');
    t.room.demoLand('demo-0001', 'minijeu', game);
    expect(t.room.board!.game!.id).toBe(game);
    const players: string[][] = [];
    for (let i = 0; i < 8000 && t.room.board?.step === 'minigame'; i++) {
      const st = t.room.board.game?.state as { players?: string[] } | null;
      if (st?.players && !players.length) players.push(st.players);
      t.step();
    }
    expect(t.room.board!.step).not.toBe('minigame');
    // Les bots du salon sont des participants du jeu.
    expect(players[0]).toEqual(expect.arrayContaining([...LOBBY_BOT_IDS]));
    // Tribunal et 99 font jouer leurs bots eux-mêmes ; les autres jeux passent par les bots du salon.
    if (game !== 'tribunal' && game !== 'nonante') expect(t.acts.some((k) => k.startsWith('g:'))).toBe(true);
  });

  it.each(['select', 'play'])('le Mac peut arrêter tout le mini-jeu (%s) et revenir au plateau', (when) => {
    const t = withBots(31);
    t.room.start('start-0001');
    for (let i = 0; i < 200 && t.room.board?.step !== 'roll'; i++) t.step();
    t.room.demoLand('demo-0001', 'minijeu', 'quiz');
    const turn = t.room.board!.turn;
    for (let i = 0; i < 50 && when === 'play' && t.room.board!.game!.phase !== 'play'; i++) t.step();
    expect(t.room.board!.game!.phase).toBe(when);
    expect(() => t.room.publicView()).not.toThrow();
    t.room.abortGame('abort-0001');
    t.room.abortGame('abort-0001');
    expect(t.room.board!.step).not.toBe('minigame');
    expect(t.room.board!.turn).toBe(turn + 1);
    expect(() => t.room.abortGame('abort-0002')).toThrow(/Aucun mini-jeu/);
  });

  it('l’Imposteur reste réservé aux humains (il en faut 3)', () => {
    const t = withBots(5);
    t.room.start('start-0001');
    for (let i = 0; i < 200 && t.room.board?.step !== 'roll'; i++) t.step();
    t.room.demoLand('demo-0001', 'minijeu', 'imposteur');
    expect(t.room.board!.game?.id ?? null).not.toBe('imposteur');
  });
});
