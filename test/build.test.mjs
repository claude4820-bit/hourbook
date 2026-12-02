// The FIREBASE_CONFIG secret may be pasted from a phone in several shapes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseConfig } from '../tools/build-site.mjs';

const KEY = 'AIzaSyA1234567890abcdefghijklmnopqrstuv';
const want = { apiKey: KEY, authDomain: 'hb.firebaseapp.com', projectId: 'hb', storageBucket: 'hb.firebasestorage.app', messagingSenderId: '123', appId: '1:123:web:abc' };

test('reads plain JSON', () => {
  assert.deepEqual(parseConfig(JSON.stringify(want)), want);
});

test('reads the snippet Firebase shows, with imports and comments', () => {
  const s = `// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "${KEY}",
  authDomain: "hb.firebaseapp.com", // where sign-in lives
  projectId: "hb",
  storageBucket: "hb.firebasestorage.app",
  messagingSenderId: "123",
  appId: "1:123:web:abc",
  measurementId: "G-XYZ"
};
// Initialize Firebase
const app = initializeApp(firebaseConfig);`;
  assert.deepEqual(parseConfig(s), want);
});

test('reads phone copies: curly quotes, no-break spaces, single line, no braces', () => {
  const curly = `const firebaseConfig = { apiKey: “${KEY}”, authDomain: “hb.firebaseapp.com”, projectId: ‘hb’, storageBucket: "hb.firebasestorage.app", messagingSenderId: "123", appId: "1:123:web:abc" };`;
  assert.deepEqual(parseConfig(curly), want);
  const bare = `apiKey: "${KEY}",\nauthDomain: "hb.firebaseapp.com",\nprojectId: "hb",\nstorageBucket: "hb.firebasestorage.app",\nmessagingSenderId: "123",\nappId: "1:123:web:abc"`;
  assert.deepEqual(parseConfig(bare), want);
});

test('explains a hidden key or a missing field without printing values', () => {
  assert.throws(() => parseConfig(JSON.stringify({ ...want, apiKey: '••••••••' })), /hidden apiKey/);
  assert.throws(() => parseConfig('{"apiKey":"x"}'), /missing authDomain, projectId, appId/);
  assert.equal(parseConfig(''), null);
});
