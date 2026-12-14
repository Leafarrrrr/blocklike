/* Blocklike - juice: particles, floating numbers, trauma shake, timing with game speed. */
(function (BL) {
  'use strict';
  const FX = BL.fx = {};
  FX.speed = 1;          // game speed setting
  FX.skip = false;       // click-to-skip: finish the current animation fast
  FX.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  FX.shakeAmt = 1;       // shake slider 0..1

  let canvas, g2, parts = [], raf = 0, lastT = 0, dpr = 1;
  let shakeEl = null, trauma = 0, shakeT = 0;

  FX.init = function () {
    canvas = document.getElementById('fx');
    g2 = canvas.getContext('2d');
    shakeEl = document.getElementById('shake');
    resize();
    addEventListener('resize', resize);
  };
  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
    canvas.style.width = innerWidth + 'px'; canvas.style.height = innerHeight + 'px';
    g2.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  FX.wait = (ms) => new Promise(res => setTimeout(res, FX.skip ? 0 : Math.max(0, ms / FX.speed)));
  FX.dur = (ms) => FX.skip ? 1 : ms / FX.speed;

  // Short vibrations on phones that support them (Android). iPhones ignore this.
  FX.vibrate = true;
  FX.haptic = function (p) {
    if (!FX.vibrate || !navigator.vibrate) return;
    try { navigator.vibrate(p); } catch (e) { /* needs a tap first */ }
  };

  // ---- particles (pooled, sleeps when empty)
  function kick() { if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); } }
  FX.burst = function (x, y, color, n, opts) {
    opts = opts || {};
    const count = FX.calm ? Math.ceil(n / 3) : n;
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2, sp = (opts.speed || 260) * (0.35 + Math.random() * 0.8);
      parts.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (opts.up || 120), g: opts.g == null ? 900 : opts.g,
        life: (opts.life || 0.6) * (0.6 + Math.random() * 0.6), age: 0, size: (opts.size || 7) * (0.5 + Math.random() * 0.8),
        color, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12, shape: opts.shape || 'sq', glow: !!opts.glow,
      });
    }
    if (parts.length > 900) parts.splice(0, parts.length - 900);
    kick();
  };
  FX.confetti = function (cx, cy, colors, n) {
    for (let k = 0; k < (FX.calm ? 30 : n || 140); k++) {
      const c = colors[k % colors.length];
      FX.burst(cx + (Math.random() - 0.5) * 200, cy + (Math.random() - 0.5) * 60, c, 1, { speed: 700, up: 380, life: 1.6, size: 9, g: 700 });
    }
  };
  function frame(t) {
    const dt = Math.min(0.05, (t - lastT) / 1000); lastT = t;
    g2.clearRect(0, 0, innerWidth, innerHeight);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
      p.vy += p.g * dt; p.vx *= Math.pow(0.25, dt); p.vy *= Math.pow(0.6, dt);
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const k = 1 - p.age / p.life;
      g2.globalAlpha = Math.min(1, k * 1.6);
      g2.fillStyle = p.color;
      g2.save(); g2.translate(p.x, p.y); g2.rotate(p.rot);
      const s = p.size * (0.5 + k * 0.5);
      if (p.shape === 'dot') { g2.beginPath(); g2.arc(0, 0, s / 2, 0, Math.PI * 2); g2.fill(); }
      else g2.fillRect(-s / 2, -s / 2, s, s);
      g2.restore();
    }
    g2.globalAlpha = 1;
    // shake
    if (shakeEl) {
      if (trauma > 0) {
        shakeT += dt;
        trauma = Math.max(0, trauma - 1.25 * dt);
        const s = trauma * trauma * FX.shakeAmt;
        const n1 = noise(shakeT * 22), n2 = noise(shakeT * 22 + 71), n3 = noise(shakeT * 22 + 137);
        shakeEl.style.transform = `translate(${(12 * s * n1).toFixed(2)}px, ${(10 * s * n2).toFixed(2)}px) rotate(${(0.8 * s * n3).toFixed(3)}deg)`;
      } else if (shakeEl.style.transform) shakeEl.style.transform = '';
    }
    if (parts.length || trauma > 0) raf = requestAnimationFrame(frame);
    else { raf = 0; g2.clearRect(0, 0, innerWidth, innerHeight); }
  }
  const P = Array.from({ length: 256 }, () => Math.random() * 2 - 1);
  function noise(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return P[i & 255] * (1 - u) + P[(i + 1) & 255] * u; }

  FX.shake = function (amount) {
    if (FX.calm || FX.shakeAmt <= 0) return;
    trauma = Math.min(1, trauma + amount);
    kick();
  };

  // ---- floating text
  FX.float = function (text, x, y, cls, opts) {
    opts = opts || {};
    const el = document.createElement('div');
    el.className = 'floater ' + (cls || '');
    el.textContent = text;
    el.style.left = x + 'px'; el.style.top = y + 'px';
    document.body.appendChild(el);
    const rise = opts.rise == null ? 46 : opts.rise;
    const d = FX.dur(opts.dur || 900);
    const a = el.animate([
      { transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 },
      { transform: 'translate(-50%,-50%) scale(1.18)', opacity: 1, offset: 0.14 },
      { transform: `translate(-50%,calc(-50% - ${rise * 0.6}px)) scale(1)`, opacity: 1, offset: 0.6 },
      { transform: `translate(-50%,calc(-50% - ${rise}px)) scale(.96)`, opacity: 0 },
    ], { duration: Math.max(60, d), easing: 'cubic-bezier(.23,1,.32,1)' });
    a.onfinish = () => el.remove();
    return el;
  };
  // A label that flies from a source to a target (the joker relay).
  FX.fly = function (text, from, to, cls, dur) {
    const el = document.createElement('div');
    el.className = 'flyer ' + (cls || '');
    el.textContent = text;
    el.style.left = from.x + 'px'; el.style.top = from.y + 'px';
    document.body.appendChild(el);
    const dx = to.x - from.x, dy = to.y - from.y;
    const d = FX.dur(dur || 420);
    const a = el.animate([
      { transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 },
      { transform: 'translate(-50%,-50%) scale(1.15)', opacity: 1, offset: 0.18 },
      { transform: `translate(calc(-50% + ${dx * 0.5}px), calc(-50% + ${dy * 0.5 - 40}px)) scale(1)`, opacity: 1, offset: 0.55 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.7)`, opacity: 0.2 },
    ], { duration: Math.max(60, d), easing: 'cubic-bezier(.77,0,.175,1)' });
    return new Promise(res => { a.onfinish = () => { el.remove(); res(); }; });
  };

  FX.pop = function (el, cls, ms) {
    if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), FX.dur(ms || 400) + 30);
  };
  FX.centre = function (el) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  // Count a number up inside an element.
  FX.countTo = function (el, from, to, ms, fmt) {
    fmt = fmt || BL.fmt;
    const d = FX.dur(ms || 400);
    if (d <= 16 || from === to) { el.textContent = fmt(to); return Promise.resolve(); }
    const t0 = performance.now();
    return new Promise(res => {
      const step = (t) => {
        const k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 3);
        el.textContent = fmt(from + (to - from) * e);
        if (k < 1 && !FX.skip) requestAnimationFrame(step); else { el.textContent = fmt(to); res(); }
      };
      requestAnimationFrame(step);
    });
  };
})(window.BL = window.BL || {});
