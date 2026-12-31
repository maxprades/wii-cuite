import { useMemo, useState } from 'react';
import { BET_LABELS, HORSE_NAMES, MAX_STAKE, PAYOUT, RED_NUMBERS, validCombos, type Bet, type BetKind } from '@wii-cuite/shared';
import { PlayingCardView } from '../../common/effectUi.tsx';
import { Countdown, type PhoneGameProps } from './GameScreen.tsx';

/* ---------------- Roulette de casino ---------------- */

const INSIDE: BetKind[] = ['plein', 'cheval', 'transversale', 'carre', 'sixain'];
const OUTSIDE: BetKind[] = ['rouge', 'noir', 'pair', 'impair', 'manque', 'passe'];
const GROUPS: BetKind[] = ['douzaine', 'colonne'];
const numColor = (n: number) => (n === 0 ? 'z' : RED_NUMBERS.has(n) ? 'r' : 'b');

export function betText(b: Bet): string {
  if (OUTSIDE.includes(b.kind)) return BET_LABELS[b.kind];
  if (b.kind === 'douzaine') return `Douzaine ${b.numbers[0]}–${b.numbers.at(-1)}`;
  if (b.kind === 'colonne') return `Colonne ${b.numbers[0]}`;
  return `${BET_LABELS[b.kind]} ${b.numbers.join('-')}`;
}

export function RoulettePhone({ view, priv, now, send }: PhoneGameProps) {
  const v = view as { phase: string; spin: number; spins: number; deadline: number | null; result: number | null; last: Record<string, { lost: number; won: number }> | null };
  const locked = !!priv?.locked;
  const mine: Bet[] | null = priv?.bets ?? null;
  const [bets, setBets] = useState<Bet[]>([]);
  const [kind, setKind] = useState<BetKind | null>(null);
  const [num, setNum] = useState<number | null>(null);
  const [combo, setCombo] = useState<number[] | null>(null);
  const used = bets.reduce((a, b) => a + b.stake, 0);
  const left = MAX_STAKE - used;
  const head = <div className="g-head"><b>Lancer {Math.min(v.spin + 1, v.spins)}/{v.spins}</b>{v.phase === 'bet' && <Countdown now={now} until={v.deadline} />}</div>;
  const reset = () => { setKind(null); setNum(null); setCombo(null); };
  const add = (numbers: number[], stake: number) => { setBets([...bets, { kind: kind!, numbers, stake }]); reset(); };
  const combos = useMemo(() => (kind && INSIDE.includes(kind) && num !== null ? validCombos(kind).filter((c) => c.includes(num)) : []), [kind, num]);

  if (v.phase !== 'bet' || locked) {
    const me = mine ?? [];
    return (
      <div className="card">
        {head}
        <div className="g-ticket">
          <small>Tes paris</small>
          {me.length ? me.map((b, i) => <div key={i}>{betText(b)} · <b>{b.stake}</b></div>) : <div>Aucun pari</div>}
        </div>
        {v.phase === 'payout' && v.result !== null ? <PayoutLine result={v.result} bets={me} /> : <p className="muted center-t">{v.phase === 'bet' ? 'Paris verrouillés. Rien ne va plus…' : 'La bille tourne sur le grand écran…'}</p>}
      </div>
    );
  }

  let picker = null;
  if (kind && INSIDE.includes(kind) && num === null) {
    picker = (
      <>
        <p className="g-tip">Touche un numéro du tapis{kind !== 'plein' ? ' compris dans ton pari' : ''}.</p>
        <div className="g-felt">
          <button className="g-num z" onClick={() => { if (kind === 'plein') setCombo([0]); setNum(0); }}>0</button>
          {Array.from({ length: 36 }, (_, i) => i + 1).map((n) => (
            <button key={n} className={`g-num ${numColor(n)}`} onClick={() => { if (kind === 'plein') setCombo([n]); setNum(n); }}>{n}</button>
          ))}
        </div>
      </>
    );
  } else if (kind && INSIDE.includes(kind) && !combo) {
    picker = (
      <>
        <p className="g-tip">Choisis la combinaison :</p>
        <div className="g-row">{combos.map((c) => <button key={c.join()} className="g-btn small" onClick={() => setCombo(c)}>{c.join('-')}</button>)}</div>
        {!combos.length && <p className="g-tip">Aucune combinaison avec ce numéro.</p>}
        <button className="btn ghost small" onClick={() => setNum(null)}>Autre numéro</button>
      </>
    );
  } else if (kind && GROUPS.includes(kind) && !combo) {
    picker = <div className="g-row">{validCombos(kind).map((c, i) => <button key={i} className="g-btn small" onClick={() => setCombo(c)}>{kind === 'douzaine' ? `${c[0]}–${c.at(-1)}` : `Colonne ${i + 1}`}</button>)}</div>;
  }
  const ready = kind && (OUTSIDE.includes(kind) || combo);
  return (
    <div className="card">
      {head}
      {!kind && (
        <>
          <p className="g-tip">Budget : <b>{left}</b> jeton{left > 1 ? 's' : ''} sur {MAX_STAKE} pour ce lancer.</p>
          <div className="g-kinds">
            {[...OUTSIDE, ...GROUPS, ...INSIDE].map((k) => (
              <button key={k} className={`g-kind k-${k}`} disabled={left <= 0} onClick={() => { setKind(k); if (OUTSIDE.includes(k)) setCombo(validCombos(k)[0]!); }}>
                {BET_LABELS[k]}<small>×{PAYOUT[k] + 1}</small>
              </button>
            ))}
          </div>
        </>
      )}
      {kind && <div className="g-chip">{BET_LABELS[kind]}{combo ? ` · ${OUTSIDE.includes(kind) ? '' : combo.join('-')}` : ''} <button className="btn ghost small" onClick={reset}>Changer</button></div>}
      {picker}
      {ready && (
        <>
          <p className="g-tip">Combien de jetons ?</p>
          <div className="g-row">{[1, 2, 3].filter((x) => x <= left).map((x) => <button key={x} className="g-btn" style={{ ['--c' as string]: '#c0392b' }} onClick={() => add(combo!, x)}>{x}</button>)}</div>
        </>
      )}
      {bets.length > 0 && (
        <div className="g-ticket">
          <small>Récapitulatif</small>
          {bets.map((b, i) => <div key={i}>{betText(b)} · <b>{b.stake}</b> <button className="g-x" onClick={() => setBets(bets.filter((_, k) => k !== i))} aria-label="Retirer">✕</button></div>)}
        </div>
      )}
      <div className="g-row">
        <button className="g-btn" disabled={!bets.length} style={{ ['--c' as string]: '#2fb456' }} onClick={() => send(`bet${v.spin}`, { type: 'play', act: { bets } })}>Valider mes paris</button>
      </div>
      <button className="btn ghost small g-pass" onClick={() => send(`bet${v.spin}`, { type: 'play', act: { pass: true } })}>Ne pas miser ce lancer</button>
    </div>
  );
}

function PayoutLine({ result, bets }: { result: number; bets: Bet[] }) {
  let lost = 0, won = 0;
  for (const b of bets) { if (b.numbers.includes(result)) won += b.stake * (PAYOUT[b.kind] + 1); else lost += b.stake; }
  return (
    <div className={`g-result ${won ? 'ok' : lost ? 'ko' : ''}`}>
      <div className={`g-ball ${numColor(result)}`}>{result}</div>
      {won > 0 && <div className="g-pts">Tu distribues {won}</div>}
      {lost > 0 && <div className="g-big small">Tu reçois {lost}</div>}
      {!won && !lost && <p className="muted center-t">Pas de pari, pas de souci.</p>}
    </div>
  );
}

/* ---------------- PMU ---------------- */

const SUITS = ['♠', '♥', '♦', '♣'];
const HORSE_COLORS = ['#2d3436', '#d63031', '#e17055', '#00a86b'];

export function PmuPhone({ view, priv, now, send }: PhoneGameProps) {
  const v = view as { phase: string; race: number; races: number; deadline: number | null; pos: number[]; winner: number | null; obstacles: ({ rank: number; suit: number } | null)[] };
  const pick: { horse: number; cards: { rank: number; suit: number }[] } | null = priv?.pick ?? null;
  const [horse, setHorse] = useState<number | null>(null);
  const [cards, setCards] = useState<{ rank: number; suit: number }[]>([]);
  const [suit, setSuit] = useState(1);
  const head = <div className="g-head"><b>Course {Math.min(v.race + 1, v.races)}/{v.races}</b>{v.phase === 'pick' && <Countdown now={now} until={v.deadline} />}</div>;
  if (v.phase === 'pick' && !pick) {
    const has = (r: number, s: number) => cards.some((c) => c.rank === r && c.suit === s);
    const toggle = (r: number, s: number) => setCards(has(r, s) ? cards.filter((c) => !(c.rank === r && c.suit === s)) : cards.length < 2 ? [...cards, { rank: r, suit: s }] : [cards[1]!, { rank: r, suit: s }]);
    return (
      <div className="card">
        {head}
        <p className="g-tip">1. Ton cheval</p>
        <div className="g-horses">
          {HORSE_NAMES.map((n, i) => (
            <button key={i} className={`g-horse ${horse === i ? 'on' : ''}`} style={{ ['--c' as string]: HORSE_COLORS[i] }} onClick={() => setHorse(i)}>
              <b>{SUITS[i]}</b><span>{n}</span>
            </button>
          ))}
        </div>
        <p className="g-tip">2. Deux cartes d’obstacle ({cards.length}/2)</p>
        <div className="g-row g-suits">{SUITS.map((s, i) => <button key={i} className={`g-suit ${suit === i ? 'on' : ''} ${i === 1 || i === 2 ? 'red' : ''}`} onClick={() => setSuit(i)}>{s}</button>)}</div>
        <div className="g-ranks">
          {Array.from({ length: 12 }, (_, k) => k + 2).map((r) => (
            <button key={r} className={`g-rank ${has(r, suit) ? 'on' : ''} ${suit === 1 || suit === 2 ? 'red' : ''}`} onClick={() => toggle(r, suit)}>
              {({ 11: 'V', 12: 'D', 13: 'R' } as Record<number, string>)[r] ?? r}{SUITS[suit]}
            </button>
          ))}
        </div>
        {cards.length > 0 && <div className="g-row">{cards.map((c, i) => <PlayingCardView key={i} card={c} size={54} />)}</div>}
        <button className="g-btn" disabled={horse === null || cards.length !== 2} style={{ ['--c' as string]: '#27ae60' }} onClick={() => send(`pick${v.race}`, { type: 'play', act: { horse, cards } })}>Valider mon ticket</button>
      </div>
    );
  }
  const won = pick && v.winner !== null && pick.horse === v.winner;
  return (
    <div className={`card ${v.winner !== null && pick ? `g-result ${won ? 'ok' : 'ko'}` : ''}`}>
      {head}
      <div className="g-ticket pmu">
        <small>Ticket PMU · course {v.race + 1}</small>
        {pick ? (
          <>
            <div style={{ color: HORSE_COLORS[pick.horse] }}><b>{SUITS[pick.horse]} {HORSE_NAMES[pick.horse]}</b></div>
            <div className="g-row">{pick.cards.map((c, i) => <PlayingCardView key={i} card={c} size={50} tone={v.obstacles.some((o) => o && o.rank === c.rank && o.suit === c.suit) ? 'ok' : undefined} />)}</div>
          </>
        ) : <div>Pas de ticket pour cette course</div>}
      </div>
      {v.winner !== null ? <div className="g-big">{won ? 'Ton cheval gagne : tu distribues 2 !' : pick ? 'Perdu : tu reçois 2.' : `${HORSE_NAMES[v.winner]} gagne`}</div>
        : <p className="muted center-t">{pick ? 'La course est sur le grand écran !' : 'En attente des tickets…'}</p>}
    </div>
  );
}
