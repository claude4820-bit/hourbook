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

  // First visit of the day: the daily pulse opens over everything, then the welcome sheet.
  assert.equal(S.auth, 'in');
  assert.ok($('.intro'), 'daily pulse shown');
  assert.ok($('.intro canvas'), 'pulse graph');
  assert.ok(S.peer, 'the other player is there for the second line');
  await click(byText('.intro button', 'Let'));
  await sleep(400);
  assert.equal($('.intro'), null, 'pulse closes');
  assert.match($('.sheet')?.textContent || '', /Welcome to Hourbook/);
  assert.match($('#hb-bal').textContent, /T$/);
  await click(byText('.sheet button', 'Let'));
  assert.equal($('.sheet'), null);

  // Today: Game of the Day hero and both day graphs.
  assert.ok($('.gotd'), 'game of the day');
  assert.ok($('.gotd .wp'), 'win-probability bar');
  assert.equal($$('.dcard').length, 2, 'your day and your friend\'s day');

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
  await click(byText('.sheet button.btn', 'Place bet'));
  await sleep(400);
  assert.equal(S.bets.filter((b) => b.status === 'open').length, openBefore + 1, 'bet placed');
  assert.ok(S.ledger.some((e) => e.kind === 'bet' && e.delta === -20), 'stake taken');
  assert.ok(S.bets[0].dart, 'Dart made a pick too');

  // Play: drop a Plinko ball and let it land.
  await click(byText('nav.bot button', 'Play'));
  assert.ok($('canvas.board'), 'plinko board');
  await click(byText('button.btn', 'Drop'));
  await sleep(2600);
  assert.ok(S.ledger.some((e) => e.kind === 'plinko'), 'plinko result saved');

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
  assert.match($('.fine').textContent, /10% a year/);

  // Replay the pulse from the header.
  await click($('button.replay'));
  assert.ok($('.intro'), 'pulse replays');
  await click(byText('.intro button', 'Let'));
  await sleep(400);

  // Tap an "i" and see its note.
  await click($('button.i'));
  assert.ok($('.tip'), 'tip opens');

  assert.deepEqual(errors.map(String), []);
});
