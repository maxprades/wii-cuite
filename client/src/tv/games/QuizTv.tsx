import { CHOICE_STYLE } from '../../common/effectUi.tsx';
import { AvatarThumb } from '../../common/AvatarThumb.tsx';
import { avatarOf, nameOf } from '../../common/gameNet.ts';
import { CROWDED } from '../playerColors.ts';
import { defaultCast, GameTimer, ScoreBoard, TeamsLine, type TvGameDef, type TvGameProps } from './GameStage.tsx';

const SHAPES = ['▲', '◆', '●', '■'];
const CATS: Record<string, string> = { histoire: 'Histoire', geo: 'Géographie', sciences: 'Sciences', arts: 'Arts et lettres', sport: 'Sport', pop: 'Culture pop', quotidien: 'Vie courante' };

interface QuizView {
  phase: 'ready' | 'question' | 'reveal' | 'done'; i: number; n: number; deadline: number | null;
  question: { q: string; choices: string[]; cat: string; level: number } | null;
  answered: string[];
  reveal: { correct: number; explain: string; source: string; gains: Record<string, number>; answers: Record<string, number | null> } | null;
  scores: Record<string, number>;
  teams: { members: string[]; score: number }[] | null;
}

function View({ room, game, view, now }: TvGameProps) {
  const v = view as QuizView;
  const order = room.board!.order;
  const crowd = order.length > CROWDED;
  const gain = (id: string) => (v.reveal!.gains[id] ? `+${v.reveal!.gains[id]}` : v.reveal!.answers[id] === null ? '—' : '1 🍺');
  const tone = (id: string) => (v.reveal!.gains[id] ? 'ok' : v.reveal!.answers[id] === null ? '' : 'ko');
  const solo = !(game.mode === 'equipes' && game.teams);
  if (v.phase === 'ready' || !v.question) {
    return <div className="panel gs-center"><div className="gs-kicker">Question {v.i + 1} sur {v.n}</div><h2>Attention…</h2></div>;
  }
  return (
    <div className="gs-quiz">
      <div className="panel gs-q">
        <div className="gs-qhead"><span className="gs-kicker">Question {v.i + 1}/{v.n} · {CATS[v.question.cat]} · {'★'.repeat(v.question.level)}</span>
          {v.phase === 'question' && <GameTimer now={now} until={v.deadline} total={20_000} />}</div>
        <h2>{v.question.q}</h2>
        <div className="gs-choices">
          {v.question.choices.map((c, i) => {
            const st = v.reveal ? (i === v.reveal.correct ? 'good' : 'bad') : '';
            const who = v.reveal ? order.filter((id) => v.reveal!.answers[id] === i) : [];
            return (
              <div key={i} className={`gs-choice ${st}`} style={{ ['--c' as string]: CHOICE_STYLE[i]!.c }}>
                <i>{CHOICE_STYLE[i]!.l} {SHAPES[i]}</i><span>{c}</span>
                {who.length > 0 && <div className="gs-who">{who.map((id) => <AvatarThumb key={id} id={avatarOf(room, id)} size={34} mood="still" />)}</div>}
              </div>
            );
          })}
        </div>
        {v.reveal && <p className="gs-explain">{v.reveal.explain}</p>}
      </div>
      <div className="panel gs-side">
        {v.phase === 'question' && (
          <div className="gs-answered">
            {order.map((id) => <span key={id} className={v.answered.includes(id) ? 'ok' : ''}><AvatarThumb id={avatarOf(room, id)} size={40} mood={v.answered.includes(id) ? 'happy' : 'still'} />{nameOf(room, id)}</span>)}
          </div>
        )}
        {v.reveal && !(crowd && solo) && (
          <div className="gs-gains">
            {order.map((id) => <span key={id} className={tone(id)}>{nameOf(room, id)} <b>{gain(id)}</b></span>)}
          </div>
        )}
        {game.mode === 'equipes' && game.teams ? <TeamsLine room={room} teams={game.teams} scores={v.teams?.map((t) => t.score)} /> : <ScoreBoard room={room} scores={v.scores} note={crowd && v.reveal ? (id) => <em className={`gs-note ${tone(id)}`}>{gain(id)}</em> : undefined} />}
      </div>
    </div>
  );
}

function End({ room, game, view }: TvGameProps) {
  const v = view as QuizView;
  const best = Object.entries(v.scores).sort((a, b) => b[1] - a[1])[0];
  return (
    <div className="panel g-end">
      <div className="gs-kicker">Remise des diplômes douteux</div>
      <h2>{game.mode === 'equipes' && v.teams ? `Équipe ${v.teams[0]!.score >= v.teams[1]!.score ? 'Soleil' : 'Lune'} diplômée avec mention « ça passe »` : `${best ? nameOf(room, best[0]) : '?'} reçoit le diplôme de génie autoproclamé`}</h2>
      {game.mode === 'equipes' && game.teams ? <TeamsLine room={room} teams={game.teams} scores={v.teams?.map((t) => t.score)} /> : <ScoreBoard room={room} scores={v.scores} />}
    </div>
  );
}

export const QUIZ_TV: TvGameDef = {
  View, End,
  cast: (p) => {
    const v = p.view as QuizView;
    return defaultCast(p).map((c) => ({
      ...c,
      anim: v.reveal ? (v.reveal.gains[c.id] ? 'joy' : v.reveal.answers[c.id] === null ? 'idle' : 'defeat') : v.answered.includes(c.id) ? 'idle' : 'surprise',
    }));
  },
};
