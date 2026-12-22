// All DOM work for Torque Thief. The markup lives in index.html; this file only fills it in.
// hud() runs every frame, so everything goes through small "last value" caches and touches the DOM on change only.
const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.floor(n || 0).toLocaleString('en-US');
const icon = (name, cls = '') => `<svg class="${cls}"><use href="#i-${name}"/></svg>`;
const clamp01 = (v) => Math.min(1, Math.max(0, v || 0));
const LEVELS = ['auto', 'high', 'mid', 'low'], LEVEL_NAME = { auto: 'Auto', high: 'High', mid: 'Medium', low: 'Low' };
const POWER_NAME = { magnet: 'Magnet', wing: 'Rear wing', impact: 'Impact wrench' };
const TOAST_KIND = { near: 'near', nearmiss: 'near', combo: 'near', power: 'power', magnet: 'power', wing: 'power', impact: 'power', socket: 'power', nut: 'power', pickup: 'power', best: 'power', boost: 'boost', smash: 'boost', warn: 'warn', hit: 'warn', bad: 'warn', mission: 'mission', good: 'mission' };
const TUT = {
  'left-right': { touch: 'Swipe to change lanes', keys: 'Change lanes', art: `${icon('arrow', 'dir')}${icon('hand', 'hand sw-x')}${icon('arrow', 'dir right')}`, caps: [icon('arrow'), icon('arrow', 'dir right')] },
  jump: { touch: 'Swipe up to jump', keys: 'Jump', art: `${icon('hand', 'hand sw-u')}${icon('arrow', 'dir up')}`, caps: [icon('arrow', 'dir up')] },
  roll: { touch: 'Swipe down to roll', keys: 'Roll', art: `${icon('hand', 'hand sw-d')}${icon('arrow', 'dir down')}`, caps: [icon('arrow', 'dir down')] },
  boost: { touch: 'Double-tap to go full send', keys: 'Go full send', art: icon('hand', 'hand sw-t'), caps: ['Space'] },
};

export function createUI(handlers = {}) {
  const call = (name, ...a) => { const f = handlers[name]; if (f) return f(...a); };
  const root = document.body, screens = {}; for (const n of ['loading', 'menu', 'hud', 'paused', 'over']) screens[n] = $('s-' + n);
  let current = 'loading', muted = false, level = 'auto', shownAt = 0;

  /* ---------- input mode, and keeping the page still ---------- */
  const setInput = (m) => { if (root.dataset.input !== m) root.dataset.input = m; };
  setInput(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys');
  addEventListener('pointerdown', (e) => setInput(e.pointerType === 'touch' ? 'touch' : 'keys'), { capture: true, passive: true });
  addEventListener('keydown', () => setInput('keys'), { capture: true, passive: true });
  for (const ev of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart', 'dragstart']) document.addEventListener(ev, (e) => { if (!e.target.closest?.('input')) e.preventDefault(); });
  document.addEventListener('touchmove', (e) => { if (e.cancelable && !e.target.closest?.('.b-list')) e.preventDefault(); }, { passive: false });

  /* ---------- buttons ---------- */
  const ACT = {
    play: () => call('onPlay'), pause: () => call('onPause'), resume: () => call('onResume'), restart: () => call('onRestart'), home: () => call('onHome'),
    mute: () => { setMuted(!muted); call('onMute', muted); },
    quality: () => { setQuality(LEVELS[(LEVELS.indexOf(level) + 1) % LEVELS.length]); call('onQuality', level); },
  };
  $('ui').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]'); if (!b || b.dataset.act === 'boost') return;
    if (current === 'over' && performance.now() - shownAt < 550) return;      // a panicked swipe should not skip the results
    ACT[b.dataset.act]?.(); if (current === 'hud') b.blur();
  });
  // Full send fires on touch-down so it feels instant, and never doubles as the start of a swipe
  const send = $('h-send');
  send.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (pack.state === 'ready') call('onBoost'); });

  function setMuted(b) {
    muted = !!b;
    for (const el of document.querySelectorAll('.mute')) { el.setAttribute('aria-pressed', muted); el.querySelector('use').setAttribute('href', muted ? '#i-muted' : '#i-sound'); const l = el.querySelector('.mute-label'); if (l) l.textContent = muted ? 'Sound off' : 'Sound on'; }
  }
  function setQuality(l) {
    level = LEVELS.includes(l) ? l : 'auto';
    for (const el of document.querySelectorAll('.quality')) { el.querySelector('.q-label').textContent = LEVEL_NAME[level]; el.setAttribute('aria-label', `Graphics quality: ${LEVEL_NAME[level]}`); }
  }

  /* ---------- screens ---------- */
  function show(name) {
    if (!screens[name]) return;
    const hudUnder = name === 'hud' || name === 'paused';
    for (const n in screens) { if (n === 'loading') continue; screens[n].hidden = !(n === name || (n === 'hud' && hudUnder)); }
    const ld = screens.loading; if (name === 'loading') { ld.hidden = false; ld.classList.remove('gone'); } else if (!ld.hidden && !ld.classList.contains('gone')) { ld.classList.add('gone'); setTimeout(() => { if (current !== 'loading') ld.hidden = true; }, 480); }
    if (name !== current && (name === 'menu' || name === 'over')) { const s = screens[name]; s.classList.remove('enter'); void s.offsetWidth; s.classList.add('enter'); }
    if (name !== 'hud') { stopCount(false); tutorial(null); bubble.classList.remove('on'); zoneEl.classList.remove('on'); toasts.forEach(t => t.classList.remove('on')); }
    current = name; shownAt = performance.now(); root.dataset.screen = name; document.activeElement?.blur?.();
    if (name === 'over') setTimeout(() => { if (current === 'over' && root.dataset.input === 'keys') screens.over.querySelector('.btn-go').focus({ preventScroll: true, focusVisible: false }); }, 600);
    if (name !== 'over') stopTally();
  }
  const loadCells = [...$('load-pack').querySelectorAll('b')], last = {};
  function setLoading(v) { v = clamp01(v); fillCells(loadCells, v, 'load', true); const p = Math.round(v * 100); if (p !== last.loadPct) $('load-pack').setAttribute('aria-valuenow', last.loadPct = p); }
  /** Spread 0..1 over a row of cells; each cell is quantised to 1/12 so it only repaints when it visibly moves. */
  function fillCells(cells, v, key, across) {
    const c = last[key] || (last[key] = new Array(cells.length).fill(-1));
    for (let i = 0; i < cells.length; i++) { const f = Math.round(clamp01(v * cells.length - i) * 12) / 12; if (f !== c[i]) { c[i] = f; cells[i].style.transform = across ? `scale(${f},1)` : `scale(1,${f})`; } }
  }

  /* ---------- HUD ---------- */
  const set = (key, v, fn) => { if (last[key] === v) return false; last[key] = v; fn(v); return true; };
  const replay = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
  const scoreEl = $('h-score'), digits = []; const addDigit = () => { const d = document.createElement('i'), t = document.createTextNode(''); d.append(t); scoreEl.prepend(d); digits.unshift({ t, v: '' }); }; for (let i = 0; i < 6; i++) addDigit();
  function score(n) {
    n = Math.max(0, Math.floor(n || 0)); if (n === last.score) return; last.score = n;
    const s = String(n); while (s.length > digits.length) addDigit();
    const pad = digits.length - s.length; for (let i = 0; i < digits.length; i++) { const v = i < pad ? '' : s[i - pad]; if (digits[i].v !== v) digits[i].t.nodeValue = digits[i].v = v; }
  }
  const nutsEl = $('h-nuts'), nutTag = nutsEl.parentElement, distEl = $('h-dist'), multEl = $('h-mult'), packEl = $('h-pack'), packBody = packEl.querySelector('.pack'), packCells = [...packEl.querySelectorAll('.cells b')], pack = { state: 'charge', cells: 0 };
  const dangerEl = document.querySelector('.danger'), dangerTape = document.querySelector('.danger-tape');
  function hud(h) {
    score(h.score);
    if (set('nuts', Math.floor(h.nuts || 0), (v) => { nutsEl.textContent = fmt(v); }) && h.nuts > 0) replay(nutTag, 'pop');
    set('dist', Math.floor(h.dist || 0), (v) => { distEl.textContent = fmt(v); });
    set('mult', h.mult || 1, (v) => { multEl.textContent = 'x' + (Number.isInteger(v) ? v : v.toFixed(1)); multEl.style.fontSize = v >= 100 ? '.8em' : ''; if (v > 1) replay(multEl, 'pop'); });
    const boosting = clamp01(h.boosting), charge = clamp01(h.charge), state = boosting > 0 ? 'boost' : charge >= .999 ? 'ready' : 'charge';
    fillCells(packCells, boosting > 0 ? boosting : charge, 'pack');
    const full = Math.floor(charge * 8 + .001); if (full > pack.cells && state === 'charge') replay(packBody, 'tick'); pack.cells = full;
    if (state !== pack.state) { pack.state = packEl.dataset.state = root.dataset.pack = state; send.disabled = state !== 'ready'; if (state === 'ready') $('live').textContent = 'Battery full. Full send is ready.'; }
    powers(h.powers || []);
    const d = Math.round(clamp01(h.danger) * 20) / 20; set('danger', d, (v) => { dangerEl.style.opacity = v ? .15 + v * .85 : 0; dangerTape.style.transform = `translateY(${(100 - v * 100).toFixed(0)}%)`; });
  }
  const powerBox = $('h-powers'), powerEls = {};
  function powers(list) {
    for (const id in powerEls) powerEls[id].seen = false;
    for (const p of list) {
      let e = powerEls[p.id];
      if (!e) { const el = document.createElement('div'); el.className = 'power'; el.setAttribute('aria-label', POWER_NAME[p.id] || p.id); el.innerHTML = `${icon(p.id)}<svg class="ring" viewBox="0 0 56 56"><circle class="r0" cx="28" cy="28" r="23"/><circle class="r1" cx="28" cy="28" r="23" pathLength="100"/></svg>`; e = powerEls[p.id] = { el, arc: el.querySelector('.r1'), left: -1, on: false, low: false }; }
      if (!e.on) { powerBox.append(e.el); e.on = true; }
      e.seen = true; const l = Math.round(clamp01(p.left) * 100); if (l !== e.left) { e.left = l; e.arc.style.strokeDashoffset = 100 - l; const low = l < 25; if (low !== e.low) { e.low = low; e.el.classList.toggle('low', low); } }
    }
    for (const id in powerEls) { const e = powerEls[id]; if (e.on && !e.seen) { e.el.remove(); e.on = false; } }
  }

  /* ---------- transient feedback ---------- */
  const zoneEl = $('zone'), zoneB = zoneEl.querySelector('b'), zoneS = zoneEl.querySelector('span');
  zoneEl.addEventListener('animationend', () => zoneEl.classList.remove('on'));
  function zone({ name = '', sub = '' } = {}) { zoneB.textContent = name; zoneS.textContent = sub; replay(zoneEl, 'on'); }

  const toastBox = $('toasts'), toasts = []; let toastN = 0;
  for (let i = 0; i < 4; i++) { const t = document.createElement('div'); t.className = 'toast'; t.addEventListener('animationend', () => t.classList.remove('on')); toastBox.append(t); toasts.push(t); }
  function toast(text, kind = '') {
    const i = toastN++ % toasts.length, t = toasts[i], busy = toasts.filter(x => x !== t && x.classList.contains('on')).map(x => x.row);
    t.row = [0, 1, 2, 3].find(s => !busy.includes(s)) ?? 0; t.style.top = t.row * (innerWidth >= 900 && innerHeight > 540 ? 62 : 46) + 'px';
    t.textContent = text; t.dataset.k = TOAST_KIND[kind] || ''; t.style.setProperty('--a', [-4, 3, -2, 5][i] + 'deg'); replay(t, 'on');
  }
  const bubble = $('bark'), bubbleP = bubble.querySelector('p'); let barkT = 0;
  function bark(text) { bubbleP.textContent = text; bubble.classList.add('on'); clearTimeout(barkT); barkT = setTimeout(() => bubble.classList.remove('on'), 1600); }
  const edges = {}; for (const k of ['hit', 'pickup', 'boost']) { edges[k] = document.querySelector('.edge-' + k); edges[k].addEventListener('animationend', (e) => e.target.classList.remove('on')); }
  function flash(kind) { const e = edges[kind]; if (e) replay(e, 'on'); }

  const countEl = $('count'), countB = countEl.querySelector('b'); let countDone = null, countT = 0;
  function stopCount(ok) { if (!countDone) return; clearTimeout(countT); countEl.classList.remove('on'); const f = countDone; countDone = null; f(ok); }
  /** 3-2-1. Resolves true when it finishes, false if another screen interrupts it. onTick(3|2|1|0) is optional, for beeps. */
  function countdown(onTick) {
    stopCount(false);
    return new Promise((res) => {
      countDone = res; countEl.classList.add('on'); let n = 3;
      const beat = () => { onTick?.(n); if (n === 0) return stopCount(true); countB.textContent = n--; replay(countB, 'beat'); countT = setTimeout(beat, 600); }; beat();
    });
  }
  const tut = $('tut'), tutArt = tut.querySelector('.tut-art'), tutText = tut.querySelector('.tut-text'); let tutStep = null, tutMode = '';
  function tutorial(step) {
    const mode = root.dataset.input; if (step === tutStep && (!step || mode === tutMode)) return; tutStep = step || null; tutMode = mode;
    const t = TUT[step]; if (!t) { tut.classList.remove('on'); return; }
    tutArt.innerHTML = mode === 'touch' ? t.art : t.caps.map(c => `<span class="cap">${c}</span>`).join(''); tutText.textContent = t[mode]; tut.classList.add('on');
  }

  /* ---------- menu and results ---------- */
  function missions(ul, list = []) {
    ul.replaceChildren(...list.map((m) => {
      const li = document.createElement('li'), done = !!m.done; li.className = done ? 'done' : '';
      li.innerHTML = `<span class="box">${icon('check')}</span><span class="txt"></span>${done ? '<span class="stamp">Pass</span>' : `<span class="n">${fmt(m.progress)}/${fmt(m.goal)}</span>`}<span class="bar"><i style="transform:scaleX(${clamp01(m.progress / (m.goal || 1)).toFixed(3)})"></i></span>`;
      li.querySelector('.txt').textContent = m.text; return li;
    }));
  }
  function menu({ best = 0, nuts = 0, sockets = 0, missions: list = [] } = {}) {
    $('m-best').textContent = fmt(best); $('m-nuts').textContent = fmt(nuts); $('m-sockets').textContent = fmt(sockets);
    missions($('m-missions'), list);
  }
  let tallyRaf = 0; const stopTally = () => { cancelAnimationFrame(tallyRaf); tallyRaf = 0; };
  function over({ score: sc = 0, best = 0, isBest = false, nuts = 0, dist = 0, sockets = 0, zone: z = '', quip = '', missions: list = [] } = {}) {
    stopTally(); const zn = typeof z === 'string' ? z : z?.name || '';
    $('o-quip').textContent = quip; $('o-zone').textContent = zn; $('o-best').textContent = `Best ${fmt(best)}`; $('o-new').classList.remove('on'); missions($('o-missions'), list);
    const rows = [[$('o-score'), sc], [$('o-dist'), dist], [$('o-nuts'), nuts], [$('o-sockets'), sockets]], still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('o-score').style.fontSize = sc >= 1e6 ? '.8em' : '';
    const put = (k) => { for (const [el, v] of rows) { const t = fmt(v * k); if (el.textContent !== t) el.textContent = t; } };
    const finish = () => { put(1); tallyRaf = 0; $('o-new').classList.toggle('on', !!isBest); $('live').textContent = `Busted. Score ${fmt(sc)}. ${isBest ? 'New best.' : `Best ${fmt(best)}.`}`; };
    if (still) return finish(); put(0); const t0 = performance.now() + 350, len = 900;
    const tick = (t) => { const k = clamp01((t - t0) / len); if (k >= 1) return finish(); put(1 - (1 - k) ** 3); tallyRaf = requestAnimationFrame(tick); }; tallyRaf = requestAnimationFrame(tick);
  }

  // the full-send burst is one spiky polygon used three times: shadow, vinyl border, face
  const spikes = 13, pts = Array.from({ length: spikes * 2 }, (_, i) => { const a = i / spikes * Math.PI, r = i % 2 ? 43 : 53; return `${(60 + Math.cos(a) * r).toFixed(1)} ${(60 + Math.sin(a) * r).toFixed(1)}`; });
  for (const p of send.querySelectorAll('.burst path')) p.setAttribute('d', `M${pts.join('L')}Z`);
  packEl.dataset.state = root.dataset.pack = 'charge'; setMuted(false); setQuality('auto'); document.fonts?.load?.('40px "Bowlby One"').catch(() => {});

  return { show, setLoading, hud, zone, toast, bark, flash, countdown, tutorial, menu, over, setMuted, setQuality, get screen() { return current; } };
}
