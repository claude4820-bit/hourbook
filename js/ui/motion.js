// Small touches of motion, adapted from Gemini's suggestions: the dock marker sliding
// to the open tab, the page sliding in from that side, pulling a sheet down to close it,
// a spark flying from a tapped price into the slip, the Game of the Day countdown and a
// pop when a live score goes up. All of it is looks only: no money, bets or saving here.
import { h } from './dom.js';
import { reduced } from './fx.js';

// ---------- the dock ----------

let lastTab = -1;
/** Slide the dock's lime marker to the open tab, and the page in from that side. */
export function syncNav(navWrap, main) {
  const nav = navWrap?.querySelector?.('nav.bot');
  if (!nav) return;
  const btns = [...nav.children].filter((el) => el.tagName === 'BUTTON');
  if (!btns.length) return;
  const idx = Math.max(0, btns.findIndex((b) => b.classList.contains('on')));
  nav.classList.add('fx');
  const pill = h('span.pill', { 'aria-hidden': 'true', style: { width: `${100 / btns.length}%` } });
  nav.prepend(pill);
  const moved = lastTab >= 0 && lastTab !== idx && !reduced();
  pill.style.transform = `translateX(${(moved ? lastTab : idx) * 100}%)`;
  if (moved) {
    void pill.offsetWidth; // start from the old tab
    pill.classList.add('go');
    pill.style.transform = `translateX(${idx * 100}%)`;
    if (main) {
      const cls = idx > lastTab ? 'from-r' : 'from-l';
      main.classList.remove('from-r', 'from-l');
      void main.offsetWidth;
      main.classList.add(cls);
      setTimeout(() => main.classList.remove(cls), 260);
    }
  }
  lastTab = idx;
}

// ---------- pull a sheet down to close it ----------

/** Let the open sheet be dragged down and let go to close, like the native ones. */
export function sheetDrag(wrap) {
  const sheet = wrap?.querySelector?.('.sheet');
  const scrim = wrap?.querySelector?.('.scrim');
  if (!sheet || sheet.dataset.drag) return;
  sheet.dataset.drag = '1';
  let y0 = 0, t0 = 0, dy = 0, on = false, moving = false;

  const start = (e) => {
    if (e.touches.length !== 1 || sheet.scrollTop > 2) return;
    if (e.target?.closest?.('input, textarea, select, button, a, label')) return;
    on = true; moving = false; dy = 0; y0 = e.touches[0].clientY; t0 = performance.now();
  };
  const move = (e) => {
    if (!on || e.touches.length !== 1) return;
    dy = e.touches[0].clientY - y0;
    if (!moving) {
      if (dy < -8 || sheet.scrollTop > 2) { on = false; return; }
      if (dy < 8) return;
      moving = true;
      sheet.classList.add('dragging');
      scrim?.classList.add('dragging');
    }
    if (e.cancelable) e.preventDefault(); // the sheet follows the finger, the page stays put
    const pull = Math.max(0, dy - 8);
    sheet.style.transform = `translateY(${pull}px)`;
    if (scrim) scrim.style.opacity = String(Math.max(0.1, 1 - pull / 320));
  };
  const end = () => {
    if (!on) return;
    on = false;
    if (!moving) return;
    moving = false;
    sheet.classList.remove('dragging');
    scrim?.classList.remove('dragging');
    const speed = dy / Math.max(16, performance.now() - t0);
    if (dy > 100 || (dy > 40 && speed > 0.45)) {
      if (reduced()) { scrim?.click(); return; }
      sheet.classList.add('closing');
      sheet.style.transform = 'translateY(100%)';
      if (scrim) { scrim.classList.add('closing'); scrim.style.opacity = '0'; }
      setTimeout(() => scrim?.click(), 180);
    } else {
      sheet.style.transform = '';
      if (scrim) scrim.style.opacity = '';
    }
  };
  sheet.addEventListener('touchstart', start, { passive: true });
  sheet.addEventListener('touchmove', move, { passive: false });
  sheet.addEventListener('touchend', end, { passive: true });
  sheet.addEventListener('touchcancel', end, { passive: true });
}

// ---------- a spark from the tapped price into the slip ----------

let tapped = null;
if (globalThis.document) {
  document.addEventListener('pointerdown', (e) => {
    const b = e.target?.closest?.('.odd, .prop');
    if (b) tapped = { r: b.getBoundingClientRect(), at: Date.now() };
  }, { passive: true, capture: true });
}

/** A ring where the price was tapped, then a lime spark arcing into the slip bar. */
export function comet() {
  const t = tapped;
  tapped = null;
  if (!t || reduced() || Date.now() - t.at > 1500 || !t.r.width) return;
  const sx = t.r.left + t.r.width / 2, sy = t.r.top + t.r.height / 2;
  const ring = h('span.ring', { style: { left: `${sx}px`, top: `${sy}px` } });
  document.body.append(ring);
  setTimeout(() => ring.remove(), 420);
  // Two frames: the slip bar is drawn on the next one.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const target = document.querySelector('.slipbar .c') || document.querySelector('.slipbar');
    const tr = target?.getBoundingClientRect();
    if (!tr?.width) return;
    const ex = tr.left + tr.width / 2, ey = tr.top + tr.height / 2;
    const mx = (sx + ex) / 2 + (sx < ex ? -36 : 36), my = Math.min(sy, ey) - 48;
    const dot = h('span.comet');
    document.body.append(dot);
    const t0 = performance.now(), ms = 360;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms), u = 1 - k;
      const x = u * u * sx + 2 * u * k * mx + k * k * ex;
      const y = u * u * sy + 2 * u * k * my + k * k * ey;
      dot.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(1.15 - k * 0.55).toFixed(2)})`;
      dot.style.opacity = k > 0.82 ? String((1 - k) / 0.18) : '1';
      if (k < 1) requestAnimationFrame(step);
      else dot.remove();
    };
    requestAnimationFrame(step);
  }));
}

// ---------- Game of the Day ----------

function left(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

let cdTimer = 0;
function cdTick() {
  const els = document.querySelectorAll('.cd[data-at]');
  if (!els.length) { clearInterval(cdTimer); cdTimer = 0; return; }
  const now = Date.now();
  for (const el of els) {
    const ms = Number(el.dataset.at) - now;
    el.textContent = ms > 0 ? left(ms) : 'Starting';
  }
}

/** Time to kickoff, ticking every second while it's on screen. */
export function countdown(start) {
  const el = h('span.cd', { 'data-at': String(start) }, left(start - Date.now()));
  if (!cdTimer && globalThis.document) cdTimer = setInterval(cdTick, 1000);
  return el;
}

/** A soft glass shine that follows the thumb while the card is pressed. */
export function sheen(card) {
  const spot = (e) => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--hx', `${Math.round(e.clientX - r.left)}px`);
    card.style.setProperty('--hy', `${Math.round(e.clientY - r.top)}px`);
  };
  card.addEventListener('pointerdown', (e) => { spot(e); card.classList.add('press'); }, { passive: true });
  card.addEventListener('pointermove', (e) => { if (card.classList.contains('press')) spot(e); }, { passive: true });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) card.addEventListener(ev, () => card.classList.remove('press'), { passive: true });
  return card;
}

// ---------- live scores ----------

const lastScore = new Map();
/** Which side's score just went up since the last draw: { away, home }. */
export function scoreUp(g) {
  if (!g?.home || !g.score) return {};
  const cur = { away: g.score.away ?? 0, home: g.score.home ?? 0 };
  const was = lastScore.get(g.id);
  lastScore.set(g.id, cur);
  if (!was || reduced()) return {};
  return { away: cur.away > was.away, home: cur.home > was.home };
}

// ---------- the Wallet time card leans with your thumb ----------

/** Drag across the time card and it tilts a few degrees toward your finger, with a soft
 *  light that follows it. Let go and it settles flat. Still under reduced motion. */
export function tilt(card) {
  if (reduced() || !card?.addEventListener) return card;
  let on = false, raf = 0, rect = null;
  const lean = (rx, ry, sx, sy) => {
    card.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    card.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    card.style.setProperty('--sx', `${sx.toFixed(1)}%`);
    card.style.setProperty('--sy', `${sy.toFixed(1)}%`);
  };
  const move = (e) => {
    if (!on || !rect?.width) return;
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => lean((0.5 - py) * 6, (px - 0.5) * 8, px * 100, py * 100));
  };
  const end = () => {
    if (!on) return;
    on = false;
    cancelAnimationFrame(raf);
    card.classList.remove('tilt');
    lean(0, 0, 50, 30);
  };
  card.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    rect = card.getBoundingClientRect();
    on = true;
    card.classList.add('tilt');
    move(e);
  });
  card.addEventListener('pointermove', move);
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) card.addEventListener(ev, end);
  return card;
}
