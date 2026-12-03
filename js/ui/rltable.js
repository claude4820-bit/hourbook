/**
 * Hourbook roulette table: the wheel, the felt and the chips.
 * Designed with Gemini. Looks only: it never picks a pocket, pays a bet or touches the wallet.
 * js/core/roulette.js picks every pocket; this file only animates the ball into it with spinTo().
 * Hourbook changes: no random numbers (the wheel's resting angle comes from a small visual sequence),
 * the wheel face is drawn once and turned as an image, the idle drift slows to 30 frames a second
 * and stops while the wheel is off screen, calm loss words, a chip cap from the wallet, and six-line spots.
 *
 * Wheel: Real 38-pocket American double-zero order ("0", "00", "1"-"36").
 */

// ============================================================================
// 1. CONSTANTS & WHEEL GEOMETRY
// ============================================================================

export const AMERICAN_WHEEL_ORDER = Object.freeze([
  '0', '28', '9', '26', '30', '11', '7', '20', '32', '17',
  '5', '22', '34', '15', '3', '24', '36', '13', '1',
  '00', '27', '10', '25', '29', '12', '8', '19', '31', '18',
  '6', '21', '33', '16', '4', '23', '35', '14', '2',
]);

export const RED_NUMBERS = new Set([
  '1', '3', '5', '7', '9', '12', '14', '16', '18',
  '19', '21', '23', '25', '27', '30', '32', '34', '36',
]);

const POCKET_COUNT = AMERICAN_WHEEL_ORDER.length; // 38
const TWO_PI = Math.PI * 2;
const SLICE_ANGLE = TWO_PI / POCKET_COUNT;
const DEFAULT_CHIPS = [1, 5, 15, 30, 50];
const STYLE_ID = 'hb-roulette-styles-v1';

export function getPocketColor(pocket) {
  const key = normalizePocket(pocket);
  if (key === '0' || key === '00') return 'green';
  return RED_NUMBERS.has(key) ? 'red' : 'black';
}

export function normalizePocket(pocket) {
  if (pocket === null || pocket === undefined) return null;
  const str = String(pocket).trim();
  if (str === '00' || str === '0') return str;
  if (/^\d+$/.test(str)) {
    const n = Number(str);
    if (n >= 1 && n <= 36) return String(n);
  }
  return null;
}

// Visual variety only (where the wheel stops turning, how many laps the ball runs).
// The pocket is always the one spinTo() is given.
let visualSeed = 0;
function visualJitter() {
  if (!visualSeed) visualSeed = (Math.floor(performance.now()) % 233279) + 1;
  visualSeed = (visualSeed * 9301 + 49297) % 233280;
  return visualSeed / 233280;
}

function pocketLocalAngle(index) {
  return -Math.PI / 2 + index * SLICE_ANGLE;
}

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

function makeSpotKey(betType, numbers) {
  return `${betType}:${[...numbers].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(',')}`;
}

function rangeStrings(start, end, step = 1) {
  const out = [];
  for (let i = start; i <= end; i += step) out.push(String(i));
  return out;
}

function buildOutsideDefinitions() {
  const all1to36 = rangeStrings(1, 36);
  return {
    low:   { betType: 'low',    label: '1–18',   numbers: rangeStrings(1, 18) },
    even:  { betType: 'even',   label: 'EVEN',   numbers: all1to36.filter((n) => Number(n) % 2 === 0) },
    red:   { betType: 'red',    label: 'RED',    numbers: all1to36.filter((n) => RED_NUMBERS.has(n)) },
    black: { betType: 'black',  label: 'BLK',    numbers: all1to36.filter((n) => !RED_NUMBERS.has(n)) },
    odd:   { betType: 'odd',    label: 'ODD',    numbers: all1to36.filter((n) => Number(n) % 2 === 1) },
    high:  { betType: 'high',   label: '19–36',  numbers: rangeStrings(19, 36) },
    d1:    { betType: 'dozen',  label: '1st 12', numbers: rangeStrings(1, 12) },
    d2:    { betType: 'dozen',  label: '2nd 12', numbers: rangeStrings(13, 24) },
    d3:    { betType: 'dozen',  label: '3rd 12', numbers: rangeStrings(25, 36) },
    c1:    { betType: 'column', label: '2:1',    numbers: rangeStrings(1, 34, 3) },
    c2:    { betType: 'column', label: '2:1',    numbers: rangeStrings(2, 35, 3) },
    c3:    { betType: 'column', label: '2:1',    numbers: rangeStrings(3, 36, 3) },
  };
}

// ============================================================================
// 2. SCOPED STYLES (INJECTED ONCE)
// ============================================================================

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.hbr-root {
  --hbr-bg: #07090d;
  --hbr-glass: rgba(16, 21, 31, 0.78);
  --hbr-glass-soft: rgba(255, 255, 255, 0.04);
  --hbr-border: rgba(255, 255, 255, 0.09);
  --hbr-border-strong: rgba(255, 255, 255, 0.16);
  --hbr-lime: #b8ff2c;
  --hbr-cyan: #00e5ff;
  --hbr-red: #ff3b5c;
  --hbr-red-deep: #c71f3f;
  --hbr-green: #12b86a;
  --hbr-green-deep: #0b7d48;
  --hbr-black-cell: #131924;
  --hbr-text: #f3f6fb;
  --hbr-muted: #8b96a9;
  --hbr-calm: #9aa7bc;

  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: var(--hbr-text);
  width: 100%;
  max-width: 420px;
  margin: 0 auto;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 10px;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.hbr-root *, .hbr-root *::before, .hbr-root *::after {
  box-sizing: border-box;
}
.hbr-mono {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
}
.hbr-display {
  font-family: 'Space Grotesk', 'Inter', sans-serif;
}

/* HUD Bar */
.hbr-hud {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 16px;
  background: var(--hbr-glass);
  border: 1px solid var(--hbr-border);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}
.hbr-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.hbr-stat-right {
  align-items: flex-end;
  text-align: right;
}
.hbr-stat-label {
  font-size: 10px;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--hbr-muted);
  font-weight: 600;
}
.hbr-stat-val {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.hbr-val-balance { color: var(--hbr-lime); }
.hbr-val-bet { color: var(--hbr-cyan); }

.hbr-phase-pill {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  border: 1px solid var(--hbr-border-strong);
  background: rgba(255, 255, 255, 0.04);
  color: var(--hbr-muted);
  transition: color 0.25s ease, border-color 0.25s ease, background 0.25s ease;
}
.hbr-root[data-phase="betting"] .hbr-phase-pill {
  color: var(--hbr-text);
  border-color: rgba(255, 255, 255, 0.16);
}
.hbr-root[data-phase="spinning"] .hbr-phase-pill {
  color: var(--hbr-cyan);
  border-color: rgba(0, 229, 255, 0.45);
  background: rgba(0, 229, 255, 0.08);
}
.hbr-root[data-phase="result"] .hbr-phase-pill {
  color: var(--hbr-lime);
  border-color: rgba(184, 255, 44, 0.45);
  background: rgba(184, 255, 44, 0.08);
}

/* History Strip */
.hbr-history {
  display: flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  padding: 4px 10px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.06);
  overflow-x: auto;
  scrollbar-width: none;
}
.hbr-history::-webkit-scrollbar { display: none; }
.hbr-history-label {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--hbr-muted);
  margin-right: 4px;
  flex-shrink: 0;
}
.hbr-history-empty {
  font-size: 11px;
  color: rgba(139, 150, 169, 0.65);
}
.hbr-pill {
  min-width: 24px;
  height: 22px;
  padding: 0 5px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  color: #fff;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.14);
}
.hbr-pill-red { background: linear-gradient(180deg, #e0294b, #a81733); }
.hbr-pill-black { background: linear-gradient(180deg, #1f2737, #111620); }
.hbr-pill-green { background: linear-gradient(180deg, #14b86a, #0b7d48); }
.hbr-pill-latest {
  box-shadow: 0 0 0 1.5px var(--hbr-lime), 0 0 10px rgba(184, 255, 44, 0.25);
}

/* Wheel Card */
.hbr-wheel-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 12px 10px 10px;
  border-radius: 20px;
  background: radial-gradient(circle at 50% 42%, rgba(28, 38, 56, 0.58), rgba(10, 13, 20, 0.92));
  border: 1px solid var(--hbr-border);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  overflow: hidden;
  transition: box-shadow 0.45s ease, border-color 0.45s ease;
}
.hbr-root[data-phase="spinning"] .hbr-wheel-card {
  border-color: rgba(0, 229, 255, 0.28);
  box-shadow: 0 0 34px rgba(0, 229, 255, 0.14), inset 0 0 40px rgba(0, 229, 255, 0.05);
}
.hbr-wheel-wrap {
  position: relative;
  width: min(296px, 100%);
  aspect-ratio: 1 / 1;
  display: flex;
  align-items: center;
  justify-content: center;
}
.hbr-canvas {
  width: 100%;
  height: 100%;
  display: block;
}

/* Banner (Message / Win / Calm Loss) */
.hbr-banner {
  width: 100%;
  margin-top: 8px;
  min-height: 36px;
  padding: 7px 12px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 500;
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(255, 255, 255, 0.07);
  color: var(--hbr-muted);
  transition: background 0.25s ease, border-color 0.25s ease, color 0.25s ease, transform 0.25s ease;
}
.hbr-banner[data-tone="info"] {
  color: #cdd6e5;
  border-color: rgba(0, 229, 255, 0.22);
  background: rgba(0, 229, 255, 0.06);
}
.hbr-banner[data-tone="warn"] {
  color: #ffd166;
  border-color: rgba(255, 209, 102, 0.3);
  background: rgba(255, 209, 102, 0.08);
}
.hbr-banner[data-tone="win"] {
  color: var(--hbr-lime);
  border-color: rgba(184, 255, 44, 0.42);
  background: linear-gradient(90deg, rgba(184, 255, 44, 0.14), rgba(0, 229, 255, 0.06));
  box-shadow: 0 0 22px rgba(184, 255, 44, 0.12);
}
.hbr-banner[data-tone="loss"] {
  /* Calm, understated feedback */
  color: var(--hbr-calm);
  border-color: rgba(154, 167, 188, 0.22);
  background: rgba(154, 167, 188, 0.06);
}
.hbr-banner-main {
  font-weight: 600;
  letter-spacing: -0.01em;
}
.hbr-banner-sub {
  font-size: 11px;
  opacity: 0.82;
  white-space: nowrap;
}

/* Chip Rack + Inside Mode Toggle */
.hbr-chip-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 16px;
  background: var(--hbr-glass);
  border: 1px solid var(--hbr-border);
}
.hbr-chips {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: none;
}
.hbr-chips::-webkit-scrollbar { display: none; }
.hbr-chip-btn {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  border: 2px dashed rgba(255, 255, 255, 0.35);
  background: radial-gradient(circle at 35% 30%, #2b364d, #131925);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease, opacity 0.16s ease;
  padding: 0;
}
.hbr-chip-btn[data-idx="0"] { background: radial-gradient(circle at 35% 30%, #37435a, #19202e); }
.hbr-chip-btn[data-idx="1"] { background: radial-gradient(circle at 35% 30%, #e03152, #8c142c); }
.hbr-chip-btn[data-idx="2"] { background: radial-gradient(circle at 35% 30%, #00a8cc, #0b536e); }
.hbr-chip-btn[data-idx="3"] { background: radial-gradient(circle at 35% 30%, #16b86e, #0a6b3e); }
.hbr-chip-btn[data-idx="4"] { background: radial-gradient(circle at 35% 30%, #9b5de5, #4d2282); }
.hbr-chip-btn.is-active {
  transform: translateY(-2px) scale(1.07);
  border-style: solid;
  border-color: var(--hbr-lime);
  box-shadow: 0 0 0 2px rgba(184, 255, 44, 0.25), 0 6px 14px rgba(0, 0, 0, 0.45);
}
.hbr-chip-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
  transform: none;
}

.hbr-splits-toggle {
  padding: 6px 10px;
  border-radius: 10px;
  border: 1px solid var(--hbr-border-strong);
  background: rgba(255, 255, 255, 0.04);
  color: var(--hbr-muted);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.18s ease;
}
.hbr-splits-toggle.is-on {
  color: var(--hbr-cyan);
  border-color: rgba(0, 229, 255, 0.5);
  background: rgba(0, 229, 255, 0.12);
}
.hbr-splits-toggle:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* Felt / Betting Table */
.hbr-felt {
  padding: 10px;
  border-radius: 18px;
  background: linear-gradient(180deg, rgba(16, 23, 34, 0.86), rgba(10, 14, 22, 0.92));
  border: 1px solid var(--hbr-border);
  transition: opacity 0.25s ease;
}
.hbr-root[data-phase="spinning"] .hbr-felt {
  opacity: 0.72;
  pointer-events: none;
}

.hbr-table-layout {
  display: grid;
  grid-template-columns: 96px 1fr;
  gap: 5px;
  align-items: stretch;
}

/* Left Outside Rail */
.hbr-outside-rail {
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 32px repeat(12, 30px) 30px;
  gap: 3px;
}
.hbr-rail-spacer-top {
  grid-column: 1 / 3;
  grid-row: 1;
}
.hbr-rail-spacer-bottom {
  grid-column: 1 / 3;
  grid-row: 14;
}

/* Number Grid Wrapper */
.hbr-inside-wrap {
  position: relative;
  display: grid;
  grid-template-rows: 32px 1fr 30px;
  gap: 3px;
}
.hbr-zeros-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3px;
}
.hbr-numbers-area {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  grid-template-rows: repeat(12, 30px);
  gap: 3px;
}
.hbr-cols-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
}

/* Individual Betting Cell */
.hbr-cell {
  position: relative;
  border: 1px solid rgba(255, 255, 255, 0.11);
  border-radius: 7px;
  background: var(--hbr-black-cell);
  color: var(--hbr-text);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  transition: transform 0.12s ease, border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
  overflow: visible;
}
.hbr-cell:active {
  transform: scale(0.95);
}
.hbr-cell-red {
  background: linear-gradient(180deg, rgba(224, 41, 75, 0.85), rgba(164, 22, 49, 0.88));
  border-color: rgba(255, 92, 122, 0.28);
}
.hbr-cell-black {
  background: linear-gradient(180deg, rgba(26, 33, 47, 0.95), rgba(15, 20, 30, 0.96));
}
.hbr-cell-green {
  background: linear-gradient(180deg, rgba(18, 184, 106, 0.88), rgba(11, 125, 72, 0.92));
  border-color: rgba(46, 229, 146, 0.32);
}
.hbr-cell-outside {
  background: rgba(255, 255, 255, 0.045);
  font-size: 10px;
  letter-spacing: 0.03em;
  color: #d6dfee;
  writing-mode: horizontal-tb;
}
.hbr-cell-outside-vert {
  font-size: 10px;
  letter-spacing: 0.06em;
}
.hbr-vert-label {
  display: inline-block;
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  pointer-events: none;
}
.hbr-cell-red-bet {
  background: linear-gradient(180deg, rgba(224, 41, 75, 0.55), rgba(140, 18, 42, 0.65));
  border-color: rgba(255, 59, 92, 0.35);
}
.hbr-cell-black-bet {
  background: linear-gradient(180deg, rgba(24, 30, 44, 0.95), rgba(12, 16, 24, 0.95));
  border-color: rgba(255, 255, 255, 0.18);
}

.hbr-cell.is-winner {
  border-color: var(--hbr-lime) !important;
  box-shadow: 0 0 0 2px rgba(184, 255, 44, 0.45), 0 0 16px rgba(184, 255, 44, 0.45);
  z-index: 4;
}
.hbr-cell.is-winner-outside {
  border-color: rgba(184, 255, 44, 0.65);
  box-shadow: inset 0 0 12px rgba(184, 255, 44, 0.22);
}

/* Split / Street / Corner Overlay Hit Zones */
.hbr-splits-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 6;
  opacity: 0;
  transition: opacity 0.18s ease;
}
.hbr-root[data-splits="on"] .hbr-splits-layer {
  opacity: 1;
}
.hbr-split-dot {
  position: absolute;
  width: 16px;
  height: 16px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 1.5px solid rgba(0, 229, 255, 0.85);
  background: rgba(7, 9, 13, 0.88);
  cursor: pointer;
  pointer-events: auto;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.14s ease, background 0.14s ease;
}
.hbr-root[data-splits="off"] .hbr-split-dot {
  pointer-events: none;
}
.hbr-split-dot:active {
  transform: translate(-50%, -50%) scale(1.18);
  background: rgba(0, 229, 255, 0.35);
}
.hbr-split-dot.has-chip {
  opacity: 1 !important;
  pointer-events: auto;
  border-color: var(--hbr-lime);
}
.hbr-root[data-splits="off"] .hbr-split-dot.has-chip {
  /* Keep placed split/corner chips visible even when toggle is turned off */
  visibility: visible;
}
.hbr-root[data-splits="off"] .hbr-splits-layer.has-placed {
  opacity: 1;
}
.hbr-root[data-splits="off"] .hbr-splits-layer.has-placed .hbr-split-dot:not(.has-chip) {
  opacity: 0;
  pointer-events: none;
}

/* Chip Badge on Betting Cells */
.hbr-chip-badge {
  position: absolute;
  top: -5px;
  right: -5px;
  min-width: 19px;
  height: 19px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--hbr-lime);
  color: #07090d;
  font-family: 'JetBrains Mono', monospace;
  font-size: 9px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.6), 0 0 0 1.5px #07090d;
  pointer-events: none;
  z-index: 8;
  animation: hbrChipPop 0.18s cubic-bezier(0.22, 1, 0.36, 1);
}
.hbr-split-dot .hbr-chip-badge {
  top: 50%;
  left: 50%;
  right: auto;
  transform: translate(-50%, -50%);
  animation-name: hbrSplitChipPop;
}
@keyframes hbrChipPop {
  0% { transform: scale(0.5); opacity: 0; }
  100% { transform: scale(1); opacity: 1; }
}
@keyframes hbrSplitChipPop {
  0% { transform: translate(-50%, -50%) scale(0.5); opacity: 0; }
  100% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
}

/* Action Bar */
.hbr-actions {
  display: grid;
  grid-template-columns: 1fr 1fr 1.65fr;
  gap: 8px;
}
.hbr-btn {
  height: 44px;
  border-radius: 14px;
  border: 1px solid var(--hbr-border-strong);
  background: var(--hbr-glass);
  color: var(--hbr-text);
  font-family: 'Space Grotesk', 'Inter', sans-serif;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.02em;
  cursor: pointer;
  transition: transform 0.14s ease, background 0.18s ease, border-color 0.18s ease, opacity 0.18s ease, box-shadow 0.18s ease;
}
.hbr-btn:active:not(:disabled) {
  transform: scale(0.97);
}
.hbr-btn:disabled {
  opacity: 0.38;
  cursor: not-allowed;
}
.hbr-btn-primary {
  background: linear-gradient(135deg, #c6ff47, #98e619);
  color: #07090d;
  border-color: rgba(184, 255, 44, 0.8);
  box-shadow: 0 6px 20px rgba(184, 255, 44, 0.22);
}
.hbr-btn-primary:hover:not(:disabled) {
  box-shadow: 0 8px 24px rgba(184, 255, 44, 0.34);
}
.hbr-btn-secondary:hover:not(:disabled) {
  border-color: rgba(0, 229, 255, 0.4);
  background: rgba(0, 229, 255, 0.08);
}

@media (prefers-reduced-motion: reduce) {
  .hbr-chip-badge { animation: none; }
  .hbr-cell, .hbr-btn, .hbr-chip-btn, .hbr-banner, .hbr-wheel-card { transition: none; }
}
`;
  document.head.appendChild(style);
}

// ============================================================================
// 3. WHEEL CANVAS RENDERER & EXACT BALL PHYSICS
// ============================================================================

function createWheelEngine(canvas, getReducedMotion) {
  const ctx = canvas.getContext ? canvas.getContext('2d') : null; // null where there is no canvas (tests)
  let dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  let cssSize = 296;
  // The wheel face only changes when a result lights up, so it is drawn once into its own canvas
  // and turned as one image each frame instead of 38 wedges and numbers every frame.
  let face = null;
  let faceKey = '';
  let faceFailed = false;
  let visible = true;
  let lastIdleDraw = 0;

  // Wheel & ball state
  let wheelAngle = 0;
  let ballAngle = -Math.PI / 2;
  let ballRadiusRatio = 0.88; // 0.88 = outer track, 0.655 = pocket seat
  let ballTrail = [];
  let isSpinning = false;
  let landedIndex = null;
  let landedPocket = null;
  let resultGlow = 0; // 0..1 highlight intensity
  let rimTone = 'idle'; // 'idle' | 'spin' | 'win' | 'loss'

  let rafId = null;
  let spinCancel = null;
  let idleLastTs = 0;

  // Light on the wheel (looks only, never which pocket): the track diamonds light up as the ball
  // runs past them, the ball carries a soft halo, and as it slows the rest of the wheel dims so the
  // eye follows the ball in. When it drops, one ring pings out of its pocket, the same for every
  // result, win or not. Reduced motion skips all of it.
  let spinProgress = 0; // 0..1 through the current spin
  let pingStart = 0; // performance.now() when the landing ring began, 0 when there is none
  const PING_MS = 760;
  let glow = null; // one soft light, drawn once and stamped (false where it can't be made)
  function glowSprite() {
    if (glow !== null) return glow;
    glow = false;
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext ? c.getContext('2d') : null;
      if (g) {
        const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        grd.addColorStop(0, 'rgba(255, 255, 255, 1)');
        grd.addColorStop(0.28, 'rgba(150, 240, 255, 0.55)');
        grd.addColorStop(1, 'rgba(0, 229, 255, 0)');
        g.fillStyle = grd;
        g.fillRect(0, 0, 64, 64);
        glow = c;
      }
    } catch { glow = false; }
    return glow;
  }
  const smoothstep = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
  /** Shortest turn between two angles, in radians (0..PI). */
  const apart = (a, b) => { const d = Math.abs(((a - b) % TWO_PI + TWO_PI) % TWO_PI); return Math.min(d, TWO_PI - d); };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const size = Math.max(200, Math.round(rect.width || 296));
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (canvas.width !== Math.round(size * dpr) || canvas.height !== Math.round(size * dpr)) {
      cssSize = size;
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
    }
    draw();
  }

  // The turning part of the wheel, drawn around (0, 0) at angle 0.
  function drawRotor(ctx, R) {
    const pocketOuterR = R * 0.812;
    const numberBandInnerR = R * 0.695;
    const pocketFloorInnerR = R * 0.565;

    for (let i = 0; i < POCKET_COUNT; i++) {
      const label = AMERICAN_WHEEL_ORDER[i];
      const color = getPocketColor(label);
      const midA = pocketLocalAngle(i);
      const a0 = midA - SLICE_ANGLE / 2;
      const a1 = midA + SLICE_ANGLE / 2;

      // Outer colored number wedge
      ctx.beginPath();
      ctx.arc(0, 0, pocketOuterR, a0, a1);
      ctx.arc(0, 0, pocketFloorInnerR, a1, a0, true);
      ctx.closePath();

      if (color === 'green') {
        ctx.fillStyle = '#0fa960';
      } else if (color === 'red') {
        ctx.fillStyle = '#cf2243';
      } else {
        ctx.fillStyle = '#141a26';
      }
      ctx.fill();

      // Recessed pocket bed darkening (where the ball rests)
      ctx.beginPath();
      ctx.arc(0, 0, numberBandInnerR, a0, a1);
      ctx.arc(0, 0, pocketFloorInnerR, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.fill();

      // Highlight landed winning slice
      if (landedIndex === i && resultGlow > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, pocketOuterR, a0, a1);
        ctx.arc(0, 0, pocketFloorInnerR, a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = `rgba(184, 255, 44, ${0.28 * resultGlow})`;
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = `rgba(184, 255, 44, ${0.92 * resultGlow})`;
        ctx.stroke();
      }

      // Metallic fret divider line
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * pocketFloorInnerR, Math.sin(a0) * pocketFloorInnerR);
      ctx.lineTo(Math.cos(a0) * pocketOuterR, Math.sin(a0) * pocketOuterR);
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.stroke();

      // Pocket number text
      const textR = (pocketOuterR + numberBandInnerR) * 0.5;
      ctx.save();
      ctx.rotate(midA + Math.PI / 2);
      ctx.font = `700 ${Math.max(7.5, Math.round(R * 0.068))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = landedIndex === i && resultGlow > 0 ? '#ffffff' : 'rgba(245, 248, 255, 0.94)';
      ctx.fillText(label, 0, -textR);
      ctx.restore();
    }

    // Ring borders between number band & pocket seat
    ctx.beginPath();
    ctx.arc(0, 0, pocketOuterR, 0, TWO_PI);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, numberBandInnerR, 0, TWO_PI);
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
    ctx.stroke();

    // Inner cone & turret spokes (rotate with wheel)
    const coneGrad = ctx.createRadialGradient(0, 0, R * 0.15, 0, 0, pocketFloorInnerR);
    coneGrad.addColorStop(0, '#222c40');
    coneGrad.addColorStop(0.65, '#121824');
    coneGrad.addColorStop(1, '#090d14');
    ctx.beginPath();
    ctx.arc(0, 0, pocketFloorInnerR, 0, TWO_PI);
    ctx.fillStyle = coneGrad;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.stroke();

    // 4 brushed metallic turret spokes
    for (let s = 0; s < 4; s++) {
      const sa = (s * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(sa) * R * 0.22, Math.sin(sa) * R * 0.22);
      ctx.lineTo(Math.cos(sa) * R * 0.49, Math.sin(sa) * R * 0.49);
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(180, 196, 224, 0.26)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(Math.cos(sa) * R * 0.49, Math.sin(sa) * R * 0.49, 2.8, 0, TWO_PI);
      ctx.fillStyle = 'rgba(220, 232, 250, 0.42)';
      ctx.fill();
    }

  }

  function drawFace(w, R) {
    const px = Math.round(w * dpr);
    if (!face) face = document.createElement('canvas');
    if (face.width !== px) { face.width = px; face.height = px; }
    const fc = face.getContext ? face.getContext('2d') : null;
    if (!fc) { face = null; faceFailed = true; return; }
    fc.setTransform(1, 0, 0, 1, 0, 0);
    fc.clearRect(0, 0, px, px);
    fc.setTransform(dpr, 0, 0, dpr, (w * dpr) / 2, (w * dpr) / 2);
    drawRotor(fc, R);
  }

  function draw() {
    if (!ctx) return;
    const w = cssSize;
    const cx = w / 2;
    const cy = w / 2;
    const R = w * 0.485;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, w);

    // Light for this frame. `near` climbs from 0 to 1 as the ball slows and drops toward the pockets,
    // then fades with the landing ring.
    const now = performance.now();
    const lit = !getReducedMotion();
    let ping = 0;
    if (pingStart) {
      ping = (now - pingStart) / PING_MS;
      if (ping >= 1 || !lit) { pingStart = 0; ping = 0; }
    }
    const near = !lit ? 0 : isSpinning ? smoothstep((spinProgress - 0.5) / 0.34) : (pingStart ? 1 - smoothstep(ping) : 0);
    const sprite = lit ? glowSprite() : false;

    // --- Outer ambient bezel ---
    const bezelGrad = ctx.createRadialGradient(cx, cy, R * 0.82, cx, cy, R);
    bezelGrad.addColorStop(0, '#121824');
    bezelGrad.addColorStop(0.75, '#0c1018');
    bezelGrad.addColorStop(1, '#1d2638');
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TWO_PI);
    ctx.fillStyle = bezelGrad;
    ctx.fill();

    // Accent outer rim stroke
    ctx.beginPath();
    ctx.arc(cx, cy, R - 1, 0, TWO_PI);
    ctx.lineWidth = 1.6;
    if (rimTone === 'spin' && lit && isSpinning) {
      // A heartbeat on the rim that slows down with the wheel and grows brighter near the end.
      const beat = 0.5 + 0.5 * Math.sin((now / 1000) * (10 - 6 * near));
      ctx.lineWidth = 1.6 + 1.6 * near;
      ctx.strokeStyle = `rgba(0, 229, 255, ${(0.42 + 0.4 * beat * (0.5 + 0.5 * near)).toFixed(3)})`;
    } else if (rimTone === 'spin') ctx.strokeStyle = 'rgba(0, 229, 255, 0.62)';
    else if (rimTone === 'win') ctx.strokeStyle = 'rgba(184, 255, 44, 0.72)';
    else if (rimTone === 'loss') ctx.strokeStyle = 'rgba(154, 167, 188, 0.35)';
    else ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    // --- Ball track channel ---
    const trackOuter = R * 0.945;
    const trackInner = R * 0.82;
    const trackGrad = ctx.createRadialGradient(cx, cy, trackInner, cx, cy, trackOuter);
    trackGrad.addColorStop(0, '#090c12');
    trackGrad.addColorStop(0.5, '#121824');
    trackGrad.addColorStop(1, '#080b10');
    ctx.beginPath();
    ctx.arc(cx, cy, trackOuter, 0, TWO_PI);
    ctx.fillStyle = trackGrad;
    ctx.fill();

    // 8 stationary metallic diamond deflectors on the track rim
    for (let d = 0; d < 8; d++) {
      const a = (d * TWO_PI) / 8 + Math.PI / 8;
      const dr = R * 0.855;
      const dx = cx + Math.cos(a) * dr;
      const dy = cy + Math.sin(a) * dr;
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -3.5);
      ctx.lineTo(2.4, 0);
      ctx.lineTo(0, 3.5);
      ctx.lineTo(-2.4, 0);
      ctx.closePath();
      ctx.fillStyle = d % 2 === 0 ? 'rgba(205, 218, 240, 0.45)' : 'rgba(0, 229, 255, 0.32)';
      ctx.fill();
      ctx.restore();
      // Each diamond lights as the ball runs past it; at rest they twinkle very faintly.
      if (sprite) {
        const pass = isSpinning ? Math.exp(-((apart(a, ballAngle) / 0.32) ** 2)) * (1 - 0.5 * near) : 0;
        const rest = 0.07 * (0.5 + 0.5 * Math.sin(now / 1100 + d * 1.7));
        const alpha = Math.max(pass * 0.9, rest);
        if (alpha > 0.02) {
          const s = R * (0.1 + 0.08 * pass);
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = alpha;
          ctx.drawImage(sprite, dx - s, dy - s, s * 2, s * 2);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        }
      }
    }

    // --- Rotating 38-pocket rotor ---
    const fk = `${cssSize}|${dpr}|${landedIndex}|${resultGlow}`;
    if (!faceFailed && (!face || fk !== faceKey)) { drawFace(w, R); faceKey = fk; }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(wheelAngle);
    if (face) ctx.drawImage(face, -w / 2, -w / 2, w, w);
    else drawRotor(ctx, R);
    ctx.restore(); // end wheel rotation

    // --- Spotlight: as the ball slows, everything but the ball's corner of the wheel dims ---
    const bDist = R * ballRadiusRatio;
    const ballX = cx + Math.cos(ballAngle) * bDist;
    const ballY = cy + Math.sin(ballAngle) * bDist;
    if (near > 0.01) {
      const dim = ctx.createRadialGradient(ballX, ballY, R * 0.16, ballX, ballY, R * 1.25);
      dim.addColorStop(0, 'rgba(3, 5, 9, 0)');
      dim.addColorStop(1, `rgba(3, 5, 9, ${(0.5 * near).toFixed(3)})`);
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TWO_PI);
      ctx.fillStyle = dim;
      ctx.fill();
    }

    // --- Ball trail (during fast outer orbit) ---
    if (isSpinning && ballTrail.length > 1) {
      for (let i = 0; i < ballTrail.length; i++) {
        const pt = ballTrail[i];
        const frac = (i + 1) / ballTrail.length;
        const bx = cx + Math.cos(pt.a) * (R * pt.r);
        const by = cy + Math.sin(pt.a) * (R * pt.r);
        ctx.beginPath();
        ctx.arc(bx, by, R * 0.032 * frac, 0, TWO_PI);
        ctx.fillStyle = `rgba(225, 240, 255, ${0.22 * frac})`;
        ctx.fill();
      }
    }

    // --- Ivory Roulette Ball ---
    const bR = Math.max(4.4, R * 0.044);
    const ballDist = R * ballRadiusRatio;
    const bx = cx + Math.cos(ballAngle) * ballDist;
    const by = cy + Math.sin(ballAngle) * ballDist;

    // Halo that travels with the ball while it's in play
    if (sprite && isSpinning) {
      const s = bR * (3.2 + 1.6 * near);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.3 + 0.3 * near;
      ctx.drawImage(sprite, bx - s, by - s, s * 2, s * 2);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    // Soft pocket shadow under ball
    ctx.beginPath();
    ctx.arc(bx + 1.2, by + 1.8, bR * 1.08, 0, TWO_PI);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fill();

    // 3D shaded pearl sphere
    const ballGrad = ctx.createRadialGradient(bx - bR * 0.35, by - bR * 0.35, bR * 0.12, bx, by, bR);
    ballGrad.addColorStop(0, '#ffffff');
    ballGrad.addColorStop(0.55, '#e8eef8');
    ballGrad.addColorStop(1, '#98a6be');
    ctx.beginPath();
    ctx.arc(bx, by, bR, 0, TWO_PI);
    ctx.fillStyle = ballGrad;
    ctx.fill();

    // Landing ring: one ping out of the pocket in the pocket's own colour, for every result.
    if (ping > 0 && landedPocket) {
      const c = getPocketColor(landedPocket);
      const rgb = c === 'green' ? '59, 232, 146' : c === 'red' ? '255, 100, 127' : '228, 235, 247';
      const e = 1 - Math.pow(1 - ping, 3);
      ctx.beginPath();
      ctx.arc(bx, by, bR * (1.4 + 7 * e), 0, TWO_PI);
      ctx.lineWidth = 2.4 * (1 - ping) + 0.4;
      ctx.strokeStyle = `rgba(${rgb}, ${(0.75 * (1 - ping)).toFixed(3)})`;
      ctx.stroke();
    }

    // --- Stationary Center HUD Hub ---
    const hubR = R * 0.31;
    ctx.beginPath();
    ctx.arc(cx, cy, hubR, 0, TWO_PI);
    ctx.fillStyle = 'rgba(9, 12, 18, 0.92)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    if (landedPocket && !isSpinning) {
      const c = getPocketColor(landedPocket);
      ctx.strokeStyle = c === 'green' ? '#12b86a' : c === 'red' ? '#ff3b5c' : 'rgba(255, 255, 255, 0.35)';
    } else if (isSpinning) {
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.55)';
    } else {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    }
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (landedPocket && !isSpinning) {
      const c = getPocketColor(landedPocket);
      ctx.font = `700 ${Math.round(R * 0.21)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(landedPocket, cx, cy - R * 0.03);

      ctx.font = `700 ${Math.round(R * 0.068)}px "Space Grotesk", sans-serif`;
      ctx.fillStyle = c === 'green' ? '#3be892' : c === 'red' ? '#ff647f' : '#a9b6cc';
      ctx.fillText(c.toUpperCase(), cx, cy + R * 0.13);
    } else if (isSpinning) {
      ctx.font = `700 ${Math.round(R * 0.075)}px "Space Grotesk", sans-serif`;
      ctx.fillStyle = '#00e5ff';
      ctx.fillText('NO MORE', cx, cy - R * 0.045);
      ctx.fillText('BETS', cx, cy + R * 0.06);
    } else {
      ctx.font = `700 ${Math.round(R * 0.092)}px "Space Grotesk", sans-serif`;
      ctx.fillStyle = '#e4ebf7';
      ctx.fillText('0 · 00', cx, cy - R * 0.04);
      ctx.font = `600 ${Math.round(R * 0.06)}px "Inter", sans-serif`;
      ctx.fillStyle = '#8b96a9';
      ctx.fillText('AMERICAN', cx, cy + R * 0.09);
    }

    ctx.restore();
  }

  function startIdleLoop() {
    if (rafId !== null || isSpinning || !visible || !canvas.isConnected) return;
    idleLastTs = performance.now();
    const tick = (ts) => {
      rafId = null;
      // Off the page or scrolled away: stop drawing until the wheel is back (wake / visibility).
      if (!canvas.isConnected || !visible) return;
      if (!isSpinning && !getReducedMotion()) {
        // A slow drift needs no more than about 30 frames a second.
        if (pingStart || ts - lastIdleDraw >= 32) { // the landing ring runs at full speed
          const dt = Math.min((ts - idleLastTs) / 1000, 0.05);
          idleLastTs = ts;
          lastIdleDraw = ts;
          // Gentle casino rotor drift; if ball has landed, it rides inside its exact pocket
          wheelAngle = (wheelAngle + dt * 0.14) % TWO_PI;
          if (landedIndex !== null) {
            ballAngle = wheelAngle + pocketLocalAngle(landedIndex);
            ballRadiusRatio = 0.63;
          }
          draw();
        }
        rafId = requestAnimationFrame(tick);
      }
    };
    if (!getReducedMotion()) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function setVisible(flag) {
    visible = Boolean(flag);
    if (visible) startIdleLoop(); else stopIdleLoop();
  }

  function stopIdleLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  /**
   * Spins wheel clockwise & ball counter-clockwise and lands the ball
   * DEAD CENTER on the exact pocket ("0", "00", or "1"-"36").
   */
  function spinTo(pocket, opts = {}) {
    const normalized = normalizePocket(pocket);
    if (!normalized) {
      return Promise.reject(new Error(`Invalid American roulette pocket: "${pocket}". Expected "0", "00", or "1"-"36".`));
    }
    const targetIdx = AMERICAN_WHEEL_ORDER.indexOf(normalized);
    if (targetIdx === -1) {
      return Promise.reject(new Error(`Pocket "${normalized}" not found on wheel.`));
    }

    // Cancel any in-flight spin cleanly
    if (spinCancel) {
      spinCancel();
      spinCancel = null;
    }
    stopIdleLoop();

    const reduced = Boolean(opts.reducedMotion ?? getReducedMotion());
    const duration = Math.max(200, Number(opts.duration) || (reduced ? 420 : 4300));
    const pocketLocal = pocketLocalAngle(targetIdx);

    const OUTER_R = 0.885;
    const SEAT_R = 0.63;
    const LOCK_T = 0.84;

    const wheelStart = wheelAngle;
    const ballStart = ballAngle;

    // Position the winning pocket cleanly in the upper visual arc (-55deg to +55deg from 12 o'clock)
    // (visualJitter only changes where the wheel stops turning, never which pocket the ball sits in.)
    const desiredFinalWorld = -Math.PI / 2 + (visualJitter() - 0.5) * (Math.PI * 0.58);
    const minWheelTurns = reduced ? 0.35 : (2.3 + visualJitter() * 1.0);
    const minWheelEnd = wheelStart + minWheelTurns * TWO_PI;
    let wheelEnd = desiredFinalWorld - pocketLocal;
    while (wheelEnd < minWheelEnd) wheelEnd += TWO_PI;

    const easeWheel = (t) => 1 - Math.pow(1 - t, 3);
    const easeBall = (u) => 1 - Math.pow(1 - u, 2.6);

    // Exact world angle of target pocket when the ball locks into the pocket at t = LOCK_T
    const wheelAtLock = wheelStart + (wheelEnd - wheelStart) * easeWheel(LOCK_T);
    const targetWorldAtLock = wheelAtLock + pocketLocal;

    // Ball orbits counter-clockwise (decreasing angle) and arrives at targetWorldAtLock at t = LOCK_T
    let ballAtLock = targetWorldAtLock;
    while (ballAtLock > ballStart) ballAtLock -= TWO_PI;
    const extraCCWTurns = reduced ? 0 : (5 + Math.floor(visualJitter() * 2));
    ballAtLock -= extraCCWTurns * TWO_PI;

    isSpinning = true;
    landedIndex = null;
    landedPocket = null;
    resultGlow = 0;
    rimTone = 'spin';
    ballTrail = [];
    spinProgress = 0;
    pingStart = 0;

    return new Promise((resolve) => {
      let aborted = false;
      let animId = null;
      const startTime = performance.now();

      spinCancel = () => {
        aborted = true;
        if (animId !== null) cancelAnimationFrame(animId);
      };

      const step = (now) => {
        if (aborted) return;
        const t = Math.max(0, Math.min(1, (now - startTime) / duration));
        spinProgress = t;
        const curWheel = wheelStart + (wheelEnd - wheelStart) * easeWheel(t);
        wheelAngle = curWheel;

        if (reduced) {
          // Smooth, brief glide directly into the exact target pocket
          ballAngle = curWheel + pocketLocal;
          ballRadiusRatio = OUTER_R + (SEAT_R - OUTER_R) * easeWheel(t);
          ballTrail = [];
        } else if (t < LOCK_T) {
          const u = t / LOCK_T;
          ballAngle = ballStart + (ballAtLock - ballStart) * easeBall(u);

          // Radius: orbit outer track until t=0.60, then drop past deflectors into pocket ring
          if (t < 0.60) {
            ballRadiusRatio = OUTER_R;
          } else {
            const dropU = (t - 0.60) / (LOCK_T - 0.60);
            const smoothDrop = dropU * dropU * (3 - 2 * dropU);
            // Tiny radial deflector bounce mid-drop that resolves to 0 at dropU=1
            const deflectorBump = Math.sin(dropU * Math.PI) * Math.sin(dropU * Math.PI * 3) * 0.018;
            ballRadiusRatio = OUTER_R + (SEAT_R - OUTER_R) * smoothDrop + deflectorBump;
          }

          ballTrail.push({ a: ballAngle, r: ballRadiusRatio });
          if (ballTrail.length > 9) ballTrail.shift();
        } else {
          // Ball is caught inside the target pocket and rides with the wheel to a settle
          const v = (t - LOCK_T) / (1 - LOCK_T); // 0 -> 1
          const damp = Math.exp(-v * 4.5) * (1 - v); // guaranteed 0 at v = 1
          const angularWobble = Math.sin(v * Math.PI * 2.5) * damp * (SLICE_ANGLE * 0.24);
          const radialBounce = Math.abs(Math.sin(v * Math.PI * 2)) * damp * 0.032;

          ballAngle = curWheel + pocketLocal + angularWobble;
          ballRadiusRatio = SEAT_R + radialBounce;
          if (ballTrail.length) ballTrail.shift();
        }

        if (t >= 1) {
          // Lock exact floating-point final coordinates
          wheelAngle = wheelEnd % TWO_PI;
          if (wheelAngle < 0) wheelAngle += TWO_PI;
          ballAngle = wheelAngle + pocketLocal;
          ballRadiusRatio = SEAT_R;
          ballTrail = [];
          isSpinning = false;
          landedIndex = targetIdx;
          landedPocket = normalized;
          resultGlow = 1;
          rimTone = 'idle';
          spinCancel = null;
          pingStart = reduced ? 0 : performance.now();
          draw();
          startIdleLoop();
          resolve({
            pocket: normalized,
            color: getPocketColor(normalized),
            index: targetIdx,
          });
          return;
        }

        draw();
        animId = requestAnimationFrame(step);
      };

      animId = requestAnimationFrame(step);
    });
  }

  function setRimTone(tone) {
    rimTone = tone || 'idle';
    draw();
  }

  function clearResult() {
    landedIndex = null;
    landedPocket = null;
    resultGlow = 0;
    rimTone = 'idle';
    ballRadiusRatio = 0.885;
    draw();
  }

  function destroy() {
    if (spinCancel) spinCancel();
    stopIdleLoop();
  }

  resize();
  startIdleLoop();

  return {
    resize,
    draw,
    spinTo,
    setRimTone,
    clearResult,
    setVisible,
    startIdleLoop,
    destroy,
  };
}

// ============================================================================
// 4. PUBLIC MOUNT API
// ============================================================================

export function mount(container, handlers = {}, options = {}) {
  if (!container) {
    throw new Error('roulette.mount(container, handlers) requires a valid DOM container element.');
  }

  injectStyles();

  const currency = options.currency !== undefined ? options.currency : 'T';
  let chips = Array.isArray(options.chips) && options.chips.length ? [...options.chips] : [...DEFAULT_CHIPS];
  let selectedChip = chips.includes(options.initialChip) ? options.initialChip : chips[Math.min(1, chips.length - 1)];

  const outsideDefs = buildOutsideDefinitions();

  // Internal UI state
  let balance = 0;
  let currentBet = 0;
  let phase = 'betting';
  let splitsOn = false;
  let history = [];
  let lastWinningPocket = null;
  let chipMax = Infinity; // chips bigger than this are greyed out (set from the wallet by the host)

  // Map spotKey -> { betType, numbers, amount }
  let placedBets = new Map();
  let lastRoundBets = new Map();
  let pendingTapSpot = null;

  // Action button states
  const actionState = {
    clear: { enabled: false, label: 'Clear' },
    rebet: { enabled: false, label: 'Rebet' },
    spin:  { enabled: false, label: 'Spin' },
  };

  // Reduced motion media query
  const mqlReduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reducedMotionOverride = null;
  const getReducedMotion = () => (reducedMotionOverride !== null ? reducedMotionOverride : Boolean(mqlReduced && mqlReduced.matches));

  // --- Build DOM ---
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'hbr-root';
  root.dataset.phase = phase;
  root.dataset.splits = 'off';

  root.innerHTML = `
    <div class="hbr-hud">
      <div class="hbr-stat">
        <span class="hbr-stat-label">Balance</span>
        <span class="hbr-stat-val hbr-val-balance hbr-mono" data-el="balance">0 ${currency}</span>
      </div>
      <div class="hbr-phase-pill hbr-display" data-el="phase">Betting</div>
      <div class="hbr-stat hbr-stat-right">
        <span class="hbr-stat-label">Total Bet</span>
        <span class="hbr-stat-val hbr-val-bet hbr-mono" data-el="bet">0 ${currency}</span>
      </div>
    </div>

    <div class="hbr-history" data-el="history" aria-label="Recent numbers">
      <span class="hbr-history-label">Recent</span>
      <span class="hbr-history-empty">No spins yet</span>
    </div>

    <div class="hbr-wheel-card">
      <div class="hbr-wheel-wrap">
        <canvas class="hbr-canvas" data-el="canvas" aria-label="American double-zero roulette wheel"></canvas>
      </div>
      <div class="hbr-banner" data-el="banner" data-tone="neutral" role="status" aria-live="polite">
        <span class="hbr-banner-main" data-el="banner-main">Tap the felt to place your bets</span>
        <span class="hbr-banner-sub hbr-mono" data-el="banner-sub">0 · 00</span>
      </div>
    </div>

    <div class="hbr-chip-bar">
      <div class="hbr-chips" data-el="chips" role="radiogroup" aria-label="Chip denominations"></div>
      <button type="button" class="hbr-splits-toggle" data-el="splits-toggle" aria-pressed="false">Splits</button>
    </div>

    <div class="hbr-felt" data-el="felt">
      <div class="hbr-table-layout">
        <div class="hbr-outside-rail" data-el="outside-rail"></div>
        <div class="hbr-inside-wrap">
          <div class="hbr-zeros-row" data-el="zeros-row"></div>
          <div class="hbr-numbers-area" data-el="numbers-area">
            <div class="hbr-splits-layer" data-el="splits-layer"></div>
          </div>
          <div class="hbr-cols-row" data-el="cols-row"></div>
        </div>
      </div>
    </div>

    <div class="hbr-actions">
      <button type="button" class="hbr-btn hbr-btn-secondary" data-el="btn-clear">Clear</button>
      <button type="button" class="hbr-btn hbr-btn-secondary" data-el="btn-rebet">Rebet</button>
      <button type="button" class="hbr-btn hbr-btn-primary" data-el="btn-spin">Spin</button>
    </div>
  `;

  container.appendChild(root);

  const q = (sel) => root.querySelector(`[data-el="${sel}"]`);
  const elBalance = q('balance');
  const elBet = q('bet');
  const elPhase = q('phase');
  const elHistory = q('history');
  const elCanvas = q('canvas');
  const elBanner = q('banner');
  const elBannerMain = q('banner-main');
  const elBannerSub = q('banner-sub');
  const elChips = q('chips');
  const elSplitsToggle = q('splits-toggle');
  const elOutsideRail = q('outside-rail');
  const elZerosRow = q('zeros-row');
  const elNumbersArea = q('numbers-area');
  const elSplitsLayer = q('splits-layer');
  const elColsRow = q('cols-row');
  const btnClear = q('btn-clear');
  const btnRebet = q('btn-rebet');
  const btnSpin = q('btn-spin');

  // Track all spot buttons by spotKey so chip badges sync cleanly
  const spotElements = new Map();

  function registerSpotButton(btn, betType, numbers) {
    const key = makeSpotKey(betType, numbers);
    btn.dataset.spotKey = key;
    btn.dataset.betType = betType;
    spotElements.set(key, { btn, betType, numbers });

    btn.addEventListener('click', () => {
      if (phase === 'spinning') return;
      const amount = selectedChip;
      pendingTapSpot = { key, betType, numbers: [...numbers], amount };
      let result;
      if (typeof handlers.onBet === 'function') {
        result = handlers.onBet(betType, [...numbers], amount);
      }
      // If host explicitly returns false, cancel optimistic chip placement
      if (result === false) {
        pendingTapSpot = null;
      }
    });
  }

  // --- Build Outside Rail ---
  const topSpacer = document.createElement('div');
  topSpacer.className = 'hbr-rail-spacer-top';
  elOutsideRail.appendChild(topSpacer);

  const outerColItems = [
    { id: 'low',   rowStart: 2,  rowSpan: 2, cls: '' },
    { id: 'even',  rowStart: 4,  rowSpan: 2, cls: '' },
    { id: 'red',   rowStart: 6,  rowSpan: 2, cls: 'hbr-cell-red-bet' },
    { id: 'black', rowStart: 8,  rowSpan: 2, cls: 'hbr-cell-black-bet' },
    { id: 'odd',   rowStart: 10, rowSpan: 2, cls: '' },
    { id: 'high',  rowStart: 12, rowSpan: 2, cls: '' },
  ];
  for (const item of outerColItems) {
    const def = outsideDefs[item.id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `hbr-cell hbr-cell-outside hbr-cell-outside-vert ${item.cls}`.trim();
    btn.style.gridColumn = '1';
    btn.style.gridRow = `${item.rowStart} / span ${item.rowSpan}`;
    const lbl = document.createElement('span');
    lbl.className = 'hbr-vert-label';
    lbl.textContent = def.label;
    btn.appendChild(lbl);
    btn.setAttribute('aria-label', `Bet ${def.label}`);
    registerSpotButton(btn, def.betType, def.numbers);
    elOutsideRail.appendChild(btn);
  }

  const dozenItems = [
    { id: 'd1', rowStart: 2,  rowSpan: 4 },
    { id: 'd2', rowStart: 6,  rowSpan: 4 },
    { id: 'd3', rowStart: 10, rowSpan: 4 },
  ];
  for (const item of dozenItems) {
    const def = outsideDefs[item.id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hbr-cell hbr-cell-outside hbr-cell-outside-vert';
    btn.style.gridColumn = '2';
    btn.style.gridRow = `${item.rowStart} / span ${item.rowSpan}`;
    const lbl = document.createElement('span');
    lbl.className = 'hbr-vert-label';
    lbl.textContent = def.label;
    btn.appendChild(lbl);
    btn.setAttribute('aria-label', `Bet ${def.label}`);
    registerSpotButton(btn, def.betType, def.numbers);
    elOutsideRail.appendChild(btn);
  }

  const bottomSpacer = document.createElement('div');
  bottomSpacer.className = 'hbr-rail-spacer-bottom';
  elOutsideRail.appendChild(bottomSpacer);

  // --- Build 0 & 00 Row ---
  for (const z of ['0', '00']) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hbr-cell hbr-cell-green hbr-mono';
    btn.textContent = z;
    btn.dataset.number = z;
    btn.setAttribute('aria-label', `Straight bet on ${z}`);
    registerSpotButton(btn, 'straight', [z]);
    elZerosRow.appendChild(btn);
  }

  // --- Build 1-36 Grid ---
  for (let n = 1; n <= 36; n++) {
    const str = String(n);
    const color = getPocketColor(str);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `hbr-cell hbr-mono ${color === 'red' ? 'hbr-cell-red' : 'hbr-cell-black'}`;
    btn.textContent = str;
    btn.dataset.number = str;
    btn.setAttribute('aria-label', `Straight bet on ${str}`);
    registerSpotButton(btn, 'straight', [str]);
    elNumbersArea.insertBefore(btn, elSplitsLayer);
  }

  // --- Build Optional Split / Street / Corner Hit Dots ---
  // Horizontal splits (between col 1-2 and col 2-3 in each of 12 rows)
  for (let row = 0; row < 12; row++) {
    const base = row * 3 + 1;
    const topPct = ((row + 0.5) / 12) * 100;

    // Street bet on left edge of row (3 numbers)
    const streetNums = [String(base), String(base + 1), String(base + 2)];
    const streetDot = document.createElement('button');
    streetDot.type = 'button';
    streetDot.className = 'hbr-split-dot';
    streetDot.style.left = '0%';
    streetDot.style.top = `${topPct}%`;
    streetDot.title = `Street ${streetNums.join('-')}`;
    streetDot.setAttribute('aria-label', `Street bet ${streetNums.join(', ')}`);
    registerSpotButton(streetDot, 'street', streetNums);
    elSplitsLayer.appendChild(streetDot);

    // 2 horizontal splits per row
    for (let col = 0; col < 2; col++) {
      const nums = [String(base + col), String(base + col + 1)];
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'hbr-split-dot';
      dot.style.left = `${((col + 1) / 3) * 100}%`;
      dot.style.top = `${topPct}%`;
      dot.title = `Split ${nums.join('/')}`;
      dot.setAttribute('aria-label', `Split bet ${nums.join(' and ')}`);
      registerSpotButton(dot, 'split', nums);
      elSplitsLayer.appendChild(dot);
    }

    // Vertical splits & corners between this row and next row
    if (row < 11) {
      const borderTopPct = ((row + 1) / 12) * 100;
      // Hourbook: six-line (two rows, 6 numbers, 5:1) on the left edge between the rows.
      const lineNums = [0, 1, 2, 3, 4, 5].map((i) => String(base + i));
      const lineDot = document.createElement('button');
      lineDot.type = 'button';
      lineDot.className = 'hbr-split-dot';
      lineDot.style.left = '0%';
      lineDot.style.top = `${borderTopPct}%`;
      lineDot.title = `Six-line ${base}-${base + 5}`;
      lineDot.setAttribute('aria-label', `Six-line bet ${lineNums.join(', ')}`);
      registerSpotButton(lineDot, 'line', lineNums);
      elSplitsLayer.appendChild(lineDot);
      for (let col = 0; col < 3; col++) {
        const nums = [String(base + col), String(base + col + 3)];
        const vdot = document.createElement('button');
        vdot.type = 'button';
        vdot.className = 'hbr-split-dot';
        vdot.style.left = `${((col + 0.5) / 3) * 100}%`;
        vdot.style.top = `${borderTopPct}%`;
        vdot.title = `Split ${nums.join('/')}`;
        vdot.setAttribute('aria-label', `Split bet ${nums.join(' and ')}`);
        registerSpotButton(vdot, 'split', nums);
        elSplitsLayer.appendChild(vdot);
      }
      for (let col = 0; col < 2; col++) {
        const nums = [
          String(base + col),
          String(base + col + 1),
          String(base + col + 3),
          String(base + col + 4),
        ];
        const cdot = document.createElement('button');
        cdot.type = 'button';
        cdot.className = 'hbr-split-dot';
        cdot.style.left = `${((col + 1) / 3) * 100}%`;
        cdot.style.top = `${borderTopPct}%`;
        cdot.title = `Corner ${nums.join('/')}`;
        cdot.setAttribute('aria-label', `Corner bet ${nums.join(', ')}`);
        registerSpotButton(cdot, 'corner', nums);
        elSplitsLayer.appendChild(cdot);
      }
    }
  }

  // --- Build 2:1 Columns Row ---
  for (const colId of ['c1', 'c2', 'c3']) {
    const def = outsideDefs[colId];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hbr-cell hbr-cell-outside hbr-mono';
    btn.textContent = def.label;
    btn.setAttribute('aria-label', `Column bet ${colId}`);
    registerSpotButton(btn, def.betType, def.numbers);
    elColsRow.appendChild(btn);
  }

  // --- Render Chip Rack ---
  function renderChips() {
    elChips.innerHTML = '';
    chips.forEach((val, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hbr-chip-btn hbr-mono${val === selectedChip ? ' is-active' : ''}`;
      btn.dataset.idx = String(idx % 5);
      btn.textContent = formatChipShort(val);
      btn.dataset.chip = String(val);
      btn.disabled = phase === 'spinning' || val > chipMax;
      btn.setAttribute('aria-label', `Select ${val} ${currency} chip`);
      btn.setAttribute('aria-checked', String(val === selectedChip));
      btn.addEventListener('click', () => {
        selectedChip = val;
        renderChips();
      });
      elChips.appendChild(btn);
    });
  }

  elSplitsToggle.addEventListener('click', () => {
    splitsOn = !splitsOn;
    root.dataset.splits = splitsOn ? 'on' : 'off';
    elSplitsToggle.classList.toggle('is-on', splitsOn);
    elSplitsToggle.setAttribute('aria-pressed', String(splitsOn));
  });

  // --- Wire Action Buttons ---
  btnClear.addEventListener('click', () => {
    if (btnClear.disabled) return;
    if (typeof handlers.onClearBet === 'function') handlers.onClearBet();
  });

  btnRebet.addEventListener('click', () => {
    if (btnRebet.disabled) return;
    if (typeof handlers.onRebet === 'function') handlers.onRebet();
  });

  btnSpin.addEventListener('click', () => {
    if (btnSpin.disabled) return;
    if (placedBets.size > 0) {
      lastRoundBets = new Map();
      for (const [k, v] of placedBets.entries()) {
        lastRoundBets.set(k, { ...v, numbers: [...v.numbers] });
      }
    }
    if (typeof handlers.onSpin === 'function') handlers.onSpin();
  });

  // --- Render Helpers ---
  function syncActionButtons() {
    const locked = phase === 'spinning';
    btnClear.textContent = actionState.clear.label;
    btnRebet.textContent = actionState.rebet.label;
    btnSpin.textContent = actionState.spin.label;

    btnClear.disabled = locked || !actionState.clear.enabled;
    btnRebet.disabled = locked || !actionState.rebet.enabled;
    btnSpin.disabled = locked || !actionState.spin.enabled;

    elSplitsToggle.disabled = locked;
    elChips.querySelectorAll('.hbr-chip-btn').forEach((b) => {
      b.disabled = locked || Number(b.dataset.chip) > chipMax;
    });
  }

  function renderPlacedChips() {
    let hasSplitPlaced = false;
    for (const [key, entry] of spotElements.entries()) {
      const existing = entry.btn.querySelector('.hbr-chip-badge');
      const bet = placedBets.get(key);
      if (bet && bet.amount > 0) {
        if (entry.btn.classList.contains('hbr-split-dot')) {
          entry.btn.classList.add('has-chip');
          hasSplitPlaced = true;
        }
        if (existing) {
          existing.textContent = formatChipShort(bet.amount);
        } else {
          const badge = document.createElement('span');
          badge.className = 'hbr-chip-badge';
          badge.textContent = formatChipShort(bet.amount);
          entry.btn.appendChild(badge);
        }
      } else {
        if (existing) existing.remove();
        entry.btn.classList.remove('has-chip');
      }
    }
    elSplitsLayer.classList.toggle('has-placed', hasSplitPlaced);
  }

  function highlightWinningPocket(pocket) {
    // Clear previous highlights
    root.querySelectorAll('.is-winner, .is-winner-outside').forEach((el) => {
      el.classList.remove('is-winner', 'is-winner-outside');
    });
    if (!pocket) return;

    // Highlight exact number cell
    const exactKey = makeSpotKey('straight', [pocket]);
    const exactSpot = spotElements.get(exactKey);
    if (exactSpot) exactSpot.btn.classList.add('is-winner');

    // Softly illuminate any outside bets containing this pocket that have active chips
    for (const [key, entry] of spotElements.entries()) {
      if (entry.betType !== 'straight' && placedBets.has(key) && entry.numbers.includes(pocket)) {
        entry.btn.classList.add('is-winner-outside');
      }
    }
  }

  function renderHistory() {
    elHistory.innerHTML = '<span class="hbr-history-label">Recent</span>';
    if (!history.length) {
      const empty = document.createElement('span');
      empty.className = 'hbr-history-empty';
      empty.textContent = 'No spins yet';
      elHistory.appendChild(empty);
      return;
    }
    history.slice(0, 14).forEach((p, idx) => {
      const pill = document.createElement('span');
      const c = getPocketColor(p);
      pill.className = `hbr-pill hbr-mono hbr-pill-${c}${idx === 0 ? ' hbr-pill-latest' : ''}`;
      pill.textContent = p;
      elHistory.appendChild(pill);
    });
  }

  function setBanner(mainText, subText = '', tone = 'neutral') {
    elBanner.dataset.tone = tone;
    elBannerMain.textContent = mainText;
    elBannerSub.textContent = subText;
  }

  // --- Wheel Canvas Engine ---
  const wheel = createWheelEngine(elCanvas, getReducedMotion);
  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => wheel.resize());
    resizeObserver.observe(elCanvas.parentElement);
  }
  // Pause the idle drift while the wheel is scrolled out of view (saves a phone's battery).
  let viewObserver = null;
  if (typeof IntersectionObserver !== 'undefined') {
    viewObserver = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      if (e) wheel.setVisible(e.isIntersecting);
    });
    viewObserver.observe(elCanvas);
  }

  renderChips();
  syncActionButtons();

  // ============================================================================
  // 5. EXPOSED MODULE API
  // ============================================================================

  const api = {
    setBalance(amount) {
      balance = Number(amount) || 0;
      elBalance.textContent = formatAmount(balance, currency);
    },

    /**
     * Updates displayed total bet.
     * Supports blackjack-compatible setBet(amount) AND optional setBet(amount, betsArray).
     */
    setBet(amount, bets) {
      const nextBet = Math.max(0, Number(amount) || 0);
      if (Array.isArray(bets)) {
        api.setBets(bets);
        currentBet = nextBet;
        elBet.textContent = formatAmount(currentBet, currency);
        return;
      }

      if (nextBet === 0) {
        placedBets.clear();
        pendingTapSpot = null;
        renderPlacedChips();
      } else if (pendingTapSpot && nextBet > currentBet) {
        // Confirm optimistic chip stack for hosts using only setBet(totalAmount)
        const prev = placedBets.get(pendingTapSpot.key);
        const delta = nextBet - currentBet;
        placedBets.set(pendingTapSpot.key, {
          betType: pendingTapSpot.betType,
          numbers: pendingTapSpot.numbers,
          amount: (prev ? prev.amount : 0) + delta,
        });
        pendingTapSpot = null;
        renderPlacedChips();
      } else if (placedBets.size === 0 && lastRoundBets.size > 0 && nextBet > 0) {
        // Rebet support for hosts calling only setBet(prevTotal)
        let lastTotal = 0;
        for (const v of lastRoundBets.values()) lastTotal += v.amount;
        if (Math.abs(lastTotal - nextBet) < 0.001) {
          placedBets = new Map();
          for (const [k, v] of lastRoundBets.entries()) {
            placedBets.set(k, { ...v, numbers: [...v.numbers] });
          }
          renderPlacedChips();
        }
      }

      currentBet = nextBet;
      elBet.textContent = formatAmount(currentBet, currency);
    },

    /**
     * Authoritatively sets individual placed bets on the table felt.
     * Each item: { betType, numbers, amount }
     */
    setBets(bets = []) {
      placedBets.clear();
      let total = 0;
      for (const b of bets) {
        if (!b || !Array.isArray(b.numbers) || !(Number(b.amount) > 0)) continue;
        const normalizedNums = b.numbers.map(normalizePocket).filter(Boolean);
        const key = makeSpotKey(b.betType || 'straight', normalizedNums);
        const prev = placedBets.get(key);
        const amt = Number(b.amount);
        placedBets.set(key, {
          betType: b.betType || 'straight',
          numbers: normalizedNums,
          amount: (prev ? prev.amount : 0) + amt,
        });
        total += amt;
      }
      pendingTapSpot = null;
      currentBet = total;
      elBet.textContent = formatAmount(currentBet, currency);
      renderPlacedChips();
    },

    /**
     * Flexible action updater supporting:
     *   setActions({ spin: true, clear: true, rebet: false })
     *   setActions(['spin', 'clear'])
     *   setActions({ spin: { enabled: true, label: 'Spin' } })
     */
    setActions(actions) {
      const keys = ['clear', 'rebet', 'spin'];
      if (Array.isArray(actions)) {
        const set = new Set(actions.map((a) => String(a).toLowerCase()));
        for (const k of keys) {
          actionState[k].enabled = set.has(k);
        }
      } else if (actions && typeof actions === 'object') {
        for (const k of keys) {
          if (k in actions) {
            const val = actions[k];
            if (typeof val === 'boolean') {
              actionState[k].enabled = val;
            } else if (val && typeof val === 'object') {
              if ('enabled' in val) actionState[k].enabled = Boolean(val.enabled);
              else if ('disabled' in val) actionState[k].enabled = !val.disabled;
              if (val.label) actionState[k].label = String(val.label);
            }
          }
        }
      }
      syncActionButtons();
    },

    setPhase(nextPhase) {
      phase = String(nextPhase || 'betting').toLowerCase();
      root.dataset.phase = phase;
      const labels = {
        idle: 'Ready',
        betting: 'Betting',
        spinning: 'Spinning',
        result: 'Result',
      };
      elPhase.textContent = labels[phase] || nextPhase;
      if (phase === 'betting' || phase === 'idle') {
        wheel.setRimTone('idle');
      } else if (phase === 'spinning') {
        wheel.setRimTone('spin');
      }
      syncActionButtons();
    },

    /**
     * Spins the wheel and guarantees the ball lands exactly on `pocket`
     * ("0", "00", or "1" to "36"). Resolves once the ball has settled.
     */
    async spinTo(pocket, spinOpts = {}) {
      api.setPhase('spinning');
      highlightWinningPocket(null);
      setBanner('No more bets.', '', 'info');
      const result = await wheel.spinTo(pocket, spinOpts);
      lastWinningPocket = result.pocket;
      history.unshift(result.pocket);
      if (history.length > 20) history.length = 20;
      renderHistory();
      api.setPhase('result');
      highlightWinningPocket(result.pocket);
      return result;
    },

    showMessage(text, tone = 'info') {
      setBanner(String(text || ''), lastWinningPocket ? `#${lastWinningPocket}` : '', tone);
    },

    showWin(amount, detail) {
      const amtText = formatAmount(amount, currency);
      const sub = detail !== undefined
        ? String(detail)
        : (lastWinningPocket ? `Pocket ${lastWinningPocket} · ${getPocketColor(lastWinningPocket).toUpperCase()}` : '');
      setBanner(`Won +${amtText}`, sub, 'win');
      wheel.setRimTone('win');
    },

    // Calm, low-key loss feedback. Hourbook passes its own words; the amount is never shown here.
    showLoss(text = 'Not this spin.', detail) {
      const sub = detail !== undefined
        ? String(detail)
        : (lastWinningPocket ? `Pocket ${lastWinningPocket} · ${getPocketColor(lastWinningPocket).toUpperCase()}` : '');
      setBanner(typeof text === 'string' && text ? text : 'Not this spin.', sub, 'loss');
      wheel.setRimTone('loss');
    },

    /** Greys out chips bigger than `max` (what the wallet still allows on top of the table). */
    setChipMax(max) {
      chipMax = Number.isFinite(Number(max)) ? Number(max) : Infinity;
      syncActionButtons();
    },

    /** Call after the table is put back on the page: re-measures the wheel and restarts its drift. */
    wake() {
      wheel.resize();
      wheel.startIdleLoop();
    },

    reset() {
      placedBets.clear();
      pendingTapSpot = null;
      currentBet = 0;
      lastWinningPocket = null;
      elBet.textContent = formatAmount(0, currency);
      renderPlacedChips();
      highlightWinningPocket(null);
      wheel.clearResult();
      api.setPhase('betting');
      setBanner('Tap the felt to place your bets', '0 · 00', 'neutral');
    },

    setHistory(pockets = []) {
      history = pockets.map(normalizePocket).filter(Boolean).slice(0, 20);
      renderHistory();
    },

    setChips(newChips) {
      if (Array.isArray(newChips) && newChips.length) {
        chips = newChips.map(Number).filter((n) => n > 0);
        if (!chips.includes(selectedChip)) selectedChip = chips[0];
        renderChips();
      }
    },

    setReducedMotion(flag) {
      reducedMotionOverride = flag === null ? null : Boolean(flag);
    },

    destroy() {
      if (resizeObserver) resizeObserver.disconnect();
      if (viewObserver) viewObserver.disconnect();
      wheel.destroy();
      container.innerHTML = '';
    },
  };

  return api;
}
