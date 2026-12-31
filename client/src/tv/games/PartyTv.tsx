import type { AvatarAnim } from '../../common/avatar3d/Avatar3D.tsx';
import { nameOf } from '../../common/gameNet.ts';
import { defaultCast, GameTimer, ScoreBoard, type TvGameDef, type TvGameProps } from './GameStage.tsx';
import { Faces, SpinWheel } from './widgets.tsx';

/* ---------------- J'ai déjà / Je n'ai jamais ---------------- */

interface JamaisView {
  phase: 'vote' | 'reveal' | 'spin' | 'result' | 'done'; i: number; n: number; deadline: number | null; text: string; voted: string[];
  groups: { deja: string[]; jamais: string[]; pass: string[] } | null; target: 'deja' | 'jamais' | null; spinTarget: 'deja' | 'jamais' | null;
  wheel?: ('deja' | 'jamais')[] | null; slice?: number | null;
}
const J_LABELS = ['DÉJÀ', 'JAMAIS', 'DÉJÀ', 'JAMAIS', 'DÉJÀ', 'JAMAIS', 'DÉJÀ', 'JAMAIS'];

function JamaisView({ room, view, now }: TvGameProps) {
  const v = view as JamaisView;
  const order = room.board!.order;
  // Une part par joueur de chaque groupe : la roulette penche du côté le plus nombreux.
  const wheel = v.wheel?.length ? v.wheel : null;
  const labels = wheel ? wheel.map((w) => (w === 'deja' ? 'DÉJÀ' : 'JAMAIS')) : J_LABELS;
  const wheelColors = wheel ? wheel.map((w) => (w === 'deja' ? '#e84393' : '#2e7de1')) : ['#e84393', '#2e7de1'];
  const spinIdx = wheel ? v.slice ?? null : v.spinTarget ? (v.spinTarget === 'deja' ? 4 : 5) : v.target ? (v.target === 'deja' ? 4 : 5) : null;
  return (
    <div className="gs-jamais">
      <div className="panel gs-statement">
        <div className="gs-qhead"><span className="gs-kicker">Affirmation {Math.min(v.i + 1, v.n)}/{v.n}</span>{v.phase === 'vote' && <GameTimer now={now} until={v.deadline} total={25_000} />}</div>
        <h2>« {v.text} »</h2>
        {v.phase === 'vote' && <Faces room={room} ids={order} dim={(id) => !v.voted.includes(id)} mood={(id) => (v.voted.includes(id) ? 'happy' : 'still')} />}
      </div>
      {v.groups && (
        <div className="gs-groups">
          <div className={`panel gs-group deja ${v.target === 'deja' ? 'hit' : v.target ? 'safe' : ''}`}>
            <h3>J’ai déjà</h3>
            {v.groups.deja.length ? <Faces room={room} ids={v.groups.deja} size={56} mood={v.target === 'deja' ? 'sad' : 'happy'} /> : <p className="muted">Personne</p>}
          </div>
          {(v.phase === 'spin' || v.phase === 'result') && (
            <SpinWheel labels={labels} colors={wheelColors} target={spinIdx} size={300} spinMs={3800} fontSize={labels.length > 8 ? 9 : 14} />
          )}
          <div className={`panel gs-group jamais ${v.target === 'jamais' ? 'hit' : v.target ? 'safe' : ''}`}>
            <h3>Jamais</h3>
            {v.groups.jamais.length ? <Faces room={room} ids={v.groups.jamais} size={56} mood={v.target === 'jamais' ? 'sad' : 'happy'} /> : <p className="muted">Personne</p>}
          </div>
        </div>
      )}
      {v.phase === 'result' && v.target && (
        <div className="panel gs-banner">{(v.target === 'deja' ? v.groups?.deja : v.groups?.jamais)?.length ? `Le groupe « ${v.target === 'deja' ? 'J’ai déjà' : 'Jamais'} » reçoit 2 chacun !` : 'Groupe vide : personne ne reçoit rien.'}</div>
      )}
    </div>
  );
}

export const JAMAIS_TV: TvGameDef = {
  View: JamaisView,
  fx: (v: JamaisView) => ({ level: v.phase === 'spin' ? 1 : 0, event: v.phase === 'result' }),
  End: ({ game }) => <div className="panel g-end"><div className="gs-kicker">Confessions terminées</div><h2>Le karaoké ferme ses portes : ce qui a été dit au {game.title} reste au {game.title}.</h2></div>,
  cast: (p) => {
    const v = p.view as JamaisView;
    return defaultCast(p).map((c) => {
      let anim: AvatarAnim = v.voted.includes(c.id) ? 'idle' : 'surprise';
      if (v.target && v.groups) anim = (v.target === 'deja' ? v.groups.deja : v.groups.jamais).includes(c.id) ? 'defeat' : 'joy';
      else if (v.phase === 'spin') anim = 'surprise';
      return { ...c, anim };
    });
  },
};

/* ---------------- L'Imposteur ---------------- */

interface ImpView {
  phase: 'word' | 'clues' | 'vote' | 'reveal' | 'result' | 'done'; round: number; rounds: number; deadline: number | null; second: boolean; clueMs: number;
  order: string[]; speaker: number; candidates: string[]; voted: string[]; votes: Record<string, string | null> | null;
  reveal: { impostor: string; crowd: string; odd: string; caught: boolean; accused: string | null; tie: boolean } | null;
}

function ImpView({ room, view, now }: TvGameProps) {
  const v = view as ImpView;
  const order = room.board!.order;
  const head = <div className="gs-qhead"><span className="gs-kicker">Manche {v.round + 1}/{v.rounds}{v.second ? ' · second tour entre ex æquo' : ''}</span>{(v.phase === 'clues' || v.phase === 'vote') && <GameTimer now={now} until={v.deadline} total={v.phase === 'vote' ? 45_000 : v.clueMs} />}</div>;
  if (v.phase === 'word') return <div className="panel gs-center">{head}<h2>Regardez votre mot en secret…</h2><p className="gs-uni">Un passager du train a un mot légèrement différent. Il ne le sait peut-être pas.</p></div>;
  if (v.phase === 'clues') {
    return (
      <div className="panel gs-center gs-imp">
        {head}
        <h2>Un indice chacun, à voix haute</h2>
        <ol className="gs-order">{v.order.map((id, i) => <li key={id} className={i === v.speaker ? 'on' : i < v.speaker ? 'past' : ''}>{nameOf(room, id)}{i === v.speaker ? ' 🎙️' : ''}</li>)}</ol>
      </div>
    );
  }
  const tally = new Map<string, number>();
  if (v.votes) for (const t of Object.values(v.votes)) if (t) tally.set(t, (tally.get(t) ?? 0) + 1);
  return (
    <div className="panel gs-center gs-imp">
      {head}
      <h2>{v.phase === 'vote' ? 'Vote secret : qui est l’imposteur ?' : v.reveal ? (v.reveal.caught ? `${nameOf(room, v.reveal.impostor)} était l’imposteur : démasqué !` : `L’imposteur ${nameOf(room, v.reveal.impostor)} s’échappe !`) : 'Dépouillement…'}</h2>
      {v.phase === 'vote' && <Faces room={room} ids={order} dim={(id) => !v.voted.includes(id)} />}
      {v.votes && (
        <div className="gs-votes">
          {v.candidates.map((id) => <div key={id} className={`gs-vote ${v.reveal?.impostor === id ? 'imp' : ''}`}><Faces room={room} ids={[id]} size={52} mood={v.reveal ? (v.reveal.impostor === id ? (v.reveal.caught ? 'sad' : 'happy') : 'still') : 'still'} /><b>{tally.get(id) ?? 0} vote{(tally.get(id) ?? 0) > 1 ? 's' : ''}</b></div>)}
        </div>
      )}
      {v.reveal && <p className="gs-words">Mot commun : <b>{v.reveal.crowd}</b> · mot de l’imposteur : <b>{v.reveal.odd}</b>{v.reveal.caught ? ' · il reçoit 2' : ' · il distribue 2'}</p>}
    </div>
  );
}

export const IMPOSTEUR_TV: TvGameDef = {
  View: ImpView,
  End: () => <div className="panel g-end"><div className="gs-kicker">Terminus</div><h2>Le train entre en gare. Tout le monde descend… en se regardant de travers.</h2></div>,
  cast: (p) => {
    const v = p.view as ImpView;
    return defaultCast(p).map((c) => {
      let anim: AvatarAnim = 'idle';
      if (v.phase === 'clues') anim = v.order[v.speaker] === c.id ? 'joy' : 'idle';
      if (v.reveal) anim = c.id === v.reveal.impostor ? (v.reveal.caught ? 'defeat' : 'joy') : v.reveal.caught ? 'joy' : 'surprise';
      return { ...c, anim, highlight: v.phase === 'clues' && v.order[v.speaker] === c.id };
    });
  },
};

/* ---------------- Tribunal du mauvais goût ---------------- */

interface TribView {
  phase: 'prompt' | 'pick' | 'judge' | 'verdict' | 'done'; round: number; rounds: number; deadline: number | null; judge: string; players: string[];
  prompt: string; submitted: string[]; answers: string[] | null;
  verdict: { winner: { text: string; author: string; index: number } | null; authors: string[] } | null; scores: Record<string, number>;
}

function fill(prompt: string, answer?: string) {
  const parts = prompt.split('____');
  if (!answer) return <>{parts.map((p, i) => <span key={i}>{p}{i < parts.length - 1 && <u className="gs-blank">______</u>}</span>)}</>;
  return <>{parts.map((p, i) => <span key={i}>{p}{i < parts.length - 1 && <u className="gs-fill">{answer}</u>}</span>)}</>;
}

function TribView({ room, view, now }: TvGameProps) {
  const v = view as TribView;
  const pickers = v.players.filter((p) => p !== v.judge);
  return (
    <div className="gs-trib">
      <div className="panel gs-prompt">
        <div className="gs-qhead"><span className="gs-kicker">Audience {v.round + 1}/{v.rounds} · juge : {nameOf(room, v.judge)}</span>{(v.phase === 'pick' || v.phase === 'judge') && <GameTimer now={now} until={v.deadline} total={v.phase === 'pick' ? 60_000 : 75_000} />}</div>
        <h2>{fill(v.prompt, v.verdict?.winner?.text)}</h2>
        {v.phase === 'pick' && <Faces room={room} ids={pickers} dim={(id) => !v.submitted.includes(id)} mood={(id) => (v.submitted.includes(id) ? 'happy' : 'still')} />}
      </div>
      {v.answers && (
        <div className="gs-cards">
          {v.answers.map((t, i) => {
            const win = v.verdict?.winner?.index === i;
            return (
              <div key={i} className={`gs-acard ${win ? 'win' : v.verdict ? 'lose' : ''}`}>
                <i>{i + 1}</i><span>{t}</span>
                {v.verdict && <small>{nameOf(room, v.verdict.authors[i]!)}</small>}
              </div>
            );
          })}
        </div>
      )}
      {v.phase === 'judge' && <div className="panel gs-banner">{nameOf(room, v.judge)} délibère sur son téléphone…</div>}
      {v.verdict && <div className="panel gs-banner">{v.verdict.winner ? `Coupable de mauvais goût : ${nameOf(room, v.verdict.winner.author)}, qui distribue 2 !` : 'Le juge s’est endormi : affaire classée.'}</div>}
    </div>
  );
}

export const TRIBUNAL_TV: TvGameDef = {
  View: TribView,
  fx: (v: TribView) => ({ level: 0, event: v.verdict !== null }),
  End: ({ room, view }) => (
    <div className="panel g-end"><div className="gs-kicker">La cour se retire</div><h2>Palmarès du mauvais goût</h2><ScoreBoard room={room} scores={(view as TribView).scores} unit="victoire(s)" /></div>
  ),
  cast: (p) => {
    const v = p.view as TribView;
    return defaultCast(p, v.players).map((c) => ({
      ...c,
      anim: v.verdict?.winner ? (v.verdict.winner.author === c.id ? 'joy' : 'defeat') : c.id === v.judge ? (v.phase === 'judge' ? 'surprise' : 'idle') : v.submitted.includes(c.id) ? 'idle' : 'surprise',
      highlight: c.id === v.judge,
    }));
  },
};
