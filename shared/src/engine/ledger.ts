/**
 * Points et attributions personnelles (section 7), sans aucun rendu.
 *
 * Compteurs séparés :
 * - `points` : points de jeu de chaque joueur, jamais plafonnés (un gain de 108 reste 108) ;
 * - `sheets` : fiches d'attribution proposées, une par attribution, chacune
 *   en attente, validée ou passée ;
 * - `capUsed` : quantité déjà convertie en fiches pour une même résolution
 *   (plafond par personne et par résolution, 10 au maximum).
 *
 * Valider et Passer ont exactement le même effet sur la partie : seul l'état
 * de la fiche change, jamais les points ni le plateau.
 */

export type DrinkMode = 'drinks' | 'points';

export interface GameSettings {
  /** drinks : attributions facultatives proposées en fiches ; points : mode points seuls, aucune fiche. */
  drinkMode: DrinkMode;
  /** Plafond par personne et par résolution. Réductible, jamais au-delà de 10. */
  cap: number;
  /** Réglages des mini-jeux (défauts si absents). */
  games?: Partial<import('../games/framework.ts').GameOptions>;
}

export const MAX_CAP = 10;
export const DEFAULT_SETTINGS: GameSettings = { drinkMode: 'drinks', cap: MAX_CAP };

export type SheetStatus = 'pending' | 'validated' | 'skipped';

export interface SheetOrigin {
  kind: 'player' | 'event';
  /** Joueur émetteur quand kind = player. */
  playerId?: string;
  /** Nom de l'événement (ou du jeu) quand kind = event. */
  label: string;
}

export interface Sheet {
  id: string;
  playerId: string;
  amount: number;
  origin: SheetOrigin;
  reason: string;
  /** Résolution qui l'a produite (un QCM, une visite d'Autoroute, un événement…). */
  resolutionId: string;
  createdAt: number;
  status: SheetStatus;
  resolvedAt: number | null;
  /** Qui a réglé la fiche : le joueur sur son téléphone, ou l'hôte avec Passer. */
  resolvedBy: 'player' | 'host' | null;
}

export interface Award {
  playerId: string;
  /** Points de jeu attribués. La fiche proposée en est la conversion plafonnée. */
  points: number;
  origin: SheetOrigin;
  reason: string;
}

export interface Ledger {
  points: Record<string, number>;
  sheets: Sheet[];
  capUsed: Record<string, Record<string, number>>;
  /** Ordre d'arrivée des résolutions, pour oublier les plus anciennes. */
  resolutions: string[];
}

export class LedgerError extends Error {}

const KEEP_RESOLVED = 200;
const KEEP_RESOLUTIONS = 60;

export function emptyLedger(playerIds: string[] = []): Ledger {
  return { points: Object.fromEntries(playerIds.map((id) => [id, 0])), sheets: [], capUsed: {}, resolutions: [] };
}

export function clampCap(cap: number): number {
  return Math.max(1, Math.min(MAX_CAP, Math.floor(cap)));
}

/**
 * Enregistre les attributions d'une résolution. Les points sont toujours
 * comptés en entier ; en mode boissons, chaque attribution devient une fiche
 * dont la quantité ne fait pas dépasser le plafond de la personne pour cette
 * résolution (même répartie sur plusieurs appels, comme les essais d'une
 * même Autoroute). Au-delà, plus aucune fiche : seulement des points.
 */
export function award(l: Ledger, settings: GameSettings, resolutionId: string, awards: Award[], now: number, newId: () => string): Sheet[] {
  const cap = clampCap(settings.cap);
  if (!l.capUsed[resolutionId]) {
    l.capUsed[resolutionId] = {};
    l.resolutions.push(resolutionId);
    while (l.resolutions.length > KEEP_RESOLUTIONS) delete l.capUsed[l.resolutions.shift()!];
  }
  const used = l.capUsed[resolutionId]!;
  const created: Sheet[] = [];
  for (const a of awards) {
    const pts = Math.max(0, Math.floor(a.points));
    if (pts === 0) continue;
    l.points[a.playerId] = (l.points[a.playerId] ?? 0) + pts;
    if (settings.drinkMode !== 'drinks') continue;
    const amount = Math.min(pts, cap - (used[a.playerId] ?? 0));
    if (amount <= 0) continue;
    used[a.playerId] = (used[a.playerId] ?? 0) + amount;
    const sheet: Sheet = {
      id: newId(), playerId: a.playerId, amount, origin: a.origin, reason: a.reason, resolutionId,
      createdAt: now, status: 'pending', resolvedAt: null, resolvedBy: null,
    };
    l.sheets.push(sheet);
    created.push(sheet);
  }
  return created;
}

/** Fiches en attente, dans leur ordre d'arrivée. */
export const pendingSheets = (l: Ledger, playerId?: string) =>
  l.sheets.filter((s) => s.status === 'pending' && (playerId === undefined || s.playerId === playerId));

/**
 * Règle une fiche. Une fiche à la fois : seule la plus ancienne fiche en
 * attente d'un joueur peut être réglée. Régler deux fois la même fiche
 * renvoie son état sans rien changer (double appui, retransmission).
 */
export function resolveSheet(l: Ledger, sheetId: string, decision: 'validated' | 'skipped', now: number, by: 'player' | 'host', playerId?: string): Sheet {
  const s = l.sheets.find((x) => x.id === sheetId);
  if (!s) throw new LedgerError('Fiche introuvable.');
  if (playerId !== undefined && s.playerId !== playerId) throw new LedgerError('Cette fiche ne t’appartient pas.');
  if (s.status !== 'pending') return s;
  const first = pendingSheets(l, s.playerId)[0];
  if (first && first.id !== s.id) throw new LedgerError('Traite d’abord ta fiche précédente.');
  s.status = decision;
  s.resolvedAt = now;
  s.resolvedBy = by;
  const resolved = l.sheets.filter((x) => x.status !== 'pending');
  if (resolved.length > KEEP_RESOLVED) {
    const drop = new Set(resolved.slice(0, resolved.length - KEEP_RESOLVED).map((x) => x.id));
    l.sheets = l.sheets.filter((x) => !drop.has(x.id));
  }
  return s;
}
