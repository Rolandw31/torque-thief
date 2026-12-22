// Public leaderboard. One row per player per board, kept in Cloud Firestore and reached over its REST API, so there is no SDK to load.
// Players are signed in anonymously on their first post: no email, no password, just an id so nobody can overwrite anyone else's row.
import { FIREBASE } from './firebase-config.js';

const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), MOCK = LOCAL && new URLSearchParams(location.search).get('board') === 'mock';
const CFG = MOCK ? { apiKey: 'fake', projectId: 'demo' } : FIREBASE, M = 'http://127.0.0.1:8124';
const AUTH = (MOCK ? M : 'https://identitytoolkit.googleapis.com') + '/v1/accounts:signUp', TOKEN = (MOCK ? M : 'https://securetoken.googleapis.com') + '/v1/token';
const DOCS = `projects/${CFG.projectId}/databases/(default)/documents`, STORE = (MOCK ? M : 'https://firestore.googleapis.com') + '/v1/' + DOCS;
const KEY = 'torque-thief-player', TOP = 25, FRESH = 30e3;

/** Weeks start on Monday, 00:00 UTC. firestore.rules works out the same number, so only the current week accepts scores. */
export const weekNo = (ms = Date.now()) => Math.floor((ms / 864e5 + 3) / 7);
// Security rules turn math.floor() into text as "2973.0", so that is how a week is named on both sides.
const path = (view) => (view === 'week' ? `w${weekNo()}.0` : 'all');

const RUDE = /fuck|shit|cunt|bitch|nigg|fagg|whore|slut|dick|penis|vagina|porn|nazi|hitler|kkk|(^|[^gd])rape|retard/;
/** Empty string when the name is fine, otherwise what to tell the player. The rules file checks the same things on the server. */
export function nameProblem(n) {
  if (!/^[A-Za-z0-9][A-Za-z0-9 _.-]{0,12}[A-Za-z0-9]$/.test(n)) return 'Use 2 to 14 letters, numbers or spaces.';
  const flat = n.toLowerCase(), leet = flat.replace(/[ _.-]/g, '').replace(/[013457]/g, (d) => 'oieast'['013457'.indexOf(d)]);
  return RUDE.test(flat) || RUDE.test(leet) ? 'Pick a different name.' : '';
}

const int = (f) => Number(f?.integerValue ?? 0);
const row = (doc) => ({ id: doc.name.split('/').pop(), name: String(doc.fields?.name?.stringValue ?? '?').slice(0, 14), score: int(doc.fields?.score), dist: int(doc.fields?.dist) });

export function createBoard() {
  let me = {}; try { me = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* fresh player */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch { /* private mode: lasts until the tab closes */ } };
  let token = '', until = 0; const cache = {};

  async function call(url, body, { auth = false, form = false, method } = {}) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 9000);
    try {
      const h = {}; if (body) h['Content-Type'] = form ? 'application/x-www-form-urlencoded' : 'application/json'; if (auth) h.Authorization = 'Bearer ' + token;
      const r = await fetch(`${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(CFG.apiKey)}`, { method: method || (body ? 'POST' : 'GET'), headers: h, body: body && (form ? new URLSearchParams(body) : JSON.stringify(body)), signal: stop.signal });
      if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
      return await r.json();
    } finally { clearTimeout(t); }
  }
  async function signIn() {
    if (token && Date.now() < until) return;
    if (me.refresh) try {
      const r = await call(TOKEN, { grant_type: 'refresh_token', refresh_token: me.refresh }, { form: true });
      token = r.id_token; until = Date.now() + (r.expires_in - 120) * 1000; me.id = r.user_id; me.refresh = r.refresh_token; return keep();
    } catch (e) { if (e.status !== 400) throw e; }                       // only a dead account earns a new one; a network blip does not
    const r = await call(AUTH, { returnSecureToken: true });
    token = r.idToken; until = Date.now() + (r.expiresIn - 120) * 1000; me.id = r.localId; me.refresh = r.refreshToken; keep();
  }

  const mine = async (view) => { try { return row(await call(`${STORE}/boards/${path(view)}/scores/${me.id}`)); } catch (e) { if (e.status === 404) return null; throw e; } };
  async function rank(view, score) {
    const r = await call(`${STORE}/boards/${path(view)}:runAggregationQuery`, { structuredAggregationQuery: { aggregations: [{ alias: 'n', count: {} }], structuredQuery: { from: [{ collectionId: 'scores' }], where: { fieldFilter: { field: { fieldPath: 'score' }, op: 'GREATER_THAN', value: { integerValue: String(score) } } } } } });
    return int(r[0]?.result?.aggregateFields?.n) + 1;
  }
  /** { rows, me } for 'all' or 'week'. `me` is this player's row with its rank, or null. */
  async function top(view, force) {
    const k = path(view), c = cache[k]; if (!force && c && Date.now() - c.t < FRESH) return c;
    const r = await call(`${STORE}/boards/${k}:runQuery`, { structuredQuery: { from: [{ collectionId: 'scores' }], orderBy: [{ field: { fieldPath: 'score' }, direction: 'DESCENDING' }], limit: TOP } });
    const rows = r.filter(x => x.document).map(x => row(x.document)); rows.forEach((x, i) => { x.rank = i && rows[i - 1].score === x.score ? rows[i - 1].rank : i + 1; });
    let own = me.id ? rows.find(x => x.id === me.id) || null : null;
    if (!own && me.id && rows.length === TOP) { own = await mine(view); if (own) own.rank = await rank(view, own.score); }
    return cache[k] = { t: Date.now(), rows, me: own };
  }
  async function put(view, run) {
    const old = await mine(view); if (old && old.score >= run.score && (old.name === run.name || old.score > run.score)) return { kept: old.score > run.score };
    const f = { name: { stringValue: run.name }, score: { integerValue: String(run.score) }, dist: { integerValue: String(run.dist) }, mult: { integerValue: String(run.mult) } };
    await call(`${STORE}:commit`, { writes: [{ update: { name: `${DOCS}/boards/${path(view)}/scores/${me.id}`, fields: f }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }] }, { auth: true });
    return { kept: false };
  }
  /** Post a run to both boards. Resolves to { all, week }, each { rank, score, kept }. */
  async function post({ name, score, dist, mult }) {
    await signIn(); me.name = name; keep(); const run = { name, score, dist, mult }, out = {};
    for (const v of ['all', 'week']) try { const p = await put(v, run), t = await top(v, true); out[v] = { kept: p.kept, rank: t.me?.rank, score: t.me?.score }; } catch (e) { if (v === 'all') throw e; }
    return out;
  }
  return { on: !!(CFG.apiKey && CFG.projectId), top, post, get id() { return me.id; }, get name() { return me.name || ''; } };
}
