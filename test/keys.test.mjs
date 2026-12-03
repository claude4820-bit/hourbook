// The demo and the real game keep their saved tables apart on the same phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDemo, saveKey } from '../js/ui/state.js';

const real = { firebase: { apiKey: 'AIza-test' } };

test('the demo is the copy with no config, or ?demo in the address', () => {
  assert.equal(isDemo('', real), false, 'the real site');
  assert.equal(isDemo('?demo', real), true, '?demo on the real site');
  assert.equal(isDemo('?x=1&demo&v=abc', real), true);
  assert.equal(isDemo('?demonstrate', real), false, 'only the word demo');
  assert.equal(isDemo('', { firebase: null }), true, 'a copy built with no config (the preview)');
});

test('real keys stay as they were, so nobody loses a hand in progress', () => {
  assert.equal(saveKey('hourbook-bj', false), 'hourbook-bj');
  assert.equal(saveKey('hourbook-bj', true), 'hourbook-bj-demo');
  const src = readFileSync(new URL('../js/ui/casino.js', import.meta.url), 'utf8');
  for (const k of ['bj', 'roulette', 'baccarat', 'slots']) assert.match(src, new RegExp(`_KEY = saveKey\\('hourbook-${k}'\\)`), `${k} goes through saveKey`);
  assert.doesNotMatch(src, /localStorage\.(get|set)Item\('hourbook/, 'no table saves under a fixed key');
});
