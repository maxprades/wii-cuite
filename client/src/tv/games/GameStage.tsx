import { useEffect, useMemo, type ComponentType, type ReactNode } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import type { GameId, PublicRoom } from '@wii-cuite/shared';
import { AvatarThumb } from '../../common/AvatarThumb.tsx';
import { useServerNow } from '../../common/effectUi.tsx';
import { avatarOf, nameOf, type GamePub } from '../../common/gameNet.ts';
import { CROWDED } from '../playerColors.ts';
import { Universe, type Cast } from './universes.tsx';
import type { Fx } from './kit.tsx';
import { GAME_META } from './meta.ts';
import { TV_GAMES } from './index.tsx';
import './games.css';

export interface TvGameProps {
  room: PublicRoom;
  game: GamePub;
  view: any;
  now: number;
}

export interface TvGameDef {
  View: ComponentType<TvGameProps>;
  /** Animation de chaque participant dans le décor (par défaut : attente). */
  cast?: (p: TvGameProps) => Cast[];
  /** Ce que le décor doit jouer : tension et temps fort. */
  fx?: (view: any) => Fx;
  /** Conclusion comique et classement. */
  End?: ComponentType<TvGameProps>;
  /** Éléments 3D propres au jeu (course, accessoires), dans le décor. */
  Scene?: ComponentType<TvGameProps>;
  /** Position de la caméra propre au décor. */
  camera?: [number, number, number];
}

function CameraRig({ pos }: { pos: [number, number, number] }) {
  const { camera } = useThree();
  useEffect(() => { camera.position.set(...pos); camera.lookAt(0, 3.2, -4); }, [camera, pos]);
  return null;
}

/** Les humains (et bots éventuels) présents dans la vue du jeu. */
export function defaultCast(p: TvGameProps, participants?: string[]): Cast[] {
  const ids = participants ?? p.room.board!.order;
  return ids.map((id) => ({
    id, avatarId: avatarOf(p.room, id),
    anim: p.game.gives.some((g) => g.giver === id) ? 'joy' : 'idle',
  }));
}

/**
 * Écran de télévision d'un mini-jeu : décor 3D de l'univers, joueurs en
 * personnages, introduction, jeu, distributions et conclusion.
 */
export default function GameStage({ room }: { room: PublicRoom }) {
  const game = room.board!.game!;
  // Décalage figé à la réception de l'état (sinon l'heure affichée resterait bloquée entre deux messages).
  const offset = useMemo(() => room.serverNow - Date.now(), [room.serverNow]);
  const now = useServerNow(offset, room.pause.frozenAt, 100);
  const def = TV_GAMES[game.id];
  const meta = GAME_META[game.id];
  const props: TvGameProps = { room, game, view: game.view, now };
  const cast = game.phase === 'play' && def?.cast && game.view ? def.cast(props) : defaultCast(props).map((c) => ({ ...c, anim: game.phase === 'intro' ? 'surprise' as const : game.phase === 'end' ? 'joy' as const : c.anim }));

  let body: ReactNode = null;
  if (game.phase === 'intro') body = <IntroCard room={room} game={game} />;
  else if (game.phase === 'end') body = def?.End ? <def.End {...props} /> : <div className="panel g-end"><h2>Fin du {game.title}</h2></div>;
  else if (def && game.view) body = <def.View {...props} />;

  return (
    <div className={`stage game-stage gstage-${game.id} ${cast.length > CROWDED ? 'crowd' : ''}`} style={{ ['--gc' as string]: meta.color }}>
      <Canvas shadows dpr={[1, cast.length > CROWDED ? 1.5 : 1.75]} camera={{ position: def?.camera ?? [0, 6, 17], fov: 42 }} gl={{ antialias: true }}>
        <CameraRig pos={def?.camera ?? [0, 6, 17]} />
        <Universe id={game.id as GameId} cast={cast} fx={def?.fx && game.view && game.phase === 'play' ? def.fx(game.view) : undefined}>{def?.Scene && game.view && game.phase === 'play' ? <def.Scene {...props} /> : null}</Universe>
      </Canvas>
      <div className="gs-title">
        <span className="gs-emoji">{meta.emoji}</span>
        <b>{game.title}</b>
        {game.mode === 'equipes' && <span className="gs-mode">en équipes</span>}
      </div>
      <div className="gs-body">{body}</div>
      {game.gives.length > 0 && (
        <div className="gs-gives">
          {game.gives.map((g) => (
            <div key={g.id} className="panel gs-give">
              <AvatarThumb id={avatarOf(room, g.giver)} size={56} mood="happy" />
              <div><b>{nameOf(room, g.giver)} distribue {g.amount}</b><small>{g.reason} · choix sur son téléphone</small></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function IntroCard({ room, game }: { room: PublicRoom; game: GamePub }) {
  const meta = GAME_META[game.id];
  return (
    <div className={`panel gs-intro ${game.seenBefore ? 'short' : ''}`}>
      <div className="gs-kicker">{meta.emoji} Mini-jeu</div>
      <h1>{game.title}</h1>
      <p className="gs-uni">{game.universe}</p>
      <ul>{game.rules.map((r) => <li key={r}>{r}</li>)}</ul>
      {game.mode === 'equipes' && game.teams && <TeamsLine room={room} teams={game.teams} />}
    </div>
  );
}

export function TeamsLine({ room, teams, scores }: { room: PublicRoom; teams: string[][]; scores?: number[] }) {
  return (
    <div className="gs-teams">
      {teams.map((t, i) => (
        <div key={i} className={`gs-team t${i}`}>
          <b>Équipe {i === 0 ? 'Soleil' : 'Lune'}{scores ? ` · ${scores[i]}` : ''}</b>
          <div className="gs-team-m">{t.map((id) => <span key={id}><AvatarThumb id={avatarOf(room, id)} size={34} mood="still" />{nameOf(room, id)}</span>)}</div>
        </div>
      ))}
    </div>
  );
}

/** Classement simple (points du jeu), du meilleur au moins bon. */
export function ScoreBoard({ room, scores, unit = 'pts', title = 'Classement', note }: { room: PublicRoom; scores: Record<string, number>; unit?: string; title?: string; note?: (id: string) => ReactNode }) {
  const rows = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  return (
    <div className="gs-scores">
      <div className="gs-kicker">{title}</div>
      {rows.map(([id, v], i) => (
        <div key={id} className={`gs-row ${i === 0 ? 'first' : ''}`}>
          <span className="rk">{i + 1}</span>
          <AvatarThumb id={avatarOf(room, id)} size={38} mood={i === 0 ? 'happy' : 'still'} />
          <b>{nameOf(room, id)}</b>
          {note?.(id)}
          <span className="v">{v} {unit}</span>
        </div>
      ))}
    </div>
  );
}

/** Barre de temps d'une action. */
export function GameTimer({ now, until, total }: { now: number; until: number | null | undefined; total: number }) {
  if (!until) return null;
  const left = Math.max(0, until - now);
  return (
    <div className="gs-timer"><i style={{ width: `${Math.min(100, (left / total) * 100)}%` }} /><span>{Math.ceil(left / 1000)} s</span></div>
  );
}
