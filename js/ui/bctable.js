/**
 * Hourbook baccarat table: the cards, the felt and the chips.
 * Designed with Gemini. Looks only: it never deals, scores, pays a bet or touches the wallet.
 * js/core/baccarat.js deals every card and settles every bet; js/ui/casino.js feeds the results in here.
 * Hourbook changes: card faces only take real ranks and suits, calm wording with no dashes,
 * and a chip cap from the wallet (setChipMax). Payout labels were checked against the engine and match.
 *
 * Scoped CSS: every class is prefixed with "bac-".
 */

const STYLE_ID = 'bac-styles-v1';
const DEFAULT_CHIPS = [1, 5, 15, 30, 50];

const SUIT_META = Object.freeze({
  S: { symbol: '♠', color: 'black', label: 'Spades' },
  H: { symbol: '♥', color: 'red',   label: 'Hearts' },
  D: { symbol: '♦', color: 'red',   label: 'Diamonds' },
  C: { symbol: '♣', color: 'black', label: 'Clubs' },
});

const RANKS = new Set(['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']);

const SPOT_DEFS = Object.freeze({
  player:     { spot: 'player',     title: 'PLAYER',      payout: '1:1',           sub: '' },
  tie:        { spot: 'tie',        title: 'TIE',         payout: '8:1',           sub: '' },
  banker:     { spot: 'banker',     title: 'BANKER',      payout: '1:1',           sub: 'No Comm' },
  panda8:     { spot: 'panda8',     title: 'PANDA 8',     payout: '25:1',          sub: '3-Card 8' },
  dragon7:    { spot: 'dragon7',    title: 'DRAGON 7',    payout: '40:1',          sub: '3-Card 7' },
  playerPair: { spot: 'playerPair', title: 'PLAYER PAIR', payout: '11:1',          sub: '' },
  bankerPair: { spot: 'bankerPair', title: 'BANKER PAIR', payout: '11:1',          sub: '' },
});

// ============================================================================
// 1. PURE FORMATTING HELPERS (DISPLAY ONLY)
// ============================================================================

function formatAmount(value, currency) {
  const num = Number(value) || 0;
  const formatted = Number.isInteger(num)
    ? num.toLocaleString('en-US')
    : num.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  return currency ? `${formatted} ${currency}` : formatted;
}

function formatChipShort(value) {
  const n = Number(value) || 0;
  if (n >= 1000) return `${+(n / 1000).toFixed(1)}k`;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function normalizeHistoryItem(item) {
  if (typeof item === 'string') {
    const up = item.trim().toUpperCase();
    if (up === 'P8' || up === 'PANDA8') return { code: 'P', panda8: true, dragon7: false };
    if (up === 'B7' || up === 'D7' || up === 'DRAGON7') return { code: 'B', panda8: false, dragon7: true };
    if (up.startsWith('P')) return { code: 'P', panda8: false, dragon7: false };
    if (up.startsWith('B')) return { code: 'B', panda8: false, dragon7: false };
    if (up.startsWith('T')) return { code: 'T', panda8: false, dragon7: false };
    return null;
  }
  if (item && typeof item === 'object') {
    const raw = String(item.result ?? item.winner ?? item.outcome ?? item.code ?? '').trim().toUpperCase();
    let code = null;
    if (raw === 'P' || raw === 'PLAYER') code = 'P';
    else if (raw === 'B' || raw === 'BANKER') code = 'B';
    else if (raw === 'T' || raw === 'TIE') code = 'T';
    if (!code) return null;
    return {
      code,
      panda8: Boolean(item.panda8),
      dragon7: Boolean(item.dragon7),
    };
  }
  return null;
}

// ============================================================================
// 2. SCOPED STYLES (ALL CLASSES PREFIXED WITH "bac-")
// ============================================================================

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.bac-root {
  --bac-bg: #07090d;
  --bac-glass: rgba(16, 21, 31, 0.8);
  --bac-glass-hi: rgba(24, 32, 46, 0.86);
  --bac-border: rgba(255, 255, 255, 0.09);
  --bac-border-strong: rgba(255, 255, 255, 0.16);
  --bac-lime: #b8ff2c;
  --bac-cyan: #00e5ff;
  --bac-red: #ff3b5c;
  --bac-emerald: #12b86a;
  --bac-amber: #ffd166;
  --bac-text: #f3f6fb;
  --bac-muted: #8b96a9;
  --bac-calm: #9aa7bc;

  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: var(--bac-text);
  width: 100%;
  max-width: 420px;
  margin: 0 auto;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 8px;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.bac-root *, .bac-root *::before, .bac-root *::after {
  box-sizing: border-box;
}
.bac-mono {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}
.bac-display {
  font-family: 'Space Grotesk', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
}

/* HUD Bar */
.bac-hud {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 16px;
  background: var(--bac-glass);
  border: 1px solid var(--bac-border);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}
.bac-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.bac-stat-right {
  align-items: flex-end;
  text-align: right;
}
.bac-stat-label {
  font-size: 10px;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--bac-muted);
  font-weight: 600;
}
.bac-stat-val {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.bac-val-balance { color: var(--bac-lime); }
.bac-val-bet { color: var(--bac-cyan); }

.bac-phase-pill {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  border: 1px solid var(--bac-border-strong);
  background: rgba(255, 255, 255, 0.04);
  color: var(--bac-muted);
  transition: color 0.22s ease, border-color 0.22s ease, background 0.22s ease;
}
.bac-root[data-phase="betting"] .bac-phase-pill {
  color: var(--bac-text);
  border-color: rgba(255, 255, 255, 0.18);
}
.bac-root[data-phase="dealing"] .bac-phase-pill {
  color: var(--bac-cyan);
  border-color: rgba(0, 229, 255, 0.45);
  background: rgba(0, 229, 255, 0.09);
}
.bac-root[data-phase="result"] .bac-phase-pill {
  color: var(--bac-lime);
  border-color: rgba(184, 255, 44, 0.45);
  background: rgba(184, 255, 44, 0.09);
}

/* Road + 8-Deck Shoe Strip */
.bac-meta-strip {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  border-radius: 13px;
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.065);
}
.bac-road-wrap {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
  padding: 2px 0;
}
.bac-road-wrap::-webkit-scrollbar { display: none; }
.bac-road-label {
  font-size: 9.5px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--bac-muted);
  font-weight: 700;
  flex-shrink: 0;
  margin-right: 2px;
}
.bac-road-empty {
  font-size: 11px;
  color: rgba(139, 150, 169, 0.65);
  white-space: nowrap;
}
.bac-bead {
  position: relative;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 800;
  color: #fff;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.16);
}
.bac-bead-p {
  background: linear-gradient(180deg, #0099c4, #084d72);
  border-color: rgba(0, 229, 255, 0.45);
}
.bac-bead-b {
  background: linear-gradient(180deg, #e0294b, #96142e);
  border-color: rgba(255, 92, 122, 0.45);
}
.bac-bead-t {
  background: linear-gradient(180deg, #14b86a, #0b7543);
  border-color: rgba(46, 229, 146, 0.45);
}
.bac-bead-latest {
  box-shadow: 0 0 0 1.5px var(--bac-lime), 0 0 8px rgba(184, 255, 44, 0.28);
}
.bac-bead-mark {
  position: absolute;
  top: -3px;
  right: -3px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  font-size: 7.5px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  box-shadow: 0 0 0 1.2px #07090d;
}
.bac-bead-mark-p8 {
  background: var(--bac-lime);
  color: #07090d;
}
.bac-bead-mark-d7 {
  background: var(--bac-amber);
  color: #07090d;
}

/* 8-Deck Shoe Gauge */
.bac-shoe {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  flex-shrink: 0;
  padding-left: 8px;
  border-left: 1px solid rgba(255, 255, 255, 0.08);
}
.bac-shoe-top {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  color: var(--bac-muted);
}
.bac-shoe-pct {
  color: var(--bac-text);
  font-size: 10px;
}
.bac-shoe-track {
  width: 58px;
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}
.bac-shoe-fill {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--bac-cyan), var(--bac-lime));
  transform-origin: left center;
  transform: scaleX(1);
  transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), background 0.3s ease;
  will-change: transform;
}
.bac-shoe-low .bac-shoe-fill {
  background: linear-gradient(90deg, #ff7a45, var(--bac-amber));
}

/* Card Table Arena */
.bac-arena {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 18px;
  background:
    radial-gradient(circle at 20% 20%, rgba(0, 229, 255, 0.09), transparent 48%),
    radial-gradient(circle at 80% 20%, rgba(255, 59, 92, 0.09), transparent 48%),
    rgba(11, 15, 23, 0.92);
  border: 1px solid var(--bac-border);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  overflow: hidden;
}
.bac-hands-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.bac-hand-panel {
  position: relative;
  border-radius: 14px;
  padding: 8px 8px 9px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  flex-direction: column;
  gap: 7px;
  transition: border-color 0.25s ease, background 0.25s ease, opacity 0.25s ease, box-shadow 0.25s ease;
}
.bac-hand-player {
  border-top: 2px solid rgba(0, 229, 255, 0.45);
}
.bac-hand-banker {
  border-top: 2px solid rgba(255, 59, 92, 0.48);
}
.bac-hand-win {
  border-color: rgba(184, 255, 44, 0.65);
  background: rgba(184, 255, 44, 0.07);
  box-shadow: 0 0 18px rgba(184, 255, 44, 0.14);
}
.bac-hand-push {
  border-color: rgba(255, 209, 102, 0.48);
  background: rgba(255, 209, 102, 0.06);
}
.bac-hand-dim {
  opacity: 0.62;
}
.bac-hand-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.bac-hand-title {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}
.bac-hand-player .bac-hand-title { color: var(--bac-cyan); }
.bac-hand-banker .bac-hand-title { color: #ff6b84; }

.bac-score-pill {
  min-width: 26px;
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  background: rgba(7, 9, 13, 0.78);
  border: 1px solid rgba(255, 255, 255, 0.14);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 800;
  color: var(--bac-text);
  transition: border-color 0.2s ease, color 0.2s ease, transform 0.2s ease;
}
.bac-score-pop {
  transform: scale(1.12);
  border-color: var(--bac-lime);
  color: var(--bac-lime);
}

/* Card Stage inside each Hand Panel (fixed height prevents layout shift) */
.bac-card-stage {
  position: relative;
  height: 118px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 4px;
}
.bac-cards-main-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 68px;
  width: 100%;
}
.bac-cards-third-row {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 46px;
  width: 100%;
}

.bac-card-slot {
  position: relative;
  width: 48px;
  height: 68px;
  border-radius: 8px;
  border: 1px dashed rgba(255, 255, 255, 0.09);
  background: rgba(255, 255, 255, 0.015);
  perspective: 600px;
}
.bac-card-slot-third {
  width: 68px;
  height: 48px;
  border-color: transparent;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
}
.bac-card-slot-filled {
  border-color: transparent;
  background: transparent;
}

/* Playing Card (GPU-composited slide + 3D flip) */
.bac-card {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 48px;
  height: 68px;
  margin-top: -34px;
  margin-left: -24px;
  transform-style: preserve-3d;
  opacity: 0;
  will-change: transform, opacity;
  transition: transform 0.42s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease;
}
.bac-card-landed {
  opacity: 1;
}
.bac-card-inner {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  transform: rotateY(180deg);
  transition: transform 0.38s cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform;
}
.bac-card-flipped .bac-card-inner {
  transform: rotateY(0deg);
}
.bac-card-face,
.bac-card-back {
  position: absolute;
  inset: 0;
  border-radius: 8px;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}
.bac-card-face {
  background: linear-gradient(165deg, #fbfcff 0%, #eaEFF7 100%);
  border: 1px solid rgba(255, 255, 255, 0.85);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.48);
  padding: 4px 5px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  color: #101622;
}
.bac-card-red .bac-card-face {
  color: #d91f41;
}
.bac-card-corner {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1;
  gap: 1px;
}
.bac-card-rank {
  font-size: 12px;
  font-weight: 800;
  letter-spacing: -0.04em;
}
.bac-card-suit-sm {
  font-size: 9.5px;
  line-height: 1;
}
.bac-card-pip {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -48%);
  font-size: 22px;
  line-height: 1;
  opacity: 0.9;
}
.bac-card-corner-br {
  align-self: flex-end;
  transform: rotate(180deg);
}

.bac-card-back {
  transform: rotateY(180deg);
  background:
    repeating-linear-gradient(
      45deg,
      rgba(0, 229, 255, 0.14) 0px,
      rgba(0, 229, 255, 0.14) 2px,
      transparent 2px,
      transparent 6px
    ),
    linear-gradient(145deg, #162033, #0b101b);
  border: 1.5px solid rgba(0, 229, 255, 0.42);
  box-shadow: 0 5px 12px rgba(0, 0, 0, 0.5);
}
.bac-card-back::after {
  content: '';
  position: absolute;
  inset: 4px;
  border-radius: 5px;
  border: 1px solid rgba(184, 255, 44, 0.25);
}

/* Hand Outcome Ribbon Tag */
.bac-hand-tag {
  position: absolute;
  bottom: 5px;
  left: 50%;
  transform: translateX(-50%);
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.22s ease;
  z-index: 4;
}
.bac-hand-tag-show {
  opacity: 1;
}
.bac-hand-tag-win {
  background: var(--bac-lime);
  color: #07090d;
}
.bac-hand-tag-push {
  background: rgba(255, 209, 102, 0.95);
  color: #07090d;
}
.bac-hand-tag-panda {
  background: linear-gradient(90deg, var(--bac-cyan), var(--bac-lime));
  color: #07090d;
}

/* Dragon 7 Dedicated Callout (explicitly states "Banker bets push") */
.bac-dragon-callout {
  display: none;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 10px;
  background: linear-gradient(90deg, rgba(255, 209, 102, 0.16), rgba(255, 59, 92, 0.14));
  border: 1px solid rgba(255, 209, 102, 0.48);
  color: var(--bac-amber);
  font-size: 11px;
  font-weight: 700;
}
.bac-dragon-callout-show {
  display: flex;
}
.bac-dragon-callout-pill {
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(255, 209, 102, 0.2);
  border: 1px solid rgba(255, 209, 102, 0.5);
  font-size: 9.5px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
}

/* Status Banner */
.bac-banner {
  width: 100%;
  min-height: 34px;
  padding: 6px 11px;
  border-radius: 11px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 500;
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(255, 255, 255, 0.07);
  color: var(--bac-muted);
  transition: background 0.22s ease, border-color 0.22s ease, color 0.22s ease;
}
.bac-banner[data-tone="info"] {
  color: #d0d9e8;
  border-color: rgba(0, 229, 255, 0.24);
  background: rgba(0, 229, 255, 0.06);
}
.bac-banner[data-tone="warn"] {
  color: var(--bac-amber);
  border-color: rgba(255, 209, 102, 0.34);
  background: rgba(255, 209, 102, 0.08);
}
.bac-banner[data-tone="win"] {
  color: var(--bac-lime);
  border-color: rgba(184, 255, 44, 0.44);
  background: linear-gradient(90deg, rgba(184, 255, 44, 0.14), rgba(0, 229, 255, 0.06));
  box-shadow: 0 0 18px rgba(184, 255, 44, 0.1);
}
.bac-banner[data-tone="loss"] {
  color: var(--bac-calm);
  border-color: rgba(154, 167, 188, 0.22);
  background: rgba(154, 167, 188, 0.06);
}
.bac-banner-main {
  font-weight: 600;
  letter-spacing: -0.01em;
}
.bac-banner-sub {
  font-size: 11px;
  opacity: 0.85;
  white-space: nowrap;
}

/* Betting Felt */
.bac-felt {
  padding: 9px;
  border-radius: 18px;
  background: linear-gradient(180deg, rgba(16, 23, 34, 0.88), rgba(10, 14, 22, 0.94));
  border: 1px solid var(--bac-border);
  display: flex;
  flex-direction: column;
  gap: 7px;
  transition: opacity 0.22s ease;
}
.bac-root[data-phase="dealing"] .bac-felt {
  opacity: 0.72;
  pointer-events: none;
}

/* Main Row: Player (big) | Tie (center) | Banker (big) */
.bac-main-spots {
  display: grid;
  grid-template-columns: 1.4fr 0.82fr 1.4fr;
  gap: 6px;
}

/* Side Bets Grid: 4 smaller clearly labeled spots */
.bac-side-spots {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.bac-spot {
  position: relative;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: rgba(255, 255, 255, 0.035);
  color: var(--bac-text);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 9px 6px;
  gap: 2px;
  transition: transform 0.12s ease, border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease;
  overflow: visible;
}
.bac-spot:active {
  transform: scale(0.96);
}
.bac-spot-main {
  min-height: 74px;
  padding: 10px 6px;
}
.bac-spot-side {
  min-height: 44px;
  padding: 6px 10px;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  border-radius: 11px;
}

/* Spot Color Accents */
.bac-spot-player {
  background: linear-gradient(180deg, rgba(0, 229, 255, 0.14), rgba(0, 118, 158, 0.12));
  border-color: rgba(0, 229, 255, 0.3);
}
.bac-spot-banker {
  background: linear-gradient(180deg, rgba(255, 59, 92, 0.16), rgba(156, 20, 48, 0.13));
  border-color: rgba(255, 59, 92, 0.34);
}
.bac-spot-tie {
  background: linear-gradient(180deg, rgba(18, 184, 106, 0.16), rgba(11, 110, 63, 0.12));
  border-color: rgba(18, 184, 106, 0.32);
}
.bac-spot-panda8 {
  background: linear-gradient(135deg, rgba(0, 229, 255, 0.08), rgba(184, 255, 44, 0.05));
  border-color: rgba(0, 229, 255, 0.2);
}
.bac-spot-dragon7 {
  background: linear-gradient(135deg, rgba(255, 59, 92, 0.09), rgba(255, 209, 102, 0.06));
  border-color: rgba(255, 209, 102, 0.24);
}
.bac-spot-playerPair {
  background: rgba(0, 229, 255, 0.045);
  border-color: rgba(0, 229, 255, 0.16);
}
.bac-spot-bankerPair {
  background: rgba(255, 59, 92, 0.05);
  border-color: rgba(255, 59, 92, 0.18);
}

.bac-spot-title {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1.1;
}
.bac-spot-side .bac-spot-title {
  font-size: 10.5px;
  letter-spacing: 0.04em;
  text-align: left;
}
.bac-spot-left {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
}
.bac-spot-payout {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--bac-muted);
}
.bac-spot-main .bac-spot-payout {
  color: rgba(243, 246, 251, 0.85);
}
.bac-spot-side .bac-spot-payout {
  font-size: 10.5px;
  color: var(--bac-cyan);
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(7, 9, 13, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.bac-spot-dragon7 .bac-spot-payout {
  color: var(--bac-amber);
}
.bac-spot-panda8 .bac-spot-payout {
  color: var(--bac-lime);
}
.bac-spot-sub {
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--bac-muted);
}

/* Outcome States on Spots */
.bac-spot-win {
  border-color: var(--bac-lime) !important;
  box-shadow: 0 0 0 1.5px rgba(184, 255, 44, 0.55), 0 0 18px rgba(184, 255, 44, 0.25);
  background: linear-gradient(180deg, rgba(184, 255, 44, 0.2), rgba(184, 255, 44, 0.08)) !important;
}
.bac-spot-push {
  border-color: rgba(255, 209, 102, 0.72) !important;
  box-shadow: 0 0 0 1px rgba(255, 209, 102, 0.35);
  background: linear-gradient(180deg, rgba(255, 209, 102, 0.14), rgba(255, 209, 102, 0.04)) !important;
}
.bac-spot-state-tag {
  position: absolute;
  bottom: -6px;
  left: 50%;
  transform: translateX(-50%);
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 8.5px;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  pointer-events: none;
  z-index: 6;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.55);
}
.bac-spot-state-win {
  background: var(--bac-lime);
  color: #07090d;
}
.bac-spot-state-push {
  background: var(--bac-amber);
  color: #07090d;
}

/* Chip Badge on Spots */
.bac-chip-badge {
  position: absolute;
  top: -6px;
  right: -5px;
  min-width: 22px;
  height: 20px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--bac-lime);
  color: #07090d;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 9.5px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 7px rgba(0, 0, 0, 0.65), 0 0 0 1.5px #07090d;
  pointer-events: none;
  z-index: 7;
  animation: bacChipPop 0.18s cubic-bezier(0.22, 1, 0.36, 1);
}
@keyframes bacChipPop {
  0% { transform: scale(0.55); opacity: 0; }
  100% { transform: scale(1); opacity: 1; }
}

/* Chip Rack */
.bac-chip-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 15px;
  background: var(--bac-glass);
  border: 1px solid var(--bac-border);
}
.bac-chip-label {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--bac-muted);
  flex-shrink: 0;
}
.bac-chips {
  display: flex;
  align-items: center;
  gap: 7px;
  overflow-x: auto;
  scrollbar-width: none;
}
.bac-chips::-webkit-scrollbar { display: none; }
.bac-chip-btn {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  border: 2px dashed rgba(255, 255, 255, 0.34);
  background: radial-gradient(circle at 35% 30%, #2b364d, #131925);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  padding: 0;
  transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
}
.bac-chip-btn[data-idx="0"] { background: radial-gradient(circle at 35% 30%, #37435a, #19202e); }
.bac-chip-btn[data-idx="1"] { background: radial-gradient(circle at 35% 30%, #e03152, #8c142c); }
.bac-chip-btn[data-idx="2"] { background: radial-gradient(circle at 35% 30%, #00a8cc, #0b536e); }
.bac-chip-btn[data-idx="3"] { background: radial-gradient(circle at 35% 30%, #16b86e, #0a6b3e); }
.bac-chip-btn[data-idx="4"] { background: radial-gradient(circle at 35% 30%, #9b5de5, #4d2282); }
.bac-chip-active {
  transform: translateY(-2px) scale(1.07);
  border-style: solid;
  border-color: var(--bac-lime);
  box-shadow: 0 0 0 2px rgba(184, 255, 44, 0.25), 0 6px 14px rgba(0, 0, 0, 0.45);
}
.bac-chip-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
  transform: none;
}

/* Action Bar */
.bac-actions {
  display: grid;
  grid-template-columns: 1fr 1.15fr 1.55fr;
  gap: 8px;
}
.bac-actions-result {
  grid-template-columns: 1fr 1fr;
}
.bac-btn {
  height: 44px;
  border-radius: 14px;
  border: 1px solid var(--bac-border-strong);
  background: var(--bac-glass);
  color: var(--bac-text);
  font-family: 'Space Grotesk', 'Inter', sans-serif;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.02em;
  cursor: pointer;
  transition: transform 0.13s ease, background 0.18s ease, border-color 0.18s ease, opacity 0.18s ease, box-shadow 0.18s ease;
}
.bac-btn:active:not(:disabled) {
  transform: scale(0.97);
}
.bac-btn:disabled {
  opacity: 0.36;
  cursor: not-allowed;
}
.bac-btn-primary {
  background: linear-gradient(135deg, #c6ff47, #98e619);
  color: #07090d;
  border-color: rgba(184, 255, 44, 0.85);
  box-shadow: 0 6px 18px rgba(184, 255, 44, 0.2);
}
.bac-btn-primary:hover:not(:disabled) {
  box-shadow: 0 8px 22px rgba(184, 255, 44, 0.34);
}
.bac-btn-secondary:hover:not(:disabled) {
  border-color: rgba(0, 229, 255, 0.42);
  background: rgba(0, 229, 255, 0.08);
}
.bac-btn-hidden {
  display: none;
}

@media (prefers-reduced-motion: reduce) {
  .bac-card,
  .bac-card-inner,
  .bac-shoe-fill,
  .bac-chip-badge,
  .bac-spot,
  .bac-btn,
  .bac-chip-btn,
  .bac-banner,
  .bac-hand-panel {
    transition: none !important;
    animation: none !important;
  }
}
`;
  document.head.appendChild(style);
}

// ============================================================================
// 3. PUBLIC MOUNT API
// ============================================================================

export function mount(container, handlers = {}, options = {}) {
  if (!container) {
    throw new Error('baccarat.mount(container, handlers) requires a valid DOM container element.');
  }

  injectStyles();

  const currency = options.currency !== undefined ? options.currency : 'T';
  let chips = Array.isArray(options.chips) && options.chips.length ? [...options.chips] : [...DEFAULT_CHIPS];
  let selectedChip = chips.includes(options.initialChip) ? options.initialChip : chips[Math.min(1, chips.length - 1)];

  // Internal presentation state (zero game logic)
  let balance = 0;
  let totalBet = 0;
  let phase = 'betting';
  let shoeFraction = 1;
  let placedBets = new Map(); // spot -> amount
  let pendingTimers = new Set();
  let dealGeneration = 0;
  let chipMax = Infinity; // chips worth more than the wallet allows stay greyed out

  const actionsState = {
    clear: false,
    rebet: false,
    deal: false,
    newRound: false,
  };

  const mqlReduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reducedMotionOverride = null;
  const isReducedMotion = () => (
    reducedMotionOverride !== null ? reducedMotionOverride : Boolean(mqlReduced && mqlReduced.matches)
  );

  function scheduleTimer(fn, ms) {
    const id = setTimeout(() => {
      pendingTimers.delete(id);
      fn();
    }, ms);
    pendingTimers.add(id);
    return id;
  }

  function clearPendingTimers() {
    for (const id of pendingTimers) clearTimeout(id);
    pendingTimers.clear();
  }

  // --- Build DOM ---
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'bac-root';
  root.dataset.phase = phase;

  root.innerHTML = `
    <div class="bac-hud">
      <div class="bac-stat">
        <span class="bac-stat-label">Balance</span>
        <span class="bac-stat-val bac-val-balance bac-mono" data-el="balance">0 ${currency}</span>
      </div>
      <div class="bac-phase-pill bac-display" data-el="phase">Betting</div>
      <div class="bac-stat bac-stat-right">
        <span class="bac-stat-label">Total Bet</span>
        <span class="bac-stat-val bac-val-bet bac-mono" data-el="bet">0 ${currency}</span>
      </div>
    </div>

    <div class="bac-meta-strip">
      <div class="bac-road-wrap" data-el="road" aria-label="Baccarat results road">
        <span class="bac-road-label">Road</span>
        <span class="bac-road-empty">No hands yet</span>
      </div>
      <div class="bac-shoe" data-el="shoe" aria-label="8-deck shoe level">
        <div class="bac-shoe-top">
          <span>8D SHOE</span>
          <span class="bac-shoe-pct bac-mono" data-el="shoe-pct">100%</span>
        </div>
        <div class="bac-shoe-track">
          <div class="bac-shoe-fill" data-el="shoe-fill"></div>
        </div>
      </div>
    </div>

    <div class="bac-arena">
      <div class="bac-hands-grid">
        <div class="bac-hand-panel bac-hand-player" data-el="panel-player">
          <div class="bac-hand-head">
            <span class="bac-hand-title bac-display">Player</span>
            <span class="bac-score-pill bac-mono" data-el="score-player">—</span>
          </div>
          <div class="bac-card-stage">
            <div class="bac-cards-main-row">
              <div class="bac-card-slot" data-el="slot-player-0"></div>
              <div class="bac-card-slot" data-el="slot-player-1"></div>
            </div>
            <div class="bac-cards-third-row">
              <div class="bac-card-slot bac-card-slot-third" data-el="slot-player-2"></div>
            </div>
          </div>
          <span class="bac-hand-tag bac-display" data-el="tag-player"></span>
        </div>

        <div class="bac-hand-panel bac-hand-banker" data-el="panel-banker">
          <div class="bac-hand-head">
            <span class="bac-hand-title bac-display">Banker</span>
            <span class="bac-score-pill bac-mono" data-el="score-banker">—</span>
          </div>
          <div class="bac-card-stage">
            <div class="bac-cards-main-row">
              <div class="bac-card-slot" data-el="slot-banker-0"></div>
              <div class="bac-card-slot" data-el="slot-banker-1"></div>
            </div>
            <div class="bac-cards-third-row">
              <div class="bac-card-slot bac-card-slot-third" data-el="slot-banker-2"></div>
            </div>
          </div>
          <span class="bac-hand-tag bac-display" data-el="tag-banker"></span>
        </div>
      </div>

      <div class="bac-dragon-callout" data-el="dragon-callout" role="status">
        <span>DRAGON 7 · Banker bets push</span>
        <span class="bac-dragon-callout-pill bac-mono">40:1</span>
      </div>

      <div class="bac-banner" data-el="banner" data-tone="neutral" role="status" aria-live="polite">
        <span class="bac-banner-main" data-el="banner-main">Place your bets</span>
        <span class="bac-banner-sub bac-mono" data-el="banner-sub">EZ Baccarat</span>
      </div>
    </div>

    <div class="bac-felt" data-el="felt">
      <div class="bac-main-spots" data-el="main-spots"></div>
      <div class="bac-side-spots" data-el="side-spots"></div>
    </div>

    <div class="bac-chip-bar">
      <span class="bac-chip-label">Chips</span>
      <div class="bac-chips" data-el="chips" role="radiogroup" aria-label="Chip denominations"></div>
    </div>

    <div class="bac-actions" data-el="actions">
      <button type="button" class="bac-btn bac-btn-secondary" data-el="btn-clear">Clear</button>
      <button type="button" class="bac-btn bac-btn-secondary bac-btn-hidden" data-el="btn-new-round">New Bet</button>
      <button type="button" class="bac-btn bac-btn-secondary" data-el="btn-rebet">Same Bet</button>
      <button type="button" class="bac-btn bac-btn-primary" data-el="btn-deal">Deal</button>
    </div>
  `;

  container.appendChild(root);

  const q = (sel) => root.querySelector(`[data-el="${sel}"]`);
  const elBalance = q('balance');
  const elBet = q('bet');
  const elPhase = q('phase');
  const elRoad = q('road');
  const elShoe = q('shoe');
  const elShoePct = q('shoe-pct');
  const elShoeFill = q('shoe-fill');
  const elPanelPlayer = q('panel-player');
  const elPanelBanker = q('panel-banker');
  const elScorePlayer = q('score-player');
  const elScoreBanker = q('score-banker');
  const elTagPlayer = q('tag-player');
  const elTagBanker = q('tag-banker');
  const elDragonCallout = q('dragon-callout');
  const elBanner = q('banner');
  const elBannerMain = q('banner-main');
  const elBannerSub = q('banner-sub');
  const elMainSpots = q('main-spots');
  const elSideSpots = q('side-spots');
  const elChips = q('chips');
  const elActions = q('actions');
  const btnClear = q('btn-clear');
  const btnNewRound = q('btn-new-round');
  const btnRebet = q('btn-rebet');
  const btnDeal = q('btn-deal');

  const cardSlots = {
    player: [q('slot-player-0'), q('slot-player-1'), q('slot-player-2')],
    banker: [q('slot-banker-0'), q('slot-banker-1'), q('slot-banker-2')],
  };

  // --- Build Betting Spots ---
  const spotElements = new Map();

  function createSpotButton(def, isMain) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `bac-spot ${isMain ? 'bac-spot-main' : 'bac-spot-side'} bac-spot-${def.spot}`;
    btn.dataset.spot = def.spot;
    btn.setAttribute('aria-label', `${def.title} pays ${def.payout}${def.sub ? ', ' + def.sub : ''}`);

    if (isMain) {
      btn.innerHTML = `
        <span class="bac-spot-title bac-display">${def.title}</span>
        <span class="bac-spot-payout bac-mono">${def.payout}</span>
        ${def.sub ? `<span class="bac-spot-sub">${def.sub}</span>` : ''}
      `;
    } else {
      btn.innerHTML = `
        <span class="bac-spot-left">
          <span class="bac-spot-title bac-display">${def.title}</span>
          ${def.sub ? `<span class="bac-spot-sub">${def.sub}</span>` : ''}
        </span>
        <span class="bac-spot-payout bac-mono">${def.payout}</span>
      `;
    }

    btn.addEventListener('click', () => {
      if (phase === 'dealing') return;
      if (typeof handlers.onBet === 'function') {
        handlers.onBet(def.spot, selectedChip);
      }
    });

    spotElements.set(def.spot, btn);
    return btn;
  }

  for (const spotKey of ['player', 'tie', 'banker']) {
    elMainSpots.appendChild(createSpotButton(SPOT_DEFS[spotKey], true));
  }
  for (const spotKey of ['panda8', 'dragon7', 'playerPair', 'bankerPair']) {
    elSideSpots.appendChild(createSpotButton(SPOT_DEFS[spotKey], false));
  }

  // --- Chip Rack ---
  function renderChips() {
    elChips.innerHTML = '';
    chips.forEach((val, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `bac-chip-btn bac-mono${val === selectedChip ? ' bac-chip-active' : ''}`;
      btn.dataset.idx = String(idx % 5);
      btn.dataset.chip = String(val);
      btn.textContent = formatChipShort(val);
      btn.disabled = phase === 'dealing' || val > chipMax;
      btn.setAttribute('aria-label', `Select ${val} ${currency} chip`);
      btn.setAttribute('aria-checked', String(val === selectedChip));
      btn.addEventListener('click', () => {
        selectedChip = val;
        renderChips();
      });
      elChips.appendChild(btn);
    });
  }

  // --- Wire Action Buttons ---
  btnClear.addEventListener('click', () => {
    if (btnClear.disabled) return;
    if (typeof handlers.onClearBet === 'function') handlers.onClearBet();
  });

  btnRebet.addEventListener('click', () => {
    if (btnRebet.disabled) return;
    if (typeof handlers.onRebet === 'function') handlers.onRebet();
  });

  btnDeal.addEventListener('click', () => {
    if (btnDeal.disabled) return;
    if (typeof handlers.onDeal === 'function') handlers.onDeal();
  });

  btnNewRound.addEventListener('click', () => {
    if (btnNewRound.disabled) return;
    if (typeof handlers.onNewRound === 'function') handlers.onNewRound();
  });

  // --- Internal Render Helpers ---
  function syncButtons() {
    const isDealing = phase === 'dealing';
    const isResult = phase === 'result';

    const showResultPair = isResult && !actionsState.deal;
    elActions.classList.toggle('bac-actions-result', showResultPair);

    if (showResultPair) {
      btnClear.classList.add('bac-btn-hidden');
      btnDeal.classList.add('bac-btn-hidden');
      btnNewRound.classList.remove('bac-btn-hidden');
      btnRebet.classList.remove('bac-btn-hidden');

      btnRebet.classList.add('bac-btn-primary');
      btnRebet.classList.remove('bac-btn-secondary');
      btnNewRound.classList.add('bac-btn-secondary');
      btnNewRound.classList.remove('bac-btn-primary');
    } else {
      btnClear.classList.remove('bac-btn-hidden');
      btnDeal.classList.remove('bac-btn-hidden');
      btnRebet.classList.remove('bac-btn-hidden');
      btnNewRound.classList.toggle('bac-btn-hidden', !actionsState.newRound);

      btnRebet.classList.remove('bac-btn-primary');
      btnRebet.classList.add('bac-btn-secondary');
    }

    btnClear.disabled = isDealing || !actionsState.clear;
    btnRebet.disabled = isDealing || !actionsState.rebet;
    btnDeal.disabled = isDealing || !actionsState.deal;
    btnNewRound.disabled = isDealing || !actionsState.newRound;

    elChips.querySelectorAll('.bac-chip-btn').forEach((b) => {
      b.disabled = isDealing || Number(b.dataset.chip) > chipMax;
    });
  }

  function renderPlacedChips() {
    for (const [spot, btn] of spotElements.entries()) {
      const amount = placedBets.get(spot) || 0;
      const existing = btn.querySelector('.bac-chip-badge');
      if (amount > 0) {
        if (existing) {
          existing.textContent = formatChipShort(amount);
        } else {
          const badge = document.createElement('span');
          badge.className = 'bac-chip-badge';
          badge.textContent = formatChipShort(amount);
          btn.appendChild(badge);
        }
      } else if (existing) {
        existing.remove();
      }
    }
  }

  function clearOutcomeHighlights() {
    elPanelPlayer.classList.remove('bac-hand-win', 'bac-hand-push', 'bac-hand-dim');
    elPanelBanker.classList.remove('bac-hand-win', 'bac-hand-push', 'bac-hand-dim');
    elTagPlayer.className = 'bac-hand-tag bac-display';
    elTagPlayer.textContent = '';
    elTagBanker.className = 'bac-hand-tag bac-display';
    elTagBanker.textContent = '';
    elDragonCallout.classList.remove('bac-dragon-callout-show');

    for (const btn of spotElements.values()) {
      btn.classList.remove('bac-spot-win', 'bac-spot-push');
      const stateTag = btn.querySelector('.bac-spot-state-tag');
      if (stateTag) stateTag.remove();
    }
  }

  function setSpotStateTag(spotKey, mode, text) {
    const btn = spotElements.get(spotKey);
    if (!btn) return;
    if (mode === 'win') btn.classList.add('bac-spot-win');
    if (mode === 'push') btn.classList.add('bac-spot-push');

    const prev = btn.querySelector('.bac-spot-state-tag');
    if (prev) prev.remove();
    if (text) {
      const tag = document.createElement('span');
      tag.className = `bac-spot-state-tag bac-display ${mode === 'push' ? 'bac-spot-state-push' : 'bac-spot-state-win'}`;
      tag.textContent = text;
      btn.appendChild(tag);
    }
  }

  function setBanner(mainText, subText = '', tone = 'neutral') {
    elBanner.dataset.tone = tone;
    elBannerMain.textContent = mainText;
    elBannerSub.textContent = subText;
  }

  function clearCards() {
    for (const side of ['player', 'banker']) {
      for (const slot of cardSlots[side]) {
        slot.innerHTML = '';
        slot.classList.remove('bac-card-slot-filled');
      }
    }
  }

  function buildCardElement(card, side, index) {
    // Only a real rank reaches the card's markup.
    const rawRank = String(card && card.rank !== undefined ? card.rank : '').toUpperCase();
    const rank = RANKS.has(rawRank) ? rawRank : '?';
    const suitKey = String(card && card.suit !== undefined ? card.suit : 'S').toUpperCase();
    const suit = SUIT_META[suitKey] || SUIT_META.S;

    const cardEl = document.createElement('div');
    cardEl.className = `bac-card${suit.color === 'red' ? ' bac-card-red' : ''}`;
    cardEl.setAttribute('aria-label', `${rank} of ${suit.label}`);

    cardEl.innerHTML = `
      <div class="bac-card-inner">
        <div class="bac-card-face">
          <div class="bac-card-corner">
            <span class="bac-card-rank bac-mono">${rank}</span>
            <span class="bac-card-suit-sm">${suit.symbol}</span>
          </div>
          <span class="bac-card-pip" aria-hidden="true">${suit.symbol}</span>
          <div class="bac-card-corner bac-card-corner-br">
            <span class="bac-card-rank bac-mono">${rank}</span>
            <span class="bac-card-suit-sm">${suit.symbol}</span>
          </div>
        </div>
        <div class="bac-card-back" aria-hidden="true"></div>
      </div>
    `;

    const isThird = index === 2;
    const finalTransform = isThird ? 'translate3d(0, 0, 0) rotate(90deg)' : 'translate3d(0, 0, 0) rotate(0deg)';
    const startX = side === 'player' ? 140 : 48;
    const startY = isThird ? -160 : -110;
    const startTransform = `translate3d(${startX}px, ${startY}px, 0) scale(0.72) rotate(${isThird ? 45 : -14}deg)`;

    return { cardEl, startTransform, finalTransform };
  }

  renderChips();
  syncButtons();

  // ============================================================================
  // 4. RETURNED MODULE API
  // ============================================================================

  const api = {
    setBalance(amount) {
      balance = Number(amount) || 0;
      elBalance.textContent = formatAmount(balance, currency);
    },

    setBet(total, bets) {
      totalBet = Math.max(0, Number(total) || 0);
      elBet.textContent = formatAmount(totalBet, currency);

      if (Array.isArray(bets)) {
        placedBets.clear();
        for (const item of bets) {
          if (!item || !item.spot || !(Number(item.amount) > 0)) continue;
          const prev = placedBets.get(item.spot) || 0;
          placedBets.set(item.spot, prev + Number(item.amount));
        }
        renderPlacedChips();
      } else if (totalBet === 0) {
        placedBets.clear();
        renderPlacedChips();
      }
    },

    setActions(actions) {
      if (actions && typeof actions === 'object') {
        for (const key of ['clear', 'rebet', 'deal', 'newRound']) {
          if (key in actions) {
            actionsState[key] = Boolean(actions[key]);
          }
        }
      }
      syncButtons();
    },

    setPhase(nextPhase) {
      const normalized = String(nextPhase || 'betting').toLowerCase();
      phase = normalized;
      root.dataset.phase = phase;
      const labels = {
        betting: 'Betting',
        dealing: 'Dealing',
        result: 'Result',
      };
      elPhase.textContent = labels[phase] || nextPhase;
      syncButtons();
    },

    /**
     * Deals and animates a single card into Player or Banker slot 0, 1, or 2.
     * Index 2 is drawn sideways (rotated 90deg). Resolves when the card lands.
     */
    dealCard(side, card, index) {
      const targetSide = side === 'banker' ? 'banker' : 'player';
      const slotIndex = Number(index);
      if (slotIndex !== 0 && slotIndex !== 1 && slotIndex !== 2) {
        return Promise.reject(new Error(`Invalid card index "${index}". Expected 0, 1, or 2.`));
      }

      const slot = cardSlots[targetSide][slotIndex];
      slot.innerHTML = '';
      slot.classList.add('bac-card-slot-filled');

      const { cardEl, startTransform, finalTransform } = buildCardElement(card, targetSide, slotIndex);
      const reduced = isReducedMotion();
      const myGen = dealGeneration;

      if (reduced) {
        cardEl.style.transform = finalTransform;
        cardEl.classList.add('bac-card-landed', 'bac-card-flipped');
        slot.appendChild(cardEl);
        return new Promise((resolve) => {
          scheduleTimer(() => resolve({ side: targetSide, card, index: slotIndex }), 60);
        });
      }

      cardEl.style.transform = startTransform;
      slot.appendChild(cardEl);

      return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve({ side: targetSide, card, index: slotIndex });
        };

        requestAnimationFrame(() => {
          if (myGen !== dealGeneration) {
            finish();
            return;
          }
          // Force initial style commit so GPU transition triggers reliably
          void cardEl.offsetWidth;
          cardEl.style.transform = finalTransform;
          cardEl.classList.add('bac-card-landed');

          // Flip face-up as the card glides into place
          scheduleTimer(() => {
            if (myGen === dealGeneration) {
              cardEl.classList.add('bac-card-flipped');
            }
          }, 130);

          // Resolve once slide + flip complete
          scheduleTimer(finish, 460);
        });
      });
    },

    setScore(side, value) {
      const el = side === 'banker' ? elScoreBanker : elScorePlayer;
      if (value === null || value === undefined || value === '') {
        el.textContent = '—';
        el.classList.remove('bac-score-pop');
        return;
      }
      el.textContent = String(value);
      if (!isReducedMotion()) {
        el.classList.add('bac-score-pop');
        scheduleTimer(() => el.classList.remove('bac-score-pop'), 260);
      }
    },

    /**
     * Highlights winning spots and hand panels based purely on host outcome.
     * Dragon 7 clearly marks Banker as "Banker bets push".
     */
    showOutcome(outcome = {}) {
      clearOutcomeHighlights();
      const winner = outcome.winner;
      const panda8 = Boolean(outcome.panda8);
      const dragon7 = Boolean(outcome.dragon7);
      const playerPair = Boolean(outcome.playerPair);
      const bankerPair = Boolean(outcome.bankerPair);

      if (winner === 'player') {
        elPanelPlayer.classList.add('bac-hand-win');
        elPanelBanker.classList.add('bac-hand-dim');
        elTagPlayer.textContent = panda8 ? 'PANDA 8 · WIN' : 'PLAYER WINS';
        elTagPlayer.classList.add('bac-hand-tag-show', panda8 ? 'bac-hand-tag-panda' : 'bac-hand-tag-win');
        setSpotStateTag('player', 'win', 'WIN');
      } else if (winner === 'banker') {
        if (dragon7) {
          elPanelBanker.classList.add('bac-hand-push');
          elPanelPlayer.classList.add('bac-hand-dim');
          elTagBanker.textContent = 'DRAGON 7 · PUSH';
          elTagBanker.classList.add('bac-hand-tag-show', 'bac-hand-tag-push');
          elDragonCallout.classList.add('bac-dragon-callout-show');
          setSpotStateTag('banker', 'push', 'BANKER PUSH');
        } else {
          elPanelBanker.classList.add('bac-hand-win');
          elPanelPlayer.classList.add('bac-hand-dim');
          elTagBanker.textContent = 'BANKER WINS';
          elTagBanker.classList.add('bac-hand-tag-show', 'bac-hand-tag-win');
          setSpotStateTag('banker', 'win', 'WIN');
        }
      } else if (winner === 'tie') {
        elPanelPlayer.classList.add('bac-hand-push');
        elPanelBanker.classList.add('bac-hand-push');
        elTagPlayer.textContent = 'PUSH';
        elTagPlayer.classList.add('bac-hand-tag-show', 'bac-hand-tag-push');
        elTagBanker.textContent = 'PUSH';
        elTagBanker.classList.add('bac-hand-tag-show', 'bac-hand-tag-push');
        setSpotStateTag('tie', 'win', 'WIN 8:1');
        setSpotStateTag('player', 'push', 'PUSH');
        setSpotStateTag('banker', 'push', 'PUSH');
      }

      if (panda8) {
        setSpotStateTag('panda8', 'win', 'WIN 25:1');
      }
      if (dragon7) {
        elDragonCallout.classList.add('bac-dragon-callout-show');
        setSpotStateTag('dragon7', 'win', 'WIN 40:1');
        setSpotStateTag('banker', 'push', 'BANKER PUSH');
      }
      if (playerPair) {
        setSpotStateTag('playerPair', 'win', 'WIN 11:1');
      }
      if (bankerPair) {
        setSpotStateTag('bankerPair', 'win', 'WIN 11:1');
      }
    },

    showWin(amount, detail) {
      const amtText = formatAmount(amount, currency);
      setBanner(`Won +${amtText}`, detail ? String(detail) : '', 'win');
    },

    showLoss(amount, detail) {
      const sub = detail !== undefined && detail !== ''
        ? String(detail)
        : (Number(amount) > 0 ? `-${formatAmount(amount, currency)}` : '');
      setBanner('Not this hand.', sub, 'loss');
    },

    showPush(detail) {
      setBanner('Push. Bets returned.', detail ? String(detail) : '', 'info');
    },

    showMessage(text, tone = 'info') {
      const allowed = tone === 'info' || tone === 'warn' || tone === 'win' || tone === 'loss' ? tone : 'info';
      setBanner(String(text || ''), '', allowed);
    },

    /**
     * Renders the results road.
     * Accepts ['P', 'B', 'T'] or [{ result: 'P'|'B'|'T', panda8, dragon7 }].
     */
    setHistory(results = []) {
      elRoad.innerHTML = '<span class="bac-road-label">Road</span>';
      const normalized = Array.isArray(results)
        ? results.map(normalizeHistoryItem).filter(Boolean)
        : [];

      if (!normalized.length) {
        const empty = document.createElement('span');
        empty.className = 'bac-road-empty';
        empty.textContent = 'No hands yet';
        elRoad.appendChild(empty);
        return;
      }

      normalized.forEach((item, idx) => {
        const bead = document.createElement('span');
        const cls = item.code === 'P' ? 'bac-bead-p' : item.code === 'B' ? 'bac-bead-b' : 'bac-bead-t';
        const isLatest = idx === normalized.length - 1;
        bead.className = `bac-bead bac-mono ${cls}${isLatest ? ' bac-bead-latest' : ''}`;
        bead.textContent = item.code;

        const labelParts = [item.code === 'P' ? 'Player' : item.code === 'B' ? 'Banker' : 'Tie'];
        if (item.panda8) {
          const mark = document.createElement('span');
          mark.className = 'bac-bead-mark bac-bead-mark-p8';
          mark.textContent = '8';
          mark.title = 'Panda 8';
          bead.appendChild(mark);
          labelParts.push('Panda 8');
        }
        if (item.dragon7) {
          const mark = document.createElement('span');
          mark.className = 'bac-bead-mark bac-bead-mark-d7';
          mark.textContent = '7';
          mark.title = 'Dragon 7 (Banker bets push)';
          bead.appendChild(mark);
          labelParts.push('Dragon 7');
        }

        const labelText = labelParts.join(' · ');
        bead.title = labelText;
        bead.setAttribute('aria-label', labelText);
        elRoad.appendChild(bead);
      });

      // Keep newest bead visible at the right end of the strip
      elRoad.scrollLeft = elRoad.scrollWidth;
    },

    setShoeLevel(fraction) {
      shoeFraction = clamp01(fraction);
      const pct = Math.round(shoeFraction * 100);
      elShoePct.textContent = `${pct}%`;
      elShoeFill.style.transform = `scaleX(${shoeFraction})`;
      elShoe.classList.toggle('bac-shoe-low', shoeFraction <= 0.22);
    },

    reset() {
      dealGeneration += 1;
      clearPendingTimers();
      clearCards();
      clearOutcomeHighlights();
      placedBets.clear();
      totalBet = 0;
      elBet.textContent = formatAmount(0, currency);
      renderPlacedChips();
      elScorePlayer.textContent = '—';
      elScoreBanker.textContent = '—';
      elScorePlayer.classList.remove('bac-score-pop');
      elScoreBanker.classList.remove('bac-score-pop');
      api.setPhase('betting');
      setBanner('Place your bets', 'EZ Baccarat', 'neutral');
    },

    setChips(newChips) {
      if (Array.isArray(newChips) && newChips.length) {
        chips = newChips.map(Number).filter((n) => n > 0);
        if (!chips.includes(selectedChip)) selectedChip = chips[0];
        renderChips();
      }
    },

    setChipMax(max) {
      chipMax = Number.isFinite(Number(max)) ? Number(max) : Infinity;
      syncButtons();
    },

    setReducedMotion(flag) {
      reducedMotionOverride = flag === null ? null : Boolean(flag);
    },

    destroy() {
      dealGeneration += 1;
      clearPendingTimers();
      container.innerHTML = '';
    },
  };

  return api;
}
