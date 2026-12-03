// Looks only, added on top of the Stadium Glass look: light motes drifting behind the page
// (they slide a little slower than the page when you scroll, which gives it depth), tiles and
// cards that tilt toward the finger while pressed, and a burst of light that flies from where
// you played into the balance when money comes in. Nothing here reads or changes money: the
// app tells payFlight how much the header balance went up, and the header keeps its own number.
// Reduced motion turns every piece of it off.
import { h } from './dom.js';
import { reduced, buzz } from './fx.js';

// ---------- where the finger last came down ----------

let tap = null;
/** The last press on the page: { x, y, at } in viewport pixels, or null. */
export const lastTap = () => tap;

// ---------- motes behind the page ----------

const MOTES = 28;
const FPS = 30;
const TINTS = [[184, 255, 44], [0, 229, 255], [244, 247, 251], [255, 200, 69]];

/** One soft round light per tint, drawn once and stamped many times. */
function sprite(rgb) {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, `rgba(${rgb},1)`);
  grd.addColorStop(0.25, `rgba(${rgb},.55)`);
  grd.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  return c;
}

let sky = null;
/** Start the drifting motes behind everything. Returns the canvas, or null when there's nothing to draw on. */
export function ambient(seed = Math.random) {
  if (sky || reduced() || !globalThis.document || !globalThis.requestAnimationFrame) return null;
  const canvas = h('canvas.motes', { 'aria-hidden': 'true' });
  let ctx = null;
  try { ctx = canvas.getContext('2d'); } catch { /* no canvas here */ }
  if (!ctx) return null;
  const sprites = TINTS.map((t) => sprite(t.join(',')));
  // Each mote: where it starts (0..1 of the screen), how fast it rises, how far it sways,
  // how big, how bright, which tint and how deep it sits (deeper ones scroll less).
  const motes = Array.from({ length: MOTES }, (_, i) => ({
    x: seed(), y: seed(), rise: 0.006 + seed() * 0.012, sway: 6 + seed() * 14, swayT: 7 + seed() * 9,
    r: 2.5 + seed() * 5.5, a: 0.18 + seed() * 0.32, tw: 3 + seed() * 5, ph: seed() * 6.28,
    tint: i % 7 === 0 ? 3 : i % 3, depth: 0.05 + seed() * 0.2,
  }));
  let W = 0, H = 0, dpr = 1, raf = 0, last = 0;
  const size = () => {
    dpr = Math.min(1.5, globalThis.devicePixelRatio || 1);
    W = globalThis.innerWidth || 390; H = globalThis.innerHeight || 800;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const draw = (now) => {
    raf = requestAnimationFrame(draw);
    if (now - last < 1000 / FPS - 2) return;
    last = now;
    const t = now / 1000, scroll = globalThis.scrollY || 0, span = H + 40;
    ctx.clearRect(0, 0, W, H);
    for (const m of motes) {
      const y = (m.y - m.rise * t) * span - scroll * m.depth;
      const yy = ((y % span) + span) % span - 20;
      const x = m.x * W + Math.sin(t * 6.283 / m.swayT + m.ph) * m.sway;
      const a = m.a * (0.55 + 0.45 * Math.sin(t * 6.283 / m.tw + m.ph));
      if (a <= 0.01) continue;
      ctx.globalAlpha = a;
      ctx.drawImage(sprites[m.tint], x - m.r, yy - m.r, m.r * 2, m.r * 2);
    }
    ctx.globalAlpha = 1;
  };
  const run = () => { if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(draw); } };
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };
  size();
  let sizing = 0;
  globalThis.addEventListener?.('resize', () => { clearTimeout(sizing); sizing = setTimeout(size, 150); });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : run()));
  run();
  sky = canvas;
  return canvas;
}

// ---------- tilt toward the finger ----------

// Big glass tiles lean further than cards with prices on them, so a tapped price never moves away.
const TILT = [['.ltile', 9, 4], ['.gotd', 3, 0]];
let held = null;

function lean(el, e, max, shift) {
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const px = Math.max(-0.5, Math.min(0.5, (e.clientX - r.left) / r.width - 0.5));
  const py = Math.max(-0.5, Math.min(0.5, (e.clientY - r.top) / r.height - 0.5));
  el.style.setProperty('--rx', `${(-py * max).toFixed(2)}deg`);
  el.style.setProperty('--ry', `${(px * max).toFixed(2)}deg`);
  el.style.setProperty('--px', `${(-px * shift * 2).toFixed(1)}px`);
  el.style.setProperty('--py', `${(-py * shift * 2).toFixed(1)}px`);
  el.style.setProperty('--hx', `${Math.round(e.clientX - r.left)}px`);
  el.style.setProperty('--hy', `${Math.round(e.clientY - r.top)}px`);
}

function press(e) {
  tap = { x: e.clientX, y: e.clientY, at: Date.now() };
  if (reduced()) return;
  for (const [sel, max, shift] of TILT) {
    const el = e.target?.closest?.(sel);
    if (!el) continue;
    lean(el, e, max, shift);
    el.classList.add('tilt');
    held = { el, max, shift };
    return;
  }
}
function follow(e) { if (held) lean(held.el, e, held.max, held.shift); }
function release() { if (held) { held.el.classList.remove('tilt'); held = null; } }

// ---------- money coming in flies into the balance ----------

const pill = () => document.querySelector('.top .bal');

// A win the player just had: a round that paid more than its stake, a bet that won, a 1v1 won.
// Only then does money coming in fly; a push or part of a stake coming back never does.
let wonAt = 0;
/** A game or bet just paid more than was staked. */
export function markWin(now = Date.now()) { wonAt = now; buzz('win'); }
/** The balance was checked and nothing came in with that win (it was already showing), so let it go. */
export function forgetWin() { wonAt = 0; }

/**
 * Light flies into the header balance from where the player last pressed (or from the middle
 * of the screen), and `onLand` runs as the first of it arrives: the app pops the balance and
 * rolls its number then. Only right after markWin(); otherwise returns false and the app
 * shows the change the plain way.
 */
export function payFlight(gain, onLand, { now = Date.now(), seed = Math.random } = {}) {
  if (!(gain > 0) || reduced() || !globalThis.document || now - wonAt > 8000) return false;
  const to = pill()?.getBoundingClientRect?.();
  if (!to?.width) return false;
  const W = globalThis.innerWidth || 390, H = globalThis.innerHeight || 800;
  const from = tap && now - tap.at < 20e3 ? tap : { x: W / 2, y: H * 0.55 };
  const sx = Math.round(Math.max(16, Math.min(W - 16, from.x))), sy = Math.round(Math.max(16, Math.min(H - 16, from.y)));
  // The header may have scrolled up out of sight: then the light flies to the top edge, under where it sits.
  const ex = to.left + to.width / 2, ey = Math.max(14, to.top + to.height / 2);
  const n = Math.round(Math.max(5, Math.min(16, 4 + Math.log2(gain))));
  const gold = gain >= 100;
  const bits = [];
  for (let i = 0; i < n; i++) {
    const el = h(`span.pfly${gold && i % 2 ? '.gold' : ''}`, { 'aria-hidden': 'true' });
    if (typeof el.animate !== 'function') return false;
    bits.push(el);
  }
  wonAt = 0; // one flight per win
  const ring = h('span.ring', { style: { left: `${sx}px`, top: `${sy}px` } });
  document.body.append(ring, ...bits);
  setTimeout(() => ring.remove(), 420);
  let landed = false;
  const land = () => {
    if (landed) return;
    landed = true;
    onLand?.();
    if (gain >= 25) {
      const glow = h('div.edgeglow', { 'aria-hidden': 'true', class: gold ? 'gold' : '' });
      document.body.append(glow);
      setTimeout(() => glow.remove(), 900);
    }
  };
  bits.forEach((el, i) => {
    // Out in a little burst, then a curve up into the balance.
    const ang = seed() * 6.283, out = 18 + seed() * 34;
    const bx = sx + Math.cos(ang) * out, by = sy + Math.sin(ang) * out;
    const mx = (bx + ex) / 2 + (seed() - 0.5) * 120, my = Math.min(by, ey) - 40 - seed() * 80;
    const frames = [{ transform: `translate(${sx}px, ${sy}px) scale(.4)`, opacity: 0 }];
    frames.push({ transform: `translate(${bx.toFixed(1)}px, ${by.toFixed(1)}px) scale(1.1)`, opacity: 1, offset: 0.18 });
    for (const k of [0.35, 0.55, 0.75, 0.9]) {
      const u = 1 - k;
      const x = u * u * bx + 2 * u * k * mx + k * k * ex, y = u * u * by + 2 * u * k * my + k * k * ey;
      frames.push({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(1 - k * 0.45).toFixed(2)})`, opacity: 1, offset: 0.18 + k * 0.82 });
    }
    frames.push({ transform: `translate(${ex}px, ${ey}px) scale(.35)`, opacity: 0 });
    const ms = 620 + seed() * 160, delay = i * 34;
    const run = el.animate(frames, { duration: ms, delay, easing: 'cubic-bezier(.3, .1, .3, 1)', fill: 'both' });
    run.onfinish = () => { el.remove(); if (i === 0) land(); };
    run.oncancel = () => el.remove();
  });
  // In case the page is hidden and the animations never finish.
  setTimeout(() => { land(); for (const el of bits) el.remove(); }, 2000);
  return true;
}

// ---------- start ----------

let started = false;
/** Wire the tilt and remember presses; safe to call more than once. */
export function startVfx() {
  if (started || !globalThis.document) return;
  started = true;
  document.addEventListener('pointerdown', press, { passive: true, capture: true });
  document.addEventListener('pointermove', follow, { passive: true });
  for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, release, { passive: true, capture: true });
  globalThis.addEventListener?.('blur', release);
}

// ---------- a game grows out of the tile or strip button that opened it ----------

/** Mark a freshly opened game to grow from the spot that was just tapped. */
export function growFrom(el) {
  const t = tap;
  if (!el || !t || reduced() || Date.now() - t.at > 2000 || !globalThis.requestAnimationFrame) return el;
  el.classList.add('zoom');
  requestAnimationFrame(() => {
    const r = el.getBoundingClientRect();
    el.style.transformOrigin = `${Math.round(t.x - r.left)}px ${Math.round(t.y - r.top)}px`;
  });
  return el;
}

// ---------- the ticket stamp: a bet placed, a bet that won ----------

const navTab = (tab) => document.querySelector(`nav.bot [data-tab="${tab}"]`);

/**
 * A small glass ticket rises in the middle of the screen, a stamp lands on it, and then it
 * either slides down into My Bets (a bet just placed) or fades where it is (a bet that won).
 * Losses and refunds get no ticket: their calm toast already says it. title and line are short
 * texts the app already shows. Taps go straight through it. Returns false when nothing plays.
 */
export function stampTicket({ kind = 'placed', title = '', line = '' } = {}) {
  if (reduced() || !globalThis.document?.body) return false;
  const won = kind === 'won';
  const stamp = h('span.tstamp', won ? 'Won' : 'Placed');
  const ink = h('span.tink');
  const card = h(`div.ticket${won ? '.won' : ''}`, { 'aria-hidden': 'true' },
    h('div.tt', title), h('div.tl.num', line), h('div.tperf'), ink, stamp);
  if (typeof card.animate !== 'function') return false;
  document.body.append(card);
  const ease = 'cubic-bezier(.2, .9, .3, 1)';
  card.animate([
    { transform: 'perspective(600px) translateY(26px) scale(.86) rotateX(28deg)', opacity: 0 },
    { transform: 'perspective(600px) translateY(0) scale(1) rotateX(0)', opacity: 1 },
  ], { duration: 280, easing: ease, fill: 'both' });
  stamp.animate([
    { transform: 'rotate(-13deg) scale(2.3)', opacity: 0 },
    { transform: 'rotate(-9deg) scale(.9)', opacity: 1, offset: 0.72 },
    { transform: 'rotate(-9deg) scale(1)', opacity: 1 },
  ], { duration: 300, delay: 240, easing: 'cubic-bezier(.3, .1, .5, 1)', fill: 'both' });
  ink.animate([
    { transform: 'scale(.4)', opacity: 0 },
    { transform: 'scale(.6)', opacity: 0.9, offset: 0.1 },
    { transform: 'scale(1.7)', opacity: 0 },
  ], { duration: 520, delay: 450, easing: 'ease-out', fill: 'both' });
  // The thump of the stamp landing.
  card.animate([
    { transform: 'translateY(0) scale(1)' },
    { transform: 'translateY(3px) scale(.985)', offset: 0.35 },
    { transform: 'translateY(0) scale(1)' },
  ], { duration: 200, delay: 460, easing: 'ease-out', composite: 'add' });

  const to = won ? null : navTab('bets')?.getBoundingClientRect?.();
  const r = card.getBoundingClientRect();
  const out = to?.width
    ? [
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${(to.left + to.width / 2 - (r.left + r.width / 2)).toFixed(1)}px, ${(to.top + to.height / 2 - (r.top + r.height / 2)).toFixed(1)}px) scale(.14)`, opacity: 0.2 },
    ]
    : [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-14px)', opacity: 0 }];
  const leave = card.animate(out, { duration: to?.width ? 420 : 380, delay: won ? 1350 : 1050, easing: 'cubic-bezier(.5, 0, .7, .4)', fill: 'forwards' });
  const done = () => {
    card.remove();
    const btn = to?.width ? navTab('bets') : null;
    if (btn) { btn.classList.add('got'); setTimeout(() => btn.classList.remove('got'), 520); }
  };
  leave.onfinish = done;
  leave.oncancel = () => card.remove();
  setTimeout(() => card.isConnected && card.remove(), 3000); // a hidden page may never finish it
  return true;
}

// ---------- 1v1 face-off: the two players slide in, VS lands between them ----------

/**
 * Plays once when a 1v1 goes live. them is the other player's name, title what's being played,
 * line the stakes as the app already shows them. Taps go through it. Returns false when nothing plays.
 */
export function faceOff({ them = 'Ram', title = '', line = '' } = {}) {
  if (reduced() || !globalThis.document?.body) return false;
  const side = (cls, name) => h(`div.fo-side.${cls}`, h('span.fo-av', (name || '?').trim().charAt(0).toUpperCase()), h('span.fo-name', name));
  const me = side('me', 'You'), op = side('them', them);
  const vs = h('div.fo-vs', 'VS');
  const flashEl = h('div.fo-flash');
  const slash = h('div.fo-slash');
  const info = h('div.fo-info', h('div.fo-title', title), h('div.fo-line.num', line));
  const wrap = h('div.faceoff', { 'aria-hidden': 'true' }, h('div.fo-scrim'), slash, h('div.fo-row', me, vs, op), flashEl, info);
  if (typeof wrap.animate !== 'function') return false;
  document.body.append(wrap);
  const spring = 'cubic-bezier(.2, 1.3, .4, 1)';
  wrap.firstChild.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, fill: 'both' });
  me.animate([{ transform: 'translateX(-70vw) skewX(-12deg)', opacity: 0 }, { transform: 'translateX(0) skewX(0)', opacity: 1 }], { duration: 420, delay: 60, easing: spring, fill: 'both' });
  op.animate([{ transform: 'translateX(70vw) skewX(12deg)', opacity: 0 }, { transform: 'translateX(0) skewX(0)', opacity: 1 }], { duration: 420, delay: 60, easing: spring, fill: 'both' });
  slash.animate([{ transform: 'translateX(-120%) rotate(-18deg)', opacity: 0 }, { transform: 'translateX(0) rotate(-18deg)', opacity: 0.9, offset: 0.5 }, { transform: 'translateX(120%) rotate(-18deg)', opacity: 0 }], { duration: 520, delay: 300, easing: 'ease-in-out', fill: 'both' });
  vs.animate([{ transform: 'scale(2.6) rotate(-8deg)', opacity: 0 }, { transform: 'scale(.92) rotate(0)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 320, delay: 380, easing: 'cubic-bezier(.3, .1, .5, 1)', fill: 'both' });
  flashEl.animate([{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1)', opacity: 0.85, offset: 0.15 }, { transform: 'scale(2.2)', opacity: 0 }], { duration: 600, delay: 600, easing: 'ease-out', fill: 'both' });
  info.animate([{ transform: 'translateY(12px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }], { duration: 300, delay: 720, easing: 'ease-out', fill: 'both' });
  const leave = wrap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, delay: 1900, easing: 'ease-in', fill: 'forwards' });
  leave.onfinish = () => wrap.remove();
  leave.oncancel = () => wrap.remove();
  setTimeout(() => wrap.isConnected && wrap.remove(), 3200);
  return true;
}
