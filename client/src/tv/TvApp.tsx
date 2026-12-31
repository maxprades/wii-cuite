import { useEffect, useState } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS, type PublicRoom } from '@wii-cuite/shared';
import { call, getSocket } from '../common/socket.ts';
import { savedGame } from '../net/saved.ts';
import { Lobby } from './Lobby.tsx';
import { OrderStage } from './OrderStage.tsx';
import { BoardStage } from './board/BoardStage.tsx';
import { GameControls, PauseOverlay } from './GameControls.tsx';
import { useTvSounds } from './useTvSounds.ts';
import { Logo } from '../common/Brand.tsx';
import { Bubbly, Cheers, Countdown, FestiveSky, Garland, Midnight, Wisecrack } from './Reveillon.tsx';
import './tv.css';
import './reveillon.css';

const HOST_KEY = 'wii-cuite:host';

interface HostSession { code: string; hostToken: string }

function loadHost(): HostSession | null {
  try { return JSON.parse(localStorage.getItem(HOST_KEY) ?? 'null'); } catch { return null; }
}

/**
 * Ouvrir le lien montre toujours la page de garde, avec un bouton pour reprendre
 * la salle précédente. Seule exception : recharger la page en pleine partie la
 * reprend aussitôt, pour ne pas couper le jeu.
 */
function opening(): { session: HostSession | null; previous: (HostSession & { started: boolean }) | null } {
  const host = loadHost();
  if (!host) return { session: null, previous: null };
  const save = savedGame(localStorage);
  const known = save?.code === host.code ? save : null;
  const started = known?.started ?? true;
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (started && nav?.type === 'reload') return { session: host, previous: null };
  // Une salle où personne n'est entré n'a rien à reprendre.
  return { session: null, previous: known && !started && !known.players ? null : { ...host, started } };
}

export default function TvApp() {
  const [open] = useState(opening);
  const [session, setSession] = useState<HostSession | null>(open.session);
  const [previous, setPrevious] = useState(open.previous);
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);
  const [taken, setTaken] = useState(false);
  useTvSounds(room);

  useEffect(() => {
    const s = getSocket();
    const onState = (r: PublicRoom) => setRoom((prev) => (prev && prev.code === r.code && prev.version > r.version ? prev : r));
    const onDisc = () => setConnected(false);
    s.on('room:state', onState);
    const onTaken = () => setTaken(true);
    s.on('disconnect', onDisc);
    s.on('taken', onTaken);
    return () => { s.off('room:state', onState); s.off('disconnect', onDisc); s.off('taken', onTaken); };
  }, []);

  // Rattachement automatique à la salle après un rechargement du Mac ou une coupure.
  useEffect(() => {
    if (!session) return;
    const s = getSocket();
    const attach = async () => {
      setConnected(true);
      const r = await call('host:attach', session);
      if (!r.ok) { setError(r.error); localStorage.removeItem(HOST_KEY); setSession(null); setRoom(null); }
    };
    s.on('connect', attach);
    if (s.connected) attach();
    return () => { s.off('connect', attach); };
  }, [session]);

  const create = async () => {
    setError(null);
    const r = await call<{ code: string; hostToken: string }>('host:create');
    if (!r.ok) return setError(r.error);
    setRoom(null);
    const sess = { code: r.code, hostToken: r.hostToken };
    localStorage.setItem(HOST_KEY, JSON.stringify(sess));
    setPrevious(null);
    setSession(sess);
  };

  const resume = () => {
    if (!previous) return;
    setError(null);
    setSession({ code: previous.code, hostToken: previous.hostToken });
    setPrevious(null);
  };

  /** Partie arrêtée : on oublie la salle et on revient à la page d'accueil. */
  const home = () => { localStorage.removeItem(HOST_KEY); setSession(null); setRoom(null); setError(null); };

  if (taken) {
    return (
      <div className="tv"><div className="tv-home"><div>
        <div className="tag">Le jeu est ouvert dans un autre onglet</div>
        <button className="btn primary" onClick={() => window.location.reload()}>Continuer la partie ici</button>
      </div></div></div>
    );
  }
  if (session && !room) return <div className="tv"><div className="tv-home"><div className="tag">Connexion à la salle {session.code}…</div></div></div>;
  if (!session || !room) {
    return (
      <div className="tv fete">
        <Clouds />
        <FestiveSky />
        <Garland />
        <Bubbly />
        <Cheers />
        <div className="tv-home">
          <div>
            <Logo />
            <br />
            <div className="tag">Le jeu de plateau de l’apéro · {MIN_PLAYERS} à {MAX_PLAYERS} joueurs</div>
            <button className="btn primary" onClick={create}>Créer une partie</button>
            {previous && (
              <div><button className="btn sun small resume" onClick={resume}>
                {previous.started ? 'Reprendre la partie en cours' : 'Retourner à la salle'} ({previous.code})
              </button></div>
            )}
            {error && <p className="net-warning" style={{ marginTop: '1em' }}>{error}</p>}
            <br />
            <Countdown />
            <Wisecrack />
          </div>
        </div>
        <Midnight />
      </div>
    );
  }

  return (
    <div className={`tv ${room.phase === 'lobby' ? 'fete' : ''}`}>
      {!connected && <div className="conn-lost">Connexion Internet perdue… la partie reprend dès son retour</div>}
      {room.phase === 'lobby' ? (
        <>
          <Clouds />
          <FestiveSky />
          <Garland />
          <Lobby room={room} onNewGame={create} />
        </>
      ) : room.phase === 'board' && room.board ? (
        <BoardStage room={room} onNewGame={create} />
      ) : (
        <OrderStage room={room} onNewGame={create} />
      )}
      {room.phase !== 'lobby' && <PauseOverlay room={room} onEnd={home} />}
      <GameControls room={room} />
      {room.phase !== 'lobby' && <div className="rv-corner"><Logo /><Countdown /></div>}
      <Midnight />
    </div>
  );
}

function Clouds() {
  return (
    <div className="clouds" aria-hidden>
      {[[8, 14, 160, 0], [22, 30, 220, -20], [12, 60, 180, -40], [30, 80, 140, -12]].map(([top, , w, delay], i) => (
        <span key={i} style={{ top: `${top}%`, width: w, height: w! / 3.2, animationDelay: `${delay}s`, animationDuration: `${50 + i * 12}s` }} />
      ))}
    </div>
  );
}
