import { useState } from 'react';
import type { PublicRoom } from '@wii-cuite/shared';
import { AvatarThumb } from '../../common/AvatarThumb.tsx';
import { avatarOf, nameOf } from '../../common/gameNet.ts';
import { Countdown, type PhoneGameProps } from './GameScreen.tsx';

/** Grille d'avatars à toucher (vote, désignation). */
export function PeoplePick({ room, ids, picked, onPick, disabled }: { room: PublicRoom; ids: string[]; picked?: string | null; onPick: (id: string) => void; disabled?: boolean }) {
  return (
    <div className="give-grid">
      {ids.map((id) => (
        <button key={id} className={`give-btn ${picked === id ? 'on' : ''}`} disabled={disabled} onClick={() => onPick(id)}>
          <AvatarThumb id={avatarOf(room, id)} size={64} mood={picked === id ? 'happy' : 'idle'} />
          <span>{nameOf(room, id)}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------------- J'ai déjà / Je n'ai jamais ---------------- */

const VOTE_LABEL: Record<string, string> = { deja: 'J’ai déjà', jamais: 'Jamais', pass: 'Passé' };

export function JamaisPhone({ view, priv, now, send }: PhoneGameProps) {
  const v = view as { phase: string; i: number; n: number; deadline: number | null; text: string; target: 'deja' | 'jamais' | null };
  const mine: string | null = priv?.vote ?? null;
  const head = <div className="g-head"><b>Affirmation {Math.min(v.i + 1, v.n)}/{v.n}</b>{v.phase === 'vote' && <Countdown now={now} until={v.deadline} />}</div>;
  if (v.phase === 'vote') {
    return (
      <div className="card">
        {head}
        <p className="g-q g-statement">{v.text}</p>
        <div className="g-row">
          <button className={`g-btn ${mine === 'deja' ? 'on' : ''}`} style={{ ['--c' as string]: '#e84393' }} disabled={!!mine} onClick={() => send(`j${v.i}`, { type: 'play', act: { vote: 'deja' } })}>J’ai déjà</button>
          <button className={`g-btn ${mine === 'jamais' ? 'on' : ''}`} style={{ ['--c' as string]: '#2e7de1' }} disabled={!!mine} onClick={() => send(`j${v.i}`, { type: 'play', act: { vote: 'jamais' } })}>Jamais</button>
        </div>
        {mine ? <p className="muted center-t">Choix verrouillé : <b>{VOTE_LABEL[mine]}</b></p>
          : <button className="btn ghost small g-pass" onClick={() => send(`j${v.i}`, { type: 'play', act: { vote: 'pass' } })}>Passer discrètement</button>}
      </div>
    );
  }
  const hit = v.target && mine === v.target;
  return (
    <div className={`card g-result ${v.target ? (hit ? 'ko' : 'ok') : ''}`}>
      {head}
      <p className="g-q g-statement small">{v.text}</p>
      <div className="g-chip">Ton choix : <b>{mine ? VOTE_LABEL[mine] : 'aucun'}</b></div>
      {v.target ? <div className="g-big">{hit ? 'Ton groupe reçoit 2 !' : 'Épargné(e) !'}</div> : <p className="muted center-t">La roulette va désigner un groupe…</p>}
    </div>
  );
}

/* ---------------- L'Imposteur ---------------- */

export function ImposteurPhone({ room, me, view, priv, now, send }: PhoneGameProps) {
  const v = view as {
    phase: string; round: number; rounds: number; deadline: number | null; second: boolean; order: string[]; speaker: number; candidates: string[];
    reveal: { impostor: string; crowd: string; odd: string; caught: boolean } | null;
  };
  const word: string | null = priv?.word ?? null;
  const vote: string | null = priv?.vote ?? null;
  const head = <div className="g-head"><b>Manche {v.round + 1}/{v.rounds}{v.second ? ' · second tour' : ''}</b>{(v.phase === 'clues' || v.phase === 'vote') && <Countdown now={now} until={v.deadline} />}</div>;
  const wordCard = word && <div className="g-word"><small>Ton mot secret</small><b>{word}</b></div>;
  if (v.phase === 'word') return <div className="card">{head}{wordCard}<p className="g-tip">Ne le montre à personne. Les autres ont peut-être un mot différent… ou c’est toi.</p></div>;
  if (v.phase === 'clues') {
    const speaker = v.order[v.speaker];
    const mine = speaker === me;
    return (
      <div className="card">
        {head}{wordCard}
        <div className="g-chip">{mine ? 'À toi : donne un indice court à voix haute.' : `${nameOf(room, speaker ?? '')} donne son indice…`}</div>
        <ol className="g-order">{v.order.map((id, i) => <li key={id} className={i === v.speaker ? 'on' : i < v.speaker ? 'past' : ''}>{nameOf(room, id)}</li>)}</ol>
        {mine && <button className="g-btn" style={{ ['--c' as string]: '#2fb456' }} onClick={() => send(`clue${v.round}-${v.second}-${v.speaker}`, { type: 'play', act: { done: true } })}>J’ai donné mon indice</button>}
      </div>
    );
  }
  if (v.phase === 'vote') {
    const ids = v.candidates.filter((id) => id !== me);
    return (
      <div className="card">
        {head}{wordCard}
        <h2>Qui est l’imposteur ?</h2>
        <PeoplePick room={room} ids={ids} picked={vote} disabled={!!vote} onPick={(id) => send(`vote${v.round}-${v.second}`, { type: 'play', act: { vote: id } })} />
        {vote && <p className="muted center-t">Vote verrouillé.</p>}
      </div>
    );
  }
  if (v.reveal) {
    const iAm = v.reveal.impostor === me;
    const good = iAm ? !v.reveal.caught : v.reveal.caught;
    return (
      <div className={`card g-result ${good ? 'ok' : 'ko'}`}>
        {head}
        <div className="g-big">{iAm ? (v.reveal.caught ? 'Démasqué(e) !' : 'Tu t’es échappé(e) !') : v.reveal.caught ? 'Imposteur démasqué !' : 'L’imposteur s’échappe…'}</div>
        <div className="g-chip">Mot commun : <b>{v.reveal.crowd}</b> · Imposteur : <b>{v.reveal.odd}</b></div>
      </div>
    );
  }
  return <div className="card g-wait">{head}{wordCard}<h2>Dépouillement…</h2></div>;
}

/* ---------------- Tribunal du mauvais goût ---------------- */

export function TribunalPhone({ room, view, priv, now, send }: PhoneGameProps) {
  const v = view as { phase: string; round: number; rounds: number; deadline: number | null; judge: string; prompt: string; answers: string[] | null; verdict: { winner: { text: string; author: string; index: number } | null } | null };
  const hand: { id: string; text: string }[] = priv?.hand ?? [];
  const submitted: { id: string; text: string } | null = priv?.submitted ?? null;
  const judge = !!priv?.judge;
  const [zoom, setZoom] = useState<string | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const head = <div className="g-head"><b>Audience {v.round + 1}/{v.rounds}</b>{(v.phase === 'pick' || v.phase === 'judge') && <Countdown now={now} until={v.deadline} />}</div>;
  const prompt = <p className="g-q g-prompt">{v.prompt}</p>;
  const handView = (
    <div className="g-answers">
      {hand.map((c) => (
        <button key={c.id} className={`g-ans ${zoom === c.id ? 'zoom' : ''}`} onClick={() => setZoom(zoom === c.id ? null : c.id)}>{c.text}</button>
      ))}
    </div>
  );
  if (v.phase === 'judge' && judge && v.answers) {
    return (
      <div className="card">
        {head}{prompt}
        <h2>Tu es juge : ta préférée ?</h2>
        <div className="g-answers">
          {v.answers.map((t, i) => <button key={i} className={`g-ans ${sel === i ? 'zoom on' : ''}`} onClick={() => setSel(i)}><i>{i + 1}</i> {t}</button>)}
        </div>
        <button className="g-btn" disabled={sel === null} style={{ ['--c' as string]: '#6c5ce7' }} onClick={() => send(`judge${v.round}`, { type: 'play', act: { pick: sel } })}>Rendre le verdict</button>
      </div>
    );
  }
  if (v.phase === 'pick' && !judge && !submitted) {
    const z = hand.find((c) => c.id === zoom);
    return (
      <div className="card">
        {head}{prompt}
        <p className="g-tip">Touche une réponse pour l’agrandir, puis pose-la.</p>
        {handView}
        <button className="g-btn" disabled={!z} style={{ ['--c' as string]: '#6c5ce7' }} onClick={() => z && send(`card${v.round}`, { type: 'play', act: { card: z.id } })}>Poser cette réponse</button>
      </div>
    );
  }
  const status = judge
    ? v.phase === 'pick' ? 'Tu es juge : les autres choisissent leurs réponses.' : v.phase === 'verdict' ? 'Verdict rendu !' : 'Lecture de la phrase…'
    : submitted ? `Ta réponse : « ${submitted.text} »` : v.phase === 'judge' ? 'Le juge délibère…' : v.phase === 'verdict' ? 'Verdict !' : 'Nouvelle affaire…';
  const won = v.verdict?.winner && submitted && v.verdict.winner.text === submitted.text;
  return (
    <div className={`card ${won ? 'g-result ok' : ''}`}>
      {head}{prompt}
      <div className="g-chip">{status}</div>
      {won && <div className="g-big">Ta réponse gagne !</div>}
      {v.verdict?.winner && !won && <div className="g-chip">Gagnante : « {v.verdict.winner.text} » ({nameOf(room, v.verdict.winner.author)})</div>}
      <p className="g-tip">Ta main</p>
      {handView}
    </div>
  );
}
