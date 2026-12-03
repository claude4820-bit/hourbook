import test from 'node:test';
import assert from 'node:assert/strict';
import { signInPlace, signInError } from '../js/ui/signin.js';

const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const CHROME_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';
const INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0';
const ANDROID_WV = 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36';

test('the gate sends people to a real browser only when the Google window cannot open', () => {
  assert.equal(signInPlace(SAFARI), null);
  assert.equal(signInPlace(CHROME_IOS), null);
  assert.equal(signInPlace(SAFARI, true), 'home');
  assert.equal(signInPlace(INSTAGRAM), 'app');
  assert.equal(signInPlace(ANDROID_WV), 'app');
});

test('sign-in errors say what to do next', () => {
  assert.match(signInError('auth/popup-blocked'), /Tap Sign in again/);
  assert.match(signInError('auth/operation-not-supported-in-this-environment'), /Safari or Chrome/);
  assert.match(signInError('other'), /Try again/);
});

test('sign-in never falls back to the redirect way', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../js/data/firebase.js', import.meta.url), 'utf8');
  assert.ok(!/signInWithRedirect/.test(src));
});
