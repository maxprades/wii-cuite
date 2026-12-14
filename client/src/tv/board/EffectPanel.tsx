import { BOARD, ZONE_LABELS, type PublicBoard, type PublicPlayer } from '@wii-cuite/shared';
import { AvatarThumb } from '../../common/AvatarThumb.tsx';
import { CHOICE_STYLE, DieFace, MEMORY_HEX, RouletteWheel, TimeBar, useServerNow } from '../../common/effectUi.tsx';
import { TILE_COLORS } from './boardTextures.ts';
import { AutoroutePanel, MysteryPanel } from './MysteryPanel.tsx';

const KIND_LABEL = { piege: 'Piège', defi: 'Défi perso', hasard: 'Hasard', attribution: 'Attribution', autoroute: 'Case perso', mystere: 'Mystère' } as const;
const PLAY_TOTAL = { calcul: 10_000, question: 12_000, memoire: 12_000, reflexe: 2500 } as const;

/**
 * Effet de la case en cours, sur le Mac : tout le salon suit le défi, le
 * tirage ou la carte du joueur actif. Les réponses attendues n'arrivent
 * jamais ici avant le résultat.
 */
export function EffectPanel({ board, players, offset, frozenAt }: {
  board: PublicBoard; players: PublicPlayer[]; offset: number; frozenAt: number | null;
}) {
  const e = board.effect!;
  if (e.kind === 'mystere') return <MysteryPanel board={board} players={players} offset={offset} frozenAt={frozenAt} />;
  return <TileEffectPanel board={board} players={players} offset={offset} frozenAt={frozenAt} />;
}

function TileEffectPanel({ board, players, offset, frozenAt }: {
  board: PublicBoard; players: PublicPlayer[]; offset: number; frozenAt: number | null;
}) {
  const e = board.effect!;
  const now = useServerNow(offset, frozenAt, 60);
  const byId = new Map(players.map((p) => [p.id, p]));
  const who = byId.get(e.player)!;
  const color = TILE_COLORS[BOARD.tiles[e.tile]!.kind];
  const result = e.result;

  let body: React.ReactNode = null;
  if (e.kind === 'autoroute') {
    body = <AutoroutePanel board={board} />;
  } else if (e.kind === 'piege') {
    const to = BOARD.tiles[e.trap!.to]!;
    body = (
      <>
        <p className="fx-text">{e.text}</p>
        <div className="fx-badge">{e.trap!.kind === 'chute' ? `Atterrissage : ${ZONE_LABELS[to.zone]}` : e.trap!.kind === 'retour' ? 'Retour à la bifurcation' : 'Marche arrière !'}</div>
      </>
    );
  } else if (e.kind === 'defi') {
    const d = e.defi!;
    if (e.phase === 'ready') {
      body = <><p className="fx-text">{e.text}</p><div className="fx-ready">Prêt, {who.name} ?</div></>;
    } else if (e.phase === 'memo') {
      body = (
        <>
          <p className="fx-text">Retenez bien cette suite !</p>
          <div className="mem-seq">{d.sequence?.map((c, i) => <i key={i} style={{ background: MEMORY_HEX[c] }} />)}</div>
        </>
      );
    } else if (e.phase === 'play') {
      const bar = e.playUntil ? <TimeBar now={now} until={e.playUntil} total={PLAY_TOTAL[d.game]} /> : null;
      if (d.game === 'calcul' || d.game === 'question') {
        body = (
          <>
            <div className={`fx-q ${d.game === 'calcul' ? 'calc' : ''}`}>{d.text}{d.game === 'calcul' ? ' = ?' : ''}</div>
            <div className="fx-choices">
              {d.choices!.map((c, i) => <div key={i} className="fx-choice" style={{ ['--c' as string]: CHOICE_STYLE[i]!.c }}><b>{CHOICE_STYLE[i]!.l}</b>{c}</div>)}
            </div>
            {bar}
          </>
        );
      } else if (d.game === 'memoire') {
        body = (
          <>
            <p className="fx-text">{who.name} refait la suite {who.bot ? 'de mémoire' : 'sur son téléphone'}…</p>
            <div className="mem-seq hidden">{Array.from({ length: d.length ?? 5 }, (_, i) => <i key={i}>?</i>)}</div>
            {bar}
          </>
        );
      } else {
        const green = d.goAt !== undefined && now >= d.goAt;
        body = (
          <>
            <div className={`traffic ${green ? 'go' : 'wait'}`}><i className="red" /><i className="green" /></div>
            <p className="fx-text">{green ? 'VERT ! Touche vite !' : 'Attends le vert…'}</p>
          </>
        );
      }
    } else if (result) {
      body = (
        <>
          {d.game === 'memoire' && d.sequence && <div className="mem-seq small">{d.sequence.map((c, i) => <i key={i} style={{ background: MEMORY_HEX[c] }} />)}</div>}
          {d.text && <div className="fx-q small">{d.text}</div>}
          <Verdict result={result} />
          {!result.skipped && (
            <div className="fx-answer">
              {result.given !== undefined && <span>Réponse : <b>{result.given ?? 'aucune'}</b></span>}
              {result.answer && <span>Attendu : <b>{result.answer}</b></span>}
            </div>
          )}
        </>
      );
    }
  } else if (e.kind === 'hasard') {
    const h = e.hasard!;
    let visual: React.ReactNode = null;
    if (h.game === 'de') visual = <DieFace value={h.value} size={130} />;
    if (h.game === 'roulette') visual = <RouletteWheel target={h.value} size={250} />;
    if (h.game === 'enveloppes') {
      visual = (
        <div className="envelopes">
          {[0, 1].map((i) => {
            const o = h.envelopes?.[i];
            return (
              <div key={i} className={`envelope ${o ? 'open' : ''} ${h.picked === i ? 'picked' : ''} ${o?.mode ?? ''}`}>
                <span className="env-name">{i === 0 ? 'Gauche' : 'Droite'}</span>
                {o ? <b>{o.label}</b> : <b>?</b>}
              </div>
            );
          })}
        </div>
      );
    }
    body = (
      <>
        <p className="fx-text">{e.text}</p>
        <div className="fx-visual">{visual}</div>
        {e.phase === 'wait' && <div className="fx-ready small">{who.bot ? `${who.name} 🤖 tente sa chance…` : `${who.name}, à toi de jouer sur ton téléphone !`}</div>}
        <Outcome board={board} byId={byId} />
      </>
    );
  } else {
    body = (
      <>
        <div className="fx-card">
          <div className="fx-card-t">{e.title}</div>
          <p>{e.text}</p>
          <div className={`fx-card-o ${e.outcome?.mode}`}>{e.outcome?.label}</div>
        </div>
        <Outcome board={board} byId={byId} />
      </>
    );
  }

  return (
    <div className={`panel effect-card fx-${e.kind}`} style={{ ['--c' as string]: color }}>
      <div className="fx-head">
        <AvatarThumb id={who.avatarId} size={54} mood={result?.success === false ? 'sad' : 'happy'} />
        <div>
          <span className="fx-kind">{KIND_LABEL[e.kind]}</span>
          <b>{e.title}</b>
        </div>
      </div>
      {body}
    </div>
  );
}

function Verdict({ result }: { result: NonNullable<PublicBoard['effect']>['result'] & object }) {
  const cls = result.skipped ? 'skip' : result.success ? 'win' : 'lose';
  return <div className={`fx-verdict ${cls}`}>{result.skipped ? 'Passé' : result.success ? '✓ Réussi !' : '✗ Raté'}<small>{result.summary}</small></div>;
}

/** Après le tirage : choix du destinataire, puis résultat. */
function Outcome({ board, byId }: { board: PublicBoard; byId: Map<string, PublicPlayer> }) {
  const e = board.effect!;
  const giver = byId.get(e.player)!;
  if (e.phase === 'give') {
    return (
      <div className="fx-give">
        <span>{giver.name} choisit qui reçoit <b>{e.outcome?.amount}</b>…</span>
        <div className="fx-targets">{board.order.filter((id) => id !== e.player).map((id) => <AvatarThumb key={id} id={byId.get(id)!.avatarId} size={50} mood="idle" />)}</div>
      </div>
    );
  }
  if (e.phase !== 'result' || !e.result) return null;
  if (e.result.skipped) return <div className="fx-verdict skip">Passé<small>{e.result.summary}</small></div>;
  const o = e.outcome;
  if (!o || o.mode === 'none') return <div className="fx-verdict skip">Ouf !<small>Rien cette fois.</small></div>;
  if (o.mode === 'take') return <div className="fx-verdict lose">{giver.name} prend {o.amount}</div>;
  const to = e.recipient ? byId.get(e.recipient) : null;
  return (
    <div className="fx-verdict win">
      {to && <AvatarThumb id={to.avatarId} size={46} mood="idle" />}
      {giver.name} distribue {o.amount} à {to?.name ?? '?'}
    </div>
  );
}
