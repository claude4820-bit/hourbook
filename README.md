# Hourbook

A private sportsbook for two friends where the money is time. Your pay comes in **T**: 8 T an hour on weekdays and 16 T an hour on weekends, earned even while the app is closed. One T is seven and a half minutes of work. (Until December 2, 2026 it was 15 and 30; pay from before then stays as it was.)

- **Today:** NFL and NBA (spread, total, moneyline, parlays), UFC (winner, method, round) and boxing (winner, goes the distance). Only the phone's local day is shown (from midnight the new day's games are up, and last night's late ones stay until 4 AM), and every game closes at its start.
- **Play:** Plinko, six-deck blackjack (pays 3:2, dealer stands on soft 17), American roulette (0 and 00), EZ Baccarat with Panda 8 and Dragon 7, and four slots (Fruit Stand, Coral Coast with free spins, Comet Dial with its Prize Dial, and Vault Rush with a jackpot both players share, each returning 92 to 96% with the paytable in the game), plus Clash Royale 1v1s and real-life props against each other with no house cut. Casino results come from the browser's secure random source and are saved in one wallet transaction, the same way as Plinko.
- **My Bets:** your record next to Dart, a rival who bets the same stakes on random picks.
- **Wallet:** your balance racing Steady You (the same start with no bets), the house take, a Monday box score and Pocket.

Savings grow 5% a week. You can borrow down to −1,800 T, and debt grows 3% a day until pay clears it.

## How it runs (all free)

| Part | What it does |
| --- | --- |
| GitHub Pages | Hosts the site, rebuilt on every push to `main` (`.github/workflows/pages.yml`). Each build writes `version.json`, and an open app that sees a newer one reloads itself, but not while a slip, a sheet or a Plinko ball is in play. |
| GitHub Actions | Every 20 minutes `feed/run.mjs` pulls ESPN games and scores, fight lines from The Odds API, then settles bets (`.github/workflows/feed.yml`). If GitHub's timer stops starting runs, each run starts the next one itself until the timer works again. Fight lines cost 1 credit a call and are bought only when a fight is within 36 hours, at most 8 a day, so a busy month uses about 100 of the free 500. |
| Firebase | Google sign-in and the Firestore database (Spark plan, no card). |

Only the two emails in the `PLAYERS` secret can sign in. The first one is the host, who can see the other player's wallet and enter boxing results.

## Setup

1. Repo settings > Pages > Source: **GitHub Actions**.
2. Firebase console: create a project, turn on **Authentication > Google**, add `<user>.github.io` under **Authorized domains**, and create a **Firestore** database in production mode.
3. Project settings > Your apps > Web app: copy the `firebaseConfig` block. Service accounts: generate a private key.
4. Get a free key at the-odds-api.com.
5. Repo settings > Secrets and variables > Actions:
   - `FIREBASE_CONFIG`: the `firebaseConfig` block (JSON or the pasted JavaScript both work). A secret named `FIREBASE` works too.
   - `FIREBASE_SERVICE_ACCOUNT`: the whole private key file.
   - `ODDS_API_KEY`: the odds key.
   - `PLAYERS`: `hostEmail,playerEmail`.
6. Merge to `main`. The feed job writes the allow list and publishes `firestore.rules` itself. If the rules step fails, paste `firestore.rules` into Firestore > Rules.

Without `FIREBASE_CONFIG` the site runs as a local demo with made-up games.

## Develop

```
npm install
npm test
node tools/build-site.mjs   # writes _site/
```

Open `index.html` through any static server to play the demo. Tests cover the wallet math, odds, settling, Plinko odds, the ESPN and odds parsers, and a click-through of every screen in jsdom.
