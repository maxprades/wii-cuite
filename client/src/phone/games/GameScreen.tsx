import type { ReactNode } from 'react';
import type { PublicRoom } from '@wii-cuite/shared';
import { AvatarThumb } from '../../common/AvatarThumb.tsx';
import { useServerNow } from '../../common/effectUi.tsx';
import { useGameSend, type GamePub } from '../../common/gameNet.ts';
import { PHONE_GAMES } from './index.tsx';
import './games.css';

export interface PhoneGameProps {
  room: PublicRoom;
  me: string;
  game: GamePub;
  /** Vue publique du jeu (propre à chaque jeu). */
  view: any;
  /** Ma vue privée (main, mot secret, choix verrouillé…). */
  priv: any;
  now: number;
  send: ReturnType<typeof useGameSend>['send'];
  busy: boolean;
}

/**
 * Téléphone pendant un mini-jeu : la roulette et l'introduction se regardent
 * sur le Mac ; ici, seulement l'action utile du moment, en gros.
 */
export function GameScreen({ room, me, priv, offset, status }: { room: PublicRoom; me: string; priv: unknown; offset: number; status: ReactNode }) {
  const game = room.board!.game!;
  const now = useServerNow(offset, room.pause.frozenAt, 200);
  const net = useGameSend(room);
  const meP = room.players.find((p) => p.id === me)!;
  const myGive = game.gives.find((g) => g.giver === me);

  let body: ReactNode;
  if (game.phase === 'select') {
    body = (
      <div className="card g-wait">
        <div className="g-spin">🎲</div>
        <h2>Roulette des mini-jeux</h2>
        <p className="muted">Regarde l’écran : le jeu va être tiré au sort.</p>
      </div>
    );
  } else if (game.phase === 'intro') {
    body = (
      <div className={`card g-intro g-${game.id}`}>
        <div className="g-kicker">Mini-jeu</div>
        <h2>{game.title}</h2>
        {game.mode === 'equipes' && <TeamLine room={room} me={me} teams={game.teams!} />}
        <ul>{game.rules.map((r) => <li key={r}>{r}</li>)}</ul>
        <p className="muted">Ça commence dans un instant…</p>
      </div>
    );
  } else if (myGive) {
    body = <GivePick room={room} me={me} amount={myGive.amount} reason={myGive.reason} onPick={(to) => net.send(`give:${myGive.id}`, { type: 'give', to })} />;
  } else if (game.gives.length) {
    const g = game.gives[0]!;
    const who = room.players.find((p) => p.id === g.giver);
    body = <div className="card g-wait"><AvatarThumb id={who?.avatarId ?? ''} size={110} mood="happy" /><h2>{who?.name} distribue {g.amount}</h2><p className="muted">{g.reason}</p></div>;
  } else if (game.phase === 'end') {
    body = (
      <div className={`card g-intro g-${game.id}`}>
        <div className="g-kicker">Fin du jeu</div>
        <h2>{game.title}</h2>
        <AvatarThumb id={meP.avatarId} size={120} mood="happy" />
        <p className="muted">Retour sur l’île…</p>
      </div>
    );
  } else {
    const Comp = PHONE_GAMES[game.id];
    body = Comp ? <Comp room={room} me={me} game={game} view={game.view} priv={priv} now={now} send={net.send} busy={net.busy} /> : <div className="card">Jeu en préparation…</div>;
  }

  return (
    <div className={`screen g-phone g-${game.id}`}>
      {body}
      {net.err && <div className="error">{net.err}</div>}
      {status}
    </div>
  );
}

export function TeamLine({ room, me, teams }: { room: PublicRoom; me: string; teams: string[][] }) {
  const mine = teams.findIndex((t) => t.includes(me));
  return (
    <div className="g-teamline">
      {teams.map((t, i) => (
        <div key={i} className={`g-team t${i} ${i === mine ? 'mine' : ''}`}>
          <b>Équipe {i === 0 ? 'Soleil' : 'Lune'}</b>
          <span>{t.map((id) => room.players.find((p) => p.id === id)?.name).join(', ')}</span>
        </div>
      ))}
    </div>
  );
}

export function GivePick({ room, me, amount, reason, onPick }: { room: PublicRoom; me: string; amount: number; reason: string; onPick: (id: string) => void }) {
  // On ne distribue jamais à un bot.
  const others = room.board!.order.filter((id) => id !== me).map((id) => room.players.find((p) => p.id === id)!).filter((p) => !p.bot);
  return (
    <div className="card fx-phone">
      <h2>À qui distribues-tu {amount} ?</h2>
      <p className="muted">{reason}</p>
      <div className="give-grid">
        {others.map((p) => (
          <button key={p.id} className="give-btn" onClick={() => onPick(p.id)}>
            <AvatarThumb id={p.avatarId} size={72} mood="idle" />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Temps restant, en secondes, pour un compte à rebours d'action. */
export function Countdown({ now, until }: { now: number; until: number | null | undefined }) {
  if (!until) return null;
  const s = Math.max(0, Math.ceil((until - now) / 1000));
  return <span className={`g-count ${s <= 5 ? 'hot' : ''}`}>{s} s</span>;
}
