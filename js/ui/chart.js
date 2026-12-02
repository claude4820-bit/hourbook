// Balance vs Steady You, drawn on a canvas: you in lime with a soft fill, Steady You dashed.
import { h } from './dom.js';
import { accrue, newWallet } from '../core/wallet.js';
import { DAY } from '../core/time.js';
import { T1, clock, dayLabel } from './format.js';
import { scrub, muted, sep, val } from './scrub.js';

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

export const PAD = { l: 4, r: 54, t: 12, b: 14 };

/** The canvas in a box, with touch-to-read on top: slide along it to see both lines at any moment. */
export function chart(data, { height = 180, tz } = {}) {
  const c = h('canvas.chart', { style: { height: `${height}px` } });
  const box = h('div.cbox', c);
  queueMicrotask(() => paint(c, data));
  scrub(box, (px, W) => {
    const rg = c.rg;
    if (!rg || data.length < 2) return null;
    const plot = Math.max(1, W - PAD.l - PAD.r);
    const i = Math.max(0, Math.min(data.length - 1, Math.round(((px - PAD.l) / plot) * (data.length - 1))));
    const d = data[i];
    if (d.you == null && d.steady == null) return null;
    const H = c.getBoundingClientRect().height || height;
    const y = (v) => PAD.t + (H - PAD.t - PAD.b) * (1 - (v - rg.lo) / (rg.hi - rg.lo));
    const dots = [];
    if (d.steady != null) dots.push({ y: y(d.steady), color: '#8b97ab' });
    if (d.you != null) dots.push({ y: y(d.you), color: '#b8ff2c' });
    const tip = [muted(`${dayLabel(d.t, tz)} ${clock(d.t, tz)}`)];
    if (d.you != null) tip.push(sep(), muted('You '), val(T1(d.you), '#b8ff2c'));
    if (d.steady != null) tip.push(sep(), muted('Steady '), val(T1(d.steady)));
    return { x: PAD.l + (plot * i) / (data.length - 1), dots, tip };
  });
  return box;
}

/** The axis range: fitted to the lines themselves, with a little room, so a week
 *  of small moves isn't squashed flat against a zero line far below. */
export function range(vals) {
  if (!vals.length) return null;
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 24) { const mid = (lo + hi) / 2; lo = mid - 12; hi = mid + 12; }
  const pad = (hi - lo) * 0.14;
  return { lo: lo - pad, hi: hi + pad };
}

function paint(c, data) {
  const ctx = c.getContext?.('2d');
  if (!ctx) return;
  const r = c.getBoundingClientRect();
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = r.width, H = r.height, pad = PAD;
  const vals = data.flatMap((d) => [d.you, d.steady]).filter((x) => x != null);
  const rg = range(vals);
  if (!rg) return;
  c.rg = rg; // kept for reading the chart by touch
  const { lo, hi } = rg;
  const x = (i) => pad.l + ((W - pad.l - pad.r) * i) / (data.length - 1);
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / (hi - lo));
  ctx.font = '600 10.5px ui-monospace, "Roboto Mono", monospace';
  ctx.lineWidth = 1;
  for (const v of [lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1]) {
    const yy = Math.round(y(v)) + 0.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(W - pad.r, yy); ctx.stroke();
    ctx.fillStyle = '#627085';
    ctx.fillText(Math.round(v).toLocaleString('en-US'), W - pad.r + 6, yy + 4);
  }
  if (lo < 0 && hi > 0) {
    ctx.strokeStyle = 'rgba(255,59,92,0.45)'; ctx.setLineDash([3, 4]);
    const y0 = Math.round(y(0)) + 0.5;
    ctx.beginPath(); ctx.moveTo(pad.l, y0); ctx.lineTo(W - pad.r, y0); ctx.stroke(); ctx.setLineDash([]);
  }
  const path = (key) => {
    ctx.beginPath();
    let first = null, last = null;
    data.forEach((d, i) => { if (d[key] == null) return; if (!first) { ctx.moveTo(x(i), y(d[key])); first = i; } else ctx.lineTo(x(i), y(d[key])); last = i; });
    return { first, last };
  };
  // Steady You: grey, dashed.
  ctx.strokeStyle = '#8b97ab'; ctx.lineWidth = 1.8; ctx.setLineDash([5, 4]);
  path('steady'); ctx.stroke(); ctx.setLineDash([]);
  // You: lime with a soft fill under it and a glowing end.
  const { first, last } = path('you');
  if (first == null) return;
  ctx.strokeStyle = '#b8ff2c'; ctx.lineWidth = 2.4; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.lineTo(x(last), H - pad.b); ctx.lineTo(x(first), H - pad.b); ctx.closePath();
  const g = ctx.createLinearGradient(0, pad.t, 0, H);
  g.addColorStop(0, 'rgba(184,255,44,0.22)'); g.addColorStop(1, 'rgba(184,255,44,0)');
  ctx.fillStyle = g; ctx.fill();
  const lv = data[last].you;
  ctx.shadowColor = '#b8ff2c'; ctx.shadowBlur = 12; ctx.fillStyle = '#b8ff2c';
  ctx.beginPath(); ctx.arc(x(last), y(lv), 4, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
}

export const RANGES = { week: 7 * DAY, month: 30 * DAY };
