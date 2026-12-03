/**
 * Hourbook slot machines: the cabinets, reels, prize dial, jackpot and paylines.
 * Designed with Gemini. Looks only: it never picks a stop, scores a line or touches the wallet.
 * js/core/slots.js picks every stop, line win, dial segment, free spin and payout;
 * js/ui/casino.js feeds the results in here.
 * Hourbook changes: calm wording with no dashes, resting reels that don't show a win,
 * a starting grid from the app (initialGrid), stake buttons capped by the wallet (setStakeMax),
 * and showWin lighting only the cells that paid.
 *
 * Machines: 'fruit' Fruit Stand, 'coral' Coral Coast, 'comet' Comet Dial, 'vault' Vault Rush.
 * Scoped CSS: every class is prefixed with "slt-".
 */

const STYLE_ID = 'slt-styles-v1';
const DEFAULT_STAKES = [1, 5, 10, 25, 50];
const DIAL_MULTIPLIERS = Object.freeze([2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 50]);

const LINE_COLORS = Object.freeze([
  '#b8ff2c', '#00e5ff', '#ffd166', '#ff3b5c', '#a78bfa',
  '#22d3ee', '#34d399', '#fb923c', '#f472b6', '#60a5fa',
]);

const MACHINE_CONFIG = Object.freeze({
  fruit: {
    id: 'fruit',
    name: 'Fruit Stand',
    badge: '3-REEL · 1 LINE',
    reels: 3,
    rows: 3,
    paylineNote: 'Middle row pays left to right',
    strip: ['7', '-', 'CH', 'LM', '-', 'GR', 'B', '-', 'BL', 'CH', '-', 'BB', 'LM', '-', 'GR'],
    initialGrid: [
      ['CH', '7', 'LM'],
      ['GR', 'LM', 'BL'],
      ['B', '7', 'BB'],
    ],
  },
  coral: {
    id: 'coral',
    name: 'Coral Coast',
    badge: '5-REEL · 20 LINES',
    reels: 5,
    rows: 3,
    paylineNote: '20 paylines · Wild Wave on reels 2 to 4 · 3+ Pearl Chests trigger Free Spins',
    strip: ['OC', 'A', 'FI', 'K', 'TU', 'Q', 'CR', 'J', 'S', 'T', 'FI', 'A', 'CR', 'K'],
    stripMid: ['W', 'OC', 'A', 'FI', 'K', 'TU', 'Q', 'CR', 'J', 'S', 'T', 'W', 'FI', 'K'],
    initialGrid: [
      ['OC', 'A', 'CR'],
      ['K', 'W', 'FI'],
      ['TU', 'S', 'Q'],
      ['J', 'W', 'T'],
      ['FI', 'OC', 'K'],
    ],
  },
  comet: {
    id: 'comet',
    name: 'Comet Dial',
    badge: '3-REEL · PRIZE DIAL',
    reels: 3,
    rows: 3,
    paylineNote: 'Middle row pays · Comet on Reel 3 triggers Dial',
    strip: ['RO', '-', 'ST', 'MO', '-', 'PN', 'ST', '-', 'MO', 'RO', '-', 'PN', 'ST', '-'],
    stripReel3: ['CO', '-', 'ST', 'MO', '-', 'RO', 'PN', '-', 'CO', 'ST', '-', 'MO', 'PN', '-'],
    initialGrid: [
      ['ST', 'RO', 'MO'],
      ['PN', '-', 'ST'],
      ['MO', 'PN', 'CO'],
    ],
  },
  vault: {
    id: 'vault',
    name: 'Vault Rush',
    badge: '3-REEL · JACKPOT',
    reels: 3,
    rows: 3,
    paylineNote: 'Middle row pays · Shared Jackpot live',
    strip: ['VA', '-', 'CN', 'KY', '-', 'BG', 'GM', '-', 'CN', 'KY', '-', 'GM', 'BG', '-'],
    initialGrid: [
      ['CN', 'KY', 'VA'],
      ['GM', 'BG', 'CN'],
      ['KY', '-', 'GM'],
    ],
  },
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

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function easeOutBackSoft(t) {
  // Smooth mechanical stepper stop with tiny cushioned overshoot
  const c1 = 1.12;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeOutQuart(t) {
  return 1 - Math.pow(1 - t, 4);
}

function formatSymbolLabel(code) {
  const up = String(code ?? '').trim().toUpperCase();
  if (up === 'T') return '10';
  return up;
}

// ============================================================================
// 2. ORIGINAL VECTOR SVG SYMBOL ART (EMOJI-FREE, NO DUPLICATE SVG IDS)
// ============================================================================

function renderCoralRankSvg(displayText, strokeColor, textColor, badgeFill) {
  return `
    <div class="slt-sym slt-sym-coral-rank" aria-label="${escapeHtml(displayText)}">
      <svg class="slt-svg slt-svg-coral" viewBox="0 0 64 64" aria-hidden="true">
        <path d="M14 11 H50 L54 19 V43 L32 55 L10 43 V19 Z" fill="${badgeFill}" stroke="${strokeColor}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M16 15 H48 L50 20 V40 L32 50 L14 40 V20 Z" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.2"/>
        <path d="M17 41 Q24.5 37 32 41 Q39.5 45 47 41" fill="none" stroke="${strokeColor}" stroke-width="1.6" stroke-linecap="round" opacity="0.55"/>
        <text x="32" y="34" text-anchor="middle" dominant-baseline="central" fill="${textColor}" font-family="Space Grotesk, Inter, sans-serif" font-weight="800" font-size="${displayText.length > 1 ? '21' : '25'}" letter-spacing="-0.8">${escapeHtml(displayText)}</text>
      </svg>
    </div>`;
}

function renderSymbolMarkup(machine, rawCode) {
  const code = String(rawCode ?? '-').trim().toUpperCase();
  if (!code || code === '-' || code === 'BLANK') {
    return `<div class="slt-sym slt-sym-blank" aria-label="Blank"></div>`;
  }

  // --- FRUIT STAND SYMBOLS ---
  if (machine === 'fruit') {
    switch (code) {
      case '7':
        return `
          <div class="slt-sym slt-sym-seven" aria-label="Seven">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <path d="M13 12 H52 L31 54 H19 L38 22 H13 Z" fill="#e61f47" stroke="#ffd166" stroke-width="2.6" stroke-linejoin="round"/>
              <path d="M16 15 H48 L44 20 H16 Z" fill="rgba(255,255,255,0.34)"/>
              <path d="M46 18 L28 51 H22 L40 20 Z" fill="rgba(255,115,143,0.35)"/>
            </svg>
          </div>`;
      case 'BB':
        return `
          <div class="slt-sym slt-sym-dbar" aria-label="Double Bar">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <rect x="7" y="13" width="50" height="17" rx="5" fill="#172030" stroke="#00e5ff" stroke-width="2"/>
              <rect x="10" y="16" width="44" height="11" rx="3" fill="#0b1019"/>
              <text x="32" y="25" text-anchor="middle" fill="#b8ff2c" font-family="Space Grotesk, sans-serif" font-weight="800" font-size="10.5" letter-spacing="1.6">BAR</text>
              <rect x="7" y="34" width="50" height="17" rx="5" fill="#172030" stroke="#00e5ff" stroke-width="2"/>
              <rect x="10" y="37" width="44" height="11" rx="3" fill="#0b1019"/>
              <text x="32" y="46" text-anchor="middle" fill="#b8ff2c" font-family="Space Grotesk, sans-serif" font-weight="800" font-size="10.5" letter-spacing="1.6">BAR</text>
            </svg>
          </div>`;
      case 'B':
        return `
          <div class="slt-sym slt-sym-bar" aria-label="Bar">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <rect x="6" y="20" width="52" height="24" rx="6" fill="#182233" stroke="#8fb4d6" stroke-width="2.2"/>
              <rect x="10" y="24" width="44" height="16" rx="3.5" fill="#0b1019"/>
              <text x="32" y="36" text-anchor="middle" fill="#e8f1ff" font-family="Space Grotesk, sans-serif" font-weight="800" font-size="13" letter-spacing="2">BAR</text>
            </svg>
          </div>`;
      case 'BL':
        return `
          <div class="slt-sym slt-sym-bell" aria-label="Bell">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="12" r="4" fill="#ffd166"/>
              <path d="M32 14 C21 14 17 24 16 37 L11 45 H53 L48 37 C47 24 43 14 32 14 Z" fill="#f5b82e" stroke="#ffe599" stroke-width="2" stroke-linejoin="round"/>
              <path d="M23 22 C21 26 20 32 19 37" stroke="rgba(255,255,255,0.55)" stroke-width="2.4" stroke-linecap="round" fill="none"/>
              <rect x="12" y="43" width="40" height="4" rx="2" fill="#d99416"/>
              <circle cx="32" cy="51" r="5" fill="#ffd166" stroke="#b8760b" stroke-width="1.6"/>
            </svg>
          </div>`;
      case 'GR':
        return `
          <div class="slt-sym slt-sym-grapes" aria-label="Grapes">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <path d="M32 10 Q35 16 32 20" stroke="#7bd959" stroke-width="2.6" stroke-linecap="round" fill="none"/>
              <path d="M33 14 C40 10 47 13 46 19 C40 21 35 19 33 14 Z" fill="#2bd67b"/>
              <circle cx="24" cy="25" r="7" fill="#9b5de5" stroke="#c79bff" stroke-width="1.4"/>
              <circle cx="32" cy="25" r="7" fill="#8443d6" stroke="#c79bff" stroke-width="1.4"/>
              <circle cx="40" cy="25" r="7" fill="#9b5de5" stroke="#c79bff" stroke-width="1.4"/>
              <circle cx="27" cy="35" r="7" fill="#7c38d1" stroke="#be92fc" stroke-width="1.4"/>
              <circle cx="37" cy="35" r="7" fill="#924ee0" stroke="#be92fc" stroke-width="1.4"/>
              <circle cx="32" cy="45" r="7" fill="#6f2ec2" stroke="#be92fc" stroke-width="1.4"/>
              <circle cx="22" cy="23" r="1.8" fill="rgba(255,255,255,0.45)"/>
              <circle cx="38" cy="23" r="1.8" fill="rgba(255,255,255,0.45)"/>
              <circle cx="30" cy="43" r="1.8" fill="rgba(255,255,255,0.4)"/>
            </svg>
          </div>`;
      case 'LM':
        return `
          <div class="slt-sym slt-sym-lemon" aria-label="Lemon">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <path d="M14 42 C10 31 19 18 33 15 C42 13 48 14 51 17 C53 24 51 35 42 44 C31 53 18 52 14 42 Z" fill="#ffe042" stroke="#fff2a6" stroke-width="2"/>
              <path d="M36 16 C41 10 49 10 52 15 C46 18 40 19 36 16 Z" fill="#2bd67b"/>
              <path d="M21 34 C23 26 29 22 36 21" stroke="rgba(255,255,255,0.65)" stroke-width="2.6" stroke-linecap="round" fill="none"/>
            </svg>
          </div>`;
      case 'CH':
        return `
          <div class="slt-sym slt-sym-cherry" aria-label="Cherry">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <path d="M23 36 Q26 19 37 12 Q39 24 43 38" stroke="#5ad67a" stroke-width="2.6" stroke-linecap="round" fill="none"/>
              <path d="M37 12 C45 10 51 14 49 20 C43 21 38 18 37 12 Z" fill="#23c96e"/>
              <circle cx="22" cy="43" r="10.5" fill="#e61f47" stroke="#ff738f" stroke-width="1.6"/>
              <circle cx="42" cy="45" r="10.5" fill="#d1173c" stroke="#ff738f" stroke-width="1.6"/>
              <ellipse cx="18.5" cy="39" rx="2.5" ry="4" transform="rotate(-24 18.5 39)" fill="rgba(255,255,255,0.45)"/>
              <ellipse cx="38.5" cy="41" rx="2.5" ry="4" transform="rotate(-24 38.5 41)" fill="rgba(255,255,255,0.45)"/>
            </svg>
          </div>`;
      default:
        break;
    }
  }

  // --- CORAL COAST SYMBOLS (5x3 OCEAN THEME) ---
  if (machine === 'coral') {
    switch (code) {
      case 'W':
        return `
          <div class="slt-sym slt-sym-wave" aria-label="Wild Wave">
            <svg class="slt-svg slt-svg-coral" viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="30" r="23" fill="#082438" stroke="#00e5ff" stroke-width="2.2"/>
              <path d="M10 38 C13 21 26 11 40 13 C48 14 51 21 46 26 C42 30 35 28 36 22 C30 22 25 27 27 33 C30 39 43 36 53 32 C51 44 42 52 30 52 C19 52 11 46 10 38 Z" fill="#00b4d8" stroke="#8ff7ff" stroke-width="1.8" stroke-linejoin="round"/>
              <path d="M22 21 C28 16 37 15 43 18" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>
              <circle cx="48" cy="18" r="2.2" fill="#b8ff2c"/>
              <circle cx="17" cy="23" r="1.8" fill="#ffffff" opacity="0.8"/>
              <rect x="9" y="42" width="46" height="15" rx="7.5" fill="#07090d" stroke="#b8ff2c" stroke-width="2"/>
              <text x="32" y="50" text-anchor="middle" dominant-baseline="central" fill="#b8ff2c" font-family="Space Grotesk, sans-serif" font-weight="800" font-size="10.5" letter-spacing="1.4">WILD</text>
            </svg>
          </div>`;
      case 'S':
        return `
          <div class="slt-sym slt-sym-pearl" aria-label="Pearl Chest Scatter">
            <svg class="slt-svg slt-svg-coral" viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="28" r="21" fill="rgba(255,209,102,0.14)"/>
              <path d="M13 28 C14 16 22 11 32 11 C42 11 50 16 51 28 Z" fill="#8f541f" stroke="#ffd166" stroke-width="2.2" stroke-linejoin="round"/>
              <line x1="23" y1="12" x2="22" y2="28" stroke="#ffd166" stroke-width="2"/>
              <line x1="41" y1="12" x2="42" y2="28" stroke="#ffd166" stroke-width="2"/>
              <rect x="11" y="29" width="42" height="22" rx="4" fill="#6b3b14" stroke="#ffd166" stroke-width="2.2"/>
              <rect x="11" y="28" width="42" height="6" rx="2" fill="#2a1507"/>
              <circle cx="32" cy="29" r="9.5" fill="#f7fcff" stroke="#00e5ff" stroke-width="2"/>
              <circle cx="29" cy="26" r="3" fill="#ffffff"/>
              <circle cx="32" cy="29" r="13" fill="none" stroke="rgba(184,255,44,0.55)" stroke-width="1.3" stroke-dasharray="3 3"/>
              <rect x="28" y="38" width="8" height="7" rx="2" fill="#ffd166"/>
              <circle cx="32" cy="41.5" r="1.6" fill="#07090d"/>
            </svg>
          </div>`;
      case 'OC':
        return `
          <div class="slt-sym slt-sym-octopus" aria-label="Octopus">
            <svg class="slt-svg slt-svg-coral" viewBox="0 0 64 64" aria-hidden="true">
              <path d="M20 35 C13 38 10 46 15 51 C18 54 22 50 20 46" fill="none" stroke="#c7388c" stroke-width="4.4" stroke-linecap="round"/>
              <path d="M44 35 C51 38 54 46 49 51 C46 54 42 50 44 46" fill="none" stroke="#c7388c" stroke-width="4.4" stroke-linecap="round"/>
              <path d="M26 38 C23 46 21 53 26 55" fill="none" stroke="#e04aa2" stroke-width="4.2" stroke-linecap="round"/>
              <path d="M38 38 C41 46 43 53 38 55" fill="none" stroke="#e04aa2" stroke-width="4.2" stroke-linecap="round"/>
              <path d="M32 39 V54" fill="none" stroke="#ff66be" stroke-width="4.2" stroke-linecap="round"/>
              <ellipse cx="32" cy="25" rx="16" ry="15" fill="#d93b96" stroke="#ff9ad4" stroke-width="2"/>
              <ellipse cx="26" cy="18" rx="4.5" ry="2.6" transform="rotate(-24 26 18)" fill="rgba(255,255,255,0.32)"/>
              <circle cx="26" cy="28" r="3.4" fill="#ffffff"/>
              <circle cx="38" cy="28" r="3.4" fill="#ffffff"/>
              <circle cx="26.6" cy="28.4" r="1.7" fill="#07090d"/>
              <circle cx="37.4" cy="28.4" r="1.7" fill="#07090d"/>
            </svg>
          </div>`;
      case 'TU':
        return `
          <div class="slt-sym slt-sym-turtle" aria-label="Turtle">
            <svg class="slt-svg slt-svg-coral" viewBox="0 0 64 64" aria-hidden="true">
              <ellipse cx="32" cy="12" rx="6" ry="7.5" fill="#2bd67b" stroke="#96f7c2" stroke-width="1.6"/>
              <circle cx="29.5" cy="10" r="1.2" fill="#07090d"/>
              <circle cx="34.5" cy="10" r="1.2" fill="#07090d"/>
              <path d="M19 23 C10 21 8 29 14 33 L21 31 Z" fill="#23b868" stroke="#85f0b6" stroke-width="1.5" stroke-linejoin="round"/>
              <path d="M45 23 C54 21 56 29 50 33 L43 31 Z" fill="#23b868" stroke="#85f0b6" stroke-width="1.5" stroke-linejoin="round"/>
              <path d="M21 45 C14 48 14 54 20 55 L26 49 Z" fill="#1da15a" stroke="#85f0b6" stroke-width="1.4" stroke-linejoin="round"/>
              <path d="M43 45 C50 48 50 54 44 55 L38 49 Z" fill="#1da15a" stroke="#85f0b6" stroke-width="1.4" stroke-linejoin="round"/>
              <ellipse cx="32" cy="35" rx="15.5" ry="17.5" fill="#0f7a53" stroke="#b8ff2c" stroke-width="2.1"/>
              <polygon points="32,24 40,30 40,40 32,46 24,40 24,30" fill="#16a36b" stroke="#b8ff2c" stroke-width="1.4"/>
              <line x1="32" y1="18" x2="32" y2="24" stroke="#b8ff2c" stroke-width="1.2" opacity="0.7"/>
              <line x1="32" y1="46" x2="32" y2="52" stroke="#b8ff2c" stroke-width="1.2" opacity="0.7"/>
            </svg>
          </div>`;
      case 'FI':
        return `
          <div class="slt-sym slt-sym-fish" aria-label="Fish">
            <svg class="slt-svg slt-svg-coral" viewBox="0 0 64 64" aria-hidden="true">
              <path d="M44 32 L56 20 L53 32 L56 44 Z" fill="#00e5ff" stroke="#b3f8ff" stroke-width="1.6" stroke-linejoin="round"/>
              <path d="M24 19 C30 11 39 12 43 21 Z" fill="#ff9f1c"/>
              <path d="M25 45 C31 53 39 52 42 43 Z" fill="#ff9f1c"/>
              <ellipse cx="29" cy="32" rx="18" ry="13.5" fill="#ffb703" stroke="#ffe599" stroke-width="2"/>
              <path d="M24 19 Q29 32 24 45" fill="none" stroke="#0b1524" stroke-width="3.6"/>
              <path d="M35 20 Q40 32 35 44" fill="none" stroke="#00e5ff" stroke-width="3.2"/>
              <circle cx="18" cy="29" r="3" fill="#ffffff"/>
              <circle cx="17.4" cy="29" r="1.5" fill="#07090d"/>
            </svg>
          </div>`;
      case 'CR':
        return `
          <div class="slt-sym slt-sym-crab" aria-label="Crab">
            <svg class="slt-svg slt-svg-coral" viewBox="0 0 64 64" aria-hidden="true">
              <path d="M18 28 C11 21 11 12 18 11 C21 14 19 18 16 19 C21 20 24 16 24 13 C26 19 24 25 21 29 Z" fill="#ff3b5c" stroke="#ff9eb0" stroke-width="1.5" stroke-linejoin="round"/>
              <path d="M46 28 C53 21 53 12 46 11 C43 14 45 18 48 19 C43 20 40 16 40 13 C38 19 40 25 43 29 Z" fill="#ff3b5c" stroke="#ff9eb0" stroke-width="1.5" stroke-linejoin="round"/>
              <path d="M16 39 L8 44 M18 44 L10 51 M48 39 L56 44 M46 44 L54 51" stroke="#ff5c78" stroke-width="3" stroke-linecap="round"/>
              <ellipse cx="32" cy="39" rx="17" ry="12.5" fill="#e62549" stroke="#ff8da1" stroke-width="2"/>
              <line x1="26" y1="27" x2="25" y2="21" stroke="#ff8da1" stroke-width="2.2" stroke-linecap="round"/>
              <line x1="38" y1="27" x2="39" y2="21" stroke="#ff8da1" stroke-width="2.2" stroke-linecap="round"/>
              <circle cx="25" cy="20" r="2.6" fill="#ffffff"/>
              <circle cx="39" cy="20" r="2.6" fill="#ffffff"/>
              <circle cx="25" cy="20" r="1.2" fill="#07090d"/>
              <circle cx="39" cy="20" r="1.2" fill="#07090d"/>
              <path d="M26 42 Q32 46 38 42" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.8" stroke-linecap="round"/>
            </svg>
          </div>`;
      case 'A':
        return renderCoralRankSvg('A', '#00e5ff', '#b8ff2c', '#0d2236');
      case 'K':
        return renderCoralRankSvg('K', '#ffd166', '#ffd166', '#211c14');
      case 'Q':
        return renderCoralRankSvg('Q', '#f472b6', '#fbcfe8', '#231426');
      case 'J':
        return renderCoralRankSvg('J', '#38bdf8', '#bae6fd', '#0f2033');
      case 'T':
      case '10':
        return renderCoralRankSvg('10', '#94a3b8', '#e2e8f0', '#141e2e');
      default:
        break;
    }
  }

  // --- COMET DIAL SYMBOLS ---
  if (machine === 'comet') {
    switch (code) {
      case 'RO':
        return `
          <div class="slt-sym slt-sym-rocket" aria-label="Rocket">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <path d="M32 9 C40 16 43 27 42 40 H22 C21 27 24 16 32 9 Z" fill="#e7f1ff" stroke="#00e5ff" stroke-width="2" stroke-linejoin="round"/>
              <path d="M22 33 L13 43 L22 42 Z" fill="#ff3b5c"/>
              <path d="M42 33 L51 43 L42 42 Z" fill="#ff3b5c"/>
              <circle cx="32" cy="25" r="5" fill="#0b1424" stroke="#00e5ff" stroke-width="2"/>
              <path d="M27 42 L32 55 L37 42 Z" fill="#b8ff2c"/>
              <path d="M29.5 42 L32 50 L34.5 42 Z" fill="#ffffff"/>
            </svg>
          </div>`;
      case 'PN':
        return `
          <div class="slt-sym slt-sym-planet" aria-label="Planet">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r="14" fill="#6f4ef2" stroke="#b5a2ff" stroke-width="1.8"/>
              <path d="M21 27 Q32 23 43 27" stroke="rgba(255,255,255,0.28)" stroke-width="2.2" fill="none"/>
              <path d="M20 35 Q32 39 44 35" stroke="rgba(0,229,255,0.35)" stroke-width="2.2" fill="none"/>
              <ellipse cx="32" cy="33" rx="25" ry="7.5" transform="rotate(-18 32 33)" fill="none" stroke="#00e5ff" stroke-width="2.6"/>
              <ellipse cx="32" cy="33" rx="21" ry="5.5" transform="rotate(-18 32 33)" fill="none" stroke="rgba(184,255,44,0.65)" stroke-width="1.2"/>
            </svg>
          </div>`;
      case 'MO':
        return `
          <div class="slt-sym slt-sym-moon" aria-label="Moon">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <path d="M39 14 A19 19 0 1 0 50 43 A14.5 14.5 0 1 1 39 14 Z" fill="#c9dcff" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
              <circle cx="24" cy="29" r="2.4" fill="rgba(76,102,148,0.45)"/>
              <circle cx="28" cy="40" r="1.8" fill="rgba(76,102,148,0.4)"/>
              <circle cx="44" cy="21" r="1.5" fill="#00e5ff"/>
            </svg>
          </div>`;
      case 'ST':
        return `
          <div class="slt-sym slt-sym-star" aria-label="Star">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <polygon points="32,10 38,24 53,26 42,36 45,51 32,43 19,51 22,36 11,26 26,24" fill="#ffd166" stroke="#fff2b8" stroke-width="2" stroke-linejoin="round"/>
              <polygon points="32,18 35.5,26.5 44,28 37.5,34 39,42.5 32,38 25,42.5 26.5,34 20,28 28.5,26.5" fill="rgba(255,255,255,0.28)"/>
            </svg>
          </div>`;
      case 'CO':
        return `
          <div class="slt-sym slt-sym-comet" aria-label="Comet Trigger">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <path d="M10 16 L36 30 L28 42 Z" fill="rgba(0,229,255,0.26)"/>
              <path d="M14 13 L42 33" stroke="#00e5ff" stroke-width="3" stroke-linecap="round"/>
              <path d="M11 24 L37 38" stroke="#b8ff2c" stroke-width="2.2" stroke-linecap="round"/>
              <path d="M22 12 L43 29" stroke="rgba(255,255,255,0.65)" stroke-width="1.6" stroke-linecap="round"/>
              <circle cx="43" cy="41" r="10.5" fill="#b8ff2c" stroke="#ffffff" stroke-width="2.2"/>
              <circle cx="41" cy="39" r="4" fill="#ffffff"/>
              <text x="43" y="44" text-anchor="middle" fill="#07090d" font-family="JetBrains Mono, monospace" font-weight="800" font-size="8.5">DX</text>
            </svg>
          </div>`;
      default:
        break;
    }
  }

  // --- VAULT RUSH SYMBOLS ---
  if (machine === 'vault') {
    switch (code) {
      case 'VA':
        return `
          <div class="slt-sym slt-sym-vault" aria-label="Vault">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <rect x="9" y="9" width="46" height="46" rx="10" fill="#182233" stroke="#ffd166" stroke-width="2.4"/>
              <circle cx="32" cy="32" r="15" fill="#0c121d" stroke="#00e5ff" stroke-width="2.2"/>
              <circle cx="32" cy="32" r="4.5" fill="#b8ff2c"/>
              <line x1="32" y1="18" x2="32" y2="27" stroke="#ffd166" stroke-width="2.6" stroke-linecap="round"/>
              <line x1="32" y1="37" x2="32" y2="46" stroke="#ffd166" stroke-width="2.6" stroke-linecap="round"/>
              <line x1="18" y1="32" x2="27" y2="32" stroke="#ffd166" stroke-width="2.6" stroke-linecap="round"/>
              <line x1="37" y1="32" x2="46" y2="32" stroke="#ffd166" stroke-width="2.6" stroke-linecap="round"/>
            </svg>
          </div>`;
      case 'GM':
        return `
          <div class="slt-sym slt-sym-gem" aria-label="Gem">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <polygon points="20,14 44,14 55,27 32,53 9,27" fill="#00c7e6" stroke="#b8f6ff" stroke-width="2" stroke-linejoin="round"/>
              <polygon points="20,14 44,14 39,27 25,27" fill="rgba(255,255,255,0.42)"/>
              <polygon points="25,27 39,27 32,53" fill="rgba(255,255,255,0.18)"/>
              <line x1="9" y1="27" x2="55" y2="27" stroke="#b8f6ff" stroke-width="1.6"/>
            </svg>
          </div>`;
      case 'BG':
        return `
          <div class="slt-sym slt-sym-bag" aria-label="Money Bag">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <path d="M24 14 L29 21 H35 L40 14 L35 12 H29 Z" fill="#17b86a" stroke="#75f0b2" stroke-width="1.6" stroke-linejoin="round"/>
              <rect x="24" y="20" width="16" height="4.5" rx="2" fill="#ffd166"/>
              <path d="M24 24 C14 30 13 46 21 51 C26 54 38 54 43 51 C51 46 50 30 40 24 Z" fill="#129958" stroke="#68e8a8" stroke-width="1.8"/>
              <text x="32" y="44" text-anchor="middle" fill="#b8ff2c" font-family="Space Grotesk, sans-serif" font-weight="800" font-size="16">T</text>
            </svg>
          </div>`;
      case 'CN':
        return `
          <div class="slt-sym slt-sym-coin" aria-label="Coin">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r="20" fill="#e8ab20" stroke="#ffe799" stroke-width="2.4"/>
              <circle cx="32" cy="32" r="14.5" fill="#c98910" stroke="rgba(255,244,196,0.55)" stroke-width="1.4" stroke-dasharray="3 2"/>
              <polygon points="32,21 38,32 32,43 26,32" fill="#fff0b3"/>
            </svg>
          </div>`;
      case 'KY':
        return `
          <div class="slt-sym slt-sym-key" aria-label="Vault Key">
            <svg class="slt-svg" viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="22" cy="32" r="10.5" fill="none" stroke="#ffd166" stroke-width="4.2"/>
              <circle cx="22" cy="32" r="4" fill="#00e5ff"/>
              <line x1="32" y1="32" x2="53" y2="32" stroke="#ffd166" stroke-width="4.2" stroke-linecap="round"/>
              <line x1="44" y1="32" x2="44" y2="41" stroke="#ffd166" stroke-width="3.6" stroke-linecap="round"/>
              <line x1="51" y1="32" x2="51" y2="39" stroke="#ffd166" stroke-width="3.6" stroke-linecap="round"/>
            </svg>
          </div>`;
      default:
        break;
    }
  }

  return `<div class="slt-sym slt-sym-fallback slt-mono"><span>${escapeHtml(formatSymbolLabel(code))}</span></div>`;
}

// ============================================================================
// 3. SCOPED STYLES (EVERY CLASS PREFIXED WITH "slt-")
// ============================================================================

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.slt-root {
  --slt-bg: #07090d;
  --slt-glass: rgba(16, 21, 31, 0.82);
  --slt-border: rgba(255, 255, 255, 0.09);
  --slt-border-strong: rgba(255, 255, 255, 0.16);
  --slt-lime: #b8ff2c;
  --slt-cyan: #00e5ff;
  --slt-red: #ff3b5c;
  --slt-amber: #ffd166;
  --slt-text: #f3f6fb;
  --slt-muted: #8b96a9;
  --slt-calm: #9aa7bc;
  --slt-cell-h: 74px;
  --slt-win-color: #b8ff2c;

  position: relative;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: var(--slt-text);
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
.slt-root *, .slt-root *::before, .slt-root *::after {
  box-sizing: border-box;
}
.slt-root[data-machine="coral"] {
  --slt-cell-h: 62px;
}
.slt-mono {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}
.slt-display {
  font-family: 'Space Grotesk', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
}

/* HUD Bar */
.slt-hud {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 16px;
  background: var(--slt-glass);
  border: 1px solid var(--slt-border);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}
.slt-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.slt-stat-right {
  align-items: flex-end;
  text-align: right;
}
.slt-stat-label {
  font-size: 10px;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--slt-muted);
  font-weight: 600;
}
.slt-stat-val {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.slt-val-balance { color: var(--slt-lime); }
.slt-val-stake { color: var(--slt-cyan); }

.slt-info-btn {
  height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--slt-border-strong);
  background: rgba(255, 255, 255, 0.045);
  color: #d6dfee;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  transition: border-color 0.18s ease, background 0.18s ease, color 0.18s ease;
}
.slt-info-btn:hover {
  border-color: rgba(0, 229, 255, 0.5);
  color: var(--slt-cyan);
  background: rgba(0, 229, 255, 0.08);
}
.slt-info-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1.4px solid currentColor;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 9px;
  font-weight: 800;
  line-height: 1;
}

/* Cabinet Container (Theme Per Machine) */
.slt-cabinet {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 11px;
  border-radius: 20px;
  border: 1px solid var(--slt-border);
  background:
    radial-gradient(circle at 50% 0%, rgba(0, 229, 255, 0.1), transparent 55%),
    rgba(11, 15, 23, 0.94);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  overflow: hidden;
  transition: border-color 0.28s ease, box-shadow 0.28s ease, background 0.38s ease;
}
.slt-root[data-machine="fruit"] .slt-cabinet {
  background:
    radial-gradient(circle at 50% 0%, rgba(255, 59, 92, 0.14), transparent 52%),
    radial-gradient(circle at 85% 100%, rgba(184, 255, 44, 0.08), transparent 48%),
    linear-gradient(180deg, rgba(20, 22, 34, 0.94), rgba(9, 12, 19, 0.97));
  border-color: rgba(255, 209, 102, 0.22);
}
.slt-root[data-machine="comet"] .slt-cabinet {
  background:
    radial-gradient(circle at 50% 12%, rgba(0, 229, 255, 0.16), transparent 56%),
    radial-gradient(circle at 18% 82%, rgba(111, 78, 242, 0.16), transparent 52%),
    linear-gradient(180deg, rgba(11, 16, 30, 0.96), rgba(7, 9, 15, 0.98));
  border-color: rgba(0, 229, 255, 0.26);
}
.slt-root[data-machine="vault"] .slt-cabinet {
  background:
    radial-gradient(circle at 50% 0%, rgba(255, 209, 102, 0.16), transparent 50%),
    radial-gradient(circle at 15% 100%, rgba(0, 229, 255, 0.08), transparent 46%),
    linear-gradient(180deg, rgba(17, 22, 31, 0.96), rgba(9, 12, 18, 0.98));
  border-color: rgba(255, 209, 102, 0.28);
}

/* Coral Coast: Sunlit Reef Water -> Deeper Abyssal Free Spins Water */
.slt-root[data-machine="coral"] .slt-cabinet {
  background:
    radial-gradient(circle at 50% -10%, rgba(0, 229, 255, 0.26), transparent 56%),
    radial-gradient(circle at 88% 95%, rgba(18, 184, 106, 0.14), transparent 50%),
    linear-gradient(180deg, rgba(8, 30, 46, 0.96), rgba(6, 14, 24, 0.98));
  border-color: rgba(0, 229, 255, 0.34);
  box-shadow: inset 0 1px 0 rgba(143, 247, 255, 0.16);
}
.slt-root[data-machine="coral"] .slt-window-wrap {
  background: linear-gradient(180deg, rgba(4, 15, 26, 0.96), rgba(6, 20, 32, 0.96));
  border-color: rgba(0, 229, 255, 0.24);
}
.slt-root[data-machine="coral"] .slt-reel {
  background: linear-gradient(180deg, #071422 0%, #0d2236 48%, #071422 100%);
  border-color: rgba(0, 229, 255, 0.1);
}
.slt-root[data-machine="coral"].slt-freespins .slt-cabinet {
  background:
    radial-gradient(circle at 50% -6%, rgba(0, 229, 255, 0.3), transparent 52%),
    radial-gradient(circle at 18% 100%, rgba(184, 255, 44, 0.16), transparent 50%),
    linear-gradient(180deg, rgba(2, 12, 28, 0.99), rgba(2, 6, 16, 1));
  border-color: rgba(0, 229, 255, 0.68);
  box-shadow: 0 0 30px rgba(0, 229, 255, 0.22), inset 0 0 26px rgba(0, 229, 255, 0.12);
}
.slt-root[data-machine="coral"].slt-freespins .slt-window-wrap {
  background: linear-gradient(180deg, rgba(2, 8, 18, 0.98), rgba(3, 13, 28, 0.98));
  border-color: rgba(184, 255, 44, 0.42);
}
.slt-root[data-machine="coral"].slt-freespins .slt-reel {
  background: linear-gradient(180deg, #030a16 0%, #07182e 50%, #030a16 100%);
  border-color: rgba(0, 229, 255, 0.18);
}

/* Subtle Ocean Water Caustic Strip (Coral Coast only) */
.slt-ocean-crest {
  display: none;
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: linear-gradient(90deg, transparent, rgba(0, 229, 255, 0.7), rgba(184, 255, 44, 0.6), transparent);
  opacity: 0.7;
  pointer-events: none;
}
.slt-root[data-machine="coral"] .slt-ocean-crest {
  display: block;
}
.slt-root[data-machine="coral"].slt-freespins .slt-ocean-crest {
  height: 4px;
  opacity: 1;
  background: linear-gradient(90deg, #00e5ff, #b8ff2c, #00e5ff);
}

/* Cabinet Marquee Header */
.slt-marquee {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 2px 3px 0;
}
.slt-machine-title {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.slt-machine-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--slt-lime);
  box-shadow: 0 0 10px var(--slt-lime);
}
.slt-root[data-machine="comet"] .slt-machine-dot,
.slt-root[data-machine="coral"] .slt-machine-dot {
  background: var(--slt-cyan);
  box-shadow: 0 0 10px var(--slt-cyan);
}
.slt-root[data-machine="vault"] .slt-machine-dot {
  background: var(--slt-amber);
  box-shadow: 0 0 10px var(--slt-amber);
}
.slt-machine-badge {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.07em;
  padding: 3px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.11);
  color: var(--slt-muted);
}

/* Coral Coast Free Spins Banner */
.slt-fs-banner {
  display: none;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 11px;
  border-radius: 13px;
  background: linear-gradient(90deg, rgba(0, 229, 255, 0.2), rgba(184, 255, 44, 0.12));
  border: 1px solid rgba(0, 229, 255, 0.52);
  box-shadow: 0 0 18px rgba(0, 229, 255, 0.14);
}
.slt-fs-banner-show {
  display: flex;
}
.slt-fs-left {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.slt-fs-title {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--slt-cyan);
}
.slt-fs-count {
  font-size: 13px;
  font-weight: 700;
  color: #ffffff;
}
.slt-fs-mult {
  padding: 4px 11px;
  border-radius: 999px;
  background: linear-gradient(135deg, #c6ff47, #98e619);
  color: #07090d;
  font-size: 12.5px;
  font-weight: 800;
  letter-spacing: 0.04em;
  box-shadow: 0 0 14px rgba(184, 255, 44, 0.35);
}

/* Vault Rush Shared Jackpot Header */
.slt-jackpot-bar {
  display: none;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 9px 12px;
  border-radius: 14px;
  background:
    radial-gradient(circle at 50% 0%, rgba(255, 209, 102, 0.22), transparent 72%),
    linear-gradient(180deg, rgba(24, 29, 40, 0.94), rgba(11, 14, 21, 0.96));
  border: 1px solid rgba(255, 209, 102, 0.42);
  box-shadow: inset 0 0 18px rgba(255, 209, 102, 0.08);
  position: relative;
  overflow: hidden;
}
.slt-root[data-machine="vault"] .slt-jackpot-bar {
  display: flex;
}
/* A slow light sweep across the jackpot, the same as on its lobby tile. It never reacts to a spin. */
.slt-jackpot-bar::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(110deg, transparent 35%, rgba(255, 224, 138, 0.14) 50%, transparent 65%);
  transform: translateX(-120%);
  animation: sltJpShine 6s ease-in-out infinite;
}
@keyframes sltJpShine {
  0%, 60% { transform: translateX(-120%); }
  85%, 100% { transform: translateX(120%); }
}
.slt-jackpot-label {
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--slt-amber);
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.slt-jackpot-live {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--slt-lime);
  box-shadow: 0 0 8px var(--slt-lime);
  animation: sltJpLive 2s ease-in-out infinite;
}
@keyframes sltJpLive {
  50% { opacity: 0.35; }
}
.slt-jackpot-val {
  font-size: 24px;
  font-weight: 800;
  letter-spacing: 0.01em;
  color: #fff6d6;
  text-shadow: 0 0 18px rgba(255, 209, 102, 0.36);
}

/* Comet Dial 12-Segment Prize Wheel Stage */
.slt-dial-panel {
  display: none;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 8px 10px 6px;
  border-radius: 15px;
  background:
    radial-gradient(circle at 50% 50%, rgba(0, 229, 255, 0.12), rgba(7, 10, 18, 0.92) 70%);
  border: 1px solid rgba(0, 229, 255, 0.24);
  transition: border-color 0.25s ease, box-shadow 0.25s ease;
}
.slt-root[data-machine="comet"] .slt-dial-panel {
  display: flex;
}
.slt-dial-panel.slt-dial-active {
  border-color: rgba(184, 255, 44, 0.65);
  box-shadow: 0 0 24px rgba(0, 229, 255, 0.2);
}
.slt-dial-wrap {
  position: relative;
  width: 176px;
  height: 176px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.slt-dial-pointer {
  position: absolute;
  top: -3px;
  left: 50%;
  transform: translateX(-50%);
  width: 0;
  height: 0;
  border-left: 8px solid transparent;
  border-right: 8px solid transparent;
  border-top: 14px solid var(--slt-lime);
  filter: drop-shadow(0 2px 6px rgba(184, 255, 44, 0.65));
  z-index: 4;
}
.slt-dial-svg {
  width: 100%;
  height: 100%;
  display: block;
}
.slt-dial-rotor {
  transform-origin: 110px 110px;
  will-change: transform;
}
.slt-dial-hub-val {
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-weight: 800;
  fill: #ffffff;
}
.slt-dial-hub-sub {
  font-family: 'Space Grotesk', sans-serif;
  font-weight: 700;
  fill: #00e5ff;
  letter-spacing: 0.08em;
}
.slt-dial-caption {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--slt-muted);
}

/* Reel Window & Reels */
.slt-window-wrap {
  position: relative;
  padding: 6px;
  border-radius: 15px;
  background: linear-gradient(180deg, rgba(4, 6, 10, 0.96), rgba(10, 14, 22, 0.96));
  border: 1.5px solid rgba(255, 255, 255, 0.12);
  box-shadow: inset 0 12px 24px rgba(0, 0, 0, 0.72), inset 0 -12px 24px rgba(0, 0, 0, 0.72);
  overflow: hidden;
  transition: border-color 0.28s ease, box-shadow 0.28s ease;
}
.slt-window-scatter {
  border-color: rgba(255, 209, 102, 0.62) !important;
  box-shadow: inset 0 0 24px rgba(255, 209, 102, 0.16), 0 0 20px rgba(255, 209, 102, 0.18);
}
.slt-reels {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  height: calc(var(--slt-cell-h) * 3);
}
.slt-root[data-machine="coral"] .slt-reels {
  grid-template-columns: repeat(5, 1fr);
  gap: 4px;
}

.slt-reel {
  position: relative;
  height: 100%;
  border-radius: 10px;
  background: linear-gradient(180deg, #0b1019 0%, #141c2b 48%, #0b1019 100%);
  border: 1px solid rgba(255, 255, 255, 0.07);
  overflow: hidden;
}
.slt-reel-strip {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  will-change: transform;
  transform: translate3d(0, 0, 0);
}
.slt-reel-fast .slt-sym {
  filter: blur(1px);
  opacity: 0.88;
}

.slt-cell {
  width: 100%;
  height: var(--slt-cell-h);
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 5px;
  position: relative;
}
.slt-root[data-machine="coral"] .slt-cell {
  padding: 3px;
}
.slt-cell-win::after {
  content: '';
  position: absolute;
  inset: 3px;
  border-radius: 9px;
  border: 1.8px solid var(--slt-win-color);
  background: rgba(184, 255, 44, 0.11);
  box-shadow: 0 0 14px var(--slt-win-color);
  pointer-events: none;
  z-index: 2;
}

/* Pearl Chest 3+ Scatter Glow (independent of line highlights) */
.slt-cell-scatter::before {
  content: '';
  position: absolute;
  inset: 2px;
  border-radius: 10px;
  border: 1.8px solid var(--slt-amber);
  background: radial-gradient(circle at 50% 45%, rgba(255, 209, 102, 0.34), rgba(0, 229, 255, 0.14) 70%, transparent);
  box-shadow: 0 0 16px rgba(255, 209, 102, 0.55), inset 0 0 10px rgba(0, 229, 255, 0.35);
  pointer-events: none;
  z-index: 1;
  animation: sltScatterGlow 1.15s ease-in-out infinite alternate;
}
.slt-cell-scatter .slt-svg {
  filter: drop-shadow(0 0 8px rgba(255, 209, 102, 0.75));
}
@keyframes sltScatterGlow {
  from { opacity: 0.72; transform: scale(0.97); }
  to   { opacity: 1;    transform: scale(1.02); }
}

/* Reel Top/Bottom Depth Vignette */
.slt-vignette {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    rgba(4, 6, 10, 0.58) 0%,
    rgba(4, 6, 10, 0.05) 22%,
    rgba(4, 6, 10, 0) 50%,
    rgba(4, 6, 10, 0.05) 78%,
    rgba(4, 6, 10, 0.58) 100%
  );
  z-index: 3;
}

/* Middle Payline Guide (3-Reel Machines) */
.slt-midline {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: var(--slt-cell-h);
  transform: translateY(-50%);
  pointer-events: none;
  z-index: 4;
  border-top: 1px solid rgba(0, 229, 255, 0.16);
  border-bottom: 1px solid rgba(0, 229, 255, 0.16);
  transition: border-color 0.22s ease, box-shadow 0.22s ease;
}
.slt-root[data-machine="coral"] .slt-midline {
  display: none;
}
.slt-midline::before,
.slt-midline::after {
  content: '';
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 0;
  height: 0;
}
.slt-midline::before {
  left: 1px;
  border-top: 5px solid transparent;
  border-bottom: 5px solid transparent;
  border-left: 7px solid var(--slt-cyan);
}
.slt-midline::after {
  right: 1px;
  border-top: 5px solid transparent;
  border-bottom: 5px solid transparent;
  border-right: 7px solid var(--slt-cyan);
}
.slt-midline-win {
  border-color: rgba(184, 255, 44, 0.72);
  box-shadow: inset 0 0 18px rgba(184, 255, 44, 0.14);
}
.slt-midline-win::before { border-left-color: var(--slt-lime); }
.slt-midline-win::after { border-right-color: var(--slt-lime); }

/* Multi-Line SVG Overlay (Coral Coast) */
.slt-lines-svg {
  position: absolute;
  inset: 6px;
  width: calc(100% - 12px);
  height: calc(100% - 12px);
  pointer-events: none;
  z-index: 5;
}
.slt-line-badge {
  position: absolute;
  top: 8px;
  right: 8px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(5, 10, 18, 0.92);
  border: 1px solid rgba(184, 255, 44, 0.65);
  color: var(--slt-lime);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.03em;
  z-index: 6;
  display: none;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.6);
}
.slt-line-badge-show {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

/* Symbol Containers */
.slt-sym {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  z-index: 2;
}
.slt-svg {
  width: 56px;
  height: 56px;
  max-width: 100%;
  max-height: 100%;
  display: block;
  filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.5));
}
.slt-svg-coral {
  width: 52px;
  height: 52px;
}
.slt-sym-blank {
  width: 100%;
  height: 100%;
}
.slt-sym-fallback {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 800;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.05);
}

/* Status Banner */
.slt-banner {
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
  color: var(--slt-muted);
  transition: background 0.22s ease, border-color 0.22s ease, color 0.22s ease;
}
.slt-banner[data-tone="info"] {
  color: #d0d9e8;
  border-color: rgba(0, 229, 255, 0.24);
  background: rgba(0, 229, 255, 0.06);
}
.slt-banner[data-tone="warn"] {
  color: var(--slt-amber);
  border-color: rgba(255, 209, 102, 0.34);
  background: rgba(255, 209, 102, 0.08);
}
.slt-banner[data-tone="win"] {
  color: var(--slt-lime);
  border-color: rgba(184, 255, 44, 0.45);
  background: linear-gradient(90deg, rgba(184, 255, 44, 0.14), rgba(0, 229, 255, 0.06));
  box-shadow: 0 0 18px rgba(184, 255, 44, 0.12);
}
.slt-banner[data-tone="loss"] {
  color: var(--slt-calm);
  border-color: rgba(154, 167, 188, 0.22);
  background: rgba(154, 167, 188, 0.06);
}
.slt-banner-main {
  font-weight: 600;
  letter-spacing: -0.01em;
}
.slt-banner-sub {
  font-size: 11px;
  opacity: 0.85;
  white-space: nowrap;
}

/* Stake Selector + Spin Controls */
.slt-controls {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.slt-stake-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 15px;
  background: var(--slt-glass);
  border: 1px solid var(--slt-border);
}
.slt-stake-label {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--slt-muted);
  flex-shrink: 0;
}
.slt-stakes {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
}
.slt-stakes::-webkit-scrollbar { display: none; }
.slt-stake-btn {
  min-width: 40px;
  height: 32px;
  padding: 0 9px;
  border-radius: 10px;
  border: 1px solid var(--slt-border-strong);
  background: rgba(255, 255, 255, 0.045);
  color: #dce4f2;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
  transition: transform 0.14s ease, border-color 0.18s ease, background 0.18s ease, color 0.18s ease, opacity 0.18s ease;
}
.slt-stake-btn:active:not(:disabled) {
  transform: scale(0.95);
}
.slt-stake-active {
  border-color: var(--slt-cyan);
  background: rgba(0, 229, 255, 0.14);
  color: var(--slt-cyan);
  box-shadow: 0 0 0 1px rgba(0, 229, 255, 0.25);
}
.slt-stake-btn:disabled {
  opacity: 0.38;
  cursor: not-allowed;
}

.slt-spin-btn {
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
  transition: transform 0.13s ease, opacity 0.18s ease, box-shadow 0.18s ease, background 0.25s ease;
}
.slt-root.slt-freespins .slt-spin-btn {
  background: linear-gradient(135deg, #00e5ff, #b8ff2c);
  border-color: rgba(0, 229, 255, 0.85);
  box-shadow: 0 6px 22px rgba(0, 229, 255, 0.32);
}
.slt-spin-btn:hover:not(:disabled) {
  box-shadow: 0 8px 24px rgba(184, 255, 44, 0.36);
}
.slt-spin-btn:active:not(:disabled) {
  transform: scale(0.98);
}
.slt-spin-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
  box-shadow: none;
}

/* Vault Rush Big Jackpot Celebration Overlay */
.slt-jp-overlay {
  position: absolute;
  inset: 0;
  z-index: 15;
  display: none;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 18px;
  text-align: center;
  background:
    radial-gradient(circle at 50% 45%, rgba(255, 209, 102, 0.28), rgba(7, 9, 13, 0.94) 72%);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  animation: sltJpFade 0.28s ease;
}
.slt-jp-overlay-show {
  display: flex;
}
.slt-jp-kicker {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--slt-amber);
}
.slt-jp-title {
  font-size: 28px;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: var(--slt-lime);
  text-shadow: 0 0 24px rgba(184, 255, 44, 0.55);
  animation: sltJpPulse 1.1s ease-in-out infinite alternate;
}
.slt-jp-amount {
  font-size: 30px;
  font-weight: 800;
  color: #ffffff;
  text-shadow: 0 0 22px rgba(255, 209, 102, 0.55);
}
.slt-jp-dismiss {
  margin-top: 6px;
  height: 36px;
  padding: 0 18px;
  border-radius: 999px;
  border: 1px solid rgba(255, 209, 102, 0.65);
  background: rgba(255, 209, 102, 0.16);
  color: #fff6d6;
  font-family: 'Space Grotesk', sans-serif;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  cursor: pointer;
}
@keyframes sltJpFade {
  from { opacity: 0; transform: scale(0.96); }
  to { opacity: 1; transform: scale(1); }
}
@keyframes sltJpPulse {
  from { transform: scale(1); }
  to { transform: scale(1.06); }
}

/* Paytable Modal Overlay */
.slt-modal-backdrop {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: none;
  align-items: center;
  justify-content: center;
  padding: 12px;
  border-radius: 18px;
  background: rgba(5, 7, 11, 0.86);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}
.slt-modal-open {
  display: flex;
}
.slt-modal {
  width: 100%;
  max-height: 92%;
  border-radius: 16px;
  background: rgba(16, 22, 33, 0.98);
  border: 1px solid var(--slt-border-strong);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.7);
}
.slt-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 14px;
  border-bottom: 1px solid var(--slt-border);
}
.slt-modal-title {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.slt-modal-close {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid var(--slt-border-strong);
  background: rgba(255, 255, 255, 0.05);
  color: var(--slt-text);
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
}
.slt-modal-sub {
  padding: 7px 14px 4px;
  font-size: 11px;
  color: var(--slt-muted);
}
.slt-paytable-body {
  padding: 6px 14px 12px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.slt-pay-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 9px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 12px;
}
.slt-pay-label {
  color: #e4ecf8;
  font-weight: 600;
}
.slt-pay-val {
  color: var(--slt-lime);
  font-weight: 700;
}
.slt-pay-empty {
  font-size: 12px;
  color: var(--slt-muted);
  padding: 10px 0;
  text-align: center;
}

@media (prefers-reduced-motion: reduce) {
  .slt-reel-fast .slt-sym { filter: none; opacity: 1; }
  .slt-jp-overlay, .slt-jp-title, .slt-cell-scatter::before, .slt-jackpot-live { animation: none !important; }
  .slt-jackpot-bar::after { display: none; }
  .slt-cabinet, .slt-window-wrap, .slt-banner, .slt-spin-btn, .slt-stake-btn, .slt-midline { transition: none !important; }
}
`;
  document.head.appendChild(style);
}

// ============================================================================
// 4. COMET DIAL SVG WHEEL BUILDER
// ============================================================================

function buildDialSvgMarkup() {
  const cx = 110;
  const cy = 110;
  const rOuter = 98;
  const rInner = 34;
  const count = DIAL_MULTIPLIERS.length; // 12
  const sliceDeg = 360 / count;          // 30

  let wedges = '';
  for (let i = 0; i < count; i++) {
    const midDeg = -90 + i * sliceDeg;
    const a0 = ((midDeg - sliceDeg / 2) * Math.PI) / 180;
    const a1 = ((midDeg + sliceDeg / 2) * Math.PI) / 180;
    const x0 = cx + Math.cos(a0) * rOuter;
    const y0 = cy + Math.sin(a0) * rOuter;
    const x1 = cx + Math.cos(a1) * rOuter;
    const y1 = cy + Math.sin(a1) * rOuter;
    const xi1 = cx + Math.cos(a1) * rInner;
    const yi1 = cy + Math.sin(a1) * rInner;
    const xi0 = cx + Math.cos(a0) * rInner;
    const yi0 = cy + Math.sin(a0) * rInner;

    const mult = DIAL_MULTIPLIERS[i];
    let fill = i % 2 === 0 ? '#141e33' : '#0f1728';
    let txtColor = '#dce8fb';
    if (mult === 50) {
      fill = '#2e1f14';
      txtColor = '#ffd166';
    } else if (mult >= 20) {
      fill = '#152922';
      txtColor = '#b8ff2c';
    } else if (mult >= 10) {
      fill = '#0f2433';
      txtColor = '#00e5ff';
    }

    const d = [
      `M ${x0.toFixed(2)} ${y0.toFixed(2)}`,
      `A ${rOuter} ${rOuter} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`,
      `L ${xi1.toFixed(2)} ${yi1.toFixed(2)}`,
      `A ${rInner} ${rInner} 0 0 0 ${xi0.toFixed(2)} ${yi0.toFixed(2)}`,
      'Z',
    ].join(' ');

    const textR = 71;
    const midRad = (midDeg * Math.PI) / 180;
    const tx = cx + Math.cos(midRad) * textR;
    const ty = cy + Math.sin(midRad) * textR;
    const rot = midDeg + 90;

    wedges += `
      <path d="${d}" fill="${fill}" stroke="rgba(0,229,255,0.28)" stroke-width="1.2" data-dial-seg="${i}"/>
      <text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" text-anchor="middle" dominant-baseline="central"
        transform="rotate(${rot.toFixed(2)} ${tx.toFixed(2)} ${ty.toFixed(2)})"
        fill="${txtColor}" font-family="JetBrains Mono, monospace" font-weight="800" font-size="11.5">${mult}x</text>
    `;
  }

  return `
    <svg class="slt-dial-svg" viewBox="0 0 220 220" aria-label="Comet 12-segment prize dial">
      <circle cx="${cx}" cy="${cy}" r="103" fill="#090d16" stroke="rgba(0,229,255,0.45)" stroke-width="2"/>
      <g class="slt-dial-rotor" data-el="dial-rotor">
        ${wedges}
        <circle cx="${cx}" cy="${cy}" r="${rOuter}" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1.5"/>
      </g>
      <circle cx="${cx}" cy="${cy}" r="${rInner}" fill="#0a0f1a" stroke="#00e5ff" stroke-width="2"/>
      <text x="${cx}" y="${cy - 4}" text-anchor="middle" dominant-baseline="central" font-size="15" class="slt-dial-hub-val" data-el="dial-hub-val">DIAL</text>
      <text x="${cx}" y="${cy + 12}" text-anchor="middle" dominant-baseline="central" font-size="7.5" class="slt-dial-hub-sub" data-el="dial-hub-sub">2x to 50x</text>
    </svg>
  `;
}

// ============================================================================
// 5. PUBLIC MOUNT API
// ============================================================================

export function mount(container, handlers = {}, options = {}) {
  if (!container) {
    throw new Error('slots.mount(container, handlers, { machine }) requires a valid DOM container element.');
  }

  injectStyles();

  const machineKey = options && options.machine && MACHINE_CONFIG[options.machine]
    ? options.machine
    : 'fruit';
  const cfg = MACHINE_CONFIG[machineKey];
  const currency = options && options.currency !== undefined ? options.currency : 'T';

  let stakes = Array.isArray(options.stakes) && options.stakes.length ? [...options.stakes] : [...DEFAULT_STAKES];
  let currentStake = stakes.includes(options.initialStake) ? options.initialStake : stakes[0];
  let balance = 0;
  let paytableRows = [];
  let spinCounter = 0;

  // Hourbook: the app can hand in where the reels rest (its last result, or a spot that shows no win).
  const fromApp = Array.isArray(options.initialGrid) && options.initialGrid.length === cfg.reels
    && options.initialGrid.every((col) => Array.isArray(col) && col.length >= 3)
    ? options.initialGrid.map((col) => [String(col[0]), String(col[1]), String(col[2])])
    : null;
  const baseGrid = fromApp || cfg.initialGrid;
  let currentGrid = baseGrid.map((col) => [...col]);
  let stakeMax = Infinity;

  const actionState = {
    spin: true,
    stake: true,
  };

  // Animation lifecycle handles
  let spinGen = 0;
  let dialGen = 0;
  let dialAngleDeg = 0;
  let jackpotCurrent = 0;
  let jackpotRaf = null;
  let activeRafs = new Set();
  let lineCycleTimer = null;

  const mqlReduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reducedMotionOverride = null;
  const isReducedMotion = () => (
    reducedMotionOverride !== null ? reducedMotionOverride : Boolean(mqlReduced && mqlReduced.matches)
  );

  function trackRaf(id) {
    activeRafs.add(id);
    return id;
  }

  function cancelAllRafs() {
    for (const id of activeRafs) cancelAnimationFrame(id);
    activeRafs.clear();
    if (jackpotRaf !== null) {
      cancelAnimationFrame(jackpotRaf);
      jackpotRaf = null;
    }
  }

  function clearLineCycle() {
    if (lineCycleTimer !== null) {
      clearInterval(lineCycleTimer);
      lineCycleTimer = null;
    }
  }

  // --- Build DOM ---
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'slt-root';
  root.dataset.machine = cfg.id;

  const reelsHtml = Array.from({ length: cfg.reels }, (_, idx) => (
    `<div class="slt-reel" data-reel="${idx}"><div class="slt-reel-strip" data-strip="${idx}"></div></div>`
  )).join('');

  root.innerHTML = `
    <div class="slt-hud">
      <div class="slt-stat">
        <span class="slt-stat-label">Balance</span>
        <span class="slt-stat-val slt-val-balance slt-mono" data-el="balance">0 ${currency}</span>
      </div>
      <button type="button" class="slt-info-btn slt-display" data-el="btn-info" aria-label="Open paytable">
        <span class="slt-info-dot">i</span>
        <span>Paytable</span>
      </button>
      <div class="slt-stat slt-stat-right">
        <span class="slt-stat-label">Stake</span>
        <span class="slt-stat-val slt-val-stake slt-mono" data-el="stake">${formatAmount(currentStake, currency)}</span>
      </div>
    </div>

    <div class="slt-cabinet" data-el="cabinet">
      <div class="slt-ocean-crest" aria-hidden="true"></div>
      <div class="slt-marquee">
        <span class="slt-machine-title slt-display">
          <span class="slt-machine-dot"></span>
          <span>${cfg.name}</span>
        </span>
        <span class="slt-machine-badge slt-mono">${cfg.badge}</span>
      </div>

      <div class="slt-fs-banner" data-el="fs-banner" role="status">
        <div class="slt-fs-left">
          <span class="slt-fs-title slt-display">Free Spins · Deep Water</span>
          <span class="slt-fs-count slt-mono" data-el="fs-count">0 / 0 left</span>
        </div>
        <span class="slt-fs-mult slt-mono" data-el="fs-mult">3x</span>
      </div>

      <div class="slt-jackpot-bar" data-el="jp-bar" aria-live="polite">
        <span class="slt-jackpot-label slt-display">
          <span class="slt-jackpot-live"></span>
          <span>Shared Vault Jackpot</span>
        </span>
        <span class="slt-jackpot-val slt-mono" data-el="jp-val">0 ${currency}</span>
      </div>

      <div class="slt-dial-panel" data-el="dial-panel">
        <div class="slt-dial-wrap">
          <div class="slt-dial-pointer" aria-hidden="true"></div>
          ${buildDialSvgMarkup()}
        </div>
        <span class="slt-dial-caption slt-mono" data-el="dial-caption">Comet on Reel 3 triggers Prize Dial</span>
      </div>

      <div class="slt-window-wrap" data-el="window-wrap">
        <div class="slt-reels" data-el="reels">${reelsHtml}</div>
        <div class="slt-vignette" aria-hidden="true"></div>
        <div class="slt-midline" data-el="midline" aria-hidden="true"></div>
        <svg class="slt-lines-svg" data-el="lines-svg" viewBox="0 0 500 300" preserveAspectRatio="none" aria-hidden="true"></svg>
        <span class="slt-line-badge slt-mono" data-el="line-badge"></span>
      </div>

      <div class="slt-banner" data-el="banner" data-tone="neutral" role="status" aria-live="polite">
        <span class="slt-banner-main" data-el="banner-main">Ready to spin</span>
        <span class="slt-banner-sub slt-mono" data-el="banner-sub">${cfg.name}</span>
      </div>

      <div class="slt-jp-overlay" data-el="jp-overlay" role="dialog" aria-label="Jackpot celebration">
        <span class="slt-jp-kicker slt-display">Vault Unlocked</span>
        <span class="slt-jp-title slt-display">JACKPOT!</span>
        <span class="slt-jp-amount slt-mono" data-el="jp-win-val">0 ${currency}</span>
        <button type="button" class="slt-jp-dismiss" data-el="jp-dismiss">Continue</button>
      </div>
    </div>

    <div class="slt-controls">
      <div class="slt-stake-bar">
        <span class="slt-stake-label">Stake</span>
        <div class="slt-stakes" data-el="stakes" role="radiogroup" aria-label="Stake amounts"></div>
      </div>
      <button type="button" class="slt-spin-btn" data-el="btn-spin">Spin</button>
    </div>

    <div class="slt-modal-backdrop" data-el="modal-backdrop" role="dialog" aria-modal="true" aria-label="${cfg.name} Paytable">
      <div class="slt-modal">
        <div class="slt-modal-head">
          <span class="slt-modal-title slt-display">${cfg.name} Paytable</span>
          <button type="button" class="slt-modal-close" data-el="modal-close" aria-label="Close paytable">&times;</button>
        </div>
        <div class="slt-modal-sub">${cfg.paylineNote}</div>
        <div class="slt-paytable-body" data-el="paytable-body"></div>
      </div>
    </div>
  `;

  container.appendChild(root);

  const q = (sel) => root.querySelector(`[data-el="${sel}"]`);
  const elBalance = q('balance');
  const elStake = q('stake');
  const btnInfo = q('btn-info');
  const elFsBanner = q('fs-banner');
  const elFsCount = q('fs-count');
  const elFsMult = q('fs-mult');
  const elJpVal = q('jp-val');
  const elDialPanel = q('dial-panel');
  const elDialRotor = q('dial-rotor');
  const elDialHubVal = q('dial-hub-val');
  const elDialHubSub = q('dial-hub-sub');
  const elDialCaption = q('dial-caption');
  const elWindowWrap = q('window-wrap');
  const elMidline = q('midline');
  const elLinesSvg = q('lines-svg');
  const elLineBadge = q('line-badge');
  const elBanner = q('banner');
  const elBannerMain = q('banner-main');
  const elBannerSub = q('banner-sub');
  const elJpOverlay = q('jp-overlay');
  const elJpWinVal = q('jp-win-val');
  const btnJpDismiss = q('jp-dismiss');
  const elStakes = q('stakes');
  const btnSpin = q('btn-spin');
  const elModalBackdrop = q('modal-backdrop');
  const btnModalClose = q('modal-close');
  const elPaytableBody = q('paytable-body');

  const reelEls = Array.from(root.querySelectorAll('.slt-reel'));
  const stripEls = Array.from(root.querySelectorAll('.slt-reel-strip'));

  // --- Internal Render Helpers ---
  function getCellHeight() {
    return cfg.id === 'coral' ? 62 : 74;
  }

  function renderStaticReel(reelIndex, symbols) {
    const strip = stripEls[reelIndex];
    if (!strip) return;
    strip.style.transform = 'translate3d(0, 0, 0)';
    strip.innerHTML = symbols.slice(0, 3).map((sym, rowIdx) => (
      `<div class="slt-cell" data-row="${rowIdx}">${renderSymbolMarkup(cfg.id, sym)}</div>`
    )).join('');
  }

  function renderAllStaticReels() {
    for (let r = 0; r < cfg.reels; r++) {
      renderStaticReel(r, currentGrid[r]);
    }
  }

  function clearCellWinHighlights() {
    root.querySelectorAll('.slt-cell-win').forEach((el) => el.classList.remove('slt-cell-win'));
    elMidline.classList.remove('slt-midline-win');
    root.style.setProperty('--slt-win-color', '#b8ff2c');
  }

  function clearScatterGlow() {
    root.querySelectorAll('.slt-cell-scatter').forEach((el) => el.classList.remove('slt-cell-scatter'));
    elWindowWrap.classList.remove('slt-window-scatter');
  }

  function applyCoralScatterGlow() {
    clearScatterGlow();
    if (cfg.id !== 'coral') return;
    const positions = [];
    for (let c = 0; c < cfg.reels; c++) {
      for (let r = 0; r < cfg.rows; r++) {
        const sym = String(currentGrid[c][r] ?? '').trim().toUpperCase();
        if (sym === 'S') positions.push([c, r]);
      }
    }
    if (positions.length >= 3) {
      elWindowWrap.classList.add('slt-window-scatter');
      for (const [c, r] of positions) {
        const cell = stripEls[c] && stripEls[c].querySelector(`.slt-cell[data-row="${r}"]`);
        if (cell) cell.classList.add('slt-cell-scatter');
      }
    }
  }

  function clearLines() {
    clearLineCycle();
    elLinesSvg.innerHTML = '';
    elLineBadge.classList.remove('slt-line-badge-show');
    elLineBadge.textContent = '';
    clearCellWinHighlights();
  }

  function renderStakes() {
    elStakes.innerHTML = '';
    stakes.forEach((val) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `slt-stake-btn slt-mono${Number(val) === Number(currentStake) ? ' slt-stake-active' : ''}`;
      btn.textContent = formatShort(val);
      btn.dataset.stake = String(val);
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
    btnSpin.disabled = !actionState.spin;
    elStakes.querySelectorAll('.slt-stake-btn').forEach((b) => {
      b.disabled = !actionState.stake || Number(b.dataset.stake) > stakeMax;
    });
  }

  function renderPaytable() {
    if (!paytableRows.length) {
      elPaytableBody.innerHTML = '<div class="slt-pay-empty">No paytable rows provided.</div>';
      return;
    }
    elPaytableBody.innerHTML = paytableRows.map((row) => {
      const label = Array.isArray(row) ? row[0] : (row && row.label);
      const pay = Array.isArray(row) ? row[1] : (row && row.pay);
      return `
        <div class="slt-pay-row">
          <span class="slt-pay-label">${escapeHtml(label)}</span>
          <span class="slt-pay-val slt-mono">${escapeHtml(pay)}</span>
        </div>`;
    }).join('');
  }

  function setBanner(mainText, subText = '', tone = 'neutral') {
    elBanner.dataset.tone = tone;
    elBannerMain.textContent = mainText;
    elBannerSub.textContent = subText;
  }

  function getDeterministicFiller(reelIndex, stepIndex) {
    let pool = cfg.strip;
    if (cfg.id === 'comet' && reelIndex === 2) pool = cfg.stripReel3;
    else if (cfg.id === 'coral' && reelIndex >= 1 && reelIndex <= 3) pool = cfg.stripMid;
    const idx = (stepIndex + reelIndex * 5 + spinCounter * 3) % pool.length;
    return pool[idx];
  }

  function highlightDialSegment(segIndex) {
    if (!elDialRotor) return;
    elDialRotor.querySelectorAll('[data-dial-seg]').forEach((path) => {
      const idx = Number(path.getAttribute('data-dial-seg'));
      if (idx === segIndex) {
        path.setAttribute('stroke', '#b8ff2c');
        path.setAttribute('stroke-width', '2.6');
      } else {
        path.setAttribute('stroke', 'rgba(0,229,255,0.28)');
        path.setAttribute('stroke-width', '1.2');
      }
    });
  }

  function drawSinglePayline(win, color, cyclePos, cycleTotal) {
    elLinesSvg.innerHTML = '';
    clearCellWinHighlights();
    if (!win || !Array.isArray(win.rows) || !win.rows.length) return;

    root.style.setProperty('--slt-win-color', color);

    const cols = cfg.reels;
    const colW = 500 / cols;
    const rowH = 300 / cfg.rows;

    const coords = win.rows.slice(0, cols).map((r, c) => {
      const clampedRow = Math.max(0, Math.min(cfg.rows - 1, Number(r) || 0));
      return {
        x: c * colW + colW / 2,
        y: clampedRow * rowH + rowH / 2,
        r: clampedRow,
        c,
      };
    });

    const matchCount = Math.max(1, Math.min(coords.length, Number(win.n) || coords.length));
    const fullPts = coords.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
    const winPts = coords.slice(0, matchCount).map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
    const nodesSvg = coords.slice(0, matchCount).map((pt) => (
      `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="6" fill="#07090d" stroke="${color}" stroke-width="2.6"/>`
    )).join('');

    elLinesSvg.innerHTML = `
      <polyline points="${fullPts}" fill="none" stroke="${color}" stroke-width="2.2" stroke-dasharray="6 5" stroke-linecap="round" stroke-linejoin="round" opacity="0.34"/>
      <polyline points="${winPts}" fill="none" stroke="${color}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity="0.26"/>
      <polyline points="${winPts}" fill="none" stroke="${color}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
      ${nodesSvg}
    `;

    for (let c = 0; c < matchCount; c++) {
      const r = coords[c].r;
      const cell = stripEls[c] && stripEls[c].querySelector(`.slt-cell[data-row="${r}"]`);
      if (cell) cell.classList.add('slt-cell-win');
    }

    const lineNum = win.line !== undefined ? `LINE ${win.line}` : 'WIN';
    const symLabel = win.sym ? ` · ${matchCount}x ${formatSymbolLabel(win.sym)}` : '';
    const countSuffix = cycleTotal > 1 ? ` (${cyclePos + 1}/${cycleTotal})` : '';
    elLineBadge.textContent = `${lineNum}${symLabel}${countSuffix}`;
    elLineBadge.style.borderColor = color;
    elLineBadge.style.color = color;
    elLineBadge.classList.add('slt-line-badge-show');
  }

  // --- Wire UI Events ---
  btnSpin.addEventListener('click', () => {
    if (btnSpin.disabled) return;
    elJpOverlay.classList.remove('slt-jp-overlay-show');
    if (typeof handlers.onSpin === 'function') handlers.onSpin();
  });

  btnInfo.addEventListener('click', () => {
    renderPaytable();
    elModalBackdrop.classList.add('slt-modal-open');
  });

  btnModalClose.addEventListener('click', () => {
    elModalBackdrop.classList.remove('slt-modal-open');
  });

  elModalBackdrop.addEventListener('click', (e) => {
    if (e.target === elModalBackdrop) {
      elModalBackdrop.classList.remove('slt-modal-open');
    }
  });

  btnJpDismiss.addEventListener('click', () => {
    elJpOverlay.classList.remove('slt-jp-overlay-show');
  });

  renderAllStaticReels();
  renderStakes();
  syncActionButtons();
  renderPaytable();

  // ============================================================================
  // 6. RETURNED MODULE API
  // ============================================================================

  const api = {
    /**
     * Spins all reels and stops left-to-right on the EXACT passed grid.
     * grid: array of reels, each reel [top, middle, bottom].
     * Returns a Promise that resolves once the rightmost reel stops.
     */
    spinTo(grid, opts = {}) {
      if (!Array.isArray(grid) || grid.length !== cfg.reels) {
        return Promise.reject(
          new Error(`spinTo expected ${cfg.reels} reels for "${cfg.id}", received ${Array.isArray(grid) ? grid.length : typeof grid}.`)
        );
      }

      const targetGrid = grid.map((col) => {
        if (!Array.isArray(col) || col.length < 3) {
          throw new Error('Each reel in grid must be [top, middle, bottom].');
        }
        return [col[0], col[1], col[2]];
      });

      spinGen += 1;
      const myGen = spinGen;
      spinCounter += 1;

      cancelAllRafs();
      clearLines();
      clearScatterGlow();
      elJpOverlay.classList.remove('slt-jp-overlay-show');
      if (cfg.id === 'comet') {
        elDialPanel.classList.remove('slt-dial-active');
      }

      const reduced = Boolean(opts.reducedMotion ?? isReducedMotion());
      const cellH = getCellHeight();
      const baseDur = Math.max(120, Number(opts.duration) || (reduced ? 140 : (cfg.reels === 5 ? 740 : 820)));
      const stagger = Math.max(0, Number(opts.stagger) || (reduced ? 35 : (cfg.reels === 5 ? 190 : 260)));
      const startGrid = currentGrid.map((col) => [...col]);

      setBanner('Spinning...', cfg.name, 'info');

      const promises = [];

      for (let r = 0; r < cfg.reels; r++) {
        const reelEl = reelEls[r];
        const stripEl = stripEls[r];
        const targetCol = targetGrid[r];
        const oldCol = startGrid[r];

        const p = new Promise((resolve) => {
          if (reduced) {
            const delayMs = r * stagger;
            const t0 = performance.now();
            const stepReduced = (now) => {
              if (myGen !== spinGen) {
                resolve();
                return;
              }
              if (now - t0 >= delayMs) {
                currentGrid[r] = [...targetCol];
                renderStaticReel(r, targetCol);
                resolve();
                return;
              }
              trackRaf(requestAnimationFrame(stepReduced));
            };
            trackRaf(requestAnimationFrame(stepReduced));
            return;
          }

          // Deterministic downward strip:
          // [guard, targetTop, targetMid, targetBot, ...fillers, oldTop, oldMid, oldBot]
          const fillerCount = (cfg.reels === 5 ? 8 : 10) + r * 3;
          const guardSym = getDeterministicFiller(r, 99);
          const symbols = [guardSym, targetCol[0], targetCol[1], targetCol[2]];
          for (let f = 0; f < fillerCount; f++) {
            symbols.push(getDeterministicFiller(r, f));
          }
          symbols.push(oldCol[0], oldCol[1], oldCol[2]);

          const startY = -(symbols.length - 3) * cellH;
          const endY = -1 * cellH;
          const duration = baseDur + r * stagger;

          stripEl.innerHTML = symbols.map((sym) => (
            `<div class="slt-cell">${renderSymbolMarkup(cfg.id, sym)}</div>`
          )).join('');
          stripEl.style.transform = `translate3d(0, ${startY}px, 0)`;
          reelEl.classList.add('slt-reel-fast');

          const startTime = performance.now();

          const frame = (now) => {
            if (myGen !== spinGen) {
              reelEl.classList.remove('slt-reel-fast');
              resolve();
              return;
            }
            const t = Math.max(0, Math.min(1, (now - startTime) / duration));
            if (t >= 0.74) {
              reelEl.classList.remove('slt-reel-fast');
            }
            const eased = easeOutBackSoft(t);
            const curY = startY + (endY - startY) * eased;
            stripEl.style.transform = `translate3d(0, ${curY.toFixed(2)}px, 0)`;

            if (t >= 1) {
              reelEl.classList.remove('slt-reel-fast');
              currentGrid[r] = [...targetCol];
              renderStaticReel(r, targetCol);
              resolve();
              return;
            }
            trackRaf(requestAnimationFrame(frame));
          };

          trackRaf(requestAnimationFrame(frame));
        });

        promises.push(p);
      }

      return Promise.all(promises).then(() => {
        if (myGen === spinGen && cfg.id === 'coral') {
          applyCoralScatterGlow();
        }
        return {
          machine: cfg.id,
          grid: currentGrid.map((col) => [...col]),
        };
      });
    },

    /**
     * Coral Coast multi-line win visualizer.
     * wins: [{ line, rows, sym, n }] where rows is 5 row indexes (0, 1, 2)
     * and n is how many in a row from the left.
     */
    showLines(wins) {
      clearLines();
      if (!Array.isArray(wins) || !wins.length) return;

      const list = wins.filter((w) => w && Array.isArray(w.rows) && w.rows.length);
      if (!list.length) return;

      let idx = 0;
      const showCurrent = () => {
        const pos = idx % list.length;
        const w = list[pos];
        const color = LINE_COLORS[pos % LINE_COLORS.length];
        drawSinglePayline(w, color, pos, list.length);
        idx += 1;
      };

      showCurrent();
      if (list.length > 1) {
        lineCycleTimer = setInterval(showCurrent, isReducedMotion() ? 1900 : 1250);
      }
    },

    /**
     * Comet Dial 12-segment prize wheel [2,3,4,5,6,8,10,12,15,20,25,50]x.
     * Lands EXACTLY on segIndex (0..11) under the 12 o'clock pointer.
     */
    spinDial(segIndex) {
      const idx = Number(segIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= DIAL_MULTIPLIERS.length) {
        return Promise.reject(new Error(`spinDial(segIndex) expects integer 0..11, received "${segIndex}".`));
      }

      dialGen += 1;
      const myDialGen = dialGen;
      const mult = DIAL_MULTIPLIERS[idx];
      const sliceDeg = 360 / DIAL_MULTIPLIERS.length; // 30deg

      const targetMod = ((-idx * sliceDeg) % 360 + 360) % 360;
      const startAngle = dialAngleDeg;
      const currentMod = ((startAngle % 360) + 360) % 360;
      let delta = targetMod - currentMod;
      if (delta <= 0) delta += 360;

      const reduced = isReducedMotion();
      const extraTurns = reduced ? 0 : 5 * 360;
      const endAngle = startAngle + extraTurns + delta;
      const duration = reduced ? 240 : 3200;

      elDialPanel.classList.add('slt-dial-active');
      elDialHubVal.textContent = '...';
      elDialHubSub.textContent = 'SPINNING';
      elDialCaption.textContent = 'Comet Dial triggered!';
      highlightDialSegment(-1);

      return new Promise((resolve) => {
        if (reduced) {
          dialAngleDeg = targetMod;
          elDialRotor.style.transform = `rotate(${dialAngleDeg}deg)`;
          elDialHubVal.textContent = `${mult}x`;
          elDialHubSub.textContent = 'LANDED';
          elDialCaption.textContent = `Prize Dial landed on ${mult}x`;
          highlightDialSegment(idx);
          resolve({ segIndex: idx, mult });
          return;
        }

        const startTime = performance.now();
        const step = (now) => {
          if (myDialGen !== dialGen) {
            resolve({ segIndex: idx, mult });
            return;
          }
          const t = Math.max(0, Math.min(1, (now - startTime) / duration));
          const eased = easeOutQuart(t);
          const cur = startAngle + (endAngle - startAngle) * eased;
          dialAngleDeg = cur;
          elDialRotor.style.transform = `rotate(${cur.toFixed(3)}deg)`;

          if (t >= 1) {
            dialAngleDeg = targetMod;
            elDialRotor.style.transform = `rotate(${dialAngleDeg}deg)`;
            elDialHubVal.textContent = `${mult}x`;
            elDialHubSub.textContent = 'MULTIPLIER';
            elDialCaption.textContent = `Prize Dial landed on ${mult}x`;
            highlightDialSegment(idx);
            resolve({ segIndex: idx, mult });
            return;
          }
          trackRaf(requestAnimationFrame(step));
        };

        trackRaf(requestAnimationFrame(step));
      });
    },

    /**
     * Vault Rush live shared jackpot counter.
     */
    setJackpot(amount) {
      const target = Math.max(0, Number(amount) || 0);
      if (jackpotRaf !== null) {
        cancelAnimationFrame(jackpotRaf);
        jackpotRaf = null;
      }

      if (isReducedMotion() || Math.abs(target - jackpotCurrent) < 0.01 || jackpotCurrent === 0) {
        jackpotCurrent = target;
        elJpVal.textContent = formatAmount(target, currency);
        return;
      }

      const from = jackpotCurrent;
      const start = performance.now();
      const dur = 360;
      const tick = (now) => {
        const t = Math.max(0, Math.min(1, (now - start) / dur));
        const val = from + (target - from) * (1 - Math.pow(1 - t, 3));
        elJpVal.textContent = formatAmount(Number.isInteger(target) ? Math.round(val) : val, currency);
        if (t < 1) {
          jackpotRaf = requestAnimationFrame(tick);
        } else {
          jackpotCurrent = target;
          elJpVal.textContent = formatAmount(target, currency);
          jackpotRaf = null;
        }
      };
      jackpotRaf = requestAnimationFrame(tick);
    },

    /**
     * Vault Rush big jackpot win celebration.
     */
    showJackpotWin(amount) {
      const formatted = formatAmount(amount, currency);
      elJpWinVal.textContent = formatted;
      elJpOverlay.classList.add('slt-jp-overlay-show');
      if (cfg.reels === 3) {
        elMidline.classList.add('slt-midline-win');
        for (let r = 0; r < 3; r++) {
          const midCell = stripEls[r] && stripEls[r].querySelector('.slt-cell[data-row="1"]');
          if (midCell) midCell.classList.add('slt-cell-win');
        }
      }
      setBanner(`JACKPOT +${formatted}`, 'Shared Vault Hit', 'win');
    },

    /**
     * Coral Coast free spins banner & deeper-water mode. Pass null to hide.
     */
    setFreeSpins(info) {
      if (!info) {
        root.classList.remove('slt-freespins');
        elFsBanner.classList.remove('slt-fs-banner-show');
        btnSpin.textContent = 'Spin';
        return;
      }
      const left = Number(info.left) || 0;
      const total = Number(info.total) || 0;
      const mult = Number(info.mult) || 3;
      root.classList.add('slt-freespins');
      elFsBanner.classList.add('slt-fs-banner-show');
      elFsCount.textContent = `${left} / ${total} left`;
      elFsMult.textContent = `${mult}x`;
      btnSpin.textContent = `Free Spin (${left})`;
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

    setActions(actions) {
      if (actions && typeof actions === 'object') {
        if ('spin' in actions) actionState.spin = Boolean(actions.spin);
        if ('stake' in actions) actionState.stake = Boolean(actions.stake);
      }
      syncActionButtons();
    },

    /** Hourbook: grey out stake buttons above what the wallet can cover. */
    setStakeMax(max) {
      stakeMax = Number.isFinite(Number(max)) ? Number(max) : Infinity;
      syncActionButtons();
    },

    /** reels: which middle-row cells paid (default all three), so a lone cherry lights alone. */
    showWin(amount, detail, reels) {
      const amtText = formatAmount(amount, currency);
      setBanner(`Won +${amtText}`, detail ? String(detail) : '', 'win');
      if (cfg.reels === 3) {
        const lit = Array.isArray(reels) ? reels.map(Number) : [0, 1, 2];
        if (lit.length === 3) elMidline.classList.add('slt-midline-win');
        for (const r of lit) {
          const midCell = stripEls[r] && stripEls[r].querySelector('.slt-cell[data-row="1"]');
          if (midCell) midCell.classList.add('slt-cell-win');
        }
      }
    },

    showLoss(detail) {
      clearCellWinHighlights();
      setBanner('Not this spin.', detail ? String(detail) : '', 'loss');
    },

    showMessage(text, tone = 'info') {
      const allowed = tone === 'info' || tone === 'warn' || tone === 'win' || tone === 'loss' ? tone : 'info';
      setBanner(String(text || ''), '', allowed);
    },

    setPaytable(rows) {
      paytableRows = Array.isArray(rows) ? rows : [];
      renderPaytable();
    },

    reset() {
      spinGen += 1;
      dialGen += 1;
      cancelAllRafs();
      clearLines();
      clearScatterGlow();
      elJpOverlay.classList.remove('slt-jp-overlay-show');
      elModalBackdrop.classList.remove('slt-modal-open');
      root.classList.remove('slt-freespins');
      elFsBanner.classList.remove('slt-fs-banner-show');
      btnSpin.textContent = 'Spin';
      currentGrid = baseGrid.map((col) => [...col]);
      renderAllStaticReels();
      if (cfg.id === 'comet') {
        dialAngleDeg = 0;
        elDialRotor.style.transform = 'rotate(0deg)';
        elDialPanel.classList.remove('slt-dial-active');
        elDialHubVal.textContent = 'DIAL';
        elDialHubSub.textContent = '2x to 50x';
        elDialCaption.textContent = 'Comet on Reel 3 triggers Prize Dial';
        highlightDialSegment(-1);
      }
      setBanner('Ready to spin', cfg.name, 'neutral');
    },

    setReducedMotion(flag) {
      reducedMotionOverride = flag === null ? null : Boolean(flag);
    },

    destroy() {
      spinGen += 1;
      dialGen += 1;
      cancelAllRafs();
      clearLineCycle();
      container.innerHTML = '';
    },
  };

  return api;
}
