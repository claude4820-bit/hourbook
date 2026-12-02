// The bet slip: picks, stake, price, and the honest breakdown.
import { h } from './dom.js';
import { S, changed, db, liveWallet, toast, tz } from './state.js';
import { parlayDecimal, fmtAmerican, BOOST } from '../core/odds.js';
import { marketsFor, toLeg } from '../core/markets.js';
import { checkSlip } from '../core/settle.js';
import { maxStake, T_MINUTES } from '../core/wallet.js';
import { dartFor } from '../core/dart.js';
import { localDateKey } from '../core/time.js';
import { T, signedT, hours, money, clock, stubDate, serial } from './format.js';
import { roll } from './fx.js';
import { stamp } from './ink.js';
import { sfx, buzz, HAPTIC } from './sound.js';
import { info, note } from './tips.js';
import { todaysGames } from './today.js';
import { logo, pickTeam } from './logos.js';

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

/** The stake as hours of an 8-hour shift, one block per hour (Gemini's idea). */
export function workBar() {
  const fills = Array.from({ length: 8 }, () => h('i'));
  const left = h('span'), right = h('span');
  const el = h('div.shift', h('div.segs', fills.map((f) => h('div.seg', f))), h('div.scap', left, right));
  function set(stake, balAfter) {
    const hrs = Math.max(0, ((Number(stake) || 0) * T_MINUTES) / 60);
    fills.forEach((f, i) => { f.style.width = `${Math.round(Math.max(0, Math.min(1, hrs - i)) * 100)}%`; });
    el.classList.toggle('credit', balAfter < 0);
    left.textContent = hrs > 8 ? `${(hrs / 8).toFixed(1)} full workdays` : 'Out of an 8-hour shift';
    right.textContent = balAfter < 0 ? 'On credit' : 'From your balance';
  }
  return { el, set };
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

  const pays = h('span.v.num');
  const net = h('span.v.num');
  const work = h('span.dim');
  const shift = workBar();
  const after = h('span.num');
  const err = h('div.err');
  const stack = h('div.stack');
  // With a goal pinned, show it move as the money is kept.
  const goal = h('div.muted', { style: { fontSize: '13px', marginTop: '6px' } });
  function goalLine() {
    const pin = S.me?.settings?.pin;
    const add = Number(ui.here?.dollars) || 0;
    if (!pin || !(pin.dollars > 0)) { goal.textContent = ''; return; }
    const kept = S.priv.filter((p) => p.kind === 'here').reduce((s, p) => s + (Number(p.dollars) || 0), 0);
    const pct = Math.min(100, Math.round(((kept + add) / pin.dollars) * 100));
    goal.textContent = add > 0 ? `+${money(add)} toward ${pin.name}: ${pct}%` : `${pin.name}: ${pct}%`;
  }
  goalLine();
  const placeBtn = h('button.btn', { onclick: place });

  function update() {
    const stake = Number(ui.stake) || 0;
    roll(pays, T(stake * dec));
    net.textContent = `${signedT(stake * dec - stake)} net`;
    work.textContent = `That stake is ${hours(stake)} of work.`;
    const bal = w ? w.b - stake : 0;
    after.textContent = T(bal);
    after.className = `num ${bal < 0 ? 'neg' : ''}`;
    shift.set(stake, bal);
    placeBtn.textContent = ui.placing ? 'Stamping…' : stake > 0 ? `Stamp ticket · ${T(stake)}` : 'Enter a stake';
    placeBtn.disabled = !!ui.placing || !(stake >= 1 && stake <= max) || slip.length === 0;
    err.textContent = stake > max ? `Short by ${T(Math.ceil(stake - max))}. Trim the stake or wait for a little more pay.` : '';
    stack.textContent = w && w.b > 0 && stake >= Math.floor(w.b) && stake <= max ? 'That\'s the whole stack. Sure?' : '';
    for (const c of chipEls) c.el.classList.toggle('on', Number(ui.stake) === c.v());
  }

  const input = h('input.num', {
    id: 'stake', type: 'number', inputmode: 'numeric', min: '1', step: '1', value: String(ui.stake), 'aria-label': 'Stake in T',
    oninput: (e) => { ui.stake = e.target.value; update(); },
  });
  const setStake = (v) => { ui.stake = v; input.value = v; buzz(HAPTIC.tap); update(); };
  const stack0 = () => Math.floor(w ? Math.max(0, w.b) : 0);
  const chipEls = [
    ...CHIPS.map((c) => ({ label: String(c), v: () => c })),
    { label: 'Half', v: () => Math.max(1, Math.floor(stack0() / 2)) },
    { label: 'All', v: () => Math.max(1, stack0()) },
  ].map((c) => ({ ...c, el: h('button.chipb', { onclick: () => setStake(c.v()) }, c.label) }));

  async function place() {
    if (ui.placing) return;
    const now = Date.now();
    const games = todaysGames(now);
    const byId = new Map(games.map((g) => [g.id, g]));
    // Re-check every pick against the latest lines.
    const fresh = [];
    for (const o of slip) {
      const open = marketsFor(byId.get(o.gameId), now);
      // Same pick on a moved line counts as the same pick at the new line.
      const cur = open.find((x) => x.key === o.key)
        || open.find((x) => x.market === o.market && x.side === o.side && (x.method || null) === (o.method || null));
      if (!cur) { err.textContent = `${o.label} is no longer open.`; return; }
      fresh.push(cur);
    }
    const movedLegs = fresh.filter((c, i) => c.key !== slip[i].key || Math.abs(c.dec - slip[i].dec) > 1e-9);
    if (movedLegs.length) {
      S.ui.slip = fresh;
      const m = movedLegs[0];
      toast(movedLegs.length === 1 ? `Line shifted to ${m.label} ${fmtAmerican(m.dec)}. Still in?` : 'Prices shifted. Still in?');
      changed('sheet');
      return;
    }
    const bad = checkSlip(fresh, now);
    if (bad) { err.textContent = bad; return; }
    const stake = Math.round(Number(ui.stake) * 100) / 100;
    const legs = fresh.map(toLeg);
    const dart = dartFor(legs, games, now);
    const here = ui.here?.on && Number(ui.here.dollars) > 0 ? Number(ui.here.dollars) : null;
    const z = tz();
    const n = S.bets.filter((b) => localDateKey(b.placedAt || 0, z) === localDateKey(now, z)).length + 1;
    const finalDec = priceOf(fresh, boosted).dec;
    ui.placing = true;
    update();
    try {
      await db().placeBet({ legs, stake, dec: finalDec, boosted, dart, title, here });
      ui.placing = false;
      S.ui.stamped = {
        serial: serial(now, n, z), title, stake, pays: stake * finalDec, at: now, here,
        legs: fresh.map((o) => ({ label: o.label, note: legNote(o), price: fmtAmerican(o.dec) })),
        again: [...fresh],
      };
      S.ui.slip = [];
      S.ui.sheet = 'stamped';
      S.ui.boost = false;
      S.ui.here = { on: false, dollars: '' };
      sfx.stamp();
      buzz(HAPTIC.stamp);
      changed('sheet');
    } catch (e) {
      ui.placing = false;
      const msg = String(e?.code || e);
      ui.slipErr = /OVER_LIMIT/.test(String(e)) ? 'That would go past your borrowing limit.'
        : /permission/.test(msg) ? 'The bet was turned down. Make sure your phone sets its clock automatically, then try again.'
          : 'Could not place the bet. Check your connection and try again.';
      changed('sheet');
    }
  }

  const legsEl = slip.map((o) => h('div.leg',
    legLogo(o),
    h('div.sp', h('div.t', o.label), h('div.s', legNote(o))),
    h('span.num.pr', fmtAmerican(o.dec)),
    h('button.x', { 'aria-label': `Remove ${o.label}`, onclick: () => { slip.splice(slip.indexOf(o), 1); if (!slip.length) S.ui.sheet = null; buzz(HAPTIC.tap); changed('sheet'); } }, '×')));

  const node = h('div.ticket',
    h('div.grab'),
    h('div.tk-top', h('h3', 'Ticket'), h('span.serialt', `Draft · ${stubDate(Date.now(), tz())}`),
      h('button.clear', { onclick: () => { S.ui.slip = []; S.ui.sheet = null; changed('sheet'); } }, 'Clear')),
    h('div.tk-kind', title),
    legsEl,
    slip.length > 1 ? h('div.combo', h('span', boosted ? 'Parlay price, boosted' : 'Parlay price'), h('b', fmtAmerican(dec))) : null,
    h('div.perf'),
    h('div.math',
      h('div.putup', h('b', 'Put up'), h('span.num', w ? `Balance ${T(w.b)}` : '')),
      h('div.stake', input, h('span.tu', 'T')),
      h('div.chips', chipEls.map((c) => c.el)),
      h('div', { style: { marginTop: '10px' } },
        h('div.kv.paysback', h('span.k', 'Pays back'), pays),
        h('div.kv.net', h('span.k', 'If it hits'), net),
        h('div.kv', h('span.k', 'Price'), h('span.num', `${fmtAmerican(dec)} · ${dec.toFixed(2)}x`)),
        h('div.kv', h('span.k', h('span', 'Fair price'), info('slipHouse')), h('span.num.dim', `${fmtAmerican(fair)} · house keeps ${Math.round((1 - dec / fair) * 100)}%`)),
        note('slipHouse'),
        h('div.kv', h('span.k', 'Balance after'), after),
        h('div.kv', work),
        shift.el)),
    slip.length >= 3 ? h('div.toggle',
      h('div', h('div', h('b', 'Daily boost'), info('boost')), h('div.dim', { style: { fontSize: '13px' } }, boostReady() ? `+${BOOST * 100}% profit on one parlay a day` : 'Used today. Back tomorrow.')),
      h(`button.sw${boosted ? '.on' : ''}`, { disabled: !boostReady(), 'aria-label': 'Daily boost', onclick: () => { ui.boost = !ui.boost; changed('sheet'); } })) : null,
    note('boost'),
    h('div.toggle',
      h('div', h('div', h('b', 'Play it here instead'), info('pocket')), h('div.dim', { style: { fontSize: '13px' } }, 'I was about to bet this for real.')),
      h(`button.sw${ui.here?.on ? '.on' : ''}`, { 'aria-label': 'Play it here instead', onclick: () => { ui.here = { ...(ui.here || {}), on: !ui.here?.on }; changed('sheet'); } })),
    note('pocket'),
    ui.here?.on ? h('input.field.num', {
      id: 'here', type: 'number', inputmode: 'decimal', placeholder: 'How many real dollars?', value: ui.here.dollars || '',
      oninput: (e) => { ui.here.dollars = e.target.value; goalLine(); },
    }) : null,
    ui.here?.on ? goal : null,
    stack,
    err,
    h('div', { style: { marginTop: '8px' } }, placeBtn));
  update();
  if (ui.slipErr) { err.textContent = ui.slipErr; ui.slipErr = null; }
  return node;
}

/** The placed ticket, stamped. */
export function stampedView() {
  const st = S.ui.stamped;
  if (!st) return null;
  const close = (tab) => {
    S.ui.sheet = null; S.ui.stamped = null;
    if (tab) { S.ui.tab = tab; if (tab === 'bets') S.ui.betsTab = 'open'; changed('ui'); }
    changed('sheet');
  };
  return h('div.ticket.stamped',
    h('div.grab'),
    h('div.tk-top', h('h3', 'Ticket'), h('span.serialt', st.serial)),
    h('div.tk-kind', st.title),
    st.legs.map((l) => h('div.leg', h('div.sp', h('div.t', l.label), h('div.s', l.note)), h('span.num.pr', l.price))),
    h('div.perf'),
    h('div.math',
      stamp(`${stubDate(st.at, tz())} · ${clock(st.at, tz())}`),
      h('div.kv', h('span.k', 'Put up'), h('span.num', T(st.stake))),
      h('div.kv.paysback', h('span.k', 'Pays back'), h('span.v.num', T(st.pays)))),
    h('div.done', 'Stamped.'),
    h('div.lv', `Ticket ${st.serial} is in.`, st.here ? ` ${money(st.here)} stays in your pocket.` : ''),
    h('div.acts',
      h('button.btn', { onclick: () => close('today') }, 'Back to Today'),
      h('button.btn.ghost', { onclick: () => close('bets') }, 'View in My Bets'),
      h('button.again', { onclick: () => { S.ui.slip = st.again; S.ui.stake = st.stake; S.ui.stamped = null; S.ui.sheet = 'slip'; changed('sheet'); } }, 'Bet it again')));
}

function legLogo(o) {
  const g = S.games.get(o.gameId);
  const p = pickTeam(g, o);
  if (p) return logo(p.t, p.sport, 30);
  if (g?.home) return h('span', { style: { display: 'flex', marginRight: '-4px' } }, logo(g.away, g.sport, 22), logo(g.home, g.sport, 22));
  return null;
}

function legNote(o) {
  const g = S.games.get(o.gameId);
  if (!g) return '';
  const what = { spread: 'Spread', total: 'Total', ml: 'Moneyline', fight_ml: 'Winner', method: 'Method', round: 'Round', distance: 'Distance' }[o.market] || '';
  const name = g.home ? `${g.away.abbr} @ ${g.home.abbr}` : `${g.a.name} vs ${g.b.name}`;
  return `${what} · ${name}`;
}

/** The bar that floats above the nav when picks are on the ticket. */
let lastCount = 0;
export function slipBar() {
  const slip = S.ui.slip;
  const grew = slip.length > lastCount;
  lastCount = slip.length;
  if (!slip.length || S.ui.sheet) return null;
  const dec = slip.length === 1 ? slip[0].dec : parlayDecimal(slip.map((o) => o.fair), false);
  const stake = Number(S.ui.stake ?? 25) || 0;
  return h('button.slipbar', { class: grew ? 'bump' : '', 'aria-label': 'Open the ticket', onclick: () => { S.ui.sheet = 'slip'; changed('sheet'); } },
    h('span.c', String(slip.length)), h('span.w', 'on the ticket'), h('span.sp'),
    stake > 0 ? h('span.pays.num', `Pays ${T(stake * dec)}`) : h('span.num', fmtAmerican(dec)), h('span.go', 'Open'));
}
