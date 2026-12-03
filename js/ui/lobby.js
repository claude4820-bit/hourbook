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

export function lobbyView() {
  db()?.watchJackpot?.();
  const tapped = takeEntering();
  if (!wasOpen || tapped || !lobbyEl) {
    const el = h('div.lobby.enter', GAMES.map(([k, name], i) => tile(k, name, i)));
    // The rise plays once; a later redraw only moves the same tiles.
    setTimeout(() => el.classList.remove('enter'), 900);
    lobbyEl = el;
  } else {
    for (const v of lobbyEl.querySelectorAll('[data-pot]')) v.textContent = potText();
  }
  return withClock(lobbyEl);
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
