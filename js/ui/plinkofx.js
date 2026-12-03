// Plinko extras, adapted from Gemini's suggestions: rings off the pegs a ball hits, a
// short trail behind each ball, what a drop paid floating up from its slot, and soft
// marimba ticks that stay off until the player turns them on. Looks and sound only.
import { h } from './dom.js';
import { T, T1 } from './format.js';
import { reduced } from './fx.js';

// ---------- sound: off unless turned on, and nothing plays before that tap ----------

const SOUND_KEY = 'hourbook-plinko-sound';
let soundOn = false;
try { soundOn = localStorage.getItem(SOUND_KEY) === '1'; } catch { /* private mode */ }
let audio = null;

function ctx() {
  if (!soundOn) return null;
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) return null;
  try {
    audio ||= new Ctx();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  } catch { return null; }
  return audio;
}

function tone(freq, dur, gain, delay = 0, type = 'triangle') {
  const a = ctx();
  if (!a) return;
  const t = a.currentTime + delay;
  const osc = a.createOscillator(), g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g); g.connect(a.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}

/** The Sound on/off switch in the Plinko header. */
export function soundPill() {
  const label = () => (soundOn ? 'Sound on' : 'Sound off');
  const btn = h('button.sndb', {
    class: soundOn ? 'on' : '', 'aria-pressed': String(soundOn),
    onclick: () => {
      soundOn = !soundOn;
      try { localStorage.setItem(SOUND_KEY, soundOn ? '1' : '0'); } catch { /* ignore */ }
      btn.classList.toggle('on', soundOn);
      btn.setAttribute('aria-pressed', String(soundOn));
      btn.textContent = label();
      if (soundOn) tone(523.25, 0.09, 0.04);
    },
  }, label());
  return btn;
}

const SCALE = [330, 392, 440, 523.25, 587.33, 659.25, 783.99];

// ---------- rings off the pegs ----------

const rings = [];
/** A ball touched peg (row, col) at x, y. */
export function pegHit(row, col, x, y, now) {
  if (!reduced()) rings.push({ x, y, t0: now });
  pegTick(row, col);
}

/** Just the marimba tick for peg (row, col): Gemini's board draws its own rings. */
export function pegTick(row, col) {
  if (!soundOn) return;
  const mid = (row + 2) / 2;
  const edge = Math.min(1, Math.abs(col - mid) / Math.max(1, mid));
  tone(SCALE[Math.round(edge * (SCALE.length - 1))], 0.065, 0.03);
}

/** Just the landing chime for a drop of this kind. */
export function landSound(kind) {
  if (!soundOn) return;
  if (kind === 'big') { tone(523.25, 0.16, 0.045); tone(659.25, 0.18, 0.045, 0.06); tone(783.99, 0.24, 0.05, 0.12); } else if (kind === 'win') { tone(440, 0.12, 0.035); tone(587.33, 0.16, 0.038, 0.06); } else tone(196, 0.07, 0.02, 0, 'sine');
}

/** Paint the fading rings. Drawn under the balls. */
export function paintRings(c, dx, now) {
  if (reduced()) { rings.length = 0; return; }
  c.lineWidth = 1.5;
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    const k = (now - r.t0) / 280;
    if (k >= 1) { rings.splice(i, 1); continue; }
    c.strokeStyle = `rgba(184,255,44,${(0.55 * (1 - k)).toFixed(2)})`;
    c.beginPath(); c.arc(r.x, r.y, dx * (0.12 + k * 0.34), 0, Math.PI * 2); c.stroke();
  }
}

/** Remember where a ball is and paint the short trail behind it. */
export function trail(c, b, x, y, br) {
  if (reduced()) return;
  const tr = (b.trail ||= []);
  tr.push(x, y);
  if (tr.length > 16) tr.splice(0, 2);
  const n = tr.length / 2;
  for (let j = 0; j < n - 1; j++) {
    const f = (j + 1) / n;
    c.fillStyle = `rgba(184,255,44,${(f * 0.3).toFixed(2)})`;
    c.beginPath(); c.arc(tr[j * 2], tr[j * 2 + 1], br * f * 0.85, 0, Math.PI * 2); c.fill();
  }
}

// ---------- the landing ----------

/** What the drop paid, floating up from its slot: the gain for a win, a quiet "back" for the rest. */
export function landed(b, slotEl) {
  const { mult, payout, kind } = b.res;
  landSound(kind);
  if (reduced() || !slotEl?.isConnected || !globalThis.document) return;
  const r = slotEl.getBoundingClientRect();
  if (!r.width) return;
  const net = payout - b.stake;
  const win = mult > 1;
  const text = win ? `+${net >= 10 ? T(net) : T1(net)}` : `${mult}x · ${T1(payout)} back`;
  // On the page itself, not the card: the card is redrawn as soon as the ball lands.
  const x = Math.max(44, Math.min((globalThis.innerWidth || 400) - 44, r.left + r.width / 2));
  const pop = h('div.ppop', { class: mult >= 3 ? 'big' : win ? 'win' : 'calm', style: { left: `${x}px`, top: `${r.top - 6}px` } }, text);
  document.body.append(pop);
  setTimeout(() => pop.remove(), 1000);
  if (mult >= 3) {
    const colors = ['#ffc845', '#b8ff2c', '#f4f7fb'];
    for (let i = 0; i < 12; i++) {
      const sp = h('i.pspark', { style: { left: `${x}px`, top: `${r.top}px`, background: colors[i % 3] } });
      sp.style.setProperty('--px', `${Math.round((Math.random() - 0.5) * 90)}px`);
      sp.style.setProperty('--py', `${-Math.round(28 + Math.random() * 58)}px`);
      document.body.append(sp);
      setTimeout(() => sp.remove(), 800);
    }
  }
}
