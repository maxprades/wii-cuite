import { useEffect, useState } from 'react';
import type { PrivateSheet, PublicRoom } from '@wii-cuite/shared';
import { call } from '../common/socket.ts';

const CALM_KEY = 'wii-cuite:calm-sheets';

function elapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  return m ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`;
}

/**
 * Fiche personnelle (section 7.2) : panneau prioritaire, une fiche à la fois.
 * Quantité, origine, motif, temps écoulé (jamais de compte à rebours),
 * Valider et Passer, qui ont exactement le même effet sur la partie.
 */
export function SheetPanel({ sheets, offset }: { sheets: PrivateSheet[]; offset: number }) {
  const sheet = sheets[0]!;
  const [now, setNow] = useState(() => Date.now());
  const [sending, setSending] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [calm, setCalm] = useState(() => localStorage.getItem(CALM_KEY) === '1');
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  // Chaque nouvelle fiche s'arme après un court instant : un double appui ne règle jamais la suivante.
  const [armed, setArmed] = useState<string | null>(null);
  useEffect(() => {
    navigator.vibrate?.([40, 60, 40]);
    const id = setTimeout(() => setArmed(sheet.id), 700);
    return () => clearTimeout(id);
  }, [sheet.id]);

  const answer = async (decision: 'validated' | 'skipped') => {
    if (sending === sheet.id) return;
    setSending(sheet.id); setErr(null);
    const r = await call<{ status: string }>('player:sheet', { sheetId: sheet.id, decision });
    if (!r.ok) { setErr(r.error); setSending(null); }
  };
  const toggleCalm = () => { localStorage.setItem(CALM_KEY, calm ? '0' : '1'); setCalm(!calm); };
  const from = sheet.origin.kind === 'player' ? `De la part de ${sheet.origin.name ?? sheet.origin.label}` : sheet.origin.label;
  const busy = sending === sheet.id || armed !== sheet.id;

  return (
    <div className={`sheet-veil ${calm ? 'calm' : ''}`} role="dialog" aria-modal="true" aria-label="Fiche personnelle">
      <div className="sheet-card">
        <div className="sheet-top">
          <span className="sheet-kicker">Fiche personnelle</span>
          {sheets.length > 1 && <span className="sheet-count">1 / {sheets.length}</span>}
        </div>
        <div className="sheet-amount" aria-label={`${sheet.amount} gorgée${sheet.amount > 1 ? 's' : ''}`}>
          <b>{sheet.amount}</b><span>gorgée{sheet.amount > 1 ? 's' : ''}</span>
        </div>
        <div className="sheet-from">{from}</div>
        <div className="sheet-reason">{sheet.reason}</div>
        <div className="sheet-time">il y a {elapsed(now + offset - sheet.createdAt)}</div>
        <div className="sheet-actions">
          <button className="sheet-btn ok" disabled={busy} onClick={() => answer('validated')}>Valider</button>
          <button className="sheet-btn pass" disabled={busy} onClick={() => answer('skipped')}>Passer</button>
        </div>
        {err && <p className="error">{err}</p>}
        <p className="sheet-note">Facultatif : boisson sans alcool bienvenue. Valider ou Passer ne change rien à la partie.</p>
        <button className="sheet-calm" onClick={toggleCalm}>{calm ? 'Réactiver le fond pulsé' : 'Arrêter le fond pulsé'}</button>
      </div>
    </div>
  );
}

/** Bandeau de pause sur le téléphone : n'écrase pas l'écran en dessous. */
export function PauseBanner({ room, me }: { room: PublicRoom; me: string }) {
  const others = room.pause.sheets.filter((s) => s.playerId !== me);
  if (!room.pause.manual && others.length === 0) return null;
  const names = others.map((s) => room.players.find((p) => p.id === s.playerId)?.name).filter(Boolean);
  return (
    <div className="pause-banner" aria-live="polite">
      {room.pause.manual ? <b>❚❚ Pause</b> : <b>Petite pause</b>}
      {names.length > 0 && <span>{names.length === 1 ? `${names[0]} traite sa fiche` : `${names.join(', ')} traitent leurs fiches`}</span>}
      {room.pause.manual && names.length === 0 && <span>L’hôte reprendra sur le grand écran</span>}
    </div>
  );
}
