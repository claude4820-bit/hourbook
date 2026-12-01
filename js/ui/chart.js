// Balance vs Steady You, drawn on a canvas. Flat lines, no fills or glow.
import { h } from './dom.js';
import { accrue, newWallet } from '../core/wallet.js';
import { DAY } from '../core/time.js';

/** Sample the real balance from ledger points (each holds the balance right after it).
 *  Both lines are carried forward point to point, so a long history stays cheap. */
export function series(ledger, createdAt, from, to, tz, n = 80) {
  const pts = [...ledger].filter((e) => Number.isFinite(e.b)).sort((a, b) => a.ts - b.ts);
  const out = [];
  let j = -1, yw = null, sw = null;
  for (let i = 0; i <= n; i++) {
    const t = from + ((to - from) * i) / n;
    let moved = false;
    while (j + 1 < pts.length && pts[j + 1].ts <= t) { j++; moved = true; }
    let steady = null, you = null;
    if (t >= createdAt) {
      sw = accrue(sw || newWallet(createdAt), t, tz);
      steady = sw.b;
      const known = j >= 0 || createdAt >= from - 1; // before the first stored point we only know the start
      if (known) {
        if (moved || !yw) yw = j >= 0 ? { ...newWallet(pts[j].ts), b: pts[j].b } : newWallet(createdAt);
        yw = accrue(yw, t, tz);
        you = yw.b;
      }
    }
    out.push({ t, you, steady });
  }
  return out;
}

export function chart(data, { height = 180 } = {}) {
  const c = h('canvas.chart', { style: { height: `${height}px` } });
  queueMicrotask(() => paint(c, data));
  return c;
}

function paint(c, data) {
  const ctx = c.getContext?.('2d');
  if (!ctx) return;
  const r = c.getBoundingClientRect();
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = r.width, H = r.height, pad = { l: 4, r: 52, t: 10, b: 18 };
  const vals = data.flatMap((d) => [d.you, d.steady]).filter((x) => x != null);
  if (!vals.length) return;
  let lo = Math.min(0, ...vals), hi = Math.max(...vals);
  if (hi - lo < 100) hi = lo + 100;
  const x = (i) => pad.l + ((W - pad.l - pad.r) * i) / (data.length - 1);
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / (hi - lo));
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = '#6e7783';
  ctx.strokeStyle = '#262b33';
  ctx.lineWidth = 1;
  for (const v of [lo, (lo + hi) / 2, hi]) {
    const yy = Math.round(y(v)) + 0.5;
    ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(W - pad.r, yy); ctx.stroke();
    ctx.fillText(Math.round(v).toLocaleString('en-US'), W - pad.r + 6, yy + 4);
  }
  if (lo < 0) {
    ctx.strokeStyle = '#4a2a2e';
    const y0 = Math.round(y(0)) + 0.5;
    ctx.beginPath(); ctx.moveTo(pad.l, y0); ctx.lineTo(W - pad.r, y0); ctx.stroke();
  }
  const line = (key, color, dash) => {
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.setLineDash(dash); ctx.beginPath();
    let started = false;
    data.forEach((d, i) => { if (d[key] == null) return; if (!started) { ctx.moveTo(x(i), y(d[key])); started = true; } else ctx.lineTo(x(i), y(d[key])); });
    ctx.stroke(); ctx.setLineDash([]);
  };
  line('steady', '#8d96a3', [5, 4]);
  line('you', '#3ddc84', []);
}

export const RANGES = { week: 7 * DAY, month: 30 * DAY };
