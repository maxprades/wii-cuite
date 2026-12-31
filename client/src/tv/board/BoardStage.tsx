import { lazy, Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  BOARD, DISTANCE_TO_FINISH, TILE_LABELS, TRAPS, ZONE_LABELS, getAvatar,
  type PublicBoard, type PublicRoom, type TileKind,
} from '@wii-cuite/shared';
import { AvatarThumb } from '../../common/AvatarThumb.tsx';
import { BoardScene, type Live } from './BoardScene.tsx';
import { EffectPanel } from './EffectPanel.tsx';
import { PATH_COLORS, tilePos } from './Tiles.tsx';
import { TILE_COLORS } from './boardTextures.ts';
import { CROWDED, PLAYER_COLORS as COLORS } from '../playerColors.ts';
import { SelectRoulette } from '../games/SelectRoulette.tsx';
import './board.css';

const GameStage = lazy(() => import('../games/GameStage.tsx'));


/** Annonce de la case d'arrivée, avant son effet. */
const TILE_HINTS: Record<TileKind, string> = {
  depart: 'Retour au départ, comme tonton à chaque réveillon. Courage !',
  normal: 'Rien à signaler. Profites-en pour reprendre un toast au tarama.',
  minijeu: 'Roulette des mini-jeux : arrive avec les mini-jeux.',
  piege: 'Attention, ça va secouer comme une bouteille de mousseux !',
  defi: 'Un défi express sur ton téléphone. Réussi = rien ; raté = 2.',
  hasard: 'Dé, enveloppes ou roulette : le hasard décide.',
  attribution: 'On tire une carte…',
  autoroute: 'Cinq cartes, quatre prédictions Plus ou Moins.',
  arrivee: 'Le sommet !',
};

type Anchors = Map<string, { obj: THREE.Object3D | null; el: HTMLDivElement | null }>;

function Projector({ anchors }: { anchors: Anchors }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    for (const a of anchors.values()) {
      if (!a.obj || !a.el) continue;
      a.obj.getWorldPosition(v).project(camera);
      const x = (v.x * 0.5 + 0.5) * size.width;
      const y = (-v.y * 0.5 + 0.5) * size.height;
      a.el.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`;
      a.el.style.opacity = v.z < 1 ? '1' : '0';
    }
  });
  return null;
}

function ForkAnchors({ board, anchors }: { board: PublicBoard; anchors: Anchors }) {
  if (board.step !== 'fork' || !board.fork) return null;
  return (
    <>
      {board.fork.options.map((o, i) => {
        const mid = tilePos(o.tiles[Math.floor(o.tiles.length / 2)]!);
        return <object3D key={i} position={[mid.x, mid.y + 1.6, mid.z]} ref={(obj) => { const a = anchors.get(`path${i}`) ?? { obj: null, el: null }; a.obj = obj; anchors.set(`path${i}`, a); }} />;
      })}
    </>
  );
}

function Tag({ id, anchors, children, className, color }: { id: string; anchors: Anchors; children: ReactNode; className?: string; color?: string }) {
  return (
    <div className={`btag ${className ?? ''}`} style={{ ['--c' as string]: color }} ref={(el) => {
      const a = anchors.get(id) ?? { obj: null, el: null };
      a.el = el; anchors.set(id, a);
    }}>{children}</div>
  );
}

const pct = (p: number) => `${Math.round(p * 100)} %`;

export function BoardStage({ room, onNewGame }: { room: PublicRoom; onNewGame: () => void }) {
  const board = room.board!;
  const live = useRef<Live>({ board, offset: room.serverNow - Date.now(), frozenAt: room.pause.frozenAt });
  live.current = { board, offset: room.serverNow - Date.now(), frozenAt: room.pause.frozenAt };
  const anchors = useRef<Anchors>(new Map()).current;
  const colors = useMemo(() => Object.fromEntries(room.players.map((p, i) => [p.id, COLORS[i % COLORS.length]!])), [room.players]);
  const byId = new Map(room.players.map((p) => [p.id, p]));
  const activeId = board.order[board.current]!;
  const active = byId.get(activeId)!;
  const anchorFor = useMemo(() => (id: string) => (obj: THREE.Object3D | null) => {
    const a = anchors.get(id) ?? { obj: null, el: null };
    a.obj = obj; anchors.set(id, a);
  }, [anchors]);

  // Précharge le décor des mini-jeux pour éviter un écran de chargement.
  useEffect(() => { void import('../games/GameStage.tsx'); }, []);

  // Les anneaux des chemins disparaissent après le choix : on oublie leurs ancres.
  useEffect(() => { if (board.step !== 'fork') { anchors.delete('path0'); anchors.delete('path1'); } }, [board.step, anchors]);

  // Pendant l'animation, le classement garde la case de départ : on ne dévoile pas l'arrivée avant le pion.
  const shownTile = (id: string) => (board.step === 'move' && id === activeId && board.anim ? board.anim.path[0]! : board.pawns[id]!.tile);
  const ranking = [...board.order].sort((a, b) => DISTANCE_TO_FINISH[shownTile(a)]! - DISTANCE_TO_FINISH[shownTile(b)]!);
  // Attroupement sur une case : seules l'étiquette du joueur actif et le classement disent qui est qui.
  const packed = (id: string) => board.order.filter((o) => board.pawns[o]!.tile === board.pawns[id]!.tile).length > 4;
  const landedTile = board.landed ? BOARD.tiles[board.landed.tile]! : null;

  if (board.step === 'minigame' && board.game && board.game.phase !== 'select') {
    return <Suspense fallback={<div className="stage board-stage" />}><GameStage room={room} /></Suspense>;
  }

  return (
    <div className="stage board-stage">
      {board.step === 'minigame' && board.game?.phase === 'select' && <SelectRoulette room={room} />}
      <Canvas shadows dpr={[1, board.order.length > CROWDED ? 1.5 : 2]} camera={{ position: [0, 40, 60], fov: 42, near: 0.5, far: 400 }} gl={{ antialias: true }}>
        <BoardScene live={live} players={room.players} colors={colors} anchor={anchorFor} />
        <ForkAnchors board={board} anchors={anchors} />
        <Projector anchors={anchors} />
      </Canvas>

      <div className="labels">
        {board.order.map((id) => (
          <Tag key={id} id={id} anchors={anchors} color={colors[id]} className={id === activeId && board.step !== 'intro' ? 'active' : packed(id) ? 'packed' : ''}>
            <span className="n">{byId.get(id)?.name}</span>
          </Tag>
        ))}
        {board.step === 'fork' && board.fork?.options.map((o, i) => (
          <Tag key={`p${i}`} id={`path${i}`} anchors={anchors} color={PATH_COLORS[i]} className="path-tag">
            <b>Chemin {i + 1}</b><span>{o.length} cases · risque {o.level}</span>
          </Tag>
        ))}
      </div>

      <div className="turn-banner">
        {board.step === 'intro' ? (
          <div className="title">Bienvenue sur l’île !</div>
        ) : board.step === 'victory' ? (
          <div className="title win">{byId.get(board.winner!)?.name} atteint le sommet !</div>
        ) : (
          <div className="who" style={{ ['--c' as string]: colors[activeId] }}>
            <AvatarThumb id={active.avatarId} size={64} mood={board.step === 'landed' ? 'happy' : 'idle'} />
            <div>
              <div className="t">Tour {Math.ceil(board.turn / board.order.length)}</div>
              <div className="n">Au tour de {active.name}</div>
            </div>
          </div>
        )}
      </div>

      <aside className={`standings panel ${ranking.length > CROWDED ? 'crowd' : ''}`}>
        {ranking.map((id, i) => {
          const p = byId.get(id)!;
          const tile = BOARD.tiles[shownTile(id)]!;
          return (
            <div key={id} className={`row ${id === activeId ? 'on' : ''} ${p.connected ? '' : 'off'}`} style={{ ['--c' as string]: colors[id] }}>
              <span className="rk">{i + 1}</span>
              <AvatarThumb id={p.avatarId} size={42} mood="still" />
              <div className="info">
                <b>{p.name}{p.bot && <span className="bot-tag" title="Bot">🤖</span>}</b>
                <small>{ZONE_LABELS[tile.zone]} · {tile.id === BOARD.finish ? 'au sommet' : `encore ${DISTANCE_TO_FINISH[tile.id]} cases`}</small>
              </div>
              {p.points > 0 && <span className="pts" title="Points de jeu">{p.points} pts</span>}
              {!p.connected && <span className="offline-dot" title="Hors ligne">hors ligne</span>}
            </div>
          );
        })}
      </aside>

      <div className={`board-bottom ${board.step === 'fork' || (board.step === 'effect' && board.effect?.kind !== 'piege' && board.effect?.kind !== 'mystere') ? 'side' : ''}`}>
        {board.step === 'intro' && (
          <div className="panel hint-card">De la plage au sommet : le premier qui l’atteint <b>pile</b> gagne. <span>{byId.get(board.order[0]!)?.name} commence !</span></div>
        )}
        {board.step === 'roll' && (
          <div className="panel hint-card pulse">{active.bot ? <>{active.name} 🤖 secoue le dé…</> : <>{active.name}, lance le dé sur ton téléphone !</>}{!active.connected && <span className="warn"> (téléphone hors ligne)</span>}</div>
        )}
        {(board.step === 'move') && board.roll && board.choice === null && (
          <div className="panel roll-card"><span>{active.name} a fait</span><b>{board.roll.value}</b></div>
        )}
        {board.step === 'move' && board.choice !== null && (
          <div className="panel roll-card" style={{ ['--c' as string]: PATH_COLORS[board.choice] }}><span>{active.name} prend le</span><b className="small">Chemin {board.choice + 1}</b></div>
        )}
        {board.step === 'fork' && board.fork && (
          <div className="panel fork-card">
            <div className="fork-head">
              <span className="fk">Bifurcation</span>
              <b>{board.fork.name}</b>
              <span>{active.name} a fait {board.roll?.value} : encore {board.remaining} case{board.remaining > 1 ? 's' : ''} à jouer.</span>
              <span>{active.bot ? `${active.name} réfléchit…` : 'Choix sur le téléphone.'}</span>
            </div>
            <div className="fork-opts">
              {board.fork.options.map((o, i) => (
                <div key={i} className="opt" style={{ ['--c' as string]: PATH_COLORS[i] }}>
                  <div className="opt-title">Chemin {i + 1} <small>{i === 0 ? 'prudent' : 'risqué'}</small></div>
                  <div className="opt-line"><span>Longueur</span><b>{o.length} cases</b></div>
                  <div className="opt-line"><span>Risque</span><b className={`lvl ${o.level}`}>{o.level} · ≈ {pct(o.risk)}</b></div>
                  <div className="bar"><i style={{ width: `${Math.max(3, o.risk * 100)}%` }} /></div>
                </div>
              ))}
            </div>
            <div className="fork-note">Estimation de risque personnel jusqu’à la réunion des chemins, avec le dé déjà tiré. Les mystères et vos talents peuvent tout changer.</div>
          </div>
        )}
        {board.step === 'landed' && landedTile && (
          <div className="panel landed-card" style={{ ['--c' as string]: TILE_COLORS[landedTile.kind] }}>
            {board.landed!.bounced > 0 && <div className="bounce">Trop loin ! Rebond de {board.landed!.bounced} case{board.landed!.bounced > 1 ? 's' : ''}</div>}
            <div className="kind"><i />{landedTile.kind === 'piege' ? `Piège : ${TRAPS.get(landedTile.id)?.title}` : TILE_LABELS[landedTile.kind]}</div>
            <div className="hint">{TILE_HINTS[landedTile.kind]}</div>
          </div>
        )}
        {board.step === 'effect' && board.effect && (
          <EffectPanel board={board} players={room.players} offset={live.current.offset} frozenAt={room.pause.frozenAt} />
        )}
        {board.step === 'victory' && (
          <div className="panel victory-card">
            <AvatarThumb id={byId.get(board.winner!)!.avatarId} size={110} mood="happy" />
            <div>
              <div className="big">Victoire de {byId.get(board.winner!)?.name} !</div>
              <div className="muted">{getAvatar(byId.get(board.winner!)!.avatarId)?.nom} plante son drapeau au sommet de l’île.</div>
            </div>
            <button className="btn primary" onClick={onNewGame}>Nouvelle partie</button>
          </div>
        )}
      </div>
    </div>
  );
}
