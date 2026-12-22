// Endless course generator. It walks an always-survivable path down the track and builds hazards around it,
// so every row has a solution. The path is kept as `hints`, which the test bot follows.
import { PROPS } from './props.js';
import { ZONES, ZONE_LEN } from './config.js';

const SETS = {
  shop:      { low: ['toolbox', 'jacks', 'tires'], high: ['harness', 'rearwing'], mid: ['pushbar'], full: ['chest', 'cnc'], block: ['crate', 'scrutiny'], moving: ['cart'] },
  tech:      { low: ['pack', 'toolbox', 'cones'], high: ['gate', 'harness'], mid: ['pushbar'], full: ['charger', 'chest'], block: ['scrutiny', 'crate'], moving: ['cart'] },
  paddock:   { low: ['tires', 'toolbox', 'jacks'], high: ['rearwing', 'gate'], mid: ['barrier', 'pushbar'], full: ['tirewall', 'chest'], block: ['hauler', 'crate'], moving: ['cart', 'rival'] },
  autocross: { low: ['cones', 'cones', 'tires'], high: ['gate', 'rearwing'], mid: ['barrier'], full: ['tirewall', 'charger'], block: ['hauler', 'scrutiny'], moving: ['rival'] },
  endurance: { low: ['pack', 'cones', 'jacks'], high: ['harness', 'rearwing'], mid: ['barrier'], full: ['charger', 'tirewall'], block: ['hauler', 'crate'], moving: ['rival'] },
};
export const AIR = .62;                       // seconds a normal jump lasts
export const speedAt = (s) => 13.5 + 15.5 * (1 - Math.exp(-s / 2600));

export function createCourse({ rnd, obstacle, nut, pickup }) {
  let at, pl, rows, sincePickup, sinceSocket, hints, lastKind;
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const set = () => SETS[ZONES[Math.floor(at / ZONE_LEN) % ZONES.length].id];
  const len = (n) => PROPS[n].len;
  const diff = () => Math.min(1, at / 3000);
  const gap = (v) => v * (1.22 - .42 * diff());
  const line = (lane, s, n, y = .75, step = 1.7) => { for (let i = 0; i < n; i++) nut(lane, s + i * step, y); };
  const arc = (lane, mid, v, base = 0) => { const L = v * AIR; for (let i = -3; i <= 3; i++) { const u = i / 3.4; nut(lane, mid + u * L / 2, base + .75 + 1.75 * (1 - u * u)); } };
  const move = () => { const o = [pl - 1, pl + 1].filter(l => l >= 0 && l <= 2); return rnd() < .82 ? pick(o) : pl; };
  const blocker = (S) => { const r = rnd(); return pick(r < .5 ? S.full : r < .68 ? S.low : r < .86 ? S.high : S.mid); };

  function pickLane(v, S) {                    // move to the open lane
    const np = move(), d = diff();
    for (let l = 0; l < 3; l++) if (l !== np && (l === pl || rnd() < .45 + .45 * d)) obstacle(blocker(S), l, at);
    if (rnd() < .75) line(np, at - 3.4, 5);
    hints.push({ s: at, lane: np, act: null }); pl = np; at += gap(v);
  }
  function action(v, S) {                      // every lane is blocked, the path needs a jump or a roll
    const np = move(), act = rnd() < .55 ? 'jump' : 'roll', n = act === 'jump' ? pick(rnd() < .75 ? S.low : S.mid) : pick(rnd() < .75 ? S.high : S.mid);
    for (let l = 0; l < 3; l++) if (l !== np) obstacle(rnd() < .55 + .2 * diff() ? pick(S.full) : blocker(S), l, at);
    obstacle(n, np, at); const c = at + len(n) / 2;
    if (act === 'jump') arc(np, c, v); else line(np, c - 3, 5, .45, 1.5);
    hints.push({ s: at, lane: np, act, c }); pl = np; at += gap(v) + len(n);
    if (rnd() < diff() * .5) {                 // quick follow-up in the same lane
      const a2 = act === 'jump' ? 'roll' : 'jump', m = pick(a2 === 'jump' ? S.low : S.high); at -= gap(v) * .22;
      obstacle(m, np, at); hints.push({ s: at, lane: np, act: a2, c: at + len(m) / 2 }); at += gap(v) + len(m);
    }
  }
  function canyon(v, S) {                      // long blocks on both sides, hazards down the middle
    const np = pl, b = pick(S.block), n = 2 + Math.floor(rnd() * 2), L = len(b) + .6, end = at + n * L;
    for (let l = 0; l < 3; l++) if (l !== np) for (let i = 0; i < n; i++) if (l === 1 || Math.abs(l - np) === 1 || rnd() < .6) obstacle(b, l, at + i * L);
    line(np, at, 4);
    for (let s = at + gap(v) * .9; s < end - 4; s += gap(v) * 1.15) {
      const act = rnd() < .5 ? 'jump' : 'roll', m = pick(act === 'jump' ? S.low : S.high), c = s + len(m) / 2;
      obstacle(m, np, s); hints.push({ s, lane: np, act, c }); if (act === 'jump') arc(np, c, v); else line(np, c - 2, 3, .45);
    }
    hints.push({ s: end, lane: np, act: null }); at = end + gap(v) * .8;
  }
  function rooftop(v, S) {                     // ramp up, run along the roofs, jump the gaps
    const np = move(), b = pick(S.block), n = 2 + Math.floor(rnd() * 3), R = len('ramp'), g = v * .3;
    if (np !== pl) { hints.push({ s: at, lane: np, act: null }); at += gap(v) * .45; }
    obstacle('ramp', np, at); hints.push({ s: at, lane: np, act: null }); let s = at + R;
    for (let i = 0; i < n; i++) {
      obstacle(b, np, s); const e = s + len(b);
      if (i === n - 1 && at - sinceSocket > 900) { pickup('socket', np, e - 3, 3.5); sinceSocket = at; } else line(np, s + 1.2, Math.floor((len(b) - 2) / 1.8), 3.35, 1.8);
      if (i < n - 1) { hints.push({ s: e, lane: np, act: 'jump', c: e + g / 2 }); arc(np, e + g / 2, v, 2.6); }
      s = e + g;
    }
    const end = s - g;                         // the ground lanes beside it stay playable too
    for (let l = 0; l < 3; l++) if (l !== np) for (let q = at + gap(v); q < end - 6; q += gap(v) * 1.5) { if (rnd() < .8) obstacle(blocker(S), l, q); if (rnd() < .5) line(l, q + 5, 3); }
    hints.push({ s: end, lane: np, act: null }); pl = np; at = end + gap(v) * 1.15;
  }
  function traffic(v, S) {                     // oncoming cars in two lanes
    const np = move(), n = 2 + Math.floor(rnd() * 2 + diff()), m = pick(S.moving);
    line(np, at + 6, 9, .75, 2.2); hints.push({ s: at + 4, lane: np, act: null });
    let s = at + v * 1.9; const o = [0, 1, 2].filter(l => l !== np);
    for (let i = 0; i < n; i++) { obstacle(m, o[i % 2], s, 8.5); s += v * .75 + 4; }
    hints.push({ s, lane: np, act: null }); pl = np; at = s + gap(v) * .5;
  }
  function breather(v) {                       // weaving nut ribbon plus a power-up
    const n = 16; for (let i = 0; i < n; i++) { const k = Math.min(1, i / 5); nut(pl + (1 - pl) * k + Math.sin(i / n * Math.PI * 2) * k * .95, at + i * 1.9, .75); }
    if (at - sincePickup > 150) { pickup(pick(['magnet', 'wing', 'impact', 'bolt', 'bolt']), pick([0, 1, 2]), at + n * 1.9 + 3, 1.0); sincePickup = at; }
    at += n * 1.9 + gap(v) * .9;
  }
  return {
    get hints() { return hints; },
    reset() { at = 46; pl = 1; rows = 0; sincePickup = -80; sinceSocket = 0; hints = []; lastKind = null; line(1, 14, 8); },
    /** Skip generation ahead, used after a flight so landings are clean. */
    skipTo(s) { at = Math.max(at, s); },
    get at() { return at; }, set lane(l) { pl = l; },
    fill(until) {
      while (at < until) {
        const v = speedAt(at), S = set(), r = rnd(), d = diff(); rows++;
        let k = rows % 6 === 0 ? 'breather' : r < .15 ? 'rooftop' : r < .24 + .06 * d ? 'canyon' : r < .36 + .1 * d && at > 420 ? 'traffic' : r < .7 ? 'pickLane' : 'action';
        if (rows < 4) k = ['pickLane', 'pickLane', 'action'][rows - 1]; else if (k === lastKind && k !== 'pickLane' && k !== 'action') k = 'pickLane';
        lastKind = k; ({ breather, rooftop, canyon, traffic, pickLane, action })[k](v, S);
      }
      while (hints.length && hints[0].s < until - 400) hints.shift();
    },
  };
}
