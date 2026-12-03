// Play: Plinko and 1v1s with Ram.
import { h, icon } from './dom.js';
import { S, changed, db, liveWallet, toast, showsBalance } from './state.js';
import { ROWS, MULTS, MAX_BALLS, STAKES, drop } from '../core/plinko.js';
import { maxStake } from '../core/wallet.js';
import { T, signedT, hours } from './format.js';
import { info, note } from './tips.js';
import { soundPill, pegHit, pegTick, landSound, paintRings, trail, landed } from './plinkofx.js';
import { GAMES, casinoView } from './casino.js';
import { mount as mountPlinko } from './plktable.js';
import { settle as winMoment } from './wins.js';
import { lobbyView, lobbyHead, gameStrip, takeEntering } from './lobby.js';
import { growFrom } from './vfx.js';

// ---------- Plinko ----------
const P = { canvas: null, ctx: null, balls: [], flashes: new Map(), hits: [], stake: 10, raf: 0, w: 0, hgt: 0, slotEls: [] };

/** How much of a ball's result the balance hides while it's still falling. */
function hide(b, v) { S.hidden = (S.hidden || 0) + v - (b.h || 0); b.h = v; changed('me'); }

function slotColor(m) {
  if (m >= 16) return '#ffc845';
  if (m >= 6) return '#ffb547';
  if (m >= 3) return '#b8ff2c';
  if (m > 1) return '#3f5a14';
  return 'rgba(255,255,255,0.07)';
}

function geom() {
  const W = P.w, H = P.hgt;
  const dx = W / (ROWS + 2);
  const top = dx * 0.9;
  const dy = (H - top - dx * 0.6) / ROWS;
  return { W, H, dx, dy, top, cx: W / 2 };
}

function size() {
  if (!P.canvas) return;
  const r = P.canvas.getBoundingClientRect();
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  P.w = r.width; P.hgt = r.height;
  P.canvas.width = Math.round(r.width * dpr); P.canvas.height = Math.round(r.height * dpr);
  P.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function draw(now) {
  const ctx = P.ctx;
  for (const b of P.balls) if (!b.landed && !b.failed && (now - b.t0) / b.step >= ROWS) land(b);
  if (!ctx || !P.w) { // nothing to paint on: keep time so balls still land
    P.balls = P.balls.filter((b) => !b.gone);
    next();
    return;
  }
  const { W, H, dx, dy, top, cx } = geom();
  ctx.clearRect(0, 0, W, H);
  const pr = Math.max(2, dx * 0.09);
  for (let i = 0; i < ROWS; i++) {
    for (let j = 0; j < i + 3; j++) {
      const x = cx + (j - (i + 2) / 2) * dx, y = top + i * dy;
      const f = P.flashes.get(`${i}:${j}`);
      const lit = f && now - f < 160;
      ctx.fillStyle = lit ? '#b8ff2c' : '#3a4556';
      ctx.beginPath(); ctx.arc(x, y, lit ? pr * 1.5 : pr, 0, Math.PI * 2); ctx.fill();
    }
  }
  paintRings(ctx, dx, now);
  const br = Math.max(4, dx * 0.2);
  P.balls = P.balls.filter((b) => !b.gone);
  for (const b of P.balls) {
    const t = (now - b.t0) / b.step;
    const i = Math.min(Math.floor(t), ROWS);
    const k = b.path.slice(0, i).reduce((s, x) => s + x, 0);
    let x, y;
    if (i >= ROWS) {
      x = cx + (k - ROWS / 2) * dx; y = top + (ROWS - 0.5) * dy + dy * 0.6;
      if (!b.landed && !b.failed) land(b);
    } else {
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
    ctx.shadowColor = '#b8ff2c'; ctx.shadowBlur = 10; ctx.fillStyle = '#f4ffe0';
    ctx.beginPath(); ctx.arc(x, y, br, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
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
  const el = P.slotEls[b.res.slot];
  if (el) { el.classList.add('flash'); el.style.outline = '2px solid #f4f7fb'; setTimeout(() => { el.classList.remove('flash'); el.style.outline = 'none'; }, 380); }
  if (navigator.vibrate) navigator.vibrate(b.res.kind === 'big' ? [20, 40, 20] : 10);
  hide(b, b.saved ? 0 : b.stake);
  P.hits.unshift({ m: b.res.mult, kind: b.res.kind, near: b.res.nearMiss });
  P.hits = P.hits.slice(0, 12);
  landed(b, el);
  changed('plinko');
}

function dropBall() {
  const w = liveWallet();
  const stake = P.stake;
  if (P.balls.filter((b) => !b.landed).length >= MAX_BALLS) return;
  if (!w || stake > maxStake(w)) { toast('Not enough balance for that drop.'); return; }
  const res = drop(stake);
  const b = { path: res.path, res, stake, t0: performance.now(), step: 95, hit: {}, h: 0 };
  P.balls.push(b);
  hide(b, stake); // the stake leaves right away
  // Save the result now, so closing the app mid-drop changes nothing. The balance shows it on landing.
  db().plinko(stake, res.payout)
    .then(() => { b.saved = true; hide(b, b.landed ? 0 : res.payout); })
    .catch(() => { b.failed = b.gone = true; hide(b, 0); toast('That drop did not go through. Check your connection.'); });
  kick();
}

/** The first Plinko board, kept as a fallback if Gemini's board can't be built. */
function plainPlinko() {
  if (!P.canvas) {
    P.canvas = h('canvas.board');
    P.ctx = P.canvas.getContext?.('2d') || null;
    globalThis.addEventListener?.('resize', () => { size(); kick(); });
  }
  P.slotEls = MULTS.map((m) => h('div.slot', { class: m >= 3 ? 'hot' : '', style: { background: slotColor(m), color: m >= 3 ? '#0a1002' : m > 1 ? '#e6ffb8' : '#8b97ab' } }, `${m}x`));
  const last = P.hits[0];
  const st = S.me?.stats || {};
  const net = (st.plinkoReturned || 0) - (st.plinkoStaked || 0);
  const best = Math.max(0, ...P.hits.map((x) => x.m));
  const node = h('div.card.plinko',
    h('div.pstats',
      h('div', h('div.k', 'Drops'), h('div.v.num', String(st.drops || 0))),
      h('div', h('div.k', 'Net'), h('div.v.num', { class: net >= 0 ? 'pos' : 'neg' }, signedT(net))),
      h('div', h('div.k', 'Best now'), h('div.v.num.gold', best ? `${best}x` : '–'))),
    P.canvas,
    h('div.slots', P.slotEls),
    h('div.row', { style: { marginTop: '8px' } },
      h('div.hits.sp', P.hits.map((x) => h('span.hit', { style: { background: x.m >= 3 ? slotColor(x.m) : x.kind === 'ldw' || x.kind === 'win' ? 'rgba(184,255,44,0.12)' : 'var(--s2)', color: x.m >= 3 ? '#0a1002' : x.kind === 'ldw' || x.kind === 'win' ? 'var(--volt)' : 'var(--tx3)' } }, `${x.m}x`))),
      last?.kind === 'ldw' ? info('ldw') : last?.near ? info('sixNext') : null),
    note(last?.kind === 'ldw' ? 'ldw' : 'sixNext'),
    h('div.chips', { style: { margin: '6px 0 10px' } }, STAKES.map((s) => h(`button.chipb${P.stake === s ? '.on' : ''}`, { onclick: () => { P.stake = s; changed('plinko'); } }, `${s} T`, h('span.t', hours(s))))),
    h('button.btn', { onclick: dropBall }, `Drop · ${T(P.stake)}`));
  queueMicrotask(() => { size(); draw(performance.now()); });  // draw() keeps a single loop via next()
  return node;
}

// ---------- Gemini's board (plktable.js), driven by drop() and the wallet ----------
let pui = null, phost = null, pstatsBox = null, ptipBox = null;
showsBalance((b) => pui?.setBalance(b)); // the header's tick keeps the board's balance in step
const T2 = (x) => `${(Math.round(x * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })} T`;

function plkStats() {
  const st = S.me?.stats || {};
  const net = (st.plinkoReturned || 0) - (st.plinkoStaked || 0);
  const best = Math.max(0, ...P.hits.map((x) => x.m));
  return h('div.pstats',
    h('div', h('div.k', 'Drops'), h('div.v.num', String(st.drops || 0))),
    h('div', h('div.k', 'Net'), h('div.v.num', { class: net >= 0 ? 'pos' : 'neg' }, signedT(net))),
    h('div', h('div.k', 'Best now'), h('div.v.num.gold', best ? `${best}x` : '–')));
}

function plkTips() {
  const last = P.hits[0];
  const key = last?.kind === 'ldw' ? 'ldw' : last?.near ? 'sixNext' : null;
  if (!key) return [];
  return [h('div.row.plktip', h('span.dim', key === 'ldw' ? `${last.m}x lit up, but paid back less than the ball cost.` : '6x sits right next to 16x.'), info(key)), note(key)].filter(Boolean);
}

const inAir = () => P.balls.filter((b) => !b.landed).length;

function plkControls() {
  if (!pui) return;
  const w = liveWallet();
  if (w) pui.setBalance(Math.round(w.b * 10) / 10);
  pui.setStakeMax(w ? maxStake(w) : 0);
  pui.setActions({ drop: inAir() < MAX_BALLS, stake: true });
}

function plkLand(b) {
  if (b.landed) return;
  b.landed = true;
  P.balls = P.balls.filter((x) => x !== b);
  if (b.failed) { pui?.showMessage("That drop didn't go through.", 'warn'); plkControls(); return; }
  hide(b, b.saved ? 0 : b.stake);
  const { slot, kind, mult, payout, nearMiss } = b.res;
  if (pui) {
    pui.flashSlot(slot, kind);
    if (nearMiss) pui.showNearMiss(slot);
    const net = Math.round((payout - b.stake) * 100) / 100;
    if (net > 0) pui.showWin(net, `${mult}x · ${T2(payout)} back`);
    else pui.showLoss(`${mult}x · ${T2(payout)} back`);
  }
  if (navigator.vibrate) navigator.vibrate(kind === 'big' ? [20, 40, 20] : 10);
  landSound(kind);
  winMoment({ stake: b.stake, payout });
  P.hits.unshift({ m: mult, kind, near: nearMiss });
  P.hits = P.hits.slice(0, 12);
  pui?.setHistory(P.hits.map((x) => x.m));
  changed('plinko');
}

function plkDrop() {
  const w = liveWallet();
  const stake = P.stake;
  if (inAir() >= MAX_BALLS) return;
  if (!w || stake > maxStake(w)) { pui.showMessage('Not enough balance for that drop.', 'warn'); return; }
  const res = drop(stake);
  const b = { path: res.path, res, stake, h: 0 };
  P.balls.push(b);
  hide(b, stake); // the stake leaves right away
  // Save the result now, so closing the app mid-drop changes nothing. The balance shows it on landing.
  db().plinko(stake, res.payout)
    .then(() => { b.saved = true; hide(b, b.landed ? 0 : res.payout); })
    .catch(() => { b.failed = true; hide(b, 0); toast('That drop did not go through. Check your connection.'); });
  plkControls();
  pui.dropBall(res.path).then(() => plkLand(b), () => plkLand(b));
}

function plinkoTable() {
  if (!phost) {
    pstatsBox = h('div');
    const box = h('div');
    ptipBox = h('div');
    phost = h('div.card.plinko.plkm', pstatsBox, box, ptipBox);
    pui = mountPlinko(box, {
      onDrop: plkDrop,
      onStake: (v) => { if (!STAKES.includes(v)) return; P.stake = v; pui.setStake(v); plkControls(); },
    }, { currency: 'T', stakes: STAKES, initialStake: P.stake, stakeHint: (s) => hours(s), onPeg: pegTick });
    pui.setHistory(P.hits.map((x) => x.m));
  }
  // The saved drop reaches the stats before its ball lands, so hold them until every ball is down.
  if (!inAir() || !pstatsBox.firstChild) pstatsBox.replaceChildren(plkStats());
  ptipBox.replaceChildren(...plkTips());
  // After the redraw has put the board back on the page.
  Promise.resolve().then(plkControls);
  return phost;
}

function plinkoCard() {
  try { return plinkoTable(); } catch (e) {
    console.error(e);
    try { pui?.destroy(); } catch { /* already gone */ }
    pui = null; phost = null;
    return plainPlinko();
  }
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
  const game = GAMES.some(([k]) => k === S.ui.game) ? S.ui.game : 'lobby';
  if (game === 'lobby') return h('div', lobbyHead(), lobbyView(), h('div.sec', h('span', '1v1')), duelsCard());
  const name = GAMES.find(([k]) => k === game)[1];
  const enter = takeEntering();
  const view = h(`div.gview${enter ? '.genter' : ''}`, game === 'plinko' ? plinkoCard() : casinoView(game));
  if (enter) growFrom(view);
  return h('div',
    gameStrip(game),
    h('div.sec', h('span', h('span.ic', icon('play')), name), game === 'plinko' ? soundPill() : null),
    view,
    h('div.sec', h('span', '1v1')), duelsCard());
}

export function plinkoBusy() { return P.balls.some((b) => !b.landed); }
