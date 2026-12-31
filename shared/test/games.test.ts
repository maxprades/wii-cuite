import { describe, expect, it } from 'vitest';
import {
  GAMES, GAME_IDS, CARRE, PYRAMIDE, NONANTE, ROULETTE, JAMAIS, IMPOSTEUR, TRIBUNAL, PMU,
  carreDecks, nonanteDecks, pyramidRowsFor, imposteurRoundsFor, MAX_PLAYERS, CARRE_CROWD_CLAIMS, TRIBUNAL_CROWD_ROUNDS, applyCard, crossedTens, jamaisWheel, penaltyValue, legalMoves, settleBets, isValidBet, validCombos, carreCardsNeeded, pyramidCards,
  startGameSlot, gamePublic, DEFAULT_GAME_OPTIONS,
  JAMAIS_BANK, IMPOSTEUR_PAIRS, TRIBUNAL_PROMPTS, TRIBUNAL_ANSWERS, QUIZ_BANK, type GameDef,
} from '../src/index.ts';
import { harness, seeded } from './gameHarness.ts';

const P = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

/** Fait avancer un jeu uniquement par ses échéances (personne ne joue). */
function runIdle(def: GameDef, n: number, opts = {}, seed = 3) {
  const h = harness(def, P(n), opts, seed, def.teamable && n >= 4 ? [P(n).slice(0, n / 2 | 0), P(n).slice(n / 2 | 0)] : null);
  let guard = 0;
  while (!def.over(h.s)) { h.step(); if (++guard > 5000) throw new Error(`${def.id} ne se termine pas`); }
  return h;
}

describe('Registre', () => {
  it('les neuf jeux sont enregistrés', () => {
    for (const id of GAME_IDS) expect(GAMES[id]?.id, id).toBe(id);
  });
  it.each(GAME_IDS)('%s se termine seul (absents), de 2 à 15 joueurs, et Passer avance toujours', (id) => {
    const def = GAMES[id]!;
    for (let n = Math.max(2, def.min); n <= def.max; n++) {
      const h = runIdle(def, n, {}, n * 7);
      expect(def.skipLabel(h.s)).toBeNull();
      // Bots : jamais de fiche.
      for (const a of h.rec.awards) expect(a.playerId.startsWith('bot:'), `${id} ${a.playerId}`).toBe(false);
      // Même chose uniquement avec Passer.
      const k = harness(def, P(n), {}, n);
      let g = 0;
      while (!def.over(k.s)) { expect(def.skipLabel(k.s)).not.toBeNull(); k.skip(); if (++g > 5000) throw new Error('boucle'); }
    }
  });
});

describe('Règles affichées', () => {
  const shown = (id: 'roulette' | 'quiz', o = {}) => {
    const host = { order: P(3), turn: 1, game: null, recentGames: [], seen: {}, deadline: null };
    startGameSlot(host, 0, { ...seeded(), opts: { ...DEFAULT_GAME_OPTIONS, enabled: [id], ...o } });
    return gamePublic(host.game)!.rules[0]!;
  };
  it('le nombre de lancers et de questions suit les réglages', () => {
    expect(shown('roulette')).toMatch(/^3 lancers\./);
    expect(shown('roulette', { rouletteSpins: 1 })).toMatch(/^1 lancer\./);
    expect(shown('quiz', { quizQuestions: 15 })).toMatch(/^15 questions,/);
  });
});

describe('J’ai déjà : phrase maison', () => {
  it('tombe une seule fois dans la première manche, puis pas dans les suivantes', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const h = harness(JAMAIS, P(3), {}, seed);
      const frogs = (s: typeof h.s) => s.items.filter((x) => x.text.includes('grenouille')).length;
      expect(h.s.items).toHaveLength(10);
      expect(new Set(h.s.items.map((x) => x.id)).size).toBe(10);
      expect(frogs(h.s)).toBe(1);
      for (let i = 0; i < 5; i++) expect(frogs(JAMAIS.start(P(3), null, h.io()))).toBe(0);
    }
  });
});

describe('Premier mini-jeu de la partie', () => {
  const draw = (recentGames: string[], seen: Record<string, string[]>, seed: number) => {
    const host = { order: P(3), turn: 1, game: null as any, recentGames: recentGames as any, seen, deadline: null };
    startGameSlot(host, 0, { ...seeded(seed), opts: DEFAULT_GAME_OPTIONS });
    return gamePublic(host.game)!.id;
  };
  it('c’est toujours le Quiz, puis le hasard reprend', () => {
    const seeds = Array.from({ length: 30 }, (_, i) => i + 1);
    expect(new Set(seeds.map((x) => draw([], {}, x)))).toEqual(new Set(['quiz']));
    expect(new Set(seeds.map((x) => draw(['quiz'], { quiz: ['x'] }, x))).size).toBeGreaterThan(3);
  });
});

describe('À 15 joueurs', () => {
  it('tous les jeux acceptent 15 joueurs', () => {
    for (const id of GAME_IDS) expect(GAMES[id]!.max, id).toBe(MAX_PLAYERS);
  });
  it('Carré : deux paquets, trois cartes chacun, et la carte se joue dès la 3e annonce', () => {
    expect([carreDecks(4, 6), carreDecks(5, 6), carreDecks(4, 15), carreDecks(5, 15)]).toEqual([1, 1, 2, 2]);
    const h = harness(CARRE, P(15), { carreSize: 5 });
    for (const p of P(15)) expect(h.priv(p).slots).toHaveLength(3);
    h.step(); h.step();
    for (let i = 0; i < CARRE_CROWD_CLAIMS; i++) {
      expect(h.s.phase).toBe('announce');
      h.act(`p${14 - i}`, { claim: { target: 'p0', slot: 0 } });
    }
    expect(h.s.phase).toBe('decide');
    expect(h.s.claims.map((c) => c.by)).toEqual(['p12', 'p13', 'p14']);
    expect(() => h.act('p5', { claim: { target: 'p0', slot: 0 } })).toThrow();
  });
  it('99 : deux paquets, identifiants de cartes uniques', () => {
    expect([nonanteDecks(6), nonanteDecks(7)]).toEqual([1, 2]);
    const h = harness(NONANTE, P(15), { hand99: 3, joker99: true });
    const ids = [...h.s.deck, ...Object.values(h.s.hands).flat()].map((c) => c.id);
    expect(ids).toHaveLength(106);
    expect(new Set(ids).size).toBe(106);
  });
  it('Pyramide : au moins une carte par joueur, même au plus petit réglage', () => {
    expect([pyramidRowsFor(3, 6), pyramidRowsFor(3, 15), pyramidRowsFor(6, 15)]).toEqual([3, 5, 6]);
    expect(harness(PYRAMIDE, P(15), { pyramidRows: 3 }).s.slots.length).toBeGreaterThanOrEqual(15);
  });
  it('Tribunal : six audiences, six juges différents', () => {
    const h = harness(TRIBUNAL, P(15));
    const judges = new Set<string>();
    while (!TRIBUNAL.over(h.s)) { judges.add(h.s.judge); h.step(); }
    expect(h.s.rounds).toBe(TRIBUNAL_CROWD_ROUNDS);
    expect(judges.size).toBe(TRIBUNAL_CROWD_ROUNDS);
  });
  it('Imposteur : moins de manches quand on est nombreux', () => {
    expect([imposteurRoundsFor(3, 6), imposteurRoundsFor(3, 8), imposteurRoundsFor(1, 8), imposteurRoundsFor(3, 15)]).toEqual([3, 2, 1, 1]);
  });
});

describe('Le Carré', () => {
  it('cartes suffisantes jusqu’à 5 × 5 et 6 joueurs', () => {
    expect(carreCardsNeeded(5, 6)).toBeLessThanOrEqual(52);
  });
  it('mémorisation puis cartes cachées, emplacements stables', () => {
    const h = harness(CARRE, P(3));
    expect(h.priv('p0').slots.every(Boolean)).toBe(true);
    const before = JSON.stringify(h.s.hands.p0);
    h.step(); // fin mémo → flip
    expect(h.priv('p0').slots.every((x: unknown) => x === null)).toBe(true);
    expect(JSON.stringify(h.s.hands.p0)).toBe(before);
    expect(h.pub().grid.filter((c: { card: unknown }) => c.card).length).toBe(1);
    // rangée du bas = 1, sommet = N
    expect(h.pub().grid[0].value).toBe(1);
    expect(h.pub().grid[15].value).toBe(4);
  });
  it('bluff autorisé, résolu seulement à la contestation, carte remplacée au même emplacement', () => {
    const h = harness(CARRE, P(3), {}, 11);
    h.step(); h.step(); // announce
    const rank = h.s.grid[0]!.card.rank;
    const slot = h.s.hands.p0!.findIndex((c) => c.rank !== rank);
    h.act('p0', { claim: { target: 'p1', slot } }); // bluff
    expect(() => h.act('p0', { pass: true })).toThrow(/Une seule/);
    expect(JSON.stringify(h.pub())).not.toContain(JSON.stringify(h.s.hands.p0![slot]));
    h.act('p1', { pass: true }); h.act('p2', { pass: true });
    expect(h.s.phase).toBe('decide');
    expect(h.priv('p1').mustDecide).toBe(true);
    const old = h.s.hands.p0![slot]!;
    h.act('p1', { verdict: 'menteur' });
    expect(h.s.result).toMatchObject({ truthful: false, loser: 'p0', amount: 1, shown: old });
    expect(h.rec.awards).toEqual([expect.objectContaining({ playerId: 'p0', points: 1 })]);
    expect(h.s.hands.p0![slot]).not.toEqual(old);
    expect(h.priv('p0').slots[slot]).toEqual(h.s.hands.p0![slot]);
    expect(h.priv('p0').slots.filter(Boolean).length).toBe(1);
    h.step(); // fin résultat → carte suivante
    expect(h.priv('p0').slots.filter(Boolean).length).toBe(0);
  });
  it('« Je te crois » : la cible reçoit la valeur, rien n’est montré', () => {
    const h = harness(CARRE, P(2), {}, 5);
    h.step(); h.step();
    h.act('p0', { claim: { target: 'p1', slot: 2 } });
    h.act('p1', { pass: true });
    h.act('p1', { verdict: 'crois' });
    expect(h.s.result).toMatchObject({ shown: null, loser: 'p1' });
  });
  it('aucune carte active dans la défausse, 52 cartes au total', () => {
    const h = harness(CARRE, P(6), { carreSize: 5 }, 9);
    h.step();
    while (!CARRE.over(h.s)) {
      if (h.s.phase === 'announce') {
        for (const p of P(6)) h.act(p, { claim: { target: p === 'p0' ? 'p1' : 'p0', slot: 1 } });
      }
      if (h.s.phase === 'decide') h.act(h.s.claims[h.s.qi]!.target, { verdict: 'menteur' });
      else h.step();
      const active = [...Object.values(h.s.hands).flat(), ...h.s.grid.slice(h.s.idx + (h.s.phase === 'done' ? 1 : 0)).map((c) => c.card)];
      const all = [...active, ...h.s.deck, ...h.s.discard].map((c) => `${c.rank}-${c.suit}`);
      expect(new Set(all).size).toBe(52);
      expect(all.length).toBe(52);
    }
  });
});

describe('La Pyramide', () => {
  it('3 à 9 rangées, valeurs 1 à R', () => {
    expect(pyramidCards(6)).toBe(21);
    const h = harness(PYRAMIDE, P(2), { pyramidRows: 12 });
    expect(h.s.rows).toBe(9);
    expect(h.s.slots.length).toBe(45);
  });
  it('cumul transmis, échec = cumul + rangée puis remise à zéro', () => {
    const h = harness(PYRAMIDE, P(2), { pyramidRows: 3 });
    const col = (i: number) => (h.s.slots[i]!.card.suit === 1 || h.s.slots[i]!.card.suit === 2 ? 'rouge' : 'noir');
    const wrong = (i: number) => (col(i) === 'rouge' ? 'noir' : 'rouge');
    h.act('p0', { slot: 3, color: col(3) }); // rangée 2 juste
    expect(h.s.cumul).toBe(2);
    h.step();
    expect(h.s.active).toBe('p1');
    h.act('p1', { slot: 5, color: wrong(5) }); // sommet faux
    expect(h.rec.awards).toEqual([expect.objectContaining({ playerId: 'p1', points: 5 })]);
    expect(h.s.cumul).toBe(0);
  });
  it('aucune main personnelle', () => {
    const h = harness(PYRAMIDE, P(3));
    expect(h.priv('p0')).toBeNull();
  });
});

describe('Le 99', () => {
  const c = (rank: number) => ({ id: `${rank}`, rank, suit: 0 });
  it('effets des cartes', () => {
    expect(applyCard(50, c(14), 11)).toBe(61);
    expect(applyCard(50, c(11))).toBe(40);
    expect(applyCard(50, c(12))).toBe(50);
    expect(applyCard(13, c(13))).toBe(70);
    expect(applyCard(5, c(11))).toBe(-5);
    expect(legalMoves(95, c(14)).map((m) => m.choice)).toEqual([1]);
  });
  it('pénalité = carte la plus faible (figures 10, As 1)', () => {
    expect([c(13), c(12), c(11)].map(penaltyValue)).toEqual([10, 10, 10]);
    expect(penaltyValue(c(14))).toBe(1);
  });
  it('2 humains → 1 bot ; 3 humains → aucun', () => {
    expect(harness(NONANTE, P(2)).s.players).toEqual(['p0', 'p1', 'bot:0']);
    expect(harness(NONANTE, P(3)).s.players).toEqual(P(3));
  });
  it('fin au premier humain perdant, dizaine exacte → distribution', () => {
    const h = runIdle(NONANTE, 3, {}, 4);
    const losers = h.rec.awards.filter((a) => a.key === 'perdant');
    expect(losers.length).toBe(1);
    for (const g of h.rec.gives) expect(g.amount).toBeGreaterThan(0);
  });
  it('Roi de 13 à 70 donne 7 ; Roi sur 70 ne redonne rien', () => {
    const h = harness(NONANTE, P(3));
    h.s.total = 13; h.s.hands.p0 = [{ id: 'K', rank: 13, suit: 0 }, ...h.s.hands.p0!.slice(1)];
    h.act('p0', { card: 'K' });
    expect(h.rec.gives.at(-1)).toMatchObject({ giver: 'p0', amount: 7 });
    h.step();
    h.s.hands.p1 = [{ id: 'K2', rank: 13, suit: 1 }, ...h.s.hands.p1!.slice(1)];
    const n = h.rec.gives.length;
    h.act('p1', { card: 'K2' });
    expect(h.rec.gives.length).toBe(n);
  });
  it('dizaine dépassée : on boit ses dizaines ; pile : on distribue ; 99 pile : cul sec', () => {
    expect(crossedTens(18, 23)).toBe(2);
    expect(crossedTens(18, 20)).toBe(0);
    expect(crossedTens(21, 25)).toBe(0);
    expect(crossedTens(88, 95)).toBe(9);
    expect(crossedTens(91, 99)).toBe(0);
    expect(crossedTens(35, 25)).toBe(0);
    const h = harness(NONANTE, P(3));
    expect(h.s.hands.p0!.length).toBe(2);
    h.s.total = 18; h.s.hands.p0 = [{ id: 'five', rank: 5, suit: 0 }, ...h.s.hands.p0!.slice(1)];
    h.act('p0', { card: 'five' });
    expect(h.rec.awards.at(-1)).toMatchObject({ playerId: 'p0', points: 2 });
    h.step();
    h.s.total = 90; h.s.hands.p1 = [{ id: 'nine', rank: 9, suit: 0 }, ...h.s.hands.p1!.slice(1)];
    h.act('p1', { card: 'nine' });
    expect(h.rec.awards.at(-1)).toMatchObject({ playerId: 'p1', points: 10, reason: expect.stringMatching(/CUL SEC/) });
  });
  it('carte qui ferait dépasser = défaite, total inchangé', () => {
    const h = harness(NONANTE, P(3));
    h.s.total = 95; h.s.hands.p0 = [{ id: 'nine', rank: 9, suit: 0 }, { id: 'three', rank: 3, suit: 0 }, { id: 'eight', rank: 8, suit: 0 }];
    h.act('p0', { card: 'nine' });
    expect(h.s.total).toBe(95);
    expect(h.rec.awards).toEqual([expect.objectContaining({ playerId: 'p0', points: 3 })]);
  });
});

describe('Roulette', () => {
  it('combinaisons valides du tapis', () => {
    expect(validCombos('plein').length).toBe(37);
    expect(isValidBet({ kind: 'cheval', numbers: [1, 2], stake: 1 })).toBe(true);
    expect(isValidBet({ kind: 'cheval', numbers: [1, 5], stake: 1 })).toBe(false);
  });
  it('paris perdus comptés, gains rendus', () => {
    const rouge = validCombos('rouge')[0]!;
    const r = settleBets([{ kind: 'rouge', numbers: rouge, stake: 1 }, { kind: 'plein', numbers: [7], stake: 1 }], 7);
    expect(r.lost).toBe(0);
    expect(r.won).toBe(2 + 36);
    const z = settleBets([{ kind: 'rouge', numbers: rouge, stake: 2 }], 0);
    expect(z.lost).toBe(2);
  });
  it('mise limitée', () => {
    const h = harness(ROULETTE, P(2));
    if (h.s.phase !== 'bet') h.step();
    expect(() => h.act('p0', { bets: [{ kind: 'rouge', numbers: validCombos('rouge')[0], stake: 2 }, { kind: 'plein', numbers: [3], stake: 2 }] })).toThrow(/Mise/);
  });
});

describe('Jamais, Imposteur, Tribunal, PMU', () => {
  it('J’ai déjà : un choix verrouillé par affirmation', () => {
    const h = harness(JAMAIS, P(3));
    if (h.s.phase !== 'vote') h.step();
    h.act('p0', { vote: 'deja' });
    expect(() => h.act('p0', { vote: 'jamais' })).toThrow(/verrouillé/);
  });
  it('J’ai déjà : la roulette a une part par joueur de chaque groupe', () => {
    expect(jamaisWheel(0, 0)).toEqual(['deja', 'jamais']);
    expect(jamaisWheel(3, 0)).toEqual(['deja', 'deja', 'deja']);
    const w = jamaisWheel(4, 1);
    expect(w.filter((x) => x === 'deja')).toHaveLength(4);
    expect(w.filter((x) => x === 'jamais')).toHaveLength(1);
    const h = harness(JAMAIS, P(4));
    if (h.s.phase !== 'vote') h.step();
    h.act('p0', { vote: 'deja' }); h.act('p1', { vote: 'deja' }); h.act('p2', { vote: 'deja' }); h.act('p3', { vote: 'pass' });
    h.step();
    expect(h.s.wheel).toEqual(['deja', 'deja', 'deja']);
    expect(h.s.target).toBe('deja');
  });
  it('Imposteur : le mot de l’imposteur n’est pas public', () => {
    const h = harness(IMPOSTEUR, P(4));
    const pub = JSON.stringify(h.pub());
    expect(pub).not.toContain(h.s.words.odd || '§§');
    expect(h.priv(h.s.impostor)).toBeTruthy();
  });
  it('Tribunal : bots jusqu’à 4 participants, juge humain', () => {
    const h = harness(TRIBUNAL, P(2));
    expect(h.s.players.length).toBe(4);
    expect(h.s.judge.startsWith('bot:')).toBe(false);
    expect(h.s.rounds).toBe(4);
  });
  it('PMU : ticket à deux cartes différentes, sans As', () => {
    const h = harness(PMU, P(2));
    if (h.s.phase !== 'pick') h.step();
    expect(() => h.act('p0', { horse: 1, cards: [{ rank: 14, suit: 0 }, { rank: 3, suit: 1 }] })).toThrow(/As/);
    expect(() => h.act('p0', { horse: 1, cards: [{ rank: 3, suit: 1 }, { rank: 3, suit: 1 }] })).toThrow(/différentes/);
    h.act('p0', { horse: 1, cards: [{ rank: 3, suit: 1 }, { rank: 4, suit: 1 }] });
  });
});

describe('Banques de contenu (section 13)', () => {
  it('volumes minimum', () => {
    expect(TRIBUNAL_PROMPTS.length).toBeGreaterThanOrEqual(100);
    expect(TRIBUNAL_ANSWERS.length).toBeGreaterThanOrEqual(500);
    expect(JAMAIS_BANK.length).toBeGreaterThanOrEqual(250);
    expect(QUIZ_BANK.length).toBeGreaterThanOrEqual(250);
    expect(IMPOSTEUR_PAIRS.length).toBeGreaterThanOrEqual(150);
  });
  it('pas de doublons', () => {
    for (const bank of [TRIBUNAL_PROMPTS, TRIBUNAL_ANSWERS, JAMAIS_BANK]) {
      const t = bank.map((x) => x.text.toLowerCase().trim());
      expect(new Set(t).size).toBe(t.length);
    }
    const q = QUIZ_BANK.map((x) => x.q.toLowerCase());
    expect(new Set(q).size).toBe(q.length);
    const w = IMPOSTEUR_PAIRS.map((x) => [x.a, x.b].sort().join('|').toLowerCase());
    expect(new Set(w).size).toBe(w.length);
  });
  it('chaque phrase du Tribunal a un blanc', () => {
    for (const p of TRIBUNAL_PROMPTS) expect(p.text, p.id).toContain('____');
  });
});

describe('Réglages avant partie (section 14)', () => {
  it('bornes et filtrage des réglages venus du Mac', async () => {
    const { sanitizeGameOptions } = await import('../src/index.ts');
    expect(sanitizeGameOptions({ pyramidRows: 42, carreSize: 1, enabled: ['quiz', 'nimporte' as never], mysteryFreq: 'jamais' as never, teams: false }))
      .toEqual({ pyramidRows: 9, carreSize: 3, enabled: ['quiz'], teams: false });
  });
  it('fréquence des mystères : plus d’emplacements quand elle monte', async () => {
    const { placeMysteries, MYSTERY_FREQ_SHARE } = await import('../src/index.ts');
    const { seeded } = await import('./gameHarness.ts');
    const n = (f: 'rare' | 'normal' | 'frequent') => placeMysteries(seeded(2), [], MYSTERY_FREQ_SHARE[f]).spots.length;
    expect(n('rare')).toBeLessThan(n('normal'));
    expect(n('normal')).toBeLessThan(n('frequent'));
  });
});
