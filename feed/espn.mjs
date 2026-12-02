// Parses ESPN's public scoreboard JSON into Hourbook game docs.
// Written defensively: ESPN has two shapes for odds, and fields come and go.

export const LEAGUES = {
  nfl: 'football/nfl',
  nba: 'basketball/nba',
  ufc: 'mma/ufc',
};

export function scoreboardUrl(sport, yyyymmdd) {
  return `https://site.api.espn.com/apis/site/v2/sports/${LEAGUES[sport]}/scoreboard?dates=${yyyymmdd}`;
}

const num = (x) => {
  if (x == null) return null;
  if (typeof x === 'number') return Number.isFinite(x) ? x : null;
  const s = String(x).trim().toUpperCase();
  if (s === 'EVEN' || s === 'EV') return 100;
  const n = parseFloat(s.replace(/^[OU]/, ''));
  return Number.isFinite(n) ? n : null;
};

export function mapStatus(type = {}) {
  const name = type.name || '';
  if (/POSTPONED/.test(name)) return 'postponed';
  if (/CANCELED|CANCELLED|FORFEIT/.test(name)) return 'canceled';
  if (type.state === 'post' || type.completed) return 'final';
  if (type.state === 'in' || /HALFTIME|IN_PROGRESS|END_PERIOD/.test(name)) return 'in';
  if (/DELAYED|SUSPENDED/.test(name)) return 'in';
  return 'pre';
}

/** Pick DraftKings odds (or the first provider) and normalise. */
export function parseOdds(oddsArr) {
  if (!Array.isArray(oddsArr) || oddsArr.length === 0) return null;
  const o = oddsArr.find((x) => /draft/i.test(x?.provider?.name || '')) || oddsArr[0];
  const ml = {
    home: num(o?.moneyline?.home?.close?.odds) ?? num(o?.moneyline?.home?.open?.odds) ?? num(o?.homeTeamOdds?.moneyLine),
    away: num(o?.moneyline?.away?.close?.odds) ?? num(o?.moneyline?.away?.open?.odds) ?? num(o?.awayTeamOdds?.moneyLine),
  };
  let spread = num(o?.pointSpread?.home?.close?.line) ?? num(o?.pointSpread?.home?.open?.line);
  if (spread == null && o?.spread != null) spread = num(o.spread);
  const total = num(o?.total?.over?.close?.line) ?? num(o?.total?.over?.open?.line) ?? num(o?.overUnder);
  const out = { provider: o?.provider?.name || 'unknown' };
  if (ml.home != null && ml.away != null && Math.abs(ml.home) >= 100 && Math.abs(ml.away) >= 100) out.ml = ml;
  if (spread != null && Math.abs(spread) < 60) out.spread = { line: spread };
  if (total != null && total > 0) out.total = { line: total };
  return out.ml || out.spread || out.total ? out : null;
}

/** ESPN's own logo address for a team, only from its image server. */
export function teamLogo(t = {}) {
  const cands = [t.logo, ...(Array.isArray(t.logos) ? t.logos.map((l) => l?.href) : [])];
  return cands.find((u) => typeof u === 'string' && /^https:\/\/a\.espncdn\.com\/i\/teamlogos\/(nfl|nba)\/500\/(scoreboard\/)?[a-z0-9]{1,6}\.png$/i.test(u)) || null;
}

function team(c) {
  const t = c?.team || {};
  return {
    abbr: t.abbreviation || '',
    name: t.displayName || t.name || '',
    short: t.shortDisplayName || t.name || '',
    color: t.color ? `#${t.color}` : null,
    alt: t.alternateColor ? `#${t.alternateColor}` : null,
    record: c?.records?.[0]?.summary || null,
    logo: teamLogo(t),
  };
}

/** Team sports: one game per event. */
export function parseTeamScoreboard(json, sport) {
  const out = [];
  for (const ev of json?.events || []) {
    const comp = ev?.competitions?.[0];
    if (!comp) continue;
    const home = comp.competitors?.find((c) => c.homeAway === 'home');
    const away = comp.competitors?.find((c) => c.homeAway === 'away');
    if (!home || !away) continue;
    const status = mapStatus(comp.status?.type || ev.status?.type);
    const g = {
      id: `${sport}-${ev.id}`,
      sport,
      start: Date.parse(comp.date || ev.date),
      status,
      home: team(home),
      away: team(away),
      name: ev.shortName || ev.name || '',
      clock: comp.status?.type?.shortDetail || '',
    };
    if (status !== 'pre') g.score = { home: num(home.score), away: num(away.score) };
    const odds = parseOdds(comp.odds);
    if (odds) g.odds = odds;
    if (Number.isFinite(g.start)) out.push(g);
  }
  return out;
}

/** "Unofficial Winner Kotko" -> 'ko' etc. */
export function methodFromDetails(details = []) {
  for (const d of details) {
    const text = d?.type?.text || d?.text || (typeof d === 'string' ? d : '');
    const m = /Winner\s+(.+)$/i.exec(text);
    if (!m) continue;
    const w = m[1].toLowerCase();
    if (/ko|tko|knock/.test(w)) return 'ko';
    if (/sub/.test(w)) return 'sub';
    if (/dec/.test(w)) return 'dec';
    if (/dq|disq/.test(w)) return 'dq';
    if (/draw/.test(w)) return 'draw';
    if (/no ?contest|nc/.test(w)) return 'nc';
  }
  return null;
}

/** UFC: one game per fight on the card. */
export function parseUfcScoreboard(json) {
  const out = [];
  for (const ev of json?.events || []) {
    const comps = ev?.competitions || [];
    comps.forEach((comp, i) => {
      const cs = comp.competitors || [];
      if (cs.length !== 2) return;
      const [a, b] = [...cs].sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
      const status = mapStatus(comp.status?.type);
      const rounds = comp.format?.regulation?.periods || 3;
      const g = {
        id: `ufc-${comp.id}`,
        sport: 'ufc',
        start: Date.parse(comp.date || comp.startDate || ev.date),
        status,
        event: ev.name || '',
        weight: comp.type?.abbreviation || '',
        order: i,
        main: i === comps.length - 1,
        a: { name: a.athlete?.displayName || '', short: a.athlete?.shortName || '', record: a.records?.[0]?.summary || null },
        b: { name: b.athlete?.displayName || '', short: b.athlete?.shortName || '', record: b.records?.[0]?.summary || null },
        fight: { rounds },
        clock: comp.status?.type?.shortDetail || '',
      };
      if (status === 'final') {
        const winner = a.winner ? 'a' : b.winner ? 'b' : null;
        let method = methodFromDetails(comp.details);
        if (!winner && method !== 'nc') method = 'draw';
        // method stays null when ESPN gives a winner but no method; method and round bets then refund
        g.fight.result = { winner, method, round: comp.status?.period || null };
      }
      if (Number.isFinite(g.start)) out.push(g);
    });
  }
  return out;
}
