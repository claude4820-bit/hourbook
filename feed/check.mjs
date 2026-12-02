// Setup check: reads every secret and asks Firebase, The Odds API and ESPN whether
// the game can run. Changes nothing. Prints only yes/no results, never secret values,
// because the logs of a public repo are public.
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { parseConfig } from '../tools/build-site.mjs';

const SITE = process.env.SITE_DOMAIN || 'claude4820-bit.github.io';
const lines = [];
let bad = 0;
const ok = (msg) => lines.push(`OK   ${msg}`);
const no = (msg) => { bad++; lines.push(`FIX  ${msg}`); };
const meh = (msg) => lines.push(`??   ${msg}`);

async function call(url, token, init = {}) {
  try {
    const r = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers || {}) } });
    let body = null; try { body = await r.json(); } catch {}
    return { status: r.status, body };
  } catch (e) { return { status: 0, body: { error: { message: String(e) } } }; }
}
const why = (r) => (r.body?.error?.status || r.body?.error?.message || `HTTP ${r.status}`).toString().slice(0, 80);

async function main() {
  // 1. Web config
  let web = null;
  const rawWeb = process.env.FIREBASE_CONFIG;
  if (!rawWeb) no('Web config secret (FIREBASE or FIREBASE_CONFIG) is empty or missing.');
  else {
    try { web = parseConfig(rawWeb); ok(`Web config reads fine (project ${web.projectId}).`); }
    catch (e) { no(`Web config: ${e.message}`); }
  }

  // 2. Service account
  let account = null;
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!rawSa) no('FIREBASE_SERVICE_ACCOUNT is missing.');
  else {
    try {
      account = JSON.parse(rawSa);
      const keyOk = /-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----/.test(account.private_key || '');
      if (account.type !== 'service_account' || !account.client_email || !keyOk) { no('FIREBASE_SERVICE_ACCOUNT is JSON but not a whole key file (type, client_email or private_key missing). Paste the downloaded file again.'); account = null; }
      else ok('Service account key file reads fine.');
    } catch { no('FIREBASE_SERVICE_ACCOUNT is not valid JSON. Paste the whole downloaded key file again, from { to }.'); }
  }
  if (web && account && account.project_id !== web.projectId) no(`The web config is for project ${web.projectId} but the service account is for ${account.project_id}.`);

  // 3. Players
  const players = (process.env.PLAYERS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!players.length) no('PLAYERS is missing.');
  else if (players.some((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))) no('PLAYERS has something that is not an email address. Use: hostEmail,playerEmail');
  else ok(`PLAYERS has ${players.length} email${players.length > 1 ? 's' : ''} (first is the host${players.length > 1 ? ', second the player' : '; add the friend later'}).`);

  // 4. Firebase, as the service account
  if (account) {
    const p = account.project_id;
    let token = null;
    try { token = (await cert(account).getAccessToken()).access_token; ok('Google accepts the service account key.'); }
    catch (e) { no(`Google refused the service account key (${String(e.message).slice(0, 60)}). Generate a new private key and paste it again.`); }
    if (token) {
      const fs = await call(`https://firestore.googleapis.com/v1/projects/${p}/databases/(default)`, token);
      if (fs.status === 200) {
        if (fs.body.type && fs.body.type !== 'FIRESTORE_NATIVE') no(`Firestore is in ${fs.body.type}; it needs Native mode.`);
        else ok(`Firestore database exists (${fs.body.locationId || 'location not shown'}).`);
        try {
          initializeApp({ credential: cert(account) });
          await getFirestore().collection('allow').limit(1).get();
          ok('The feed job can read Firestore.');
        } catch (e) { no(`The feed job can't read Firestore (${String(e.message).slice(0, 60)}).`); }
      } else if (fs.status === 404) no('No Firestore database yet. Firebase console > Firestore > Create database.');
      else meh(`Couldn't look at Firestore (${why(fs)}).`);

      const rel = await call(`https://firebaserules.googleapis.com/v1/projects/${p}/releases`, token);
      const names = (rel.body?.releases || []).map((r) => r.name.split('/').pop());
      const hasFs = names.includes('cloud.firestore');
      if (rel.status === 200) ok(`Security rules service is on (${hasFs ? 'Firestore has starter rules; the feed job swaps in ours after merge' : 'no Firestore rules yet; the feed job adds ours after merge'}).`);
      else meh(`Couldn't reach the security rules service (${why(rel)}).`);

      // Publishing updates the cloud.firestore release when it exists and creates it otherwise.
      const perms = ['firebaserules.rulesets.create', hasFs ? 'firebaserules.releases.update' : 'firebaserules.releases.create', 'datastore.entities.create', 'datastore.entities.update'];
      const iam = await call(`https://cloudresourcemanager.googleapis.com/v1/projects/${p}:testIamPermissions`, token, { method: 'POST', body: JSON.stringify({ permissions: perms }) });
      if (iam.status === 200) {
        const have = new Set(iam.body.permissions || []);
        const lack = perms.filter((x) => !have.has(x));
        if (!lack.length) ok('The feed job is allowed to publish the security rules and write games.');
        else if (lack.some((x) => x.startsWith('datastore'))) no(`The service account can't write to Firestore (${lack.join(', ')}).`);
        else no(`The service account can't publish security rules (lacks ${lack.join(', ')}). Paste firestore.rules into Firestore > Rules by hand after merging.`);
      } else meh(`Couldn't check the service account's permissions (${why(iam)}).`);

      const cfg = await call(`https://identitytoolkit.googleapis.com/admin/v2/projects/${p}/config`, token);
      if (cfg.status === 200) {
        const domains = cfg.body.authorizedDomains || [];
        if (domains.includes(SITE)) ok(`${SITE} is an authorized sign-in domain.`);
        else {
          const extra = domains.filter((d) => d !== 'localhost' && !d.endsWith('.firebaseapp.com') && !d.endsWith('.web.app'));
          no(`${SITE} is not in Authentication > Settings > Authorized domains yet (${extra.length ? `added so far: ${extra.join(', ')}` : 'only the defaults are there'}).`);
        }
      } else meh(`Couldn't read the sign-in settings (${why(cfg)}).`);
      const g = await call(`https://identitytoolkit.googleapis.com/admin/v2/projects/${p}/defaultSupportedIdpConfigs/google.com`, token);
      if (g.status === 200 && g.body.enabled) ok('Google sign-in is turned on.');
      else if (g.status === 200 || g.status === 404) no('Google sign-in is off. Authentication > Sign-in method > Google > Enable.');
      else meh(`Couldn't check Google sign-in (${why(g)}).`);
    }
  }

  // 5. Odds key (the sports list is free and uses no credits)
  const key = process.env.ODDS_API_KEY;
  if (!key) no('ODDS_API_KEY is missing (fight lines need it).');
  else {
    try {
      const r = await fetch(`https://api.the-odds-api.com/v4/sports?apiKey=${encodeURIComponent(key)}`);
      if (r.ok) ok(`Odds key works (${r.headers.get('x-requests-remaining') ?? '?'} credits left this month).`);
      else if (r.status === 401) no('The Odds API says ODDS_API_KEY is wrong. Copy it again from the email they sent.');
      else meh(`The Odds API answered HTTP ${r.status}.`);
    } catch { meh('Couldn\'t reach The Odds API.'); }
  }

  // 6. ESPN games
  try {
    const r = await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard', { headers: { 'user-agent': 'hourbook-feed' } });
    const j = r.ok ? await r.json() : null;
    if (j) ok(`ESPN scores are reachable (${(j.events || []).length} NBA games on today's board).`);
    else meh(`ESPN answered HTTP ${r.status}.`);
  } catch { meh('Couldn\'t reach ESPN.'); }

  const report = lines.join('\n');
  console.log(report);
  const enc = (s) => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  console.log(`::${bad ? 'error' : 'notice'} title=Setup check::${enc(report)}`);
  process.exit(bad ? 1 : 0);
}
main();
