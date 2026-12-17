/**
 * Carte dessinée de l'île (cahier des charges, section 4.1).
 *
 * L'île est une montagne en terrasses : plage → jungle → ruines → volcan → sommet.
 * Le parcours tourne en spirale en montant ; chaque terrasse est reliée à la
 * suivante par un escalier. Quatre bifurcations à deux choix se rejoignent :
 * un chemin prudent, plus long, et un chemin risqué, plus court, chargé de
 * cases personnelles.
 *
 * Les positions sont décrites en coordonnées polaires (angle en degrés, rayon,
 * hauteur) puis converties en x/y/z. Le serveur n'utilise que le graphe ; le Mac
 * utilise aussi les positions pour la scène 3D.
 */

export type Zone = 'plage' | 'jungle' | 'ruines' | 'volcan' | 'sommet';
export type TileKind =
  | 'depart' | 'normal' | 'minijeu' | 'piege' | 'defi' | 'hasard' | 'attribution' | 'autoroute' | 'arrivee';
/** Support de la case : sol, escalier taillé, ponton sur l'eau, pont de corde. */
export type Deck = 'sol' | 'escalier' | 'ponton' | 'pont';

export interface Tile {
  id: number;
  kind: TileKind;
  zone: Zone;
  deck: Deck;
  /** Position du centre du dessus de la case (x, y, z). */
  pos: [number, number, number];
  next: number[];
  prev: number[];
}

export interface Fork {
  /** Case d'embranchement (deux suivantes). */
  at: number;
  /** Case où les deux chemins se rejoignent. */
  merge: number;
  /** Chemin 1 = prudent, Chemin 2 = risqué. Cases entre `at` et `merge`, exclues. */
  paths: [number[], number[]];
  name: string;
}

/** Hauteur du dessus de chaque terrasse et rayon de son bord. */
export const TIERS: { zone: Zone; y: number; radius: number }[] = [
  { zone: 'plage', y: 0.6, radius: 27 },
  { zone: 'jungle', y: 3.6, radius: 20.6 },
  { zone: 'ruines', y: 6.6, radius: 15 },
  { zone: 'volcan', y: 9.6, radius: 10.2 },
  { zone: 'sommet', y: 12.6, radius: 4.6 },
];
const TILE_LIFT = 0.28;
const [Y0, Y1, Y2, Y3, Y4] = TIERS.map((t) => t.y + TILE_LIFT) as [number, number, number, number, number];
/** Bord visuel de chaque terrasse (rayon de la falaise dessinée sur le Mac). */
const EDGE = [27, 20.5, 14.6, 9.8, 4.4] as const;
/** Rayons des allées sur chaque terrasse. */
const M0 = 23.7, M1 = 17.7, M2 = 12.5, M3 = 7.3;

type Key = [theta: number, r: number, y: number];

export function polar(theta: number, r: number, y: number): [number, number, number] {
  const a = (theta * Math.PI) / 180;
  return [round(r * Math.sin(a)), round(y), round(r * Math.cos(a))];
}
const round = (v: number) => Math.round(v * 1000) / 1000;

/** Échantillonne une ligne brisée polaire (interpolation linéaire en angle, rayon, hauteur). */
function sampler(keys: Key[]) {
  const dense: [number, number, number][] = [];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!, b = keys[i + 1]!;
    const steps = 40;
    for (let s = 0; s < steps; s++) {
      const k = s / steps;
      dense.push(polar(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k));
    }
  }
  const last = keys[keys.length - 1]!;
  dense.push(polar(last[0], last[1], last[2]));
  const cum = [0];
  for (let i = 1; i < dense.length; i++) {
    const p = dense[i - 1]!, q = dense[i]!;
    // La hauteur compte moins que le plan : une marche d'escalier « coûte » peu de place.
    cum.push(cum[i - 1]! + Math.hypot(q[0] - p[0], (q[1] - p[1]) * 0.5, q[2] - p[2]));
  }
  const total = cum[cum.length - 1]!;
  return {
    total,
    at(f: number): [number, number, number] {
      if (dense.length === 1) return dense[0]!;
      const d = f * total;
      let i = 1;
      while (i < cum.length - 1 && cum[i]! < d) i++;
      const p = dense[i - 1]!, q = dense[i]!;
      const span = cum[i]! - cum[i - 1]! || 1;
      const k = Math.min(1, Math.max(0, (d - cum[i - 1]!) / span));
      return [round(p[0] + (q[0] - p[0]) * k), round(p[1] + (q[1] - p[1]) * k), round(p[2] + (q[2] - p[2]) * k)];
    },
  };
}

const KIND: Record<string, TileKind> = {
  S: 'depart', '.': 'normal', M: 'minijeu', P: 'piege', D: 'defi', H: 'hasard', A: 'attribution', R: 'autoroute', F: 'arrivee',
};

class Builder {
  tiles: Tile[] = [];
  forks: Fork[] = [];

  private add(pos: [number, number, number], kind: TileKind, zone: Zone, deck: Deck): number {
    const id = this.tiles.length;
    this.tiles.push({ id, kind, zone, deck, pos, next: [], prev: [] });
    return id;
  }

  link(a: number, b: number) {
    this.tiles[a]!.next.push(b);
    this.tiles[b]!.prev.push(a);
  }

  /**
   * Tronçon de cases. `kinds` donne une lettre par case ; les extrémités de `keys`
   * sont incluses sauf si `between` (cases strictement entre deux cases existantes).
   */
  run(keys: Key[], kinds: string, zone: Zone, opts: { deck?: Deck | ((r: number, i: number) => Deck); between?: boolean; after?: boolean; exact?: boolean; from?: number } = {}): number[] {
    const n = kinds.length;
    const s = sampler(keys);
    const ids: number[] = [];
    for (let i = 0; i < n; i++) {
      // between : strictement entre les extrémités ; after : sans la première, avec la dernière ; exact : une case par clé.
      const f = opts.between ? (i + 1) / (n + 1) : opts.after ? (i + 1) / n : n === 1 ? 0 : i / (n - 1);
      const pos = opts.exact ? polar(...keys[i]!) : s.at(f);
      const r = Math.hypot(pos[0], pos[2]);
      const deck = typeof opts.deck === 'function' ? opts.deck(r, i) : opts.deck ?? 'sol';
      ids.push(this.add(pos, KIND[kinds[i]!]!, zone, deck));
    }
    for (let i = 1; i < ids.length; i++) this.link(ids[i - 1]!, ids[i]!);
    if (opts.from !== undefined && ids.length) this.link(opts.from, ids[0]!);
    return ids;
  }

  /** Bifurcation : deux tronçons entre la case `at` et une case de réunion créée ici. */
  fork(name: string, at: number, mergeKey: Key, mergeKind: string, zone: Zone,
    safe: { keys: Key[]; kinds: string; deck?: Deck | ((r: number, i: number) => Deck); zone?: Zone },
    risky: { keys: Key[]; kinds: string; deck?: Deck | ((r: number, i: number) => Deck); zone?: Zone }) {
    const a = this.run(safe.keys, safe.kinds, safe.zone ?? zone, { deck: safe.deck, between: true, from: at });
    const b = this.run(risky.keys, risky.kinds, risky.zone ?? zone, { deck: risky.deck, between: true, from: at });
    const [merge] = this.run([mergeKey], mergeKind, zone);
    this.link(a[a.length - 1]!, merge!);
    this.link(b[b.length - 1]!, merge!);
    this.forks.push({ at, merge: merge!, paths: [a, b], name });
    return merge!;
  }
}

function build() {
  const b = new Builder();
  const last = (ids: number[]) => ids[ids.length - 1]!;

  // ── Plage ─────────────────────────────────────────────────────────────
  const beach = b.run([[-22, M0, Y0], [30, M0, Y0]], 'S..M.H.A.', 'plage');
  const m1 = b.fork('Le ponton ou la falaise', last(beach), [88, M0, Y0], '.', 'plage',
    // Chemin prudent : un long ponton qui s'avance dans le lagon.
    { keys: [[30, M0, Y0], [40, 29.4, Y0], [78, 29.4, Y0], [88, M0, Y0]], kinds: '...M...H....', deck: (r) => (r > 26.3 ? 'ponton' : 'sol') },
    // Chemin risqué : au pied de la falaise, sous les cocotiers.
    { keys: [[30, M0, Y0], [40, 22.1, Y0], [78, 22.1, Y0], [88, M0, Y0]], kinds: '.PD.PAH.' });
  const beach2 = b.run([[88, M0, Y0], [100, M0, Y0]], 'M.', 'plage', { after: true, from: m1 });

  /**
   * Escalier : deux marches posées contre la falaise de l'étage du dessus, sans
   * jamais y entrer (bord visuel de la falaise, son ondulation et son biseau
   * compris), à un tiers et deux tiers de la montée, puis une troisième case en
   * haut, au bord de la terrasse du dessus.
   */
  const STAIR_CLEAR = 1.5;
  const stairs = (th1: number, th2: number, th3: number, upperEdge: number, yLow: number, yHigh: number, zone: Zone, upper: Zone, from: number) => {
    const out = upperEdge * 1.025 + STAIR_CLEAR;
    const [a, c] = b.run([[th1, out, yLow + (yHigh - yLow) / 3], [th2, out, yLow + ((yHigh - yLow) * 2) / 3]], '..', zone, { exact: true, from, deck: 'escalier' });
    const top: Key = [th3, upperEdge - 1.0, yHigh];
    const [t] = b.run([top], '.', upper, { exact: true, from: c! });
    return { ids: [a!, c!, t!], top };
  };

  // ── Escalier vers la jungle ───────────────────────────────────────────
  const s1 = stairs(107, 115, 116.5, EDGE[1], Y0, Y1, 'plage', 'jungle', last(beach2));

  // ── Jungle ────────────────────────────────────────────────────────────
  const jungle = b.run([s1.top, [150, M1, Y1]], 'D.MH', 'jungle', { after: true, from: last(s1.ids) });
  const m2 = b.fork('La forêt ou le pont de corde', last(jungle), [232, M1, Y1], '.', 'jungle',
    // Chemin prudent : le long du bord de la forêt, puis un gué de pierres.
    { keys: [[150, M1, Y1], [160, 19.4, Y1], [222, 19.4, Y1], [232, M1, Y1]], kinds: '..M..A....' },
    // Chemin risqué : au pied des ruines, par le pont de corde au-dessus de la cascade.
    { keys: [[150, M1, Y1], [160, 16.1, Y1], [222, 16.1, Y1], [232, M1, Y1]], kinds: 'D.P.P.H.', deck: (_r, i) => (i >= 2 && i <= 5 ? 'pont' : 'sol') });
  const jungle2 = b.run([[232, M1, Y1], [250, M1, Y1]], 'M.', 'jungle', { after: true, from: m2 });

  // ── Escalier vers les ruines ──────────────────────────────────────────
  const s2 = stairs(258.5, 268.5, 268.5, EDGE[2], Y1, Y2, 'jungle', 'ruines', last(jungle2));

  // ── Ruines ────────────────────────────────────────────────────────────
  const ruins = b.run([s2.top, [290, M2, Y2]], 'A.', 'ruines', { after: true, from: last(s2.ids) });
  const m3 = b.fork('La cour du temple ou le couloir piégé', last(ruins), [385, M2, Y2], 'M', 'ruines',
    // Chemin prudent : le tour de la cour du temple, côté falaise.
    { keys: [[290, M2, Y2], [301, 13.9, Y2], [374, 13.9, Y2], [385, M2, Y2]], kinds: '...M...H.' },
    // Chemin risqué : le couloir piégé, contre le mur du temple.
    { keys: [[290, M2, Y2], [301, 11.2, Y2], [374, 11.2, Y2], [385, M2, Y2]], kinds: 'P.R.D.P' });
  const ruins2 = b.run([[385, M2, Y2], [397, M2, Y2]], 'H', 'ruines', { after: true, from: m3 });

  // ── Escalier vers le volcan ───────────────────────────────────────────
  const s3 = stairs(409.5, 423.5, 425, EDGE[3], Y2, Y3, 'ruines', 'volcan', last(ruins2));

  // ── Volcan ────────────────────────────────────────────────────────────
  const volcano = b.run([s3.top, [460, M3, Y3]], 'M.', 'volcan', { after: true, from: last(s3.ids) });
  const m4 = b.fork('Le sentier ou la coulée de lave', last(volcano), [580, M3, Y3], '.', 'volcan',
    // Chemin prudent : le sentier extérieur, au bord de la terrasse.
    { keys: [[460, M3, Y3], [474, 8.8, Y3], [566, 8.8, Y3], [580, M3, Y3]], kinds: '..A.M.H' },
    // Chemin risqué : le long de la coulée de lave, contre le cratère.
    { keys: [[460, M3, Y3], [474, 5.9, Y3], [566, 5.9, Y3], [580, M3, Y3]], kinds: 'PDAP' });
  const volcano2 = b.run([[580, M3, Y3], [600, M3, Y3]], 'D', 'volcan', { after: true, from: m4 });

  // ── Dernier escalier et sommet ────────────────────────────────────────
  const s4 = stairs(622.5, 650.5, 666.5, EDGE[4], Y3, Y4, 'volcan', 'sommet', last(volcano2));
  b.run([[668, 0.4, Y4]], 'F', 'sommet', { from: last(s4.ids) });

  return { tiles: b.tiles, forks: b.forks };
}

const built = build();

export const BOARD = {
  tiles: built.tiles as readonly Tile[],
  forks: built.forks as readonly Fork[],
  start: 0,
  finish: built.tiles.length - 1,
};

export function forkAt(tileId: number): Fork | undefined {
  return BOARD.forks.find((f) => f.at === tileId);
}

/** Nombre minimal de déplacements jusqu'au sommet depuis chaque case. */
export const DISTANCE_TO_FINISH: readonly number[] = (() => {
  const d = new Array<number>(BOARD.tiles.length).fill(Infinity);
  d[BOARD.finish] = 0;
  const queue = [BOARD.finish];
  while (queue.length) {
    const id = queue.shift()!;
    for (const p of BOARD.tiles[id]!.prev) {
      if (d[p]! > d[id]! + 1) { d[p] = d[id]! + 1; queue.push(p); }
    }
  }
  return d;
})();

export const TILE_LABELS: Record<TileKind, string> = {
  depart: 'Départ', normal: 'Case simple', minijeu: 'Mini-jeu', piege: 'Piège', defi: 'Défi perso',
  hasard: 'Hasard', attribution: 'Attribution', autoroute: 'Autoroute', arrivee: 'Sommet',
};

export const ZONE_LABELS: Record<Zone, string> = {
  plage: 'Plage', jungle: 'Jungle', ruines: 'Ruines', volcan: 'Volcan', sommet: 'Sommet',
};
