// Play: Plinko and 1v1s with Ram.
import { h, icon } from './dom.js';
import { S, changed, db, liveWallet, toast } from './state.js';
import { ROWS, MULTS, MAX_BALLS, STAKES, drop } from '../core/plinko.js';
import { maxStake } from '../core/wallet.js';
import { T, signedT, hours } from './format.js';
import { info, note } from './tips.js';
import { soundPill, pegHit, paintRings, trail, landed } from './plinkofx.js';
import { reduced } from './fx.js';

// ---------- Plinko ----------
const P = { canvas: null, ctx: null, balls: [], flashes: new Map(), hits: [], stake: 10, raf: 0, w: 0, hgt: 0, slotEls: [], low: false };

// Slow-mo for a ball headed to an edge slot (6x or 16x): its last two rows play at about
// a third of the speed while the board leans in, then everything snaps back on landing.
// About a third of a second longer in all. Only the picture slows: the slot was decided
// (and saved) when the ball was dropped.
const SLOW_ROWS = 2, SLOW_RATE = 0.36;

/** How many rows a ball has fallen by now, slow-mo included. */
function rowsIn(b, now) {
  const t = (now - b.t0) / b.step;
  const s = ROWS - SLOW_ROWS;
  return b.slow && t > s ? s + (t - s) * SLOW_RATE : t;
}

/** How much of a ball's result the balance hides while it's still falling. */
function hide(b, v) { S.hidden = (S.hidden || 0) + v - (b.h || 0); b.h = v; changed('me'); }

function slotClass(m) {
  if (m >= 16) return 'hot edge';
  if (m >= 3) return 'hot';
  return m < 1 ? 'low' : '';
}

function geom() {
  const W = P.w, H = P.hgt;
  const dx = W / (ROWS + 2);
  const top = dx * 0.9;
  const dy = (H - top - dx * 0.6) / ROWS;
  return { W, H, dx, dy, top, cx: W / 2 };
}

function size() {
  if (!P.canvas || P.canvas.classList.contains('zoom')) return; // a zoomed board measures big
  const r = P.canvas.getBoundingClientRect();
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  P.w = r.width; P.hgt = r.height;
  P.canvas.width = Math.round(r.width * dpr); P.canvas.height = Math.round(r.height * dpr);
  P.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/** Lean the board in toward the slot a ball is headed for. */
function zoomTo(b) {
  if (!P.canvas || !P.w) return;
  const { dx, cx } = geom();
  const k = b.path.reduce((s, x) => s + x, 0);
  P.canvas.style.transformOrigin = `${((cx + (k - ROWS / 2) * dx) / P.w * 100).toFixed(1)}% 88%`;
  P.canvas.classList.add('zoom');
}

function unzoom() {
  if (P.balls.some((b) => b.zoomed && !b.landed)) return;
  P.canvas?.classList.remove('zoom');
}

/** Pegs raised off the board: a soft shadow under each, a faint light on top. A peg a ball
 *  just touched dips a pixel and flashes a thin cyan rim. Three fills for the whole board. */
function pegs(ctx, now, { dx, dy, top, cx }) {
  const pr = Math.max(2, dx * 0.09);
  const off = Math.max(1, pr * 0.5);
  const still = reduced();
  const shade = new Path2D(), body = new Path2D(), light = new Path2D(), hits = [];
  for (let i = 0; i < ROWS; i++) {
    for (let j = 0; j < i + 3; j++) {
      const x = cx + (j - (i + 2) / 2) * dx;
      const f = P.flashes.get(`${i}:${j}`);
      const age = f ? now - f : Infinity;
      const y = top + i * dy + (!still && age < 90 ? 1 : 0);
      shade.moveTo(x + off * 0.4 + pr * 1.1, y + off); shade.arc(x + off * 0.4, y + off, pr * 1.1, 0, Math.PI * 2);
      body.moveTo(x + pr, y); body.arc(x, y, pr, 0, Math.PI * 2);
      light.moveTo(x - pr * 0.3 + pr * 0.42, y - pr * 0.35); light.arc(x - pr * 0.3, y - pr * 0.35, pr * 0.42, 0, Math.PI * 2);
      if (age < 160) hits.push([x, y, age]);
      else if (f) P.flashes.delete(`${i}:${j}`);
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fill(shade);
  ctx.fillStyle = '#3b4250'; ctx.fill(body);
  ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fill(light);
  ctx.lineWidth = 1.5;
  for (const [x, y, age] of hits) {
    ctx.strokeStyle = `rgba(0,229,255,${(0.9 * (1 - age / 160)).toFixed(2)})`;
    ctx.beginPath(); ctx.arc(x, y, pr + 1.2, 0, Math.PI * 2); ctx.stroke();
  }
}

function draw(now) {
  const ctx = P.ctx;
  for (const b of P.balls) if (!b.landed && !b.failed && rowsIn(b, now) >= ROWS) land(b);
  if (!ctx || !P.w) { // nothing to paint on: keep time so balls still land
    P.balls = P.balls.filter((b) => !b.gone);
    next();
    return;
  }
  const g = geom();
  const { W, H, dx, dy, top, cx } = g;
  ctx.clearRect(0, 0, W, H);
  pegs(ctx, now, g);
  paintRings(ctx, dx, now);
  const br = Math.max(4, dx * 0.2);
  P.balls = P.balls.filter((b) => !b.gone);
  for (const b of P.balls) {
    const t = rowsIn(b, now);
    const i = Math.min(Math.floor(t), ROWS);
    const k = b.path.slice(0, i).reduce((s, x) => s + x, 0);
    let x, y;
    if (i >= ROWS) {
      x = cx + (k - ROWS / 2) * dx; y = top + (ROWS - 0.5) * dy + dy * 0.6;
      if (!b.landed && !b.failed) land(b);
    } else {
      if (b.slow && !b.zoomed && t >= ROWS - SLOW_ROWS) { b.zoomed = true; zoomTo(b); }
      const f = t - i;
      const x0 = cx + (k - i / 2) * dx;
      const x1 = x0 + (b.path[i] ? dx / 2 : -dx / 2);
      const y0 = top + (i - 1) * dy + dy * 0.55, y1 = y0 + dy;
      x = x0 + (x1 - x0) * f;
      y = y0 + (y1 - y0) * f * f - Math.sin(f * Math.PI) * dy * 0.25;
      if (f > 0.45 && !b.hit[i]) {
        b.hit[i] = 1;
        P.flashes.set(`${i}:${k + 1}`, now); // the peg straight under the ball
        pegHit(i, k + 1, cx + (k + 1 - (i + 2) / 2) * dx, top + i * dy, now);
      }
    }
    trail(ctx, b, x, y, br);
    // A cyan ball with a soft shadow under it, no glow.
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.beginPath(); ctx.arc(x + br * 0.15, y + br * 0.45, br, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5ff0ff';
    ctx.beginPath(); ctx.arc(x, y, br, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.arc(x - br * 0.32, y - br * 0.34, br * 0.34, 0, Math.PI * 2); ctx.fill();
  }
  next();
}

/** One animation loop at most, however often the board is redrawn. */
function next() {
  if (P.raf) cancelAnimationFrame(P.raf);
  P.raf = P.balls.length ? requestAnimationFrame(draw) : 0;
}

function kick() { if (!P.raf) P.raf = requestAnimationFrame(draw); }

function land(b) {
  b.landed = true;
  setTimeout(() => { b.gone = true; }, 250);
  if (b.zoomed) unzoom();
  const el = P.slotEls[b.res.slot];
  if (el) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 180); }
  hide(b, b.saved ? 0 : b.stake);
  P.hits.unshift({ m: b.res.mult, kind: b.res.kind, near: b.res.nearMiss });
  P.hits = P.hits.slice(0, 12);
  landed(b, el);
  breather();
  changed('plinko');
}

/** Once the balance first dips under zero, one quiet word. Said again only after it climbs back. */
function breather() {
  const w = liveWallet();
  if (!w) return;
  if (w.b >= 0) { P.low = false; return; }
  if (P.low) return;
  P.low = true;
  toast(`Down to ${signedT(Math.round(w.b))}. Take a breather.`, null, 3600, 'calm');
}

function dropBall() {
  const w = liveWallet();
  const stake = P.stake;
  if (P.balls.filter((b) => !b.landed).length >= MAX_BALLS) return;
  if (!w || stake > maxStake(w)) { toast('Not enough balance for that drop.'); return; }
  const res = drop(stake);
  const b = { path: res.path, res, stake, t0: performance.now(), step: 95, hit: {}, h: 0, slow: res.mult >= 6 && !reduced() };
  P.balls.push(b);
  hide(b, stake); // the stake leaves right away
  // Save the result now, so closing the app mid-drop changes nothing. The balance shows it on landing.
  db().plinko(stake, res.payout)
    .then(() => { b.saved = true; hide(b, b.landed ? 0 : res.payout); })
    .catch(() => { b.failed = b.gone = true; hide(b, 0); if (b.zoomed) unzoom(); toast('That drop did not go through. Check your connection.'); });
  kick();
}

function hitChip(x) {
  const cls = x.m >= 3 ? 'h' : x.kind === 'ldw' || x.kind === 'win' ? 'w' : '';
  return h('span.hit.num', { class: cls }, `${x.m}x`);
}

function plinkoCard() {
  if (!P.canvas) {
    P.canvas = h('canvas.board');
    P.ctx = P.canvas.getContext?.('2d') || null;
    globalThis.addEventListener?.('resize', () => { size(); kick(); });
  }
  P.slotEls = MULTS.map((m) => h('div.slot', { class: slotClass(m) }, `${m}x`));
  const last = P.hits[0];
  const st = S.me?.stats || {};
  const net = (st.plinkoReturned || 0) - (st.plinkoStaked || 0);
  const best = Math.max(0, ...P.hits.map((x) => x.m));
  const node = h('div.card.plinko',
    h('div.pstats',
      h('div', h('div.k', 'Drops'), h('div.v.num', String(st.drops || 0))),
      h('div', h('div.k', 'Net'), h('div.v.num', { class: net >= 0 ? 'pos' : 'neg' }, signedT(net))),
      h('div', h('div.k', 'Top hit'), h('div.v.num', best ? `${best}x` : '–'))),
    h('div.bwrap', P.canvas),
    h('div.slots', P.slotEls),
    h('div.row',
      h('div.hits.sp', P.hits.map(hitChip)),
      last?.kind === 'ldw' ? info('ldw') : last?.near ? info('sixNext') : null),
    note(last?.kind === 'ldw' ? 'ldw' : 'sixNext'),
    h('div.tray',
      h('div.kick', 'Per drop'),
      h('div.chips', STAKES.map((s) => h(`button.chipb${P.stake === s ? '.on' : ''}`, { onclick: () => { P.stake = s; changed('plinko'); } }, `${s} T`, h('span.t', hours(s))))),
      h('button.btn', { onclick: dropBall }, `Drop · ${T(P.stake)}`)));
  queueMicrotask(() => { size(); draw(performance.now()); });  // draw() keeps a single loop via next()
  return node;
}

// ---------- 1v1s ----------
const D = { stake: 50, kind: 'clash', label: '' };

function otherName(d) {
  if (!d) return S.friend?.name || 'Ram';
  const me = S.uid;
  if (d.by?.uid !== me) return d.by?.name || 'Ram';
  return d.to?.name || (S.role === 'host' ? (S.friend?.name || 'your friend') : 'Ram');
}

function duelRow(d) {
  const me = S.uid;
  const mine = d.by.uid === me;
  const other = d.by.uid === me ? d.to?.uid : d.by.uid;
  const name = otherName(d);
  const title = d.kind === 'prop' ? d.label : 'Clash Royale 1v1';
  let body;
  if (d.status === 'open') {
    body = mine
      ? h('div.row', h('span.muted.sp', `Waiting for ${name} to accept.`), h('button.btn.sm.ghost', { onclick: () => db().cancelDuel(d.id).catch(() => toast(`${name} already took it.`)) }, 'Cancel'))
      : h('div.row', h('span.muted.sp', `${name} put up ${T(d.stake)}.`),
        h('button.btn.sm.ghost', { onclick: () => db().declineDuel(d.id).catch(() => toast('That one is gone already.')) }, 'Pass'),
        h('button.btn.sm', { onclick: () => db().acceptDuel(d.id).catch(() => toast('Not enough balance to match that.')) }, 'Accept'));
  } else if (d.status === 'live') {
    body = d.claims?.[me]
      ? h('div.muted', `You said ${d.claims[me] === me ? 'you' : name} won. Waiting for ${name}.`)
      : h('div.row', h('span.muted.sp', 'Who won?'),
        h('button.btn.sm.ghost', { onclick: () => db().claimDuel(d.id, other) }, name),
        h('button.btn.sm', { onclick: () => db().claimDuel(d.id, me) }, 'Me'));
  } else if (d.status === 'done') {
    body = h('div', { class: d.winner === me ? 'pos' : 'muted' }, d.winner === me ? `You won ${T(d.stake * 2)}.` : `${name} took this one.`);
  } else if (d.status === 'void') {
    body = h('div.muted', 'You each picked a different winner, so both stakes came back.');
  } else {
    body = h('div.muted', d.status === 'declined' ? `${name} passed. Your stake came back.` : 'Canceled. Your stake came back.');
  }
  return h('div', { style: { padding: '10px 0', borderTop: '1px solid var(--line)' } },
    h('div.row', h('b.sp', title), h('span.num.muted', `${T(d.stake)} each`)), body);
}

function duelsCard() {
  const live = S.duels.filter((d) => ['open', 'live'].includes(d.status));
  const past = S.duels.filter((d) => !['open', 'live'].includes(d.status)).slice(0, 5);
  const name = otherName(null);
  return h('div.card',
    h('div.row', h('b', `1v1 with ${name}`), h('div.sp'), h('span.dim', { style: { fontSize: '12px' } }, 'No house cut')),
    h('div.tabs', { style: { marginTop: '10px' } },
      h(`button${D.kind === 'clash' ? '.on' : ''}`, { onclick: () => { D.kind = 'clash'; changed('ui'); } }, 'Clash Royale'),
      h(`button${D.kind === 'prop' ? '.on' : ''}`, { onclick: () => { D.kind = 'prop'; changed('ui'); } }, 'Real-life prop')),
    D.kind === 'prop' ? h('input.field', { id: 'proplabel', placeholder: 'e.g. Gym 3 times this week', value: D.label, oninput: (e) => { D.label = e.target.value; } }) : null,
    h('div.chips', { style: { margin: '8px 0' } }, [25, 50, 100, 250].map((s) => h(`button.chipb${D.stake === s ? '.on' : ''}`, { onclick: () => { D.stake = s; changed('ui'); } }, `${s} T`))),
    h('button.btn.ghost', {
      onclick: () => {
        if (D.kind === 'prop' && !D.label.trim()) { toast('Write the prop first.'); return; }
        const w = liveWallet();
        if (!w || D.stake > maxStake(w)) { toast('Not enough balance.'); return; }
        db().createDuel({ stake: D.stake, kind: D.kind, label: D.kind === 'prop' ? D.label.trim() : 'Clash Royale 1v1' })
          .then(() => { D.label = ''; toast(`Challenge sent to ${name}.`); }).catch(() => toast('Could not send it. Try again.'));
      },
    }, `Challenge ${name} · ${T(D.stake)}`),
    h('div.dim', { style: { fontSize: '12px', margin: '8px 0 2px' } }, 'Play as a friendly battle in Clash Royale, then both tap who won. If you disagree, both stakes come back.'),
    live.map(duelRow), past.map(duelRow));
}

export function playView() {
  return h('div', h('div.sec', h('span', h('span.ic', icon('play')), 'Plinko'), soundPill()), plinkoCard(), h('div.sec', h('span', '1v1')), duelsCard());
}

export function plinkoBusy() { return P.balls.some((b) => !b.landed); }
