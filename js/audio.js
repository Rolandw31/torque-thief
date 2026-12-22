// All sound for Torque Thief, synthesised with WebAudio. No files. The tune is original.
// Drums and noises are rendered once into small buffers, so a playing hit costs one buffer source.
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
const TAU = Math.PI * 2, BPM = { menu: 104, run: 124, boost: 124, fly: 124 };
const MAX_SFX = 14;

/* ---------- the tune: D minor, four-bar phrases, [step, midi, length in 16ths] ---------- */
const HOOK = [
  [[0, 74, 2], [3, 77, 2], [6, 74, 1], [8, 81, 2], [10, 80, 1], [11, 79, 2], [14, 77, 2]],
  [[0, 79, 2], [3, 77, 2], [6, 74, 1], [7, 72, 2], [10, 74, 4]],
  [[0, 74, 2], [3, 77, 2], [6, 74, 1], [8, 82, 2], [10, 81, 1], [11, 79, 2], [14, 77, 2]],
  [[0, 76, 2], [3, 79, 2], [6, 82, 2], [8, 84, 3], [11, 81, 2], [14, 84, 1], [15, 85, 1]],
];
const ANSWER = [
  [[0, 86, 3], [4, 84, 1], [6, 81, 2], [8, 84, 2], [11, 81, 1], [12, 79, 2], [14, 77, 2]],
  [[0, 79, 2], [2, 81, 1], [4, 77, 2], [7, 74, 1], [8, 77, 2], [10, 79, 4]],
  [[0, 82, 3], [4, 81, 1], [6, 77, 2], [8, 82, 2], [11, 81, 1], [12, 79, 2], [14, 77, 2]],
  [[0, 79, 2], [3, 80, 1], [4, 81, 2], [7, 77, 1], [8, 76, 2], [10, 72, 1], [12, 74, 4]],
];
// chord voicings (mid register) and bass roots per bar: Dm9, G13, Bbmaj7, C9
const CHORDS = [[65, 69, 72, 76], [65, 71, 74, 76], [65, 69, 70, 74], [64, 70, 72, 74]], ROOTS = [38, 43, 34, 36];
const BASS = [[0, 0, 2], [3, 0, 1], [6, 12, 1], [7, 0, 1], [10, 10, 1], [11, 12, 1], [14, 7, 1], [15, 0, 1]];
const BASS_V = [[0, 0, 2], [3, 0, 1], [7, 0, 1], [10, 7, 1], [11, 0, 2], [14, 10, 1]];
const STABS = [2, 5, 10, 13], ARP = [0, 1, 2, 3, 2, 1, 3, 2];
// bars per section, looped from `loop`
const FORM = [['intro', 4], ['verse', 8], ['drop', 8], ['break', 4], ['drop2', 8]], FORM_LEN = 32, LOOP_FROM = 4;
const sectionAt = (bar) => { let b = bar < FORM_LEN ? bar : LOOP_FROM + (bar - LOOP_FROM) % (FORM_LEN - LOOP_FROM); for (const [n, l] of FORM) { if (b < l) return [n, b, l]; b -= l; } };
const NUT_SCALE = [74, 77, 79, 81, 84, 86, 89, 91, 93, 96, 98];

export class Engine {
  constructor(ctx) {
    const c = this.c = ctx, g = (v, to) => { const n = c.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    this.g = g; this.intensity = .3; this.mode = 'off'; this.voices = []; this.step = 0; this.next = 0; this.transpose = 0;
    // master: glue compressor, then a fast limiter, then a soft clipper as the last safety net
    const clip = c.createWaveShaper(), cv = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1) * 1.5; cv[i] = Math.tanh(x) * .94; } clip.curve = cv; clip.connect(c.destination);
    this.out = g(.74, clip); const lim = c.createDynamicsCompressor(); this.setComp(lim, -7, 3, 14, .002, .09); lim.connect(this.out);
    const comp = c.createDynamicsCompressor(); this.setComp(comp, -17, 10, 3, .008, .16); comp.connect(lim);
    this.master = g(1, comp);
    this.duckG = g(1, this.master); this.musicFade = g(0, this.duckG);
    this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 9000; this.tone.Q.value = .4; this.tone.connect(this.musicFade);
    this.pump = g(1, this.tone);                       // everything the kick pushes down
    this.drums = g(.4, this.musicFade); this.lead = g(.3, this.tone); this.bass = g(.2, this.pump); this.keys = g(.3, this.pump); this.pad = g(.15, this.pump); this.arp = g(.17, this.pump);
    this.sfxBus = g(1.15, this.master); this.motorBus = g(.55, this.master);
    // one short room and one dotted-eighth echo, shared
    const verb = c.createConvolver(), ir = c.createBuffer(2, c.sampleRate * .9 | 0, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < d.length; i++) { lp += ((Math.random() * 2 - 1) - lp) * .55; d[i] = lp * (1 - i / d.length) ** 3.2; } } verb.buffer = ir;
    this.verb = g(1, verb); verb.connect(g(.32, this.master)); this.lead.connect(g(.2, this.verb)); this.keys.connect(g(.22, this.verb)); this.sfxBus.connect(g(.07, this.verb));
    const dl = c.createDelay(1); this.delay = dl; dl.delayTime.value = 60 / 124 * .75; const fb = g(.32), dlp = c.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2600; dl.connect(dlp); dlp.connect(fb); fb.connect(dl); dlp.connect(g(.5, this.tone)); this.lead.connect(g(.34, dl)); this.arp.connect(g(.4, dl));
    this.saw = this.wave([1, .55, .36, .26, .2, .15, .11, .08, .06]); this.reed = this.wave([1, .1, .62, .08, .35, .05, .2, .03, .1]); this.ep = this.wave([1, .28, .05, .12, .02, .03]);
    this.buf = this.makeBuffers();
  }
  setComp(n, th, knee, ratio, a, r) { n.threshold.value = th; n.knee.value = knee; n.ratio.value = ratio; n.attack.value = a; n.release.value = r; }
  wave(h) { const im = new Float32Array(h.length + 1), re = new Float32Array(h.length + 1); h.forEach((v, i) => { im[i + 1] = v; }); return this.c.createPeriodicWave(re, im); }

  /* ---------- pre-rendered one-shots ---------- */
  makeBuffers() {
    const sr = this.c.sampleRate, make = (len, fn, peak = .9) => { const n = len * sr | 0, b = this.c.createBuffer(1, n, sr), d = b.getChannelData(0); fn(d, n); let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); const k = m ? peak / m : 0, f = Math.min(n, .004 * sr | 0); for (let i = 0; i < n; i++) d[i] *= k * Math.min(1, (n - 1 - i) / f); return b; };
    const nz = () => Math.random() * 2 - 1;
    // resonant two-pole band-pass over noise
    const bp = (f, q) => { const w = TAU * f / sr, r = Math.exp(-w / (2 * q)), a = 2 * r * Math.cos(w), b = -r * r; let y1 = 0, y2 = 0; return (x) => { const y = x + a * y1 + b * y2; y2 = y1; y1 = y; return y * (1 - r); }; };
    const B = {};
    B.noise = make(1.6, (d, n) => { for (let i = 0; i < n; i++) d[i] = nz(); });
    B.kick = make(.34, (d, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / sr; p += TAU * (47 + 128 * Math.exp(-t * 38) + 700 * Math.exp(-t * 420)) / sr; d[i] = Math.tanh(Math.sin(p) * 1.7) * Math.exp(-t * 8.5) * Math.min(1, t * 1400) + nz() * .22 * Math.exp(-t * 300); } });
    B.clap = make(.3, (d, n) => { const f = bp(1500, 1.6), h = bp(3400, 1.2); for (let i = 0; i < n; i++) { const t = i / sr; let e = Math.exp(-Math.max(0, t - .027) * 21) * (t > .027 ? 1 : 0); for (const o of [0, .009, .018]) if (t >= o) e += Math.exp(-(t - o) * 260) * .8; const x = nz() * e; d[i] = f(x) * 3 + h(x) * 1.1; } }, .85);
    B.snare = make(.2, (d, n) => { const f = bp(2600, .7); let p = 0; for (let i = 0; i < n; i++) { const t = i / sr; p += TAU * (185 + 90 * Math.exp(-t * 70)) / sr; d[i] = Math.sin(p) * Math.exp(-t * 28) * .7 + f(nz()) * 2.4 * Math.exp(-t * 22); } }, .8);
    const hat = (dec) => (d, n) => { const fr = [3170, 4270, 5410, 6630, 7990, 9210]; let a = 0, last = 0; for (let i = 0; i < n; i++) { const t = i / sr; let x = nz() * 1.5; for (const f of fr) x += Math.sin(TAU * f * t) > 0 ? .3 : -.3; a = .72 * (a + x - last); last = x; d[i] = a * Math.exp(-t * dec); } };
    B.hat = make(.07, hat(75), .6); B.open = make(.26, hat(15), .6); B.shake = make(.09, (d, n) => { const f = bp(7200, 1.4); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = f(nz()) * Math.sin(Math.PI * Math.min(1, t / .07)) ** 2; } }, .5);
    // torque-wrench click: two little steel pings a hair apart
    B.click = make(.09, (d, n) => { for (let i = 0; i < n; i++) { const t = i / sr; let x = 0; for (const [o, a] of [[0, 1], [.013, .7]]) if (t >= o) { const u = t - o; x += a * (Math.sin(TAU * 2350 * u) * Math.exp(-u * 150) + .7 * Math.sin(TAU * 3890 * u) * Math.exp(-u * 210) + .5 * nz() * Math.exp(-u * 900)); } d[i] = x; } }, .8);
    B.tom = make(.3, (d, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / sr; p += TAU * (92 + 110 * Math.exp(-t * 24)) / sr; d[i] = Math.sin(p) * Math.exp(-t * 11); } }, .8);
    // sheet-metal clang and gravelly debris
    B.clang = make(.8, (d, n) => { const m = [[312, 5], [497, 6], [768, 7], [1130, 9], [1711, 11], [2456, 14], [3590, 19]]; for (let i = 0; i < n; i++) { const t = i / sr; let x = 0; m.forEach(([f, k], j) => { x += Math.sin(TAU * f * t + j) * Math.exp(-t * k) / (1 + j * .28); }); d[i] = x * Math.min(1, t * 900) + nz() * Math.exp(-t * 34) * 1.6; } });
    B.debris = make(.55, (d, n) => { const f = bp(1900, 1), h = bp(620, 1.4); let e = 0; for (let i = 0; i < n; i++) { const t = i / sr; if (Math.random() < 90 / sr * (1 - t / .55)) e = 1; e *= .9965; const x = nz() * (e * .7 + Math.exp(-t * 20)); d[i] = f(x) * 2 + h(x) * 2.4; } });
    return B;
  }
  /** Play a buffer. */
  hit(name, t, v, rate = 1, to = this.drums) { const s = this.c.createBufferSource(), g = this.g(v, to); s.buffer = this.buf[name]; s.playbackRate.value = rate; s.connect(g); s.start(t); s.onended = () => g.disconnect(); return s; }

  /* ---------- instruments ---------- */
  note(bus, wave, m, t, len, v, { a = .004, d = .12, sus = .5, rel = .06, cut = 0, cutEnd = 0, q = 1, det = 0, glide = 0 } = {}) {
    const c = this.c, o = c.createOscillator(), g = c.createGain(), end = t + len + rel, f = midi(m + this.transpose);
    if (typeof wave === 'string') o.type = wave; else o.setPeriodicWave(wave);
    o.frequency.setValueAtTime(glide ? midi(m + this.transpose + glide) : f, t); if (glide) o.frequency.exponentialRampToValueAtTime(f, t + .05); o.detune.value = det;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(v * sus, t + a, d / 3); g.gain.setTargetAtTime(0, t + len, rel / 4);
    let n = o; if (cut) { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.Q.value = q; l.frequency.setValueAtTime(cut, t); l.frequency.exponentialRampToValueAtTime(Math.max(60, cutEnd || cut), t + Math.max(.03, len)); o.connect(l); n = l; }
    n.connect(g); g.connect(bus); o.start(t); o.stop(end + .03); o.onended = () => g.disconnect();
  }
  leadNote(m, t, len, v, bright) { this.note(this.lead, this.reed, m, t, len, v, { a: .006, d: .18, sus: .62, rel: .09, cut: 1500 + bright * 5200, cutEnd: 900 + bright * 2600, q: 2.2, glide: -1 }); if (bright > .55) this.note(this.lead, this.saw, m, t, len, v * .38, { a: .01, sus: .5, rel: .09, det: 11 }); }
  bassNote(m, t, len, v, open) { this.note(this.bass, 'sawtooth', m, t, len, v * .62, { a: .004, d: .09, sus: .55, rel: .04, cut: 320 + open * 1500, cutEnd: 130 + open * 160, q: 5 }); this.note(this.bass, 'sine', m, t, len, v * .85, { a: .005, sus: .8, rel: .05 }); }
  kick(t, v = 1, depth = .7) { this.hit('kick', t, v); const p = this.pump.gain; p.setValueAtTime(1 - depth, t); p.linearRampToValueAtTime(1, t + .24); }

  /* ---------- sequencer ---------- */
  get dur() { return 60 / (BPM[this.mode] || 124) / 4; }
  start(mode, t) {
    const was = this.mode; if (mode === was) return; const f = this.musicFade.gain; f.cancelScheduledValues(t);
    if (mode === 'menu') this.runStep = 0;                                       // a new run starts the song from the top
    if (mode === 'off') { this.mode = 'off'; f.setTargetAtTime(0, t, .07); return; }
    const inRun = (m) => m === 'run' || m === 'boost' || m === 'fly';
    if (!(inRun(mode) && inRun(was))) { if (!(inRun(mode) && this.runStep && was === 'off')) this.step = 0; else this.step = this.runStep; this.next = t + .06; }
    this.mode = mode; f.setTargetAtTime(mode === 'menu' ? .5 : .56, t, .03); this.transpose = mode === 'boost' ? 2 : 0; this.applyTone(t);
    if (mode === 'boost') this.hit('open', t, .5);
  }
  resetSong() { this.runStep = 0; if (this.mode === 'run') this.step = 0; }
  applyTone(t = this.c.currentTime) { const i = this.intensity, hz = { menu: 5200, run: 3200 + i * 11000, boost: 17000, fly: 12000 }[this.mode] || 6000; this.tone.frequency.setTargetAtTime(hz, t, .25); this.drums.gain.setTargetAtTime(this.mode === 'menu' ? .3 : this.mode === 'fly' ? .3 : .4, t, .1); }
  /** Schedule every 16th note that starts before `until`. */
  schedule(until) {
    if (this.mode === 'off') return; if (this.next < this.c.currentTime - .25) this.next = this.c.currentTime + .03;   // long stall: skip ahead rather than machine-gun
    while (this.next < until) { this.tick(this.step, this.next + (this.step % 2 ? this.dur * .1 : 0)); this.next += this.dur; this.step++; if (this.mode !== 'menu') this.runStep = this.step; }
  }
  tick(step, t) { const s = step % 16, bar = step / 16 | 0; if (this.mode === 'menu') this.menuBar(s, bar, t); else this.runBar(s, bar, t); }
  menuBar(s, bar, t) {
    const b = bar % 4, d = this.dur, ch = CHORDS[b], r = ROOTS[b], sect = (bar / 4 | 0) % 4;
    if (s === 0 || s === 10) this.kick(t, .62, .35); if (s === 8) this.hit('clap', t, .28); if (s % 4 === 2) this.hit('shake', t, .5); if (s === 5 || s === 13 || (s === 15 && b === 3)) this.hit('click', t, .26, s === 13 ? .84 : 1);
    if (s === 0 || s === 6 || s === 11) for (const n of ch) this.note(this.keys, this.ep, n, t, d * (s ? 2 : 4.5), s ? .3 : .42, { a: .008, d: .5, sus: .3, rel: .2 });
    for (const [st, o, l] of [[0, 0, 4], [6, 12, 1], [8, 7, 2], [11, 0, 3]]) if (st === s) this.bassNote(r + o, t, l * d, .62, .12);
    if (sect > 0) for (const [st, n, l] of HOOK[b]) if (st === s && (sect > 1 || st < 9)) this.note(this.lead, this.ep, n, t, l * d, .6, { a: .005, d: .22, sus: .22, rel: .2 });
  }
  runBar(s, bar, t) {
    const [name, bi, blen] = sectionAt(bar), b = bi % 4, d = this.dur, I = this.intensity, boost = this.mode === 'boost', fly = this.mode === 'fly';
    const drop = name.startsWith('drop') || boost, brk = (name === 'break' && !boost) || fly, intro = name === 'intro' && !boost, last = bi === blen - 1, r = ROOTS[b], ch = CHORDS[b];
    // drums
    if (!brk) { if (s % 4 === 0 && !(last && s === 12 && !boost)) this.kick(t, 1); if ((s === 4 || s === 12) && !(intro && bi < 2)) this.hit('clap', t, drop ? .6 : .48); if (s % 4 === 2) this.hit(drop && I > .3 ? 'open' : 'hat', t, drop ? .3 : .34); if (drop && s === 7 && bi % 2) this.hit('kick', t, .5); }
    else if (fly) { if (s === 0) this.kick(t, .7, .4); if (s === 8) this.hit('clap', t, .3); } else if (s === 0 && b === 0) this.kick(t, .8, .5);
    if ((I > .35 || drop) && s % 2) this.hit('shake', t, .22 + I * .3); if ((I > .7 || boost) && s % 4 !== 2) this.hit('hat', t, .13 + (s % 4 === 0 ? .06 : 0), 1.15);
    if (s === 3 || s === 9 || (s === 14 && b % 2)) this.hit('click', t, .3, s === 9 ? .8 : 1);                     // ratchet percussion
    if (last && s >= 8 && !brk) { if (s % 2 === 0) this.hit('tom', t, .5, 1.5 - (s - 8) * .09); if (s > 11) this.hit('snare', t, .2 + (s - 11) * .07); }
    if (name === 'break' && !boost && bi === blen - 1) this.hit('snare', t, .08 + s * .022, 1 + s * .02);           // roll into the second drop
    // bass
    if (!(brk && !fly) || bi > 1) for (const [st, o, l] of drop ? BASS : BASS_V) if (st === s && !(intro && bi < 1)) this.bassNote(r + (b === 2 && o === 10 ? 9 : o), t, l * d * .86, fly ? .5 : 1, brk ? .1 : .25 + I * .75);
    // clavinet-ish stabs, then a pad when the drums step back
    if (!brk) { if (STABS.includes(s)) for (const n of ch) this.note(this.keys, this.saw, n, t, d * .6, drop ? .46 : .38, { a: .003, d: .07, sus: .2, rel: .05, cut: 1700 + I * 2600, cutEnd: 600, q: 3 }); }
    else if (s === 0) for (const n of ch) this.note(this.pad, this.saw, n + (fly ? 12 : 0), t, d * 15, .5, { a: .16, d: .5, sus: .8, rel: .3, cut: 900 + I * 900, cutEnd: 2400, q: .8 });
    if ((drop && I > .45) || brk || boost) this.note(this.arp, 'triangle', ch[ARP[(s + bi) % 8]] + 12 + (s % 8 > 5 ? 12 : 0), t, d * .7, .8, { a: .003, d: .06, sus: .25, rel: .05 });
    // melody: hinted in the intro, stated in the verse, answered in the drops
    let line = null; if (boost || name === 'drop') line = bi < 4 ? HOOK : ANSWER; else if (name === 'drop2') line = bi % 8 < 4 ? ANSWER : HOOK; else if (name === 'verse') line = bi < 4 ? (I > .5 ? HOOK : null) : HOOK; else if (name === 'break') line = bi > 1 ? HOOK : null; else if (intro) line = bi > 1 ? HOOK : null;
    if (line) for (const [st, n, l] of line[b]) if (st === s) this.leadNote(n + (fly ? 12 : 0), t, l * d * .92, drop ? 1 : .72, intro || brk ? .15 : .25 + I * .6);
  }
  setIntensity(v) { v = Math.min(1, Math.max(0, +v || 0)); if (Math.abs(v - this.intensity) < .01) return; this.intensity = v; this.applyTone(); }
  /** Dip the music for a moment so an impact lands. */
  duck(t, to = .25, hold = .18, back = .5) { const p = this.duckG.gain; p.cancelScheduledValues(t); p.setTargetAtTime(to, t, .012); p.setTargetAtTime(1, t + hold, back / 3); }

  /* ---------- EV inverter whine ---------- */
  setMotor(v) {
    v = Math.min(1.3, Math.max(0, +v || 0)); const t = this.c.currentTime; if (!this.motor) { if (!v) return; this.buildMotor(); } const m = this.motor; if (Math.abs(v - m.v) < .004) return; m.v = v;
    const f = 150 + v * 520; m.o1.frequency.setTargetAtTime(f, t, .09); m.o2.frequency.setTargetAtTime(f * 4.02, t, .09); m.o3.frequency.setTargetAtTime(f * .25, t, .09); m.bp.frequency.setTargetAtTime(500 + v * 1300, t, .1); m.g.gain.setTargetAtTime(v ? .035 + v * .05 : 0, t, v ? .08 : .14);
  }
  buildMotor() { const c = this.c, g = this.g(0, this.motorBus), bp = c.createBiquadFilter(), o = (type, v) => { const x = c.createOscillator(); x.type = type; x.connect(this.g(v, bp)); x.start(); return x; }; bp.type = 'bandpass'; bp.Q.value = .8; bp.frequency.value = 700; bp.connect(g); this.motor = { v: 0, g, bp, o1: o('sawtooth', .8), o2: o('sine', .22), o3: o('triangle', .9) }; }

  /* ---------- effects ---------- */
  sfx(name, opts = {}, at) {
    const fn = SFX[name]; if (!fn) return; const t = at ?? this.c.currentTime + .004, prio = PRIO[name] ?? 1;
    this.voices = this.voices.filter(v => v.end > t); const same = this.voices.filter(v => v.name === name); if (same.length >= (name === 'nut' ? 5 : 3)) this.kill(same[0], t);
    if (this.voices.length >= MAX_SFX) { const low = this.voices.reduce((a, b) => b.prio < a.prio ? b : a); if (low.prio > prio) return; this.kill(low, t); }
    const out = this.g(opts.gain ?? 1, null); let tail = out; if (opts.pan && this.c.createStereoPanner) { const p = this.c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, opts.pan)); out.connect(p); tail = p; } tail.connect(this.sfxBus);
    const v = new Voice(this, out, t); fn(v, opts, this); this.voices.push({ name, prio, end: v.end, out, v });
  }
  kill(v, t) { v.out.gain.cancelScheduledValues(t); v.out.gain.setTargetAtTime(0, t, .008); this.voices = this.voices.filter(x => x !== v); }
}

/** Little drawing kit for effects. All times are offsets from the start of the sound. */
class Voice {
  constructor(e, out, t) { this.e = e; this.out = out; this.t = t; this.end = t; this.n = 0; }
  done(src, stop) { this.n++; this.end = Math.max(this.end, stop); src.onended = () => { if (--this.n <= 0) this.out.disconnect(); }; }
  env(g, t, v, a, d) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(Math.max(1e-4, v * .001), t + a + d); }
  tone(type, f0, f1, at, d, v, { a = .004, to = this.out, bend = 1, vib = 0, vibHz = 6 } = {}) {
    const c = this.e.c, t = this.t + at, o = c.createOscillator(), g = c.createGain(); if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type);
    o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + (a + d) * bend); if (vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = vibHz; lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + a + d); }
    this.env(g, t, v, a, d); o.connect(g); g.connect(to); o.start(t); o.stop(t + a + d + .02); this.done(o, t + a + d); return o;
  }
  noise(type, f0, f1, at, d, v, { a = .004, q = 1, to = this.out } = {}) {
    const c = this.e.c, t = this.t + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.e.buf.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    this.env(g, t, v, a, d); s.connect(f); f.connect(g); g.connect(to); s.start(t, Math.random() * .8); s.stop(t + a + d + .02); this.done(s, t + a + d);
  }
  buf(name, at, v, rate = 1) { const s = this.e.hit(name, this.t + at, v, rate, this.out), off = s.onended; this.done(s, this.t + at + s.buffer.duration / rate); const mine = s.onended; s.onended = () => { off(); mine(); }; }
  /** A wordless voice: a buzzy source through two mouth-shaped filters. syl = [at, pitch, pitchEnd, len, formant1, formant2, loud] */
  mouth(type, syl, breath = 0) {
    const c = this.e.c; for (const [at, p0, p1, len, f1, f2, v] of syl) {
      const mix = c.createGain(); mix.gain.value = 1; mix.connect(this.out);
      for (const [f, q, g] of [[f1, 5, 1.5], [f2, 8, .75]]) { const b = c.createBiquadFilter(), gg = c.createGain(); b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f * .8, this.t + at); b.frequency.linearRampToValueAtTime(f, this.t + at + len * .4); gg.gain.value = g; b.connect(gg); gg.connect(mix); this.tone(type, p0, p1, at, len, v, { a: Math.min(.03, len * .25), to: b }); }
      if (breath) this.noise('bandpass', f2, f2, at, len * .7, v * breath, { q: 1.5, a: .01 });
    }
  }
}
const PRIO = { nut: 1, lane: 0, land: 0, ui: 2, jump: 2, roll: 2, throw: 2, nearmiss: 3, zone: 3, warn: 3, bark: 3, giggle: 3, bolt: 4, magnet: 4, wing: 4, impact: 4, power: 4, socket: 5, stumble: 5, smash: 4, countdown: 5, boost: 6, best: 6, crash: 8, caught: 8 };
const rnd = (a, b) => a + Math.random() * (b - a);
const SFX = {
  nut(v, o, e) { const i = Math.max(0, Math.floor(o.step || 0)), n = NUT_SCALE.length, k = i < n ? i : n - 3 + (i - n) % 3, f = midi(NUT_SCALE[k] + e.transpose); v.tone('triangle', f, f, 0, .2, .4, { a: .002 }); v.tone('sine', f * 2.76, f * 2.76, 0, .1, .13, { a: .001 }); v.tone('sine', f * 2, f * 2, .035, .16, .12, { a: .002 }); },
  jump(v) { v.tone('triangle', 230, 640, 0, .17, .4, { bend: .8 }); v.tone('sine', 115, 300, 0, .12, .35); v.noise('bandpass', 700, 2600, 0, .16, .22, { q: 1.2, a: .02 }); },
  land(v) { v.tone('sine', 150, 55, 0, .11, .6); v.noise('lowpass', 900, 300, 0, .06, .4); },
  lane(v) { v.noise('bandpass', 1100, 2900, 0, .12, .75, { q: 1.6, a: .025 }); v.tone('triangle', 420, 600, 0, .07, .2); },
  roll(v) { for (let i = 0; i < 4; i++) { v.noise('bandpass', 620 - i * 70, 300, i * .07, .06, .42 - i * .05, { q: 1.6 }); v.tone('sine', 190 - i * 18, 90, i * .07, .055, .32 - i * .04); } },
  stumble(v, o, e) { e.duck(v.t, .5, .1, .4); v.buf('clang', 0, .4, 1.5); v.tone('sine', 170, 60, 0, .18, .75); [0, .1, .19].forEach((a, i) => v.tone('triangle', 520 - i * 110, 380 - i * 90, a, .09, .24)); },
  crash(v, o, e) { e.duck(v.t, .08, .5, 1.1); v.buf('clang', 0, .95, .82); v.buf('debris', .03, .7, .9); v.tone('sine', 120, 34, 0, .5, 1); v.noise('lowpass', 2600, 240, 0, .3, .7); v.buf('click', .42, .4, .9); v.buf('click', .55, .28, 1.1); },
  caught(v, o, e) { e.duck(v.t, .15, .8, .9); [[0, 62, 61], [.2, 58, 57], [.4, 55, 48]].forEach(([a, m, m2], i) => { const d = i === 2 ? .62 : .17; v.tone(e.saw, midi(m), midi(m2), a, d, .3, { a: .02, vib: i === 2 ? 5 : 0 }); v.tone('triangle', midi(m - 12), midi(m2 - 12), a, d, .34, { a: .02 }); }); v.buf('tom', .4, .6, .8); },
  power(v) { [74, 78, 81, 86].forEach((m, i) => { v.tone('triangle', midi(m), midi(m), i * .055, .22, .3); v.tone('sine', midi(m + 12), midi(m + 12), i * .055, .16, .1); }); },
  magnet(v) { v.tone('sawtooth', 90, 340, 0, .42, .16, { a: .05, vib: 16, vibHz: 22 }); v.tone('sine', 180, 720, 0, .45, .36, { a: .04, vib: 26, vibHz: 14 }); v.buf('click', .4, .5, 1.2); v.tone('triangle', 1174, 1174, .41, .2, .22); },
  wing(v) { v.noise('bandpass', 420, 3400, 0, .6, .5, { q: 1.1, a: .18 }); [74, 79, 81, 86, 91].forEach((m, i) => v.tone('sine', midi(m), midi(m) * 1.01, .06 + i * .07, .36, .2, { a: .02 })); },
  impact(v) { for (let i = 0; i < 9; i++) { const a = i * .034; v.tone('square', 210 + i * 9, 120, a, .024, .26); v.buf('click', a, .34, rnd(.8, .95)); } v.noise('bandpass', 1300, 2100, 0, .34, .22, { q: 1.4, a: .03 }); v.tone('triangle', 880, 880, .32, .16, .28); },
  bolt(v) { for (let i = 0; i < 5; i++) v.noise('bandpass', rnd(1800, 5200), rnd(1800, 5200), i * .032, .03, .5, { q: 3 }); v.tone('sawtooth', 1700, 210, 0, .2, .16); [81, 88].forEach((m, i) => v.tone('triangle', midi(m), midi(m), .1 + i * .06, .24, .3)); },
  socket(v) { v.buf('click', 0, .7, 1.25); v.buf('click', .09, .5, 1.5); [86, 90, 93, 98, 102].forEach((m, i) => { v.tone('sine', midi(m), midi(m), .13 + i * .065, .5, .22); v.tone('triangle', midi(m - 12), midi(m - 12), .13 + i * .065, .24, .14); }); },
  boost(v, o, e) { e.duck(v.t, .35, .16, .5); v.tone('sawtooth', 130, 1500, 0, .55, .22, { a: .03 }); v.tone('sine', 520, 5200, 0, .55, .12, { a: .05 }); v.noise('bandpass', 400, 5200, 0, .6, .5, { q: .9, a: .22 }); v.tone('sine', 130, 38, .02, .55, .95); v.buf('clap', .02, .5, .8); },
  smash(v, o, e) { e.duck(v.t, .55, .05, .25); const r = rnd(.92, 1.15); v.buf('debris', 0, .8, r); v.buf('clang', 0, .34, 1.35 * r); v.tone('sine', 190, 52, 0, .2, .8); },
  nearmiss(v, o, e) { v.noise('bandpass', 3200, 700, 0, .26, .55, { q: 2.4, a: .05 }); const k = e.transpose; v.tone('triangle', midi(86 + k), midi(86 + k), .06, .12, .26); v.tone('triangle', midi(93 + k), midi(93 + k), .13, .18, .26); },
  warn(v) { [0, .15].forEach(a => { v.tone('square', 740, 740, a, .085, .17); v.tone('sine', 1480, 1480, a, .085, .14); }); },
  throw(v) { v.noise('bandpass', 500, 2100, 0, .17, 1, { q: 1.4, a: .06 }); for (let i = 0; i < 3; i++) v.noise('bandpass', 1500, 900, .17 + i * .09, .06, .6 - i * .1, { q: 3, a: .02 }); },
  bark(v) { const base = rnd(88, 104), n = 3 + Math.floor(Math.random() * 2), syl = []; let at = 0; for (let i = 0; i < n; i++) { const len = i === n - 1 ? rnd(.2, .28) : rnd(.08, .13), p = base * (i === 0 ? 1.12 : i === n - 1 ? .9 : rnd(.96, 1.16)); syl.push([at, p, p * (i === n - 1 ? .72 : .94), len, rnd(380, 620), rnd(950, 1450), .95]); at += len + rnd(.02, .045); } v.mouth('sawtooth', syl, .16); },
  giggle(v) { const base = rnd(470, 540), syl = []; for (let i = 0; i < 5; i++) { const p = base * (1.16 - i * .055 + (i % 2 ? .05 : 0)); syl.push([i * .096, p * 1.12, p * .9, .068, 820 + (i % 2) * 130, 2350, .8 - i * .07]); } v.mouth('sawtooth', syl, .3); },
  ui(v) { v.buf('click', 0, .75); v.tone('triangle', 620, 620, .004, .05, .16); },
  countdown(v, o) { const f = midi(o.go ? 86 : 74); v.tone('triangle', f, f, 0, o.go ? .4 : .16, .42); v.tone('square', f, f, 0, o.go ? .3 : .1, .08); v.buf('click', 0, .4); },
  best(v) { [[0, 74], [.11, 74], [.22, 77], [.33, 81], [.5, 86]].forEach(([a, m], i) => { const d = i === 4 ? .62 : .13; v.tone(v.e.reed, midi(m), midi(m), a, d, .26); v.tone('triangle', midi(m - 5), midi(m - 5), a, d, .22); v.tone('sine', midi(m - 24), midi(m - 24), a, d, .34); }); v.buf('open', .5, .5); },
  zone(v, o, e) { v.noise('bandpass', 300, 4200, 0, .38, .34, { q: 1.2, a: .24 }); [62, 69, 74, 77].forEach(m => v.tone(e.saw, midi(m + e.transpose), midi(m + e.transpose), .3, .34, .13)); v.buf('clap', .3, .4); },
};

/** The game-facing wrapper: owns the AudioContext, the scheduler timer, unlocking, muting and tab visibility. */
export function createAudio() {
  let ctx = null, eng = null, muted = false, unlocked = false, wanted = 'off', wantI = .3, motor = 0, dead = false, pending = [];
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext, safe = (fn) => { try { return fn(); } catch (e) { console.warn('audio:', e.message); } };
  const live = () => eng && ctx.state === 'running' && !muted && !document.hidden;
  const pump = () => { if (live()) safe(() => { eng.setMotor(motor); eng.schedule(ctx.currentTime + .17); }); };
  /** Runs whenever the context has just woken up. */
  const awake = () => { if (!live()) return; if (wanted !== eng.mode) eng.start(wanted, ctx.currentTime); const now = performance.now(); for (const [n, o, t] of pending) if (now - t < 500) eng.sfx(n, o); pending = []; pump(); };
  function boot() {
    if (ctx || dead) return; if (!AC) { dead = true; return; }
    try { ctx = new AC({ latencyHint: 'interactive' }); eng = new Engine(ctx); } catch (e) { dead = true; ctx = eng = null; console.warn('audio off:', e.message); return; }
    eng.setIntensity(wantI); ctx.onstatechange = () => safe(awake); setInterval(pump, 40);
  }
  /** Run or suspend the context to match what the player can actually hear. */
  function sync() { if (!ctx) return; const run = unlocked && !muted && !document.hidden; if (run && ctx.state !== 'running') ctx.resume?.()?.then?.(() => safe(awake), () => {}); else if (!run && ctx.state === 'running') ctx.suspend?.()?.catch?.(() => {}); }
  function unlock() {
    safe(() => { boot(); if (!ctx) return; const first = !unlocked; unlocked = true; if (first) { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); } sync(); awake(); });
  }
  // iOS only resumes inside a real tap; capture phase means a button that stops propagation still counts. Kept on, because iOS can interrupt audio later.
  const poke = () => { if (!unlocked || (ctx && ctx.state !== 'running' && !muted)) unlock(); };
  for (const ev of ['touchend', 'pointerup', 'click', 'keydown']) addEventListener(ev, poke, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => safe(sync)); addEventListener('pagehide', () => safe(() => ctx?.state === 'running' && ctx.suspend())); addEventListener('pageshow', () => safe(sync));
  return {
    unlock,
    sfx(name, opts) { if (live()) safe(() => eng.sfx(name, opts)); else if (unlocked && !muted && !document.hidden && pending.length < 4) pending.push([name, opts, performance.now()]); },
    music(mode) { wanted = mode in BPM ? mode : 'off'; if (live()) safe(() => eng.start(wanted, ctx.currentTime)); },
    /** Next run starts the song from the top. */
    restart() { if (eng) safe(() => eng.resetSong()); },
    setIntensity(v) { wantI = v; if (eng) safe(() => eng.setIntensity(v)); },
    setMotor(v) { motor = v; if (live()) safe(() => eng.setMotor(v)); },
    setMuted(b) { muted = !!b; safe(sync); },
    get muted() { return muted; },
  };
}
export const SFX_NAMES = Object.keys(SFX);
