// Four slot machines. Each spin picks one stop per reel with the secure random source; everything
// else (the symbols shown, line wins, free spins, the prize dial) follows from those stops.
// The return (RTP) each machine shows is worked out exactly from its reel strips in test/slots.test.mjs.
import { randInt, cryptoU32 } from './rng.js';

const round2 = (x) => Math.round(x * 100) / 100;

/** Place `n` copies of `sym` evenly through `arr`, so no two land within three stops of each other
 *  when the strip is long enough. */
function spreadIn(arr, sym, n) {
  if (!n) return arr;
  const total = arr.length + n;
  const at = new Set(Array.from({ length: n }, (_, i) => Math.floor(((i + 0.5) * total) / n)));
  const out = [];
  let k = 0;
  for (let i = 0; i < total; i++) out.push(at.has(i) ? sym : arr[k++]);
  return out;
}

/** Build a reel strip from symbol counts. Symbols take turns so the same one rarely sits next to
 *  itself; blanks ('-') and the symbols named in `spread` (scatters) are then spaced out evenly. */
export function buildStrip(counts, { spread = [] } = {}) {
  const left = { ...counts };
  const syms = [];
  const held = ['-', ...spread];
  let more = true;
  while (more) {
    more = false;
    for (const s of Object.keys(left)) if (left[s] > 0 && !held.includes(s)) { syms.push(s); left[s]--; more = true; }
  }
  return held.reduce((arr, s) => spreadIn(arr, s, left[s] || 0), syms);
}

// ---------- 1. Fruit Stand: classic three reels, one line ----------
const FRUIT_SYMS = { '7': 'Seven', BB: 'Double Bar', B: 'Bar', BL: 'Bell', GR: 'Grapes', LM: 'Lemon', CH: 'Cherry', '-': 'Blank' };
const FRUIT_3 = { '7': 300, BB: 80, B: 40, CH: 30, BL: 20, GR: 14, LM: 10 };
const isBar = (s) => s === 'B' || s === 'BB';
function fruitPay([a, b, c]) {
  if (a === b && b === c && FRUIT_3[a]) return FRUIT_3[a];
  if (isBar(a) && isBar(b) && isBar(c)) return 10;
  if (a === 'CH' && b === 'CH') return 5;
  if (a === 'CH') return 2;
  return 0;
}

// ---------- 3. Comet Dial: three reels, a comet on the third reel spins the prize dial ----------
const COMET_SYMS = { RO: 'Rocket', PN: 'Planet', MO: 'Moon', ST: 'Star', CO: 'Comet', '-': 'Blank' };
const COMET_3 = { RO: 100, PN: 40, MO: 20, ST: 10 };
export const DIAL = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 50];
function cometPay([a, b, c]) {
  if (c === 'CO') return 0; // the dial pays instead
  if (a === b && b === c && COMET_3[a]) return COMET_3[a];
  if ([a, b, c].every((s) => s !== '-')) return 3;
  return 0;
}

// ---------- 4. Vault Rush: three reels, three vaults win the shared jackpot ----------
const VAULT_SYMS = { VA: 'Vault', GM: 'Gem', BG: 'Bag', CN: 'Coin', KY: 'Key', '-': 'Blank' };
const VAULT_3 = { GM: 50, BG: 25, CN: 12, KY: 8 };
export const JACKPOT = { seed: 250, contribution: 0.03, fullStake: 25 };
function vaultPay(line) {
  const v = line.filter((s) => s === 'VA').length;
  if (v === 3) return 0; // the jackpot pays instead
  const [a, b, c] = line;
  if (a === b && b === c && VAULT_3[a]) return VAULT_3[a];
  if (v === 2) return 4;
  if (v === 1) return 1;
  return 0;
}

// ---------- 2. Coral Coast: five reels, 20 lines, wilds and free spins ----------
const CORAL_SYMS = { W: 'Wild Wave', S: 'Pearl Chest', OC: 'Octopus', TU: 'Turtle', FI: 'Fish', CR: 'Crab', A: 'A', K: 'K', Q: 'Q', J: 'J', T: '10' };
// Line pays for 3, 4 and 5 in a row from the left, in multiples of the line bet (total bet / 20).
const CORAL_PAY = {
  OC: [0, 0, 0, 25, 100, 500], TU: [0, 0, 0, 20, 75, 250], FI: [0, 0, 0, 15, 50, 150], CR: [0, 0, 0, 10, 40, 120],
  A: [0, 0, 0, 5, 20, 80], K: [0, 0, 0, 5, 15, 60], Q: [0, 0, 0, 4, 12, 50], J: [0, 0, 0, 3, 10, 40], T: [0, 0, 0, 3, 8, 30],
};
// Pearl Chests anywhere: 3, 4 or 5 pay 2x, 10x or 50x the total bet and start 10 free spins at 3x.
const CORAL_SCATTER = [0, 0, 0, 2, 10, 50];
export const FREE = { spins: 10, mult: 3, cap: 100 };
export const LINES = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [1, 0, 1, 2, 1],
  [1, 2, 1, 0, 1], [0, 1, 1, 1, 0], [2, 1, 1, 1, 2], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2],
  [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 0, 2, 0, 0], [2, 2, 0, 2, 2], [0, 2, 0, 2, 0],
];

/** The best left-to-right win on one line. Wilds stand in for anything but the Pearl Chest. */
export function coralLine(l) {
  const sym = l.find((s) => s !== 'W');
  if (!sym || sym === 'S') return null;
  let n = 0;
  while (n < 5 && (l[n] === sym || l[n] === 'W')) n++;
  const mult = CORAL_PAY[sym]?.[n] || 0;
  return mult ? { sym, n, mult } : null;
}

const coralEdge = { OC: 1, TU: 2, FI: 2, CR: 2, A: 2, K: 3, Q: 3, J: 3, T: 3, S: 1 };
export const MACHINES = {
  fruit: {
    name: 'Fruit Stand', kind: 'classic', rtp: 0.951, syms: FRUIT_SYMS, stakes: [1, 2, 5, 10, 25],
    reels: [6, 5, 4].map((CH) => buildStrip({ '7': 1, BB: 1, B: 3, BL: 3, GR: 2, LM: 1, CH, '-': 9 })),
    pay: fruitPay,
    table: [['7 7 7', '300x'], ['Double Bar x3', '80x'], ['Bar x3', '40x'], ['Cherry x3', '30x'], ['Bell x3', '20x'], ['Grapes x3', '14x'], ['Lemon x3', '10x'], ['Any three bars', '10x'], ['Cherry, Cherry', '5x'], ['Cherry on the first reel', '2x']],
  },
  coral: {
    name: 'Coral Coast', kind: 'video', rtp: 0.951, syms: CORAL_SYMS, stakes: [1, 2, 5, 10, 25],
    // Wild Waves only on the middle three reels; one Pearl Chest per reel, spaced so a reel shows at most one.
    reels: [0, 1, 2, 3, 4].map((i) => buildStrip(i === 0 || i === 4 ? coralEdge : { ...coralEdge, W: 3 }, { spread: ['S'] })),
    table: [
      ['Octopus', '25 · 100 · 500'], ['Turtle', '20 · 75 · 250'], ['Fish', '15 · 50 · 150'], ['Crab', '10 · 40 · 120'],
      ['A', '5 · 20 · 80'], ['K', '5 · 15 · 60'], ['Q', '4 · 12 · 50'], ['J', '3 · 10 · 40'], ['10', '3 · 8 · 30'],
      ['Wild Wave, reels 2 to 4', 'stands in for all but the chest'],
      ['Pearl Chest 3 · 4 · 5 anywhere', '2x · 10x · 50x bet'], ['3 or more Pearl Chests', '10 free spins at 3x'],
    ],
  },
  comet: {
    name: 'Comet Dial', kind: 'dial', rtp: 0.952, syms: COMET_SYMS, stakes: [1, 2, 5, 10, 25],
    reels: [
      buildStrip({ RO: 2, PN: 2, MO: 4, ST: 6, '-': 11 }),
      buildStrip({ RO: 2, PN: 2, MO: 4, ST: 6, '-': 11 }),
      buildStrip({ RO: 2, PN: 2, MO: 4, ST: 6, CO: 1, '-': 19 }),
    ],
    pay: cometPay,
    table: [['Rocket x3', '100x'], ['Planet x3', '40x'], ['Moon x3', '20x'], ['Star x3', '10x'], ['Any three space symbols', '3x'], ['Comet on reel 3', 'spins the Prize Dial'], ['Prize Dial', '2x to 50x']],
  },
  vault: {
    name: 'Vault Rush', kind: 'jackpot', rtp: 0.92, syms: VAULT_SYMS, stakes: [1, 5, 10, 25],
    reels: [0, 1, 2].map(() => buildStrip({ VA: 2, GM: 1, BG: 2, CN: 4, KY: 7, '-': 3 })),
    pay: vaultPay,
    table: [['Vault x3', 'the jackpot'], ['Gem x3', '50x'], ['Bag x3', '25x'], ['Coin x3', '12x'], ['Key x3', '8x'], ['Any two Vaults', '4x'], ['Any one Vault', '1x'], ['Every spin', '3% into the jackpot']],
  },
};

const window3 = (strip, stop) => [0, 1, 2].map((r) => strip[(stop + r) % strip.length]);

/** One base-game spin of Coral Coast: the grid, line wins and scatter count. */
function coralSpin(m, u32) {
  const stops = m.reels.map((r) => randInt(r.length, u32));
  const grid = m.reels.map((r, i) => window3(r, stops[i]));
  const lines = [];
  LINES.forEach((rows, i) => {
    const w = coralLine(rows.map((row, reel) => grid[reel][row]));
    if (w) lines.push({ line: i, rows, ...w });
  });
  const scatters = grid.flat().filter((s) => s === 'S').length;
  return { stops, grid, lines, scatters };
}

/**
 * Spin a machine for `stake` T. Returns what to show and `payout`, the total coming back
 * (0 when nothing wins). For Vault Rush, `jackpot` is true when three Vaults land; the share
 * of the pot is paid inside the wallet transaction.
 */
export function spin(id, stake, u32 = cryptoU32) {
  const m = MACHINES[id];
  if (!m || !(stake > 0)) throw new Error('spin');
  if (m.kind === 'video') {
    const base = coralSpin(m, u32);
    let mult = base.lines.reduce((s, l) => s + l.mult, 0) / 20 + CORAL_SCATTER[Math.min(5, base.scatters)];
    const free = [];
    let left = base.scatters >= 3 ? FREE.spins : 0;
    while (left > 0 && free.length < FREE.cap) {
      left--;
      const f = coralSpin(m, u32);
      const fm = (f.lines.reduce((s, l) => s + l.mult, 0) / 20) * FREE.mult + CORAL_SCATTER[Math.min(5, f.scatters)];
      if (f.scatters >= 3) left += FREE.spins;
      free.push({ ...f, win: round2(fm * stake) });
      mult += fm;
    }
    return { id, stake, ...base, free, payout: round2(mult * stake) };
  }
  const stops = m.reels.map((r) => randInt(r.length, u32));
  const grid = m.reels.map((r, i) => window3(r, stops[i]));
  const line = grid.map((col) => col[1]);
  let mult = m.pay(line);
  const out = { id, stake, stops, grid, line, mult };
  if (m.kind === 'dial' && line[2] === 'CO') {
    const seg = randInt(DIAL.length, u32);
    out.dial = { seg, mult: DIAL[seg] };
    mult += DIAL[seg];
  }
  if (m.kind === 'jackpot') {
    out.jackpot = line.every((s) => s === 'VA');
    out.share = Math.min(1, stake / JACKPOT.fullStake);
    out.contribution = round2(stake * JACKPOT.contribution);
  }
  return { ...out, payout: round2(mult * stake) };
}

// ---------- exact returns, used by the tests and shown in each paytable ----------

/** Exact return of a three-reel machine (jackpot excluded), from every combination of stops. */
export function classicRtp(m) {
  const [r1, r2, r3] = m.reels;
  let sum = 0;
  for (const a of r1) for (const b of r2) for (const c of r3) {
    sum += m.pay([a, b, c]);
    if (m.kind === 'dial' && c === 'CO') sum += DIAL.reduce((s, d) => s + d, 0) / DIAL.length;
  }
  return sum / (r1.length * r2.length * r3.length);
}

/** Chance that one spin of Vault Rush lands three Vaults. */
export function vaultHitChance(m = MACHINES.vault) {
  return m.reels.reduce((p, r) => p * r.filter((s) => s === 'VA').length / r.length, 1);
}

/** Exact return of Coral Coast: line wins, Pearl Chest pays and free spins (without the cap). */
export function coralRtp(m = MACHINES.coral) {
  const freq = m.reels.map((r) => {
    const f = {};
    for (const s of r) f[s] = (f[s] || 0) + 1 / r.length;
    return Object.entries(f);
  });
  // Every line sees one random stop per reel, so each line's expected win is the same.
  let line = 0;
  const walk = (i, syms, p) => {
    if (i === 5) { const w = coralLine(syms); if (w) line += p * w.mult; return; }
    for (const [s, q] of freq[i]) walk(i + 1, [...syms, s], p * q);
  };
  walk(0, [], 1);
  // Chests are spaced so a reel shows at most one: chance per reel is 3 x count / length.
  const pc = m.reels.map((r) => (3 * r.filter((s) => s === 'S').length) / r.length);
  let dist = [1];
  for (const p of pc) {
    const next = new Array(dist.length + 1).fill(0);
    dist.forEach((q, k) => { next[k] += q * (1 - p); next[k + 1] += q * p; });
    dist = next;
  }
  const scatterPay = dist.reduce((s, q, k) => s + q * CORAL_SCATTER[k], 0);
  const trigger = dist.slice(3).reduce((s, q) => s + q, 0);
  // Value of one batch of free spins, counting batches started again inside it.
  const perFree = line * FREE.mult + scatterPay;
  const batch = (FREE.spins * perFree) / (1 - FREE.spins * trigger);
  return { line, scatterPay, trigger, freeValue: batch, rtp: line + scatterPay + trigger * batch };
}
