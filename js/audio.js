/* Blocklike - synthesised sound (no audio files). Created on the first click, as browsers require. */
(function (BL) {
  'use strict';
  let ctx = null, master = null, noise = null, level = 0.7;
  const last = {};

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = new GainNode(ctx, { gain: level });
    const comp = new DynamicsCompressorNode(ctx, { threshold: -14, knee: 8, ratio: 4, attack: 0.003, release: 0.15 });
    master.connect(comp).connect(ctx.destination);
    noise = new AudioBuffer({ length: ctx.sampleRate, sampleRate: ctx.sampleRate });
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  const vary = (f, amt = 0.06) => f * (1 + (Math.random() * 2 - 1) * amt);
  const limit = (key, ms = 35) => {
    const now = performance.now();
    if (last[key] && now - last[key] < ms) return false;
    last[key] = now; return true;
  };

  function tone(type, f0, f1, dur, peak, at, opts) {
    opts = opts || {};
    const t = at || ctx.currentTime;
    const o = new OscillatorNode(ctx, { type, frequency: f0, detune: opts.detune || 0 });
    const g = new GainNode(ctx, { gain: 0.0001 });
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + (opts.attack || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o.connect(g);
    if (opts.lp) { const f = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: opts.lp, Q: opts.q || 0.7 }); g.connect(f); node = f; }
    node.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function hiss(dur, peak, type, freq, at, q) {
    const t = at || ctx.currentTime;
    const s = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true, playbackRate: 1 });
    const f = new BiquadFilterNode(ctx, { type: type || 'bandpass', frequency: freq || 1200, Q: q || 0.8 });
    const g = new GainNode(ctx, { gain: 0.0001 });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    return f;
  }
  const semi = (n) => Math.pow(2, n / 12);

  const S = BL.sfx = {
    unlock: ensure,
    setVolume(v) { level = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.02); },
    get on() { return level > 0.001; },

    pick() { if (!ensure() || !limit('pick')) return; tone('sine', vary(880), 1200, 0.05, 0.12); },
    drop() { if (!ensure() || !limit('drop')) return; tone('sine', vary(500), 380, 0.06, 0.08); },
    place(size) {
      if (!ensure() || !limit('place', 25)) return;
      const f = vary(190 - Math.min(5, size || 1) * 8);
      tone('sine', f, f * 0.5, 0.11, 0.5);
      hiss(0.05, 0.25, 'lowpass', 1800);
      tone('triangle', vary(1300), 900, 0.03, 0.06);
    },
    bad() { if (!ensure() || !limit('bad', 120)) return; tone('square', 110, 95, 0.12, 0.08, null, { lp: 700 }); },
    clear(i, combo) {
      if (!ensure()) return;
      const base = 440 * semi((combo || 0) * 2 + (i || 0) * 4);
      const t = ctx.currentTime + (i || 0) * 0.045;
      tone('triangle', base, base * 2.4, 0.16, 0.22, t);
      tone('sine', base * 2, base * 3, 0.12, 0.07, t);
      const f = hiss(0.16, 0.14, 'bandpass', 900, t, 1.2);
      f.frequency.exponentialRampToValueAtTime(5000, t + 0.15);
    },
    chips(step) {
      if (!ensure() || !limit('chips', 30)) return;
      tone('sine', 520 * semi(Math.min(step || 0, 14)), null, 0.06, 0.12);
    },
    mult(step) {
      if (!ensure() || !limit('mult', 30)) return;
      const f = 660 * semi(Math.min(step || 0, 14));
      tone('triangle', f, f * 1.01, 0.12, 0.16);
      tone('sine', f * 2, null, 0.08, 0.05);
    },
    xmult(step) {
      if (!ensure() || !limit('xmult', 40)) return;
      const f = 220 * semi(Math.min(step || 0, 12));
      tone('sawtooth', f, f, 0.22, 0.09, null, { lp: 2400, detune: -8 });
      tone('sawtooth', f * 1.5, f * 1.5, 0.22, 0.07, null, { lp: 2400, detune: 9 });
      tone('sine', 90, 45, 0.25, 0.35);
    },
    money() {
      if (!ensure() || !limit('money', 60)) return;
      const t = ctx.currentTime;
      tone('square', 988, null, 0.07, 0.06, t, { lp: 4000 });
      tone('square', 1319, null, 0.16, 0.06, t + 0.06, { lp: 4000 });
    },
    total(big) {
      if (!ensure()) return;
      hiss(0.18, big ? 0.5 : 0.3, 'lowpass', 900);
      tone('sine', big ? 110 : 140, 40, big ? 0.45 : 0.3, big ? 0.7 : 0.45);
      if (big) tone('triangle', 660, 1320, 0.2, 0.08);
    },
    tick() { if (!ensure() || !limit('tick', 45)) return; tone('square', 1500, null, 0.02, 0.025, null, { lp: 3000 }); },
    tray() { if (!ensure() || !limit('tray', 80)) return; const f = hiss(0.18, 0.12, 'bandpass', 600, null, 1.5); f.frequency.exponentialRampToValueAtTime(2400, ctx.currentTime + 0.16); },
    win() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      [0, 4, 7, 12, 16].forEach((n, k) => tone('triangle', 523 * semi(n), null, 0.35, 0.16, t + k * 0.07));
      tone('sine', 131, 131, 0.6, 0.25, t);
    },
    lose() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      [7, 3, 0, -5].forEach((n, k) => tone('triangle', 392 * semi(n), 392 * semi(n) * 0.98, 0.4, 0.14, t + k * 0.16));
      tone('sine', 80, 40, 1.0, 0.3, t + 0.5);
    },
    boss() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      tone('sawtooth', 55, 52, 1.2, 0.12, t, { lp: 500, attack: 0.08 });
      tone('sawtooth', 82.4, 80, 1.2, 0.09, t, { lp: 500, attack: 0.08, detune: 7 });
      tone('sine', 110, 40, 0.6, 0.5, t + 0.05);
      hiss(0.5, 0.18, 'lowpass', 400, t);
    },
    buy() { if (!ensure()) return; S.money(); tone('sine', 1760, null, 0.25, 0.05, ctx.currentTime + 0.1); },
    sell() { if (!ensure()) return; tone('triangle', 660, 440, 0.15, 0.1); S.money(); },
    shatter() {
      if (!ensure()) return;
      hiss(0.25, 0.3, 'highpass', 3500);
      for (let k = 0; k < 5; k++) tone('sine', vary(2400 + k * 700, 0.2), null, 0.12, 0.03, ctx.currentTime + k * 0.03);
    },
    sweep() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      for (const [f, k] of [[1318.5, 1], [1975.5, 0.6], [2637, 0.4], [3951, 0.25]]) tone('sine', vary(f, 0.003), null, 1.4, 0.07 * k, t + 0.05, { attack: 0.03 });
      [0, 4, 7, 11, 14].forEach((n, k) => tone('triangle', 392 * semi(n), null, 0.5, 0.1, t + k * 0.05));
    },
    blast() { if (!ensure()) return; hiss(0.35, 0.5, 'lowpass', 600); tone('sine', 120, 35, 0.4, 0.6); },
    paint() { if (!ensure()) return; const f = hiss(0.25, 0.12, 'bandpass', 2500, null, 3); f.frequency.exponentialRampToValueAtTime(600, ctx.currentTime + 0.2); },
    grow() { if (!ensure() || !limit('grow', 80)) return; tone('sine', 300, 900, 0.2, 0.1); },
    move() { if (!ensure() || !limit('move', 80)) return; hiss(0.22, 0.16, 'lowpass', 500); tone('sine', 90, 60, 0.2, 0.2); },
    locked() { if (!ensure()) return; tone('square', 220, 200, 0.15, 0.07, null, { lp: 900 }); tone('square', 185, 170, 0.2, 0.07, ctx.currentTime + 0.14, { lp: 900 }); },
    contract() { if (!ensure()) return; const t = ctx.currentTime; [0, 7, 12].forEach((n, k) => tone('triangle', 784 * semi(n), null, 0.2, 0.1, t + k * 0.06)); },
    ui() { if (!ensure() || !limit('ui', 40)) return; tone('sine', 700, 760, 0.04, 0.06); },
    // booster packs
    rattle(k) { if (!ensure()) return; const f = hiss(0.05, 0.22, 'bandpass', 700 + (k || 0) * 350, null, 2.5); tone('square', 180 + (k || 0) * 40, null, 0.03, 0.04, null, { lp: 900 }); return f; },
    tear() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      const f = hiss(0.32, 0.42, 'bandpass', 700, t, 1.4);
      f.frequency.exponentialRampToValueAtTime(6000, t + 0.28);
      tone('sine', 160, 50, 0.35, 0.5, t);
      [0, 7, 12, 19].forEach((n, k) => tone('triangle', 659 * semi(n), null, 0.3, 0.07, t + 0.08 + k * 0.045));
    },
    flip(k) { if (!ensure()) return; const t = ctx.currentTime; hiss(0.05, 0.1, 'highpass', 3000, t); tone('triangle', vary(900 + (k || 0) * 110, 0.02), 1500 + (k || 0) * 110, 0.07, 0.07, t); },
    whoosh() { if (!ensure() || !limit('whoosh', 60)) return; const f = hiss(0.22, 0.16, 'bandpass', 2400, null, 1.2); f.frequency.exponentialRampToValueAtTime(500, ctx.currentTime + 0.2); },
    take() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      [0, 4, 7, 12].forEach((n, k) => tone('triangle', 784 * semi(n), null, 0.22, 0.09, t + k * 0.05));
      tone('sine', 196, 98, 0.25, 0.3, t);
    },
  };
})(window.BL = window.BL || {});
