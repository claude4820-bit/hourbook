/**
 * Hourbook — Blackjack Visual UI Module (6 Decks)
 * Pure ES Module · Zero frameworks · Zero external assets · Zero RNG / payout math
 *
 * Designed with Gemini. Looks only: js/core/blackjack.js deals and pays, js/ui/casino.js drives this.
 * Hourbook changes: plain divs instead of page landmark tags (the app already styles its own main tag),
 * card ranks are checked before they reach the markup, instant cards for redraws,
 * chips above the balance switch off, numbers over 21 read as bust, gentler loss words.
 *
 * Exports:
 *   mount(container, handlers) -> BlackjackController
 */

const STYLE_ID = 'hb-blackjack-styles-v1';
let svgUid = 0;
let instanceUid = 0;

const CHIP_DENOMS = [
  { value: 1,   label: '1',   bg: '#2c333b', ring: '#d8dee6', edge: '#9aa5b1', text: '#f6f8fa' },
  { value: 5,   label: '5',   bg: '#7d1e2b', ring: '#f0c987', edge: '#d95364', text: '#fff5eb' },
  { value: 25,  label: '25',  bg: '#14593f', ring: '#e8c77b', edge: '#2fb880', text: '#f3fff9' },
  { value: 100, label: '100', bg: '#181a1f', ring: '#e5be67', edge: '#c69a3f', text: '#f7dfa0' },
  { value: 500, label: '500', bg: '#45245c', ring: '#f0cf85', edge: '#a46bd1', text: '#fbf2ff' }
];

const SUIT_META = {
  S: { symbol: '♠', name: 'spades',   color: 'black' },
  H: { symbol: '♥', name: 'hearts',   color: 'red'   },
  D: { symbol: '♦', name: 'diamonds', color: 'red'   },
  C: { symbol: '♣', name: 'clubs',    color: 'black' }
};

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const safeRank = (r) => (RANKS.includes(r) ? r : '');

function parseCard(input) {
  if (!input || input === 'back' || input === 'BACK') {
    return { rank: '', suit: 'S', faceDown: true };
  }
  if (typeof input === 'object') {
    const faceDown = Boolean(input.faceDown || input.hidden);
    const rawRank = String(input.rank ?? '').toUpperCase();
    const rank = rawRank === 'T' ? '10' : rawRank;
    const rawSuit = String(input.suit ?? 'S').trim().toUpperCase();
    let suit = 'S';
    if (rawSuit.startsWith('H') || rawSuit === '♥') suit = 'H';
    else if (rawSuit.startsWith('D') || rawSuit === '♦') suit = 'D';
    else if (rawSuit.startsWith('C') || rawSuit === '♣') suit = 'C';
    else suit = 'S';
    return { rank: safeRank(rank), suit, faceDown };
  }
  const str = String(input).trim().toUpperCase();
  const suitChar = str.slice(-1);
  let suit = 'S';
  if (suitChar === 'H' || suitChar === '♥') suit = 'H';
  else if (suitChar === 'D' || suitChar === '♦') suit = 'D';
  else if (suitChar === 'C' || suitChar === '♣') suit = 'C';
  else suit = 'S';
  let rank = str.slice(0, -1);
  if (rank === 'T') rank = '10';
  return { rank: safeRank(rank), suit, faceDown: false };
}

const isBust = (upper) => upper.includes('BUST') || Number(upper) > 21;

function formatT(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value ?? 0);
  const rounded = Math.round(num * 100) / 100;
  return rounded.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 1,
    maximumFractionDigits: 2
  });
}

function suitSvg(suitKey, size = 16) {
  const paths = {
    S: 'M12 2C9.5 6 4 10.2 4 14.3c0 2.6 2 4.5 4.4 4.5 1.4 0 2.5-.6 3.1-1.5-.1 1.7-.7 3.1-2 4.2h5c-1.3-1.1-1.9-2.5-2-4.2.6.9 1.7 1.5 3.1 1.5 2.4 0 4.4-1.9 4.4-4.5C20 10.2 14.5 6 12 2z',
    H: 'M12 21.3l-1.2-1.1C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.8 0 3.5.8 4.5 2.1C13 3.8 14.7 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.8 11.7L12 21.3z',
    D: 'M12 2L4.2 12 12 22l7.8-10L12 2z',
    C: 'M12 3a3.7 3.7 0 0 0-3.7 3.7c0 1.2.6 2.3 1.5 3a3.8 3.8 0 0 0-5.8 3.2A3.8 3.8 0 0 0 7.8 16.7c1.4 0 2.6-.7 3.3-1.8-.1 2.2-.8 4-2.2 5.6h6.2c-1.4-1.6-2.1-3.4-2.2-5.6.7 1.1 1.9 1.8 3.3 1.8a3.8 3.8 0 0 0 3.8-3.8 3.8 3.8 0 0 0-5.8-3.2c.9-.7 1.5-1.8 1.5-3A3.7 3.7 0 0 0 12 3z'
  };
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path fill="currentColor" d="${paths[suitKey] || paths.S}"/></svg>`;
}

function buildCardCenterArt(rank, suit) {
  const isCourt = rank === 'J' || rank === 'Q' || rank === 'K';
  const isAce = rank === 'A';
  if (isAce) {
    return `
      <div class="hb-card-ace-wrap">
        <div class="hb-card-ace-ring"></div>
        <div class="hb-card-ace-suit">${suitSvg(suit, 34)}</div>
      </div>`;
  }
  if (isCourt) {
    const crown = rank === 'K'
      ? '<path d="M5 17h14l1-9-4.5 3.5L12 6l-3.5 5.5L4 8l1 9z" fill="currentColor"/>'
      : rank === 'Q'
      ? '<path d="M5 17h14l1.5-8-4 3L12 5.5 7.5 12l-4-3L5 17z" fill="currentColor"/><circle cx="12" cy="4.2" r="1.4" fill="currentColor"/>'
      : '<path d="M12 4l6 6-6 10-6-10 6-6z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="10" r="2.2" fill="currentColor"/>';
    return `
      <div class="hb-card-court">
        <svg viewBox="0 0 24 24" width="22" height="22" class="hb-court-emblem" aria-hidden="true">${crown}</svg>
        <span class="hb-court-letter">${rank}</span>
        <div class="hb-court-suit">${suitSvg(suit, 13)}</div>
      </div>`;
  }
  return `<div class="hb-card-pip-center">${suitSvg(suit, 28)}</div>`;
}

function createCardFaceMarkup(rank, suit) {
  const meta = SUIT_META[suit] || SUIT_META.S;
  const colorClass = meta.color === 'red' ? 'is-red' : 'is-black';
  return `
    <div class="hb-card-front ${colorClass}" data-rank="${rank}" data-suit="${suit}">
      <div class="hb-card-corner is-tl">
        <span class="hb-card-rank">${rank}</span>
        <span class="hb-card-suit-sm">${suitSvg(suit, 11)}</span>
      </div>
      <div class="hb-card-center">
        ${buildCardCenterArt(rank, suit)}
      </div>
      <div class="hb-card-corner is-br" aria-hidden="true">
        <span class="hb-card-rank">${rank}</span>
        <span class="hb-card-suit-sm">${suitSvg(suit, 11)}</span>
      </div>
    </div>`;
}

function createChipSvg(denom, size = 48) {
  const c = CHIP_DENOMS.find(d => d.value === denom) || CHIP_DENOMS[1];
  const gid = `hb-cg-${c.value}-${++svgUid}`;
  return `
    <svg class="hb-chip-svg" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">
      <defs>
        <radialGradient id="${gid}" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.22"/>
          <stop offset="55%" stop-color="#ffffff" stop-opacity="0"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0.38"/>
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="${c.bg}" stroke="${c.ring}" stroke-width="2"/>
      <g stroke="${c.edge}" stroke-width="5.2" stroke-linecap="butt">
        <line x1="32" y1="2.5" x2="32" y2="9"/>
        <line x1="32" y1="55" x2="32" y2="61.5"/>
        <line x1="2.5" y1="32" x2="9" y2="32"/>
        <line x1="55" y1="32" x2="61.5" y2="32"/>
        <line x1="11.2" y1="11.2" x2="15.8" y2="15.8"/>
        <line x1="48.2" y1="48.2" x2="52.8" y2="52.8"/>
        <line x1="52.8" y1="11.2" x2="48.2" y2="15.8"/>
        <line x1="15.8" y1="48.2" x2="11.2" y2="52.8"/>
      </g>
      <circle cx="32" cy="32" r="21" fill="none" stroke="${c.ring}" stroke-width="1.3" stroke-dasharray="3 2.5" opacity="0.85"/>
      <circle cx="32" cy="32" r="18" fill="${c.bg}" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>
      <circle cx="32" cy="32" r="30" fill="url(#${gid})"/>
      <text x="32" y="36.2" text-anchor="middle" fill="${c.text}" font-size="${c.label.length >= 3 ? 13 : 16}" font-weight="800" font-family="ui-sans-serif, -apple-system, BlinkMacSystemFont, sans-serif">${c.label}</text>
    </svg>`;
}

/**
 * Purely visual helper: converts a displayed bet number into up to 8 stacked chip discs
 * so the table chip pile looks rich and tactile. Never computes payouts.
 */
function visualChipStack(amount) {
  let rem = Math.max(0, Math.floor(Number(amount) || 0));
  if (rem === 0) return [];
  const denoms = [500, 100, 25, 5, 1];
  const stack = [];
  for (const d of denoms) {
    while (rem >= d && stack.length < 8) {
      stack.push(d);
      rem -= d;
    }
  }
  if (stack.length === 0) stack.push(1);
  return stack;
}

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.hb-bj-root {
  --hb-bg: #070a09;
  --hb-felt-hi: #124231;
  --hb-felt-mid: #0c2e22;
  --hb-felt-lo: #071b14;
  --hb-rail: #14171a;
  --hb-panel: #101417;
  --hb-panel-hi: #171d22;
  --hb-gold: #dfb866;
  --hb-gold-hi: #f5db9b;
  --hb-gold-lo: #8d6d2e;
  --hb-ink: #f3f5f7;
  --hb-muted: #93a19d;
  --hb-crimson: #c2333f;
  --hb-loss: #c9868a;
  --hb-radius: 14px;
  --hb-card-w: 68px;
  --hb-card-h: 96px;

  position: relative;
  width: 100%;
  height: 100%;
  min-height: 600px;
  max-width: 480px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  background: var(--hb-bg);
  color: var(--hb-ink);
  font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  overflow: hidden;
  box-sizing: border-box;
}
.hb-bj-root *, .hb-bj-root *::before, .hb-bj-root *::after {
  box-sizing: border-box;
}

/* Header */
.hb-bj-header {
  position: relative;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: max(10px, env(safe-area-inset-top)) 14px 10px;
  background: linear-gradient(180deg, #0d1114 0%, #090c0e 100%);
  border-bottom: 1px solid rgba(223, 184, 102, 0.22);
}
.hb-brand {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.hb-brand-title {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.2em;
  color: var(--hb-gold);
  line-height: 1.1;
}
.hb-brand-sub {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: var(--hb-ink);
  line-height: 1.2;
}
.hb-stats {
  display: flex;
  align-items: center;
  gap: 8px;
}
.hb-stat-pill {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  padding: 5px 10px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  min-width: 72px;
}
.hb-stat-pill.is-balance {
  border-color: rgba(223, 184, 102, 0.28);
  background: linear-gradient(180deg, rgba(223, 184, 102, 0.09), rgba(223, 184, 102, 0.02));
}
.hb-stat-label {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--hb-muted);
  text-transform: uppercase;
}
.hb-stat-val {
  font-size: 15px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--hb-ink);
  line-height: 1.15;
}
.hb-stat-unit {
  color: var(--hb-gold);
  font-size: 11px;
  margin-left: 2px;
}
.hb-info-btn {
  width: 44px;
  height: 44px;
  flex: 0 0 44px;
  border-radius: 12px;
  border: 1px solid rgba(223, 184, 102, 0.3);
  background: rgba(223, 184, 102, 0.08);
  color: var(--hb-gold-hi);
  font-size: 15px;
  font-weight: 800;
  cursor: pointer;
  display: grid;
  place-items: center;
  transition: transform 110ms ease, background 140ms ease;
}
.hb-info-btn:active {
  transform: scale(0.94);
  background: rgba(223, 184, 102, 0.18);
}

/* Felt Table Stage */
.hb-table-wrap {
  position: relative;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 12px 12px 14px;
  background:
    radial-gradient(120% 85% at 50% 28%, var(--hb-felt-hi) 0%, var(--hb-felt-mid) 54%, var(--hb-felt-lo) 100%);
  overflow: hidden;
  perspective: 1000px;
}
/* Subtle woven felt texture using pure CSS repeating lines (zero external assets) */
.hb-table-wrap::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.18;
  background-image:
    repeating-linear-gradient(45deg, rgba(255,255,255,0.03) 0 1px, transparent 1px 4px),
    repeating-linear-gradient(-45deg, rgba(0,0,0,0.08) 0 1px, transparent 1px 4px);
}
/* Inner brass table trim */
.hb-table-wrap::after {
  content: '';
  position: absolute;
  inset: 6px;
  border-radius: 18px 18px 28px 28px;
  border: 1px solid rgba(223, 184, 102, 0.22);
  box-shadow: inset 0 0 36px rgba(0, 0, 0, 0.45);
  pointer-events: none;
}

/* Win Flash Sheen Layer */
.hb-felt-glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(75% 55% at 50% 48%, rgba(245, 219, 155, 0.28), transparent 72%);
  transition: opacity 360ms ease;
  z-index: 2;
}
.hb-felt-glow.is-win { opacity: 1; }
.hb-felt-glow.is-big {
  opacity: 1;
  background: radial-gradient(85% 65% at 50% 46%, rgba(245, 219, 155, 0.45), rgba(223, 184, 102, 0.12) 48%, transparent 76%);
}
.hb-felt-glow.is-loss {
  opacity: 1;
  background: radial-gradient(85% 65% at 50% 50%, rgba(10, 12, 14, 0.44), rgba(5, 7, 8, 0.28));
}

/* Six-Deck Acrylic Shoe */
.hb-shoe {
  position: absolute;
  top: 12px;
  right: 14px;
  z-index: 6;
  width: 44px;
  height: 54px;
  border-radius: 6px;
  background: linear-gradient(155deg, rgba(255,255,255,0.12), rgba(8,12,14,0.86));
  border: 1px solid rgba(223, 184, 102, 0.35);
  box-shadow: 0 8px 16px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,255,255,0.2);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  padding: 5px;
  transform: rotate(-8deg);
}
.hb-shoe-stack {
  width: 100%;
  height: var(--shoe-fill, 82%);
  min-height: 8px;
  border-radius: 3px;
  background:
    repeating-linear-gradient(180deg, #e7dfd0 0 2px, #a99b82 2px 3.5px);
  box-shadow: 0 2px 5px rgba(0,0,0,0.45);
  transition: height 320ms ease;
}
.hb-shoe-tag {
  position: absolute;
  top: -8px;
  left: 50%;
  transform: translateX(-50%);
  padding: 1px 5px;
  border-radius: 4px;
  background: #0d1214;
  border: 1px solid rgba(223,184,102,0.4);
  font-size: 8px;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--hb-gold);
  white-space: nowrap;
}

/* Felt Curved Legend SVG */
.hb-felt-arc {
  position: absolute;
  left: 50%;
  top: 41%;
  transform: translate(-50%, -50%);
  width: 92%;
  max-width: 390px;
  pointer-events: none;
  z-index: 1;
  opacity: 0.62;
}

/* Zones */
.hb-dealer-zone {
  position: relative;
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 4px;
  min-height: 126px;
}
.hb-zone-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.hb-zone-label {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: rgba(243, 245, 247, 0.56);
}
.hb-total-pill {
  min-width: 28px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: rgba(8, 12, 13, 0.78);
  border: 1px solid rgba(223, 184, 102, 0.45);
  color: var(--hb-gold-hi);
  font-size: 12px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transform: scale(0.85);
  transition: opacity 180ms ease, transform 200ms cubic-bezier(.2,.9,.3,1);
}
.hb-total-pill.is-visible {
  opacity: 1;
  transform: scale(1);
}
.hb-total-pill.is-bust {
  border-color: rgba(201, 134, 138, 0.7);
  color: #f4b7bb;
}
.hb-total-pill.is-bj {
  background: linear-gradient(135deg, #dfb866, #b58932);
  color: #10120e;
  border-color: #f7e1a7;
}

/* Toast / Table Message */
.hb-table-toast {
  position: relative;
  z-index: 12;
  align-self: center;
  padding: 5px 14px;
  border-radius: 999px;
  background: rgba(8, 12, 14, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: var(--hb-ink);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 180ms ease, transform 180ms ease;
  pointer-events: none;
  min-height: 26px;
}
.hb-table-toast.is-show {
  opacity: 1;
  transform: translateY(0);
}
.hb-table-toast.is-gold {
  border-color: rgba(223, 184, 102, 0.55);
  color: var(--hb-gold-hi);
}
.hb-table-toast.is-loss {
  border-color: rgba(201, 134, 138, 0.45);
  color: #e9c2c4;
}

/* Player Hands Area (1 to 4 hands) */
.hb-player-zone {
  position: relative;
  z-index: 6;
  width: 100%;
  display: grid;
  grid-template-columns: 1fr;
  gap: 8px;
  align-items: end;
  justify-items: center;
  padding-bottom: 4px;
}
.hb-player-zone[data-count="2"] {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.hb-player-zone[data-count="3"],
.hb-player-zone[data-count="4"] {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.hb-player-zone[data-count="2"] {
  --hb-card-w: 58px;
  --hb-card-h: 82px;
}
.hb-player-zone[data-count="3"],
.hb-player-zone[data-count="4"] {
  --hb-card-w: 48px;
  --hb-card-h: 68px;
}

.hb-hand-slot {
  position: relative;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 8px 6px 6px;
  border-radius: 14px;
  border: 1px solid transparent;
  transition: opacity 200ms ease, border-color 200ms ease, background 200ms ease, transform 220ms ease;
}
.hb-hand-slot.is-active {
  border-color: rgba(223, 184, 102, 0.52);
  background: radial-gradient(90% 80% at 50% 60%, rgba(223, 184, 102, 0.12), transparent 80%);
}
.hb-hand-slot.is-dim {
  opacity: 0.68;
}
.hb-hand-active-arrow {
  position: absolute;
  top: -7px;
  left: 50%;
  transform: translateX(-50%);
  width: 0;
  height: 0;
  border-left: 6px solid transparent;
  border-right: 6px solid transparent;
  border-top: 6px solid var(--hb-gold);
  opacity: 0;
  transition: opacity 180ms ease;
}
.hb-hand-slot.is-active .hb-hand-active-arrow {
  opacity: 1;
}

/* Card Row / Fan */
.hb-card-row {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: var(--hb-card-h);
  padding: 2px 6px;
}
.hb-card-row .hb-card + .hb-card {
  margin-left: calc(var(--hb-card-w) * -0.44);
}
.hb-player-zone[data-count="3"] .hb-card-row .hb-card + .hb-card,
.hb-player-zone[data-count="4"] .hb-card-row .hb-card + .hb-card {
  margin-left: calc(var(--hb-card-w) * -0.52);
}

/* 3D Playing Card */
.hb-card {
  position: relative;
  width: var(--hb-card-w);
  height: var(--hb-card-h);
  flex: 0 0 auto;
  perspective: 800px;
  transform-origin: center center;
  transition: transform 340ms cubic-bezier(0.2, 0.88, 0.28, 1), opacity 220ms ease;
  will-change: transform;
}
.hb-card.is-doubled {
  margin-left: calc(var(--hb-card-w) * -0.15) !important;
  transform: rotate(90deg) translateY(-4px);
}
.hb-card-inner {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  transition: transform 420ms cubic-bezier(0.22, 0.88, 0.3, 1);
}
.hb-card.is-facedown .hb-card-inner {
  transform: rotateY(180deg);
}
.hb-card.is-revealing .hb-card-inner {
  transform: rotateY(0deg) translateZ(10px);
}

.hb-card-front,
.hb-card-back {
  position: absolute;
  inset: 0;
  border-radius: 7px;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
  overflow: hidden;
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.42), 0 1px 2px rgba(0, 0, 0, 0.35);
}

.hb-card-front {
  background: linear-gradient(160deg, #fffdf9 0%, #f5efe3 100%);
  border: 1px solid rgba(25, 22, 16, 0.16);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 4px;
}
.hb-card-front::after {
  content: '';
  position: absolute;
  inset: 3px;
  border-radius: 4px;
  border: 1px solid rgba(180, 152, 92, 0.18);
  pointer-events: none;
}
.hb-card-front.is-black { color: #171a1f; }
.hb-card-front.is-red { color: #be2332; }

.hb-card-corner {
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 0.95;
  width: 15px;
  z-index: 2;
}
.hb-card-corner.is-br {
  align-self: flex-end;
  transform: rotate(180deg);
}
.hb-card-rank {
  font-size: calc(var(--hb-card-w) * 0.215);
  font-weight: 800;
  letter-spacing: -0.05em;
  font-variant-numeric: tabular-nums;
}
.hb-card-suit-sm {
  display: flex;
  margin-top: 1px;
}
.hb-card-suit-sm svg {
  width: calc(var(--hb-card-w) * 0.155);
  height: calc(var(--hb-card-w) * 0.155);
}
.hb-card-center {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
}
.hb-card-pip-center svg {
  width: calc(var(--hb-card-w) * 0.38);
  height: calc(var(--hb-card-w) * 0.38);
}
.hb-card-ace-wrap {
  position: relative;
  display: grid;
  place-items: center;
}
.hb-card-ace-ring {
  position: absolute;
  width: calc(var(--hb-card-w) * 0.56);
  height: calc(var(--hb-card-w) * 0.56);
  border-radius: 50%;
  border: 1px solid rgba(196, 158, 79, 0.45);
}
.hb-card-ace-suit svg {
  width: calc(var(--hb-card-w) * 0.44);
  height: calc(var(--hb-card-w) * 0.44);
}
.hb-card-court {
  width: calc(var(--hb-card-w) * 0.56);
  height: calc(var(--hb-card-h) * 0.56);
  border-radius: 5px;
  border: 1px solid rgba(196, 158, 79, 0.55);
  background: linear-gradient(180deg, rgba(223, 184, 102, 0.15), rgba(223, 184, 102, 0.04));
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
}
.hb-court-emblem {
  width: calc(var(--hb-card-w) * 0.27);
  height: calc(var(--hb-card-w) * 0.27);
  color: #a97c29;
}
.hb-court-letter {
  font-family: Georgia, "Times New Roman", serif;
  font-size: calc(var(--hb-card-w) * 0.24);
  font-weight: 700;
  line-height: 1;
}
.hb-court-suit svg {
  width: calc(var(--hb-card-w) * 0.16);
  height: calc(var(--hb-card-w) * 0.16);
}

/* Custom Hourbook Card Back */
.hb-card-back {
  transform: rotateY(180deg);
  background: #101419;
  border: 2px solid #efe7d6;
  display: grid;
  place-items: center;
}
.hb-card-back-pattern {
  width: calc(100% - 6px);
  height: calc(100% - 6px);
  border-radius: 3px;
  border: 1px solid rgba(223, 184, 102, 0.65);
  background:
    radial-gradient(circle at 50% 50%, rgba(223, 184, 102, 0.22) 0%, transparent 56%),
    repeating-linear-gradient(45deg, rgba(223, 184, 102, 0.16) 0 1px, transparent 1px 6px),
    repeating-linear-gradient(-45deg, rgba(223, 184, 102, 0.16) 0 1px, transparent 1px 6px),
    #131920;
  display: grid;
  place-items: center;
}
.hb-card-back-crest {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: #0e1217;
  border: 1px solid var(--hb-gold);
  display: grid;
  place-items: center;
  font-family: Georgia, serif;
  font-size: 10px;
  font-weight: 700;
  color: var(--hb-gold-hi);
}

/* Hand Meta Row (Total + Bet Stack + Outcome) */
.hb-hand-meta {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 6px;
  min-height: 28px;
}

/* Felt Betting Spot & Stacked Chips */
.hb-bet-spot {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px 2px 4px;
  border-radius: 999px;
  background: rgba(6, 12, 10, 0.56);
  border: 1px dashed rgba(223, 184, 102, 0.42);
  min-height: 28px;
}
.hb-bet-spot.is-empty {
  padding: 3px 10px;
}
.hb-chip-pile {
  position: relative;
  width: 22px;
  height: 22px;
}
.hb-chip-disc {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 22px;
  height: 22px;
  transition: transform 220ms cubic-bezier(.2,.9,.3,1), opacity 180ms ease;
}
.hb-chip-disc svg {
  display: block;
  width: 22px;
  height: 22px;
  filter: drop-shadow(0 2px 2px rgba(0,0,0,0.45));
}
.hb-bet-spot-amount {
  font-size: 12px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--hb-gold-hi);
}

/* Per-Hand Outcome Badge */
.hb-hand-outcome {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%) scale(0.88);
  z-index: 12;
  padding: 4px 10px;
  border-radius: 8px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.55);
  transition: opacity 200ms ease, transform 240ms cubic-bezier(.22,1.2,.36,1);
}
.hb-hand-outcome.is-show {
  opacity: 1;
  transform: translate(-50%, -50%) scale(1);
}
.hb-hand-outcome.is-win {
  background: linear-gradient(135deg, #e7c572, #b88c32);
  color: #11130e;
  border: 1px solid #fae7b3;
}
.hb-hand-outcome.is-blackjack {
  background: linear-gradient(135deg, #f6de9c, #c9962f);
  color: #0e100b;
  border: 1px solid #fff0c4;
}
.hb-hand-outcome.is-loss,
.hb-hand-outcome.is-bust {
  background: rgba(15, 18, 20, 0.92);
  color: #e4b7ba;
  border: 1px solid rgba(201, 134, 138, 0.55);
  text-transform: none;
  letter-spacing: 0.02em;
}
.hb-hand-outcome.is-push {
  background: rgba(20, 25, 29, 0.92);
  color: #dce2e8;
  border: 1px solid rgba(255, 255, 255, 0.28);
}

/* Center Result Banner (Win / Big Win / Not this spin.) */
.hb-result-banner {
  position: absolute;
  left: 50%;
  top: 47%;
  transform: translate(-50%, -50%) scale(0.86);
  z-index: 25;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 12px 22px;
  border-radius: 16px;
  background: rgba(10, 13, 15, 0.92);
  border: 1px solid rgba(223, 184, 102, 0.55);
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.68);
  text-align: center;
  opacity: 0;
  pointer-events: none;
  transition: opacity 220ms ease, transform 280ms cubic-bezier(0.2, 1.15, 0.35, 1);
  max-width: 88%;
}
.hb-result-banner.is-show {
  opacity: 1;
  transform: translate(-50%, -50%) scale(1);
}
.hb-result-banner.is-big {
  padding: 16px 28px;
  border: 1.5px solid var(--hb-gold-hi);
  background: linear-gradient(180deg, rgba(28, 24, 14, 0.96), rgba(11, 13, 14, 0.96));
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(245, 219, 155, 0.22);
}
.hb-result-banner.is-loss {
  border-color: rgba(201, 134, 138, 0.42);
  background: rgba(13, 16, 18, 0.94);
}
.hb-result-kicker {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--hb-gold);
}
.hb-result-banner.is-loss .hb-result-kicker {
  color: var(--hb-loss);
  letter-spacing: 0.08em;
}
.hb-result-main {
  margin-top: 2px;
  font-size: 26px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  color: var(--hb-gold-hi);
  line-height: 1.1;
}
.hb-result-banner.is-big .hb-result-main {
  font-size: 34px;
}
.hb-result-banner.is-loss .hb-result-main {
  font-size: 19px;
  font-weight: 700;
  color: var(--hb-ink);
}
.hb-result-sub {
  margin-top: 4px;
  font-size: 12px;
  color: var(--hb-muted);
}

/* FX Canvas Overlay */
.hb-fx-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 22;
}

/* Bottom Controls Dock */
.hb-dock {
  position: relative;
  z-index: 20;
  background: linear-gradient(180deg, #12171b 0%, #0b0e11 100%);
  border-top: 1px solid rgba(223, 184, 102, 0.24);
  padding: 12px 12px max(14px, env(safe-area-inset-bottom));
}
.hb-dock-panel {
  display: none;
  flex-direction: column;
  gap: 10px;
}
.hb-dock-panel.is-active {
  display: flex;
}

/* Chip Rack */
.hb-chip-rack {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.hb-chip-btn {
  position: relative;
  flex: 1 1 0;
  min-width: 52px;
  height: 54px;
  border: none;
  background: transparent;
  padding: 0;
  cursor: pointer;
  display: grid;
  place-items: center;
  transition: transform 110ms ease, opacity 150ms ease;
}
.hb-chip-btn:active {
  transform: translateY(-4px) scale(0.95);
}
.hb-chip-btn:disabled {
  opacity: 0.34;
  cursor: not-allowed;
}
.hb-chip-btn svg {
  filter: drop-shadow(0 5px 7px rgba(0, 0, 0, 0.52));
}

/* Action Buttons */
.hb-btn-row {
  display: grid;
  gap: 8px;
}
.hb-btn-row.is-2 {
  grid-template-columns: 1fr 2fr;
}
.hb-btn-row.is-equal-2 {
  grid-template-columns: 1fr 1fr;
}
.hb-btn-row.is-4 {
  grid-template-columns: repeat(2, 1fr);
}
.hb-btn {
  min-height: 48px;
  padding: 0 14px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: var(--hb-panel-hi);
  color: var(--hb-ink);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: transform 100ms ease, background 140ms ease, opacity 140ms ease, border-color 140ms ease;
}
.hb-btn:active:not(:disabled) {
  transform: scale(0.97);
}
.hb-btn:disabled {
  opacity: 0.34;
  cursor: not-allowed;
}
.hb-btn.is-primary {
  background: linear-gradient(180deg, #e7c473 0%, #c1943b 100%);
  border-color: #f6e0a5;
  color: #10120e;
  box-shadow: 0 6px 16px rgba(193, 148, 59, 0.28);
}
.hb-btn.is-hit {
  background: linear-gradient(180deg, #1b6b4c 0%, #114933 100%);
  border-color: rgba(74, 214, 152, 0.45);
  color: #f0fff8;
}
.hb-btn.is-stand {
  background: linear-gradient(180deg, #2a3139 0%, #1c2228 100%);
  border-color: rgba(223, 184, 102, 0.35);
  color: var(--hb-gold-hi);
}
.hb-btn.is-ghost {
  background: rgba(255, 255, 255, 0.04);
  color: var(--hb-muted);
}

.hb-dealer-wait {
  min-height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--hb-gold);
}
.hb-wait-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--hb-gold);
  animation: hb-pulse 1.1s infinite ease-in-out;
}
@keyframes hb-pulse {
  0%, 100% { opacity: 0.25; transform: scale(0.85); }
  50% { opacity: 1; transform: scale(1.15); }
}

/* Payouts Sheet Overlay */
.hb-payout-modal {
  position: absolute;
  inset: 0;
  z-index: 40;
  background: rgba(5, 8, 9, 0.78);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  opacity: 0;
  pointer-events: none;
  transition: opacity 180ms ease;
}
.hb-payout-modal.is-open {
  opacity: 1;
  pointer-events: auto;
}
.hb-payout-sheet {
  width: 100%;
  background: #12171b;
  border-top: 1px solid rgba(223, 184, 102, 0.38);
  border-radius: 20px 20px 0 0;
  padding: 18px 18px max(22px, env(safe-area-inset-bottom));
  transform: translateY(20px);
  transition: transform 220ms cubic-bezier(.2,.9,.3,1);
}
.hb-payout-modal.is-open .hb-payout-sheet {
  transform: translateY(0);
}
.hb-payout-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}
.hb-payout-title {
  font-size: 15px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--hb-gold-hi);
}
.hb-payout-close {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  border: 1px solid rgba(255,255,255,0.12);
  background: rgba(255,255,255,0.05);
  color: var(--hb-ink);
  font-size: 18px;
  cursor: pointer;
}
.hb-payout-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.hb-payout-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(255,255,255,0.035);
  border: 1px solid rgba(255,255,255,0.06);
  font-size: 13px;
}
.hb-payout-row strong {
  color: var(--hb-gold-hi);
  font-variant-numeric: tabular-nums;
}
.hb-payout-note {
  margin-top: 12px;
  font-size: 12px;
  color: var(--hb-muted);
  line-height: 1.45;
}

/* Reduced Motion */
@media (prefers-reduced-motion: reduce) {
  .hb-bj-root *,
  .hb-bj-root *::before,
  .hb-bj-root *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 110ms !important;
  }
  .hb-card.is-revealing .hb-card-inner {
    transform: rotateY(0deg);
  }
}
`;
  document.head.appendChild(style);
}

export function mount(container, handlers = {}) {
  if (!container) throw new Error('Hourbook Blackjack: container element is required.');
  injectStyles();
  const instId = ++instanceUid;

  const reduceMotionQuery = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  const isReducedMotion = () => Boolean(reduceMotionQuery.matches);

  const state = {
    balance: 0,
    displayedBalance: null, // nothing shown yet: the first balance appears at once, without counting up from zero
    bet: 0,
    phase: 'betting', // 'betting' | 'playing' | 'dealer' | 'result'
    activeHand: null,
    dealerCards: [],
    hands: [createHandState(0)],
    rafBalance: null,
    rafFx: null,
    toastTimer: null
  };

  function createHandState(index) {
    return {
      index,
      cards: [],
      bet: 0,
      total: '',
      outcome: null,
      outcomeText: ''
    };
  }

  // Build root DOM
  const root = document.createElement('div');
  root.className = 'hb-bj-root';
  root.innerHTML = `
    <div class="hb-bj-header">
      <div class="hb-brand">
        <span class="hb-brand-title">HOURBOOK</span>
        <span class="hb-brand-sub">Blackjack · 6 Decks</span>
      </div>
      <div class="hb-stats">
        <div class="hb-stat-pill">
          <span class="hb-stat-label">Bet</span>
          <span class="hb-stat-val"><span data-el="bet">0</span><span class="hb-stat-unit">T</span></span>
        </div>
        <div class="hb-stat-pill is-balance">
          <span class="hb-stat-label">Balance</span>
          <span class="hb-stat-val"><span data-el="balance">0</span><span class="hb-stat-unit">T</span></span>
        </div>
        <button type="button" class="hb-info-btn" data-action="payouts" aria-label="View Blackjack Payouts">?</button>
      </div>
    </div>

    <div class="hb-table-wrap">
      <div class="hb-felt-glow" data-el="feltGlow"></div>
      <canvas class="hb-fx-canvas" data-el="fxCanvas"></canvas>

      <div class="hb-shoe" data-el="shoe" aria-hidden="true">
        <span class="hb-shoe-tag">6D SHOE</span>
        <div class="hb-shoe-stack" data-el="shoeStack"></div>
      </div>

      <svg class="hb-felt-arc" viewBox="0 0 360 110" aria-hidden="true">
        <defs>
          <path id="hb-bj-arc-top-${instId}" d="M 32,26 Q 180,82 328,26"/>
          <path id="hb-bj-arc-bot-${instId}" d="M 52,52 Q 180,98 308,52"/>
        </defs>
        <text fill="#dfb866" font-size="12.5" font-weight="800" letter-spacing="3.2" font-family="Georgia, serif">
          <textPath href="#hb-bj-arc-top-${instId}" startOffset="50%" text-anchor="middle">BLACKJACK PAYS 3 TO 2</textPath>
        </text>
        <text fill="#f3f5f7" opacity="0.65" font-size="8.8" font-weight="700" letter-spacing="2.2" font-family="ui-sans-serif, -apple-system, sans-serif">
          <textPath href="#hb-bj-arc-bot-${instId}" startOffset="50%" text-anchor="middle">WIN 1 TO 1 · SPLIT UP TO 4 HANDS</textPath>
        </text>
      </svg>

      <div class="hb-dealer-zone" role="group" aria-label="Dealer hand">
        <div class="hb-zone-header">
          <span class="hb-zone-label">Dealer</span>
          <span class="hb-total-pill" data-el="dealerTotal"></span>
        </div>
        <div class="hb-card-row" data-el="dealerCards"></div>
      </div>

      <div class="hb-table-toast" data-el="toast" role="status" aria-live="polite"></div>

      <div class="hb-player-zone" data-el="playerZone" data-count="1" role="group" aria-label="Player hands"></div>

      <div class="hb-result-banner" data-el="resultBanner" role="status" aria-live="polite">
        <span class="hb-result-kicker" data-el="resultKicker"></span>
        <span class="hb-result-main" data-el="resultMain"></span>
        <span class="hb-result-sub" data-el="resultSub"></span>
      </div>
    </div>

    <div class="hb-dock">
      <!-- Betting Phase -->
      <div class="hb-dock-panel is-active" data-panel="betting">
        <div class="hb-chip-rack" data-el="chipRack">
          ${CHIP_DENOMS.map(c => `
            <button type="button" class="hb-chip-btn" data-chip="${c.value}" aria-label="Bet ${c.value} T">
              ${createChipSvg(c.value, 50)}
            </button>
          `).join('')}
        </div>
        <div class="hb-btn-row is-2">
          <button type="button" class="hb-btn is-ghost" data-action="clear">Clear</button>
          <button type="button" class="hb-btn is-primary" data-action="deal">Deal</button>
        </div>
      </div>

      <!-- Playing Phase -->
      <div class="hb-dock-panel" data-panel="playing">
        <div class="hb-btn-row is-4">
          <button type="button" class="hb-btn is-hit" data-action="hit">Hit</button>
          <button type="button" class="hb-btn is-stand" data-action="stand">Stand</button>
          <button type="button" class="hb-btn" data-action="double">Double</button>
          <button type="button" class="hb-btn" data-action="split">Split</button>
        </div>
      </div>

      <!-- Dealer Turn Phase -->
      <div class="hb-dock-panel" data-panel="dealer">
        <div class="hb-dealer-wait">
          <span class="hb-wait-dot"></span>
          <span>Dealer Playing</span>
        </div>
      </div>

      <!-- Result Phase -->
      <div class="hb-dock-panel" data-panel="result">
        <div class="hb-btn-row is-equal-2">
          <button type="button" class="hb-btn is-ghost" data-action="newRound">New Bet</button>
          <button type="button" class="hb-btn is-primary" data-action="rebet">Same Bet</button>
        </div>
      </div>
    </div>

    <!-- Payouts Modal -->
    <div class="hb-payout-modal" data-el="payoutModal" aria-hidden="true">
      <div class="hb-payout-sheet" role="dialog" aria-label="Blackjack Payouts">
        <div class="hb-payout-head">
          <span class="hb-payout-title">Blackjack Payouts</span>
          <button type="button" class="hb-payout-close" data-action="closePayouts" aria-label="Close">×</button>
        </div>
        <div class="hb-payout-list">
          <div class="hb-payout-row"><span>Natural Blackjack</span><strong>3 : 2</strong></div>
          <div class="hb-payout-row"><span>Standard Win</span><strong>1 : 1</strong></div>
          <div class="hb-payout-row"><span>Push (Tie)</span><strong>Bet Returned</strong></div>
          <div class="hb-payout-row"><span>Dealer wins or over 21</span><strong>Not this hand.</strong></div>
        </div>
        <p class="hb-payout-note">Six-deck shoe. The dealer checks for blackjack and stands on all 17s. Double on any two cards, also after a split. Split pairs up to four hands; split aces get one card each. Played in T, your time, never money.</p>
      </div>
    </div>
  `;

  container.innerHTML = '';
  container.appendChild(root);

  const $ = sel => root.querySelector(sel);
  const el = {
    bet: $('[data-el="bet"]'),
    balance: $('[data-el="balance"]'),
    feltGlow: $('[data-el="feltGlow"]'),
    fxCanvas: $('[data-el="fxCanvas"]'),
    shoe: $('[data-el="shoe"]'),
    shoeStack: $('[data-el="shoeStack"]'),
    dealerTotal: $('[data-el="dealerTotal"]'),
    dealerCards: $('[data-el="dealerCards"]'),
    playerZone: $('[data-el="playerZone"]'),
    toast: $('[data-el="toast"]'),
    resultBanner: $('[data-el="resultBanner"]'),
    resultKicker: $('[data-el="resultKicker"]'),
    resultMain: $('[data-el="resultMain"]'),
    resultSub: $('[data-el="resultSub"]'),
    payoutModal: $('[data-el="payoutModal"]'),
    panels: {
      betting: $('[data-panel="betting"]'),
      playing: $('[data-panel="playing"]'),
      dealer: $('[data-panel="dealer"]'),
      result: $('[data-panel="result"]')
    },
    btns: {
      clear: $('[data-action="clear"]'),
      deal: $('[data-action="deal"]'),
      hit: $('[data-action="hit"]'),
      stand: $('[data-action="stand"]'),
      double: $('[data-action="double"]'),
      split: $('[data-action="split"]'),
      newRound: $('[data-action="newRound"]'),
      rebet: $('[data-action="rebet"]')
    }
  };

  // --- Player Hand Slot Rendering ---
  function ensureHandSlot(index) {
    const idx = Math.max(0, Math.min(3, Number(index) || 0));
    while (state.hands.length <= idx) {
      state.hands.push(createHandState(state.hands.length));
    }
    renderHandSlots();
    return el.playerZone.querySelector(`[data-hand-index="${idx}"]`);
  }

  function renderHandSlots() {
    el.playerZone.setAttribute('data-count', String(state.hands.length));
    state.hands.forEach((h, idx) => {
      let slot = el.playerZone.querySelector(`[data-hand-index="${idx}"]`);
      if (!slot) {
        slot = document.createElement('div');
        slot.className = 'hb-hand-slot';
        slot.dataset.handIndex = String(idx);
        slot.innerHTML = `
          <span class="hb-hand-active-arrow" aria-hidden="true"></span>
          <div class="hb-card-row" data-role="cards"></div>
          <div class="hb-hand-outcome" data-role="outcome"></div>
          <div class="hb-hand-meta">
            <span class="hb-total-pill" data-role="total"></span>
            <div class="hb-bet-spot is-empty" data-role="betSpot">
              <div class="hb-chip-pile" data-role="chipPile"></div>
              <span class="hb-bet-spot-amount" data-role="betAmt">Place bet</span>
            </div>
          </div>
        `;
        el.playerZone.appendChild(slot);
      }
      updateHandSlotState(idx);
    });
  }

  function updateHandSlotState(idx) {
    const h = state.hands[idx];
    const slot = el.playerZone.querySelector(`[data-hand-index="${idx}"]`);
    if (!h || !slot) return;

    const multi = state.hands.length > 1;
    const isActive = state.activeHand === idx;
    slot.classList.toggle('is-active', isActive && (multi || state.phase === 'playing'));
    slot.classList.toggle('is-dim', multi && state.activeHand !== null && !isActive);

    const totalEl = slot.querySelector('[data-role="total"]');
    if (h.total !== '' && h.total !== null && h.total !== undefined) {
      totalEl.textContent = String(h.total);
      totalEl.classList.add('is-visible');
      const upper = String(h.total).toUpperCase();
      totalEl.classList.toggle('is-bust', isBust(upper));
      totalEl.classList.toggle('is-bj', upper === 'BJ' || upper === 'BLACKJACK');
    } else {
      totalEl.textContent = '';
      totalEl.classList.remove('is-visible', 'is-bust', 'is-bj');
    }

    const betSpot = slot.querySelector('[data-role="betSpot"]');
    const chipPile = slot.querySelector('[data-role="chipPile"]');
    const betAmt = slot.querySelector('[data-role="betAmt"]');
    if (h.bet > 0) {
      betSpot.classList.remove('is-empty');
      betAmt.textContent = `${formatT(h.bet)} T`;
      const discs = visualChipStack(h.bet);
      chipPile.style.display = 'block';
      chipPile.innerHTML = discs.map((d, i) => `
        <span class="hb-chip-disc" style="transform: translateY(${-i * 2.5}px)">${createChipSvg(d, 22)}</span>
      `).join('');
    } else {
      betSpot.classList.add('is-empty');
      chipPile.style.display = 'none';
      chipPile.innerHTML = '';
      betAmt.textContent = state.hands.length === 1 ? 'Tap chips' : '0 T';
    }

    const outEl = slot.querySelector('[data-role="outcome"]');
    outEl.className = 'hb-hand-outcome';
    if (h.outcome) {
      outEl.classList.add('is-show', `is-${h.outcome}`);
      outEl.textContent = h.outcomeText || (h.outcome === 'loss' ? 'Not this hand.' : h.outcome.toUpperCase());
    } else {
      outEl.textContent = '';
    }
  }

  // Initialize first player slot
  renderHandSlots();

  // --- Card Element Creation & Shoe Flight Animation ---
  function createCardElement(parsed, options = {}) {
    const faceDown = Boolean(options.faceDown ?? parsed.faceDown);
    const cardEl = document.createElement('div');
    cardEl.className = 'hb-card';
    if (faceDown) cardEl.classList.add('is-facedown');
    if (options.doubled) cardEl.classList.add('is-doubled');

    const inner = document.createElement('div');
    inner.className = 'hb-card-inner';
    inner.innerHTML = `
      ${faceDown ? '<div class="hb-card-front"></div>' : createCardFaceMarkup(parsed.rank, parsed.suit)}
      <div class="hb-card-back">
        <div class="hb-card-back-pattern">
          <div class="hb-card-back-crest">H</div>
        </div>
      </div>
    `;
    cardEl.appendChild(inner);
    return cardEl;
  }

  function animateCardFromShoe(cardEl, indexInHand, doubled) {
    if (isReducedMotion()) {
      cardEl.style.opacity = '0';
      requestAnimationFrame(() => {
        cardEl.style.opacity = '1';
      });
      return;
    }
    const shoeRect = el.shoe.getBoundingClientRect();
    const cardRect = cardEl.getBoundingClientRect();
    const dx = shoeRect.left - cardRect.left;
    const dy = shoeRect.top - cardRect.top;
    // Slight deterministic angle based on card position
    const restingTilt = doubled ? 90 : ((indexInHand % 3) - 1) * 1.4;

    cardEl.style.transition = 'none';
    cardEl.style.opacity = '0.2';
    cardEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(0.68) rotate(-18deg)`;
    cardEl.getBoundingClientRect(); // force layout commit

    requestAnimationFrame(() => {
      cardEl.style.transition = '';
      cardEl.style.opacity = '1';
      cardEl.style.transform = doubled
        ? 'rotate(90deg) translateY(-4px)'
        : `translate3d(0, 0, 0) scale(1) rotate(${restingTilt}deg)`;
    });
  }

  // --- Deterministic Gold Particle FX ---
  function stopFx() {
    if (state.rafFx) {
      cancelAnimationFrame(state.rafFx);
      state.rafFx = null;
    }
    const ctx = el.fxCanvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, el.fxCanvas.width, el.fxCanvas.height);
  }

  function playWinParticles(tier) {
    stopFx();
    if (isReducedMotion()) return;

    const canvas = el.fxCanvas;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const count = tier === 'blackjack' ? 54 : tier === 'big' ? 42 : tier === 'normal' ? 24 : 14;
    const goldenAngle = 2.399963229728653;

    const particles = Array.from({ length: count }, (_, i) => {
      const ratio = (i + 1) / count;
      const angle = (i * goldenAngle) % (Math.PI * 2);
      const speed = (tier === 'big' || tier === 'blackjack' ? 2.4 : 1.7) + (i % 5) * 0.45;
      return {
        x: w * 0.5 + Math.cos(angle) * (10 + (i % 4) * 6),
        y: h * 0.48 + Math.sin(angle) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (1.8 + (i % 3) * 0.6),
        size: 3 + (i % 4) * 1.4,
        rot: ratio * Math.PI * 2,
        vrot: (i % 2 === 0 ? 1 : -1) * (0.08 + (i % 3) * 0.03),
        gold: i % 3 === 0 ? '#fff0bd' : i % 3 === 1 ? '#dfb866' : '#c49234',
        isCoin: i % 4 === 0
      };
    });

    const start = performance.now();
    const duration = tier === 'blackjack' || tier === 'big' ? 1450 : 950;

    function tick(now) {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      ctx.clearRect(0, 0, w, h);

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.085;
        p.vx *= 0.99;
        p.rot += p.vrot;

        const alpha = Math.max(0, 1 - Math.pow(t, 1.7));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.gold;
        if (p.isCoin) {
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * (0.45 + 0.55 * Math.abs(Math.cos(p.rot * 2))), 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7);
        }
        ctx.restore();
      }

      if (t < 1) {
        state.rafFx = requestAnimationFrame(tick);
      } else {
        stopFx();
      }
    }

    state.rafFx = requestAnimationFrame(tick);
  }

  // --- Event Listeners (UI -> Host Handlers) ---
  function onClick(e) {
    const chipBtn = e.target.closest('[data-chip]');
    if (chipBtn && !chipBtn.disabled) {
      const amount = Number(chipBtn.dataset.chip);
      if (typeof handlers.onBet === 'function') handlers.onBet('main', amount);
      return;
    }

    const actionEl = e.target.closest('[data-action]');
    if (!actionEl || actionEl.disabled) return;
    const act = actionEl.dataset.action;

    if (act === 'payouts') {
      el.payoutModal.classList.add('is-open');
      el.payoutModal.setAttribute('aria-hidden', 'false');
      return;
    }
    if (act === 'closePayouts') {
      el.payoutModal.classList.remove('is-open');
      el.payoutModal.setAttribute('aria-hidden', 'true');
      return;
    }

    const map = {
      clear: handlers.onClearBet,
      deal: handlers.onDeal,
      hit: handlers.onHit,
      stand: handlers.onStand,
      double: handlers.onDouble,
      split: handlers.onSplit,
      newRound: handlers.onNewRound,
      rebet: handlers.onRebet
    };
    if (typeof map[act] === 'function') map[act]();
  }

  function onModalBackdropClick(e) {
    if (e.target === el.payoutModal) {
      el.payoutModal.classList.remove('is-open');
      el.payoutModal.setAttribute('aria-hidden', 'true');
    }
  }

  root.addEventListener('click', onClick);
  el.payoutModal.addEventListener('click', onModalBackdropClick);

  // --- Public Controller API ---
  function setBalance(t) {
    const target = Number(t) || 0;
    const startVal = state.displayedBalance;
    state.balance = target;

    if (state.rafBalance) cancelAnimationFrame(state.rafBalance);
    // A tenth of pay ticking in needs no count-up; a bet or a win still gets one.
    if (isReducedMotion() || startVal === null || Math.abs(target - startVal) < 1) {
      state.displayedBalance = target;
      el.balance.textContent = formatT(target);
      return;
    }

    const startTime = performance.now();
    const duration = 360;
    function step(now) {
      const p = Math.max(0, Math.min(1, (now - startTime) / duration));
      const eased = 1 - Math.pow(1 - p, 3);
      state.displayedBalance = startVal + (target - startVal) * eased;
      el.balance.textContent = formatT(p === 1 ? target : Math.round(state.displayedBalance));
      if (p < 1) {
        state.rafBalance = requestAnimationFrame(step);
      } else {
        state.displayedBalance = target;
        state.rafBalance = null;
      }
    }
    state.rafBalance = requestAnimationFrame(step);
  }

  function setBet(t) {
    const val = Math.max(0, Number(t) || 0);
    state.bet = val;
    el.bet.textContent = formatT(val);
    if (state.hands.length === 1) {
      state.hands[0].bet = val;
      updateHandSlotState(0);
    }
  }

  function setHandBet(handIndex, amount) {
    const idx = Math.max(0, Math.min(3, Number(handIndex) || 0));
    ensureHandSlot(idx);
    state.hands[idx].bet = Math.max(0, Number(amount) || 0);
    updateHandSlotState(idx);
  }

  function setPhase(phase) {
    state.phase = phase;
    Object.entries(el.panels).forEach(([key, panel]) => {
      panel.classList.toggle('is-active', key === phase);
    });
    if (phase === 'betting') {
      el.resultBanner.classList.remove('is-show', 'is-big', 'is-loss');
      el.feltGlow.classList.remove('is-win', 'is-big', 'is-loss');
    }
    state.hands.forEach((_, idx) => updateHandSlotState(idx));
  }

  function setActions(flags = {}) {
    Object.entries(flags).forEach(([key, enabled]) => {
      if (el.btns[key]) el.btns[key].disabled = !enabled;
    });
  }

  function setChipMax(max) {
    root.querySelectorAll('[data-chip]').forEach((b) => { b.disabled = Number(b.dataset.chip) > max; });
  }

  function setShoeLevel(ratio) {
    const clamped = Math.max(0.12, Math.min(1, Number(ratio) || 0.8));
    el.shoeStack.style.setProperty('--shoe-fill', `${Math.round(clamped * 100)}%`);
  }

  function setHandTotal(hand, label) {
    if (hand === 'dealer') {
      if (label === '' || label === null || label === undefined) {
        el.dealerTotal.textContent = '';
        el.dealerTotal.classList.remove('is-visible', 'is-bust', 'is-bj');
      } else {
        el.dealerTotal.textContent = String(label);
        el.dealerTotal.classList.add('is-visible');
        const upper = String(label).toUpperCase();
        el.dealerTotal.classList.toggle('is-bust', isBust(upper));
        el.dealerTotal.classList.toggle('is-bj', upper === 'BJ' || upper === 'BLACKJACK');
      }
      return;
    }
    const idx = hand === 'player' ? 0 : Math.max(0, Math.min(3, Number(hand) || 0));
    ensureHandSlot(idx);
    state.hands[idx].total = label;
    updateHandSlotState(idx);
  }

  function setActiveHand(handIndex) {
    state.activeHand = handIndex === null || handIndex === undefined ? null : Number(handIndex);
    state.hands.forEach((_, idx) => updateHandSlotState(idx));
  }

  function setHandOutcome(hand, outcome, text) {
    const idx = hand === 'player' ? 0 : Math.max(0, Math.min(3, Number(hand) || 0));
    ensureHandSlot(idx);
    state.hands[idx].outcome = outcome;
    state.hands[idx].outcomeText = text || '';
    updateHandSlotState(idx);
  }

  function dealCard(hand, card, options = {}) {
    const parsed = parseCard(card);
    const cardEl = createCardElement(parsed, options);

    if (hand === 'dealer') {
      const idx = state.dealerCards.length;
      state.dealerCards.push({ el: cardEl, parsed });
      el.dealerCards.appendChild(cardEl);
      if (!options.instant) animateCardFromShoe(cardEl, idx, false);
      if (options.total !== undefined) setHandTotal('dealer', options.total);
      return;
    }

    const handIdx = hand === 'player' ? 0 : Math.max(0, Math.min(3, Number(hand) || 0));
    const slot = ensureHandSlot(handIdx);
    const row = slot.querySelector('[data-role="cards"]');
    const idxInHand = state.hands[handIdx].cards.length;
    state.hands[handIdx].cards.push({ el: cardEl, parsed });
    row.appendChild(cardEl);
    if (!options.instant) animateCardFromShoe(cardEl, idxInHand, Boolean(options.doubled));
    if (options.total !== undefined) setHandTotal(handIdx, options.total);
  }

  function revealDealer(card, options = {}) {
    const parsed = parseCard(card);
    const hole = state.dealerCards.find(c => c.el.classList.contains('is-facedown'))
      || state.dealerCards[1]
      || state.dealerCards[0];

    if (!hole) {
      dealCard('dealer', card, options);
      return;
    }

    const inner = hole.el.querySelector('.hb-card-inner');
    const oldFront = inner.querySelector('.hb-card-front');
    if (oldFront) {
      const temp = document.createElement('div');
      temp.innerHTML = createCardFaceMarkup(parsed.rank, parsed.suit);
      oldFront.replaceWith(temp.firstElementChild);
    }
    hole.parsed = { ...parsed, faceDown: false };
    hole.el.classList.remove('is-facedown');
    hole.el.classList.add('is-revealing');
    setTimeout(() => hole.el.classList.remove('is-revealing'), 450);

    if (options.total !== undefined) setHandTotal('dealer', options.total);
  }

  function splitHand(fromIndex, toIndex, options = {}) {
    const srcIdx = Math.max(0, Math.min(3, Number(fromIndex) || 0));
    const dstIdx = toIndex !== undefined
      ? Math.max(0, Math.min(3, Number(toIndex) || 0))
      : Math.min(3, state.hands.length);

    if (dstIdx >= 4 || srcIdx === dstIdx) return;

    const srcHand = state.hands[srcIdx];
    const dstSlot = ensureHandSlot(dstIdx);
    const dstRow = dstSlot.querySelector('[data-role="cards"]');

    if (srcHand && srcHand.cards.length >= 2) {
      const moved = srcHand.cards.pop();
      const beforeRect = moved.el.getBoundingClientRect();

      state.hands[dstIdx].cards.push(moved);
      dstRow.appendChild(moved.el);

      if (!isReducedMotion()) {
        const afterRect = moved.el.getBoundingClientRect();
        const dx = beforeRect.left - afterRect.left;
        const dy = beforeRect.top - afterRect.top;
        moved.el.style.transition = 'none';
        moved.el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        moved.el.getBoundingClientRect();
        requestAnimationFrame(() => {
          moved.el.style.transition = '';
          moved.el.style.transform = 'translate3d(0, 0, 0)';
        });
      }
    }

    if (options.bet !== undefined) {
      state.hands[dstIdx].bet = Number(options.bet) || 0;
    } else if (srcHand) {
      state.hands[dstIdx].bet = srcHand.bet;
    }

    if (options.fromTotal !== undefined) state.hands[srcIdx].total = options.fromTotal;
    if (options.toTotal !== undefined) state.hands[dstIdx].total = options.toTotal;

    renderHandSlots();
  }

  function showWin(amount, options = {}) {
    const val = Number(amount) || 0;
    if (val <= 0) {
      showLoss(options.message);
      return;
    }

    const ratio = state.bet > 0 ? val / state.bet : 1;
    const isBJ = String(options.label || '').toUpperCase().includes('BLACKJACK') || options.tier === 'blackjack';
    const tier = options.tier || (isBJ ? 'blackjack' : ratio >= 2.5 ? 'big' : ratio >= 1 ? 'normal' : 'small');

    el.resultBanner.className = 'hb-result-banner is-show';
    if (tier === 'big' || tier === 'blackjack') el.resultBanner.classList.add('is-big');

    el.resultKicker.textContent = options.label || (tier === 'blackjack' ? 'BLACKJACK · 3:2' : tier === 'big' ? 'BIG WIN' : 'WINNER');
    el.resultMain.textContent = `+${formatT(val)} T`;
    el.resultSub.textContent = options.subtitle || '';

    el.feltGlow.className = 'hb-felt-glow';
    el.feltGlow.classList.add(tier === 'big' || tier === 'blackjack' ? 'is-big' : 'is-win');

    playWinParticles(tier);
  }

  function showLoss(message = 'Not this hand.', subtitle = '') {
    stopFx();
    el.resultBanner.className = 'hb-result-banner is-show is-loss';
    el.resultKicker.textContent = 'HAND COMPLETE';
    el.resultMain.textContent = message || 'Not this hand.';
    el.resultSub.textContent = subtitle;

    el.feltGlow.className = 'hb-felt-glow is-loss';
  }

  function showPush(message = 'Your bet came back.') {
    stopFx();
    el.resultBanner.className = 'hb-result-banner is-show';
    el.resultKicker.textContent = 'TIE';
    el.resultMain.textContent = 'PUSH';
    el.resultSub.textContent = message;
    el.feltGlow.className = 'hb-felt-glow';
  }

  function showMessage(text, tone = 'neutral', durationMs = 2200) {
    if (state.toastTimer) clearTimeout(state.toastTimer);
    if (!text) {
      el.toast.classList.remove('is-show');
      return;
    }
    el.toast.className = 'hb-table-toast is-show';
    if (tone === 'gold') el.toast.classList.add('is-gold');
    if (tone === 'loss') el.toast.classList.add('is-loss');
    el.toast.textContent = text;

    if (durationMs > 0) {
      state.toastTimer = setTimeout(() => {
        el.toast.classList.remove('is-show');
      }, durationMs);
    }
  }

  function reset() {
    stopFx();
    if (state.toastTimer) clearTimeout(state.toastTimer);
    el.toast.classList.remove('is-show');

    state.dealerCards = [];
    el.dealerCards.innerHTML = '';
    setHandTotal('dealer', '');

    state.hands = [createHandState(0)];
    state.activeHand = null;
    el.playerZone.innerHTML = '';
    renderHandSlots();

    el.resultBanner.className = 'hb-result-banner';
    el.feltGlow.className = 'hb-felt-glow';

    setBet(0);
    setPhase('betting');
    setActions({ clear: false, deal: false, hit: false, stand: false, double: false, split: false, newRound: true, rebet: true });
  }

  function destroy() {
    stopFx();
    if (state.rafBalance) cancelAnimationFrame(state.rafBalance);
    if (state.toastTimer) clearTimeout(state.toastTimer);
    root.removeEventListener('click', onClick);
    el.payoutModal.removeEventListener('click', onModalBackdropClick);
    root.remove();
  }

  // Initial clean state
  setActions({ clear: false, deal: false, hit: false, stand: false, double: false, split: false });

  return {
    dealCard,
    revealDealer,
    splitHand,
    setActiveHand,
    setHandTotal,
    setHandOutcome,
    setHandBet,
    setBalance,
    setBet,
    setPhase,
    setActions,
    setChipMax,
    setShoeLevel,
    showWin,
    showLoss,
    showPush,
    showMessage,
    reset,
    destroy
  };
}
