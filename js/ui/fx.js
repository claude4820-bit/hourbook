// Small motion effects: count-ups, the tap pop, a win burst, and the opening race
// between two balance lines. Everything checks reduced motion first and does the
// work once, so a re-render never replays it.
import { h } from './dom.js';

export const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

// ---------- vibration: off unless turned on in Wallet settings, and only on this phone ----------

const BUZZ_KEY = 'hourbook-haptics';
/** This browser can vibrate (most Android phones; iPhones can't from a web page). */
export const canBuzz = () => typeof globalThis.navigator?.vibrate === 'function';
export function buzzOn() { try { return localStorage.getItem(BUZZ_KEY) === '1'; } catch { return false; } }
export function setBuzz(on) { try { localStorage.setItem(BUZZ_KEY, on ? '1' : '0'); } catch { /* private mode */ } }
/** A short buzz: 'tap' when a bet goes in, 'win' when money above the stake comes in. Never for a loss. */
export function buzz(kind = 'tap') {
  if (!buzzOn() || !canBuzz() || reduced()) return;
  try { navigator.vibrate(kind === 'win' ? [16, 50, 26] : 12); } catch { /* not allowed right now */ }
}

/** '#rrggbb' to an rgba() string; anything else falls back to `fallback`. */
export function hexA(hex, a, fallback = `rgba(120,130,150,${a})`) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Count a number up (or down) inside `el`. */
export function countUp(el, from, to, { ms = 1100, fmt = (x) => String(Math.round(x)), done } = {}) {
  if (!el) return;
  if (reduced() || !globalThis.requestAnimationFrame) { el.textContent = fmt(to); done?.(); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - 2 ** (-10 * k); // expo out
    el.textContent = fmt(from + (to - from) * (k >= 1 ? 1 : e));
    if (k < 1) requestAnimationFrame(step); else done?.();
  };
  requestAnimationFrame(step);
}

/** Restart a one-shot CSS animation class on an element. */
export function flash(el, cls = 'pop') {
  if (!el || reduced()) return;
  el.classList.remove(cls);
  void el.offsetWidth; // restart
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
}

/** A short, gentle burst of lime and gold bits for a win. */
export function confetti(n = 36) {
  if (reduced() || !globalThis.document) return;
  const colors = ['#b8ff2c', '#ffc845', '#00e5ff', '#f4f7fb'];
  const box = h('div.confetti', Array.from({ length: n }, (_, i) => {
    const el = h('i', { style: {
      left: `${Math.random() * 100}%`, background: colors[i % colors.length],
      animationDelay: `${Math.random() * 0.25}s`, animationDuration: `${1.2 + Math.random() * 0.8}s`,
    } });
    el.style.setProperty('--dx', `${(Math.random() - 0.5) * 120}px`);
    el.style.setProperty('--r', `${(Math.random() - 0.5) * 720}deg`);
    return el;
  }));
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 2400);
}

/** Two drifting lights behind the page. */
export function orbs() { return h('div.orbs', { 'aria-hidden': 'true' }, h('i'), h('i')); }

/**
 * The opening race: each line draws in from the left with a glowing head.
 * lines: [{ pts: [[x 0..1, value], ...], color }]. Lines with fewer than 2 points are skipped.
 */
export function race(canvas, lines, { ms = 1550, onDone } = {}) {
  const ctx = canvas.getContext?.('2d');
  const usable = lines.filter((l) => l.pts?.length > 1);
  if (!ctx || !usable.length) { onDone?.(); return; }
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const W = r.width || 320, H = r.height || 170;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const vals = usable.flatMap((l) => l.pts.map((p) => p[1]));
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const span = Math.max(40, hi - lo);
  lo -= span * 0.12; hi += span * 0.18;
  const pad = { l: 6, r: 10, t: 12, b: 8 };
  const X = (x) => pad.l + (W - pad.l - pad.r) * x;
  const Y = (v) => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / (hi - lo));
  const paint = (k) => {
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) { const x = Math.round(X(i / 5)) + 0.5; ctx.beginPath(); ctx.moveTo(x, pad.t - 6); ctx.lineTo(x, H); ctx.stroke(); }
    if (lo < 0 && hi > 0) {
      ctx.strokeStyle = 'rgba(255,59,92,0.25)'; ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(pad.l, Y(0)); ctx.lineTo(W - pad.r, Y(0)); ctx.stroke(); ctx.setLineDash([]);
    }
    for (const l of usable) {
      const pts = l.pts.filter((p) => p[0] <= k);
      const last = l.pts.find((p) => p[0] > k);
      const prev = pts[pts.length - 1];
      if (last && prev) { const f = (k - prev[0]) / (last[0] - prev[0] || 1); pts.push([k, prev[1] + (last[1] - prev[1]) * f]); }
      if (pts.length < 2) continue;
      // soft fill under the line
      const grd = ctx.createLinearGradient(0, pad.t, 0, H);
      grd.addColorStop(0, hexA(l.color, 0.22)); grd.addColorStop(1, hexA(l.color, 0));
      ctx.beginPath(); ctx.moveTo(X(pts[0][0]), Y(pts[0][1]));
      for (const p of pts) ctx.lineTo(X(p[0]), Y(p[1]));
      ctx.lineTo(X(pts[pts.length - 1][0]), H); ctx.lineTo(X(pts[0][0]), H); ctx.closePath();
      if (l.fill !== false) { ctx.fillStyle = grd; ctx.fill(); }
      ctx.beginPath(); ctx.moveTo(X(pts[0][0]), Y(pts[0][1]));
      for (const p of pts) ctx.lineTo(X(p[0]), Y(p[1]));
      ctx.strokeStyle = l.color; ctx.lineWidth = 2.4; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.setLineDash(l.dash || []); ctx.stroke(); ctx.setLineDash([]);
      const end = pts[pts.length - 1];
      ctx.shadowColor = l.color; ctx.shadowBlur = 14; ctx.fillStyle = l.color;
      ctx.beginPath(); ctx.arc(X(end[0]), Y(end[1]), 4, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
  };
  if (reduced() || !globalThis.requestAnimationFrame) { paint(1); onDone?.(); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    paint(1 - 2 ** (-8 * k));
    if (k < 1) requestAnimationFrame(step); else { paint(1); onDone?.(); }
  };
  requestAnimationFrame(step);
}
