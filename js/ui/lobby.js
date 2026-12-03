// The Play lobby: a tile for each game with a small looping motif, and a compact strip
// above an open game for switching. Looks only. The tiles open games and the Slots tile
// reads the shared jackpot; every deal, spin, drop and balance still comes from the
// engines and the wallet.
import { h, icon } from './dom.js';
import { S, db, changed } from './state.js';
import { GAMES, potText } from './casino.js';

// Every loop below lasts a whole fraction of one 24 s clock, and each redraw starts the
// loops at the clock's current point, so a redraw never makes a motif jump.
const CLOCK = 24000;
const phase = () => `${-(Date.now() % CLOCK)}ms`;

const INFO = {
  plinko: { sub: '12 rows · up to 16x', say: 'Plinko, 12 rows, up to 16x' },
  bj: { sub: 'Blackjack pays 3:2', say: 'Blackjack, six decks, blackjack pays 3 to 2' },
  roulette: { sub: 'American · 0 and 00', say: 'Roulette, American wheel with 0 and 00' },
  baccarat: { sub: 'Player · Banker · Tie', say: 'Baccarat, Player, Banker or Tie' },
  slots: { sub: '4 machines', say: 'Slots, 4 machines' },
};

// ---------- Motifs (drawn here, nothing borrowed) ----------
function plinkoArt() {
  let pegs = '';
  for (let r = 0; r < 5; r++) {
    for (let i = 0; i < r + 3; i++) pegs += `<circle cx="${60 + 12 * (i - (r + 2) / 2)}" cy="${12 + 12 * r}" r="1.9"/>`;
  }
  let slots = '';
  for (let i = 0; i < 6; i++) slots += `<rect class="s${i}" x="${25 + 12 * i}" y="70" width="10" height="9" rx="2.5"/>`;
  return `<svg viewBox="17 -6 86 88" preserveAspectRatio="xMidYMid meet">
    <g class="pegs">${pegs}</g><g class="slots">${slots}</g>
    <g class="ball b1"><circle r="6" class="halo"/><circle r="3.4"/></g>
    <g class="ball b2"><circle r="6" class="halo"/><circle r="3.4"/></g></svg>`;
}
const bjArt = () => `<div class="bjc c1"><b>A</b><i>♠\uFE0E</i></div><div class="bjc c2"><b>K</b><i class="r">♥\uFE0E</i></div><span class="bj21">21</span>`;
const rlArt = () => '<div class="rlw"><div class="rlw-ring"></div><div class="rlw-hub"></div><div class="rlb"><i></i></div></div>';
const bcCard = (side, v) => `<div class="bcc ${side}"><div class="in"><div class="f"><b>${v}</b><i>♦\uFE0E</i></div><div class="k"></div></div></div>`;
const bcArt = () => `<div class="bcrow">${bcCard('p', 9)}${bcCard('b', 7)}</div><div class="bctags"><span class="p">P</span><span class="b">B</span></div>`;
// Three reels that come to rest on mixed symbols, so the tile never shows a win.
const REELS = [['7', '★', '◆', '●', '♣\uFE0E', '✦'], ['★', '◆', '♣\uFE0E', '7', '✦', '●'], ['◆', '♣\uFE0E', '7', '✦', '●', '★']];
const slArt = () => REELS.map((syms, i) =>
  `<div class="slr r${i + 1}"><div class="sls">${[...syms, ...syms, ...syms].map((s) => `<span${s === '7' ? ' class="g"' : ''}>${s}</span>`).join('')}</div></div>`).join('');

const ART = { plinko: plinkoArt, bj: bjArt, roulette: rlArt, baccarat: bcArt, slots: slArt };

// Small marks for the strip.
const MINI = {
  all: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="1.8"/><rect x="13" y="4" width="7" height="7" rx="1.8"/><rect x="4" y="13" width="7" height="7" rx="1.8"/><rect x="13" y="13" width="7" height="7" rx="1.8"/></svg>',
  plinko: '<svg viewBox="0 0 24 24"><circle cx="12" cy="4.5" r="2.3" class="fill"/><circle cx="9" cy="10" r="1" class="fill"/><circle cx="15" cy="10" r="1" class="fill"/><circle cx="6" cy="15" r="1" class="fill"/><circle cx="12" cy="15" r="1" class="fill"/><circle cx="18" cy="15" r="1" class="fill"/><path d="M4 20h16"/></svg>',
  bj: '<svg viewBox="0 0 24 24"><rect x="3.5" y="6" width="10" height="14" rx="2" transform="rotate(-12 8.5 13)"/><rect x="10.5" y="4" width="10" height="14" rx="2" transform="rotate(10 15.5 11)"/></svg>',
  roulette: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.6"/><path d="M12 3v5.4M12 15.6V21M3 12h5.4M15.6 12H21"/><circle cx="17.2" cy="6.8" r="1.3" class="fill"/></svg>',
  baccarat: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="8.5" height="13" rx="1.8"/><rect x="13" y="5" width="8.5" height="13" rx="1.8"/><path d="M6.75 9.5v4M15.5 11.5h3.5"/></svg>',
  slots: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M8.8 5v14M15.2 5v14M4.3 10h2.8l-1.8 4.4M10.6 10h2.8l-1.8 4.4M17 10h2.8L18 14.4"/></svg>',
};

// ---------- Entering ----------
let wasOpen = false, entering = false;
/** Play opened or closed, so the tiles rise in each time the lobby is opened. */
export function onPlay(open) { wasOpen = !!open; }
function go(game) {
  if (game === (S.ui.game || 'lobby')) return;
  S.ui.game = game; entering = true; changed('ui');
}
/** True once, on the redraw right after a tile or strip tap. */
export function takeEntering() { const e = entering; entering = false; return e; }

function withClock(el) { el.style.setProperty('--t0', phase()); return el; }

function tile(k, name, i) {
  const info = INFO[k];
  const jackpot = k === 'slots'
    ? h('div.lt-jp', h('span.lt-jpk', 'Vault Rush jackpot'), h('b.lt-jpv.num', { 'data-pot': '' }, potText()))
    : null;
  return h(`button.ltile.lt-${k}`, { style: { '--i': i }, 'aria-label': info.say, onclick: () => go(k) },
    h('div.lt-art', { 'aria-hidden': 'true', html: ART[k]() }),
    h('div.lt-txt', h('b.lt-name', name), h('span.lt-sub', info.sub), jackpot));
}

/** The lobby: every game as a tile, Slots last and wide with the live jackpot. */
// The tiles and the strip are built once and kept across redraws, like the game tables,
// so a score or balance update can't swap a tile out from under a finger mid-tap.
let lobbyEl = null, stripEl = null, stripFor = null;

const still = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

export function lobbyView() {
  db()?.watchJackpot?.();
  const tapped = takeEntering();
  if (!wasOpen || tapped || !lobbyEl) {
    const el = still()
      ? h('div.lobby.enter', GAMES.map(([k, name], i) => tile(k, name, i)))
      : showcase();
    // The rise plays once; a later redraw only moves the same tiles.
    setTimeout(() => el.classList.remove('enter'), 900);
    lobbyEl = el;
  } else {
    for (const v of lobbyEl.querySelectorAll('[data-pot]')) v.textContent = potText();
  }
  return withClock(lobbyEl);
}

// ---------- Showcase: the games stand on a slowly turning ring ----------
// Swipe to turn it, tap a tile to open that game. The ring only moves tiles; opening a
// game goes through the same go() as the plain grid. Reduced motion gets the grid.
const STEP = 360 / GAMES.length;
const RADIUS = 158;
const GLOW = { plinko: '#b8ff2c', bj: '#4fe39a', roulette: '#ff6680', baccarat: '#6bb8ff', slots: '#ffc845' };
let front = 0; // the game facing you, kept between visits
let touched = false; // after the first swipe or tap the ring stops turning by itself

function showcase() {
  const n = GAMES.length;
  let rot = (front - 2) * STEP, target = front * STEP, raf = 0, last = 0;
  let drag = null, moved = false, shown = -1;
  const slots = GAMES.map(([k, name], i) => {
    const t = tile(k, name, i);
    t.append(h('span.lc-shade', { 'aria-hidden': 'true' }));
    // A tap on a game at the side turns it to the front; only the front game opens.
    t.addEventListener('click', (e) => {
      if (!moved && i === front) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!moved) { touched = true; turnTo(i); }
    }, true);
    t.addEventListener('focus', () => { if (!drag) { touched = true; turnTo(i); } });
    return h('div.lc-slot', { style: { '--a': `${i * STEP}deg` } }, t);
  });
  const ring = h('div.lc-ring', slots);
  const floor = h('div.lc-floor', { 'aria-hidden': 'true' });
  const dots = GAMES.map(([k, name], i) => h('button.lc-dot', { 'aria-label': `Show ${name}`, onclick: () => { touched = true; turnTo(i); } }));
  const playName = h('b');
  const playSub = h('span.lc-sub');
  const play = h('button.lc-play', { onclick: () => go(GAMES[front][0]) }, h('span.lc-pl', 'Play'), playName);
  const stage = h('div.lc-stage', { role: 'group', 'aria-label': 'Games. Swipe to turn, tap one to play.' },
    h('div.lc-spot', { 'aria-hidden': 'true' }), floor, ring);
  const bar = h('div.lc-bar', h('div.lc-info', playSub, h('div.lc-dots', dots)), play);
  const el = h('div.lobby.lshow.enter', stage, bar);

  const norm = (d) => ((d % 360) + 540) % 360 - 180;
  function paint() {
    ring.style.transform = `translateZ(${-RADIUS}px) rotateY(${-rot}deg)`;
    for (let i = 0; i < n; i++) {
      const f = Math.cos((norm(i * STEP - rot) * Math.PI) / 180);
      slots[i].style.setProperty('--f', Math.max(0, f).toFixed(3));
      slots[i].classList.toggle('back', f < -0.2); // turned away: no taps land on it
    }
    const at = ((Math.round(rot / STEP) % n) + n) % n;
    if (at !== shown) {
      shown = at; front = at;
      const [k, name] = GAMES[at];
      slots.forEach((s, i) => s.classList.toggle('front', i === at));
      dots.forEach((d, i) => d.classList.toggle('on', i === at));
      playName.textContent = name;
      playSub.textContent = INFO[k].sub;
      el.style.setProperty('--fc', GLOW[k]);
    }
  }
  function frame(now) {
    raf = 0;
    if (!el.isConnected && last) { last = 0; return; } // the lobby closed; it starts again when shown
    const dt = last ? Math.min(64, now - last) : 16;
    last = now;
    if (!drag) rot += (target - rot) * (1 - Math.exp(-dt / 120));
    if (Math.abs(target - rot) < 0.05 && !drag) rot = target;
    paint();
    if (drag || rot !== target) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  const wake = () => { if (!raf && globalThis.requestAnimationFrame) raf = requestAnimationFrame(frame); };
  function turnTo(i) {
    const want = i * STEP;
    target = rot + norm(want - rot);
    wake();
  }

  // Swipe: the ring follows the finger, then settles on the nearest game, carried a little by speed.
  stage.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, rot, v: 0, t: performance.now(), lx: e.clientX, side: false };
    moved = false;
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.side) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; } // a scroll, not a swipe
      if (Math.abs(dx) < 8) return;
      drag.side = true; moved = true; touched = true;
      try { stage.setPointerCapture(e.pointerId); } catch { /* the finger already left */ }
    }
    const now = performance.now();
    const step = -(e.clientX - drag.lx) * 0.42;
    drag.v = 0.7 * drag.v + 0.3 * (step / Math.max(8, now - drag.t));
    drag.t = now; drag.lx = e.clientX;
    rot = drag.rot - dx * 0.42; target = rot;
    wake();
  });
  const letGo = () => {
    if (!drag) return;
    // A flick carries on by at most one game, so a swipe never overshoots the one you wanted.
    const carry = drag.side ? Math.max(-STEP * 0.8, Math.min(STEP * 0.8, drag.v * 160)) : 0;
    drag = null;
    target = Math.round((rot + carry) / STEP) * STEP;
    wake();
    setTimeout(() => { moved = false; }, 60);
  };
  stage.addEventListener('pointerup', letGo);
  stage.addEventListener('pointercancel', letGo);
  stage.addEventListener('lostpointercapture', letGo);
  stage.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); touched = true;
    const i = ((front + (e.key === 'ArrowRight' ? 1 : -1)) % n + n) % n;
    turnTo(i);
    slots[i].firstChild.focus({ preventScroll: true });
  });

  // Until the first touch, the ring turns to the next game every few seconds.
  const tick = () => {
    if (lobbyEl !== el) return;
    if (el.isConnected && !touched && !drag && globalThis.document?.visibilityState !== 'hidden') turnTo((front + 1) % n);
    if (!touched) setTimeout(tick, 4200);
  };
  setTimeout(tick, 4200);

  paint();
  wake();
  return el;
}

/** The compact strip above an open game: back to all games, or straight to another. */
export function gameStrip(cur) {
  if (!stripEl || stripFor !== cur) {
    stripFor = cur;
    stripEl = h('div.lstrip', { role: 'group', 'aria-label': 'Games' },
      h('button.ls.ls-all', { 'aria-label': 'All games', onclick: () => go('lobby') },
        h('span.ls-ic', { 'aria-hidden': 'true', html: MINI.all }), h('span.ls-n', 'All')),
      GAMES.map(([k, name]) => h(`button.ls.ls-${k}${k === cur ? '.on' : ''}`, { 'aria-pressed': String(k === cur), onclick: () => go(k) },
        h('span.ls-ic', { 'aria-hidden': 'true', html: MINI[k] }), h('span.ls-n', name),
        k === 'slots' ? h('i.ls-jp', { 'aria-hidden': 'true' }) : null)));
  }
  return withClock(stripEl);
}

/** The header line over the lobby. */
export const lobbyHead = () => h('div.sec', h('span', h('span.ic', icon('play')), 'Games'), h('span', `${GAMES.length} games`));
