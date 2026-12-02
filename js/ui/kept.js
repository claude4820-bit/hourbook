// Kept it: the real dollars kept by playing a bet here instead (Pocket), and what
// they'd grow to if they were left alone at 10% a year, compounded.
import { h } from './dom.js';
import { S, changed, tz } from './state.js';
import { keptValue, weekly, grow, KEPT_RATE } from '../core/kept.js';
import { info, note } from './tips.js';
import { scrub, muted, sep, val } from './scrub.js';
import { stubDate } from './format.js';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const usdc = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const $ = (x) => usd.format(Math.round(x));
const $c = (x) => usdc.format(x);
const yrs = (n) => `${n} year${n === 1 ? '' : 's'}`;

/** Growth curve as SVG: the money just sitting there (dashed) vs left to grow (lime). */
function curve(base, at, years) {
  const box = h('div.kchart', { style: { height: '150px' } });
  const draw = () => {
    const W = Math.round(box.clientWidth) || 320, H = 150, pad = { l: 4, r: 54, t: 12, b: 20 };
    const n = 60;
    const pts = Array.from({ length: n + 1 }, (_, i) => { const y = (years * i) / n; return [y, at(y)]; });
    const hi = Math.max(base, ...pts.map((p) => p[1])) * 1.08 || 1;
    box.hi = hi; // kept for reading the curve by touch
    const X = (y) => pad.l + ((W - pad.l - pad.r) * y) / years;
    const Y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / hi);
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('');
    const last = pts[pts.length - 1];
    const grid = [0.5, 1].map((k) => `<line class="gl" x1="${pad.l}" x2="${W - pad.r}" y1="${Y(hi * k / 1.08).toFixed(1)}" y2="${Y(hi * k / 1.08).toFixed(1)}"/>`).join('');
    const ticks = [0, Math.round(years / 2), years].map((y) => `<text class="lbl" x="${X(y).toFixed(1)}" y="${H - 4}" text-anchor="${y === 0 ? 'start' : y === years ? 'end' : 'middle'}">${y === 0 ? 'Now' : `${y}y`}</text>`).join('');
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`
      + '<defs><linearGradient id="kg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b8ff2c" stop-opacity=".14"/><stop offset="1" stop-color="#b8ff2c" stop-opacity="0"/></linearGradient></defs>'
      + grid
      + `<path d="${d}L${X(years).toFixed(1)} ${H - pad.b}L${X(0).toFixed(1)} ${H - pad.b}Z" fill="url(#kg)"/>`
      + `<line x1="${X(0)}" x2="${X(years)}" y1="${Y(base).toFixed(1)}" y2="${Y(base).toFixed(1)}" stroke="#636b78" stroke-width="1.5" stroke-dasharray="4 4"/>`
      + `<path d="${d}" fill="none" stroke="#b8ff2c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<circle cx="${X(last[0]).toFixed(1)}" cy="${Y(last[1]).toFixed(1)}" r="4" fill="#b8ff2c"/>`
      + `<text class="lbl" x="${W - pad.r + 8}" y="${(Y(last[1]) + 4).toFixed(1)}" style="fill:#b8ff2c;font:700 14px var(--disp)">${$(last[1])}</text>`
      + `<text class="lbl" x="${W - pad.r + 8}" y="${(Math.min(H - pad.b, Math.max(Y(base) + 4, Y(last[1]) + 18))).toFixed(1)}">${$(base)}</text>`
      + ticks + '</svg>';
  };
  box.redraw = draw;
  queueMicrotask(draw);
  // Slide along the curve to read any year (Gemini's idea).
  scrub(box, (px, W) => {
    if (!box.hi || !(years > 0)) return null;
    const pad = { l: 4, r: 54, t: 12, b: 20 }, H = 150;
    const k = Math.max(0, Math.min(1, (px - pad.l) / Math.max(1, W - pad.l - pad.r)));
    const y = years * k, v = at(y);
    const when = y < 0.15 ? 'Now' : `In ${y < 10 ? y.toFixed(1) : Math.round(y)} yrs`;
    return { x: pad.l + (W - pad.l - pad.r) * k, dots: [{ y: pad.t + (H - pad.t - pad.b) * (1 - v / box.hi), color: '#b8ff2c' }], tip: [muted(when), sep(), val($(v), '#b8ff2c')] };
  });
  return box;
}

// What the money could turn into, in plain things (Gemini's idea). A rough sense of size, not advice.
const TIERS = [
  [50, 'a good dinner out'],
  [150, 'a new pair of sneakers'],
  [400, 'good headphones'],
  [900, 'a weekend trip'],
  [2000, 'a laptop upgrade'],
  [5000, 'a rainy-day cushion'],
  [15000, 'a used car'],
  [50000, 'real breathing room'],
];

/** The biggest thing it covers and the next one up. */
export function milestoneOf(dollars) {
  const d = Math.max(0, Number(dollars) || 0);
  const i = TIERS.findIndex(([cap]) => d < cap); // the next one up, or -1 past the top
  const got = i < 0 ? TIERS[TIERS.length - 1] : i > 0 ? TIERS[i - 1] : null;
  const nxt = i < 0 ? null : TIERS[i];
  const from = got ? got[0] : 0;
  return { got: got?.[1] || null, next: nxt?.[1] || null, at: nxt?.[0] ?? null, pct: nxt ? (d - from) / (nxt[0] - from) : 1 };
}

function milestone() {
  const title = h('span');
  const next = h('span.dim.small.num');
  const bar = h('i');
  const el = h('div.mile', h('div.mtop', title, next), h('div.mbar', bar));
  function update(dollars, years) {
    const m = milestoneOf(dollars);
    el.style.display = dollars >= 10 ? '' : 'none';
    title.replaceChildren(m.got ? `In ${yrs(years)}, enough for ` : 'On its way to ', h('b', m.got || m.next));
    bar.style.transform = `scaleX(${(Math.max(4, Math.min(100, Math.round(m.pct * 100))) / 100).toFixed(2)})`;
    next.textContent = m.at ? `Next at ${$(m.at)}` : '';
  }
  return { el, update };
}

/** One felt-tip tick for every time they kept it, each drawn a little differently. */
function tally(n) {
  const shown = Math.min(n, 12);
  const ticks = Array.from({ length: shown }, (_, i) => {
    const j = ((i * 37) % 7) / 7 - 0.5; // the same small wobble every visit
    const d = `M3 ${(12 + j * 2).toFixed(1)}C6 ${(14 + j).toFixed(1)} 8 17 ${(10 + j).toFixed(1)} 18C${(13 + j).toFixed(1)} 12 17 ${(7 - j).toFixed(1)} ${(23 + j).toFixed(1)} ${(3 + j).toFixed(1)}`;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 26 22'); svg.setAttribute('class', 'tg'); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = `<path d="${d}"/>`;
    return svg;
  });
  return h('div.tally', { 'aria-label': `Kept it ${n} time${n === 1 ? '' : 's'}` }, ticks,
    h('span.more', n > shown ? `${n} in all` : `${n} time${n === 1 ? '' : 's'}`));
}

/** The last few times they kept it, newest first. */
function keptLog(here) {
  const rows = [...here].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 6).map((p) => {
    const bet = p.betId ? S.bets.find((b) => b.id === p.betId) : null;
    return h('div.lr',
      h('div.lk', h('div', h('span', bet?.title || 'Played it here instead'), h('span.ls', `${stubDate(p.at || Date.now(), tz())} · Played it here instead`))),
      h('div.lv.num', `+${$c(Number(p.dollars) || 0)}`));
  });
  return h('div.card.klog', h('div.kick', 'Pocketed'), h('div.ledger', rows));
}

export function keptView() {
  const me = S.me;
  const now = Date.now();
  const here = S.priv.filter((p) => p.kind === 'here');
  const { kept, worth } = keptValue(here, now);
  const wage = Number(me?.settings?.wage) || 15;
  const ui = S.ui;
  ui.keptYears ??= 10;
  ui.keptWeekly ??= 25;
  const years = ui.keptYears;
  const has = kept > 0;

  // The slider and the weekly box redraw their own numbers in place, so dragging stays smooth.
  const at = (y) => (has ? keptValue(here, now, y).worth : weekly(ui.keptWeekly, y).worth);
  const horizonLabel = h('b');
  const horizonVal = h('span.big.num.pos');
  const putIn = h('div.dim.small');
  const planLine = h('div.muted', { style: { fontSize: '14px', marginTop: '6px' } });
  const chartRef = { el: null };
  const proj = h('div.proj');
  const mile = milestone();
  function update() {
    const y = ui.keptYears;
    horizonLabel.textContent = `In ${yrs(y)}`;
    horizonVal.textContent = $(at(y));
    putIn.textContent = has ? `From ${$c(kept)} kept, left alone at ${KEPT_RATE * 100}% a year.` : `From ${$(ui.keptWeekly)} a week, at ${KEPT_RATE * 100}% a year.`;
    const w = weekly(Number(ui.keptWeekly) || 0, y);
    planLine.replaceChildren('Put in ', h('b.num', $(w.put)), ', and it grows to about ', h('b.num.pos', $(w.worth)), ` in ${yrs(y)}.`);
    const fresh = curve(has ? kept : 0, at, y);
    if (chartRef.el) chartRef.el.replaceWith(fresh);
    chartRef.el = fresh;
    proj.replaceChildren(...[1, 5, 10].map((n) => h('div', h('div.y', yrs(n)), h('div.m', $(at(n))))));
    mile.update(at(y), y);
  }
  update();
  const slider = h('input.horizon', {
    type: 'range', min: '1', max: '30', step: '1', value: String(years), 'aria-label': 'Years to grow',
    oninput: (e) => { ui.keptYears = Number(e.target.value); update(); },
  });
  const weeklyInput = h('input.field.num', {
    id: 'kept-weekly', 'data-keep': '1', type: 'number', inputmode: 'decimal', min: '1', value: String(ui.keptWeekly), style: { width: '110px' },
    oninput: (e) => { ui.keptWeekly = Math.max(0, Number(e.target.value) || 0); update(); },
  });


  return h('div',
    h('div.card.kept-hero',
      h('div.row', h('span.kick', 'Off the board, all yours'), info('kept'), h('div.sp'), h('span.dim.small', 'Private')),
      note('kept'),
      h('div.v.num', $c(kept)),
      has
        ? h('div.line', 'The best call is knowing when to pocket it.')
        : h('div.line', 'Nothing pocketed yet. Next time you\'re about to bet real money, turn on "Play it here instead" on the ticket. Those dollars land here.'),
      has ? tally(here.length) : null,
      has ? h('div.grow', 'Worth ', h('b.num', $c(worth)), ` today · about ${Math.round(kept / wage)} hours of work at ${$(wage)}/h`) : null),
    has ? keptLog(here) : null,
    h('div.card',
      h('div.row', horizonLabel, h('div.sp'), horizonVal),
      putIn,
      chartRef.el,
      slider,
      h('div.legend', h('span', h('i', { style: { background: 'var(--volt)' } }), 'Left to grow'), h('span', h('i', { style: { background: 'var(--tx3)' } }), has ? 'Just sitting' : 'Nothing yet')),
      proj,
      mile.el),
    h('div.card',
      h('b', 'What if you put some away each week?'),
      h('div.row', { style: { marginTop: '10px' } }, h('span.muted.sp', 'Dollars a week'), weeklyInput),
      planLine),
    h('div.fine', `${KEPT_RATE * 100}% a year is about what the US stock market has averaged over the long run, before inflation. It's a what-if, not a promise: some years it falls. A dollar kept today is ${$c(grow(1, 10))} in 10 years at that rate.`),
    h('div', { style: { height: '6px' } }),
    h('button.btn.ghost', { onclick: () => { S.ui.tab = 'wallet'; changed('ui'); } }, 'Pin a goal in your Pocket'));
}
