import type { AvatarAnim } from '../../common/avatar3d/Avatar3D.tsx';
import { PlayingCardView } from '../../common/effectUi.tsx';
import { nameOf } from '../../common/gameNet.ts';
import { defaultCast, GameTimer, ScoreBoard, TeamsLine, type TvGameDef, type TvGameProps } from './GameStage.tsx';
import { Faces } from './widgets.tsx';

type Card = { rank: number; suit: number };
const RANK_WORD: Record<number, string> = { 11: 'Valet', 12: 'Dame', 13: 'Roi', 14: 'As', 0: 'Joker' };
const rankWord = (r: number) => RANK_WORD[r] ?? String(r);
/** Classement « le moins est le mieux » : on inverse pour ScoreBoard. */
const fewest = (taken: Record<string, number>) => Object.fromEntries(Object.entries(taken).map(([k, v]) => [k, -v]));

/* ---------------- Le 99 ---------------- */

interface NonView {
  phase: 'play' | 'show' | 'lost' | 'done'; deadline: number | null; total: number; dir: number; players: string[]; alive: string[];
  current: string | null; last: { by: string; card: Card; choice?: number; from: number; to: number; tens: number | null; drink?: number | null; ultime: boolean; auto: boolean } | null;
  loser: { id: string; penalty: number; hand: Card[]; illegal: boolean } | null; botOut: string[]; handSizes: Record<string, number>; deckLeft: number;
}

function NonView({ room, view, now }: TvGameProps) {
  const v = view as NonView;
  const hot = v.total >= 90;
  return (
    <div className="gs-99">
      <div className={`panel gs-counter ${hot ? 'hot' : ''} ${v.last?.ultime ? 'ultime' : ''}`}>
        <small>Total</small>
        <b>{v.total}</b>
        <span className="gs-dir">{v.dir === 1 ? '↻' : '↺'}</span>
        {v.last?.ultime && <div className="gs-ultime">CUL SEC !</div>}
      </div>
      <div className="panel gs-side">
        {v.current && <div className="gs-qhead"><span className="gs-kicker">Au tour de {nameOf(room, v.current)}</span><GameTimer now={now} until={v.deadline} total={v.current.startsWith('bot:') ? 1800 : 45_000} /></div>}
        {v.last && (
          <div className="gs-last">
            <PlayingCardView card={v.last.card} size={84} />
            <span>{nameOf(room, v.last.by)}{v.last.auto ? ' (absent)' : ''} : {v.last.from} → <b>{v.last.to}</b>{v.last.card.rank === 12 ? ' · sens inversé' : ''}{v.last.tens ? ` · pile sur la dizaine : distribue ${v.last.tens}` : ''}{v.last.drink ? ` · dizaine dépassée : boit ${v.last.drink}` : ''}{v.last.ultime ? ' · 99 pile : cul sec !' : ''}</span>
          </div>
        )}
        {v.loser && (
          <div className="gs-loser">
            <b>{nameOf(room, v.loser.id)} {v.loser.illegal ? 'a dépassé 99' : 'n’a plus de sortie'} !</b>
            <div className="g-row">{v.loser.hand.map((c, i) => <PlayingCardView key={i} card={c} size={48} />)}</div>
            <span>{v.loser.id.startsWith('bot:') ? 'Le bot est éliminé, la partie continue.' : `Carte la plus faible : il reçoit ${v.loser.penalty}.`}</span>
          </div>
        )}
        <Faces room={room} ids={v.players} dim={(id) => !v.alive.includes(id)} mood={(id) => (v.loser?.id === id ? 'sad' : v.current === id ? 'happy' : 'still')} />
        <small className="muted">Pioche : {v.deckLeft} cartes</small>
      </div>
    </div>
  );
}

export const NONANTE_TV: TvGameDef = {
  View: NonView,
  fx: (v: NonView) => ({ level: Math.min(1, v.total / 99), event: v.phase === 'lost' }),
  End: ({ room, view }) => {
    const v = view as NonView;
    return <div className="panel g-end"><div className="gs-kicker">Surchauffe !</div><h2>{v.loser ? `${nameOf(room, v.loser.id)} a fait sauter les plombs de la centrale (${v.loser.penalty}).` : 'La centrale a tenu le coup.'}</h2></div>;
  },
  cast: (p) => {
    const v = p.view as NonView;
    return defaultCast(p, v.players).map((c) => {
      let anim: AvatarAnim = c.id === v.current ? 'surprise' : 'idle';
      if (v.loser?.id === c.id) anim = v.loser.id.startsWith('bot:') ? 'fall' : 'defeat';
      else if (v.last?.by === c.id && v.last.tens) anim = 'joy';
      else if (v.last?.by === c.id && (v.last.drink || v.last.ultime)) anim = 'defeat';
      if (!v.alive.includes(c.id) && v.loser?.id !== c.id) anim = 'fall';
      return { ...c, anim, highlight: c.id === v.current };
    });
  },
};

/* ---------------- La Pyramide ---------------- */

interface PyrView {
  phase: 'choose' | 'reveal' | 'done'; rows: number; deadline: number | null; cumul: number; active: string; activeTeam: number | null;
  slots: { row: number; value: number; card: Card | null }[];
  last: { slot: number; guess: 'rouge' | 'noir' | null; ok: boolean | null; amount: number; by: string; shares: Record<string, number> | null } | null;
  taken: Record<string, number>;
}

function PyrView({ room, game, view, now }: TvGameProps) {
  const v = view as PyrView;
  const rows: number[][] = [];
  v.slots.forEach((s, i) => { (rows[s.row - 1] ??= []).push(i); });
  const size = v.rows >= 8 ? 40 : v.rows >= 7 ? 46 : 54;
  return (
    <div className="gs-pyr">
      <div className="panel gs-pyrbox">
        {[...rows].reverse().map((r) => (
          <div key={r[0]} className="gs-pyr-row">
            <span className="gs-rowv">{v.slots[r[0]!]!.value}</span>
            {r.map((i) => <div key={i} className={`gs-pyr-c ${v.last?.slot === i && v.phase === 'reveal' ? (v.last.ok === false ? 'ko' : v.last.ok ? 'ok' : 'pop') : ''}`}><PlayingCardView card={v.slots[i]!.card ?? undefined} hidden={!v.slots[i]!.card} size={size} /></div>)}
          </div>
        ))}
      </div>
      <div className="panel gs-side">
        <div className="gs-qhead"><span className="gs-kicker">{v.phase === 'done' ? 'Pyramide terminée' : `Au tour de ${nameOf(room, v.active)}`}</span>{v.phase === 'choose' && <GameTimer now={now} until={v.deadline} total={45_000} />}</div>
        <div className="gs-cumul"><small>Cumul</small><b>{v.cumul}</b></div>
        {v.last && v.phase === 'reveal' && (
          <div className={`gs-pyrlast ${v.last.ok === false ? 'ko' : v.last.ok ? 'ok' : ''}`}>
            {v.last.guess === null ? `${nameOf(room, v.last.by)} absent : carte retournée sans annonce.` : v.last.ok ? `${nameOf(room, v.last.by)} annonce ${v.last.guess} : juste ! Cumul ${v.last.amount}.` : `${nameOf(room, v.last.by)} annonce ${v.last.guess} : raté ! ${game.mode === 'equipes' ? 'L’équipe reçoit' : 'Reçoit'} ${v.last.amount}.`}
          </div>
        )}
        {game.mode === 'equipes' && game.teams ? <TeamsLine room={room} teams={game.teams} /> : <ScoreBoard room={room} scores={v.taken} unit="reçu(s)" title="Reçu pendant la Pyramide" />}
      </div>
    </div>
  );
}

export const PYRAMIDE_TV: TvGameDef = {
  View: PyrView,
  fx: (v: PyrView) => ({ level: 0, event: v.phase === 'reveal' && v.last?.ok === false }),
  End: ({ room, view }) => <div className="panel g-end"><div className="gs-kicker">Le sphinx ricane</div><h2>Les momies rangent la pyramide. Les moins maudits :</h2><ScoreBoard room={room} scores={fewest((view as PyrView).taken)} unit="" title="Classement (moins reçu = mieux)" /></div>,
  cast: (p) => {
    const v = p.view as PyrView;
    return defaultCast(p).map((c) => {
      let anim: AvatarAnim = c.id === v.active && v.phase === 'choose' ? 'surprise' : 'idle';
      if (v.phase === 'reveal' && v.last && v.last.by === c.id) anim = v.last.ok === false ? 'defeat' : v.last.ok ? 'joy' : 'idle';
      if (v.phase === 'reveal' && v.last?.shares?.[c.id]) anim = 'defeat';
      return { ...c, anim, highlight: c.id === v.active };
    });
  },
};

/* ---------------- Le Carré ---------------- */

interface CarView {
  phase: 'memo' | 'flip' | 'announce' | 'decide' | 'result' | 'done'; deadline: number | null; size: number; idx: number;
  grid: { value: number; card: Card | null }[]; claims: { by: string; target: string; slot: number }[]; qi: number; answered: string[];
  result: { claim: { by: string; target: string; slot: number }; verdict: 'crois' | 'menteur'; shown: Card | null; truthful: boolean | null; loser: string; amount: number } | null;
  taken: Record<string, number>; players: string[];
}

function CarView({ room, view, now }: TvGameProps) {
  const v = view as CarView;
  const rows: number[][] = [];
  v.grid.forEach((c, i) => { (rows[c.value - 1] ??= []).push(i); });
  const cell = v.grid[v.idx];
  const claim = v.claims[v.qi];
  const size = v.size >= 5 ? 50 : 60;
  return (
    <div className="gs-carre">
      <div className="panel gs-carrebox">
        {[...rows].reverse().map((r) => (
          <div key={r[0]} className="gs-pyr-row">
            <span className="gs-rowv">{v.grid[r[0]!]!.value}</span>
            {r.map((i) => <div key={i} className={`gs-pyr-c ${i === v.idx ? 'cur' : i < v.idx ? 'past' : ''}`}><PlayingCardView card={v.grid[i]!.card ?? undefined} hidden={!v.grid[i]!.card} size={size} /></div>)}
          </div>
        ))}
      </div>
      <div className="panel gs-side">
        <div className="gs-qhead">
          <span className="gs-kicker">{v.phase === 'memo' ? 'Mémorisez vos cartes !' : cell ? `Carte ${v.idx + 1}/${v.grid.length} · vaut ${cell.value}` : 'Le Carré'}</span>
          {['memo', 'announce', 'decide'].includes(v.phase) && <GameTimer now={now} until={v.deadline} total={v.phase === 'memo' ? 10_000 : v.phase === 'announce' ? 14_000 : 20_000} />}
        </div>
        {v.phase === 'announce' && <><h3 className="gs-h3">Qui a un {cell?.card ? rankWord(cell.card.rank) : '?'} ?</h3><Faces room={room} ids={v.players} dim={(id) => !v.answered.includes(id)} /></>}
        {v.claims.length > 0 && v.phase !== 'announce' && (
          <div className="gs-claims">
            {v.claims.map((c, i) => <div key={i} className={i === v.qi ? 'on' : i < v.qi ? 'past' : ''}><b>{nameOf(room, c.by)}</b> → {nameOf(room, c.target)} <small>(emplacement {c.slot + 1})</small></div>)}
          </div>
        )}
        {v.phase === 'decide' && claim && <div className="gs-banner small">{nameOf(room, claim.target)} : « Je te crois » ou « Menteur ! » ?</div>}
        {v.phase === 'result' && v.result && (
          <div className={`gs-carres ${v.result.verdict === 'menteur' ? (v.result.truthful ? 'ok' : 'ko') : ''}`}>
            {v.result.shown && <PlayingCardView card={v.result.shown} size={70} tone={v.result.truthful ? 'ok' : 'ko'} />}
            <span>{v.result.verdict === 'crois' ? `${nameOf(room, v.result.claim.target)} le croit sur parole : reçoit ${v.result.amount}.` : v.result.truthful ? `C’était vrai ! ${nameOf(room, v.result.loser)} reçoit ${v.result.amount}.` : `Bluff démasqué ! ${nameOf(room, v.result.loser)} reçoit ${v.result.amount}.`}</span>
          </div>
        )}
        {v.phase === 'flip' && <h3 className="gs-h3">Le croupier retourne une carte…</h3>}
      </div>
    </div>
  );
}

export const CARRE_TV: TvGameDef = {
  View: CarView,
  fx: (v: CarView) => ({ level: 0, event: v.phase === 'result' && v.result?.verdict === 'menteur' }),
  End: ({ room, view }) => <div className="panel g-end"><div className="gs-kicker">Les portes battantes claquent</div><h2>Fin du Carré : les tricheurs les plus discrets</h2><ScoreBoard room={room} scores={fewest((view as CarView).taken)} unit="" title="Classement (moins reçu = mieux)" /></div>,
  cast: (p) => {
    const v = p.view as CarView;
    const claim = v.claims[v.qi];
    return defaultCast(p).map((c) => {
      let anim: AvatarAnim = 'idle';
      if (v.phase === 'decide' && claim) anim = c.id === claim.target ? 'surprise' : c.id === claim.by ? 'joy' : 'idle';
      if (v.phase === 'result' && v.result) anim = c.id === v.result.loser ? 'defeat' : c.id === v.result.claim.by || c.id === v.result.claim.target ? 'joy' : 'idle';
      return { ...c, anim, highlight: v.phase === 'decide' && claim?.target === c.id };
    });
  },
};
