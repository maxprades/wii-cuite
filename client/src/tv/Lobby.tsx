import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { getAvatar, type PublicRoom } from '@wii-cuite/shared';
import { AvatarThumb } from '../common/AvatarThumb.tsx';
import { call, newActionId } from '../common/socket.ts';
import { CROWDED } from './playerColors.ts';
import { SettingsPanel } from './Settings.tsx';

interface NetConfig { publicUrl: string | null; lanUrl: string | null }

const isLocalHost = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';

/**
 * Adresse à encoder dans le QR code :
 * 1. PUBLIC_URL configurée côté serveur (tunnel HTTPS, hébergement) ;
 * 2. sinon l'adresse par laquelle le Mac a ouvert la page, si ce n'est pas localhost ;
 * 3. sinon l'adresse du Mac sur le Wi-Fi local (mode développement uniquement).
 */
function useJoinBase() {
  const [cfg, setCfg] = useState<NetConfig | null>(null);
  useEffect(() => { fetch('/api/config').then((r) => r.json()).then(setCfg).catch(() => setCfg({ publicUrl: null, lanUrl: null })); }, []);
  return useMemo(() => {
    if (!cfg) return null;
    if (cfg.publicUrl) return { base: cfg.publicUrl, mode: 'internet' as const };
    const here = window.location;
    if (!isLocalHost(here.hostname)) return { base: here.origin, mode: here.protocol === 'https:' ? ('internet' as const) : ('lan' as const) };
    // En développement, Vite (5173) relaie le serveur : le téléphone doit viser le même port que le Mac.
    const lan = cfg.lanUrl ? cfg.lanUrl.replace(/:\d+$/, `:${here.port || 80}`) : here.origin;
    return { base: lan, mode: 'lan' as const };
  }, [cfg]);
}

/** Places affichées : toujours au moins une libre tant que la salle n'est pas pleine. */
const placesFor = (players: number) => (players < 6 ? 6 : players < 8 ? 8 : players < 12 ? 12 : 15);

export function Lobby({ room, onNewGame }: { room: PublicRoom; onNewGame: () => void }) {
  const join = useJoinBase();
  const url = join ? `${join.base}/j/${room.code}` : '';
  const [qr, setQr] = useState('');
  const [startError, setStartError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  useEffect(() => {
    if (!url) return;
    QRCode.toDataURL(url, { margin: 1, width: 600, errorCorrectionLevel: 'M', color: { dark: '#1d2433', light: '#ffffff' } }).then(setQr);
  }, [url]);

  // La grille grandit avec le monde : 6 places, puis 8, 12 et 15.
  const places = Math.min(room.limits.max, placesFor(room.players.length));
  const cols = places <= 6 ? 3 : places <= 12 ? 4 : 5;
  const ready = room.players.filter((p) => p.ready).length;
  const n = room.players.length;
  const humans = room.players.filter((p) => !p.bot).length;
  const canStart = humans >= room.limits.min && ready === n;
  const why = humans < room.limits.min
    ? `Il faut au moins ${room.limits.min} joueurs${n > humans ? ' (sans compter les bots)' : ''}`
    : ready < n ? `${n - ready} joueur${n - ready > 1 ? 's' : ''} pas encore prêt${n - ready > 1 ? 's' : ''}` : `${n} joueurs prêts !`;

  const start = async () => {
    setStartError(null);
    const r = await call('host:start', { actionId: newActionId() });
    if (!r.ok) setStartError(r.error);
  };
  const kick = (id: string) => call('host:kick', { playerId: id });
  /**
   * Bots du salon (2 au plus) : des joueurs pilotés par l'ordinateur qui suivent
   * toute la partie (plateau, cases, mystères, mini-jeux sauf l'Imposteur).
   * Sans eux, le Tribunal et le 99 ajoutent toujours leurs propres bots.
   */
  const bots = room.players.filter((p) => p.bot).length;
  const addBot = async () => { const r = await call('host:bots', { count: bots + 1 }); setStartError(r.ok ? null : r.error); };

  return (
    <div className="lobby">
      <header>
        <div className="logo"><span className="w">Wii</span><span className="c">Cuite</span></div>
        <div className="hint">Scanne le QR code avec ton téléphone pour rejoindre <button className="btn ghost small" onClick={onNewGame}>Nouvelle salle</button></div>
      </header>

      <section className="panel join-card">
        <h2>Rejoindre la partie <small className="join-count">{n}/{room.limits.max}</small></h2>
        <div className="qr">{qr && <img src={qr} alt={`QR code vers ${url}`} />}</div>
        <div className="or">ou va sur <span className="url">{join ? `${join.base}/rejoindre` : '…'}</span> et tape :</div>
        <div className="room-code" aria-label={`Code de salle ${room.code}`}>{room.code.split('').map((c, i) => <span key={i}>{c}</span>)}</div>
        {join?.mode === 'lan' && (
          <div className="net-warning">Mode Wi-Fi local : les téléphones doivent être sur le même Wi-Fi que le Mac. Pour jouer en 4G/5G, lance <code>npm run internet</code>.</div>
        )}
        {join?.mode === 'internet' && <div className="net-ok">Adresse publique HTTPS : Wi-Fi et 4G/5G acceptés.</div>}
      </section>

      <section className={`players ${places > CROWDED ? 'crowd' : ''}`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${Math.ceil(places / cols)}, minmax(0, 1fr))` }}>
        {Array.from({ length: places }, (_, i) => {
          const p = room.players[i];
          if (!p) {
            const canAdd = i === n && bots < 2;
            return (
              <div key={`e${i}`} className="slot empty">
                <div className="n">{i + 1}</div><div>Place libre</div>
                {canAdd && <button className="btn ghost small add-bot" onClick={addBot} title="Un joueur piloté par l’ordinateur, présent sur le plateau et dans les mini-jeux">🤖 Ajouter un bot</button>}
              </div>
            );
          }
          const av = getAvatar(p.avatarId);
          return (
            <div key={p.id} className={`slot panel pop ${p.bot ? 'is-bot' : ''}`}>
              {p.bot ? <span className="bot-badge">🤖 Bot</span> : <span className={`dot ${p.connected ? '' : 'off'}`} title={p.connected ? 'Connecté' : 'Déconnecté'} />}
              <button className="kick" onClick={() => kick(p.id)} title={`Retirer ${p.name}`} aria-label={`Retirer ${p.name}`}>✕</button>
              <AvatarThumb id={p.avatarId} size={places <= 6 ? 150 : places <= 8 ? 120 : 76} mood={p.ready ? 'happy' : 'idle'} />
              <div className="name">{p.name}</div>
              <div className="avname">{av?.nom}</div>
              <div className={`state ${p.ready ? 'ready' : ''}`}>{p.bot ? 'Joue tout seul' : p.ready ? 'Prêt !' : p.connected ? 'Se prépare…' : 'Hors ligne'}</div>
            </div>
          );
        })}
      </section>

      {showSettings && <SettingsPanel room={room} onClose={() => setShowSettings(false)} />}
      <footer>
        <DrinkSettings room={room} />
        <button className="btn ghost st-open" onClick={() => setShowSettings(true)}>⚙️ Réglages</button>
        <span className="why">{startError ?? why}</span>
        <button className="btn primary" disabled={!canStart} onClick={start}>Lancer la partie</button>
      </footer>
    </div>
  );
}

/** Réglage avant partie : attributions facultatives (avec plafond) ou mode points seuls. */
function DrinkSettings({ room }: { room: PublicRoom }) {
  const { drinkMode, cap } = room.settings;
  const set = (change: Partial<PublicRoom['settings']>) => call('host:settings', { drinkMode, cap, ...change });
  return (
    <div className="lobby-settings" aria-label="Attributions">
      <span>Attributions</span>
      <div className="seg" role="radiogroup">
        <button role="radio" aria-checked={drinkMode === 'drinks'} className={drinkMode === 'drinks' ? 'on' : ''} onClick={() => set({ drinkMode: 'drinks' })}>Gorgées facultatives</button>
        <button role="radio" aria-checked={drinkMode === 'points'} className={drinkMode === 'points' ? 'on' : ''} onClick={() => set({ drinkMode: 'points' })}>Points seuls</button>
      </div>
      {drinkMode === 'drinks' && (
        <label title="Maximum par personne pour une même résolution">
          max{' '}
          <select value={cap} onChange={(e) => set({ cap: Number(e.target.value) })} aria-label="Plafond par résolution">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
