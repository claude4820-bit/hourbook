// Plinko extras: rings off the pegs a ball hits, a short trail behind each ball, what a
// drop paid floating up from its slot, and soft marimba ticks that stay off until the
// player turns sound on. Looks, sound and touch only: the drop itself is decided elsewhere.
import { h } from './dom.js';
import { T } from './format.js';
import { reduced } from './fx.js';
import { tone, soundOn, buzz, HAPTIC } from './sound.js';

export { soundPill } from './sound.js';

const SCALE = [330, 392, 440, 523.25, 587.33, 659.25, 783.99];

// ---------- rings off the pegs ----------

const rings = [];
/** A ball touched peg (row, col) at x, y. */
export function pegHit(row, col, x, y, now) {
  if (!reduced()) rings.push({ x, y, t0: now });
  buzz(HAPTIC.peg, 45); // a tiny tap, never more than one every 45 ms
  if (!soundOn()) return;
  const mid = (row + 2) / 2;
  const edge = Math.min(1, Math.abs(col - mid) / Math.max(1, mid));
  tone(SCALE[Math.round(edge * (SCALE.length - 1))], 0.065, 0.03);
}

/** Paint the fading rings. Drawn under the balls. */
export function paintRings(c, dx, now) {
  if (reduced()) { rings.length = 0; return; }
  c.lineWidth = 1.5;
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    const k = (now - r.t0) / 280;
    if (k >= 1) { rings.splice(i, 1); continue; }
    c.strokeStyle = `rgba(0,229,255,${(0.6 * (1 - k)).toFixed(2)})`;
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
    c.fillStyle = `rgba(0,229,255,${(f * 0.28).toFixed(2)})`;
    c.beginPath(); c.arc(tr[j * 2], tr[j * 2 + 1], br * f * 0.85, 0, Math.PI * 2); c.fill();
  }
}

// ---------- the landing ----------

/** What the drop paid, floating up from its slot: the gain for a win, a quiet "back" for the rest. */
export function landed(b, slotEl) {
  const { mult, payout, kind } = b.res;
  if (soundOn()) {
    if (kind === 'big') { tone(523.25, 0.16, 0.04); tone(659.25, 0.18, 0.04, 0.06); tone(783.99, 0.24, 0.045, 0.12); } else if (kind === 'win') { tone(440, 0.12, 0.03); tone(587.33, 0.16, 0.032, 0.06); }
  }
  if (kind === 'big') buzz(HAPTIC.win); else if (kind === 'win') buzz(HAPTIC.tap);
  if (reduced() || !slotEl?.isConnected || !globalThis.document) return;
  const r = slotEl.getBoundingClientRect();
  if (!r.width) return;
  const net = payout - b.stake;
  const win = mult > 1;
  const text = mult >= 16 ? `Corner pocket · +${T(net)}` : win ? `+${T(net)}` : mult <= 0.3 ? `Center lane · ${mult}x back` : `${mult}x back`;
  // On the page itself, not the card: the card is redrawn as soon as the ball lands.
  const x = Math.max(60, Math.min((globalThis.innerWidth || 400) - 60, r.left + r.width / 2));
  const pop = h('div.ppop', { class: mult >= 3 ? 'big' : win ? 'win' : 'calm', style: { left: `${x}px`, top: `${r.top - 6}px` } }, text);
  document.body.append(pop);
  setTimeout(() => pop.remove(), 1000);
  if (mult >= 3) {
    const colors = ['#00e5ff', '#b8ff2c', '#f3f5f7'];
    for (let i = 0; i < 10; i++) {
      const sp = h('i.pspark', { style: { left: `${x}px`, top: `${r.top}px`, background: colors[i % 3] } });
      sp.style.setProperty('--px', `${Math.round((Math.random() - 0.5) * 80)}px`);
      sp.style.setProperty('--py', `${-Math.round(24 + Math.random() * 50)}px`);
      document.body.append(sp);
      setTimeout(() => sp.remove(), 800);
    }
  }
}
