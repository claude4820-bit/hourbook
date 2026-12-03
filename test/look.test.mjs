// The new screens' math: Kept it growth, Game of the Day picking, and the Wallet chart's range.
import test from 'node:test';
import assert from 'node:assert/strict';
import { grow, keptValue, weekly, KEPT_RATE, YEAR } from '../js/core/kept.js';
import { winProb, bestGame } from '../js/ui/today.js';
import { range } from '../js/ui/chart.js';

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('Kept it grows at 10% a year, compounded', () => {
  assert.equal(KEPT_RATE, 0.1);
  near(grow(100, 0), 100);
  near(grow(100, 1), 110);
  near(grow(100, 10), 259.37);
  near(grow(100, -3), 100); // never shrinks for a date in the future
});

test('each kept amount grows from its own date', () => {
  const now = Date.UTC(2026, 11, 1);
  const entries = [
    { kind: 'here', dollars: 100, at: now - YEAR },      // a year old
    { kind: 'here', dollars: 50, at: now },               // just now
    { kind: 'here', dollars: 0, at: now - YEAR },         // ignored
    { kind: 'here', dollars: 20, at: now + YEAR },        // a future date counts as today
  ];
  const v = keptValue(entries, now);
  near(v.kept, 170);
  near(v.worth, 110 + 50 + 20);
  const ahead = keptValue(entries, now, 1);
  near(ahead.worth, 121 + 55 + 22);
  assert.deepEqual(keptValue([], now), { kept: 0, worth: 0 });
});

test('weekly what-if: $25 a week for 10 years', () => {
  const w = weekly(25, 10);
  assert.equal(w.put, 13000);
  near(w.worth, 21758, 5);
  assert.ok(w.worth > w.put);
  assert.deepEqual(weekly(0, 10), { put: 0, worth: 0 });
  assert.deepEqual(weekly(25, 0), { put: 0, worth: 0 });
});

const now = Date.UTC(2026, 11, 1, 20);
const team = (id, sport, ml, extra = {}) => ({
  id, sport, start: now + 3600e3, status: 'pre',
  home: { abbr: 'H' + id }, away: { abbr: 'A' + id },
  odds: { ml: { home: ml[0], away: ml[1] }, spread: { line: -3 }, total: { line: 200 } }, ...extra,
});

test('win probability: no-vig moneyline, spread fallback, fights', () => {
  const p = winProb(team('1', 'nba', [-150, 130]));
  near(p.a + p.b, 1, 1e-9);
  assert.ok(p.b > p.a, 'the favorite at home is more likely');
  const even = winProb(team('2', 'nba', [-110, -110]));
  near(even.a, 0.5, 1e-9);
  const sp = winProb({ sport: 'nfl', home: {}, away: {}, odds: { spread: { line: -7 } } });
  assert.ok(sp.b > 0.7 && sp.b < 0.8, `home -7 in the NFL is a clear favorite (${sp.b})`);
  const fight = winProb({ sport: 'boxing', a: {}, b: {}, fight: { odds: { a: -220, b: 180 } } });
  assert.ok(fight.a > fight.b);
  assert.equal(winProb({ sport: 'nba', home: {}, away: {}, odds: {} }), null);
  assert.equal(winProb(null), null);
});

test('Game of the Day: NFL first, then the closest game', () => {
  const lopsided = team('a', 'nba', [-900, 600]);
  const close = team('b', 'nba', [-110, -110]);
  assert.equal(bestGame([lopsided, close], now).id, 'b');
  const nfl = team('c', 'nfl', [-300, 240]);
  assert.equal(bestGame([lopsided, close, nfl], now).id, 'c');
  // Games already over or underway lose to one still to start.
  const live = { ...team('d', 'nfl', [-110, -110]), status: 'in', start: now - 3600e3 };
  assert.equal(bestGame([live, close], now).id, 'b');
  assert.equal(bestGame([live], now).id, 'd');
  assert.equal(bestGame([], now), null);
});

test('Wallet chart range fits the lines instead of forcing zero in', () => {
  const r = range([1200, 1250, 1230]);
  assert.ok(r.lo > 1100 && r.lo < 1200, `low end sits near the data (${r.lo})`);
  assert.ok(r.hi > 1250 && r.hi < 1300);
  const flat = range([500, 500]);
  assert.ok(flat.hi - flat.lo >= 24, 'a flat week still gets some height');
  const neg = range([-300, 200]);
  assert.ok(neg.lo < -300 && neg.hi > 200);
  assert.equal(range([]), null);
});

test('the friend-graph share is something Firestore will store', async () => {
  const { peerPayload, peerSource } = await import('../js/ui/days.js');
  const { S } = await import('../js/ui/state.js');
  const t0 = Date.UTC(2026, 10, 28);
  const ledger = Array.from({ length: 400 }, (_, i) => ({ ts: t0 + i * 900e3, b: 360 + i * 0.37 }));
  const me = { name: 'Ram', wallet: { b: 500, t: t0, earned: 0, saveInt: 0, debtInt: 0 } }; // no tz or createdAt yet
  const p = peerPayload(me, ledger, t0 + 400 * 900e3);
  const bad = [];
  (function walk(v, path, inArray) {
    if (v === undefined) bad.push(`${path} is undefined`);
    else if (Array.isArray(v)) { if (inArray) bad.push(`${path} is a list inside a list`); v.forEach((x, i) => walk(x, `${path}[${i}]`, true)); }
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`, false);
  })(p, 'payload', false);
  assert.deepEqual(bad, []);
  assert.ok(p.pts.length <= 161 && p.pts.length > 100);
  // And it reads back as the other player's day.
  S.peer = p;
  const src = peerSource();
  assert.equal(src.name, 'Ram');
  assert.equal(src.pts.at(-1).ts, p.pts.at(-1).t);
  assert.equal(src.pts.at(-1).b, p.pts.at(-1).b);
  S.peer = null;
});

test('Kept it milestones: what the money covers and what comes next', async () => {
  const { milestoneOf } = await import('../js/ui/kept.js');
  const small = milestoneOf(30);
  assert.equal(small.got, null);
  assert.equal(small.next, 'a good dinner out');
  near(small.pct, 0.6);
  const mid = milestoneOf(300);
  assert.equal(mid.got, 'a new pair of sneakers');
  assert.equal(mid.next, 'good headphones');
  assert.equal(mid.at, 400);
  near(mid.pct, 0.6);
  const top = milestoneOf(60000);
  assert.equal(top.got, 'real breathing room');
  assert.equal(top.next, null);
  assert.equal(top.pct, 1);
});

test('touch reading picks the nearest point', async () => {
  const { nearest } = await import('../js/ui/scrub.js');
  const pts = [{ x: 0 }, { x: 10 }, { x: 25 }, { x: 40 }];
  assert.equal(nearest(pts, 17).x, 10);
  assert.equal(nearest(pts, 18).x, 25);
  assert.equal(nearest(pts, 99).x, 40);
  assert.equal(nearest([], 5), null);
});

test("Gemini's additions are looks only: no money, bets or saving in them", async () => {
  const { readFile } = await import('node:fs/promises');
  for (const f of ['motion.js', 'scrub.js', 'plinkofx.js']) {
    const src = await readFile(new URL(`../js/ui/${f}`, import.meta.url), 'utf8');
    const from = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
    for (const m of from) assert.ok(['./dom.js', './fx.js', './format.js'].includes(m), `${f} imports ${m}`);
    assert.doesNotMatch(src, /fetch\(|import\(|db\(\)|firebase|innerHTML/, `${f} stays on the page`);
  }
});

test("Gemini's blackjack table is looks only: no imports, network, saving or randomness", async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../js/ui/bjtable.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\bimport\b|fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|cookie|Math\.random|crypto|eval\(|new Function|db\(\)|firebase/, 'bjtable.js stays on the page');
  assert.doesNotMatch(src, /<(main|header|footer|section)\b/, 'no page landmarks inside the app');
  const exported = [...src.matchAll(/^export\s+(?:function|const|let)\s+(\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(exported, ['mount']);
});

test("Gemini's baccarat table is looks only: no imports, network, saving or randomness", async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../js/ui/bctable.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\bimport\b|fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|cookie|Math\.random|crypto|eval\(|new Function|db\(\)|firebase|https?:|url\(/, 'bctable.js stays on the page');
  assert.doesNotMatch(src, /<(main|header|footer|section|nav|aside)\b/, 'no page landmarks inside the app');
  // The only dash left is the empty score marker; none sits in a sentence.
  const dashed = src.split('\n').filter((l) => l.includes('—')).map((l) => l.replace(/<[^>]*>|'|;|el\.textContent =|elScore\w+\.textContent =/g, '').trim());
  assert.ok(dashed.every((l) => l === '—'), `dashes in its words: ${dashed.filter((l) => l !== '—').join(' | ')}`);
  const exported = [...src.matchAll(/^export\s+(?:function|const|let)\s+(\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(exported, ['mount']);
  // Every payout label matches what js/core/baccarat.js pays.
  const BC = await import('../js/core/baccarat.js');
  const ours = { player: 'player', tie: 'tie', banker: 'banker', panda8: 'panda', dragon7: 'dragon', playerPair: 'ppair', bankerPair: 'bpair' };
  for (const m of src.matchAll(/^\s+(\w+):\s+\{ spot: '(\w+)',.*payout: '([\d:]+)'/gm)) {
    assert.equal(m[3], BC.SPOTS[ours[m[2]]].pays, `${m[2]} label`);
    delete ours[m[2]];
  }
  assert.deepEqual(ours, {}, 'all seven labels checked');
  // Its classes all start with bac-, so nothing it styles can reach the other games.
  const start = src.indexOf('style.textContent = `') + 'style.textContent = `'.length;
  const css = src.slice(start, src.indexOf('document.head.appendChild(style)')).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/^([^\s@}][^{]*)\{/gm)) {
    for (const sel of m[1].split(',')) assert.match(sel.trim(), /^\.bac-|^\d+%|^from|^to/, `selector ${sel.trim()}`);
  }
});

test("Gemini's slot cabinets are looks only: no imports, network, saving or randomness", async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../js/ui/sltable.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\bimport\b|fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|cookie|Math\.random|crypto|eval\(|new Function|db\(\)|firebase|https?:|url\(/, 'sltable.js stays on the page');
  assert.doesNotMatch(src, /<(main|header|footer|section|nav|aside)\b/, 'no page landmarks inside the app');
  assert.doesNotMatch(src, /[–—]/, 'no dashes in its words');
  const exported = [...src.matchAll(/^export\s+(?:function|const|let)\s+(\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(exported, ['mount']);
  const SL = await import('../js/core/slots.js');
  // The prize dial's twelve segments are the engine's, in the same order.
  assert.deepEqual(JSON.parse(src.match(/DIAL_MULTIPLIERS = Object\.freeze\((\[[^\]]*\])\)/)[1]), SL.DIAL);
  // Every symbol the engine can land has its own art on that machine.
  for (const [id, m] of Object.entries(SL.MACHINES)) {
    const at = src.indexOf(`if (machine === '${id}') {`);
    assert.ok(at > 0, `${id} art`);
    const part = src.slice(at, src.indexOf('default:', at));
    for (const s of Object.keys(m.syms)) if (s !== '-') assert.ok(part.includes(`case '${s}':`), `${id} ${s} art`);
  }
  // Its classes all start with slt-, so nothing it styles can reach Plinko or the other tables.
  const start = src.indexOf('style.textContent = `') + 'style.textContent = `'.length;
  const css = src.slice(start, src.indexOf('document.head.appendChild(style)')).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/^([^\s@}][^{]*)\{/gm)) {
    for (const sel of m[1].split(',')) assert.match(sel.trim(), /^\.slt-|^\d+%|^from|^to/, `selector ${sel.trim()}`);
  }
});

test("Gemini's Plinko board is looks only, with our rows and multipliers", async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../js/ui/plktable.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\bimport\b|fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|cookie|Math\.random|crypto|eval\(|new Function|db\(\)|firebase|https?:|url\(/, 'plktable.js stays on the page');
  assert.doesNotMatch(src, /<(main|header|footer|section|nav|aside)\b/, 'no page landmarks inside the app');
  assert.doesNotMatch(src, /[–—]/, 'no dashes in its words');
  const exported = [...src.matchAll(/^export\s+(?:function|const|let)\s+(\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(exported, ['PLINKO_MULTIPLIERS', 'mount']);
  const PL = await import('../js/core/plinko.js');
  const UI = await import('../js/ui/plktable.js');
  assert.deepEqual([...UI.PLINKO_MULTIPLIERS], PL.MULTS, 'the slots show our multipliers');
  assert.equal(Number(src.match(/^const ROWS = (\d+);/m)[1]), PL.ROWS, 'and our rows of pegs');
  // Its classes all start with plk-, so nothing it styles can reach the slots or the other tables.
  const start = src.indexOf('style.textContent = `') + 'style.textContent = `'.length;
  const css = src.slice(start, src.indexOf('document.head.appendChild(style)')).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/^([^\s@}][^{]*)\{/gm)) {
    for (const sel of m[1].split(',')) assert.match(sel.trim(), /^\.plk-|^\d+%|^from|^to/, `selector ${sel.trim()}`);
  }
});

test("Gemini's roulette table is looks only: no imports, network, saving or randomness", async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../js/ui/rltable.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\bimport\b|fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|cookie|Math\.random|crypto|eval\(|new Function|db\(\)|firebase|https?:|url\(/, 'rltable.js stays on the page');
  assert.doesNotMatch(src, /<(main|header|footer|section)\b/, 'no page landmarks inside the app');
  const exported = [...src.matchAll(/^export\s+(?:function|const|let)\s+(\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(exported, ['AMERICAN_WHEEL_ORDER', 'RED_NUMBERS', 'getPocketColor', 'normalizePocket', 'mount']);
  // Its classes all start with hbr-, so nothing it styles can reach Plinko, slots or blackjack.
  const start = src.indexOf('style.textContent = `') + 'style.textContent = `'.length;
  const css = src.slice(start, src.indexOf('document.head.appendChild(style)')).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/^([^\s@}][^{]*)\{/gm)) {
    for (const sel of m[1].split(',')) assert.match(sel.trim(), /^\.hbr-|^\d+%|^from|^to/, `selector ${sel.trim()}`);
  }
});
