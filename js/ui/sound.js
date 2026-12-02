// Sound and touch feedback for the whole app. Sound stays off until the player turns
// it on, and nothing plays before that tap. A loss is silent and never buzzes.
import { h } from './dom.js';

const SOUND_KEY = 'hourbook-plinko-sound'; // the old Plinko switch's key, so a choice carries over
let on = false;
try { on = localStorage.getItem(SOUND_KEY) === '1'; } catch { /* private mode */ }
let audio = null;

export const soundOn = () => on;

function ctx() {
  if (!on) return null;
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) return null;
  try {
    audio ||= new Ctx();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  } catch { return null; }
  return audio;
}

/** One soft synth note. */
export function tone(freq, dur, gain, delay = 0, type = 'triangle') {
  const a = ctx();
  if (!a) return;
  const t = a.currentTime + delay;
  const osc = a.createOscillator(), g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g); g.connect(a.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}

/** A short burst of filtered noise: a switch click up high, a rubber stamp down low. */
function noise(dur, gain, type, freq) {
  const a = ctx();
  if (!a) return;
  const n = Math.max(1, Math.round(a.sampleRate * dur));
  const buf = a.createBuffer(1, n, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = type; f.frequency.value = freq;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f); f.connect(g); g.connect(a.destination);
  src.start();
}

export const sfx = {
  /** A price picked: a crisp little switch. */
  tap() { noise(0.018, 0.12, 'highpass', 2600); },
  /** A ticket stamped: a soft low thud. */
  stamp() { noise(0.045, 0.5, 'lowpass', 300); tone(96, 0.07, 0.06, 0, 'sine'); },
  /** A bet that won: two calm notes, never coins. */
  win() { tone(523.25, 0.18, 0.03); tone(659.25, 0.26, 0.026, 0.1); },
};

// ---------- touch ----------

let lastBuzz = 0;
/** Vibrate where the phone allows it; `gap` keeps fast repeats from blurring into a buzz. */
export function buzz(pattern, gap = 0) {
  const nav = globalThis.navigator;
  if (!nav?.vibrate) return;
  const now = Date.now();
  if (gap && now - lastBuzz < gap) return;
  lastBuzz = now;
  try { nav.vibrate(pattern); } catch { /* not allowed here */ }
}

export const HAPTIC = { tap: 8, stamp: [12, 28, 18], peg: 5, win: [14, 30, 14] };

// ---------- the switch ----------

/** The Sound off / Sound on switch. Lives on the Wallet time card and over Plinko. */
export function soundPill() {
  const label = () => (on ? 'Sound on' : 'Sound off');
  const btn = h('button.sndb', {
    class: on ? 'on' : '', 'aria-pressed': String(on),
    onclick: () => {
      on = !on;
      try { localStorage.setItem(SOUND_KEY, on ? '1' : '0'); } catch { /* ignore */ }
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.textContent = label();
      if (on) sfx.tap();
    },
  }, label());
  return btn;
}
