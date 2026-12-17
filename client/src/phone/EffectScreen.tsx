import { useEffect, useMemo, useRef, useState } from 'react';
import { MEMORY_COLORS, type EffectAct, type PublicPlayer, type PublicRoom } from '@wii-cuite/shared';
import { AvatarThumb } from '../common/AvatarThumb.tsx';
import { CHOICE_STYLE, DieFace, MEMORY_HEX, RouletteWheel, TimeBar, useServerNow } from '../common/effectUi.tsx';
import { call, newActionId } from '../common/socket.ts';
import { AutorouteControls, MysteryScreen } from './MysteryScreen.tsx';

const PLAY_TOTAL = { calcul: 10_000, question: 12_000, memoire: 12_000, reflexe: 2500 } as const;

/**
 * Téléphone pendant l'effet d'une case. Le joueur concerné reçoit une seule
 * décision à la fois (répondre, lancer, choisir) ; les autres voient ce qui se passe.
 */
export function EffectScreen({ room, me, status }: { room: PublicRoom; me: string; status: React.ReactNode }) {
  const b = room.board!;
  const e = b.effect!;
  const byId = new Map(room.players.map((p) => [p.id, p]));
  const who = byId.get(e.player)!;
  const mine = e.player === me;
  // Décalage d'horloge mesuré à la réception de chaque état (le rendu suit immédiatement).
  const offset = useMemo(() => room.serverNow - Date.now(), [room.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = useServerNow(offset, room.pause.frozenAt, 50);
  // Identifiants d'action stables par tour et par geste : un double appui ne compte qu'une fois.
  const ids = useRef(new Map<string, string>());
  const [sent, setSent] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const act = async (key: string, a: EffectAct) => {
    const k = `${b.turn}:${key}`;
    if (sent === k) return;
    if (!ids.current.has(k)) ids.current.set(k, newActionId());
    setSent(k); setErr(null);
    navigator.vibrate?.(30);
    const r = await call('player:effect', { actionId: ids.current.get(k), turn: b.turn, act: a });
    if (!r.ok) { setErr(r.error); setSent(null); }
  };
  const isSent = (key: string) => sent === `${b.turn}:${key}`;

  if (e.kind === 'mystere') {
    const giver = <GivePicker room={room} me={me} amount={2} onPick={(id) => act(`give${id}`, { type: 'give', to: id })} sentTo={(id) => isSent(`give${id}`)} />;
    return <MysteryScreen room={room} me={me} now={now} offset={offset} act={act} isSent={isSent} giver={giver} status={<>{err && <p className="error">{err}</p>}{status}</>} />;
  }

  // Piège : animation sur tous les téléphones (chute, recul, retour), pour le joueur comme pour les autres.
  if (e.kind === 'piege' && e.trap) {
    return (
      <div className="screen board-phone">
        <div className="card fx-phone bad">
          <h2>{e.title}</h2>
          <TrapAnim key={`${b.turn}`} kind={e.trap.kind} avatarId={who.avatarId} />
          <p className="fx-phone-text">{mine ? e.text : `${who.name} : ${e.text}`}</p>
        </div>
        {status}
      </div>
    );
  }

  if (!mine) {
    return (
      <div className="screen board-phone">
        <div className="card who playing">
          <div className="muted">{e.title}</div>
          <div className="who-item">
            <AvatarThumb id={who.avatarId} size={140} mood={e.result?.success === false ? 'sad' : 'happy'} />
            <b className="who-name">{who.name}</b>
            <span className="doing">{watching(e, byId)}</span>
          </div>
        </div>
        {status}
      </div>
    );
  }

  let body: React.ReactNode;
  if (e.kind === 'autoroute') {
    body = <AutorouteControls room={room} act={act} isSent={isSent} />;
  } else if (e.kind === 'piege') {
    body = <Card title={e.title} text={e.text} tone="bad" />;
  } else if (e.kind === 'defi') {
    const d = e.defi!;
    if (e.phase === 'ready') body = <Card title={e.title} text={e.text} big="Prêt ?" />;
    else if (e.phase === 'memo') {
      body = (
        <div className="card fx-phone">
          <h2>Retiens la suite !</h2>
          <div className="mem-seq">{d.sequence?.map((c, i) => <i key={i} style={{ background: MEMORY_HEX[c] }} />)}</div>
        </div>
      );
    } else if (e.phase === 'play') {
      const bar = e.playUntil ? <TimeBar now={now} until={e.playUntil} total={PLAY_TOTAL[d.game]} /> : null;
      if (d.game === 'calcul' || d.game === 'question') {
        const done = sent?.startsWith(`${b.turn}:answer`);
        body = (
          <div className="fx-phone play">
            <div className={`fx-phone-q ${d.game === 'calcul' ? 'calc' : ''}`}>{d.text}{d.game === 'calcul' ? ' = ?' : ''}</div>
            {bar}
            <div className="answer-grid">
              {d.choices!.map((c, i) => (
                <button key={i} className={`answer-btn ${isSent(`answer${i}`) ? 'sent' : ''}`} style={{ ['--c' as string]: CHOICE_STYLE[i]!.c }}
                  disabled={done} onClick={() => act(`answer${i}`, { type: 'answer', answer: { choice: i } })}>
                  <b>{CHOICE_STYLE[i]!.l}</b><span>{c}</span>
                </button>
              ))}
            </div>
          </div>
        );
      } else if (d.game === 'memoire') {
        body = <MemoryPad key={b.turn} length={d.length ?? 5} bar={bar} onDone={(seq) => act('answer', { type: 'answer', answer: { sequence: seq } })} sent={isSent('answer')} />;
      } else {
        body = <ReflexPad key={b.turn} goAt={d.goAt} now={now} offset={offset} sent={isSent('answer')}
          onTap={(answer) => act('answer', { type: 'answer', answer })} />;
      }
    } else {
      const r = e.result;
      body = r ? <Result ok={r.skipped ? null : r.success} title={r.skipped ? 'Défi passé' : r.success ? 'Réussi !' : 'Raté…'} text={r.summary} /> : null;
    }
  } else if (e.kind === 'hasard') {
    const h = e.hasard!;
    if (e.phase === 'wait') {
      if (h.game === 'enveloppes') {
        body = (
          <div className="card fx-phone">
            <h2>{e.title}</h2>
            <p className="muted">{e.text}</p>
            <div className="env-buttons">
              {([0, 1] as const).map((i) => (
                <button key={i} className={`env-btn ${isSent(`pick${i}`) ? 'sent' : ''}`} disabled={sent?.startsWith(`${b.turn}:pick`)} onClick={() => act(`pick${i}`, { type: 'pick', value: i })}>
                  ✉<span>{i === 0 ? 'Gauche' : 'Droite'}</span>
                </button>
              ))}
            </div>
          </div>
        );
      } else {
        body = (
          <div className="card fx-phone">
            <h2>{e.title}</h2>
            <p className="muted">{e.text}</p>
            <button className={`btn primary wide go-btn ${isSent('go') ? 'sent' : ''}`} disabled={isSent('go')} onClick={() => act('go', { type: 'go' })}>
              {h.game === 'de' ? '🎲 Lancer le dé' : '🎡 Lancer la roulette'}
            </button>
          </div>
        );
      }
    } else if (e.phase === 'give') {
      body = <GivePicker room={room} me={me} amount={e.outcome!.amount} onPick={(id) => act(`give${id}`, { type: 'give', to: id })} sentTo={(id) => isSent(`give${id}`)} />;
    } else {
      body = (
        <div className="card fx-phone">
          <h2>{e.title}</h2>
          {h.game === 'de' && <DieFace value={h.value} size={110} />}
          {h.game === 'roulette' && <RouletteWheel target={h.value} size={220} />}
          {h.game === 'enveloppes' && <p className="big">Enveloppe {h.picked === 0 ? 'de gauche' : 'de droite'}…</p>}
          {e.phase === 'result' && <OutcomeLine room={room} />}
        </div>
      );
    }
  } else {
    body = e.phase === 'give'
      ? <GivePicker room={room} me={me} amount={e.outcome!.amount} onPick={(id) => act(`give${id}`, { type: 'give', to: id })} sentTo={(id) => isSent(`give${id}`)} />
      : <div className="card fx-phone fx-card-phone"><h2>{e.title}</h2><p>{e.text}</p><div className={`fx-pill ${e.outcome?.mode}`}>{e.outcome?.label}</div></div>;
  }

  return (
    <div className={`screen board-phone fx-screen fx-${e.kind}`}>
      {body}
      {err && <p className="error">{err}</p>}
      {status}
    </div>
  );
}

function watching(e: NonNullable<PublicRoom['board']>['effect'] & object, byId: Map<string, PublicPlayer>): string {
  if (e.kind === 'piege') return e.text;
  if (e.kind === 'autoroute') {
    const a = e.autoroute!;
    if (e.phase === 'result') return e.result?.summary ?? '';
    return `roule sur l’Autoroute : carte ${a.cards.length}/5, essai n° ${a.attempt}`;
  }
  if (e.phase === 'result' && e.result) {
    if (e.recipient) return `distribue ${e.outcome?.amount} à ${byId.get(e.recipient)?.name ?? '?'}`;
    return e.result.summary;
  }
  if (e.phase === 'give') return `choisit à qui distribuer ${e.outcome?.amount}…`;
  if (e.kind === 'defi') return e.phase === 'memo' ? 'mémorise une suite de couleurs…' : 'relève un défi, regarde le grand écran !';
  if (e.kind === 'hasard') return 'tente sa chance…';
  return e.text;
}

/** Petite scène animée du piège : éboulement (rochers + chute), recul ou vague. */
function TrapAnim({ kind, avatarId }: { kind: 'recul' | 'chute' | 'retour'; avatarId: string }) {
  useEffect(() => { navigator.vibrate?.(kind === 'chute' ? [80, 60, 80, 60, 200] : [60, 40, 60]); }, [kind]);
  return (
    <div className={`trap-anim ${kind}`} aria-hidden>
      {kind === 'chute' && <div className="ta-rocks"><span>🪨</span><span>🪨</span><span>🪨</span><span>💥</span></div>}
      {kind === 'retour' && <div className="ta-wave">🌊🌊🌊</div>}
      {kind === 'recul' && <div className="ta-arrows">⬅⬅⬅</div>}
      <div className="ta-av"><AvatarThumb id={avatarId} size={120} mood="sad" /></div>
      {kind === 'chute' && <div className="ta-ground" />}
    </div>
  );
}

function Card({ title, text, big, tone }: { title: string; text: string; big?: string; tone?: 'bad' }) {
  return (
    <div className={`card fx-phone ${tone ?? ''}`}>
      <h2>{title}</h2>
      <p className="fx-phone-text">{text}</p>
      {big && <div className="fx-big">{big}</div>}
    </div>
  );
}

function Result({ ok, title, text }: { ok: boolean | null; title: string; text: string }) {
  return (
    <div className={`card fx-phone result ${ok === null ? 'skip' : ok ? 'win' : 'lose'}`}>
      <div className="fx-big">{ok === null ? '–' : ok ? '✓' : '✗'}</div>
      <h2>{title}</h2>
      <p className="fx-phone-text">{text}</p>
    </div>
  );
}

function OutcomeLine({ room }: { room: PublicRoom }) {
  const e = room.board!.effect!;
  const o = e.outcome;
  if (e.result?.skipped) return <p className="big">{e.result.summary}</p>;
  if (!o || o.mode === 'none') return <div className="fx-pill none">Rien cette fois !</div>;
  if (o.mode === 'take') return <div className="fx-pill take">Tu prends {o.amount}</div>;
  const to = room.players.find((p) => p.id === e.recipient);
  return <div className="fx-pill give">Tu distribues {o.amount} à {to?.name}</div>;
}

function GivePicker({ room, me, amount, onPick, sentTo }: { room: PublicRoom; me: string; amount: number; onPick: (id: string) => void; sentTo: (id: string) => boolean }) {
  // On ne distribue jamais à un bot.
  const others = room.board!.order.filter((id) => id !== me).map((id) => room.players.find((p) => p.id === id)!).filter((p) => !p.bot);
  const any = others.some((p) => sentTo(p.id));
  return (
    <div className="card fx-phone">
      <h2>À qui distribues-tu {amount} ?</h2>
      <div className="give-grid">
        {others.map((p) => (
          <button key={p.id} className={`give-btn ${sentTo(p.id) ? 'sent' : ''}`} disabled={any} onClick={() => onPick(p.id)}>
            <AvatarThumb id={p.avatarId} size={72} mood="idle" />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function MemoryPad({ length, bar, onDone, sent }: { length: number; bar: React.ReactNode; onDone: (seq: number[]) => void; sent: boolean }) {
  const [seq, setSeq] = useState<number[]>([]);
  const press = (c: number) => {
    if (sent || seq.length >= length) return;
    const next = [...seq, c];
    navigator.vibrate?.(15);
    setSeq(next);
    if (next.length === length) onDone(next);
  };
  return (
    <div className="fx-phone play">
      <div className="fx-phone-q">Refais la suite</div>
      {bar}
      <div className="mem-seq small">{Array.from({ length }, (_, i) => <i key={i} style={{ background: seq[i] !== undefined ? MEMORY_HEX[seq[i]!] : '#c7d1dc' }} />)}</div>
      <div className="answer-grid">
        {MEMORY_HEX.map((c, i) => (
          <button key={i} className="answer-btn mem" style={{ ['--c' as string]: c }} disabled={sent} onClick={() => press(i)} aria-label={MEMORY_COLORS[i]}>
            <span>{MEMORY_COLORS[i]}</span>
          </button>
        ))}
      </div>
      {!sent && seq.length > 0 && <button className="btn small" onClick={() => setSeq(seq.slice(0, -1))}>Effacer la dernière</button>}
    </div>
  );
}

/**
 * Défi réflexe : rouge, puis vert à l'heure fixée par le serveur. Le temps de
 * réaction est mesuré sur le téléphone (horloge locale précise), à partir de
 * l'affichage réel du vert : la latence réseau ne pénalise personne.
 */
function ReflexPad({ goAt, offset, sent, onTap }: { goAt?: number; now: number; offset: number; sent: boolean; onTap: (a: { reactionMs?: number; early?: boolean }) => void }) {
  const [green, setGreen] = useState(false);
  const greenAt = useRef<number | null>(null);
  const [res, setRes] = useState<string | null>(null);
  useEffect(() => {
    if (goAt === undefined) return;
    let raf = 0;
    const loop = () => {
      if (Date.now() + offset >= goAt) { greenAt.current = performance.now(); setGreen(true); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [goAt, offset]);
  const tap = () => {
    if (sent || res) return;
    if (!green || greenAt.current === null) { setRes('Trop tôt !'); return onTap({ early: true }); }
    const ms = Math.round(performance.now() - greenAt.current);
    setRes(`${ms} ms`);
    onTap({ reactionMs: ms });
  };
  return (
    <button className={`reflex-pad ${green ? 'go' : 'wait'}`} onPointerDown={tap}>
      {res ?? (green ? 'TOUCHE !' : 'Attends le vert…')}
    </button>
  );
}
