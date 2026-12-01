// The bet slip: picks, stake, price, and the honest breakdown.
import { h } from './dom.js';
import { S, changed, db, liveWallet, toast, tz } from './state.js';
import { parlayDecimal, fmtAmerican, BOOST } from '../core/odds.js';
import { marketsFor, toLeg } from '../core/markets.js';
import { checkSlip } from '../core/settle.js';
import { maxStake } from '../core/wallet.js';
import { dartFor } from '../core/dart.js';
import { localDateKey } from '../core/time.js';
import { T, n0, hours, money } from './format.js';
import { info, note } from './tips.js';
import { todaysGames } from './today.js';

const CHIPS = [10, 25, 50, 100];

function priceOf(slip, boosted) {
  if (slip.length === 0) return { dec: 1, fair: 1 };
  const fair = slip.reduce((x, o) => x * o.fair, 1);
  const dec = slip.length === 1 ? slip[0].dec : parlayDecimal(slip.map((o) => o.fair), boosted);
  return { dec, fair };
}

export function boostReady() {
  return S.ui.slip.length >= 3 && S.me?.boostDay !== localDateKey(Date.now(), tz());
}

export function slipView() {
  const slip = S.ui.slip;
  const ui = S.ui;
  ui.stake ??= 25;
  const boosted = ui.boost && boostReady();
  const { dec, fair } = priceOf(slip, boosted);
  const w = liveWallet();
  const max = w ? maxStake(w) : 0;
  const title = slip.length === 1 ? 'Single' : `${slip.length}-leg parlay`;

  const win = h('span.big.num.pos');
  const back = h('span.num');
  const work = h('span.dim');
  const after = h('span.num');
  const err = h('div.err');
  const placeBtn = h('button.btn', { onclick: place });

  function update() {
    const stake = Number(ui.stake) || 0;
    win.textContent = T(stake * dec - stake);
    back.textContent = `Returns ${T(stake * dec)}`;
    work.textContent = `That stake is ${hours(stake)} of work.`;
    const bal = w ? w.b - stake : 0;
    after.textContent = T(bal);
    after.className = `num ${bal < 0 ? 'neg' : ''}`;
    placeBtn.textContent = stake > 0 ? `Place bet · ${T(stake)}` : 'Enter a stake';
    placeBtn.disabled = !(stake >= 1 && stake <= max) || slip.length === 0;
    err.textContent = stake > max ? `The most you can stake right now is ${T(max)}.` : '';
  }

  const input = h('input.num', {
    id: 'stake', type: 'number', inputmode: 'decimal', min: '1', value: String(ui.stake),
    oninput: (e) => { ui.stake = e.target.value; update(); },
  });

  async function place() {
    const now = Date.now();
    const games = todaysGames(now);
    const byId = new Map(games.map((g) => [g.id, g]));
    // Re-check every pick against the latest lines.
    const fresh = [];
    for (const o of slip) {
      const cur = marketsFor(byId.get(o.gameId), now).find((x) => x.key === o.key);
      if (!cur) { err.textContent = `${o.label} is no longer open.`; return; }
      fresh.push(cur);
    }
    const moved = fresh.some((c, i) => Math.abs(c.dec - slip[i].dec) > 1e-9);
    if (moved) { S.ui.slip = fresh; toast('Prices moved. Check the slip and tap again.'); changed('sheet'); return; }
    const bad = checkSlip(fresh, now);
    if (bad) { err.textContent = bad; return; }
    const stake = Math.round(Number(ui.stake) * 100) / 100;
    const legs = fresh.map(toLeg);
    const dart = dartFor(legs, games, now);
    const here = ui.here?.on && Number(ui.here.dollars) > 0 ? Number(ui.here.dollars) : null;
    placeBtn.disabled = true;
    placeBtn.textContent = 'Placing…';
    try {
      await db().placeBet({ legs, stake, dec: priceOf(fresh, boosted).dec, boosted, dart, title, here });
      const again = { slip: [...fresh], stake };
      S.ui.slip = [];
      S.ui.sheet = null;
      S.ui.boost = false;
      S.ui.here = { on: false, dollars: '' };
      changed('sheet');
      toast(here ? `Bet placed. ${money(here)} stays in your pocket.` : 'Bet placed.', {
        label: 'Bet again', tip: 'again',
        run: () => { S.ui.slip = again.slip; S.ui.stake = again.stake; S.ui.sheet = 'slip'; changed('sheet'); },
      });
    } catch (e) {
      placeBtn.disabled = false;
      err.textContent = /OVER_LIMIT/.test(String(e)) ? 'That would go past your borrowing limit.' : 'Could not place the bet. Check your connection and try again.';
      update();
    }
  }

  const legsEl = slip.map((o) => h('div.leg',
    h('div.sp', h('div.t', o.label), h('div.s', legNote(o))),
    h('span.num', { style: { fontWeight: 600 } }, fmtAmerican(o.dec)),
    h('button.x', { 'aria-label': 'Remove', onclick: () => { slip.splice(slip.indexOf(o), 1); if (!slip.length) S.ui.sheet = null; changed('sheet'); } }, '×')));

  const node = h('div',
    h('div.grab'),
    h('div.row', h('h3', title), h('div.sp'), h('button.dim', { onclick: () => { S.ui.slip = []; S.ui.sheet = null; changed('sheet'); } }, 'Clear')),
    legsEl,
    h('div.stake', input, h('div', h('div.dim', { style: { fontSize: '12px' } }, 'To win'), win)),
    h('div.chips', CHIPS.map((c) => h(`button.chipb${Number(ui.stake) === c ? '.on' : ''}`, { onclick: () => { ui.stake = c; input.value = c; update(); } }, String(c))),
      h('button.chipb', { onclick: () => { ui.stake = Math.max(1, Math.floor(w ? Math.max(0, w.b) : 0)) || 1; input.value = ui.stake; update(); } }, 'All in')),
    h('div', { style: { marginTop: '10px' } },
      h('div.kv', h('span.k', 'Price'), h('span.num', `${fmtAmerican(dec)} · ${dec.toFixed(2)}x`)),
      h('div.kv', h('span.k', h('span', 'Fair price'), info('slipHouse')), h('span.num.dim', `${fmtAmerican(fair)} · house keeps ${Math.round((1 - dec / fair) * 100)}%`)),
      note('slipHouse'),
      h('div.kv', h('span.k', ''), back),
      h('div.kv', h('span.k', 'Balance after'), after),
      h('div.kv', work)),
    slip.length >= 3 ? h('div.toggle',
      h('div', h('div', h('b', 'Daily boost'), info('boost')), h('div.dim', { style: { fontSize: '13px' } }, boostReady() ? `+${BOOST * 100}% profit on one parlay a day` : 'Used today. Back tomorrow.')),
      h(`button.sw${boosted ? '.on' : ''}`, { disabled: !boostReady(), onclick: () => { ui.boost = !ui.boost; changed('sheet'); } })) : null,
    note('boost'),
    h('div.toggle',
      h('div', h('div', h('b', 'Play it here instead'), info('pocket')), h('div.dim', { style: { fontSize: '13px' } }, 'I was about to bet this for real.')),
      h(`button.sw${ui.here?.on ? '.on' : ''}`, { onclick: () => { ui.here = { ...(ui.here || {}), on: !ui.here?.on }; changed('sheet'); } })),
    note('pocket'),
    ui.here?.on ? h('input.field.num', {
      id: 'here', type: 'number', inputmode: 'decimal', placeholder: 'How many real dollars?', value: ui.here.dollars || '',
      oninput: (e) => { ui.here.dollars = e.target.value; },
    }) : null,
    err,
    h('div', { style: { marginTop: '8px' } }, placeBtn));
  update();
  return node;
}

function legNote(o) {
  const g = S.games.get(o.gameId);
  if (!g) return '';
  const what = { spread: 'Spread', total: 'Total', ml: 'Moneyline', fight_ml: 'Winner', method: 'Method', round: 'Round', distance: 'Distance' }[o.market] || '';
  const name = g.home ? `${g.away.abbr} @ ${g.home.abbr}` : `${g.a.name} vs ${g.b.name}`;
  return `${what} · ${name}`;
}

/** The bar that floats above the nav when picks are in the slip. */
export function slipBar() {
  const slip = S.ui.slip;
  if (!slip.length || S.ui.sheet) return null;
  const dec = slip.length === 1 ? slip[0].dec : parlayDecimal(slip.map((o) => o.fair), false);
  return h('button.slipbar', { onclick: () => { S.ui.sheet = 'slip'; changed('sheet'); } },
    h('span.c', String(slip.length)), h('span', slip.length === 1 ? 'Bet slip' : 'Parlay'), h('span.sp'), h('span.num', fmtAmerican(dec)));
}
