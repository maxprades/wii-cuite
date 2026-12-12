import type { PublicBoard, PublicPlayer } from '@wii-cuite/shared';
import { AvatarThumb } from '../../common/AvatarThumb.tsx';
import { CHOICE_STYLE, Chest, DieFace, PlayingCardView, TimeBar, useServerNow } from '../../common/effectUi.tsx';

const PLAY_TOTAL = { buzzer: 5000, des: 15000, question: 12000, calcul: 10000, coffres: 15000 } as const;

/**
 * Événement mystère sur le Mac : tout le salon participe. On montre qui a
 * déjà agi, jamais ce qu'il a choisi avant la révélation.
 */
export function MysteryPanel({ board, players, offset, frozenAt }: { board: PublicBoard; players: PublicPlayer[]; offset: number; frozenAt: number | null }) {
  const e = board.effect!;
  const m = e.mystery!;
  const now = useServerNow(offset, frozenAt, 60);
  const byId = new Map(players.map((p) => [p.id, p]));
  const name = (id?: string | null) => (id ? byId.get(id)?.name ?? '?' : '?');
  const bar = e.playUntil ? <TimeBar now={now} until={e.playUntil} total={PLAY_TOTAL[m.type]} /> : null;
  const roster = (ids: string[], show?: (id: string) => React.ReactNode) => (
    <div className="mys-roster">
      {ids.map((id) => (
        <div key={id} className={`mys-p ${m.done.includes(id) ? 'done' : ''} ${m.reveal?.star === id ? 'star' : ''} ${!byId.get(id)?.connected ? 'off' : ''}`}>
          <AvatarThumb id={byId.get(id)!.avatarId} size={58} mood={m.done.includes(id) ? 'happy' : 'idle'} />
          <b>{name(id)}</b>
          <small>{show ? show(id) : m.done.includes(id) ? '✓' : byId.get(id)?.connected ? '…' : 'hors ligne'}</small>
        </div>
      ))}
    </div>
  );

  let body: React.ReactNode;
  if (e.phase === 'intro') {
    body = (
      <div className="mys-intro">
        <div className="mys-bang">Mystère !</div>
        <div className="mys-title">{e.title}</div>
        <p>{e.text}</p>
        <small>{name(e.player)} a réveillé un mystère caché. Tout le monde joue !</small>
      </div>
    );
  } else if (e.phase === 'play') {
    if (m.type === 'buzzer') {
      const green = m.goAt !== undefined && now >= m.goAt;
      body = <>
        <div className={`traffic big ${green ? 'go' : 'wait'}`}><i className="red" /><i className="green" /></div>
        <p className="fx-text">{green ? 'BUZZEZ !' : 'Attendez le vert…'}</p>
        {roster(m.participants)}
      </>;
    } else if (m.type === 'des') {
      const r = m.round!;
      body = <>
        <p className="fx-text">{r.purpose === 'all' ? 'Chacun lance ses deux dés sur son téléphone.' : r.purpose === 'low' ? 'Égalité au plus bas : relance !' : 'Égalité au plus haut : relance !'}</p>
        {roster(r.players)}
        {bar}
      </>;
    } else if (m.type === 'coffres') {
      body = <>
        <div className="mys-chests">{[1, 2, 3].map((n) => <Chest key={n} n={n} />)}</div>
        <p className="fx-text">Choisissez un coffre en secret…</p>
        {roster(m.participants)}
        {bar}
      </>;
    } else {
      body = <>
        <div className={`fx-q ${m.type === 'calcul' ? 'calc' : ''}`}>{m.question?.text}{m.type === 'calcul' ? ' = ?' : ''}</div>
        <div className="fx-choices">{m.question?.choices.map((c, i) => <div key={i} className="fx-choice" style={{ ['--c' as string]: CHOICE_STYLE[i]!.c }}><b>{CHOICE_STYLE[i]!.l}</b>{c}</div>)}</div>
        {bar}
        {roster(m.participants)}
      </>;
    }
  } else if (e.phase === 'reveal' && m.type === 'des') {
    const r = m.rounds![m.rounds!.length - 1]!;
    body = <>
      <p className="fx-text">{r.purpose === 'all' ? 'Les dés sont jetés !' : 'Relance !'}</p>
      <div className="mys-roster">
        {r.players.map((id) => (
          <div key={id} className="mys-p dice">
            <AvatarThumb id={byId.get(id)!.avatarId} size={50} mood="idle" />
            <b>{name(id)}</b>
            <div className="two-dice"><DieFace value={r.rolls[id]![0]} size={44} /><DieFace value={r.rolls[id]![1]} size={44} /></div>
            <span className="sum">{r.rolls[id]![0] + r.rolls[id]![1]}</span>
          </div>
        ))}
      </div>
    </>;
  } else {
    const rv = m.reveal;
    body = <>
      {m.type === 'coffres' && rv && <div className="mys-chests">{[0, 1, 2].map((i) => <Chest key={i} n={i + 1} open trapped={rv.trapped === i} />)}</div>}
      {(m.type === 'question' || m.type === 'calcul') && m.question && rv?.correct !== undefined && (
        <div className="fx-q small">{m.question.text}{m.type === 'calcul' ? ' = ' : ' → '}<b>{m.question.choices[rv.correct]}</b></div>
      )}
      {rv && roster(rv.lines.map((l) => l.playerId), (id) => {
        const l = rv.lines.find((x) => x.playerId === id)!;
        return <span className={`tone ${l.tone}`}>{l.text}</span>;
      })}
      {rv?.note && <div className="fx-badge">{rv.note}</div>}
      {e.phase === 'give' && <div className="fx-give"><span>{name(e.giver)} choisit à qui distribuer <b>2</b>…</span></div>}
      {e.phase === 'result' && e.recipient && <div className="fx-verdict win">{name(e.giver)} distribue 2 à {name(e.recipient)}</div>}
      {e.phase === 'result' && e.result?.skipped && <div className="fx-verdict skip">Clôturé<small>{e.result.summary}</small></div>}
    </>;
  }
  return (
    <div className={`panel effect-card mystery-card mys-${m.type}`} style={{ ['--c' as string]: '#a55eea' }}>
      {e.phase !== 'intro' && <div className="fx-head mys-head"><span className="fx-kind">Mystère</span><b>{e.title}</b></div>}
      {body}
    </div>
  );
}

/** Autoroute sur le Mac : la série de 5 cartes, la référence et le verdict. */
export function AutoroutePanel({ board }: { board: PublicBoard }) {
  const e = board.effect!;
  const a = e.autoroute!;
  const last = a.last;
  const failed = e.phase === 'reveal' && last && !last.ok;
  return (
    <>
      <div className="auto-row">
        {Array.from({ length: 5 }, (_, i) => {
          const c = a.cards[i];
          const isLast = i === a.cards.length - 1 && e.phase === 'reveal';
          return (
            <div key={i} className="auto-slot">
              <PlayingCardView card={c} hidden={!c} size={74} tone={isLast ? (last?.ok ? 'ok' : 'ko') : undefined} />
              <small>{i + 1}</small>
            </div>
          );
        })}
      </div>
      <div className="auto-info">
        <span>Essai n° {a.attempt}</span>
        {a.total > 0 && <span>Pénalités : {a.total}</span>}
      </div>
      {e.phase === 'play' && <div className="fx-ready small">{last && !last.ok ? 'Nouvelle autoroute ! ' : ''}Plus ou moins que {a.cards.length === 1 ? 'la première carte' : 'cette carte'} ?</div>}
      {e.phase === 'reveal' && last && (
        <div className={`fx-verdict ${last.ok ? 'win' : 'lose'}`}>
          {last.ok ? `✓ ${last.guess === 'plus' ? 'Plus' : 'Moins'} : bien vu !` : `✗ Raté à la carte ${last.position} : ${last.penalty}`}
          {failed && <small>On reconstruit l’autoroute…</small>}
        </div>
      )}
      {e.phase === 'result' && e.result && (
        <div className={`fx-verdict ${e.result.skipped ? 'skip' : 'win'}`}>{e.result.skipped ? 'Sortie de l’Autoroute' : 'Autoroute réussie !'}<small>{e.result.summary}</small></div>
      )}
    </>
  );
}
