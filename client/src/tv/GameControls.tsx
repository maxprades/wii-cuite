import { useEffect, useRef, useState } from 'react';
import type { PublicRoom } from '@wii-cuite/shared';
import { AvatarThumb } from '../common/AvatarThumb.tsx';
import { call, newActionId } from '../common/socket.ts';

/**
 * Les deux seules commandes de jeu du Mac pendant la partie (section 2.2) :
 * Pause / Reprendre et Passer. Discrètes, en bas à droite, avec ce que
 * Passer ferait maintenant écrit à côté.
 */
export function GameControls({ room }: { room: PublicRoom }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // Un identifiant d'action par étape visée : un double clic ne passe jamais deux étapes.
  const skipId = useRef<{ target: string; id: string } | null>(null);
  // Quand l'étape change, Passer se réarme après un court instant : un double clic ne passe jamais deux étapes.
  const target = room.skip?.target ?? null;
  const [armed, setArmed] = useState<string | null>(target);
  useEffect(() => {
    const id = setTimeout(() => setArmed(target), 700);
    return () => clearTimeout(id);
  }, [target]);
  // Arrêt total du mini-jeu : un premier appui arme, le second (dans les 4 s) confirme.
  const [abortArmed, setAbortArmed] = useState(false);
  useEffect(() => {
    if (!abortArmed) return;
    const id = setTimeout(() => setAbortArmed(false), 4000);
    return () => clearTimeout(id);
  }, [abortArmed]);
  const finished = room.phase === 'board' && room.board?.step === 'victory';
  if (room.phase === 'lobby' || finished) return null;

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(null), 2500); };
  const togglePause = async () => {
    setBusy(true);
    const r = await call('host:pause', { actionId: newActionId(), paused: true });
    setBusy(false);
    if (!r.ok) flash(r.error);
  };
  const skip = async () => {
    if (!room.skip || armed !== room.skip.target) return;
    if (skipId.current?.target !== room.skip.target) skipId.current = { target: room.skip.target, id: newActionId() };
    setBusy(true);
    const r = await call<{ label: string }>('host:skip', { actionId: skipId.current.id, target: room.skip.target });
    setBusy(false);
    flash(r.ok ? `Passé : ${r.label}` : r.error);
  };
  const inGame = room.phase === 'board' && room.board?.step === 'minigame';
  const abortGame = async () => {
    if (!abortArmed) { setAbortArmed(true); return; }
    setAbortArmed(false);
    setBusy(true);
    const r = await call('host:abortGame', { actionId: newActionId() });
    setBusy(false);
    flash(r.ok ? 'Mini-jeu arrêté : retour au plateau' : r.error);
  };
  const demo = async () => {
    const r = await call('host:demo', { actionId: newActionId() });
    if (!r.ok) flash(r.error);
  };
  const demoLand = async (value: string) => {
    const [kind, game, mode] = value.split(':');
    const teams = kind === 'minijeu' && game ? { teams: mode === 'equipes' } : {};
    const r = await call('host:demo', { actionId: newActionId(), land: { kind, ...(game ? { game } : {}), ...teams } });
    if (!r.ok) flash(r.error);
  };

  return (
    <div className="game-controls" role="toolbar" aria-label="Commandes de l’hôte">
      {msg && <div className="gc-msg">{msg}</div>}
      {room.demo && room.phase === 'board' && <button className="gc-btn demo" onClick={demo} title="Envoie des fiches de test (WII_DEMO=1)">Démo fiches</button>}
      {room.demo && room.phase === 'board' && (
        <select className="gc-btn demo" aria-label="Démo case" value="" disabled={room.board?.step !== 'roll'} onChange={(e) => e.target.value && demoLand(e.target.value)}>
          <option value="">Démo case…</option>
          <option value="piege">Piège</option>
          <option value="defi:reflexe">Défi réflexe</option>
          <option value="defi:calcul">Défi calcul</option>
          <option value="defi:memoire">Défi mémoire</option>
          <option value="defi:question">Défi question</option>
          <option value="hasard:de">Hasard : dé</option>
          <option value="hasard:enveloppes">Hasard : enveloppes</option>
          <option value="hasard:roulette">Hasard : roulette</option>
          <option value="attribution">Attribution</option>
          <option value="autoroute">Autoroute</option>
          <option value="mystere:buzzer">Mystère : buzzer</option>
          <option value="mystere:des">Mystère : dés collectifs</option>
          <option value="mystere:question">Mystère : question éclair</option>
          <option value="mystere:calcul">Mystère : calcul éclair</option>
          <option value="mystere:coffres">Mystère : trois coffres</option>
          <option value="minijeu">Mini-jeu : roulette</option>
          <option value="minijeu:nonante">Mini-jeu : le 99</option>
          <option value="minijeu:pyramide">Mini-jeu : Pyramide</option>
          <option value="minijeu:pyramide:equipes">Mini-jeu : Pyramide en équipes</option>
          <option value="minijeu:carre">Mini-jeu : le Carré</option>
          <option value="minijeu:tribunal">Mini-jeu : Tribunal</option>
          <option value="minijeu:jamais">Mini-jeu : J’ai déjà / Jamais</option>
          <option value="minijeu:quiz">Mini-jeu : Quiz</option>
          <option value="minijeu:quiz:equipes">Mini-jeu : Quiz en équipes</option>
          <option value="minijeu:pmu">Mini-jeu : PMU</option>
          <option value="minijeu:roulette">Mini-jeu : Roulette</option>
          <option value="minijeu:imposteur">Mini-jeu : Imposteur</option>
        </select>
      )}
      {inGame && (
        <button className={`gc-btn ${abortArmed ? 'danger' : ''}`} disabled={busy} onClick={abortGame} title="Arrête tout le mini-jeu et revient au plateau">
          ⏹ {abortArmed ? 'Confirmer ?' : 'Arrêter le mini-jeu'}
          <small>{abortArmed ? 'appuie encore pour arrêter' : 'retour direct au plateau'}</small>
        </button>
      )}
      {/* En pause, « Reprendre » est sur la carte au centre de l'écran. */}
      {!room.pause.manual && <button className="gc-btn" disabled={busy} onClick={togglePause}>❚❚ Pause</button>}
      <button className="gc-btn" disabled={busy || !room.skip || armed !== target} onClick={skip} title={room.skip ? `Passer : ${room.skip.label}` : 'Rien à passer'}>
        ⏭ Passer
        <small>{room.skip ? room.skip.label : room.pause.manual ? 'en pause' : 'rien à passer'}</small>
      </button>
    </div>
  );
}

/** Voile de pause : pause manuelle et attente des fiches sont deux états distincts. */
export function PauseOverlay({ room, onEnd }: { room: PublicRoom; onEnd: () => void }) {
  const byId = new Map(room.players.map((p) => [p.id, p]));
  const waiting = room.pause.sheets;
  if (!room.pause.manual && waiting.length === 0) return null;
  return (
    <div className={`pause-veil ${room.pause.manual ? 'manual' : ''}`} aria-live="polite">
      <div className="pause-card panel">
        {room.pause.manual && <div className="pause-title">Pause</div>}
        {waiting.length > 0 && (
          <>
            <div className="pause-sub">{room.pause.manual ? 'Fiches encore en attente' : 'Petite pause : fiches en cours'}</div>
            <div className={`pause-who ${waiting.length > 6 ? 'crowd' : ''}`}>
              {waiting.map(({ playerId, count }) => {
                const p = byId.get(playerId);
                if (!p) return null;
                return (
                  <div key={playerId} className="pw">
                    <AvatarThumb id={p.avatarId} size={78} mood="idle" />
                    <b>{p.name}</b>
                    <span>{count} fiche{count > 1 ? 's' : ''}{waiting.length > 6 ? '' : ' sur son téléphone'}{!p.connected && ' · hors ligne'}</span>
                  </div>
                );
              })}
            </div>
            <div className="pause-note">Valider ou Passer : même effet sur la partie. Le jeu reprend dès que tout est traité.</div>
          </>
        )}
        {room.pause.manual && <PauseChoice onEnd={onEnd} />}
      </div>
    </div>
  );
}

/** Pause : reprendre, ou arrêter toute la partie (avec confirmation) et revenir à l'accueil. */
function PauseChoice({ onEnd }: { onEnd: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resume = async () => {
    setBusy(true);
    const r = await call('host:pause', { actionId: newActionId(), paused: false });
    setBusy(false);
    if (!r.ok) setError(r.error);
  };
  const end = async () => {
    setBusy(true);
    const r = await call('host:end', { actionId: newActionId() });
    setBusy(false);
    if (r.ok) onEnd(); else setError(r.error);
  };
  return (
    <>
      <div className="pause-note">{sure ? 'Arrêter pour de bon ? La partie sera perdue pour tout le monde.' : 'Tout est figé. On continue ?'}</div>
      <div className="pause-actions">
        {sure ? (
          <>
            <button className="btn" disabled={busy} onClick={() => setSure(false)}>Non, on continue</button>
            <button className="btn stop" disabled={busy} onClick={end}>Oui, tout arrêter</button>
          </>
        ) : (
          <>
            <button className="btn primary" disabled={busy} onClick={resume}>▶ Reprendre</button>
            <button className="btn stop" disabled={busy} onClick={() => setSure(true)}>⏹ Arrêter la partie</button>
          </>
        )}
      </div>
      {error && <div className="pause-note">{error}</div>}
    </>
  );
}
