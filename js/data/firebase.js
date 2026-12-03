// Firebase-backed store: Google sign-in + Firestore. Same interface as demo.js.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut as fbSignOut,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, doc, collection, getDoc, setDoc, updateDoc, onSnapshot,
  query, where, orderBy, limit, runTransaction, increment,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { newWallet, applyDelta, START_BALANCE } from '../core/wallet.js';
import { localDateKey, DAY } from '../core/time.js';
import { JACKPOT } from '../core/slots.js';

export function createFirebaseStore(config) {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = initializeFirestore(app, { localCache: persistentLocalCache() });
  let S, changed, uid = null, unsubs = [], hostUnsubs = [], jackpotUnsub = null;
  let queue = Promise.resolve();
  const serial = (fn) => (queue = queue.then(fn, fn));

  const userRef = () => doc(db, 'users', uid);
  const sub = (u) => unsubs.push(u);
  const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';
  const ledger = (tx, entry) => tx.set(doc(collection(db, 'users', uid, 'ledger')), entry);

  function stopAll() { for (const u of [...unsubs, ...hostUnsubs]) u(); unsubs = []; hostUnsubs = []; }

  async function ensureUser(user) {
    const email = (user.email || '').toLowerCase();
    let allow;
    try { allow = await getDoc(doc(db, 'allow', email)); } catch (e) {
      if (e?.code === 'permission-denied') throw new Error('Setup isn\'t finished: the game\'s security rules aren\'t published yet.');
      throw e;
    }
    if (!allow.exists()) return null;
    const role = allow.data().role;
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const now = Date.now();
    if (!snap.exists()) {
      await setDoc(ref, {
        name: (user.displayName || email).split(' ')[0], email, role, tz: tz(), createdAt: now, lastSeen: now,
        wallet: newWallet(now), stats: {}, settings: { wage: 15, sharing: false, pin: null },
      });
      await setDoc(doc(collection(ref, 'ledger')), { ts: now, kind: 'start', delta: START_BALANCE, b: START_BALANCE });
    } else {
      const d = snap.data();
      const patch = { lastSeen: now, role };
      if (d.tz !== tz()) patch.tz = tz();
      S.prevSeen = d.lastSeen || now;
      await updateDoc(ref, patch);
    }
    return role;
  }

  function listen(role) {
    const fail = (e) => {
      console.error(e);
      S.auth = 'error';
      S.error = e?.code === 'permission-denied' ? 'Your data couldn\'t be read. The security rules may not be published yet.' : String(e?.message || e);
      changed('auth');
    };
    const warn = (e) => console.warn(e);
    sub(onSnapshot(userRef(), (s) => { S.me = { uid, ...s.data() }; changed('me'); }, fail));
    sub(onSnapshot(query(collection(db, 'users', uid, 'bets'), orderBy('placedAt', 'desc'), limit(200)), (q) => {
      S.bets = q.docs.map((d) => ({ id: d.id, ...d.data() })); changed('bets');
    }, fail));
    sub(onSnapshot(query(collection(db, 'users', uid, 'ledger'), where('ts', '>=', Date.now() - 35 * DAY), orderBy('ts')), (q) => {
      S.ledger = q.docs.map((d) => d.data()); changed('ledger');
    }, warn));
    sub(onSnapshot(query(collection(db, 'duels'), orderBy('createdAt', 'desc'), limit(40)), (q) => {
      S.duels = q.docs.map((d) => ({ id: d.id, ...d.data() })); changed('duels');
    }, warn));
    sub(onSnapshot(query(collection(db, 'users', uid, 'private'), orderBy('at', 'desc'), limit(300)), (q) => {
      S.priv = q.docs.map((d) => ({ id: d.id, ...d.data() })); changed('priv');
    }, warn));
    // The other player's day card: name, wallet and the last week of balances, nothing else.
    sub(onSnapshot(collection(db, 'peers'), (q) => {
      const other = q.docs.find((d) => d.id !== uid);
      S.peer = other ? other.data() : null; changed('peer');
    }, warn));
    if (role === 'host') {
      sub(onSnapshot(collection(db, 'users'), (q) => {
        const other = q.docs.find((d) => d.id !== uid);
        if (!other) return;
        S.friend = { uid: other.id, ...other.data() };
        changed('friend');
        if (!hostUnsubs.length) {
          hostUnsubs.push(onSnapshot(query(collection(db, 'users', other.id, 'ledger'), where('ts', '>=', Date.now() - 35 * DAY), orderBy('ts')), (l) => {
            S.friendLedger = l.docs.map((d) => d.data()); changed('friend');
          }));
          hostUnsubs.push(onSnapshot(query(collection(db, 'users', other.id, 'bets'), orderBy('placedAt', 'desc'), limit(60)), (b) => {
            S.friendBets = b.docs.map((d) => ({ id: d.id, ...d.data() })); changed('friend');
          }));
        }
      }));
    }
  }

  let gamesUnsub = null, free5Unsub = null;
  return {
    kind: 'firebase',
    start(state, onChange) {
      S = state; changed = onChange;
      onAuthStateChanged(auth, async (user) => {
        stopAll();
        if (!user) { uid = null; S.auth = 'out'; changed('auth'); return; }
        S.auth = 'checking'; changed('auth');
        try {
          const role = await ensureUser(user);
          if (!role) { S.auth = 'denied'; S.email = user.email; changed('auth'); return; }
          uid = user.uid; S.uid = uid; S.role = role; S.auth = 'in';
          listen(role);
          changed('auth');
        } catch (e) {
          console.error(e); S.auth = 'error'; S.error = String(e.message || e); changed('auth');
        }
      });
    },
    async signIn() {
      const p = new GoogleAuthProvider();
      // Popup only: the redirect way breaks on iPhones, because Safari keeps the sign-in page's
      // storage apart from this site's and shows "missing initial state".
      try { await signInWithPopup(auth, p); } catch (e) {
        const code = e.code || '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
        throw e;
      }
    },
    signOut: () => fbSignOut(auth),

    watchGames(from, to) {
      if (gamesUnsub) gamesUnsub();
      gamesUnsub = onSnapshot(query(collection(db, 'games'), where('start', '>=', from), where('start', '<', to)), (q) => {
        S.games = new Map(q.docs.map((d) => [d.id, d.data()])); changed('games');
      });
    },
    watchFree5(day) {
      if (free5Unsub) free5Unsub();
      free5Unsub = onSnapshot(doc(db, 'free5', day), (s) => { S.free5 = s.exists() ? { id: s.id, ...s.data() } : null; changed('free5'); });
    },

    placeBet: ({ legs, stake, dec, boosted, dart, title, here }) => serial(async () => {
      const now = Date.now();
      const betRef = doc(collection(db, 'users', uid, 'bets'));
      await runTransaction(db, async (tx) => {
        const u = (await tx.get(userRef())).data();
        const w = applyDelta(u.wallet, -stake, now, u.tz);
        const patch = { wallet: w, 'stats.betStaked': increment(stake), 'stats.bets': increment(1) };
        if (boosted) patch.boostDay = localDateKey(now, u.tz);
        tx.update(userRef(), patch);
        tx.set(betRef, { legs, stake, dec, boosted: !!boosted, title, placedAt: now, status: 'open', ...(dart ? { dart } : {}), ...(here ? { here } : {}) });
        ledger(tx, { ts: now, kind: 'bet', betId: betRef.id, delta: -stake, b: w.b });
      });
      if (here) await setDoc(doc(collection(db, 'users', uid, 'private')), { kind: 'here', dollars: here, betId: betRef.id, at: now });
      return betRef.id;
    }),

    plinko: (stake, payout) => serial(async () => {
      const now = Date.now();
      await runTransaction(db, async (tx) => {
        const u = (await tx.get(userRef())).data();
        const w = applyDelta(u.wallet, payout - stake, now, u.tz);
        tx.update(userRef(), {
          wallet: w, 'stats.plinkoStaked': increment(stake), 'stats.plinkoReturned': increment(payout), 'stats.drops': increment(1),
        });
        tx.set(doc(db, 'users', uid, 'ledger', `p-${Math.floor(now / 60000)}`),
          { ts: now, kind: 'plinko', delta: increment(payout - stake), drops: increment(1), b: w.b }, { merge: true });
      });
    }),

    // Casino tables and slots: stake leaves the wallet now, payout comes back now.
    // A blackjack hand takes its bet on the deal, doubles and splits when made, and pays at the end.
    casino: (game, { stake = 0, payout = 0, round = false }) => serial(async () => {
      const now = Date.now();
      await runTransaction(db, async (tx) => {
        const u = (await tx.get(userRef())).data();
        const w = applyDelta(u.wallet, payout - stake, now, u.tz);
        const patch = { wallet: w, 'stats.casinoStaked': increment(stake), 'stats.casinoReturned': increment(payout) };
        if (round) patch[`stats.${game}Rounds`] = increment(1);
        tx.update(userRef(), patch);
        tx.set(doc(db, 'users', uid, 'ledger', `c-${game}-${Math.floor(now / 60000)}`),
          { ts: now, kind: 'casino', game, delta: increment(payout - stake), rounds: increment(round ? 1 : 0), b: w.b }, { merge: true });
      });
    }),

    // Vault Rush: the spin, its 3% into the shared jackpot and any jackpot win settle together.
    // Returns the jackpot amount won (0 on most spins).
    vault: ({ stake, payout, contribution, share, hit }) => serial(async () => {
      const now = Date.now();
      let won = 0;
      await runTransaction(db, async (tx) => {
        const jref = doc(db, 'jackpot', 'pot');
        const j = (await tx.get(jref)).data() || {};
        const u = (await tx.get(userRef())).data();
        const seed = j.seed ?? JACKPOT.seed;
        const pot = (j.pot ?? seed) + contribution;
        won = hit ? Math.round(pot * share * 100) / 100 : 0;
        const back = payout + won;
        const w = applyDelta(u.wallet, back - stake, now, u.tz);
        tx.update(userRef(), {
          wallet: w, 'stats.casinoStaked': increment(stake), 'stats.casinoReturned': increment(back), 'stats.vaultRounds': increment(1),
          ...(won ? { 'stats.jackpots': increment(1) } : {}),
        });
        tx.set(doc(db, 'users', uid, 'ledger', `c-vault-${Math.floor(now / 60000)}`),
          { ts: now, kind: 'casino', game: 'vault', delta: increment(back - stake), rounds: increment(1), b: w.b }, { merge: true });
        tx.set(jref, {
          pot: Math.round(Math.max(seed, pot - won) * 100) / 100, seed, updatedAt: now,
          ...(won ? { lastWin: { uid, name: u.name, amount: won, ts: now } } : {}),
        }, { merge: true });
      });
      return won;
    }),
    // Both players see the jackpot grow. Started when Vault Rush opens; tried again later if it fails.
    watchJackpot() {
      if (jackpotUnsub) return;
      jackpotUnsub = onSnapshot(doc(db, 'jackpot', 'pot'), (s) => {
        S.jackpot = s.exists() ? s.data() : { pot: JACKPOT.seed, seed: JACKPOT.seed }; changed('jackpot');
      }, (e) => { console.warn(e); jackpotUnsub = null; });
      sub(() => { jackpotUnsub?.(); jackpotUnsub = null; });
    },

    // Duels and props: the creator stakes on create, the other player on accept.
    createDuel: ({ stake, kind, label }) => serial(async () => {
      const now = Date.now();
      const ref = doc(collection(db, 'duels'));
      await runTransaction(db, async (tx) => {
        const u = (await tx.get(userRef())).data();
        const w = applyDelta(u.wallet, -stake, now, u.tz);
        tx.update(userRef(), { wallet: w });
        tx.set(ref, { kind, label, stake, by: { uid, name: u.name }, status: 'open', claims: {}, paid: {}, createdAt: now });
        ledger(tx, { ts: now, kind: 'duel', duelId: ref.id, delta: -stake, b: w.b });
      });
    }),
    acceptDuel: (id) => serial(async () => {
      const now = Date.now();
      await runTransaction(db, async (tx) => {
        const dref = doc(db, 'duels', id);
        const [d, u] = [(await tx.get(dref)).data(), (await tx.get(userRef())).data()];
        if (d.status !== 'open' || d.by.uid === uid) return;
        const w = applyDelta(u.wallet, -d.stake, now, u.tz);
        tx.update(userRef(), { wallet: w });
        tx.update(dref, { status: 'live', to: { uid, name: u.name }, acceptedAt: now });
        ledger(tx, { ts: now, kind: 'duel', duelId: id, delta: -d.stake, b: w.b });
      });
    }),
    // Only an untaken challenge can be called off, so a stake that's already in can never be stranded.
    cancelDuel: (id) => runTransaction(db, async (tx) => {
      const dref = doc(db, 'duels', id);
      const d = (await tx.get(dref)).data();
      if (d?.status !== 'open' || d.by.uid !== uid) throw new Error('DUEL_TAKEN');
      tx.update(dref, { status: 'canceled', endedAt: Date.now() });
    }),
    declineDuel: (id) => runTransaction(db, async (tx) => {
      const dref = doc(db, 'duels', id);
      const d = (await tx.get(dref)).data();
      if (d?.status !== 'open' || d.by.uid === uid) throw new Error('DUEL_TAKEN');
      tx.update(dref, { status: 'declined', endedAt: Date.now() });
    }),
    claimDuel: (id, winnerUid) => runTransaction(db, async (tx) => {
      const dref = doc(db, 'duels', id);
      const d = (await tx.get(dref)).data();
      if (d.status !== 'live') return;
      const claims = { ...d.claims, [uid]: winnerUid };
      const patch = { claims };
      const other = d.by.uid === uid ? d.to.uid : d.by.uid;
      if (claims[other]) {
        patch.status = claims[other] === winnerUid ? 'done' : 'void';
        if (patch.status === 'done') patch.winner = winnerUid;
        patch.endedAt = Date.now();
      }
      tx.update(dref, patch);
    }),
    /** Pay out what this player is owed on an ended duel, once. */
    collectDuel: (id) => serial(async () => {
      const now = Date.now();
      await runTransaction(db, async (tx) => {
        const dref = doc(db, 'duels', id);
        const [d, u] = [(await tx.get(dref)).data(), (await tx.get(userRef())).data()];
        if (d.paid?.[uid]) return;
        const staked = d.by.uid === uid || d.to?.uid === uid;
        if (!staked) return;
        let amt = 0;
        if (d.status === 'done') amt = d.winner === uid ? 2 * d.stake : 0;
        else if (['void', 'canceled', 'declined'].includes(d.status)) amt = d.status === 'void' || d.by.uid === uid ? d.stake : 0;
        else return;
        tx.update(dref, { [`paid.${uid}`]: true });
        if (amt > 0) {
          const w = applyDelta(u.wallet, amt, now, u.tz);
          tx.update(userRef(), { wallet: w, 'stats.duelsWon': increment(d.status === 'done' ? 1 : 0) });
          ledger(tx, { ts: now, kind: 'duel', duelId: id, delta: amt, b: w.b });
        }
      });
    }),

    setFree5Pick: (day, gameId, side, name) => updateDoc(doc(db, 'free5', day), { [`picks.${uid}.${gameId}`]: side, [`names.${uid}`]: name }),
    addPrivate: (entry) => setDoc(doc(collection(db, 'users', uid, 'private')), { ...entry, at: Date.now() }),
    updateSettings: (patch) => updateDoc(userRef(), Object.fromEntries(Object.entries(patch).map(([k, v]) => [`settings.${k}`, v]))),
    touch: () => updateDoc(userRef(), { lastSeen: Date.now() }),
    sharePeer: (payload) => (uid ? setDoc(doc(db, 'peers', uid), payload) : Promise.resolve()),
    setBoxingResult: (gameId, result) => updateDoc(doc(db, 'games', gameId), { status: 'final', 'fight.result': result, resultBy: uid, updatedAt: Date.now() }),
  };
}
