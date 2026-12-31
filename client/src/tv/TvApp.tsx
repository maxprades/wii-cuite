import { useEffect, useState } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS, type PublicRoom } from '@wii-cuite/shared';
import { call, getSocket } from '../common/socket.ts';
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

export default function TvApp() {
  // Un Mac rechargé reprend automatiquement sa salle (jeton d'administration local).
  const [session, setSession] = useState<HostSession | null>(loadHost);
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
    setSession(sess);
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
