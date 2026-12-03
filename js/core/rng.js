// Secure randomness for the casino games. Every deal, spin and reel stop comes from here.
export function cryptoU32() {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0];
}

/** A whole number from 0 to n-1 with no bias (rejection sampling). */
export function randInt(n, u32 = cryptoU32) {
  if (!(n >= 1 && n <= 2 ** 32)) throw new Error('bad range');
  const lim = 2 ** 32 - (2 ** 32 % n);
  for (;;) { const r = u32(); if (r < lim) return r % n; }
}

/** Fisher–Yates, in place. */
export function shuffle(arr, u32 = cryptoU32) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(i + 1, u32);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** A small seeded source for tests and simulations (not for play). */
export function seeded(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s; };
}
