import { CHOICE_STYLE } from '../../common/effectUi.tsx';
import { Countdown, TeamLine, type PhoneGameProps } from './GameScreen.tsx';

const SHAPES = ['▲', '◆', '●', '■'];

/** Quiz : quatre gros boutons colorés avec lettre et forme ; le choix reste affiché. */
export function QuizPhone({ room, me, game, view, priv, now, send }: PhoneGameProps) {
  const v = view as { phase: string; i: number; n: number; deadline: number | null; question: { q: string; choices: string[] } | null; reveal: { correct: number; gains: Record<string, number> } | null };
  const mine: number | null = priv?.choice ?? null;
  const passed = !!priv?.passed;
  const head = (
    <div className="g-head">
      <b>Question {Math.min(v.i + 1, v.n)}/{v.n}</b>
      {v.phase === 'question' && <Countdown now={now} until={v.deadline} />}
    </div>
  );
  if (v.phase === 'ready' || !v.question) {
    return <div className="card g-wait">{head}<h2>Prépare-toi…</h2>{game.mode === 'equipes' && <TeamLine room={room} me={me} teams={game.teams!} />}</div>;
  }
  if (v.reveal) {
    const ok = mine !== null && mine === v.reveal.correct;
    return (
      <div className={`card g-result ${mine === null ? '' : ok ? 'ok' : 'ko'}`}>
        {head}
        <div className="g-big">{mine === null ? (passed ? 'Passé' : 'Pas de réponse') : ok ? 'Bonne réponse !' : 'Raté…'}</div>
        {ok && <div className="g-pts">+{v.reveal.gains[me] ?? 0} pts</div>}
        <div className="g-answer" style={{ ['--c' as string]: CHOICE_STYLE[v.reveal.correct]!.c }}>
          <i>{CHOICE_STYLE[v.reveal.correct]!.l}</i>{v.question.choices[v.reveal.correct]}
        </div>
      </div>
    );
  }
  const locked = mine !== null || passed;
  return (
    <div className="card g-quiz">
      {head}
      <p className="g-q">{v.question.q}</p>
      <div className="g-choices">
        {v.question.choices.map((c, i) => (
          <button key={i} className={`g-choice ${mine === i ? 'picked' : ''} ${locked && mine !== i ? 'dim' : ''}`} style={{ ['--c' as string]: CHOICE_STYLE[i]!.c }}
            disabled={locked} onClick={() => send(`q${v.i}`, { type: 'play', act: { choice: i } })}>
            <i>{CHOICE_STYLE[i]!.l}<small>{SHAPES[i]}</small></i><span>{c}</span>
          </button>
        ))}
      </div>
      {locked ? <p className="muted center-t">{passed ? 'Tu as passé cette question.' : 'Réponse verrouillée.'}</p>
        : <button className="btn ghost small g-pass" onClick={() => send(`q${v.i}`, { type: 'play', act: { pass: true } })}>Passer</button>}
    </div>
  );
}
