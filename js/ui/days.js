// "Your day" and the other player's day: a small graph of the last few days, one
// column a day with today on the right, and each day's gain or loss under it.
import { h } from './dom.js';
import { S, tz, liveWallet } from './state.js';
import { accrue, newWallet } from '../core/wallet.js';
import { startOfLocalDay, localParts, HOUR, DAY } from '../core/time.js';
import { n0, T1, clock } from './format.js';
import { scrub, nearest, muted, sep, val } from './scrub.js';

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAYS = 5;

function clean(pts) {
  return (pts || []).filter((e) => e && Number.isFinite(e.ts) && Number.isFinite(e.b)).sort((a, b) => a.ts - b.ts);
}

/** Balance at time t from ledger points (each holds the balance right after it). */
export function balanceAt(pts, createdAt, t, z) {
  if (!(t >= createdAt)) return null;
  let p = null;
  for (const e of pts) { if (e.ts <= t) p = e; else break; }
  const w = p ? { ...newWallet(p.ts), b: p.b } : newWallet(createdAt);
  return accrue(w, t, z).b;
}

/** The numbers behind one player's card. src: { name, tz, createdAt, wallet, pts }. */
export function summary(src, now = Date.now(), days = DAYS, nowB = null) {
  if (!src?.wallet || !Number.isFinite(src.createdAt)) return null;
  const z = src.tz || tz();
  const pts = clean([...(src.pts || []), { ts: src.wallet.t, b: src.wallet.b }]).filter((e) => e.ts <= now);
  const starts = [startOfLocalDay(now, z)];
  while (starts.length < days) starts.unshift(startOfLocalDay(starts[0] - 12 * HOUR, z));
  const cols = starts.map((s, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : now;
    const len = i + 1 < starts.length ? starts[i + 1] - s : (startOfLocalDay(s + 36 * HOUR, z) - s) || DAY;
    const a = Math.max(s, src.createdAt);
    const b0 = end > src.createdAt ? balanceAt(pts, src.createdAt, a, z) : null;
    const b1 = end > src.createdAt ? (i === starts.length - 1 && nowB != null ? nowB : balanceAt(pts, src.createdAt, end, z)) : null;
    // About 24 samples a day, plus every ledger point, so a bet shows as a step.
    const ts = [];
    if (b0 != null) {
      for (let k = 0; k <= 24; k++) { const t = a + ((end - a) * k) / 24; ts.push(t); }
      for (const e of pts) if (e.ts > a && e.ts < end) ts.push(e.ts - 1, e.ts);
    }
    ts.sort((x, y) => x - y);
    const line = ts.map((t) => ({ t, b: t >= end && nowB != null && i === starts.length - 1 ? nowB : balanceAt(pts, src.createdAt, t, z) }))
      .filter((p) => p.b != null);
    const p = localParts(s + 12 * HOUR, z);
    return { start: s, end, len, label: i === starts.length - 1 ? 'Today' : WD[p.wd], net: b0 != null && b1 != null ? b1 - b0 : null, line };
  });
  const nowBal = nowB ?? accrue(src.wallet, now, z).b;
  return { name: src.name, cols, now: nowBal, today: cols[cols.length - 1].net };
}

let gid = 0;
/** The graph as SVG, drawn at its real width once it's on the page. */
export function spark(sum, { animate = false, height = 74, color = '#b8ff2c', onCol } = {}) {
  const box = h('div.spark', { style: { height: `${height}px` } });
  let drawn = null; // where each point landed, for reading the graph by touch
  const draw = () => {
    const W = Math.round(box.clientWidth) || 320, H = height;
    const n = sum.cols.length, cw = W / n;
    const all = sum.cols.flatMap((c) => c.line.map((p) => p.b));
    if (!all.length) { box.innerHTML = ''; return; }
    let lo = Math.min(...all), hi = Math.max(...all);
    const span = Math.max(30, hi - lo);
    lo -= span * 0.14; hi += span * 0.14;
    if (hi - lo < 40) { const m = (hi + lo) / 2; lo = m - 20; hi = m + 20; }
    const y = (b) => (4 + (H - 10) * (1 - (b - lo) / (hi - lo))).toFixed(1);
    const pts = [];
    const marks = [];
    sum.cols.forEach((c, i) => {
      for (const p of c.line) {
        const px = i * cw + (cw * (p.t - c.start)) / c.len;
        pts.push([px.toFixed(1), y(p.b)]);
        marks.push({ x: px, y: Number(y(p.b)), t: p.t, b: p.b, col: i, label: c.label });
      }
    });
    drawn = { W, marks };
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join('');
    const last = pts[pts.length - 1];
    const col = color;
    const id = `sg${++gid}`;
    const seps = sum.cols.slice(1).map((_, i) => `<line x1="${((i + 1) * cw).toFixed(1)}" x2="${((i + 1) * cw).toFixed(1)}" y1="0" y2="${H}" class="sep"/>`).join('');
    const todayX = ((n - 1) * cw).toFixed(1);
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`
      + `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".3"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>`
      + `<rect x="${todayX}" y="0" width="${cw.toFixed(1)}" height="${H}" class="todaybg"/>${seps}`
      + `<path d="${d}L${last[0]} ${H}L${pts[0][0]} ${H}Z" fill="url(#${id})" class="area${animate ? ' anim' : ''}"/>`
      + `<path d="${d}" pathLength="1" fill="none" stroke="${col}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" class="ln${animate ? ' anim' : ''}"/>`
      + `<circle cx="${last[0]}" cy="${last[1]}" r="3.8" fill="${col}" style="filter:drop-shadow(0 0 5px ${col})" class="end${animate ? ' anim' : ''}"/>`
      + `<circle cx="${last[0]}" cy="${last[1]}" r="3.6" fill="none" stroke="${col}" class="ping"/></svg>`;
  };
  queueMicrotask(draw);
  // Slide a finger along the graph to read the balance at any moment.
  scrub(box, (px, width) => {
    if (!drawn?.marks.length) return null;
    const k = drawn.W / (width || drawn.W);
    const p = nearest(drawn.marks, px * k);
    return { x: p.x / k, dots: [{ y: p.y, color }], col: p.col, tip: [muted(`${p.label} ${clock(p.t, tz())}`), sep(), val(T1(p.b), color)] };
  }, { onCol, tipTop: -30 });
  return box;
}

const fmtNet = (x) => (x == null ? '–' : `${x >= 0.5 ? '+' : x <= -0.5 ? '−' : ''}${n0(Math.abs(x))}`);

function nets(sum) {
  return h('div.dnets', { style: { gridTemplateColumns: `repeat(${sum.cols.length}, minmax(0, 1fr))` } },
    sum.cols.map((c, i) => h(`div${i === sum.cols.length - 1 ? '.on' : ''}`,
      h('span.dl', c.label),
      h('span.dv.num', { class: c.net == null ? 'dim' : c.net >= 0.5 ? 'pos' : c.net <= -0.5 ? 'neg' : 'muted' }, fmtNet(c.net)))));
}

/** One player's card. */
export function dayCard({ title, initial, sum, animate, empty, peer = false }) {
  const cls = peer ? 'peer' : '';
  if (!sum) {
    return h('div.card.dcard.empty', { class: cls },
      h('div.dtop', h('span.av', initial || '?'), h('div.sp', h('b', title), h('div.dim.small', empty))));
  }
  const t = sum.today ?? 0;
  const days = nets(sum);
  let lit = -1;
  const onCol = (i) => {
    if (i === lit) return;
    days.children[lit]?.classList.remove('hi');
    days.children[i]?.classList.add('hi');
    lit = i;
  };
  return h('div.card.dcard', { class: cls },
    h('div.dtop',
      h('span.av', initial || '?'),
      h('div.sp', h('b', title), h('div.dim.small.num', `Now ${n0(sum.now)} T`)),
      h('div.dtoday', h('span.num', { class: t >= 0.5 ? 'pos' : t <= -0.5 ? 'neg' : 'muted' }, `${fmtNet(t)} T`), h('span.dim.small', 'today'))),
    spark(sum, { animate, color: peer ? '#00e5ff' : '#b8ff2c', onCol }),
    days);
}

/** Where the other player's numbers come from: their shared card, or the host's own view. */
export function peerSource() {
  const p = S.peer;
  if (p?.wallet) return { name: p.name || 'Friend', tz: p.tz, createdAt: p.createdAt, wallet: p.wallet, pts: (p.pts || []).map((x) => (Array.isArray(x) ? { ts: x[0], b: x[1] } : { ts: x.t, b: x.b })) };
  const f = S.friend;
  if (S.role === 'host' && f?.wallet) return { name: f.name || 'Friend', tz: f.tz, createdAt: f.createdAt, wallet: f.wallet, pts: S.friendLedger || [] };
  return null;
}

export function mySource() {
  const me = S.me;
  if (!me?.wallet) return null;
  return { name: 'You', tz: me.tz, createdAt: me.createdAt, wallet: me.wallet, pts: S.ledger };
}

const seen = new Set();
/** Draw-in animation only the first time a card shows in this visit. */
export function firstTime(key) { if (seen.has(key)) return false; seen.add(key); return true; }

/** The two cards for the Today tab. */
export function daysSection(now = Date.now()) {
  const mine = mySource();
  const me = mine ? summary(mine, now, DAYS, liveWallet()?.b ?? null) : null;
  const ps = peerSource();
  const them = ps ? summary(ps, now) : null;
  const theirName = ps?.name || (S.role === 'host' ? 'Your friend' : 'Ram');
  return h('div',
    h('div.sec', h('span', 'How the days are going'), h('span', `Last ${DAYS} days`)),
    dayCard({ title: 'Your day', initial: (S.me?.name || 'Y')[0].toUpperCase(), sum: me, animate: me && firstTime('me') }),
    dayCard({
      peer: true, title: `${theirName}'s day`, initial: theirName[0].toUpperCase(), sum: them, animate: them && firstTime('peer'),
      empty: S.role === 'host' ? 'Shows up here once your friend signs in.' : `Shows up here once ${theirName} opens the app.`,
    }));
}

/** What gets shared with the other player: name, wallet and the last week of balances. */
export function peerPayload(me, ledger, now = Date.now()) {
  const pts = clean(ledger).filter((e) => e.ts >= now - 7 * DAY);
  // Keep it small: at most 160 points, always the newest.
  const step = Math.max(1, Math.ceil(pts.length / 160));
  // Points as {t, b} maps: Firestore takes no lists inside lists.
  const kept = pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map((e) => ({ t: Math.round(e.ts), b: Math.round(e.b * 100) / 100 }));
  return { name: me.name || 'Player', tz: me.tz || null, createdAt: me.createdAt ?? null, wallet: me.wallet, pts: kept, at: now };
}
