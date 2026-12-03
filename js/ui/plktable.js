/**
 * Hourbook Plinko board: the pegs, the balls, the slots and the stake bar.
 * Designed with Gemini. Looks only: it never picks a path, a slot or a payout and never touches the wallet.
 * js/core/plinko.js draws every path from secure randomness; js/ui/play.js feeds each path in here
 * and the ball replays it, landing in slot = sum(path).
 * Hourbook changes: it runs with no canvas (tests), stake buttons are capped by the wallet
 * (setStakeMax), each stake can show what it costs in time (stakeHint), and a ball can tick
 * a sound as it touches a peg (onPeg).
 *
 * Board: 12 rows of pegs, 13 slots [16, 6, 3, 1.4, 1.1, 0.6, 0.3, 0.6, 1.1, 1.4, 3, 6, 16].
 * Every CSS class is prefixed with "plk-".
 */

const STYLE_ID = 'plk-styles-v1';
const DEFAULT_STAKES = [1, 5, 10, 25, 50];
const ROWS = 12;
const SLOT_COUNT = 13;

export const PLINKO_MULTIPLIERS = Object.freeze([
  16, 6, 3, 1.4, 1.1, 0.6, 0.3, 0.6, 1.1, 1.4, 3, 6, 16,
]);

// Hot (16x) to cool (0.3x) visual palette per slot
const SLOT_TIERS = Object.freeze([
  'hot-max', 'hot', 'warm', 'lime', 'teal', 'cool', 'cold',
  'cool', 'teal', 'lime', 'warm', 'hot', 'hot-max',
]);

const SLOT_GLOW_RGB = Object.freeze({
  'hot-max': '255, 59, 92',
  'hot':     '255, 114, 53',
  'warm':    '255, 189, 56',
  'lime':    '184, 255, 44',
  'teal':    '34, 211, 166',
  'cool':    '0, 196, 235',
  'cold':    '88, 128, 176',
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

function formatShort(value) {
  const n = Number(value) || 0;
  if (n >= 1000) return `${+(n / 1000).toFixed(1)}k`;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function formatMultLabel(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return String(val ?? '');
  return Number.isInteger(n) ? String(n) : String(n);
}

function tierForMultiplier(mult) {
  const m = Number(mult);
  if (m >= 16) return 'hot-max';
  if (m >= 6) return 'hot';
  if (m >= 3) return 'warm';
  if (m >= 1.4) return 'lime';
  if (m >= 1.1) return 'teal';
  if (m >= 0.6) return 'cool';
  return 'cold';
}

function normalizeHistoryItem(item) {
  if (typeof item === 'number' && Number.isFinite(item)) {
    return { mult: item, tier: tierForMultiplier(item) };
  }
  if (typeof item === 'string') {
    const cleaned = item.trim().replace(/x$/i, '');
    const num = Number(cleaned);
    if (Number.isFinite(num)) {
      return { mult: num, tier: tierForMultiplier(num) };
    }
    return null;
  }
  if (item && typeof item === 'object') {
    if (Number.isInteger(item.slot) && item.slot >= 0 && item.slot < SLOT_COUNT) {
      const m = item.mult !== undefined ? Number(item.mult) : PLINKO_MULTIPLIERS[item.slot];
      return { mult: m, tier: SLOT_TIERS[item.slot] };
    }
    const raw = item.mult ?? item.multiplier ?? item.value;
    const num = Number(raw);
    if (Number.isFinite(num)) {
      return { mult: num, tier: tierForMultiplier(num) };
    }
  }
  return null;
}

// ============================================================================
// 2. SCOPED STYLES (EVERY CLASS PREFIXED WITH "plk-")
// ============================================================================

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.plk-root {
  --plk-bg: #07090d;
  --plk-glass: rgba(16, 21, 31, 0.82);
  --plk-border: rgba(255, 255, 255, 0.09);
  --plk-border-strong: rgba(255, 255, 255, 0.16);
  --plk-lime: #b8ff2c;
  --plk-cyan: #00e5ff;
  --plk-red: #ff3b5c;
  --plk-amber: #ffd166;
  --plk-text: #f3f6fb;
  --plk-muted: #8b96a9;
  --plk-calm: #9aa7bc;

  position: relative;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: var(--plk-text);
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
.plk-root *, .plk-root *::before, .plk-root *::after {
  box-sizing: border-box;
}
.plk-mono {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}
.plk-display {
  font-family: 'Space Grotesk', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
}

/* HUD Bar */
.plk-hud {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 16px;
  background: var(--plk-glass);
  border: 1px solid var(--plk-border);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}
.plk-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.plk-stat-right {
  align-items: flex-end;
  text-align: right;
}
.plk-stat-label {
  font-size: 10px;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--plk-muted);
  font-weight: 600;
}
.plk-stat-val {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.plk-val-balance { color: var(--plk-lime); }
.plk-val-stake { color: var(--plk-cyan); }

.plk-air-pill {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  border: 1px solid var(--plk-border-strong);
  background: rgba(255, 255, 255, 0.04);
  color: var(--plk-muted);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  transition: color 0.2s ease, border-color 0.2s ease, background 0.2s ease;
}
.plk-air-pill-live {
  color: var(--plk-cyan);
  border-color: rgba(0, 229, 255, 0.45);
  background: rgba(0, 229, 255, 0.09);
}
.plk-air-dots {
  display: inline-flex;
  gap: 3px;
}
.plk-air-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.16);
  transition: background 0.18s ease, box-shadow 0.18s ease;
}
.plk-air-dot-on {
  background: var(--plk-lime);
  box-shadow: 0 0 7px var(--plk-lime);
}

/* History Strip */
.plk-history {
  display: flex;
  align-items: center;
  gap: 5px;
  min-height: 29px;
  padding: 4px 10px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.065);
  overflow-x: auto;
  scrollbar-width: none;
}
.plk-history::-webkit-scrollbar { display: none; }
.plk-history-label {
  font-size: 9.5px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--plk-muted);
  font-weight: 700;
  margin-right: 3px;
  flex-shrink: 0;
}
.plk-history-empty {
  font-size: 11px;
  color: rgba(139, 150, 169, 0.65);
}
.plk-hist-pill {
  height: 21px;
  padding: 0 7px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10.5px;
  font-weight: 800;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.14);
}
.plk-hist-latest {
  box-shadow: 0 0 0 1.5px var(--plk-lime), 0 0 9px rgba(184, 255, 44, 0.25);
}

/* Board Card */
.plk-board-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 10px 8px 10px;
  border-radius: 20px;
  background:
    radial-gradient(circle at 50% 8%, rgba(0, 229, 255, 0.13), transparent 52%),
    radial-gradient(circle at 50% 96%, rgba(255, 59, 92, 0.09), transparent 50%),
    linear-gradient(180deg, rgba(14, 19, 30, 0.96), rgba(8, 11, 18, 0.98));
  border: 1px solid var(--plk-border);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  overflow: hidden;
}
.plk-board-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px;
}
.plk-board-title {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.plk-board-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--plk-cyan);
  box-shadow: 0 0 10px var(--plk-cyan);
}
.plk-board-meta {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.07em;
  padding: 3px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: var(--plk-muted);
}

/* Canvas + Slots Stack */
.plk-stage {
  position: relative;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 0;
}
.plk-canvas-wrap {
  position: relative;
  width: 100%;
  aspect-ratio: 360 / 286;
}
.plk-canvas {
  width: 100%;
  height: 100%;
  display: block;
}

/* Near-Miss "So Close" Floating Cue */
.plk-nearmiss {
  position: absolute;
  bottom: 42px;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(11, 14, 22, 0.94);
  border: 1px solid rgba(255, 114, 53, 0.72);
  color: #ffd166;
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  white-space: nowrap;
  pointer-events: none;
  z-index: 8;
  opacity: 0;
  transform: translateY(6px) scale(0.92);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.65), 0 0 14px rgba(255, 59, 92, 0.28);
  transition: opacity 0.22s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}
.plk-nearmiss-left {
  left: 6px;
}
.plk-nearmiss-right {
  right: 6px;
}
.plk-nearmiss-show {
  opacity: 1;
  transform: translateY(0) scale(1);
}

/* 13 Multiplier Slots Row */
.plk-slots {
  display: grid;
  grid-template-columns: repeat(13, 1fr);
  gap: 2px;
  padding: 0 5px;
  margin-top: -2px;
  position: relative;
  z-index: 4;
}
.plk-slot {
  position: relative;
  height: 36px;
  border-radius: 7px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  line-height: 1;
  gap: 1px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  transition: transform 0.14s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.2s ease, filter 0.2s ease, border-color 0.2s ease;
  will-change: transform;
}
.plk-slot-num {
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: -0.04em;
}
.plk-slot-x {
  font-size: 7px;
  font-weight: 700;
  opacity: 0.72;
}

/* Hot (16x) -> Cool (0.3x) Tier Colors (shared by slots & history pills) */
.plk-tier-hot-max {
  background: linear-gradient(180deg, #ff3b5c 0%, #bd1435 100%);
  border-color: rgba(255, 130, 152, 0.58);
  color: #ffffff;
}
.plk-tier-hot {
  background: linear-gradient(180deg, #ff7033 0%, #c93f14 100%);
  border-color: rgba(255, 168, 122, 0.5);
  color: #ffffff;
}
.plk-tier-warm {
  background: linear-gradient(180deg, #ffb833 0%, #c77b0e 100%);
  border-color: rgba(255, 224, 145, 0.52);
  color: #090c12;
}
.plk-tier-lime {
  background: linear-gradient(180deg, #b8ff2c 0%, #7eb811 100%);
  border-color: rgba(215, 255, 128, 0.55);
  color: #07090d;
}
.plk-tier-teal {
  background: linear-gradient(180deg, #1fd1a5 0%, #0f8769 100%);
  border-color: rgba(110, 240, 206, 0.44);
  color: #061214;
}
.plk-tier-cool {
  background: linear-gradient(180deg, #00aad4 0%, #0c5e82 100%);
  border-color: rgba(92, 225, 255, 0.36);
  color: #eaf7ff;
}
.plk-tier-cold {
  background: linear-gradient(180deg, #2b4c73 0%, #172a42 100%);
  border-color: rgba(122, 162, 209, 0.3);
  color: #b7cae0;
}

/* Slot Flash Kinds: big | win | ldw | low */
.plk-slot-flash-big {
  transform: translateY(5px) scale(1.12);
  filter: brightness(1.38);
  border-color: #ffffff;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.55), 0 0 22px rgba(255, 209, 102, 0.78);
  z-index: 6;
}
.plk-slot-flash-win {
  transform: translateY(4px) scale(1.07);
  filter: brightness(1.22);
  border-color: var(--plk-lime);
  box-shadow: 0 0 16px rgba(184, 255, 44, 0.52);
  z-index: 5;
}
.plk-slot-flash-ldw {
  transform: translateY(2.5px);
  filter: brightness(1.06);
  border-color: rgba(154, 167, 188, 0.45);
  box-shadow: 0 0 8px rgba(0, 229, 255, 0.16);
}
.plk-slot-flash-low {
  transform: translateY(1.2px);
  filter: brightness(0.95);
}
.plk-slot-tease {
  border-color: rgba(255, 209, 102, 0.9);
  box-shadow: 0 0 16px rgba(255, 59, 92, 0.65);
}

/* Status Banner */
.plk-banner {
  width: 100%;
  min-height: 36px;
  padding: 7px 11px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 500;
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(255, 255, 255, 0.075);
  color: var(--plk-muted);
  transition: background 0.22s ease, border-color 0.22s ease, color 0.22s ease;
}
.plk-banner[data-tone="info"] {
  color: #d0d9e8;
  border-color: rgba(0, 229, 255, 0.24);
  background: rgba(0, 229, 255, 0.06);
}
.plk-banner[data-tone="warn"] {
  color: var(--plk-amber);
  border-color: rgba(255, 209, 102, 0.34);
  background: rgba(255, 209, 102, 0.08);
}
.plk-banner[data-tone="win"] {
  color: var(--plk-lime);
  border-color: rgba(184, 255, 44, 0.45);
  background: linear-gradient(90deg, rgba(184, 255, 44, 0.14), rgba(0, 229, 255, 0.06));
  box-shadow: 0 0 18px rgba(184, 255, 44, 0.12);
}
.plk-banner[data-tone="loss"] {
  color: var(--plk-calm);
  border-color: rgba(154, 167, 188, 0.22);
  background: rgba(154, 167, 188, 0.06);
}
.plk-banner-main {
  font-weight: 600;
  letter-spacing: -0.01em;
}
.plk-banner-sub {
  font-size: 11px;
  opacity: 0.85;
  white-space: nowrap;
}

/* Stake Selector + Drop Controls */
.plk-controls {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.plk-stake-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 15px;
  background: var(--plk-glass);
  border: 1px solid var(--plk-border);
}
.plk-stake-label {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--plk-muted);
  flex-shrink: 0;
}
.plk-stakes {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
}
.plk-stakes::-webkit-scrollbar { display: none; }
.plk-stake-btn {
  min-width: 40px;
  height: 32px;
  padding: 0 9px;
  border-radius: 10px;
  border: 1px solid var(--plk-border-strong);
  background: rgba(255, 255, 255, 0.045);
  color: #dce4f2;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
  transition: transform 0.14s ease, border-color 0.18s ease, background 0.18s ease, color 0.18s ease, opacity 0.18s ease;
}
.plk-stake-two {
  height: auto;
  min-height: 32px;
  padding: 4px 8px;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  line-height: 1.05;
}
.plk-stake-hint {
  font-size: 8.5px;
  font-weight: 600;
  opacity: 0.7;
  white-space: nowrap;
}
.plk-stake-btn:active:not(:disabled) {
  transform: scale(0.95);
}
.plk-stake-active {
  border-color: var(--plk-cyan);
  background: rgba(0, 229, 255, 0.14);
  color: var(--plk-cyan);
  box-shadow: 0 0 0 1px rgba(0, 229, 255, 0.25);
}
.plk-stake-btn:disabled {
  opacity: 0.38;
  cursor: not-allowed;
}

.plk-drop-btn {
  width: 100%;
  height: 48px;
  border-radius: 15px;
  border: 1px solid rgba(184, 255, 44, 0.85);
  background: linear-gradient(135deg, #c6ff47, #98e619);
  color: #07090d;
  font-family: 'Space Grotesk', 'Inter', sans-serif;
  font-size: 15px;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  cursor: pointer;
  box-shadow: 0 6px 20px rgba(184, 255, 44, 0.24);
  transition: transform 0.12s ease, opacity 0.18s ease, box-shadow 0.18s ease;
}
.plk-drop-btn:hover:not(:disabled) {
  box-shadow: 0 8px 24px rgba(184, 255, 44, 0.36);
}
.plk-drop-btn:active:not(:disabled) {
  transform: scale(0.98);
}
.plk-drop-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
  box-shadow: none;
}

@media (prefers-reduced-motion: reduce) {
  .plk-slot,
  .plk-nearmiss,
  .plk-banner,
  .plk-drop-btn,
  .plk-stake-btn,
  .plk-air-dot {
    transition: none !important;
  }
}
`;
  document.head.appendChild(style);
}

// ============================================================================
// 3. CANVAS PEGBOARD & MULTI-BALL ENGINE (60FPS, ZERO RNG)
// ============================================================================

function createBoardEngine(canvas, getSlotRects, isReducedMotion, onActiveCountChange, onPeg) {
  let ctx = null;
  try { ctx = canvas.getContext ? canvas.getContext('2d') : null; } catch { ctx = null; }
  let dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  let cssW = 360;
  let cssH = 286;

  // Derived board geometry
  let centerX = 180;
  let dx = 26;
  let dy = 20;
  let topPegY = 28;
  let pegR = 3.1;
  let ballR = 5.4;

  // Active balls, peg impact ripples, slot shockwaves
  let activeBalls = [];
  let pegImpacts = new Map(); // "r:k" -> { t: 0..1, color }
  let slotWaves = [];         // { x, y, t, rgb, strength }
  // Glow trails (looks only): every peg a ball touches stays lit a moment in the ball's colour,
  // and a thin line of light joins them, so the path it took glows behind it and fades.
  const LIT_MS = 1500;
  let litTrails = [];          // { rgb, pts: [{ x, y, at }], done }
  let pegLit = new Map();      // "r:k" -> { at, rgb }
  const glowSprites = new Map();
  function glowFor(rgb) {
    if (glowSprites.has(rgb)) return glowSprites.get(rgb);
    let c = null;
    try {
      c = document.createElement('canvas');
      c.width = c.height = 48;
      const g = c.getContext ? c.getContext('2d') : null;
      if (g) {
        const grd = g.createRadialGradient(24, 24, 0, 24, 24, 24);
        grd.addColorStop(0, `rgba(${rgb}, 0.9)`);
        grd.addColorStop(0.35, `rgba(${rgb}, 0.35)`);
        grd.addColorStop(1, `rgba(${rgb}, 0)`);
        g.fillStyle = grd;
        g.fillRect(0, 0, 48, 48);
      } else c = null;
    } catch { c = null; }
    glowSprites.set(rgb, c);
    return c;
  }
  function markLit(ball, row, k, now) {
    if (!ball.lit) return;
    const { x, y } = pegPos(row, k);
    ball.lit.pts.push({ x, y, at: now });
    pegLit.set(`${row}:${k}`, { at: now, rgb: ball.lit.rgb });
  }
  let nextBallId = 0;
  let rafId = null;
  let lastTs = 0;

  // Deterministic palette for up to 3 simultaneous balls so each is distinct
  const BALL_THEMES = [
    { core: '#ffffff', mid: '#d8ff8a', edge: '#8be000', trail: '184, 255, 44' },
    { core: '#ffffff', mid: '#9df4ff', edge: '#00b8e6', trail: '0, 229, 255' },
    { core: '#ffffff', mid: '#ffe49e', edge: '#ff9d2e', trail: '255, 209, 102' },
  ];

  function computeGeometry() {
    const canvasRect = canvas.getBoundingClientRect();
    const slotRects = getSlotRects();

    if (slotRects.length === SLOT_COUNT && canvasRect.width > 0 && slotRects[0].width > 0) {
      const firstCenter = (slotRects[0].left + slotRects[0].width / 2) - canvasRect.left;
      const lastCenter = (slotRects[SLOT_COUNT - 1].left + slotRects[SLOT_COUNT - 1].width / 2) - canvasRect.left;
      dx = (lastCenter - firstCenter) / (SLOT_COUNT - 1);
      centerX = (firstCenter + lastCenter) / 2;
    } else {
      const padX = 5;
      const usableW = cssW - padX * 2;
      dx = usableW / SLOT_COUNT;
      centerX = cssW / 2;
    }

    topPegY = Math.max(24, cssH * 0.095);
    const bottomPegY = cssH - 22;
    dy = (bottomPegY - topPegY) / (ROWS - 1);
    pegR = Math.max(2.6, Math.min(3.7, dx * 0.125));
    ballR = Math.max(4.6, Math.min(6.4, dx * 0.215));
  }

  function pegPos(row, k) {
    // Row `row` (0..11) has `row + 3` pegs (k = 0 .. row + 2), centered around centerX.
    const x = centerX + (k - (row + 2) / 2) * dx;
    const y = topPegY + row * dy;
    return { x, y };
  }

  function slotX(slot) {
    return centerX + (slot - 6) * dx;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width || 360));
    const h = Math.max(190, Math.round(rect.height || 286));
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      cssW = w;
      cssH = h;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    computeGeometry();
    draw();
  }

  function triggerPegImpact(row, k, trailRgb) {
    pegImpacts.set(`${row}:${k}`, { t: 0, rgb: trailRgb });
    if (typeof onPeg === 'function') {
      try { onPeg(row, k); } catch { /* a sound must never stop the ball */ }
    }
  }

  function triggerSlotWave(slot, kind) {
    if (slot < 0 || slot >= SLOT_COUNT) return;
    if (kind === 'low') return;
    const tier = SLOT_TIERS[slot];
    const rgb = SLOT_GLOW_RGB[tier] || '0, 229, 255';
    const strength = kind === 'big' ? 1.0 : kind === 'win' ? 0.65 : 0.25;
    slotWaves.push({
      x: slotX(slot),
      y: cssH - 2,
      t: 0,
      rgb,
      strength,
    });
    ensureLoop();
  }

  function draw() {
    if (!ctx) return; // no canvas (tests): the balls still keep time and land
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // --- Subtle dispenser nozzle at top center ---
    ctx.beginPath();
    const nx = centerX - 15;
    const ny = 2;
    const nw = 30;
    const nh = 8;
    const nr = 4;
    ctx.moveTo(nx + nr, ny);
    ctx.lineTo(nx + nw - nr, ny);
    ctx.quadraticCurveTo(nx + nw, ny, nx + nw, ny + nr);
    ctx.lineTo(nx + nw, ny + nh - nr);
    ctx.quadraticCurveTo(nx + nw, ny + nh, nx + nw - nr, ny + nh);
    ctx.lineTo(nx + nr, ny + nh);
    ctx.quadraticCurveTo(nx, ny + nh, nx, ny + nh - nr);
    ctx.lineTo(nx, ny + nr);
    ctx.quadraticCurveTo(nx, ny, nx + nr, ny);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // --- Faint vertical entry guide ---
    const guideGrad = ctx.createLinearGradient(centerX, 10, centerX, topPegY - 4);
    guideGrad.addColorStop(0, 'rgba(0, 229, 255, 0.35)');
    guideGrad.addColorStop(1, 'rgba(0, 229, 255, 0)');
    ctx.beginPath();
    ctx.moveTo(centerX, 10);
    ctx.lineTo(centerX, topPegY - 4);
    ctx.strokeStyle = guideGrad;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // --- Subtle slot divider fins along the bottom edge ---
    const finTop = cssH - 12;
    for (let s = 0; s <= SLOT_COUNT; s++) {
      const fx = centerX + (s - 6.5) * dx;
      ctx.beginPath();
      ctx.moveTo(fx, finTop);
      ctx.lineTo(fx, cssH);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // --- Slot shockwave bursts (from flashSlot) ---
    for (const w of slotWaves) {
      const p = w.t;
      const radius = (10 + p * 46) * (0.6 + w.strength * 0.55);
      const alpha = (1 - p) * 0.55 * w.strength;
      ctx.beginPath();
      ctx.arc(w.x, w.y, radius, Math.PI, Math.PI * 2);
      ctx.strokeStyle = `rgba(${w.rgb}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.6 * w.strength * (1 - p * 0.5);
      ctx.stroke();

      const glow = ctx.createRadialGradient(w.x, w.y, 1, w.x, w.y, radius * 0.9);
      glow.addColorStop(0, `rgba(${w.rgb}, ${(alpha * 0.55).toFixed(3)})`);
      glow.addColorStop(1, `rgba(${w.rgb}, 0)`);
      ctx.beginPath();
      ctx.arc(w.x, w.y, radius * 0.9, Math.PI, Math.PI * 2);
      ctx.fillStyle = glow;
      ctx.fill();
    }

    // --- Glow trails under the pegs ---
    const nowT = performance.now();
    if (litTrails.length) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const tr of litTrails) {
        const sp = glowFor(tr.rgb);
        for (let i = 0; i < tr.pts.length; i++) {
          const p = tr.pts[i];
          const f = 1 - (nowT - p.at) / LIT_MS;
          if (f <= 0) continue;
          const a = f * f;
          if (i > 0) {
            const q = tr.pts[i - 1];
            ctx.beginPath();
            ctx.moveTo(q.x, q.y);
            ctx.lineTo(p.x, p.y);
            ctx.strokeStyle = `rgba(${tr.rgb}, ${(0.3 * a).toFixed(3)})`;
            ctx.lineWidth = 1.2 + 1.4 * a;
            ctx.stroke();
          }
          if (sp) {
            const g = pegR * (3 + 2.4 * a);
            ctx.globalAlpha = 0.75 * a;
            ctx.drawImage(sp, p.x - g, p.y - g, g * 2, g * 2);
            ctx.globalAlpha = 1;
          }
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // --- 12 Rows of Pegs ---
    for (let r = 0; r < ROWS; r++) {
      const count = r + 3;
      for (let k = 0; k < count; k++) {
        const { x, y } = pegPos(r, k);
        const key = `${r}:${k}`;
        const imp = pegImpacts.get(key);

        if (imp) {
          const haloR = pegR + 2 + imp.t * 10;
          const haloAlpha = (1 - imp.t) * 0.65;
          ctx.beginPath();
          ctx.arc(x, y, haloR, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${imp.rgb}, ${haloAlpha.toFixed(3)})`;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }

        // Peg drop shadow
        ctx.beginPath();
        ctx.arc(x, y + 1.2, pegR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
        ctx.fill();

        // Peg body
        const isEdge = k === 0 || k === count - 1;
        ctx.beginPath();
        ctx.arc(x, y, pegR, 0, Math.PI * 2);
        if (imp) {
          ctx.fillStyle = `rgba(${imp.rgb}, 0.95)`;
        } else if (isEdge) {
          ctx.fillStyle = '#5c708f';
        } else {
          ctx.fillStyle = '#cfdcf0';
        }
        ctx.fill();

        // A peg a ball touched keeps a tint of its colour while the trail fades
        const lp = imp ? null : pegLit.get(key);
        if (lp) {
          const f = 1 - (nowT - lp.at) / LIT_MS;
          if (f > 0) {
            ctx.beginPath();
            ctx.arc(x, y, pegR, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${lp.rgb}, ${(0.7 * f * f).toFixed(3)})`;
            ctx.fill();
          }
        }

        // Specular pinpoint on peg
        ctx.beginPath();
        ctx.arc(x - pegR * 0.28, y - pegR * 0.28, pegR * 0.34, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.fill();
      }
    }

    // --- Active Balls & Trails ---
    for (const ball of activeBalls) {
      const theme = ball.theme;

      if (ball.trail.length > 1) {
        for (let i = 0; i < ball.trail.length; i++) {
          const pt = ball.trail[i];
          const frac = (i + 1) / ball.trail.length;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, ballR * (0.35 + frac * 0.52), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${theme.trail}, ${(frac * 0.24).toFixed(3)})`;
          ctx.fill();
        }
      }

      // Soft outer aura
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ballR * 1.55, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${theme.trail}, 0.16)`;
      ctx.fill();

      // 3D shaded orb
      const grad = ctx.createRadialGradient(
        ball.x - ballR * 0.32,
        ball.y - ballR * 0.35,
        ballR * 0.12,
        ball.x,
        ball.y,
        ballR
      );
      grad.addColorStop(0, theme.core);
      grad.addColorStop(0.55, theme.mid);
      grad.addColorStop(1, theme.edge);
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ballR, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }

    ctx.restore();
  }

  function stepAnimation(now) {
    rafId = null;
    const dt = lastTs ? Math.min((now - lastTs) / 1000, 0.05) : 0.016;
    lastTs = now;

    // Advance peg impacts
    for (const [key, imp] of pegImpacts.entries()) {
      imp.t += dt / 0.32;
      if (imp.t >= 1) pegImpacts.delete(key);
    }

    // Let glow trails fade out
    for (const [key, lp] of pegLit.entries()) {
      if (now - lp.at >= LIT_MS) pegLit.delete(key);
    }
    litTrails = litTrails.filter((tr) => !tr.done || tr.pts.some((p) => now - p.at < LIT_MS));

    // Advance slot shockwaves
    for (let i = slotWaves.length - 1; i >= 0; i--) {
      slotWaves[i].t += dt / 0.48;
      if (slotWaves[i].t >= 1) slotWaves.splice(i, 1);
    }

    // Advance active balls
    const finished = [];
    const clearanceY = (pegR + ballR) * 0.88;

    for (let i = activeBalls.length - 1; i >= 0; i--) {
      const b = activeBalls[i];
      const elapsed = Math.max(0, now - b.startTime); // a frame can be stamped just before the drop

      if (b.reduced) {
        const u = Math.min(1, elapsed / b.totalDur);
        const exactRow = u * ROWS;
        const idx = Math.min(ROWS - 1, Math.floor(exactRow));
        const frac = exactRow - idx;
        const p0 = b.waypoints[idx];
        const p1 = b.waypoints[idx + 1];
        b.x = p0.x + (p1.x - p0.x) * frac;
        b.y = p0.y + (p1.y - p0.y) * frac;

        if (u >= 1) {
          activeBalls.splice(i, 1);
          finished.push(b);
        }
        continue;
      }

      if (elapsed < b.entryDur) {
        // Initial drop from top dispenser onto row-0 center peg
        const u = Math.max(0, elapsed / b.entryDur);
        const p0 = b.waypoints[0];
        const entryY = 8;
        b.x = p0.x;
        b.y = entryY + (p0.y - clearanceY - entryY) * (u * u);
      } else {
        const bounceTime = elapsed - b.entryDur;
        const totalBounceTime = b.hopCum[ROWS];
        if (bounceTime >= totalBounceTime) {
          // Ball landed cleanly in target slot
          const lastWp = b.waypoints[ROWS];
          b.x = lastWp.x;
          b.y = lastWp.y;
          activeBalls.splice(i, 1);
          finished.push(b);
          if (b.lit) {
            b.lit.pts.push({ x: lastWp.x, y: lastWp.y, at: now });
            b.lit.done = true;
          }
          continue;
        }

        // Find current hop segment (0 .. 11)
        let hop = b.lastHop;
        while (hop < ROWS - 1 && bounceTime >= b.hopCum[hop + 1]) {
          hop += 1;
        }
        if (hop > b.lastHop) {
          // Trigger peg impact on every newly reached peg
          for (let h = b.lastHop + 1; h <= hop; h++) {
            triggerPegImpact(h, b.pegCols[h], b.theme.trail);
            markLit(b, h, b.pegCols[h], now);
          }
          b.lastHop = hop;
        } else if (!b.hitFirstPeg) {
          b.hitFirstPeg = true;
          triggerPegImpact(0, b.pegCols[0], b.theme.trail);
          markLit(b, 0, b.pegCols[0], now);
        }

        const hopStart = b.hopCum[hop];
        const hopDur = b.hopDurs[hop];
        const u = Math.min(1, Math.max(0, (bounceTime - hopStart) / hopDur));

        const p0 = b.waypoints[hop];
        const p1 = b.waypoints[hop + 1];
        const y0 = p0.y - clearanceY;
        const y1 = hop === ROWS - 1 ? p1.y : (p1.y - clearanceY);
        const segDy = y1 - y0;

        // Deterministic natural hop arc: upward pop off peg + constant gravity fall
        const hopPop = b.hopPops[hop];
        const v0 = -hopPop * segDy;
        b.y = y0 + v0 * u + (segDy - v0) * u * u;

        // Smooth horizontal impulse with subtle deterministic curve
        const horizEase = 1 - Math.pow(1 - u, 1.32);
        const arcKick = b.hopKicks[hop] * Math.sin(Math.PI * u);
        b.x = p0.x + (p1.x - p0.x) * horizEase + arcKick;
      }

      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 8) b.trail.shift();
    }

    draw();

    if (finished.length) {
      onActiveCountChange(activeBalls.length);
      for (const b of finished) {
        b.resolve({ slot: b.slot });
      }
    }

    if (activeBalls.length > 0 || pegImpacts.size > 0 || slotWaves.length > 0 || litTrails.length > 0) {
      rafId = requestAnimationFrame(stepAnimation);
    } else {
      lastTs = 0;
    }
  }

  function ensureLoop() {
    if (rafId === null) {
      lastTs = 0;
      rafId = requestAnimationFrame(stepAnimation);
    }
  }

  function dropBall(path) {
    if (!Array.isArray(path) || path.length !== ROWS) {
      return Promise.reject(new Error(`dropBall(path) requires an array of ${ROWS} values (0 or 1).`));
    }
    const cleanPath = [];
    for (let i = 0; i < ROWS; i++) {
      const v = path[i];
      if (v !== 0 && v !== 1) {
        return Promise.reject(new Error(`Invalid step at row ${i}: "${v}". Expected 0 (left) or 1 (right).`));
      }
      cleanPath.push(v);
    }

    computeGeometry();

    const id = nextBallId++;
    const theme = BALL_THEMES[id % BALL_THEMES.length];
    const reduced = isReducedMotion();

    // Precompute exact peg column & waypoint coordinates for rows 0..11 + final slot
    let rights = 0;
    const pegCols = [];
    const waypoints = [];
    for (let r = 0; r < ROWS; r++) {
      const pegK = rights + 1; // exact peg index in row r (which has r + 3 pegs)
      pegCols.push(pegK);
      waypoints.push(pegPos(r, pegK));
      rights += cleanPath[r];
    }
    const finalSlot = rights; // exact sum of path (0..12)
    waypoints.push({ x: slotX(finalSlot), y: cssH - 3 });

    // Deterministic hop timings & micro-physics variations (fully deterministic, zero RNG)
    const hopDurs = [];
    const hopCum = [0];
    const hopPops = [];
    const hopKicks = [];

    for (let r = 0; r < ROWS; r++) {
      const seed = (id * 17 + r * 11 + finalSlot * 5 + cleanPath[r] * 3) % 7;
      // Slightly snappy hops (~132..152ms each; ~1.8s full 12-row drop)
      const dur = r === ROWS - 1 ? 155 : (132 + seed * 3);
      hopDurs.push(dur);
      hopCum.push(hopCum[r] + dur);

      // Upward bounce pop factor (0.36..0.54)
      hopPops.push(0.36 + (seed / 6) * 0.18);

      // Gentle directional kick matching bounce side (keeps motion organic while landing exact)
      const dirSign = cleanPath[r] === 1 ? 1 : -1;
      const sameAsPrev = r > 0 && cleanPath[r] === cleanPath[r - 1];
      hopKicks.push(dirSign * (sameAsPrev ? 1.4 : 2.3) * (0.75 + (seed % 3) * 0.15));
    }

    return new Promise((resolve) => {
      const ball = {
        id,
        slot: finalSlot,
        theme,
        reduced,
        pegCols,
        waypoints,
        entryDur: 120,
        hopDurs,
        hopCum,
        hopPops,
        hopKicks,
        totalDur: 240,
        startTime: performance.now(),
        lastHop: 0,
        hitFirstPeg: false,
        x: waypoints[0].x,
        y: 8,
        trail: [],
        lit: reduced ? null : { rgb: theme.trail, pts: [], done: false },
        resolve,
      };
      if (ball.lit) litTrails.push(ball.lit);

      activeBalls.push(ball);
      onActiveCountChange(activeBalls.length);
      ensureLoop();
    });
  }

  function reset() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    const cancelled = activeBalls;
    activeBalls = [];
    pegImpacts.clear();
    slotWaves = [];
    litTrails = [];
    pegLit.clear();
    lastTs = 0;
    onActiveCountChange(0);
    for (const b of cancelled) {
      b.resolve({ slot: b.slot });
    }
    draw();
  }

  function destroy() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    activeBalls = [];
    pegImpacts.clear();
    slotWaves = [];
    litTrails = [];
    pegLit.clear();
  }

  return {
    resize,
    draw,
    dropBall,
    triggerSlotWave,
    reset,
    destroy,
  };
}

// ============================================================================
// 4. PUBLIC MOUNT API
// ============================================================================

export function mount(container, handlers = {}, options = {}) {
  if (!container) {
    throw new Error('plinko.mount(container, handlers) requires a valid DOM container element.');
  }

  injectStyles();

  const currency = options && options.currency !== undefined ? options.currency : 'T';
  let stakes = Array.isArray(options.stakes) && options.stakes.length ? [...options.stakes] : [...DEFAULT_STAKES];
  let currentStake = stakes.includes(options.initialStake) ? options.initialStake : stakes[0];
  let balance = 0;

  const actionState = {
    drop: true,
    stake: true,
  };

  let slotTimers = new Map();
  let nearMissTimer = null;
  let teaseTimer = null;

  const mqlReduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reducedMotionOverride = null;
  const isReducedMotion = () => (
    reducedMotionOverride !== null ? reducedMotionOverride : Boolean(mqlReduced && mqlReduced.matches)
  );

  // --- Build DOM ---
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'plk-root';

  const slotsHtml = PLINKO_MULTIPLIERS.map((mult, idx) => {
    const tier = SLOT_TIERS[idx];
    return `
      <div class="plk-slot plk-tier-${tier} plk-mono" data-slot="${idx}" aria-label="Slot ${idx}, ${mult}x">
        <span class="plk-slot-num">${formatMultLabel(mult)}</span>
        <span class="plk-slot-x">x</span>
      </div>`;
  }).join('');

  root.innerHTML = `
    <div class="plk-hud">
      <div class="plk-stat">
        <span class="plk-stat-label">Balance</span>
        <span class="plk-stat-val plk-val-balance plk-mono" data-el="balance">0 ${currency}</span>
      </div>
      <div class="plk-air-pill plk-display" data-el="air-pill" aria-label="Balls in flight">
        <span>In Air</span>
        <span class="plk-air-dots" data-el="air-dots">
          <span class="plk-air-dot"></span>
          <span class="plk-air-dot"></span>
          <span class="plk-air-dot"></span>
        </span>
      </div>
      <div class="plk-stat plk-stat-right">
        <span class="plk-stat-label">Stake</span>
        <span class="plk-stat-val plk-val-stake plk-mono" data-el="stake">${formatAmount(currentStake, currency)}</span>
      </div>
    </div>

    <div class="plk-history" data-el="history" aria-label="Recent multipliers">
      <span class="plk-history-label">Recent</span>
      <span class="plk-history-empty">No drops yet</span>
    </div>

    <div class="plk-board-card">
      <div class="plk-board-head">
        <span class="plk-board-title plk-display">
          <span class="plk-board-dot"></span>
          <span>Plinko</span>
        </span>
        <span class="plk-board-meta plk-mono">12 ROWS · 16x MAX</span>
      </div>

      <div class="plk-stage">
        <div class="plk-canvas-wrap">
          <canvas class="plk-canvas" data-el="canvas" aria-label="12-row Plinko pegboard"></canvas>
        </div>
        <div class="plk-nearmiss plk-display" data-el="nearmiss" role="status"></div>
        <div class="plk-slots" data-el="slots">${slotsHtml}</div>
      </div>

      <div class="plk-banner" data-el="banner" data-tone="neutral" role="status" aria-live="polite">
        <span class="plk-banner-main" data-el="banner-main">Ready to drop</span>
        <span class="plk-banner-sub plk-mono" data-el="banner-sub">12 Rows</span>
      </div>
    </div>

    <div class="plk-controls">
      <div class="plk-stake-bar">
        <span class="plk-stake-label">Stake</span>
        <div class="plk-stakes" data-el="stakes" role="radiogroup" aria-label="Stake amounts"></div>
      </div>
      <button type="button" class="plk-drop-btn" data-el="btn-drop">Drop Ball</button>
    </div>
  `;

  container.appendChild(root);

  const q = (sel) => root.querySelector(`[data-el="${sel}"]`);
  const elBalance = q('balance');
  const elStake = q('stake');
  const elAirPill = q('air-pill');
  const elAirDots = Array.from(q('air-dots').querySelectorAll('.plk-air-dot'));
  const elHistory = q('history');
  const elCanvas = q('canvas');
  const elNearMiss = q('nearmiss');
  const elBanner = q('banner');
  const elBannerMain = q('banner-main');
  const elBannerSub = q('banner-sub');
  const elStakes = q('stakes');
  const btnDrop = q('btn-drop');
  const slotEls = Array.from(root.querySelectorAll('.plk-slot'));

  function updateAirIndicator(count) {
    elAirPill.classList.toggle('plk-air-pill-live', count > 0);
    elAirDots.forEach((dot, idx) => {
      dot.classList.toggle('plk-air-dot-on', idx < count);
    });
  }

  const board = createBoardEngine(
    elCanvas,
    () => slotEls.map((el) => el.getBoundingClientRect()),
    isReducedMotion,
    updateAirIndicator,
    options.onPeg
  );
  let stakeMax = Infinity;
  const stakeHint = typeof options.stakeHint === 'function' ? options.stakeHint : null;

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => board.resize());
    resizeObserver.observe(elCanvas.parentElement);
  }

  function renderStakes() {
    elStakes.innerHTML = '';
    stakes.forEach((val) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `plk-stake-btn plk-mono${Number(val) === Number(currentStake) ? ' plk-stake-active' : ''}`;
      btn.dataset.stake = String(val);
      btn.textContent = formatShort(val);
      const hint = stakeHint ? String(stakeHint(val) || '') : '';
      if (hint) {
        const sub = document.createElement('span');
        sub.className = 'plk-stake-hint';
        sub.textContent = hint;
        btn.appendChild(sub);
        btn.classList.add('plk-stake-two');
      }
      btn.disabled = !actionState.stake || Number(val) > stakeMax;
      btn.setAttribute('aria-label', `Set stake to ${val} ${currency}`);
      btn.setAttribute('aria-checked', String(Number(val) === Number(currentStake)));
      btn.addEventListener('click', () => {
        if (!actionState.stake) return;
        if (typeof handlers.onStake === 'function') {
          handlers.onStake(val);
        }
      });
      elStakes.appendChild(btn);
    });
  }

  function syncActionButtons() {
    btnDrop.disabled = !actionState.drop;
    elStakes.querySelectorAll('.plk-stake-btn').forEach((b) => {
      b.disabled = !actionState.stake || Number(b.dataset.stake) > stakeMax;
    });
  }

  function setBanner(mainText, subText = '', tone = 'neutral') {
    elBanner.dataset.tone = tone;
    elBannerMain.textContent = mainText;
    elBannerSub.textContent = subText;
  }

  function clearSlotTimers() {
    for (const id of slotTimers.values()) clearTimeout(id);
    slotTimers.clear();
    if (nearMissTimer !== null) {
      clearTimeout(nearMissTimer);
      nearMissTimer = null;
    }
    if (teaseTimer !== null) {
      clearTimeout(teaseTimer);
      teaseTimer = null;
    }
  }

  function clearAllSlotFlashes() {
    slotEls.forEach((el) => {
      el.classList.remove(
        'plk-slot-flash-big',
        'plk-slot-flash-win',
        'plk-slot-flash-ldw',
        'plk-slot-flash-low',
        'plk-slot-tease'
      );
    });
    elNearMiss.classList.remove('plk-nearmiss-show', 'plk-nearmiss-left', 'plk-nearmiss-right');
  }

  // --- Wire Events ---
  btnDrop.addEventListener('click', () => {
    if (btnDrop.disabled) return;
    if (typeof handlers.onDrop === 'function') handlers.onDrop();
  });

  renderStakes();
  syncActionButtons();
  // Defer initial measurement one frame so slot grid layout is settled
  requestAnimationFrame(() => board.resize());

  // ============================================================================
  // 5. RETURNED MODULE API
  // ============================================================================

  const api = {
    /**
     * Animates a ball following the exact 12-step path (0 = left, 1 = right),
     * landing in slot = sum(path) (0..12). Multiple drops can run concurrently.
     */
    dropBall(path) {
      return board.dropBall(path);
    },

    /**
     * Pulses the landed slot based on outcome severity:
     * 'big' (3x+), 'win' (>1x), 'ldw' (< stake), 'low' (0.3x).
     */
    flashSlot(slot, kind = 'win') {
      const idx = Number(slot);
      if (!Number.isInteger(idx) || idx < 0 || idx >= SLOT_COUNT) return;
      const el = slotEls[idx];
      if (!el) return;

      const safeKind = kind === 'big' || kind === 'win' || kind === 'ldw' || kind === 'low' ? kind : 'win';
      const prevTimer = slotTimers.get(idx);
      if (prevTimer) clearTimeout(prevTimer);

      el.classList.remove(
        'plk-slot-flash-big',
        'plk-slot-flash-win',
        'plk-slot-flash-ldw',
        'plk-slot-flash-low'
      );
      // Force reflow so rapid consecutive hits on the same slot re-trigger
      void el.offsetWidth;
      el.classList.add(`plk-slot-flash-${safeKind}`);

      if (!isReducedMotion()) {
        board.triggerSlotWave(idx, safeKind);
      }

      const holdMs = safeKind === 'big' ? 760 : safeKind === 'win' ? 520 : safeKind === 'ldw' ? 320 : 180;
      const tId = setTimeout(() => {
        el.classList.remove(`plk-slot-flash-${safeKind}`);
        slotTimers.delete(idx);
      }, holdMs);
      slotTimers.set(idx, tId);
    },

    /**
     * Small "So close" cue for slot 1 or 11, right beside the 16x edge slots.
     */
    showNearMiss(slot) {
      const idx = Number(slot);
      if (idx !== 1 && idx !== 11) return;

      if (nearMissTimer !== null) clearTimeout(nearMissTimer);
      if (teaseTimer !== null) clearTimeout(teaseTimer);

      slotEls[0].classList.remove('plk-slot-tease');
      slotEls[12].classList.remove('plk-slot-tease');

      elNearMiss.classList.remove('plk-nearmiss-show', 'plk-nearmiss-left', 'plk-nearmiss-right');
      if (idx === 1) {
        elNearMiss.textContent = '◀ So close to 16x';
        elNearMiss.classList.add('plk-nearmiss-left');
        slotEls[0].classList.add('plk-slot-tease');
      } else {
        elNearMiss.textContent = 'So close to 16x ▶';
        elNearMiss.classList.add('plk-nearmiss-right');
        slotEls[12].classList.add('plk-slot-tease');
      }

      void elNearMiss.offsetWidth;
      elNearMiss.classList.add('plk-nearmiss-show');

      teaseTimer = setTimeout(() => {
        slotEls[0].classList.remove('plk-slot-tease');
        slotEls[12].classList.remove('plk-slot-tease');
        teaseTimer = null;
      }, 950);

      nearMissTimer = setTimeout(() => {
        elNearMiss.classList.remove('plk-nearmiss-show');
        nearMissTimer = null;
      }, 1750);
    },

    setStake(amount) {
      currentStake = Number(amount) || 0;
      elStake.textContent = formatAmount(currentStake, currency);
      renderStakes();
    },

    setStakes(list) {
      if (Array.isArray(list) && list.length) {
        stakes = list.map(Number).filter((n) => n > 0);
        renderStakes();
      }
    },

    setBalance(amount) {
      balance = Number(amount) || 0;
      elBalance.textContent = formatAmount(balance, currency);
    },

    /** Stakes above this are greyed out (the most the wallet allows). */
    setStakeMax(max) {
      stakeMax = Number.isFinite(Number(max)) ? Number(max) : Infinity;
      syncActionButtons();
    },

    setActions(actions) {
      if (actions && typeof actions === 'object') {
        if ('drop' in actions) actionState.drop = Boolean(actions.drop);
        if ('stake' in actions) actionState.stake = Boolean(actions.stake);
      }
      syncActionButtons();
    },

    showWin(amount, detail) {
      const amtText = formatAmount(amount, currency);
      setBanner(`Won +${amtText}`, detail ? String(detail) : '', 'win');
    },

    showLoss(detail) {
      setBanner('Not this drop.', detail ? String(detail) : '', 'loss');
    },

    showMessage(text, tone = 'info') {
      const allowed = tone === 'info' || tone === 'warn' || tone === 'win' || tone === 'loss' ? tone : 'info';
      setBanner(String(text || ''), '', allowed);
    },

    setHistory(results = []) {
      elHistory.innerHTML = '<span class="plk-history-label">Recent</span>';
      const items = Array.isArray(results)
        ? results.map(normalizeHistoryItem).filter(Boolean)
        : [];

      if (!items.length) {
        const empty = document.createElement('span');
        empty.className = 'plk-history-empty';
        empty.textContent = 'No drops yet';
        elHistory.appendChild(empty);
        return;
      }

      items.slice(0, 14).forEach((item, idx) => {
        const pill = document.createElement('span');
        pill.className = `plk-hist-pill plk-mono plk-tier-${item.tier}${idx === 0 ? ' plk-hist-latest' : ''}`;
        pill.textContent = `${formatMultLabel(item.mult)}x`;
        elHistory.appendChild(pill);
      });
    },

    reset() {
      clearSlotTimers();
      clearAllSlotFlashes();
      board.reset();
      setBanner('Ready to drop', '12 Rows', 'neutral');
    },

    setReducedMotion(flag) {
      reducedMotionOverride = flag === null ? null : Boolean(flag);
    },

    destroy() {
      clearSlotTimers();
      if (resizeObserver) resizeObserver.disconnect();
      board.destroy();
      container.innerHTML = '';
    },
  };

  return api;
}
