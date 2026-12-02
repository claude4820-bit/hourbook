// Team logos from ESPN's image server, which the feed already reads.
// Tries the dark-background version first, then the plain one, then a badge with
// the team's letters in its own color. Fighters always get the letters badge.
import { h } from './dom.js';

const CDN = 'https://a.espncdn.com';
const PATH = /^\/i\/teamlogos\/(nfl|nba)\/500(?:-dark)?\/(?:scoreboard\/)?([a-z0-9]{1,6})\.png$/i;
const bad = new Set(); // logo addresses that failed once, so a re-render doesn't flash them again

/** Which logo a team has: from the address the feed stored, else from its letters. */
export function logoPath(t, sport) {
  if (!t) return null;
  if (typeof t.logo === 'string') {
    try {
      const u = new URL(t.logo);
      const m = u.origin === CDN ? PATH.exec(u.pathname) : null;
      if (m) return { league: m[1].toLowerCase(), code: m[2].toLowerCase() };
    } catch { /* not an address */ }
  }
  if ((sport === 'nfl' || sport === 'nba') && /^[A-Za-z]{2,4}$/.test(t.abbr || '')) return { league: sport, code: t.abbr.toLowerCase() };
  return null;
}

/** ESPN's resizer keeps each logo to a few KB on a phone. */
export function logoSrc(p, dark, px) {
  return `${CDN}/combiner/i?img=/i/teamlogos/${p.league}/500${dark ? '-dark' : ''}/${p.code}.png&w=${px}&h=${px}`;
}

export function initials(t) {
  if (!t) return '?';
  if (t.abbr) return t.abbr.slice(0, 4);
  const parts = String(t.name || t.short || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function badge(t, size) {
  const txt = initials(t);
  return h('span.ini', {
    style: {
      width: `${size}px`, height: `${size}px`, fontSize: `${Math.max(9, Math.round(size * (txt.length > 2 ? 0.3 : 0.38)))}px`,
      background: /^#[0-9a-f]{6}$/i.test(t?.color || '') ? t.color : 'var(--s3)',
    },
    'aria-hidden': 'true',
  }, txt);
}

/** A team's logo at `size` CSS px, or its letters badge. */
export function logo(t, sport, size = 28) {
  const p = logoPath(t, sport);
  if (!p) return badge(t, size);
  const px = size <= 36 ? 80 : 160;
  const tries = [logoSrc(p, true, px), logoSrc(p, false, px)].filter((s) => !bad.has(s));
  if (!tries.length) return badge(t, size);
  const img = h('img.logo', { src: tries[0], alt: '', width: size, height: size, decoding: 'async', referrerpolicy: 'no-referrer' });
  let i = 0;
  img.addEventListener('error', () => {
    bad.add(tries[i]);
    i++;
    if (i < tries.length) img.src = tries[i];
    else img.replaceWith(badge(t, size));
  });
  return img;
}

/** The side of a game a pick is on, for showing its logo. */
export function pickTeam(g, o) {
  if (!g) return null;
  if (g.home) {
    if (o.side === 'home' || o.side === 'away') return { t: g[o.side], sport: g.sport };
    return null;
  }
  if (o.side === 'a' || o.side === 'b') return { t: g[o.side], sport: g.sport };
  return null;
}
