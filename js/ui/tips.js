// The small "i" notes. Each names the trick in plain words and never judges.
import { h } from './dom.js';
import { S, changed } from './state.js';

export const TIPS = {
  odds: 'American odds: −140 means you stake 140 to win 100. Every price here pays back 6/7 of the fair price, and the house keeps the rest.',
  slipHouse: 'The fair price is what this would pay if nobody took a cut. Real sportsbooks take a cut too, just less openly.',
  boost: 'A boost feels like a gift. Even boosted, this price is still under the fair one, so the house still keeps a share.',
  ldw: 'This lit up like a win, but it paid back less than the ball cost. Slots and sportsbooks do this on purpose because it feels good.',
  nearMiss: 'One leg away feels close. It\'s also how most parlays lose, since every leg has to hit.',
  sixNext: 'The 6x sits right next to the 16x, so landing there feels like almost hitting it.',
  streak: 'A run feels like being hot. Over time, results here follow the prices, not the run.',
  again: 'Bet again takes one tap on purpose, so there\'s less time to think it over.',
  dart: 'Dart bets as often as you do, with the same stakes, but on random picks from the same games.',
  steady: 'Steady You started on the same day as you and never placed a bet. Pay and interest only.',
  house: 'Everything you\'ve put into bets, Plinko and the casino games, minus everything paid back.',
  debt: 'Below zero, the balance grows 3% a day until your pay clears it. Pay always clears debt before anything else.',
  pocket: 'Each time you play a bet here that you were going to make for real, those dollars stay with you.',
  hours: 'Every T is 7½ minutes of work, so 8 T is an hour.',
  bounce: 'How big your next bet is after a loss, compared with after a win. Most people bet bigger after a loss.',
  free5: 'Five picks a day with nothing at stake. Same games, same sweat, no cost.',
  kept: 'Every time you play a bet here instead of betting real money, those dollars count here. The lime line shows what they\'d be worth left alone at 10% a year.',
};

/** An "i" that toggles its note open under the given key. */
export function info(key) {
  return h('button.i', {
    'aria-label': 'How this works',
    onclick: (e) => { e.stopPropagation(); S.ui.tips[key] = !S.ui.tips[key]; changed('tips'); },
  }, 'i');
}

/** The note itself, shown only when open. */
export function note(key) {
  return S.ui.tips[key] ? h('div.tip', TIPS[key]) : null;
}
