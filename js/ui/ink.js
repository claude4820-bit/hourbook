// Hand-drawn touches: felt-tip marks on settled tickets, the ink stamp on a placed
// ticket, a tally of times kept, small single-stroke sketches for empty screens, and
// the quiet placeholder cards shown while games load. Plain SVG built in code.
import { h } from './dom.js';
import { reduced } from './fx.js';

const NS = 'http://www.w3.org/2000/svg';

/** An SVG of stroked paths. With `draw`, each path traces itself in once. */
function svg(viewBox, cls, paths, { draw = false, stretch = false } = {}) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', viewBox);
  s.setAttribute('class', cls);
  s.setAttribute('aria-hidden', 'true');
  if (stretch) s.setAttribute('preserveAspectRatio', 'none');
  for (const d of paths) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    if (draw && !reduced()) { p.setAttribute('pathLength', '1'); p.setAttribute('class', 'draw'); }
    s.appendChild(p);
  }
  return s;
}

// ---------- felt-tip marks ----------

/** A quick lime loop around a payout. It overshoots where it started, like a real pen. */
export function inkCircle(draw = false) {
  return svg('0 0 120 44', 'ink circle', ['M15 27C11 13 46 4 84 7c26 2 34 13 30 22-5 11-38 13-63 12C25 40 7 35 6 24 5 14 22 8 39 7'], { draw, stretch: true });
}

/** A calm pencil line through a stake that didn't land. */
export function inkStrike(draw = false) {
  return svg('0 0 100 12', 'ink strike', ['M2 7c14-2 27 1 41-1s30 1 43-1c5 0 9-1 12-2'], { draw, stretch: true });
}

/** A felt-tip check, drawn in a stroke. */
export function inkCheck(draw = true) {
  return svg('0 0 30 24', 'ink check', ['M4 13.5l6.5 6.2C14 13 19 7.5 26.5 3.5'], { draw });
}

/** Wrap a number in a mark: a loop for a hit, a line through it for a miss. */
export function marked(node, kind, draw = false) {
  if (kind !== 'won' && kind !== 'lost') return node;
  return h('span.inked', { class: kind }, node, kind === 'won' ? inkCircle(draw) : inkStrike(draw));
}

// ---------- the stamp ----------

/** The angled STAMPED seal that lands on a placed ticket. */
export function stamp(when) {
  return h('div.stamp', { role: 'img', 'aria-label': `Stamped ${when}` }, h('b', 'Stamped'), h('span', when));
}

// ---------- a tally, in fives ----------

/** One mark per time kept, grouped in fives like a counter on a notepad. */
export function tally(n, cap = 40) {
  const shown = Math.min(n, cap);
  const groups = [];
  for (let g = 0; g * 5 < shown; g++) {
    const k = Math.min(5, shown - g * 5);
    const paths = [];
    for (let i = 0; i < Math.min(4, k); i++) {
      const x = 4 + i * 5 + ((g * 7 + i * 3) % 3) * 0.4;
      paths.push(`M${x.toFixed(1)} ${3 + ((i + g) % 2) * 0.8}L${(x + 0.6).toFixed(1)} ${19 - ((i * g) % 2) * 0.7}`);
    }
    if (k === 5) paths.push(`M1.5 ${15 + (g % 2)}L24 ${5 - (g % 2) * 0.6}`);
    groups.push(svg('0 0 26 22', 'tg', paths));
  }
  return h('div.tally', { 'aria-label': `${n} time${n === 1 ? '' : 's'}` }, groups, n > cap ? h('span.more', `+${n - cap}`) : null);
}

// ---------- sketches for empty screens ----------

const SKETCH = {
  // a folded ticket stub, notched at the tear line
  stub: ['M14 14h34v8a4 4 0 0 0 0 8v8H14v-8a4 4 0 0 0 0-8z', 'M20 20h16M20 25h10', 'M41 14v24', 'M48 14l7 4v20l-7 0'],
  // a quiet pocket watch, no hands moving
  watch: ['M32 42a13 13 0 1 0 0-26 13 13 0 0 0 0 26z', 'M32 16v-4M29 10h6', 'M32 22v7l4 3', 'M45 18l2-2'],
  // an empty locker-room bench
  bench: ['M10 30h44', 'M13 30v9M51 30v9', 'M10 26h44', 'M18 26V12h28v14', 'M32 12v14'],
  // a pocket with nothing in it yet
  pocket: ['M14 12h36v14c0 9-8 15-18 15s-18-6-18-15z', 'M14 18c6 3 30 3 36 0', 'M30 30c1 1 3 1 4 0'],
};

/** A small single-stroke sketch with a line or two under it. */
export function emptyState(kind, title, sub) {
  return h('div.blank',
    svg('0 0 64 48', 'sketch', SKETCH[kind] || SKETCH.stub),
    h('div.bt', title),
    sub ? h('div.bs', sub) : null);
}

// ---------- placeholders while games load ----------

/** Quiet silhouettes the shape of a game card, with one slow pass of light. */
export function skeleton(n = 3) {
  const row = () => h('div.skrow', h('i.skl.logo'), h('i.skl.name'), h('i.skl.tile'), h('i.skl.tile'), h('i.skl.tile'));
  return h('div', { 'aria-label': 'Loading games', role: 'status' },
    Array.from({ length: n }, () => h('div.card.skel', h('i.skl.meta'), row(), row())));
}
