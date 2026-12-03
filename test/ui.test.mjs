// Smoke test: boots the real app in demo mode inside jsdom and clicks through every screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';

let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = await import('jsdom')); } catch { /* not installed */ }

const keepAlive = setTimeout;
const sleep = (ms) => new Promise((r) => keepAlive(r, ms));

test('app boots in demo mode and every screen renders', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) errors.push(e); });
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'https://example.test/hourbook/', pretendToBeVisual: true, virtualConsole: vc,
  });
  const w = dom.window;
  // Timers that never hold the test open.
  const unref = (id) => { id?.unref?.(); return id; };
  const realSetInterval = setInterval, realSetTimeout = setTimeout;
  globalThis.setInterval = (fn, ms) => unref(realSetInterval(fn, ms));
  globalThis.setTimeout = (fn, ms) => unref(realSetTimeout(fn, ms));
  for (const k of ['window', 'document', 'Node', 'Event', 'MessageEvent', 'HTMLElement', 'localStorage', 'navigator', 'getComputedStyle']) {
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : w[k], configurable: true, writable: true });
  }
  globalThis.requestAnimationFrame = (f) => globalThis.setTimeout(() => f(performance.now()), 16);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
  globalThis.scrollTo = () => {};
  globalThis.addEventListener = w.addEventListener.bind(w);
  w.HTMLElement.prototype.scrollIntoView = () => {};
  const onErr = (e) => errors.push(e.error || e);
  w.addEventListener('error', onErr);
  process.on('unhandledRejection', onErr);

  const { S } = await import('../js/ui/state.js');
  await import('../js/app.js');
  await sleep(300);
  const $ = (sel) => w.document.querySelector(sel);
  const $$ = (sel) => [...w.document.querySelectorAll(sel)];
  const byText = (sel, text) => $$(sel).find((el) => el.textContent.includes(text));
  const click = async (el) => { assert.ok(el, 'element to click exists'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await sleep(80); };
  const sized = (el, width, height) => { el.getBoundingClientRect = () => ({ left: 0, top: 0, right: width, bottom: height, width, height, x: 0, y: 0 }); return el; };
  const finger = (el, type, clientX) => el.dispatchEvent(new w.MouseEvent(type, { bubbles: true, clientX }));
  const touch = (el, type, clientY) => { const ev = new w.Event(type, { bubbles: true, cancelable: true }); ev.touches = type === 'touchend' ? [] : [{ clientY }]; el.dispatchEvent(ev); };

  // First visit of the day: the daily pulse opens over everything, then the welcome sheet.
  assert.equal(S.auth, 'in');
  assert.ok($('.intro'), 'daily pulse shown');
  assert.ok($('.intro canvas'), 'pulse graph');
  assert.ok(S.peer, 'the other player is there for the second line');
  assert.match($('.intro .pace')?.textContent || '', /5-day pace/, 'five-day pace line');
  await click(byText('.intro button', 'Let'));
  await sleep(400);
  assert.equal($('.intro'), null, 'pulse closes');
  assert.match($('.sheet')?.textContent || '', /Welcome to Hourbook/);
  assert.match($('#hb-bal').textContent, /T$/);
  const sheet = $('.sheet');
  touch(sheet, 'touchstart', 100);
  touch(sheet, 'touchmove', 180);
  touch(sheet, 'touchmove', 420);
  assert.ok(sheet.classList.contains('dragging'), 'sheet follows the finger');
  touch(sheet, 'touchend');
  await sleep(320);
  assert.equal($('.sheet'), null, 'pulled down, it closes');

  // Today: Game of the Day hero and both day graphs.
  assert.ok($('.gotd'), 'game of the day');
  assert.ok($('.gotd .wp'), 'win-probability bar');
  assert.equal($$('.dcard').length, 2, 'your day and your friend\'s day');
  assert.ok($('.gotd .sheen'), 'shine layer on the Game of the Day');
  assert.ok($('nav.bot .pill'), 'dock marker');
  const spark = sized($('.dcard .spark'), 320, 74);
  finger(spark, 'pointerdown', 300);
  assert.ok($('.dcard .scrubl.on'), 'touching the day graph shows the reading');
  assert.match($('.dcard .stip').textContent, /Today .* T$/);
  assert.ok($('.dcard .dnets > div.hi'), 'that day lights up');
  finger(spark, 'pointerup', 300);
  assert.equal($('.dcard .scrubl.on'), null, 'let go and it hides');
  assert.equal($('.dcard .dnets > div.hi'), null);

  // Today: a football study call shows on its game card, and opens for the reasons.
  const nflGame = [...S.games.values()].find((g) => g.sport === 'nfl' && g.status === 'pre' && g.start > Date.now());
  assert.ok(nflGame, 'a football game waiting to start');
  const { changed: rerender } = await import('../js/ui/state.js');
  S.picks = new Map([[nflGame.id, {
    home: nflGame.home.abbr, away: nflGame.away.abbr,
    ml: { p: 0.62, market: 0.55, kalshi: null, confident: true, result: null },
    spread: { p: 0.53, line: -2.5, confident: false, result: null },
    totals: { p: 0.45, line: 44.5, confident: false, result: null },
    why: [{ label: 'Recent form', why: 'Win rate, last 5 games +0.40 -> home', trust: 0.6 }],
  }]]);
  rerender('picks');
  await sleep(80);
  const ai = $('button.ai');
  assert.ok(ai, 'AI call on the football card');
  assert.match(ai.textContent, new RegExp(`${nflGame.home.abbr} 62%.*odds 55%.*Confident`));
  await click(ai);
  assert.match($('.aimore')?.textContent || '', /Spread .*Total Under 44.5.*Recent form/);
  await click($('button.ai'));
  assert.equal($('.aimore'), null, 'tap again to close');
  S.picks = new Map();
  rerender('picks');
  await sleep(80);
  assert.equal($('.ai'), null, 'no calls, nothing shown');

  // A score update while a finger is on a price waits, so the tap still lands on that price.
  const pressed = $$('button.odd').find((b) => !b.disabled);
  pressed.dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true }));
  rerender('games'); rerender('friend'); // a score and the other player's move, mid-press
  await sleep(80);
  assert.ok(pressed.isConnected, 'the pressed price is still on the page');
  pressed.dispatchEvent(new w.MouseEvent('pointerup', { bubbles: true }));
  await sleep(320);
  assert.equal(pressed.isConnected, false, 'the board catches up once the finger lifts');

  // Today: pick a price, open the slip, stake 20, place it.
  assert.ok($$('.game').length > 0, 'games on the board');
  const odd = $$('button.odd').find((b) => !b.classList.contains('off') && !b.disabled);
  const openBefore = S.bets.filter((b) => b.status === 'open').length;
  await click(odd);
  await click($('.slipbar'));
  assert.match($('.sheet').textContent, /Single|parlay/);
  const stake = $('#stake');
  stake.value = '20';
  stake.dispatchEvent(new w.Event('input', { bubbles: true }));
  const segs = $$('.sheet .shift .seg i');
  assert.equal(segs.length, 8, 'an 8-hour shift');
  assert.equal(segs[0].style.width, '100%', '20 T is 2 hours 30 minutes at 8 T an hour: two hours full');
  assert.equal(segs[1].style.width, '100%');
  assert.equal(segs[2].style.width, '50%', 'and half of the third');
  // A bet going in gets its ticket with a Placed stamp (looks only; here animations are stand-ins).
  const anims = [];
  w.HTMLElement.prototype.animate = function () { const a = { onfinish: null, oncancel: null }; anims.push(a); return a; };
  await click(byText('.sheet button.btn', 'Place bet'));
  await sleep(400);
  assert.equal(S.bets.filter((b) => b.status === 'open').length, openBefore + 1, 'bet placed');
  assert.match($('.ticket')?.textContent || '', /Placed/, 'the ticket gets its Placed stamp');
  assert.ok($('nav.bot [data-tab="bets"]'), 'the ticket has My Bets to slide into');
  for (const a of anims) a.onfinish?.();
  assert.equal($('.ticket'), null, 'and it is gone once it lands');
  delete w.HTMLElement.prototype.animate;
  assert.ok(S.ledger.some((e) => e.kind === 'bet' && e.delta === -20), 'stake taken');
  assert.ok(S.bets[0].dart, 'Dart made a pick too');

  // A live score redraws Today but leaves the dock alone, so a tap on a tab isn't lost.
  const dockBtn = $('nav.bot button');
  (await import('../js/ui/state.js')).changed('games'); await sleep(50);
  assert.equal($('nav.bot button'), dockBtn, 'the dock stays put through a score update');

  // Play opens on the lobby: a tile for each game, the live jackpot on Slots.
  await click(byText('nav.bot button', 'Play'));
  assert.notEqual($('nav.bot button'), dockBtn, 'the dock redraws for a new tab');
  const { GAMES, potText } = await import('../js/ui/casino.js');
  const { changed: ping } = await import('../js/ui/state.js');
  assert.deepEqual($$('.lobby .ltile .lt-name').map((el) => el.textContent), GAMES.map(([, n]) => n), 'a tile for each game, in order');
  assert.ok($('.lobby.enter'), 'the tiles rise in when Play opens');
  assert.deepEqual($$('.lobby .ltile').map((el) => el.style.getPropertyValue('--i')), GAMES.map((g, i) => String(i)), 'the tiles rise one after another');
  assert.deepEqual($$('.lc-slot').map((el) => el.style.getPropertyValue('--a')), GAMES.map((g, i) => (i * 72) + 'deg'), 'each game stands at its own place on the ring');
  assert.equal($('.lt-slots [data-pot]').textContent, potText(), 'the Slots tile shows the shared jackpot');
  assert.ok(!$('.plk-root') && !$('.lstrip'), 'no game and no strip until one is picked');
  assert.match($('.lobby').style.getPropertyValue('--t0'), /^-\d+ms$/, 'the motifs run off one clock');
  S.jackpot = { ...S.jackpot, pot: 4321.5 };
  ping('jackpot'); await sleep(50);
  assert.equal($('.lt-slots [data-pot]').textContent, '4,321.5 T', 'the jackpot updates in place');
  const tile = $('.ltile.lt-plinko');
  ping('me'); await sleep(50);
  assert.equal($('.ltile.lt-plinko'), tile, 'a balance update keeps the same tiles, so a tap is never lost');
  await sleep(900);
  assert.ok(!$('.lobby.enter'), 'the rise plays once');

  // On the showcase ring only the front game opens; a tap on a side game turns it forward.
  await click($$('.lc-dot')[0]); await sleep(700);
  assert.ok($('.lc-slot.front .lt-plinko'), 'a dot turns its game to the front');
  await click($('.ltile.lt-baccarat'));
  assert.ok(!$('.lstrip'), 'a side game does not open on a tap');
  await sleep(700);
  assert.ok($('.lc-slot.front .lt-baccarat'), 'it turns to the front instead');
  await click($$('.lc-dot')[0]); await sleep(700);

  // Play: open Plinko from its tile, drop a ball and let it land.
  await click($('.ltile.lt-plinko'));
  assert.ok($('.lstrip .ls-plinko.on'), 'the strip marks Plinko');
  assert.ok($('.gview.genter'), 'the game slides in');
  const stripBtn = $('.lstrip .ls-bj');
  ping('me'); await sleep(50);
  assert.equal($('.lstrip .ls-bj'), stripBtn, 'the strip stays put through a redraw too');
  assert.ok(!$('.gview.genter'), 'and the slide plays once');
  const board = $('.plk-root');
  assert.ok(board, "Gemini's plinko board");
  assert.deepEqual($$('.plk-stake-btn').map((b) => Number(b.dataset.stake)), (await import('../js/core/plinko.js')).STAKES, 'stakes from our engine');
  assert.equal($$('main').length, 1, 'the board brings no second <main>');
  assert.equal($('button.sndb').textContent, 'Sound off', 'sound starts off');
  await click($('button.sndb'));
  assert.equal($('button.sndb').textContent, 'Sound on');
  await click($('button.sndb'));
  assert.equal($('button.sndb').textContent, 'Sound off');
  const drop = $('.plk-drop-btn');
  (await import('../js/ui/state.js')).changed('clock'); await sleep(50);
  assert.equal($('.plk-drop-btn'), drop, 'the clock leaves Plinko alone');
  const dropsNow = () => $('.plkm .pstats .v').textContent;
  const dropsBefore = dropsNow();
  await click(drop);
  assert.ok($('.plk-air-dot-on'), 'a ball in the air');
  await sleep(300);
  assert.ok(S.ledger.some((e) => e.kind === 'plinko'), 'plinko result saved');
  assert.equal(dropsNow(), dropsBefore, 'the stats wait for the ball');
  await sleep(2300);
  assert.equal(Number(dropsNow()), Number(dropsBefore) + 1, 'the stats count the drop once it lands');
  assert.equal($('.plk-root'), board, 'the same board after the drop');
  assert.equal($$('.plk-hist-pill').length, 1, 'the drop is in the history');
  assert.match($('.plk-banner').textContent, /Won \+|Not this drop\./, 'the result shows');
  assert.equal((S.hidden || 0) + (await import('../js/ui/state.js')).playsHeld(), 0, 'nothing held back after landing');

  // Blackjack on Gemini's table: add a chip, deal, stand until the hand ends.
  await click(byText('.lstrip button', 'Blackjack'));
  const felt = $('.hb-bj-root');
  assert.ok(felt, 'the blackjack table is up');
  const { liveWallet } = await import('../js/ui/state.js');
  assert.equal(Number($('.hb-bj-root [data-el="balance"]').textContent.replace(/,/g, '')), Math.round(liveWallet().b * 10) / 10,
    'the table shows the balance at once, not counting up from zero');
  const { balanceTick } = await import('../js/ui/state.js');
  const bjBal = () => Number($('.hb-bj-root [data-el="balance"]').textContent.replace(/,/g, '').replace(/T$/, ''));
  const nowB = Math.round(liveWallet().b * 10) / 10;
  balanceTick(nowB + 0.1);
  assert.equal(bjBal(), Math.round((nowB + 0.1) * 10) / 10, 'pay ticking in reaches the open table at once, the same number as the header');
  balanceTick(nowB);
  assert.equal($$('main').length, 1, 'the table brings no second <main>');
  await click($('[data-chip="5"]'));
  assert.match($('[data-el="bet"]').textContent, /^15$/, 'a 5 chip adds to the 10 T bet');
  await click($('[data-action="deal"]'));
  for (let i = 0; i < 60 && !$('[data-panel="result"].is-active'); i++) {
    const stand = $('[data-panel="playing"].is-active [data-action="stand"]');
    if (stand && !stand.disabled) await click(stand); else await sleep(150);
  }
  assert.ok($('[data-panel="result"].is-active'), 'the hand finished');
  assert.equal(S.hidden || 0, 0, 'the balance shows the result once the dealer is done');
  assert.equal(S.held || null, null, 'no payout still held back');
  await sleep(450); // the table counts up to a win over 360 ms
  assert.equal(bjBal(), Math.round(liveWallet().b * 10) / 10, 'the table and the wallet agree after the hand');
  assert.ok($$('.hb-card').length >= 4, 'cards on the table');
  assert.ok($('.hb-result-banner.is-show'), 'the result shows');
  assert.ok(S.ledger.some((e) => e.kind === 'casino' && e.game === 'bj' && e.rounds === 1), 'hand recorded');
  assert.equal(S.me.stats.bjRounds, 1);
  (await import('../js/ui/state.js')).changed('me'); await sleep(80);
  assert.equal($('.hb-bj-root'), felt, 'a redraw keeps the same table');
  await click($('[data-action="rebet"]'));
  await sleep(100);
  assert.ok($('[data-panel="betting"].is-active'), 'Same Bet goes back to betting');
  assert.match($('[data-el="bet"]').textContent, /^15$/, 'with the same bet');
  assert.equal($$('.hb-card').length, 0, 'and a clear table');

  // Roulette on Gemini's wheel: a 5 chip on 17, a 5 chip on red and a corner, then spin.
  await click(byText('.lstrip button', 'Roulette'));
  const wheel = $('.hbr-root');
  assert.ok(wheel, 'the roulette table is up');
  assert.equal($$('main').length, 1, 'the table brings no second <main>');
  await click($('.hbr-cell[data-number="17"]'));
  await click($('.hbr-cell[aria-label="Bet RED"]'));
  await click($('.hbr-split-dot[aria-label="Corner bet 17, 18, 20, 21"]'));
  assert.match($('.hbr-root [data-el="bet"]').textContent, /^15 T$/, 'three 5 T chips on the table');
  assert.equal($$('.hbr-root .hbr-chip-badge').length, 3, 'each bet shows its chip');
  const before = S.ledger.length;
  await click($('.hbr-root [data-el="btn-spin"]'));
  assert.ok($('.hbr-root[data-phase="spinning"]'), 'the wheel spins');
  for (let i = 0; i < 80 && !$('.hbr-root[data-phase="result"]'); i++) await sleep(100);
  await sleep(100);
  assert.ok($('.hbr-root[data-phase="result"]'), 'the ball lands');
  assert.equal(S.ledger.length, before + 1, 'one spin recorded');
  assert.ok(S.ledger.some((e) => e.kind === 'casino' && e.game === 'roulette' && e.rounds === 1), 'spin recorded');
  assert.equal(S.me.stats.rouletteRounds, 1);
  assert.equal((S.hidden || 0) + (await import('../js/ui/state.js')).playsHeld(), 0, 'the balance shows the result once the ball is down');
  assert.ok($('.hbr-history .hbr-pill'), 'the number shows in Recent');
  assert.match($('.hbr-banner').dataset.tone, /win|loss|info/, 'the result shows');
  if ($('.hbr-banner').dataset.tone === 'loss') assert.match($('.hbr-banner').textContent, /Not this spin\./);
  (await import('../js/ui/state.js')).changed('me'); await sleep(80);
  assert.equal($('.hbr-root'), wheel, 'a redraw keeps the same table');
  await click($('.hbr-root [data-el="btn-clear"]'));
  assert.match($('.hbr-root [data-el="bet"]').textContent, /^0 T$/, 'Clear takes the chips off');
  await click($('.hbr-root [data-el="btn-rebet"]'));
  assert.match($('.hbr-root [data-el="bet"]').textContent, /^15 T$/, 'Rebet puts the same bets back');
  assert.equal($$('.hbr-root .hbr-chip-badge').length, 3);

  // Baccarat on Gemini's table: a 5 chip on Banker and one on Dragon 7, then deal.
  await click(byText('.lstrip button', 'Baccarat'));
  const bac = $('.bac-root');
  assert.ok(bac, 'the baccarat table is up');
  assert.equal($$('main').length, 1, 'the table brings no second <main>');
  await click($('.bac-spot[data-spot="banker"]'));
  await click($('.bac-spot[data-spot="dragon7"]'));
  assert.match($('.bac-root [data-el="bet"]').textContent, /^10 T$/, 'two 5 T chips on the table');
  assert.equal($$('.bac-root .bac-chip-badge').length, 2, 'each bet shows its chip');
  const bcBefore = S.ledger.length;
  await click($('.bac-root [data-el="btn-deal"]'));
  assert.ok($('.bac-root[data-phase="dealing"]'), 'the cards come out');
  for (let i = 0; i < 80 && !$('.bac-root[data-phase="result"]'); i++) await sleep(100);
  assert.ok($('.bac-root[data-phase="result"]'), 'the hand finishes');
  assert.ok($$('.bac-card').length >= 4, 'baccarat cards shown');
  assert.equal(S.ledger.length, bcBefore + 1, 'one hand recorded');
  assert.ok(S.ledger.some((e) => e.kind === 'casino' && e.game === 'baccarat' && e.rounds === 1), 'baccarat hand recorded');
  assert.equal(S.me.stats.baccaratRounds, 1);
  assert.equal((S.hidden || 0) + (await import('../js/ui/state.js')).playsHeld(), 0, 'the balance shows the result once the cards are up');
  assert.ok($('.bac-road-wrap .bac-bead'), 'the hand shows on the road');
  assert.match($('.bac-score-pill[data-el="score-player"]').textContent, /^\d$/, 'the Player total shows');
  assert.match($('.bac-banner').dataset.tone, /win|loss|info/, 'the result shows');
  if ($('.bac-banner').dataset.tone === 'loss') assert.match($('.bac-banner').textContent, /Not this hand\./);
  (await import('../js/ui/state.js')).changed('me'); await sleep(80);
  assert.equal($('.bac-root'), bac, 'a redraw keeps the same table');
  await click($('.bac-root [data-el="btn-clear"]'));
  assert.match($('.bac-root [data-el="bet"]').textContent, /^0 T$/, 'Clear takes the chips off');
  assert.equal($$('.bac-card').length, 0, 'and clears the cards for the next hand');
  await click($('.bac-root [data-el="btn-rebet"]'));
  assert.match($('.bac-root [data-el="bet"]').textContent, /^10 T$/, 'Same Bet puts the same bets back');
  assert.equal($$('.bac-root .bac-chip-badge').length, 2);

  // Slots on Gemini's cabinets: one spin on each machine, and Vault Rush adds to the shared jackpot.
  const SL = await import('../js/core/slots.js');
  await click(byText('.lstrip button', 'Slots'));
  assert.ok($('.slt-root[data-machine="fruit"]'), 'Fruit Stand cabinet');
  assert.equal($$('.slt-reel').length, 3, 'three reels');
  assert.equal($$('main').length, 1, 'the cabinet brings no second <main>');
  assert.deepEqual($$('.slt-stake-btn').map((b) => Number(b.textContent)), SL.MACHINES.fruit.stakes, 'stakes from the engine');
  await click($('.slt-root [data-el="btn-info"]'));
  assert.deepEqual($$('.slt-pay-row').map((r) => [r.children[0].textContent, r.children[1].textContent]), SL.MACHINES.fruit.table, 'paytable from the engine');
  await click($('.slt-root [data-el="modal-close"]'));
  await click(byText('.slt-stake-btn', '2'));
  assert.match($('.slt-root [data-el="stake"]').textContent, /^2 T$/, 'stake picked');
  const spinDone = async () => { for (let i = 0; i < 300 && $('.slt-spin-btn').disabled; i++) await sleep(100); assert.equal($('.slt-spin-btn').disabled, false, 'the spin finishes'); };
  // The first spin runs at full speed; the rest with reduced motion, to keep the test quick.
  await click($('.slt-spin-btn'));
  assert.equal($('.slt-spin-btn').disabled, true, 'Spin waits for the reels');
  assert.ok($$('.sltm .tabs button').every((b) => b.disabled), 'machines stay put mid-spin');
  await spinDone();
  assert.equal((S.hidden || 0) + (await import('../js/ui/state.js')).playsHeld(), 0, 'the balance shows the result once the reels stop');
  assert.match($('.slt-banner').dataset.tone, /win|loss|info/, 'the result shows');
  if ($('.slt-banner').dataset.tone === 'loss') assert.match($('.slt-banner').textContent, /Not this spin\./);
  const fruitRoot = $('.slt-root');
  (await import('../js/ui/state.js')).changed('me'); await sleep(80);
  assert.equal($('.slt-root'), fruitRoot, 'a redraw keeps the same cabinet');
  const reduce = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  w.matchMedia = reduce; globalThis.matchMedia = reduce;
  for (const [id, name, reels] of [['coral', 'Coral Coast', 5], ['comet', 'Comet Dial', 3], ['vault', 'Vault Rush', 3]]) {
    await click(byText('.sltm .tabs button', name));
    assert.ok($(`.slt-root[data-machine="${id}"]`), `${name} cabinet`);
    assert.equal($$('.slt-reel').length, reels, `${name} reels`);
    await click($('.slt-spin-btn'));
    await spinDone();
    assert.equal((S.hidden || 0) + (await import('../js/ui/state.js')).playsHeld(), 0, `${name}: the balance shows the result`);
  }
  delete w.matchMedia; delete globalThis.matchMedia;
  assert.ok($('.slt-jackpot-val'), 'jackpot shown');
  for (const g of ['fruit', 'coral', 'comet', 'vault']) {
    assert.equal(S.me.stats[`${g}Rounds`], 1, `${g} spin counted`);
    assert.ok(S.ledger.some((e) => e.kind === 'casino' && e.game === g), `${g} spin recorded`);
  }
  assert.ok(S.jackpot.pot >= 250, 'the pot holds at least its seed');
  const vaultRoot = $('.slt-root');
  S.jackpot = { ...S.jackpot, pot: 999.5 };
  (await import('../js/ui/state.js')).changed('jackpot');
  await sleep(500);
  assert.equal($('.slt-root'), vaultRoot, 'the jackpot updates without redrawing the cabinet');
  assert.equal($('.slt-jackpot-val').textContent, '999.5 T');

  // The strip's first button goes back to every game; the cabinets stay as they were.
  await click($('.lstrip .ls-all'));
  assert.ok($('.lobby.enter') && !$('.lstrip') && !$('.slt-root'), 'back on the lobby');
  assert.equal($('.lt-slots [data-pot]').textContent, '999.5 T', 'the tile has the same jackpot as the cabinet');
  await sleep(900); await click($$('.lc-dot')[4]); await sleep(700);
  await click($('.ltile.lt-slots'));
  assert.equal($('.slt-root'), vaultRoot, 'Slots reopens on the same cabinet');

  // 1v1: send a Clash Royale challenge.
  const send = byText('button.btn', 'Challenge');
  if (send) { await click(send); await sleep(300); assert.ok(S.duels.length >= 1, 'duel created'); }

  // My Bets shows the open bet.
  await click(byText('nav.bot button', 'My Bets'));
  assert.ok($$('.bet').length >= 1, 'bet card shown');

  // Wallet: chart, box score, Pocket goal.
  await click(byText('nav.bot button', 'Wallet'));
  assert.ok($('#hero-bal'), 'balance hero');
  assert.ok($('canvas.chart'), 'chart');
  assert.ok($('#hb-pay .pfill'), 'next T of pay filling up');
  await sleep(1100);
  assert.match($('#hb-pay .left').textContent, /^in \d+m \d\ds$/, 'counts down to the next T');
  const canvas = $('.cbox canvas.chart');
  canvas.rg = { lo: 0, hi: 1000 }; // jsdom has no canvas to paint, so give it a scale
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 340, height: 180 });
  finger(sized($('.cbox'), 340, 180), 'pointerdown', 200);
  assert.match($('.cbox .stip').textContent, /You .* T.*Steady .* T/, 'chart reading shows both lines');
  assert.ok(byText('b', 'Box score'));
  await click(byText('button.chipb', 'Pin a goal'));
  $('#pin-name').value = 'Sneakers';
  $('#pin-dollars').value = '120';
  await click(byText('button.btn', 'Pin it'));
  await sleep(300);
  assert.deepEqual(S.me.settings.pin, { name: 'Sneakers', dollars: 120 });

  // Kept it: what the kept dollars grow to at 10% a year.
  await click(byText('nav.bot button', 'Kept it'));
  assert.ok($('.kept-hero'), 'kept hero');
  assert.match($('.kept-hero').textContent, /[$]65[.]00/);
  const slider = $('input.horizon');
  slider.value = '20';
  slider.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.match(w.document.querySelector('main').textContent, /In 20 years/);
  assert.match($('.mile').textContent, /In 20 years, enough for/, 'what it could turn into');
  await sleep(50);
  finger(sized($('.kchart'), 320, 150), 'pointerdown', 316);
  assert.match($('.kchart .stip').textContent, /In 20 yrs·[$][\d,]+/, 'reading the curve at the end');
  assert.match($('.fine').textContent, /10% a year/);

  // Replay the pulse from the header.
  await click($('button.replay'));
  assert.ok($('.intro'), 'pulse replays');
  await click(byText('.intro button', 'Let'));
  await sleep(400);

  // Tap an "i" and see its note.
  await click($('button.i'));
  assert.ok($('.tip'), 'tip opens');

  const open = S.bets.find((b) => b.status === 'open');
  open.status = 'lost';
  const { changed } = await import('../js/ui/state.js');
  changed('bets');
  await sleep(120);
  assert.match($('.toast.calm')?.textContent || '', /didn't land this time/, 'a loss is a quiet note');
  assert.equal($('.toast.win'), null);

  assert.deepEqual(errors.map(String), []);
});
