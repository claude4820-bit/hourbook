// When a newer Hourbook is live, move into it, so a phone never sits on an old copy.
// It checks when the app opens and whenever it comes back to the front, and it waits
// while a bet slip, a sheet, a falling Plinko ball or a half-typed field is in play.
const TRY_KEY = 'hourbook-update-try';
const MIN_GAP = 10e3;

/** The version this copy was built as: the ?v= the build puts on every module. */
export function builtVersion(url = import.meta.url) {
  try { return new URL(url).searchParams.get('v'); } catch { return null; }
}

/** Move only into a different version, only when nothing is in progress, and not twice in a minute for the same one. */
export function shouldReload({ current, latest, busy, tried, now = Date.now() }) {
  if (!current || !latest || latest === current || busy) return false;
  return !(tried && tried.v === latest && now - tried.at < 60e3);
}

/** The same address with ?v= set, so the browser can't hand back the page it saved. */
export function freshUrl(href, v) {
  const u = new URL(href);
  u.searchParams.set('v', v);
  return u.toString();
}

export function startUpdates({ isBusy, win = globalThis.window, fetchFn = globalThis.fetch, current = builtVersion() } = {}) {
  if (!current || !win?.document || typeof fetchFn !== 'function') return null;
  const file = new URL('../../version.json', import.meta.url).href.split('?')[0];
  let latest = null, lastCheck = 0, inflight = false;

  const tried = () => { try { return JSON.parse(win.sessionStorage.getItem(TRY_KEY)); } catch { return null; } };
  function go() {
    if (!shouldReload({ current, latest, busy: !!isBusy?.(), tried: tried() })) return false;
    try { win.sessionStorage.setItem(TRY_KEY, JSON.stringify({ v: latest, at: Date.now() })); } catch { /* private mode */ }
    win.location.replace(freshUrl(win.location.href, latest));
    return true;
  }
  async function check() {
    const now = Date.now();
    if (inflight || now - lastCheck < MIN_GAP) return go();
    inflight = true; lastCheck = now;
    try {
      const r = await fetchFn(`${file}?t=${now}`, { cache: 'no-store' });
      if (r.ok) { const j = await r.json(); if (typeof j?.v === 'string' && j.v) latest = j.v; }
    } catch { /* offline: try again next time */ } finally { inflight = false; }
    return go();
  }

  const onShow = () => { if (!win.document.hidden) check(); };
  win.document.addEventListener('visibilitychange', onShow);
  win.addEventListener('focus', onShow);
  // A newer version found while busy: step over as soon as things are quiet.
  const timer = setInterval(() => { if (latest && latest !== current) go(); }, 15e3);
  check();
  return {
    check,
    stop() { clearInterval(timer); win.document.removeEventListener('visibilitychange', onShow); win.removeEventListener('focus', onShow); },
  };
}
