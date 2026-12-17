import { useEffect, useRef, useState } from 'react';
import type { EffectAct, PublicRoom } from '@wii-cuite/shared';
import { CHOICE_STYLE, Chest, DieFace, PlayingCardView, TimeBar, useServerNow } from '../common/effectUi.tsx';

type Act = (key: string, a: EffectAct) => void;
const PLAY_TOTAL = { buzzer: 5000, des: 15000, question: 12000, calcul: 10000, coffres: 15000 } as const;

/** Téléphone pendant un mystère : chaque humain a sa télécommande adaptée. */
export function MysteryScreen({ room, me, now, offset, act, isSent, giver, status }: {
  room: PublicRoom; me: string; now: number; offset: number; act: Act; isSent: (k: string) => boolean; giver: React.ReactNode; status: React.ReactNode;
}) {
  const e = room.board!.effect!;
  const m = e.mystery!;
  const done = m.done.includes(me);
  let body: React.ReactNode;
  if (e.phase === 'intro') {
    body = (
      <div className="card fx-phone mys-phone">
        <div className="mys-bang">Mystère !</div>
        <h2>{e.title}</h2>
        <p className="fx-phone-text">{e.text}</p>
      </div>
    );
  } else if (e.phase === 'play') {
    const bar = e.playUntil ? <TimeBar now={now} until={e.playUntil} total={PLAY_TOTAL[m.type]} /> : null;
    if (done) {
      body = <div className="card fx-phone"><div className="fx-big">✓</div><h2>{m.type === 'des' ? 'Dés lancés !' : m.type === 'buzzer' ? 'Buzzé !' : 'Choix verrouillé'}</h2><p className="muted">On attend les autres…</p>{bar}</div>;
    } else if (m.type === 'buzzer') {
      body = <Buzzer goAt={m.goAt} offset={offset} onBuzz={(a) => act('buzz', { type: 'buzz', ...a })} />;
    } else if (m.type === 'des') {
      const mine = m.round!.players.includes(me);
      body = (
        <div className="card fx-phone">
          <h2>{m.round!.purpose === 'all' ? 'Lance tes deux dés !' : mine ? 'Égalité : relance !' : 'Relance des autres…'}</h2>
          {mine && <button className="btn primary wide go-btn" disabled={isSent(`roll${m.rounds?.length ?? 0}`)} onClick={() => act(`roll${m.rounds?.length ?? 0}`, { type: 'roll' })}>🎲🎲 Lancer</button>}
          {bar}
        </div>
      );
    } else if (m.type === 'coffres') {
      body = (
        <div className="card fx-phone">
          <h2>Choisis un coffre</h2>
          <p className="muted">Un seul est piégé. Ton choix reste secret.</p>
          <div className="chest-buttons">
            {([0, 1, 2] as const).map((i) => (
              <button key={i} className="chest-btn" disabled={isSent(`chest${i}`)} onClick={() => act(`chest${i}`, { type: 'chest', value: i })}><Chest n={i + 1} size={86} /></button>
            ))}
          </div>
          {bar}
        </div>
      );
    } else {
      body = <QuickQuestion key={`${room.board!.turn}`} text={m.question?.text ?? ''} calc={m.type === 'calcul'} choices={m.question?.choices ?? []} bar={bar}
        onAnswer={(choice, ms) => act(`answer${choice}`, { type: 'answer', answer: { choice, reactionMs: ms } })} />;
    }
  } else if (e.phase === 'reveal' && m.type === 'des') {
    const r = m.rounds![m.rounds!.length - 1]!;
    const mine = r.rolls[me];
    body = (
      <div className="card fx-phone">
        {r.purpose !== 'all' && <div className="fx-pill relance">Relance !</div>}
        <h2>{mine ? 'Tes dés' : 'Les dés des autres'}</h2>
        {mine && <div className="two-dice big" key={m.rounds!.length}><DieFace value={mine[0]} size={90} roll /><DieFace value={mine[1]} size={90} roll rollMs={1300} /></div>}
        {mine && <DelayedTotal key={m.rounds!.length} value={mine[0] + mine[1]} />}
        {!mine && <div className="two-dice others">{r.players.map((id) => <span key={`${m.rounds!.length}-${id}`} className="od"><b>{room.players.find((p) => p.id === id)?.name}</b><DieFace value={r.rolls[id]![0]} size={44} roll /><DieFace value={r.rolls[id]![1]} size={44} roll rollMs={1300} /></span>)}</div>}
      </div>
    );
  } else if (e.phase === 'give' && e.giver === me) {
    body = giver;
  } else {
    const line = m.reveal?.lines.find((l) => l.playerId === me);
    const recipient = room.players.find((p) => p.id === e.recipient);
    body = (
      <div className={`card fx-phone result ${line?.tone === 'good' ? 'win' : line?.tone === 'bad' ? 'lose' : 'skip'}`}>
        <h2>{e.title}</h2>
        {m.type === 'coffres' && m.reveal?.trapped !== undefined && <p className="big">Coffre piégé : n° {m.reveal.trapped + 1}</p>}
        {(m.type === 'question' || m.type === 'calcul') && m.reveal?.correct !== undefined && <p className="big">Réponse : {m.question?.choices[m.reveal.correct]}</p>}
        {line && <div className="fx-big small">{line.text}</div>}
        {m.reveal?.star === me && <div className="fx-pill give">Le plus rapide !</div>}
        {e.phase === 'give' && <p className="muted">{room.players.find((p) => p.id === e.giver)?.name} choisit à qui distribuer 2…</p>}
        {recipient && <p className="muted">{room.players.find((p) => p.id === e.giver)?.name} distribue 2 à {recipient.id === me ? 'toi' : recipient.name}</p>}
      </div>
    );
  }
  return <div className="screen board-phone fx-screen-all fx-mystere">{body}{status}</div>;
}

/** Buzzer : appuyer avant le vert ne compte pas (aucune pénalité de feinte), on peut réessayer. */
function Buzzer({ goAt, offset, onBuzz }: { goAt?: number; offset: number; onBuzz: (a: { reactionMs?: number; early?: boolean }) => void }) {
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const [green, setGreen] = useState(false);
  const greenAt = useRef<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (goAt === undefined) return;
    let raf = 0;
    const loop = () => {
      if (Date.now() + offsetRef.current >= goAt) { greenAt.current = performance.now(); setGreen(true); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [goAt]);
  const tap = () => {
    if (!green || greenAt.current === null) { setMsg('Trop tôt ! Attends le vert'); return; }
    const ms = Math.round(performance.now() - greenAt.current);
    setMsg(`${ms} ms`);
    onBuzz({ reactionMs: ms });
  };
  return <button className={`reflex-pad buzzer ${green ? 'go' : 'wait'}`} onPointerDown={tap}>{msg ?? (green ? 'BUZZ !' : 'Attends le vert…')}</button>;
}

function QuickQuestion({ text, calc, choices, bar, onAnswer }: { text: string; calc: boolean; choices: string[]; bar: React.ReactNode; onAnswer: (choice: number, ms: number) => void }) {
  const shownAt = useRef(performance.now());
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <div className="fx-phone play">
      <div className={`fx-phone-q ${calc ? 'calc' : ''}`}>{text}{calc ? ' = ?' : ''}</div>
      {bar}
      <div className="answer-grid">
        {choices.map((c, i) => (
          <button key={i} className={`answer-btn ${picked === i ? 'sent' : ''}`} style={{ ['--c' as string]: CHOICE_STYLE[i]!.c }} disabled={picked !== null}
            onClick={() => { setPicked(i); onAnswer(i, Math.round(performance.now() - shownAt.current)); }}>
            <b>{CHOICE_STYLE[i]!.l}</b><span>{c}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Autoroute sur le téléphone du joueur : la référence, puis Plus ou Moins. */
export function AutorouteControls({ room, act, isSent }: { room: PublicRoom; act: Act; isSent: (k: string) => boolean }) {
  const e = room.board!.effect!;
  const a = e.autoroute!;
  const ref = a.cards[a.cards.length - 1]!;
  const key = `guess${a.attempt}-${a.cards.length}`;
  if (e.phase === 'result') {
    return <div className={`card fx-phone result ${e.result?.skipped ? 'skip' : 'win'}`}><div className="fx-big">{e.result?.skipped ? '–' : '✓'}</div><h2>{e.result?.skipped ? 'Sortie de l’Autoroute' : 'Autoroute réussie !'}</h2><p className="fx-phone-text">{e.result?.summary}</p></div>;
  }
  return (
    <div className="card fx-phone">
      <h2>L’Autoroute · carte {Math.min(5, a.cards.length + (e.phase === 'play' ? 1 : 0))}/5</h2>
      <PlayingCardView card={ref} size={110} tone={e.phase === 'reveal' ? (a.last?.ok ? 'ok' : 'ko') : undefined} />
      {e.phase === 'reveal' && a.last && <div className={`fx-pill ${a.last.ok ? 'give' : 'take'}`}>{a.last.ok ? 'Bien vu !' : `Raté : ${a.last.penalty}`}</div>}
      {e.phase === 'play' && (
        <div className="hl-buttons">
          <button className="hl-btn plus" disabled={isSent(key + 'p') || isSent(key + 'm')} onClick={() => act(key + 'p', { type: 'guess', value: 'plus' })}>▲ Plus</button>
          <button className="hl-btn moins" disabled={isSent(key + 'p') || isSent(key + 'm')} onClick={() => act(key + 'm', { type: 'guess', value: 'moins' })}>▼ Moins</button>
        </div>
      )}
      <p className="muted small">Essai n° {a.attempt} · valeur égale = réussi · As le plus haut</p>
    </div>
  );
}

/** Total des dés affiché une fois l'animation finie. */
function DelayedTotal({ value }: { value: number }) {
  const [shown, setShown] = useState(false);
  useEffect(() => { const id = setTimeout(() => setShown(true), 1350); return () => clearTimeout(id); }, []);
  return <div className="fx-big">{shown ? value : '…'}</div>;
}
