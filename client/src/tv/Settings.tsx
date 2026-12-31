import { useEffect, useState } from 'react';
import {
  DEFAULT_GAME_OPTIONS, GAME_IDS, GAME_OPTION_LIMITS, GAMES, availableGames, carreCardsNeeded, carreDecks, pyramidCards, pyramidRowsFor,
  type GameId, type GameOptions, type MysteryFreq, type PublicRoom,
} from '@wii-cuite/shared';
import { call } from '../common/socket.ts';
import { onPrefs, prefs, setPrefs } from '../common/prefs.ts';
import { sfx } from '../common/sound.ts';
import { GAME_META } from './games/meta.ts';

/**
 * Réglages avant partie (section 14) : bloc principal et options avancées
 * repliables. Les réglages de jeu sont envoyés au serveur (bornés là-bas) ;
 * volume et animations réduites restent propres à ce Mac.
 */
export function SettingsPanel({ room, onClose }: { room: PublicRoom; onClose: () => void }) {
  const { drinkMode, cap } = room.settings;
  const g: GameOptions = { ...DEFAULT_GAME_OPTIONS, ...(room.settings.games ?? {}) };
  const [local, setLocal] = useState(prefs);
  const [adv, setAdv] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => onPrefs(() => setLocal({ ...prefs })), []);
  const send = async (change: Partial<GameOptions>, base?: { drinkMode?: 'drinks' | 'points'; cap?: number }) => {
    const r = await call('host:settings', { drinkMode, cap, ...base, games: change });
    setErr(r.ok ? null : r.error);
  };
  const toggleGame = (id: GameId) => send({ enabled: g.enabled.includes(id) ? g.enabled.filter((x) => x !== id) : [...g.enabled, id] });
  const n = Math.max(room.players.length, 2);
  // Jusqu'à deux humains au moins : les places manquantes sont comptées comme des humains.
  const ids = [...room.players.map((p) => p.id), ...Array.from({ length: n - room.players.length }, (_, i) => `h${i}`)];
  const playable = availableGames(ids, g.enabled);
  const lim = GAME_OPTION_LIMITS;
  const num = (k: keyof typeof lim, label: string, unit = '', scale = 1) => (
    <label className="st-num">
      <span>{label}</span>
      <input type="number" min={lim[k][0] / scale} max={lim[k][1] / scale} value={(g[k] as number) / scale}
        onChange={(e) => send({ [k]: Number(e.target.value) * scale } as Partial<GameOptions>)} />
      {unit && <small>{unit}</small>}
    </label>
  );

  return (
    <div className="st-veil" role="dialog" aria-label="Réglages de la partie">
      <div className="panel st-panel">
        <header><h2>Réglages de la partie</h2><button className="btn primary small" onClick={onClose}>Terminé</button></header>
        <div className="st-grid">
          <section className="st-sec st-games">
            <h3>Mini-jeux activés</h3>
            <div className="st-chips">
              {GAME_IDS.map((id) => {
                const def = GAMES[id]!;
                const off = n < def.min;
                return (
                  <button key={id} role="switch" aria-checked={g.enabled.includes(id)} className={`st-chip ${g.enabled.includes(id) ? 'on' : ''}`} onClick={() => toggleGame(id)} title={off ? `${def.min} joueurs minimum` : def.title}>
                    <span>{GAME_META[id].emoji}</span>{GAME_META[id].short}{off && <small> (dès {def.min})</small>}
                  </button>
                );
              })}
            </div>
            {!playable.length && <p className="st-warn">Aucun jeu activé n’est jouable à {n} joueurs : la partie ne pourra pas démarrer.</p>}
          </section>

          <section className="st-sec">
            <h3>Pyramide : {g.pyramidRows} rangées</h3>
            <input type="range" min={lim.pyramidRows[0]} max={lim.pyramidRows[1]} value={g.pyramidRows} onChange={(e) => send({ pyramidRows: Number(e.target.value) })} aria-label="Rangées de la Pyramide" />
            <div className="st-pyr">{Array.from({ length: g.pyramidRows }, (_, r) => <div key={r}>{Array.from({ length: r + 1 }, (_, k) => <i key={k} />)}</div>)}</div>
            <small>{pyramidCards(g.pyramidRows)} cartes · sommet = {g.pyramidRows}{pyramidRowsFor(g.pyramidRows, n) > g.pyramidRows ? ` · ${pyramidRowsFor(g.pyramidRows, n)} rangées à ${n} joueurs, pour que chacun joue` : ''}</small>
          </section>

          <section className="st-sec">
            <h3>Carré : {g.carreSize} × {g.carreSize}</h3>
            <input type="range" min={lim.carreSize[0]} max={lim.carreSize[1]} value={g.carreSize} onChange={(e) => send({ carreSize: Number(e.target.value) })} aria-label="Dimensions du Carré" />
            <div className="st-carre" style={{ gridTemplateColumns: `repeat(${g.carreSize}, 1fr)` }}>{Array.from({ length: g.carreSize ** 2 }, (_, k) => <i key={k} />)}</div>
            <small>{g.carreSize ** 2} cartes communes + 3 par joueur = {carreCardsNeeded(g.carreSize, n)} / {52 * carreDecks(g.carreSize, n)}{carreDecks(g.carreSize, n) > 1 ? ` (${carreDecks(g.carreSize, n)} paquets)` : ''}</small>
          </section>

          <section className="st-sec">
            <h3>Mystères</h3>
            <div className="seg" role="radiogroup" aria-label="Fréquence des mystères">
              {(['rare', 'normal', 'frequent'] as MysteryFreq[]).map((f) => (
                <button key={f} role="radio" aria-checked={g.mysteryFreq === f} className={g.mysteryFreq === f ? 'on' : ''} onClick={() => send({ mysteryFreq: f })}>
                  {f === 'rare' ? 'Rares' : f === 'normal' ? 'Normaux' : 'Fréquents'}
                </button>
              ))}
            </div>
            <small>Normaux : environ un mystère tous les 2 à 3 tours de joueur.</small>
            <h3>Équipes</h3>
            <label className="st-check"><input type="checkbox" checked={g.teams} onChange={(e) => send({ teams: e.target.checked })} /> Mode équipes possible au Quiz et à la Pyramide (tirage 50/50, dès 3 joueurs)</label>
          </section>

          <section className="st-sec">
            <h3>Attributions</h3>
            <div className="seg" role="radiogroup" aria-label="Attributions">
              <button role="radio" aria-checked={drinkMode === 'drinks'} className={drinkMode === 'drinks' ? 'on' : ''} onClick={() => send({}, { drinkMode: 'drinks' })}>Gorgées facultatives</button>
              <button role="radio" aria-checked={drinkMode === 'points'} className={drinkMode === 'points' ? 'on' : ''} onClick={() => send({}, { drinkMode: 'points' })}>Points seuls</button>
            </div>
            {drinkMode === 'drinks' && (
              <label className="st-num"><span>Plafond par résolution</span>
                <select value={cap} onChange={(e) => send({}, { cap: Number(e.target.value) })}>{Array.from({ length: 10 }, (_, i) => i + 1).map((v) => <option key={v} value={v}>{v}</option>)}</select>
              </label>
            )}
          </section>

          <section className="st-sec">
            <h3>Cet ordinateur</h3>
            <label className="st-num"><span>Volume</span>
              <input type="range" min={0} max={1} step={0.1} value={local.volume} onChange={(e) => setPrefs({ volume: Number(e.target.value) })} onMouseUp={() => sfx('reveal')} aria-label="Volume" />
              <small>{Math.round(local.volume * 100)} %</small>
            </label>
            <label className="st-check"><input type="checkbox" checked={local.reduceMotion} onChange={(e) => setPrefs({ reduceMotion: e.target.checked })} /> Animations réduites</label>
            <label className="st-check"><input type="checkbox" checked={local.highContrast} onChange={(e) => setPrefs({ highContrast: e.target.checked })} /> Contraste renforcé et textes plus gros</label>
          </section>
        </div>

        <button className="st-adv-toggle" aria-expanded={adv} onClick={() => setAdv(!adv)}>{adv ? '▾' : '▸'} Réglages avancés</button>
        {adv && (
          <div className="st-grid st-adv">
            <section className="st-sec">
              <h3>Le 99</h3>
              <div className="seg" role="radiogroup" aria-label="Cartes en main au 99">
                {[2, 3].map((h) => <button key={h} role="radio" aria-checked={g.hand99 === h} className={g.hand99 === h ? 'on' : ''} onClick={() => send({ hand99: h })}>{h} cartes</button>)}
              </div>
              <label className="st-check"><input type="checkbox" checked={g.joker99} onChange={(e) => send({ joker99: e.target.checked })} /> Ajouter 2 jokers (+1 à +9)</label>
            </section>
            <section className="st-sec">
              <h3>Manches</h3>
              {num('quizQuestions', 'Questions du Quiz')}
              {num('statements', 'Affirmations « J’ai déjà »')}
              {num('imposteurRounds', 'Manches de l’Imposteur')}
              {num('pmuRaces', 'Courses du PMU')}
              {num('rouletteSpins', 'Lancers de Roulette')}
            </section>
            <section className="st-sec">
              <h3>Durées</h3>
              {num('memoMs', 'Mémorisation du Carré', 's', 1000)}
              <small>Les autres durées d’action sont fixées par jeu (20 s au Quiz, 25 s au vote « J’ai déjà », 45 s par coup au 99…).</small>
            </section>
          </div>
        )}
        {err && <p className="st-warn">{err}</p>}
      </div>
    </div>
  );
}
