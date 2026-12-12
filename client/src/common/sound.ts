import { prefs } from './prefs.ts';

/**
 * Bruitages synthétisés (Web Audio) : aucun fichier son, aucune ressource
 * externe. Joués sur le Mac uniquement, au volume réglé avant la partie.
 * Le navigateur n'autorise le son qu'après un premier geste (clic sur le Mac).
 */
let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === 'undefined' || prefs.volume <= 0) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = 'triangle', gain = 0.25, slide?: number) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain * prefs.volume, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(at: number, dur: number, gain = 0.2) {
  const a = audio();
  if (!a) return;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = a.createBufferSource();
  const g = a.createGain();
  g.gain.value = gain * prefs.volume;
  s.buffer = buf;
  s.connect(g).connect(a.destination);
  s.start(a.currentTime + at);
}

export type Sfx = 'dice' | 'step' | 'select' | 'intro' | 'win' | 'fail' | 'reveal' | 'tick' | 'give' | 'pause';

export function sfx(name: Sfx) {
  switch (name) {
    case 'dice': for (let i = 0; i < 6; i++) noise(i * 0.09, 0.05, 0.25); tone(660, 0.6, 0.15, 'square', 0.12); break;
    case 'step': tone(520, 0, 0.07, 'sine', 0.15, 700); break;
    case 'select': for (let i = 0; i < 14; i++) tone(400 + (i % 2) * 120, i * 0.11 * (1 + i / 20), 0.05, 'square', 0.08); break;
    case 'intro': [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.12, 0.22, 'triangle', 0.22)); break;
    case 'win': [523, 659, 784, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.1, 0.18, 'square', 0.12)); break;
    case 'fail': tone(392, 0, 0.25, 'sawtooth', 0.12, 196); tone(330, 0.25, 0.4, 'sawtooth', 0.12, 150); break;
    case 'reveal': tone(880, 0, 0.12, 'triangle', 0.2); tone(1320, 0.08, 0.2, 'triangle', 0.15); break;
    case 'tick': tone(1200, 0, 0.03, 'square', 0.06); break;
    case 'give': tone(700, 0, 0.1, 'triangle', 0.2, 1100); break;
    case 'pause': tone(500, 0, 0.12, 'sine', 0.2); tone(375, 0.12, 0.18, 'sine', 0.2); break;
  }
}
