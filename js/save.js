// Progress lives in this browser only. Missing or blocked storage just means a fresh start.
import { rng } from './art.js';
const KEY = 'torque-thief-v1';
const DEF = { best: 0, nuts: 0, sockets: 0, level: 0, muted: false, quality: 'auto', runs: 0, slots: null };
// stat keys are counted by the game; `run` missions reset each run
const POOL = [
  { k: 'nuts', text: (n) => `Collect ${n} hex nuts in one run`, base: 60, add: 25, run: true }, { k: 'dist', text: (n) => `Run ${n} m without getting caught`, base: 500, add: 200, run: true },
  { k: 'roll', text: (n) => `Roll under ${n} obstacles`, base: 8, add: 4 }, { k: 'jump', text: (n) => `Jump over ${n} obstacles`, base: 10, add: 5 },
  { k: 'near', text: (n) => `Pull off ${n} near misses`, base: 5, add: 3 }, { k: 'smash', text: (n) => `Smash ${n} things in the race car`, base: 6, add: 4 },
  { k: 'boost', text: (n) => `Go full send ${n} times`, base: 2, add: 1 }, { k: 'fly', text: (n) => `Catch ${n} rear wing flights`, base: 1, add: 1 },
  { k: 'power', text: (n) => `Grab ${n} power-ups`, base: 3, add: 2 }, { k: 'roof', text: (n) => `Run ${n} m on rooftops`, base: 80, add: 50 },
  { k: 'socket', text: () => 'Find a 10mm socket', base: 1, add: 0 }, { k: 'dodge', text: (n) => `Dodge ${n} of Chief Mo's throws`, base: 3, add: 2 },
];
export function createSave() {
  let d = { ...DEF }; try { d = { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* fresh start */ }
  const r = rng(Date.now());
  const fresh = () => { const used = d.slots.map(m => m && m.k), c = POOL.filter(m => !used.includes(m.k)), m = c[Math.floor(r() * c.length)]; return { k: m.k, goal: m.base + m.add * Math.min(8, Math.floor(d.level / 3)), have: 0, done: false }; };
  if (!Array.isArray(d.slots) || d.slots.length !== 3 || d.slots.some(m => !POOL.find(p => p.k === m?.k))) { d.slots = []; for (const k of ['nuts', 'roll', 'boost']) { const m = POOL.find(p => p.k === k); d.slots.push({ k, goal: m.base, have: 0, done: false }); } }
  const def = (m) => POOL.find(p => p.k === m.k);
  return {
    data: d, write() { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* private mode */ } },
    get mult() { return 1 + d.level; },
    list() { return d.slots.map(m => ({ text: def(m).text(m.goal), progress: Math.min(m.goal, Math.floor(m.have)), goal: m.goal, done: m.done })); },
    startRun() { for (const m of d.slots) if (def(m).run && !m.done) m.have = 0; d.slots = d.slots.map(m => m.done ? null : m); for (let i = 0; i < 3; i++) if (!d.slots[i]) d.slots[i] = fresh(); },
    /** Add progress; returns the mission text when one completes. */
    count(k, n = 1) { for (const m of d.slots) if (m.k === k && !m.done) { m.have += n; if (m.have >= m.goal) { m.done = true; d.level++; return def(m).text(m.goal); } } return null; },
  };
}
