// Hourbook feed job. Runs on GitHub Actions every 20 minutes:
// 1) keeps the two-player allow list and security rules in place,
// 2) pulls today's NFL, NBA and UFC games from ESPN and fight lines from The Odds API,
// 3) settles open bets and pays winners into the time wallet.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getSecurityRules } from 'firebase-admin/security-rules';
import { parseTeamScoreboard, parseUfcScoreboard, scoreboardUrl } from './espn.mjs';
import { FIGHT_KEYS, oddsUrl, eventsUrl, shouldBuy, attachFightOdds, boxingGames } from './oddsapi.mjs';
import { planSettle, gameIdsOf, pickFree5 } from './settlejob.mjs';
import { applyDelta } from '../js/core/wallet.js';
import { localParts, startOfLocalDay, nextLocalMidnight, localDateKey, DAY, HOUR } from '../js/core/time.js';

const HOME_TZ = 'America/New_York';
const now = Date.now();
const log = (...a) => console.log(new Date().toISOString(), ...a);

function env(name, required = true) {
  const v = process.env[name];
  if (required && !v) throw new Error(`Missing secret ${name}`);
  return v;
}

const missing = ['FIREBASE_SERVICE_ACCOUNT', 'PLAYERS'].filter((k) => !process.env[k]);
if (missing.length) { log(`Waiting for setup: ${missing.join(', ')} not set yet.`); process.exit(0); }
let account;
try { account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT); } catch {
  console.error('FIREBASE_SERVICE_ACCOUNT is not valid JSON. Paste the whole downloaded key file into the secret.');
  process.exit(1);
}
initializeApp({ credential: cert(account) });
const db = getFirestore();
db.settings({ ignoreUndefinedProperties: true });

async function getJson(url, tries = 2) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'hourbook-feed' } });
      if (r.ok) return { json: await r.json(), headers: r.headers };
      log('HTTP', r.status, url.replace(/apiKey=[^&]+/, 'apiKey=***'));
    } catch (e) { log('fetch failed', String(e)); }
  }
  return { json: null, headers: null };
}

// ---------- 1. players and rules ----------
async function syncPlayers() {
  const list = (env('PLAYERS') || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (list.length < 1) throw new Error('PLAYERS needs host email, then player email');
  const batch = db.batch();
  list.forEach((email, i) => batch.set(db.doc(`allow/${email}`), { role: i === 0 ? 'host' : 'player' }));
  const existing = await db.collection('allow').get();
  for (const d of existing.docs) if (!list.includes(d.id)) batch.delete(d.ref);
  await batch.commit();
}

async function syncRules(meta) {
  const src = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const hash = createHash('sha256').update(src).digest('hex').slice(0, 16);
  if (meta.rulesHash === hash) return null;
  try {
    await getSecurityRules().releaseFirestoreRulesetFromSource(src);
    log('rules released', hash);
    return hash;
  } catch (e) {
    log('could not release rules (paste firestore.rules in the console instead):', e.message);
    return null;
  }
}

// ---------- 2. games ----------
function ymd(ms) {
  const p = localParts(ms, HOME_TZ);
  return `${p.y}${String(p.m).padStart(2, '0')}${String(p.d).padStart(2, '0')}`;
}

async function fetchEspn() {
  const days = [now - DAY, now, now + DAY].map(ymd);
  const games = [];
  for (const sport of ['nfl', 'nba', 'ufc']) {
    for (const d of days) {
      const { json } = await getJson(scoreboardUrl(sport, d));
      if (!json) continue;
      games.push(...(sport === 'ufc' ? parseUfcScoreboard(json) : parseTeamScoreboard(json, sport)));
    }
  }
  const byId = new Map(games.map((g) => [g.id, g]));
  return [...byId.values()];
}

/**
 * Buy fight lines sparingly (1 credit per call). The free /events list, read hourly, says when
 * the next fight is; shouldBuy() spends only when one is within 36 hours and paces the month.
 */
async function fightOdds(meta) {
  const key = env('ODDS_API_KEY', false);
  const out = { ufc: meta.odds_ufc?.events || [], boxing: meta.odds_boxing?.events || [] };
  if (!key) return { out, updates: {} };
  const updates = {};
  const day = new Date(now).toISOString().slice(0, 10);
  let spent = meta.oddsSpent?.day === day ? meta.oddsSpent.n : 0;
  let remaining = Number(meta.oddsRemaining ?? 500);
  for (const [sport, sk] of Object.entries(FIGHT_KEYS)) {
    let sched = meta[`events_${sport}`];
    if (!sched || now - (sched.at || 0) >= HOUR) {
      const { json } = await getJson(eventsUrl(sk, key), 1);
      if (Array.isArray(json)) {
        const times = json.map((e) => Date.parse(e.commence_time)).filter((t) => t > now - 6 * HOUR && t < now + 3 * DAY).sort((x, y) => x - y);
        sched = { at: now, times };
        updates[`events_${sport}`] = sched;
      }
    }
    const next = (sched?.times || []).find((t) => t > now);
    const cached = meta[`odds_${sport}`] || {};
    if (!shouldBuy({ sport, now, next, lastBuy: cached.at || 0, spent, remaining })) continue;
    const { json, headers } = await getJson(oddsUrl(sk, key), 1);
    if (!Array.isArray(json)) continue;
    spent++;
    const slim = json.filter((e) => Date.parse(e.commence_time) < now + 3 * DAY).map((e) => ({
      id: e.id, commence_time: e.commence_time, home_team: e.home_team, away_team: e.away_team,
      bookmakers: (e.bookmakers || []).slice(0, 3).map((b) => ({ key: b.key, markets: (b.markets || []).filter((m) => m.key === 'h2h') })),
    }));
    out[sport] = slim;
    updates[`odds_${sport}`] = { at: now, events: slim };
    const rem = headers?.get('x-requests-remaining');
    remaining = rem != null ? Number(rem) : remaining - 1;
    updates.oddsRemaining = remaining;
    updates.oddsSpent = { day, n: spent };
    log('odds', sport, slim.length, 'events, cost', headers?.get('x-requests-last') ?? '?', 'credits left', remaining);
  }
  return { out, updates };
}

// Key order differs between what Firestore returns and what the parsers build, so compare sorted.
const canon = (v) => (Array.isArray(v) ? v.map(canon)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => k !== 'updatedAt' && v[k] !== undefined).map((k) => [k, canon(v[k])]))
    : v);
const stable = (g) => JSON.stringify(canon(g));

async function upsertGames(games) {
  const refs = games.map((g) => db.doc(`games/${g.id}`));
  const snaps = refs.length ? await db.getAll(...refs) : [];
  let writes = 0;
  const batch = db.batch();
  snaps.forEach((s, i) => {
    const g = games[i];
    const old = s.exists ? s.data() : null;
    // Keep the last pre-game lines once a game starts (ESPN drops them).
    if (old?.odds && !g.odds) g.odds = old.odds;
    if (old?.fight?.odds && g.fight && !g.fight.odds) g.fight.odds = old.fight.odds;
    // Same prices as last time: keep the old stamp so the game isn't rewritten every run.
    const fo = old?.fight?.odds, fn = g.fight?.odds;
    if (fo && fn && fo.a === fn.a && fo.b === fn.b) fn.at = fo.at;
    // Boxing results are tapped in by the host; never overwrite them.
    if (old?.fight?.result && g.sport === 'boxing') { g.fight.result = old.fight.result; g.status = old.status; }
    if (g.sport === 'boxing' && !old?.fight?.result && g.status === 'in' && now - g.start > 48 * HOUR) g.status = 'canceled';
    if (old && stable({ ...old }) === stable({ ...old, ...g })) return;
    batch.set(refs[i], { ...g, updatedAt: now }, { merge: true });
    writes++;
  });
  if (writes) await batch.commit();
  log('games', games.length, 'written', writes);
}

/** Boxing games we already stored that the odds feed no longer lists still move from pre to in. */
async function ageBoxing() {
  const q = await db.collection('games').where('sport', '==', 'boxing').where('status', 'in', ['pre', 'in']).get();
  const batch = db.batch();
  let n = 0;
  for (const d of q.docs) {
    const g = d.data();
    if (g.status === 'pre' && g.start <= now) { batch.update(d.ref, { status: 'in', updatedAt: now }); n++; }
    else if (g.status === 'in' && !g.fight?.result && now - g.start > 48 * HOUR) { batch.update(d.ref, { status: 'canceled', updatedAt: now }); n++; }
  }
  if (n) await batch.commit();
}

// ---------- 3. settle ----------
async function settleAll() {
  const users = await db.collection('users').get();
  for (const u of users.docs) {
    const open = await u.ref.collection('bets').where('status', '==', 'open').get();
    const dartOpen = await u.ref.collection('bets').where('dart.status', '==', 'open').get();
    const bets = new Map();
    for (const d of [...open.docs, ...dartOpen.docs]) bets.set(d.id, { ref: d.ref, ...d.data() });
    if (!bets.size) continue;
    const ids = gameIdsOf([...bets.values()]);
    const snaps = await db.getAll(...ids.map((id) => db.doc(`games/${id}`)));
    const games = {};
    snaps.forEach((s) => { if (s.exists) games[s.id] = s.data(); });
    for (const bet of bets.values()) {
      const plan = planSettle(bet, games, now);
      if (!plan) continue;
      await db.runTransaction(async (tx) => {
        const [bs, us] = await Promise.all([tx.get(bet.ref), tx.get(u.ref)]);
        const fresh = bs.data();
        const again = planSettle(fresh, games, now); // idempotent: recompute inside the transaction
        if (!again) return;
        const user = us.data();
        const paying = fresh.status === 'open' && again.status && again.status !== 'open';
        tx.update(bet.ref, again);
        if (paying) {
          const w = applyDelta(user.wallet, again.payout, now, user.tz || HOME_TZ);
          tx.update(u.ref, {
            wallet: w,
            'stats.betReturned': FieldValue.increment(again.payout),
            [`stats.${again.status}`]: FieldValue.increment(1),
          });
          tx.set(u.ref.collection('ledger').doc(), { ts: now, kind: 'settle', betId: bs.id, delta: again.payout, b: w.b, status: again.status });
        }
      });
      log('settled', u.id.slice(0, 6), bet.ref.id, plan.status || 'progress', plan.payout ?? '');
    }
  }
}

// ---------- 4. Free 5 ----------
async function free5(games) {
  const dayStart = startOfLocalDay(now, HOME_TZ);
  const key = localDateKey(now, HOME_TZ);
  const ref = db.doc(`free5/${key}`);
  const s = await ref.get();
  if (s.exists && s.data().games?.length) return;
  const ids = pickFree5(games, dayStart, nextLocalMidnight(now, HOME_TZ));
  if (ids.length >= 3) await ref.set({ games: ids, day: key, createdAt: now }, { merge: true });
}

// ---------- main ----------
const metaRef = db.doc('meta/feed');
const meta = (await metaRef.get()).data() || {};
await syncPlayers();
const rulesHash = await syncRules(meta);
let games = await fetchEspn();
const { out: fights, updates } = await fightOdds(meta);
// A problem with fight odds must never stop games, scores and bets from updating.
try { attachFightOdds(games, fights.ufc); } catch (e) { log('fight odds skipped:', e.message); }
try { games.push(...boxingGames(fights.boxing, now)); } catch (e) { log('boxing skipped:', e.message); }
await upsertGames(games);
await ageBoxing();
await settleAll();
await free5(games);
await metaRef.set({ ...updates, ...(rulesHash ? { rulesHash } : {}), lastRun: now }, { merge: true });
log('done');
process.exit(0);
