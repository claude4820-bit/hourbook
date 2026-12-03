// One-off reset, run by hand from the "reset" workflow: every player's wallet goes to
// START_BALANCE (100 T), and bets, transactions, 1v1s, Free 5 picks, day graphs and stats
// are cleared. Sign-in (allow list), settings, games and the Kept it page stay.
// Logs only roles and counts, because this repo's logs are public.
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { newWallet, START_BALANCE } from '../js/core/wallet.js';

if (process.env.CONFIRM !== 'RESET') { console.error('Type RESET to run this.'); process.exit(1); }
initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();
const log = (...a) => console.log(new Date().toISOString(), ...a);

async function wipe(ref) {
  let n = 0;
  for (;;) {
    const q = await ref.limit(400).get();
    if (q.empty) return n;
    const b = db.batch();
    q.docs.forEach((d) => b.delete(d.ref));
    await b.commit();
    n += q.size;
  }
}

const users = await db.collection('users').get();
log(`players found: ${users.size}`);
// Bets first, so the game refresh can't pay out an old bet into a fresh wallet.
for (const u of users.docs) log(`${u.data().role}: removed ${await wipe(u.ref.collection('bets'))} bets`);
log(`removed ${await wipe(db.collection('duels'))} 1v1s, ${await wipe(db.collection('free5'))} Free 5 days, ${await wipe(db.collection('peers'))} day graphs`);
for (const u of users.docs) {
  const removed = await wipe(u.ref.collection('ledger'));
  const now = Date.now();
  await u.ref.update({ wallet: newWallet(now), stats: {}, boostDay: FieldValue.delete() });
  await u.ref.collection('ledger').add({ ts: now, kind: 'start', delta: START_BALANCE, b: START_BALANCE });
  log(`${u.data().role}: removed ${removed} transactions, wallet set to ${START_BALANCE} T`);
}

// Read everything back.
let ok = true;
for (const u of (await db.collection('users').get()).docs) {
  const d = u.data();
  const bets = (await u.ref.collection('bets').get()).size;
  const led = (await u.ref.collection('ledger').get()).size;
  const good = d.wallet?.b === START_BALANCE && bets === 0 && led === 1;
  ok &&= good;
  log(`check ${d.role}: wallet ${d.wallet?.b} T, bets ${bets}, transactions ${led} (the new start)`, good ? 'OK' : 'NOT OK');
}
const left = { duels: (await db.collection('duels').get()).size, peers: (await db.collection('peers').get()).size };
ok &&= left.duels === 0 && left.peers === 0;
log(`check shared: 1v1s ${left.duels}, day graphs ${left.peers}`, ok ? 'ALL OK' : 'NOT OK');
process.exit(ok ? 0 : 1);
