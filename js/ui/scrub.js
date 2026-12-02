// Touch a graph and slide along it to read any point (adapted from Gemini's suggestion).
// The graph says where its points are; this only draws a line, dots and a label over it.
import { h } from './dom.js';

/**
 * host: the graph's box (positioned). read(px, width) gives the point under the finger:
 * { x, dots: [{ y, color }], tip: [text or nodes], col } or null.
 * onCol(i) is told which day column is under the finger (-1 when let go).
 */
export function scrub(host, read, { onCol, tipTop = 2 } = {}) {
  host.classList.add('scrub');
  let layer = null, line, tip, dots = [], on = false;

  const build = () => {
    line = h('i.sl');
    tip = h('div.stip', { style: { top: `${tipTop}px` } });
    dots = [h('i.sd'), h('i.sd')];
    layer = h('div.scrubl', { 'aria-hidden': 'true' }, line, ...dots, tip);
    host.append(layer);
  };

  const show = (e) => {
    const r = host.getBoundingClientRect();
    if (!r.width) return;
    const p = read(Math.max(0, Math.min(r.width, e.clientX - r.left)), r.width);
    if (!p) return;
    if (!layer || !layer.isConnected) build();
    const x = p.x.toFixed(1);
    line.style.transform = `translateX(${x}px)`;
    dots.forEach((d, i) => {
      const pt = p.dots[i];
      d.style.display = pt ? '' : 'none';
      if (!pt) return;
      d.style.transform = `translate(${x}px, ${pt.y.toFixed(1)}px)`;
      d.style.background = pt.color;
      d.style.boxShadow = `0 0 10px ${pt.color}`;
    });
    tip.replaceChildren(...p.tip);
    const tw = tip.offsetWidth || 140;
    tip.style.transform = `translateX(${Math.max(2, Math.min(r.width - tw - 2, p.x - tw / 2)).toFixed(1)}px)`;
    layer.classList.add('on');
    onCol?.(p.col ?? -1);
  };
  const hide = () => {
    on = false;
    layer?.classList.remove('on');
    onCol?.(-1);
  };

  // A finger that is only scrolling past shouldn't flash the reading: wait a moment, or
  // for the finger to slide, before showing it. A mouse shows it at once.
  let wait = 0, x0 = 0, held = false;
  host.addEventListener('pointerdown', (e) => {
    on = true;
    held = e.pointerType !== 'touch';
    if (held) { show(e); return; }
    x0 = e.clientX;
    clearTimeout(wait);
    wait = setTimeout(() => { if (on) { held = true; show({ clientX: x0 }); } }, 140);
  }, { passive: true });
  host.addEventListener('pointermove', (e) => {
    if (!on) return;
    if (!held && Math.abs(e.clientX - x0) < 6) return; // still deciding: scroll or slide
    held = true;
    clearTimeout(wait);
    show(e);
  }, { passive: true });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) host.addEventListener(ev, () => { clearTimeout(wait); hide(); }, { passive: true });
  return host;
}

/** The point in a sorted list whose x is nearest. */
export function nearest(pts, x) {
  let best = null, bd = Infinity;
  for (const p of pts) { const d = Math.abs(p.x - x); if (d < bd) { best = p; bd = d; } }
  return best;
}

/** A label piece: muted text, a separator dot, or a bold coloured value. */
export const muted = (t) => h('span.m', t);
export const sep = () => h('span.s', '·');
export const val = (t, color) => h('b', { style: color ? { color } : {} }, t);
