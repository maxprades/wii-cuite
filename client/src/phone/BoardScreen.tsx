import { useRef, useState } from 'react';
import { BOARD, DISTANCE_TO_FINISH, TILE_LABELS, ZONE_LABELS, type PublicRoom } from '@wii-cuite/shared';
import { AvatarThumb } from '../common/AvatarThumb.tsx';
import { call, newActionId } from '../common/socket.ts';
import { EffectScreen } from './EffectScreen.tsx';
import { GameScreen } from './games/GameScreen.tsx';

/**
 * Téléphone pendant le plateau : une seule décision à la fois.
 * - mon tour : le dé ;
 * - bifurcation : exactement deux gros boutons Chemin 1 / Chemin 2 (les détails sont sur le Mac) ;
 * - sinon : qui joue, avec son avatar, et ma position.
 */
export function BoardScreen({ room, me, priv, offset }: { room: PublicRoom; me: string; priv?: unknown; offset?: number }) {
  const b = room.board!;
  const byId = new Map(room.players.map((p) => [p.id, p]));
  const activeId = b.order[b.current]!;
  const active = byId.get(activeId)!;
  const mine = activeId === me;
  const meP = byId.get(me)!;
  // Identifiants d'action stables par tour : un double appui ne crée jamais deux lancers ni deux choix.
  const rollId = useRef<{ turn: number; id: string } | null>(null);
  const chooseId = useRef<{ turn: number; id: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pressed, setPressed] = useState<{ turn: number; choice: 0 | 1 } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const roll = async () => {
    if (busy) return;
    if (rollId.current?.turn !== b.turn) rollId.current = { turn: b.turn, id: newActionId() };
    setBusy(true); setErr(null);
    navigator.vibrate?.(30);
    const r = await call<{ value: number }>('player:boardRoll', { actionId: rollId.current.id, turn: b.turn });
    setTimeout(() => setBusy(false), 400);
    if (!r.ok) setErr(r.error);
  };

  const choose = async (choice: 0 | 1) => {
    if (pressed?.turn === b.turn) return;
    if (chooseId.current?.turn !== b.turn) chooseId.current = { turn: b.turn, id: newActionId() };
    setPressed({ turn: b.turn, choice }); setErr(null);
    navigator.vibrate?.(30);
    const r = await call<{ choice: 0 | 1 }>('player:choose', { actionId: chooseId.current.id, turn: b.turn, choice });
    if (!r.ok) { setErr(r.error); setPressed(null); }
  };

  const myTile = BOARD.tiles[b.pawns[me]!.tile]!;
  const myLeft = DISTANCE_TO_FINISH[myTile.id]!;
  const status = (
    <div className="me-strip board-me">
      <AvatarThumb id={meP.avatarId} size={48} mood="idle" />
      <div><b>{meP.name}</b><small>{ZONE_LABELS[myTile.zone]} · {myLeft === 0 ? 'au sommet' : `encore ${myLeft} cases`}</small></div>
    </div>
  );

  if (b.step === 'minigame' && b.game) return <GameScreen room={room} me={me} priv={priv} offset={offset ?? room.serverNow - Date.now()} status={status} />;

  if (b.step === 'victory') {
    const winner = byId.get(b.winner!)!;
    return (
      <div className="screen board-phone">
        <div className="card me-card victory">
          <AvatarThumb id={winner.avatarId} size={170} mood="happy" />
          <div className="place">{b.winner === me ? 'Tu as gagné !' : `${winner.name} a gagné !`}</div>
          <div className="muted">Premier au sommet de l’île</div>
        </div>
        {status}
      </div>
    );
  }

  if (mine && b.step === 'roll') {
    return (
      <div className="screen dice-screen board-phone">
        <h1 className="call">À toi de jouer !</h1>
        <button className={`die-btn ${busy ? 'rolling' : ''}`} onClick={roll} aria-label="Lancer le dé">
          <span className="die-face">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => <i key={i} className={[0, 2, 4, 6, 8].includes(i) ? 'pip' : ''} />)}
          </span>
          <span className="die-label">Lancer</span>
        </button>
        {err && <p className="error">{err}</p>}
        {status}
      </div>
    );
  }

  if (mine && b.step === 'fork') {
    const sent = pressed?.turn === b.turn ? pressed.choice : null;
    return (
      <div className="screen board-phone fork-screen">
        <h1 className="call">Quel chemin ?</h1>
        <p className="fork-sub">Tu as fait {b.roll?.value} · encore {b.remaining} case{b.remaining > 1 ? 's' : ''} · détails sur le grand écran</p>
        {([0, 1] as const).map((c) => (
          <button key={c} className={`path-btn p${c + 1} ${sent === c ? 'sent' : ''}`} disabled={sent !== null} onClick={() => choose(c)}>
            Chemin {c + 1}
            {sent === c && <small>Envoi…</small>}
          </button>
        ))}
        {err && <p className="error">{err}</p>}
        {status}
      </div>
    );
  }

  if (b.step === 'effect' && b.effect) return <EffectScreen room={room} me={me} status={status} />;

  // Mon tour, déplacement en cours : rappel du dé et du chemin validé.
  if (mine && (b.step === 'move' || b.step === 'landed')) {
    const landed = b.step === 'landed' && b.landed ? BOARD.tiles[b.landed.tile]! : null;
    return (
      <div className="screen board-phone">
        <div className="card result-card">
          <div className="muted">Ton dé</div>
          <div className="result-die" aria-label={`Valeur ${b.roll?.value}`}>{b.roll?.value}</div>
          {b.choice !== null && <div className={`chosen p${b.choice + 1}`}>✓ Chemin {b.choice + 1} validé</div>}
          <div className="ack">✓ Reçu par le serveur</div>
        </div>
        <div className="card me-card">
          <AvatarThumb id={meP.avatarId} size={130} mood={landed ? 'happy' : 'idle'} />
          <div className="place small-place">{landed ? `Case ${TILE_LABELS[landed.kind]}` : 'Ton pion avance…'}</div>
          {landed && b.landed!.bounced > 0 && <div className="muted">Trop loin : rebond de {b.landed!.bounced}</div>}
        </div>
        {status}
      </div>
    );
  }

  // Attente : qui joue, et ce qu'il fait.
  let doing = 'lance le dé…';
  if (b.step === 'intro') doing = 'commence la partie !';
  else if (b.step === 'fork') doing = 'choisit son chemin…';
  else if (b.step === 'move' && b.choice !== null) doing = `prend le chemin ${b.choice + 1}`;
  else if (b.step === 'move' && b.roll) doing = `a fait ${b.roll.value}`;
  else if (b.step === 'landed' && b.landed) doing = `tombe sur : ${TILE_LABELS[BOARD.tiles[b.landed.tile]!.kind]}`;
  const nextUp = b.order[(b.current + 1) % b.order.length]!;
  return (
    <div className="screen board-phone">
      <div className="card who playing">
        <div className="muted">{b.step === 'intro' ? 'Premier joueur' : 'Au tour de'}</div>
        <div className="who-item">
          <AvatarThumb id={active.avatarId} size={150} mood={b.step === 'landed' ? 'happy' : 'idle'} />
          <b className="who-name">{active.name}</b>
          <span className="doing">{doing}</span>
          {!active.connected && <span className="error small">Téléphone hors ligne</span>}
        </div>
      </div>
      {nextUp === me && b.step !== 'intro' && <div className="next-me">Prépare-toi, c’est à toi juste après !</div>}
      {status}
    </div>
  );
}
