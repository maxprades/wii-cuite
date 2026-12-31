import { useCallback, useEffect, useRef, useState } from 'react';
import { AVATARS, FAMILY_LABELS, MAX_PLAYERS, getAvatar, roomCodeSchema, type AvatarFamily, type PrivateView, type PublicRoom } from '@wii-cuite/shared';
import { Logo } from '../common/Brand.tsx';
import { AvatarThumb } from '../common/AvatarThumb.tsx';
import { codeFromUrl, joinUrl } from '../common/links.ts';
import { call, getSocket, newActionId } from '../common/socket.ts';
import { BoardScreen } from './BoardScreen.tsx';
import { PauseBanner, SheetPanel } from './SheetPanel.tsx';
import './phone.css';

const tokenKey = (code: string) => `wii-cuite:player:${code}`;

type Screen = 'code' | 'profile' | 'room' | 'removed';

export default function PhoneApp() {
  const [code, setCode] = useState<string | null>(codeFromUrl);
  const [screen, setScreen] = useState<Screen>(code ? 'profile' : 'code');
  const [me, setMe] = useState<string | null>(null);
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [online, setOnline] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [over, setOver] = useState(false);
  // Projection privée : seulement mes fiches, envoyées à mon téléphone seul.
  const [priv, setPriv] = useState<{ view: PrivateView; offset: number } | null>(null);

  useEffect(() => {
    const s = getSocket();
    const onState = (r: PublicRoom) => setRoom((prev) => (prev && prev.version > r.version && prev.code === r.code ? prev : r));
    const onRemoved = ({ reason, ended }: { reason: string; ended?: boolean }) => {
      if (code) localStorage.removeItem(tokenKey(code));
      setMe(null); setNotice(reason); setOver(!!ended); setEditing(false); setScreen('removed');
    };
    const onDisc = () => setOnline(false);
    const onConn = () => setOnline(true);
    const onPrivate = (view: PrivateView) => setPriv({ view, offset: view.serverNow - Date.now() });
    s.on('player:private', onPrivate);
    s.on('room:state', onState);
    s.on('player:removed', onRemoved);
    s.on('disconnect', onDisc);
    s.on('connect', onConn);
    return () => { s.off('player:private', onPrivate); s.off('room:state', onState); s.off('player:removed', onRemoved); s.off('disconnect', onDisc); s.off('connect', onConn); };
  }, [code]);

  // Reprise automatique : après un rafraîchissement, une mise en veille ou une coupure réseau.
  const resume = useCallback(async () => {
    if (!code) return;
    const token = localStorage.getItem(tokenKey(code));
    if (!token) return;
    const r = await call<{ playerId: string }>('player:resume', { code, token });
    if (r.ok) { setMe(r.playerId); setScreen('room'); }
    // Le Mac n'a pas répondu : on garde sa place, la reprise se refera à la reconnexion.
    else if (!r.offline) { localStorage.removeItem(tokenKey(code)); setMe(null); setScreen('profile'); setNotice(r.error); }
  }, [code]);

  useEffect(() => {
    const s = getSocket();
    s.on('connect', resume);
    if (s.connected) resume();
    const onVisible = () => { if (document.visibilityState === 'visible') s.connect(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { s.off('connect', resume); document.removeEventListener('visibilitychange', onVisible); };
  }, [resume]);

  const meP = room?.players.find((p) => p.id === me);
  const mySheets = priv && priv.view.playerId === me ? priv.view.sheets : [];

  return (
    <div className="phone">
      {!online && <div className="offline">Connexion perdue… on se reconnecte</div>}
      {screen === 'room' && room && meP && room.phase !== 'lobby' && <PauseBanner room={room} me={meP.id} />}
      {screen === 'room' && meP && mySheets.length > 0 && <SheetPanel sheets={mySheets} offset={priv!.offset} />}
      {screen === 'code' && <CodeScreen onCode={(c) => { setCode(c); window.history.replaceState(null, '', joinUrl(c)); setScreen('profile'); }} />}
      {screen === 'profile' && code && (
        <ProfileScreen code={code} notice={notice} onJoined={(id) => { setMe(id); setNotice(null); setScreen('room'); }} />
      )}
      {screen === 'room' && room && meP && editing && (
        <ProfileScreen code={room.code} edit={{ name: meP.name, avatarId: meP.avatarId }} room={room} notice={null} onJoined={() => setEditing(false)} onCancel={() => setEditing(false)} />
      )}
      {screen === 'room' && room && meP && !editing && (
        room.phase === 'lobby'
          ? <LobbyWait room={room} me={meP.id} onEdit={() => setEditing(true)} onLeft={() => { localStorage.removeItem(tokenKey(room.code)); setMe(null); setScreen('profile'); }} />
          : room.phase === 'board' && room.board ? <BoardScreen room={room} me={meP.id} priv={priv?.view.playerId === meP.id ? priv.view.game : null} offset={priv?.offset ?? 0} />
          : <OrderScreen room={room} me={meP.id} />
      )}
      {screen === 'room' && (!room || !meP) && <div className="center"><div className="spinner" /></div>}
      {screen === 'removed' && (
        <div className="center card">
          <p className="big">{notice}</p>
          <button className="btn primary" onClick={() => { setNotice(null); if (over) { setCode(null); setRoom(null); } setScreen(over ? 'code' : 'profile'); }}>{over ? 'Rejoindre une nouvelle partie' : 'Rejoindre à nouveau'}</button>
        </div>
      )}
    </div>
  );
}

function Brand() {
  return <Logo className="brand" />;
}

function CodeScreen({ onCode }: { onCode: (c: string) => void }) {
  const [value, setValue] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    const parsed = roomCodeSchema.safeParse(value);
    if (!parsed.success) return setErr('Le code fait 4 lettres, affichées sur le grand écran.');
    const r = await call('room:peek', { code: parsed.data });
    if (!r.ok) return setErr(r.error);
    onCode(parsed.data);
  };
  return (
    <div className="screen">
      <Brand />
      <div className="card">
        <h1>Code de la partie</h1>
        <p className="muted">Les 4 lettres affichées sur le grand écran</p>
        <input className="code-input" value={value} maxLength={4} autoCapitalize="characters" autoComplete="off" inputMode="text" placeholder="ABCD"
          onChange={(e) => { setErr(null); setValue(e.target.value.toUpperCase().replace(/[^A-Z]/g, '')); }}
          onKeyDown={(e) => e.key === 'Enter' && submit()} />
        {err && <p className="error">{err}</p>}
        <button className="btn primary wide" disabled={value.length !== 4} onClick={submit}>Continuer</button>
      </div>
    </div>
  );
}

function ProfileScreen({ code, edit, room, notice, onJoined, onCancel }: {
  code: string; edit?: { name: string; avatarId: string }; room?: PublicRoom; notice: string | null;
  onJoined: (id: string) => void; onCancel?: () => void;
}) {
  const [name, setName] = useState(edit?.name ?? '');
  const [avatarId, setAvatarId] = useState<string | null>(edit?.avatarId ?? null);
  const [family, setFamily] = useState<AvatarFamily>(getAvatar(edit?.avatarId)?.famille ?? 'humain');
  const [taken, setTaken] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(notice);
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState<string | null>(null);

  useEffect(() => {
    if (room) { setTaken(room.players.filter((p) => !p.bot && p.avatarId !== edit?.avatarId).map((p) => p.avatarId)); return; }
    let alive = true;
    const peek = async () => {
      const r = await call<{ phase: string; takenAvatars: string[]; full: boolean }>('room:peek', { code });
      if (!alive) return;
      if (!r.ok) return setClosed(r.error);
      setTaken(r.takenAvatars);
      if (r.phase !== 'lobby') setClosed('La partie a déjà commencé. Si tu étais inscrit, rouvre le lien depuis le même téléphone.');
      else if (r.full) setClosed(`La partie est complète (${MAX_PLAYERS} joueurs maximum).`);
      else setClosed(null);
    };
    peek();
    const id = setInterval(peek, 4000);
    return () => { alive = false; clearInterval(id); };
  }, [code, room, edit?.avatarId]);

  const submit = async () => {
    if (!avatarId) return setErr('Choisis ton avatar.');
    setBusy(true); setErr(null);
    if (edit) {
      const r = await call('player:update', { name, avatarId });
      setBusy(false);
      if (!r.ok) return setErr(r.error);
      return onJoined('');
    }
    const r = await call<{ playerId: string; token: string }>('player:join', { code, name, avatarId });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    localStorage.setItem(tokenKey(code), r.token);
    onJoined(r.playerId);
  };

  const chosen = getAvatar(avatarId);
  if (closed) return <div className="screen"><Brand /><div className="card"><p className="big">{closed}</p></div></div>;

  return (
    <div className="screen profile">
      <Brand />
      <div className="card">
        <div className="preview">
          {chosen ? <AvatarThumb id={chosen.id} size={120} mood="happy" /> : <div className="preview-empty">?</div>}
          <div>
            <div className="preview-name">{chosen?.nom ?? 'Choisis ton personnage'}</div>
            <div className="muted small">{chosen?.description ?? 'Touche un avatar ci-dessous.'}</div>
          </div>
        </div>
        <label className="field">
          <span>Ton pseudo</span>
          <input value={name} maxLength={16} placeholder="Ex. : Max" autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="tabs" role="tablist">
          {(Object.keys(FAMILY_LABELS) as AvatarFamily[]).map((f) => (
            <button key={f} role="tab" aria-selected={family === f} className={family === f ? 'on' : ''} onClick={() => setFamily(f)}>{FAMILY_LABELS[f]}</button>
          ))}
        </div>
        <div className="avatar-grid">
          {AVATARS.filter((a) => a.famille === family).map((a) => {
            const isTaken = taken.includes(a.id);
            return (
              <button key={a.id} className={`av ${avatarId === a.id ? 'on' : ''}`} disabled={isTaken} onClick={() => setAvatarId(a.id)} aria-pressed={avatarId === a.id} aria-label={a.nom}>
                <AvatarThumb id={a.id} size={64} mood="still" />
                <span>{isTaken ? 'Pris' : a.nom.replace(/^(Le|La|L’) /, '')}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="sticky-actions">
        {err && <p className="error">{err}</p>}
        <button className="btn primary wide" disabled={busy || name.trim().length < 2 || !avatarId} onClick={submit}>{edit ? 'Enregistrer' : 'Rejoindre la partie'}</button>
        {onCancel && <button className="btn ghost-dark wide" onClick={onCancel}>Annuler</button>}
      </div>
    </div>
  );
}

function LobbyWait({ room, me, onEdit, onLeft }: { room: PublicRoom; me: string; onEdit: () => void; onLeft: () => void }) {
  const p = room.players.find((x) => x.id === me)!;
  const [pending, setPending] = useState(false);
  const toggle = async () => { setPending(true); await call('player:ready', { ready: !p.ready }); setPending(false); };
  const leave = async () => { const r = await call('player:leave'); if (r.ok) onLeft(); };
  const others = room.players.filter((x) => x.id !== me);
  return (
    <div className="screen">
      <Brand />
      <div className="card me-card">
        <AvatarThumb id={p.avatarId} size={170} mood={p.ready ? 'happy' : 'idle'} />
        <div className="me-name">{p.name}</div>
        <div className="muted">{getAvatar(p.avatarId)?.nom}</div>
      </div>
      <button className={`ready-btn ${p.ready ? 'on' : ''}`} disabled={pending} onClick={toggle} aria-pressed={p.ready}>
        {p.ready ? <>✓ Je suis prêt !<small>Touche pour annuler</small></> : <>Je suis prêt<small>Touche quand tu es installé</small></>}
      </button>
      <div className="others">
        {others.length === 0 ? <span className="muted">Tu es le premier ! On attend les autres…</span> : others.map((o) => (
          <div key={o.id} className={`mini ${o.ready ? 'ready' : ''}`}><AvatarThumb id={o.avatarId} size={44} mood="still" /><span>{o.name}</span></div>
        ))}
      </div>
      <p className="muted center-text">La partie se lance sur le grand écran.</p>
      {!p.ready && (
        <div className="row">
          <button className="btn small" onClick={onEdit}>Changer pseudo ou avatar</button>
          <button className="btn small" onClick={leave}>Quitter</button>
        </div>
      )}
    </div>
  );
}

function OrderScreen({ room, me }: { room: PublicRoom; me: string }) {
  const o = room.order!;
  const byId = new Map(room.players.map((p) => [p.id, p]));
  const myTurn = room.phase === 'order' && o.rollers.includes(me) && o.current[me] === undefined;
  const mine = o.history.filter((h) => h.playerId === me);
  const last = mine[mine.length - 1];
  // Identifiant d'action stable pour une manche : un double appui ne crée jamais deux lancers.
  const actionRef = useRef<{ round: number; id: string } | null>(null);
  const [rolling, setRolling] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const roll = async () => {
    if (rolling) return;
    if (actionRef.current?.round !== o.round) actionRef.current = { round: o.round, id: newActionId() };
    setRolling(true); setErr(null);
    navigator.vibrate?.(30);
    const r = await call<{ value: number }>('player:roll', { actionId: actionRef.current.id, round: o.round });
    setTimeout(() => setRolling(false), 500);
    if (!r.ok) setErr(r.error);
  };

  const waitingFor = o.rollers.filter((id) => o.current[id] === undefined && id !== me);
  const iAmTied = o.round > 1 && o.groups.some((g) => g.length > 1 && g.includes(me)) && o.current[me] === undefined;

  if (room.phase === 'order-done') {
    const pos = o.result!.indexOf(me) + 1;
    return (
      <div className="screen">
        <Brand />
        <div className="card me-card">
          <AvatarThumb id={byId.get(me)!.avatarId} size={150} mood={pos === 1 ? 'happy' : 'idle'} />
          <div className="place">{pos === 1 ? 'Tu commences !' : `Tu joues en ${pos}ᵉ`}</div>
        </div>
        <ol className="order-list">
          {o.result!.map((id, i) => (
            <li key={id} className={id === me ? 'me' : ''}><b>{i + 1}</b><AvatarThumb id={byId.get(id)!.avatarId} size={40} mood="still" />{byId.get(id)!.name}</li>
          ))}
        </ol>
      </div>
    );
  }

  if (myTurn) {
    return (
      <div className="screen dice-screen">
        <Brand />
        <h1 className="call">{o.round > 1 ? 'Égalité ! Relance' : 'À toi de lancer !'}</h1>
        <button className={`die-btn ${rolling ? 'rolling' : ''}`} onClick={roll} aria-label="Lancer le dé">
          <span className="die-face">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => <i key={i} className={[0, 2, 4, 6, 8].includes(i) ? 'pip' : ''} />)}
          </span>
          <span className="die-label">Lancer</span>
        </button>
        {err && <p className="error">{err}</p>}
        <div className="me-strip"><AvatarThumb id={byId.get(me)!.avatarId} size={56} mood="idle" /><b>{byId.get(me)!.name}</b></div>
      </div>
    );
  }

  return (
    <div className="screen">
      <Brand />
      {last && (
        <div className="card result-card">
          <div className="muted">{iAmTied ? 'Égalité… attends la relance' : 'Ton lancer'}</div>
          <div className="result-die" aria-label={`Valeur ${last.value}`}>{last.value}</div>
          <div className="ack">✓ Reçu par le serveur</div>
        </div>
      )}
      <div className="card who">
        <div className="muted">{waitingFor.length ? 'Au tour de' : 'Résultat en cours…'}</div>
        <div className="who-list">
          {waitingFor.map((id) => (
            <div key={id} className="who-item"><AvatarThumb id={byId.get(id)!.avatarId} size={96} mood="idle" /><b>{byId.get(id)!.name}</b></div>
          ))}
        </div>
      </div>
    </div>
  );
}
