// The leaderboard sheet: opened from the menu or the results, sits on top of whichever screen is showing.
import { createBoard, nameProblem } from './board.js';
const $ = (id) => document.getElementById(id), fmt = (n) => Math.floor(n || 0).toLocaleString('en-US');

export function createScores({ sfx = () => {} } = {}) {
  const board = createBoard(), box = $('s-board'), list = $('b-list'), own = $('b-own'), note = $('b-note'), form = $('b-form'), input = $('b-name'), go = $('b-post'), said = $('b-said'), offerBtn = $('o-post'), offerTxt = $('o-post-txt');
  document.body.dataset.board = board.on ? 'on' : 'off';
  let open = false, view = 'all', run = null, busy = false, under = null, asked = 0;

  function line(r) {
    const li = document.createElement('li'); if (r.id === board.id) li.className = 'me'; if (r.rank <= 3) li.dataset.top = r.rank;
    for (const [c, t] of [['rk', r.rank], ['nm', r.name], ['ds', fmt(r.dist) + ' m'], ['sc', fmt(r.score)]]) { const s = document.createElement('span'); s.className = c; s.textContent = t; li.append(s); }   // names are other people's text: textContent only
    return li;
  }
  function say(text, retry) { note.hidden = !text; note.querySelector('p').textContent = text || ''; note.querySelector('button').hidden = !retry; }
  async function load(force) {
    const n = ++asked; list.replaceChildren(); own.replaceChildren(); own.hidden = true; say('Fetching times');
    try {
      const t = await board.top(view, force); if (n !== asked) return;
      say(t.rows.length ? '' : view === 'week' ? 'No scores yet this week. Go set one.' : 'No scores yet. Go set one.'); list.replaceChildren(...t.rows.map(line)); list.scrollTop = 0;
      if (t.me && !t.rows.some(r => r.id === t.me.id)) { own.replaceChildren(line(t.me)); own.hidden = false; } else list.querySelector('.me')?.scrollIntoView({ block: 'nearest' });
    } catch { if (n === asked) say('Could not reach the leaderboard.', true); }
  }
  function setView(v) { view = v; for (const b of box.querySelectorAll('[data-view]')) b.setAttribute('aria-selected', b.dataset.view === v); }
  function drawForm() {
    const can = !!run && !run.sent; form.hidden = !can; if (!can) return;
    $('b-run').textContent = fmt(run.score); if (!input.value) input.value = board.name; go.disabled = busy; go.textContent = busy ? 'Posting' : 'Post';
  }
  function show(v = 'all') {
    if (open || !board.on) return; open = true; under = document.querySelector('.screen:not([hidden]):not(#s-board):not(#s-loading)'); if (under) under.inert = true;
    box.hidden = false; box.classList.remove('enter'); void box.offsetWidth; box.classList.add('enter'); said.textContent = ''; said.dataset.k = ''; setView(v); drawForm(); load(); sfx('ui');
    if (!form.hidden && document.body.dataset.input === 'keys') input.focus({ preventScroll: true }); else box.querySelector('.b-close').focus({ preventScroll: true, focusVisible: false });
  }
  function close() { if (!open) return; open = false; asked++; input.blur(); box.hidden = true; if (under) under.inert = false; under = null; scrollTo(0, 0); sfx('ui'); }

  async function send() {
    if (busy || !run || run.sent) return; const name = input.value.trim().replace(/\s+/g, ' '), bad = nameProblem(name);
    if (bad) { said.dataset.k = 'bad'; said.textContent = bad; input.focus(); return; }
    const r = run; busy = true; said.textContent = ''; drawForm(); input.blur();
    try {
      const o = await board.post({ name, score: r.score, dist: r.dist, mult: r.mult }); r.sent = true; input.value = name; const a = o.all, w = o.week;
      said.dataset.k = 'ok'; said.textContent = (a.kept ? `Your best, ${fmt(a.score)}, still stands. ` : 'Posted! ') + [a.rank && `#${a.rank} all time`, w?.rank && `#${w.rank} this week`].filter(Boolean).join(', ') + '.';
      if (r === run) { offerTxt.textContent = a.rank ? `You are #${a.rank} all time` : 'See the leaderboard'; offerBtn.classList.add('sent'); }
      sfx(a.kept ? 'ui' : 'best'); if (open) load();
    } catch (e) {
      said.dataset.k = 'bad'; said.textContent = e.status === 403 ? 'The leaderboard turned that one down.' : e.status === 429 ? 'The leaderboard is full for today. Try tomorrow.' : 'Could not post. Check your connection and try again.';
    } finally { busy = false; drawForm(); }
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); send(); });
  input.addEventListener('input', () => { said.textContent = ''; });
  box.addEventListener('click', (e) => { const v = e.target.closest('[data-view]'); if (v) { if (v.dataset.view !== view) { setView(v.dataset.view); load(); sfx('ui'); } } else if (e.target === box || e.target.closest('.b-close')) close(); else if (e.target.closest('.b-retry')) load(true); });
  box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); });       // typing a name must never steer the game
  for (const b of document.querySelectorAll('[data-scores]')) b.addEventListener('click', () => show());

  return {
    get open() { return open; }, close,
    /** Results are up: remember this run so it can be posted. */
    offer(r) { run = r.score > 0 && r.dist > 0 ? { ...r } : null; offerBtn.hidden = !run; offerBtn.classList.remove('sent'); offerTxt.textContent = 'Post to the leaderboard'; },
    clear() { run = null; },
  };
}
