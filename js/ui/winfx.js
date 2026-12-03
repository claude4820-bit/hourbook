/**
 * Hourbook win effects: a full-screen overlay for big wins and the Vault jackpot.
 * Designed with Gemini. Looks only: it shows the numbers js/ui/wins.js hands it and never
 * picks a result, a payout or a tier of its own beyond the multiplier it is given.
 *
 * It sits above the page with pointer-events: none, so it never blocks a tap. No network,
 * no saving, no imports. Randomness only scatters confetti, never a number on screen.
 *
 * Hourbook changes: it runs with no canvas (tests), the count-up can't run backwards on an
 * early frame, and celebrate() takes a prefix and suffix so a payout can read "160 T back".
 *
 * Every CSS class is prefixed with "wfx-".
 */

const STYLE_ID = 'wfx-styles-v1';

// ============================================================================
// 1. PURE FORMATTING HELPERS (EXACT PASSED NUMBERS ONLY)
// ============================================================================

function getDecimalPlaces(num) {
  const s = String(num);
  if (s.includes('e') || s.includes('E')) {
    const fixed = Number(num).toFixed(4).replace(/0+$/, '');
    const parts = fixed.split('.');
    return parts[1] ? parts[1].length : 0;
  }
  const dot = s.indexOf('.');
  return dot === -1 ? 0 : s.length - dot - 1;
}

function formatExactAmount(value, decimals) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0 T';
  const d = Math.max(0, Math.min(6, decimals));
  const formatted = d === 0
    ? Math.round(num).toLocaleString('en-US')
    : num.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  return `${formatted} T`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function resolveTier(mult) {
  const m = Number(mult);
  if (!Number.isFinite(m) || m < 1) return 'ldw';
  if (m < 3) return 'small';
  if (m < 10) return 'medium';
  if (m < 50) return 'big';
  return 'huge';
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

// ============================================================================
// 2. VECTOR SVG EMBLEMS (EMOJI-FREE)
// ============================================================================

const COIN_SVG = `
  <svg class="wfx-icon" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="13" fill="#111a26" stroke="#b8ff2c" stroke-width="2.2"/>
    <circle cx="16" cy="16" r="8.5" fill="none" stroke="rgba(0,229,255,0.55)" stroke-width="1.3" stroke-dasharray="2.5 2"/>
    <text x="16" y="16.5" text-anchor="middle" dominant-baseline="central" fill="#b8ff2c" font-family="Space Grotesk, sans-serif" font-weight="800" font-size="12">T</text>
  </svg>
`;

const VAULT_SVG = `
  <svg class="wfx-jp-icon" viewBox="0 0 64 64" aria-hidden="true">
    <rect x="8" y="8" width="48" height="48" rx="12" fill="#131a28" stroke="#ffd166" stroke-width="2.6"/>
    <circle cx="32" cy="32" r="16" fill="#090d16" stroke="#b8ff2c" stroke-width="2.2"/>
    <circle cx="32" cy="32" r="4.5" fill="#ffd166"/>
    <line x1="32" y1="17" x2="32" y2="26.5" stroke="#ffd166" stroke-width="2.8" stroke-linecap="round"/>
    <line x1="32" y1="37.5" x2="32" y2="47" stroke="#ffd166" stroke-width="2.8" stroke-linecap="round"/>
    <line x1="17" y1="32" x2="26.5" y2="32" stroke="#ffd166" stroke-width="2.8" stroke-linecap="round"/>
    <line x1="37.5" y1="32" x2="47" y2="32" stroke="#ffd166" stroke-width="2.8" stroke-linecap="round"/>
  </svg>
`;

const STREAK_SVG = `
  <svg class="wfx-streak-icon" viewBox="0 0 20 20" aria-hidden="true">
    <polygon points="11.5,1.5 4.2,11 9.5,11 8.5,18.5 15.8,9 10.5,9" fill="#b8ff2c" stroke="#00e5ff" stroke-width="1" stroke-linejoin="round"/>
  </svg>
`;

// ============================================================================
// 3. SCOPED STYLES (EVERY CLASS PREFIXED WITH "wfx-")
// ============================================================================

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.wfx-overlay {
  --wfx-bg: #07090d;
  --wfx-glass: rgba(14, 19, 30, 0.9);
  --wfx-border: rgba(255, 255, 255, 0.12);
  --wfx-lime: #b8ff2c;
  --wfx-cyan: #00e5ff;
  --wfx-gold: #ffd166;
  --wfx-text: #f3f6fb;
  --wfx-muted: #9aa7bc;

  position: fixed;
  inset: 0;
  z-index: 9999;
  pointer-events: none;
  overflow: hidden;
  user-select: none;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: var(--wfx-text);
}
.wfx-overlay *, .wfx-overlay *::before, .wfx-overlay *::after {
  box-sizing: border-box;
  pointer-events: none;
}
.wfx-mono {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}
.wfx-display {
  font-family: 'Space Grotesk', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
}

/* Full-screen Particle Canvas */
.wfx-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

/* Full-screen Backdrop & Screen-Edge Glow Layers */
.wfx-scrim {
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity 0.28s ease;
}
.wfx-scrim-huge {
  background: radial-gradient(circle at 50% 46%, rgba(0, 229, 255, 0.14), rgba(7, 9, 13, 0.78) 70%);
}
.wfx-scrim-jackpot {
  background:
    radial-gradient(circle at 50% 45%, rgba(255, 209, 102, 0.24), rgba(184, 255, 44, 0.08) 38%, rgba(7, 9, 13, 0.86) 76%);
}
.wfx-scrim-show {
  opacity: 1;
}

.wfx-edge-glow {
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity 0.25s ease;
}
.wfx-edge-glow-big {
  box-shadow:
    inset 0 0 46px rgba(0, 229, 255, 0.42),
    inset 0 0 18px rgba(184, 255, 44, 0.34);
}
.wfx-edge-glow-huge {
  box-shadow:
    inset 0 0 64px rgba(184, 255, 44, 0.52),
    inset 0 0 26px rgba(0, 229, 255, 0.48);
}
.wfx-edge-glow-jackpot {
  box-shadow:
    inset 0 0 72px rgba(255, 209, 102, 0.58),
    inset 0 0 28px rgba(184, 255, 44, 0.44);
}
.wfx-edge-glow-show {
  opacity: 1;
}

/* Jackpot Ambient Rays */
.wfx-rays {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 140vmax;
  height: 140vmax;
  margin-top: -70vmax;
  margin-left: -70vmax;
  opacity: 0;
  background: repeating-conic-gradient(
    from 0deg,
    rgba(255, 209, 102, 0.09) 0deg 10deg,
    transparent 10deg 24deg
  );
  transition: opacity 0.32s ease;
  will-change: transform, opacity;
}
.wfx-rays-show {
  opacity: 1;
  animation: wfxRaysSpin 14s linear infinite;
}
@keyframes wfxRaysSpin {
  from { transform: rotate(0deg); }
  to   { transform: rotate(360deg); }
}

/* Main Stage for Center Banners & Chips */
.wfx-stage {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px 16px;
}

/* Quiet chip for less than the stake back: understated, never styled as a win */
.wfx-ldw-chip {
  position: absolute;
  bottom: 92px;
  left: 50%;
  transform: translate(-50%, 8px);
  opacity: 0;
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(15, 20, 30, 0.92);
  border: 1px solid rgba(154, 167, 188, 0.24);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: var(--wfx-muted);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100% - 32px);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
  transition: opacity 0.22s ease, transform 0.22s ease;
}
.wfx-ldw-chip-show {
  opacity: 1;
  transform: translate(-50%, 0);
}
.wfx-ldw-amt {
  font-size: 13px;
  font-weight: 700;
  color: #cbd5e4;
}
.wfx-ldw-label {
  font-size: 11px;
  color: var(--wfx-muted);
  opacity: 0.85;
}

/* Small Win Chip (1 <= mult < 3) */
.wfx-small-chip {
  padding: 10px 18px;
  border-radius: 999px;
  background: rgba(13, 19, 29, 0.92);
  border: 1.5px solid rgba(184, 255, 44, 0.65);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  display: inline-flex;
  align-items: center;
  gap: 9px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55), 0 0 24px rgba(184, 255, 44, 0.24);
  opacity: 0;
  transform: translateY(10px) scale(0.92);
  transition: opacity 0.2s ease, transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform, opacity;
}
.wfx-small-chip-show {
  opacity: 1;
  transform: translateY(0) scale(1);
}
.wfx-icon {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
}
.wfx-small-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.wfx-small-amt {
  font-size: 18px;
  font-weight: 800;
  color: var(--wfx-lime);
  line-height: 1.1;
}
.wfx-small-label {
  font-size: 10.5px;
  font-weight: 600;
  color: #cdd8ea;
}

/* Medium / Big / Huge / Jackpot Banner Card */
.wfx-card {
  width: min(352px, calc(100vw - 32px));
  padding: 18px 18px 16px;
  border-radius: 22px;
  background: var(--wfx-glass);
  border: 1.5px solid rgba(0, 229, 255, 0.42);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 6px;
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.68), 0 0 32px rgba(0, 229, 255, 0.18);
  opacity: 0;
  transform: translateY(14px) scale(0.9);
  transition: opacity 0.22s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform, opacity;
}
.wfx-card-show {
  opacity: 1;
  transform: translateY(0) scale(1);
}
.wfx-card-medium {
  border-color: rgba(184, 255, 44, 0.56);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.64), 0 0 28px rgba(184, 255, 44, 0.18);
}
.wfx-card-big {
  border-color: rgba(0, 229, 255, 0.72);
  background: linear-gradient(180deg, rgba(16, 26, 40, 0.94), rgba(9, 13, 21, 0.96));
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.72), 0 0 38px rgba(0, 229, 255, 0.28);
}
.wfx-card-huge {
  padding: 24px 20px 20px;
  border-color: rgba(184, 255, 44, 0.85);
  background:
    radial-gradient(circle at 50% 0%, rgba(184, 255, 44, 0.2), transparent 62%),
    linear-gradient(180deg, rgba(16, 24, 38, 0.96), rgba(8, 11, 18, 0.98));
  box-shadow: 0 22px 58px rgba(0, 0, 0, 0.8), 0 0 48px rgba(184, 255, 44, 0.3);
}
.wfx-card-jackpot {
  padding: 24px 20px 20px;
  border: 2px solid rgba(255, 209, 102, 0.9);
  background:
    radial-gradient(circle at 50% 0%, rgba(255, 209, 102, 0.26), transparent 60%),
    linear-gradient(180deg, rgba(22, 24, 34, 0.96), rgba(9, 11, 17, 0.98));
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.84), 0 0 56px rgba(255, 209, 102, 0.36);
}

.wfx-jp-icon {
  width: 52px;
  height: 52px;
  margin-bottom: 2px;
  filter: drop-shadow(0 0 14px rgba(255, 209, 102, 0.45));
}
.wfx-kicker {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--wfx-cyan);
}
.wfx-card-jackpot .wfx-kicker {
  color: var(--wfx-gold);
}
.wfx-title {
  font-size: 24px;
  font-weight: 800;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  line-height: 1.08;
  color: #ffffff;
}
.wfx-card-big .wfx-title {
  font-size: 26px;
  color: var(--wfx-cyan);
  text-shadow: 0 0 18px rgba(0, 229, 255, 0.4);
}
.wfx-card-huge .wfx-title {
  font-size: 30px;
  color: var(--wfx-lime);
  text-shadow: 0 0 24px rgba(184, 255, 44, 0.45);
}
.wfx-card-jackpot .wfx-title {
  font-size: 29px;
  color: var(--wfx-gold);
  text-shadow: 0 0 26px rgba(255, 209, 102, 0.55);
}

.wfx-amount {
  font-size: 28px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--wfx-lime);
  line-height: 1.15;
}
.wfx-card-huge .wfx-amount {
  font-size: 34px;
  color: #ffffff;
  text-shadow: 0 0 20px rgba(184, 255, 44, 0.42);
}
.wfx-card-jackpot .wfx-amount {
  font-size: 36px;
  color: #ffffff;
  text-shadow: 0 0 24px rgba(255, 209, 102, 0.55);
}

.wfx-label {
  font-size: 12px;
  font-weight: 600;
  color: #cfd8e8;
}
.wfx-skip-hint {
  margin-top: 4px;
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(154, 167, 188, 0.72);
}

/* Corner Streak Badge (3+ wins in a row) */
.wfx-streak {
  position: absolute;
  top: 12px;
  right: 12px;
  padding: 5px 10px 5px 8px;
  border-radius: 999px;
  background: rgba(12, 18, 28, 0.92);
  border: 1px solid rgba(184, 255, 44, 0.52);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.5), 0 0 16px rgba(184, 255, 44, 0.16);
  opacity: 0;
  transform: translateY(-8px) scale(0.92);
  transition: opacity 0.22s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}
.wfx-streak-show {
  opacity: 1;
  transform: translateY(0) scale(1);
}
.wfx-streak-icon {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}
.wfx-streak-count {
  font-size: 12px;
  font-weight: 800;
  color: var(--wfx-lime);
}
.wfx-streak-word {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #dce6f5;
}

/* Neutral Push Toast & Calm Loss Note Slot */
.wfx-toast-slot {
  position: absolute;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  width: min(358px, calc(100vw - 28px));
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.wfx-push-toast {
  padding: 9px 15px;
  border-radius: 999px;
  background: rgba(15, 21, 32, 0.94);
  border: 1px solid rgba(0, 229, 255, 0.32);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.52);
  opacity: 0;
  transform: translateY(8px);
  transition: opacity 0.22s ease, transform 0.22s ease;
}
.wfx-push-toast-show {
  opacity: 1;
  transform: translateY(0);
}
.wfx-push-main {
  font-size: 12.5px;
  font-weight: 700;
  color: #e4edf9;
}
.wfx-push-sub {
  font-size: 11px;
  color: var(--wfx-cyan);
  opacity: 0.85;
}

/* Calm loss note: no red, no shake, fades out in 1.5s */
.wfx-loss-note {
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(14, 18, 27, 0.88);
  border: 1px solid rgba(154, 167, 188, 0.2);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: var(--wfx-muted);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.01em;
  opacity: 0;
  transition: opacity 0.32s ease;
}
.wfx-loss-note-show {
  opacity: 1;
}

/* Reduced Motion: Calm Fade-Only Mode */
.wfx-reduced .wfx-rays-show {
  animation: none !important;
  opacity: 0.35;
}
.wfx-reduced .wfx-card,
.wfx-reduced .wfx-small-chip,
.wfx-reduced .wfx-ldw-chip,
.wfx-reduced .wfx-streak,
.wfx-reduced .wfx-push-toast {
  transform: none !important;
  transition: opacity 0.26s ease !important;
}
.wfx-reduced .wfx-ldw-chip {
  transform: translateX(-50%) !important;
}

@media (prefers-reduced-motion: reduce) {
  .wfx-rays-show {
    animation: none !important;
    opacity: 0.35;
  }
  .wfx-card,
  .wfx-small-chip,
  .wfx-streak,
  .wfx-push-toast {
    transform: none !important;
    transition: opacity 0.26s ease !important;
  }
  .wfx-ldw-chip {
    transform: translateX(-50%) !important;
    transition: opacity 0.26s ease !important;
  }
}
`;
  document.head.appendChild(style);
}

// ============================================================================
// 4. 60FPS PARTICLE & SHOCKWAVE CANVAS ENGINE (RANDOMNESS ONLY FOR SCATTER)
// ============================================================================

function createParticleCanvas(canvas) {
  let ctx = null;
  try { ctx = canvas.getContext ? canvas.getContext('2d') : null; } catch { ctx = null; }
  let dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  let cssW = window.innerWidth || 390;
  let cssH = window.innerHeight || 844;

  let particles = [];
  let waves = [];
  let rafId = null;
  let lastTs = 0;

  function resize() {
    const w = Math.max(320, window.innerWidth || 390);
    const h = Math.max(320, window.innerHeight || 844);
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      cssW = w;
      cssH = h;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
  }

  function spawnShockwave(x, y, maxR, rgb, lineWidth = 3, duration = 0.65) {
    waves.push({ x, y, maxR, rgb, lineWidth, t: 0, dur: duration });
    ensureLoop();
  }

  function spawnBurst(x, y, count, palette, opts = {}) {
    const speedMin = opts.speedMin ?? 130;
    const speedMax = opts.speedMax ?? 360;
    const gravity = opts.gravity ?? 420;
    const lifeMin = opts.lifeMin ?? 0.65;
    const lifeMax = opts.lifeMax ?? 1.3;
    const spread = opts.spread ?? Math.PI * 2;
    const baseAngle = opts.baseAngle ?? 0;

    for (let i = 0; i < count; i++) {
      // Randomness used strictly for visual particle scatter
      const angle = baseAngle + (Math.random() - 0.5) * spread;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      const life = lifeMin + Math.random() * (lifeMax - lifeMin);
      const color = palette[Math.floor(Math.random() * palette.length)];
      const shapeRoll = Math.random();
      const shape = shapeRoll < 0.52 ? 'rect' : shapeRoll < 0.82 ? 'dot' : 'diamond';

      particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (opts.upBias ?? 70),
        gravity,
        drag: 0.985,
        size: 3 + Math.random() * 4.5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 11,
        color,
        shape,
        age: 0,
        life,
      });
    }
    ensureLoop();
  }

  function spawnShower(count, palette, durationSpread = 0.9) {
    for (let i = 0; i < count; i++) {
      const color = palette[Math.floor(Math.random() * palette.length)];
      const shape = Math.random() < 0.65 ? 'rect' : 'diamond';
      particles.push({
        x: Math.random() * cssW,
        y: -14 - Math.random() * (cssH * 0.35),
        vx: (Math.random() - 0.5) * 90,
        vy: 140 + Math.random() * 210,
        gravity: 165,
        drag: 0.994,
        size: 3.5 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 9,
        color,
        shape,
        age: -Math.random() * durationSpread * 0.45,
        life: 1.5 + Math.random() * 1.15,
      });
    }
    ensureLoop();
  }

  function drawAndStep(now) {
    rafId = null;
    const dt = lastTs ? Math.min((now - lastTs) / 1000, 0.05) : 0.016;
    lastTs = now;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Expanding shockwaves
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i];
      w.t += dt / w.dur;
      if (w.t >= 1) {
        waves.splice(i, 1);
        continue;
      }
      const p = easeOutCubic(w.t);
      const r = 16 + p * w.maxR;
      const alpha = (1 - w.t) * 0.72;
      ctx.beginPath();
      ctx.arc(w.x, w.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${w.rgb}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(1, w.lineWidth * (1 - w.t * 0.7));
      ctx.stroke();
    }

    // Confetti & sparkle particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age < 0) continue;
      if (p.age >= p.life) {
        particles.splice(i, 1);
        continue;
      }

      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;

      const u = p.age / p.life;
      const alpha = u > 0.72 ? (1 - (u - 0.72) / 0.28) : 1;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;

      if (p.shape === 'rect') {
        ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9);
      } else if (p.shape === 'diamond') {
        const s = p.size * 0.95;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.7, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.7, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.restore();

    if (particles.length > 0 || waves.length > 0) {
      rafId = requestAnimationFrame(drawAndStep);
    } else {
      lastTs = 0;
    }
  }

  function ensureLoop() {
    // No canvas (tests, very old browsers): drop the bits, the banners still show.
    if (!ctx) { particles = []; waves = []; return; }
    if (rafId === null) {
      lastTs = 0;
      rafId = requestAnimationFrame(drawAndStep);
    }
  }

  function clear() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    particles = [];
    waves = [];
    lastTs = 0;
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.restore();
  }

  resize();

  return {
    resize,
    getCenter: () => ({ x: cssW / 2, y: cssH * 0.46, w: cssW, h: cssH }),
    spawnShockwave,
    spawnBurst,
    spawnShower,
    clear,
  };
}

// ============================================================================
// 5. PUBLIC MOUNT API
// ============================================================================

export function mount(root) {
  const host = root || document.body;
  if (!host) {
    throw new Error('winfx.mount(root?) requires a valid DOM mount root (defaults to document.body).');
  }

  injectStyles();

  const overlay = document.createElement('div');
  overlay.className = 'wfx-overlay';
  overlay.setAttribute('aria-live', 'polite');

  overlay.innerHTML = `
    <canvas class="wfx-canvas" data-el="canvas" aria-hidden="true"></canvas>
    <div class="wfx-scrim" data-el="scrim" aria-hidden="true"></div>
    <div class="wfx-rays" data-el="rays" aria-hidden="true"></div>
    <div class="wfx-edge-glow" data-el="edge-glow" aria-hidden="true"></div>

    <div class="wfx-streak" data-el="streak" role="status" aria-hidden="true">
      ${STREAK_SVG}
      <span class="wfx-streak-count wfx-mono" data-el="streak-count"></span>
      <span class="wfx-streak-word wfx-display">Streak</span>
    </div>

    <div class="wfx-stage" data-el="stage"></div>

    <div class="wfx-toast-slot" data-el="toast-slot">
      <div class="wfx-push-toast" data-el="push-toast" role="status">
        <span class="wfx-push-main wfx-display">Push, stake back</span>
        <span class="wfx-push-sub" data-el="push-sub"></span>
      </div>
      <div class="wfx-loss-note" data-el="loss-note" role="status"></div>
    </div>
  `;

  host.appendChild(overlay);

  const q = (sel) => overlay.querySelector(`[data-el="${sel}"]`);
  const elCanvas = q('canvas');
  const elScrim = q('scrim');
  const elRays = q('rays');
  const elEdgeGlow = q('edge-glow');
  const elStreak = q('streak');
  const elStreakCount = q('streak-count');
  const elStage = q('stage');
  const elPushToast = q('push-toast');
  const elPushSub = q('push-sub');
  const elLossNote = q('loss-note');

  const canvasFx = createParticleCanvas(elCanvas);
  const onWindowResize = () => canvasFx.resize();
  window.addEventListener('resize', onWindowResize, { passive: true });

  const mqlReduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reducedMotionOverride = null;
  const isReducedMotion = () => (
    reducedMotionOverride !== null ? reducedMotionOverride : Boolean(mqlReduced && mqlReduced.matches)
  );

  function syncReducedClass() {
    overlay.classList.toggle('wfx-reduced', isReducedMotion());
  }
  syncReducedClass();

  // Active full/center moment controller (only one active at a time)
  let activeMoment = null;
  let pushTimer = null;
  let lossTimer = null;

  function resetAmbientLayers() {
    elScrim.className = 'wfx-scrim';
    elRays.className = 'wfx-rays';
    elEdgeGlow.className = 'wfx-edge-glow';
  }

  function clearActiveMomentImmediate() {
    if (!activeMoment) return;
    const prev = activeMoment;
    activeMoment = null;
    prev.cleanup();
    prev.resolve();
  }

  /**
   * Runs a timed celebration or jackpot moment with exact count-up & tap-anywhere skip.
   */
  function runMoment(config) {
    clearActiveMomentImmediate();
    syncReducedClass();

    const reduced = isReducedMotion();
    const targetAmount = Number(config.amount) || 0;
    const decimals = getDecimalPlaces(config.amount);
    const exactFormatted = formatExactAmount(targetAmount, decimals);
    const prefix = config.prefix !== undefined ? config.prefix : '+';
    const suffix = config.suffix !== undefined ? config.suffix : '';
    const finalText = `${prefix}${exactFormatted}${suffix}`;

    const totalMs = reduced ? config.reducedMs : config.totalMs;
    const countMs = reduced ? 0 : config.countMs;
    const fadeOutMs = 220;

    return new Promise((resolve) => {
      let finished = false;
      let skipped = false;
      let countRaf = null;
      let endTimer = null;
      let fadeTimer = null;
      let skipAttachTimer = null;
      const extraTimers = [];

      const scheduleExtra = (fn, ms) => {
        const id = setTimeout(fn, ms);
        extraTimers.push(id);
        return id;
      };

      let amountEl = null;
      let mainEl = null;

      // Render DOM for this tier
      elStage.innerHTML = '';
      resetAmbientLayers();

      if (config.mode === 'ldw') {
        const chip = document.createElement('div');
        chip.className = 'wfx-ldw-chip';
        chip.innerHTML = `
          <span class="wfx-ldw-amt wfx-mono">${escapeHtml(finalText)}</span>
          ${config.label ? `<span class="wfx-ldw-label">${escapeHtml(config.label)}</span>` : ''}
        `;
        elStage.appendChild(chip);
        mainEl = chip;
        requestAnimationFrame(() => {
          if (!finished) chip.classList.add('wfx-ldw-chip-show');
        });
      } else if (config.mode === 'small') {
        const chip = document.createElement('div');
        chip.className = 'wfx-small-chip';
        chip.innerHTML = `
          ${COIN_SVG}
          <div class="wfx-small-text">
            <span class="wfx-small-amt wfx-mono" data-el="amt">${escapeHtml(reduced ? finalText : `${prefix}${formatExactAmount(0, decimals)}`)}</span>
            ${config.label ? `<span class="wfx-small-label">${escapeHtml(config.label)}</span>` : ''}
          </div>
        `;
        elStage.appendChild(chip);
        mainEl = chip;
        amountEl = chip.querySelector('[data-el="amt"]');
        requestAnimationFrame(() => {
          if (!finished) chip.classList.add('wfx-small-chip-show');
        });

        if (!reduced) {
          const { x, y } = canvasFx.getCenter();
          canvasFx.spawnShockwave(x, y, 135, '184, 255, 44', 3.2, 0.62);
        }
      } else {
        // medium | big | huge | jackpot
        const card = document.createElement('div');
        card.className = `wfx-card wfx-card-${config.mode}`;
        card.innerHTML = `
          ${config.mode === 'jackpot' ? VAULT_SVG : ''}
          ${config.kicker ? `<span class="wfx-kicker wfx-display">${escapeHtml(config.kicker)}</span>` : ''}
          <span class="wfx-title wfx-display">${escapeHtml(config.headline)}</span>
          <span class="wfx-amount wfx-mono" data-el="amt">${escapeHtml(reduced ? finalText : `${prefix}${formatExactAmount(0, decimals)}`)}</span>
          ${config.label ? `<span class="wfx-label">${escapeHtml(config.label)}</span>` : ''}
          ${config.showSkipHint ? `<span class="wfx-skip-hint">Tap anywhere to continue</span>` : ''}
        `;
        elStage.appendChild(card);
        mainEl = card;
        amountEl = card.querySelector('[data-el="amt"]');

        if (config.scrimClass) {
          elScrim.classList.add(config.scrimClass);
          requestAnimationFrame(() => {
            if (!finished) elScrim.classList.add('wfx-scrim-show');
          });
        }
        if (config.edgeClass) {
          elEdgeGlow.classList.add(config.edgeClass);
          requestAnimationFrame(() => {
            if (!finished) elEdgeGlow.classList.add('wfx-edge-glow-show');
          });
        }
        if (config.rays) {
          requestAnimationFrame(() => {
            if (!finished) elRays.classList.add('wfx-rays-show');
          });
        }

        requestAnimationFrame(() => {
          if (!finished) card.classList.add('wfx-card-show');
        });

        // Particle & shockwave choreography (skipped cleanly in reduced motion)
        if (!reduced) {
          const { x, y, w } = canvasFx.getCenter();
          const diag = Math.min(w * 0.72, 320);

          if (config.mode === 'medium') {
            canvasFx.spawnShockwave(x, y, diag * 0.62, '184, 255, 44', 3, 0.58);
            canvasFx.spawnBurst(x, y, 36, ['#b8ff2c', '#00e5ff', '#ffffff'], {
              speedMin: 120, speedMax: 320, lifeMin: 0.6, lifeMax: 1.1,
            });
          } else if (config.mode === 'big') {
            canvasFx.spawnShockwave(x, y, diag * 0.85, '0, 229, 255', 3.6, 0.7);
            canvasFx.spawnBurst(x, y, 56, ['#00e5ff', '#b8ff2c', '#ffd166', '#ffffff'], {
              speedMin: 150, speedMax: 410, lifeMin: 0.8, lifeMax: 1.45,
            });
            scheduleExtra(() => {
              if (!finished && !skipped) {
                canvasFx.spawnBurst(x, y, 28, ['#b8ff2c', '#00e5ff', '#ffffff'], {
                  speedMin: 110, speedMax: 300, lifeMin: 0.65, lifeMax: 1.15,
                });
              }
            }, 340);
          } else if (config.mode === 'huge') {
            canvasFx.spawnShockwave(x, y, diag * 1.1, '184, 255, 44', 4.5, 0.78);
            scheduleExtra(() => {
              if (!finished && !skipped) {
                canvasFx.spawnShockwave(x, y, diag * 0.95, '0, 229, 255', 3.4, 0.72);
              }
            }, 180);
            canvasFx.spawnBurst(x, y, 70, ['#b8ff2c', '#00e5ff', '#ffd166', '#ffffff'], {
              speedMin: 170, speedMax: 460, lifeMin: 1.0, lifeMax: 1.75,
            });
            canvasFx.spawnShower(64, ['#b8ff2c', '#00e5ff', '#ffffff', '#ffd166'], 1.1);
          } else if (config.mode === 'jackpot') {
            canvasFx.spawnShockwave(x, y, diag * 1.25, '255, 209, 102', 5, 0.85);
            scheduleExtra(() => {
              if (!finished && !skipped) {
                canvasFx.spawnShockwave(x, y, diag * 1.1, '184, 255, 44', 4, 0.8);
              }
            }, 220);
            scheduleExtra(() => {
              if (!finished && !skipped) {
                canvasFx.spawnShockwave(x, y, diag * 1.0, '0, 229, 255', 3.4, 0.75);
              }
            }, 460);
            canvasFx.spawnBurst(x, y, 82, ['#ffd166', '#b8ff2c', '#ffffff', '#00e5ff'], {
              speedMin: 170, speedMax: 480, lifeMin: 1.2, lifeMax: 2.1,
            });
            canvasFx.spawnShower(90, ['#ffd166', '#b8ff2c', '#ffffff', '#00e5ff'], 1.6);
            scheduleExtra(() => {
              if (!finished && !skipped) {
                canvasFx.spawnBurst(x, y * 0.9, 46, ['#ffd166', '#b8ff2c', '#ffffff'], {
                  speedMin: 150, speedMax: 390, lifeMin: 0.95, lifeMax: 1.6,
                });
              }
            }, 1100);
          }
        }
      }

      // Count-up animation from 0 to EXACT passed amount
      if (amountEl && countMs > 0) {
        const tStart = performance.now();
        const tickCount = (now) => {
          if (finished || skipped) return;
          const u = Math.max(0, Math.min(1, (now - tStart) / countMs));
          if (u >= 1) {
            amountEl.textContent = finalText;
            countRaf = null;
            return;
          }
          const curVal = targetAmount * easeOutCubic(u);
          amountEl.textContent = `${prefix}${formatExactAmount(curVal, decimals)}${suffix}`;
          countRaf = requestAnimationFrame(tickCount);
        };
        countRaf = requestAnimationFrame(tickCount);
      } else if (amountEl) {
        amountEl.textContent = finalText;
      }

      function removeSkipListener() {
        document.removeEventListener('pointerdown', onDocumentTap, true);
      }

      function cleanup() {
        finished = true;
        removeSkipListener();
        if (skipAttachTimer !== null) clearTimeout(skipAttachTimer);
        if (countRaf !== null) cancelAnimationFrame(countRaf);
        if (endTimer !== null) clearTimeout(endTimer);
        if (fadeTimer !== null) clearTimeout(fadeTimer);
        for (const id of extraTimers) clearTimeout(id);
        canvasFx.clear();
        resetAmbientLayers();
        elStage.innerHTML = '';
      }

      function beginExit(fastExit = false) {
        if (finished) return;
        removeSkipListener();
        if (endTimer !== null) {
          clearTimeout(endTimer);
          endTimer = null;
        }
        if (amountEl) amountEl.textContent = finalText;
        if (mainEl) {
          mainEl.classList.remove('wfx-card-show', 'wfx-small-chip-show', 'wfx-ldw-chip-show');
        }
        elScrim.classList.remove('wfx-scrim-show');
        elRays.classList.remove('wfx-rays-show');
        elEdgeGlow.classList.remove('wfx-edge-glow-show');

        fadeTimer = setTimeout(() => {
          if (activeMoment && activeMoment.cleanup === cleanup) {
            activeMoment = null;
          }
          cleanup();
          resolve();
        }, fastExit ? 140 : fadeOutMs);
      }

      function onDocumentTap() {
        if (finished || skipped) return;
        skipped = true;
        if (countRaf !== null) {
          cancelAnimationFrame(countRaf);
          countRaf = null;
        }
        if (amountEl) amountEl.textContent = finalText;
        beginExit(true);
      }

      // Attach tap-to-skip on the next tick so the click/tap that launched
      // celebrate() or jackpot() does not immediately skip it.
      skipAttachTimer = setTimeout(() => {
        skipAttachTimer = null;
        if (!finished) {
          document.addEventListener('pointerdown', onDocumentTap, { capture: true, passive: true });
        }
      }, 40);

      endTimer = setTimeout(() => {
        endTimer = null;
        beginExit(false);
      }, Math.max(250, totalMs - fadeOutMs));

      activeMoment = { cleanup, resolve };
    });
  }

  // ============================================================================
  // 6. RETURNED MODULE API
  // ============================================================================

  const api = {
    /**
     * Plays a round-end win celebration chosen strictly from `mult`.
     *   mult < 1        : quiet "+amount T back" chip (no celebration)
     *   1 <= mult < 3   : small lime pulse + coin count-up chip
     *   3 <= mult < 10  : medium particle burst + "Nice hit" banner
     *   10 <= mult < 50 : big screen-edge glow + bigger burst + "Big win" banner
     *   mult >= 50      : huge ~2.5s full-screen shockwave + shower + "Huge win"
     */
    celebrate({ amount = 0, stake = 0, mult = 0, label = '', prefix = '+', suffix = '' } = {}) {
      void stake; // accepted per contract; tier is chosen strictly from mult
      const tier = resolveTier(mult);

      if (tier === 'ldw') {
        return runMoment({
          mode: 'ldw',
          amount,
          prefix: '+',
          suffix: ' back',
          label,
          totalMs: 1300,
          reducedMs: 1100,
          countMs: 0,
        });
      }

      if (tier === 'small') {
        return runMoment({
          mode: 'small',
          amount,
          prefix, suffix,
          label,
          totalMs: 1200,
          reducedMs: 950,
          countMs: 520,
        });
      }

      if (tier === 'medium') {
        return runMoment({
          mode: 'medium',
          amount,
          prefix, suffix,
          headline: 'Nice hit',
          label,
          totalMs: 1650,
          reducedMs: 1150,
          countMs: 720,
        });
      }

      if (tier === 'big') {
        return runMoment({
          mode: 'big',
          amount,
          prefix, suffix,
          headline: 'Big win',
          label,
          edgeClass: 'wfx-edge-glow-big',
          showSkipHint: true,
          totalMs: 2050,
          reducedMs: 1350,
          countMs: 950,
        });
      }

      // huge (50x and up, ~2.5s)
      return runMoment({
        mode: 'huge',
        amount,
        prefix, suffix,
        kicker: 'Massive Payout',
        headline: 'Huge win',
        label,
        scrimClass: 'wfx-scrim-huge',
        edgeClass: 'wfx-edge-glow-huge',
        showSkipHint: true,
        totalMs: 2500,
        reducedMs: 1550,
        countMs: 1250,
      });
    },

    /**
     * Dedicated full-screen Vault Rush jackpot celebration (~3.5s).
     */
    jackpot({ amount = 0, label = '' } = {}) {
      return runMoment({
        mode: 'jackpot',
        amount,
        prefix: '+',
        kicker: 'Vault Unlocked',
        headline: 'Jackpot',
        label,
        scrimClass: 'wfx-scrim-jackpot',
        edgeClass: 'wfx-edge-glow-jackpot',
        rays: true,
        showSkipHint: true,
        totalMs: 3500,
        reducedMs: 1850,
        countMs: 1750,
      });
    },

    /**
     * Small corner badge for 3 or more consecutive wins; streak(0) hides it.
     */
    streak(count) {
      const n = Number(count) || 0;
      if (n >= 3) {
        elStreakCount.textContent = String(n);
        elStreak.classList.add('wfx-streak-show');
        elStreak.setAttribute('aria-hidden', 'false');
      } else {
        elStreak.classList.remove('wfx-streak-show');
        elStreak.setAttribute('aria-hidden', 'true');
      }
    },

    /**
     * Neutral "Push, stake back" toast.
     */
    push(label = '') {
      if (pushTimer !== null) clearTimeout(pushTimer);
      elPushSub.textContent = label ? String(label) : '';
      elPushSub.style.display = label ? 'inline' : 'none';
      elPushToast.classList.add('wfx-push-toast-show');

      pushTimer = setTimeout(() => {
        elPushToast.classList.remove('wfx-push-toast-show');
        pushTimer = null;
      }, 1550);
    },

    /**
     * Calm, muted loss line that fades out in 1.5s. No red, no shake, no sad art.
     */
    lossNote(text = '') {
      if (lossTimer !== null) clearTimeout(lossTimer);
      elLossNote.textContent = String(text || '');
      elLossNote.classList.add('wfx-loss-note-show');

      lossTimer = setTimeout(() => {
        elLossNote.classList.remove('wfx-loss-note-show');
        lossTimer = null;
      }, 1180); // 1180ms hold + 320ms opacity fade = 1.5s total
    },

    setReducedMotion(flag) {
      reducedMotionOverride = flag === null ? null : Boolean(flag);
      syncReducedClass();
    },

    destroy() {
      clearActiveMomentImmediate();
      if (pushTimer !== null) clearTimeout(pushTimer);
      if (lossTimer !== null) clearTimeout(lossTimer);
      window.removeEventListener('resize', onWindowResize);
      canvasFx.clear();
      if (overlay.parentNode) {
        overlay.parentNode.removeChild(overlay);
      }
    },
  };

  return api;
}
