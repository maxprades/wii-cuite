import { useState } from 'react';
import { PlayingCardView } from '../../common/effectUi.tsx';
import { nameOf } from '../../common/gameNet.ts';
import { Countdown, type PhoneGameProps } from './GameScreen.tsx';
import { PeoplePick } from './PartyPhone.tsx';

type Card = { rank: number; suit: number };
const RANK_WORD: Record<number, string> = { 11: 'Valet', 12: 'Dame', 13: 'Roi', 14: 'As', 0: 'Joker' };
export const rankWord = (r: number) => RANK_WORD[r] ?? String(r);

/* ---------------- Le 99 ---------------- */

export function NonantePhone({ room, view, priv, now, send }: PhoneGameProps) {
  const v = view as { phase: string; total: number; dir: number; current: string | null; deadline: number | null; last: { by: string; to: number } | null; loser: { id: string; penalty: number } | null };
  const hand: (Card & { id: string; legal: (number | null)[] })[] = priv?.hand ?? [];
  const myTurn = !!priv?.myTurn;
  const [sel, setSel] = useState<string | null>(null);
  const card = hand.find((c) => c.id === sel && c.legal.length);
  const stamp = `p${v.total}:${hand.map((c) => c.id).join(',')}`;
  const play = (id: string, choice?: number) => { send(stamp, { type: 'play', act: choice === undefined ? { card: id } : { card: id, choice } }); setSel(null); };
  const noMove = myTurn && hand.every((c) => !c.legal.length);
  return (
    <div className={`card ${myTurn ? 'g-myturn' : ''}`}>
      <div className="g-head"><b>{myTurn ? 'À toi de jouer !' : v.current ? `Tour de ${nameOf(room, v.current)}` : 'Le 99'}</b>{myTurn && <Countdown now={now} until={v.deadline} />}</div>
      <div className="g-total"><small>Total</small><b>{v.total}</b><span>{v.dir === 1 ? '↻' : '↺'}</span></div>
      {v.loser && <div className="g-chip">{nameOf(room, v.loser.id)} n’a plus de sortie : {v.loser.penalty}</div>}
      <div className="g-hand">
        {hand.map((c) => (
          <button key={c.id} className={`g-cardbtn ${sel === c.id ? 'on' : ''} ${c.legal.length ? '' : 'dead'}`} disabled={!myTurn || !c.legal.length}
            onClick={() => setSel(c.id)}>
            <PlayingCardView card={c} size={86} />
          </button>
        ))}
      </div>
      {myTurn && card && (
        card.legal[0] === null
          ? <button className="g-btn" style={{ ['--c' as string]: '#22a6b3' }} onClick={() => play(card.id)}>Jouer {rankWord(card.rank)}</button>
          : <div className="g-row">{card.legal.map((ch) => <button key={ch} className="g-btn" style={{ ['--c' as string]: '#22a6b3' }} onClick={() => play(card.id, ch!)}>+{ch}</button>)}</div>
      )}
      {noMove && <button className="g-btn" style={{ ['--c' as string]: '#d63031' }} onClick={() => send(stamp, { type: 'play', act: { giveUp: true } })}>Plus de sortie : j’ai perdu</button>}
      {myTurn && !card && !noMove && <p className="g-tip">Touche une carte. As : +1 ou +11. Valet −10, Dame inverse, Roi = 70.</p>}
    </div>
  );
}

/* ---------------- La Pyramide ---------------- */

export function PyramidePhone({ room, me, view, now, send }: PhoneGameProps) {
  const v = view as { phase: string; rows: number; deadline: number | null; cumul: number; active: string; slots: { row: number; value: number; card: Card | null }[]; last: { ok: boolean | null; amount: number; by: string } | null };
  const [slot, setSlot] = useState<number | null>(null);
  const mine = v.phase === 'choose' && v.active === me;
  const rows: number[][] = [];
  v.slots.forEach((s, i) => { (rows[s.row - 1] ??= []).push(i); });
  const stamp = `s${v.slots.filter((s) => s.card).length}`;
  return (
    <div className={`card ${mine ? 'g-myturn' : ''}`}>
      <div className="g-head"><b>{mine ? 'À toi !' : `Tour de ${nameOf(room, v.active)}`}</b>{mine && <Countdown now={now} until={v.deadline} />}</div>
      <div className="g-total"><small>Cumul</small><b>{v.cumul}</b></div>
      <div className="g-pyr">
        {[...rows].reverse().map((r) => (
          <div key={r[0]} className="g-pyr-row">
            {r.map((i) => {
              const s = v.slots[i]!;
              return (
                <button key={i} className={`g-pyr-c ${slot === i ? 'on' : ''}`} disabled={!mine || !!s.card} onClick={() => setSlot(i)}>
                  {s.card ? <PlayingCardView card={s.card} size={34} /> : <span>{s.value}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {mine && slot !== null && !v.slots[slot]!.card && (
        <div className="g-row">
          <button className="g-btn" style={{ ['--c' as string]: '#d63031' }} onClick={() => { send(stamp, { type: 'play', act: { slot, color: 'rouge' } }); setSlot(null); }}>Rouge ♥♦</button>
          <button className="g-btn" style={{ ['--c' as string]: '#2d3436' }} onClick={() => { send(stamp, { type: 'play', act: { slot, color: 'noir' } }); setSlot(null); }}>Noir ♠♣</button>
        </div>
      )}
      {mine && slot === null && <p className="g-tip">Choisis une carte cachée (le chiffre = sa rangée).</p>}
      {v.phase === 'reveal' && v.last && v.last.ok !== null && (
        <div className="g-chip">{nameOf(room, v.last.by)} : {v.last.ok ? `juste, cumul ${v.last.amount}` : `raté, reçoit ${v.last.amount}`}</div>
      )}
    </div>
  );
}

/* ---------------- Le Carré ---------------- */

export function CarrePhone({ room, me, view, priv, now, send }: PhoneGameProps) {
  const v = view as {
    phase: string; deadline: number | null; idx: number; size: number; players: string[];
    grid: { value: number; card: Card | null }[]; claims: { by: string; target: string; slot: number }[]; qi: number;
    result: { claim: { by: string; target: string; slot: number }; verdict: string; truthful: boolean | null; loser: string; amount: number } | null;
  };
  const slots: (Card | null)[] = priv?.slots ?? [null, null, null, null];
  const answered = !!priv?.answered;
  const [slot, setSlot] = useState<number | null>(null);
  const cell = v.grid[v.idx];
  const claim = v.claims[v.qi];
  const myHand = (
    <div className="g-hand g-carre-hand">
      {slots.map((c, i) => (
        <button key={i} className={`g-cardbtn ${slot === i ? 'on' : ''}`} disabled={v.phase !== 'announce' || answered} onClick={() => setSlot(i)}>
          <PlayingCardView card={c ?? undefined} hidden={!c} size={70} />
          <small>{i + 1}</small>
        </button>
      ))}
    </div>
  );
  const head = <div className="g-head"><b>{v.phase === 'memo' ? 'Mémorise !' : cell ? `Carte ${v.idx + 1}/${v.grid.length} · rangée ${cell.value}` : 'Le Carré'}</b>{['memo', 'announce', 'decide'].includes(v.phase) && <Countdown now={now} until={v.deadline} />}</div>;
  if (v.phase === 'memo') return <div className="card">{head}{myHand}<p className="g-tip">Retiens bien tes trois cartes et leur place : elles vont se retourner.</p></div>;
  const stamp = `c${v.idx}`;
  if (v.phase === 'announce' && !answered && cell?.card) {
    return (
      <div className="card">
        {head}
        <div className="g-row"><PlayingCardView card={cell.card} size={64} /><p className="g-tip">Tu as un <b>{rankWord(cell.card.rank)}</b> ? (ou tu bluffes…)<br />Vaut <b>{cell.value}</b>.</p></div>
        <p className="g-tip">1. L’emplacement que tu annonces</p>
        {myHand}
        {slot !== null && (
          <>
            <p className="g-tip">2. Qui vises-tu ?</p>
            <PeoplePick room={room} ids={v.players.filter((p) => p !== me)} onPick={(id) => { send(stamp, { type: 'play', act: { claim: { target: id, slot } } }); setSlot(null); }} />
          </>
        )}
        <button className="btn ghost small g-pass" onClick={() => send(stamp, { type: 'play', act: { pass: true } })}>Pas d’annonce</button>
      </div>
    );
  }
  if (v.phase === 'decide' && priv?.mustDecide && claim && cell?.card) {
    return (
      <div className="card g-myturn">
        {head}
        <h2>{nameOf(room, claim.by)} dit avoir un {rankWord(cell.card.rank)} (emplacement {claim.slot + 1})</h2>
        <p className="g-tip">Si tu le crois, tu reçois {cell.value}. Si tu contestes : celui qui a tort reçoit {cell.value}.</p>
        <div className="g-row">
          <button className="g-btn" style={{ ['--c' as string]: '#2fb456' }} onClick={() => send(`${stamp}-${v.qi}`, { type: 'play', act: { verdict: 'crois' } })}>Je te crois</button>
          <button className="g-btn" style={{ ['--c' as string]: '#d63031' }} onClick={() => send(`${stamp}-${v.qi}`, { type: 'play', act: { verdict: 'menteur' } })}>Menteur !</button>
        </div>
      </div>
    );
  }
  let line = 'La carte suivante se retourne sur le grand écran…';
  if (v.phase === 'announce') line = 'Annonce envoyée. Attente des autres…';
  if (v.phase === 'decide' && claim) line = `${nameOf(room, claim.target)} doit croire ou non ${nameOf(room, claim.by)}…`;
  if (v.phase === 'result' && v.result) {
    const r = v.result;
    line = r.verdict === 'crois' ? `${nameOf(room, r.loser)} a cru ${nameOf(room, r.claim.by)} : reçoit ${r.amount}` : `${r.truthful ? 'C’était vrai' : 'Bluff !'} ${nameOf(room, r.loser)} reçoit ${r.amount}`;
  }
  const peek = slots.findIndex(Boolean);
  return (
    <div className="card">
      {head}
      <div className="g-chip">{line}</div>
      {peek >= 0 && v.phase !== 'memo' && <p className="g-tip">Nouvelle carte à l’emplacement {peek + 1} : mémorise-la !</p>}
      {myHand}
    </div>
  );
}
