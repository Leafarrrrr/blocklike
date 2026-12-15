/* Blocklike - rules engine. Pure logic on a plain JSON state (no DOM), so runs save and resume exactly
   and the same code drives the browser and the headless balance sim. Every action returns a list of
   events that the UI plays back as animation. */
(function (BL) {
  'use strict';
  const C = BL.CONST;
  const E = BL.engine = {};

  // Bosses that need a few antes of setup before they're fair.
  const BOSS_MIN_ANTE = { shrink: 2, blackhole: 2, quake: 2, spinner: 3, heavy: 2, blindspot: 2, landlord: 2, static: 3 };

  // ---------------------------------------------------------------- geometry
  const geoCache = {};
  E.geo = function (boardId) {
    if (geoCache[boardId]) return geoCache[boardId];
    const B = BL.BOARDS[boardId];
    const W = B.W, H = B.H, N = W * H;
    const room = new Array(N).fill(-1);
    B.rooms.forEach((R, k) => { for (let r = R.r; r < R.r + R.h; r++) for (let c = R.c; c < R.c + R.w; c++) room[r * W + c] = k; });
    const solid = new Array(N).fill(0);
    for (const [r, c] of B.solid) solid[r * W + c] = 1;
    const corner = new Array(N).fill(0);
    B.rooms.forEach(R => {
      for (const [r, c] of [[R.r, R.c], [R.r, R.c + R.w - 1], [R.r + R.h - 1, R.c], [R.r + R.h - 1, R.c + R.w - 1]]) corner[r * W + c] = 1;
    });
    const g = { id: boardId, W, H, N, rooms: B.rooms, room, solid, corner, boxes: !!B.boxes, square: W === H };
    geoCache[boardId] = g;
    return g;
  };
  const rc = (g, i) => [Math.floor(i / g.W), i % g.W];

  function inRing(g, i) {
    const k = g.room[i]; if (k < 0) return false;
    const R = g.rooms[k], r = Math.floor(i / g.W), c = i % g.W;
    return r === R.r || r === R.r + R.h - 1 || c === R.c || c === R.c + R.w - 1;
  }
  function isActive(g, rules, i) {
    if (i < 0 || i >= g.N || g.room[i] < 0) return false;
    if (rules.shrink && inRing(g, i)) return false;
    return true;
  }
  E.isActiveCell = (state, i, rules) => isActive(E.geo(state.boardId), rules || E.rules(state), i);
  function touch(g, a, b) {
    if (a === b) return false;
    const ar = Math.floor(a / g.W), ac = a % g.W, br = Math.floor(b / g.W), bc = b % g.W;
    return Math.abs(ar - br) <= 1 && Math.abs(ac - bc) <= 1;
  }

  function buildLines(g, rules) {
    const lines = [];
    g.rooms.forEach((R, k) => {
      let r0 = R.r, c0 = R.c, h = R.h, w = R.w;
      if (rules.shrink && h >= 3 && w >= 3) { r0++; c0++; h -= 2; w -= 2; }
      if (!rules.colsOnly) for (let r = r0; r < r0 + h; r++) {
        const cells = []; for (let c = c0; c < c0 + w; c++) cells.push(r * g.W + c);
        lines.push({ kind: 'row', room: k, idx: r, cells });
      }
      if (!rules.rowsOnly) for (let c = c0; c < c0 + w; c++) {
        const cells = []; for (let r = r0; r < r0 + h; r++) cells.push(r * g.W + c);
        lines.push({ kind: 'col', room: k, idx: c, cells });
      }
      if (rules.rowsOnly || rules.colsOnly) return;
      if (g.boxes && !rules.shrink) {
        for (let br = r0; br + 3 <= r0 + h; br += 3) for (let bc = c0; bc + 3 <= c0 + w; bc += 3) {
          const cells = []; for (let r = br; r < br + 3; r++) for (let c = bc; c < bc + 3; c++) cells.push(r * g.W + c);
          lines.push({ kind: 'box', room: k, idx: br * 100 + bc, cells });
        }
      }
      if (rules.diagonals) {
        const L = Math.min(h, w);
        for (let a = 0; a + L <= h; a++) for (let b = 0; b + L <= w; b++) {
          const d1 = [], d2 = [];
          for (let t = 0; t < L; t++) {
            d1.push((r0 + a + t) * g.W + (c0 + b + t));
            d2.push((r0 + a + t) * g.W + (c0 + b + L - 1 - t));
          }
          lines.push({ kind: 'diag', room: k, idx: 1000 + a * 100 + b, cells: d1 });
          lines.push({ kind: 'diag', room: k, idx: 2000 + a * 100 + b, cells: d2 });
        }
      }
    });
    return lines;
  }
  E.lines = (state, rules) => buildLines(E.geo(state.boardId), rules || E.rules(state));

  // ---------------------------------------------------------------- rules
  E.placedJokers = (state) => state.jokers.filter(J => J.cell != null);
  E.rules = function (state) {
    const r = {};
    for (const J of state.jokers) {
      if (J.cell == null) continue;
      const D = BL.JOKERS[J.id];
      if (!D.mods) continue;
      for (const k in D.mods) {
        const v = D.mods[k];
        if (k === 'trays' || k === 'rerolls') r[k] = (r[k] || 0) + v;
        else if (typeof v === 'number') r[k] = Math.max(r[k] || 0, v);
        else r[k] = v;
      }
    }
    if (state.phase === 'round' && state.round && state.round.boss) Object.assign(r, BL.BOSSES[state.round.boss].rules);
    return r;
  };
  E.jokerAt = (state, i) => state.jokers.find(J => J.cell === i) || null;
  function jokerActive(g, rules, J) {
    if (J.cell == null) return false;
    if (rules.shrink && inRing(g, J.cell)) return false;
    if (rules.blindLeft && (J.cell % g.W) < g.W / 2) return false;
    return true;
  }
  E.jokerActive = (state, J, rules) => jokerActive(E.geo(state.boardId), rules || E.rules(state), J);

  // ---------------------------------------------------------------- new run
  E.newRun = function (opts) {
    opts = opts || {};
    const seed = String(opts.seed || BL.makeSeed()).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || BL.makeSeed();
    const st = {
      v: 1, seed, rng: BL.hashSeed(seed), boardId: opts.boardId || 'standard', stake: opts.stake || 0,
      ante: 1, ri: 0, phase: 'intro', money: C.startMoney,
      blocks: null, jokers: [], nextUid: 1, bag: [], nextPid: 1,
      draw: [], tray: [], nextTray: [], round: null, bosses: [], levels: {}, items: [],
      shop: null, pack: null, pendingJoker: null, cash: null, introContract: null,
      stats: { lines: 0, clears: 0, best: 0, bestType: null, sweeps: 0, placed: 0, earned: 0, rounds: 0 },
      seen: { jokers: {}, bosses: {} }, endless: false, over: null,
    };
    const g = E.geo(st.boardId);
    st.blocks = new Array(g.N).fill(null);
    for (const k of BL.CLEAR_ORDER) st.levels[k] = 1;
    st.levels.flush = 1;
    const colors = BL.STARTER_SHAPES.map((_, i) => i % BL.COLORS.length);
    BL.shuffle(st, colors);
    BL.STARTER_SHAPES.forEach((sh, i) => st.bag.push({ pid: st.nextPid++, shape: sh, color: colors[i], fin: null, sp: null }));
    const used = new Set();
    for (let a = 1; a < C.antes; a++) {
      let pool = BL.BOSS_IDS.filter(id => !BL.BOSSES[id].final && (BOSS_MIN_ANTE[id] || 1) <= a && !used.has(id));
      if (!pool.length) pool = BL.BOSS_IDS.filter(id => !BL.BOSSES[id].final);
      const id = BL.pick(st, pool); used.add(id); st.bosses.push(id);
    }
    st.bosses.push(BL.FINAL_BOSS);
    st.introContract = pickContract(st);
    return st;
  };
  E.bossFor = function (state, ante) {
    while (state.bosses.length < ante) {
      const pool = BL.BOSS_IDS.filter(id => !BL.BOSSES[id].final);
      state.bosses.push(BL.pick(state, pool));
    }
    return state.bosses[ante - 1];
  };
  function pickContract(state) { return BL.pick(state, BL.CONTRACT_ORDER); }

  E.anteBase = function (a) {
    if (a <= C.antes) return C.anteBase[a - 1];
    const k = a - C.antes;
    return C.anteBase[C.antes - 1] * Math.pow(3, k) * Math.pow(1.6, k * (k - 1) / 2);
  };
  E.target = function (state, ante, ri) {
    let base = E.anteBase(ante);
    if (state.stake >= 2) base *= 1 + 0.12 * (ante - 1);
    let m = C.roundMult[ri];
    if (ri === 2 && state.stake >= 5) m = 2.5;
    return BL.niceRound(base * m);
  };
  E.roundReward = (state, ri) => (ri === 0 && state.stake >= 1) ? 0 : C.rewards[ri];

  // ---------------------------------------------------------------- pieces
  E.piece = (state, pid) => state.bag.find(p => p.pid === pid) || null;
  E.pieceSize = (p) => p.sp === 'liquid' ? 4 : BL.SHAPES[p.shape].length;
  function transform(cells, rot, flip) {
    let out = cells.map(([r, c]) => [r, flip ? -c : c]);
    for (let k = 0; k < (rot || 0); k++) out = out.map(([r, c]) => [c, -r]);
    let minR = Infinity, minC = Infinity;
    for (const [r, c] of out) { if (r < minR) minR = r; if (c < minC) minC = c; }
    return out.map(([r, c]) => [r - minR, c - minC]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  E.transform = transform;
  E.entryCells = (e) => e.piece.sp === 'liquid' ? [[0, 0]] : transform(BL.SHAPES[e.piece.shape], e.rot, e.flip);
  function mkEntry(p, rules) { return { pid: p.pid, piece: Object.assign({}, p), rot: 0, flip: !!(rules && rules.mirrorWorld) }; }

  function refillDraw(state, taken) {
    const inUse = new Set(taken || []);
    for (const e of state.tray) if (e) inUse.add(e.pid);
    for (const e of state.nextTray) if (e) inUse.add(e.pid);
    let ids = state.bag.map(p => p.pid).filter(pid => !inUse.has(pid));
    if (!ids.length) ids = state.bag.map(p => p.pid);
    BL.shuffle(state, ids);
    state.draw.push(...ids);
  }
  function drawOne(state, filter, taken) {
    for (let pass = 0; pass < 2; pass++) {
      if (!state.draw.length) refillDraw(state, taken);
      for (let k = 0; k < state.draw.length; k++) {
        const p = E.piece(state, state.draw[k]);
        if (!p) { state.draw.splice(k, 1); k--; continue; }
        if (!filter || filter(p)) { state.draw.splice(k, 1); return p; }
      }
      refillDraw(state, taken);
    }
    if (!state.draw.length) refillDraw(state, taken);
    const p = E.piece(state, state.draw.shift());
    return p || state.bag[0];
  }
  function drawTray(state, count) {
    const rules = E.rules(state);
    const filter = rules.heavy ? (p => E.pieceSize(p) >= rules.heavy) : null;
    const n = count || C.traySize;
    const taken = [], ps = [];
    for (let k = 0; k < n; k++) { const p = drawOne(state, filter, taken); taken.push(p.pid); ps.push(p); }
    if (rules.pickpocket && !count && ps.length > 1) {
      let bi = 0;
      ps.forEach((p, k) => { if (E.pieceSize(p) > E.pieceSize(ps[bi])) bi = k; });
      const gone = ps.splice(bi, 1)[0];
      state.draw.push(gone.pid);
    }
    return ps.map(p => mkEntry(p, rules));
  }

  // ---------------------------------------------------------------- placement
  function cellOK(state, g, rules, i, allowBlock) {
    if (!isActive(g, rules, i)) return false;
    if (g.solid[i]) return false;
    if (state.blocks[i] && !allowBlock) return false;
    return true;
  }
  function check(state, g, rules, e, r, c) {
    const p = e.piece;
    if (p.sp === 'liquid') {
      if (r < 0 || r >= g.H || c < 0 || c >= g.W) return { ok: false, cells: [] };
      const i0 = r * g.W + c;
      if (!cellOK(state, g, rules, i0, false)) return { ok: false, cells: [i0] };
      const out = [i0], seen = new Set([i0]);
      for (let q = 0; q < out.length && out.length < 4; q++) {
        const [qr, qc] = rc(g, out[q]);
        for (const [dr, dc] of [[-1, 0], [0, 1], [1, 0], [0, -1]]) {
          const rr = qr + dr, cc = qc + dc;
          if (rr < 0 || rr >= g.H || cc < 0 || cc >= g.W) continue;
          const j = rr * g.W + cc;
          if (seen.has(j)) continue; seen.add(j);
          if (g.room[j] !== g.room[i0]) continue;
          if (cellOK(state, g, rules, j, false)) { out.push(j); if (out.length >= 4) break; }
        }
      }
      return { ok: true, cells: out, mirror: null };
    }
    const shape = transform(BL.SHAPES[p.shape], e.rot, e.flip);
    const ghost = p.sp === 'ghost';
    const cells = []; let ok = true, empty = 0;
    for (const [dr, dc] of shape) {
      let rr = r + dr, cc = c + dc;
      if (rules.wrap) { rr = ((rr % g.H) + g.H) % g.H; cc = ((cc % g.W) + g.W) % g.W; }
      if (rr < 0 || rr >= g.H || cc < 0 || cc >= g.W) { ok = false; continue; }
      const i = rr * g.W + cc;
      cells.push(i);
      if (!cellOK(state, g, rules, i, ghost)) { ok = false; continue; }
      if (!state.blocks[i]) empty++;
    }
    if (!ok) return { ok: false, cells };
    if (ghost && empty === 0) return { ok: false, cells };
    const fill = ghost ? cells.filter(i => !state.blocks[i]) : cells;
    let mirror = null;
    if (p.sp === 'mirror') {
      const m = cells.map(i => Math.floor(i / g.W) * g.W + (g.W - 1 - (i % g.W)));
      if (m.every(i => !cells.includes(i) && cellOK(state, g, rules, i, false))) mirror = m;
    }
    return { ok: true, cells: fill, mirror, outline: cells };
  }
  E.canPlace = function (state, slot, r, c, rules) {
    const e = state.tray[slot]; if (!e) return { ok: false, cells: [] };
    const g = E.geo(state.boardId);
    return check(state, g, rules || E.rules(state), e, r, c);
  };
  E.anyFits = function (state, rules) {
    rules = rules || E.rules(state);
    const g = E.geo(state.boardId);
    for (const e of state.tray) {
      if (!e) continue;
      const rots = rules.rotate && e.piece.sp !== 'liquid' ? [0, 1, 2, 3] : [e.rot || 0];
      for (const rot of rots) {
        const t = { piece: e.piece, rot, flip: e.flip };
        for (let r = 0; r < g.H; r++) for (let c = 0; c < g.W; c++) if (check(state, g, rules, t, r, c).ok) return true;
      }
    }
    return false;
  };
  E.fitsAnywhere = function (state, e, rules) {
    rules = rules || E.rules(state);
    const g = E.geo(state.boardId);
    for (let r = 0; r < g.H; r++) for (let c = 0; c < g.W; c++) if (check(state, g, rules, e, r, c).ok) return true;
    return false;
  };

  const snap = (state) => state.blocks.map(b => b ? { c: b.c, f: b.f, s: b.s } : null);
  const jokerSnap = (state) => state.jokers.map(J => ({ uid: J.uid, cell: J.cell }));
  E.snapshot = function (state) {
    const u = state.round ? state.round.undo : null;
    if (state.round) state.round.undo = null;
    const s = JSON.stringify(state);
    if (state.round) state.round.undo = u;
    return s;
  };
  function countBlocks(state) { let n = 0; for (const b of state.blocks) if (b && b.s !== 'anchor') n++; return n; }

  E.place = function (state, slot, r, c, opts) {
    opts = opts || {};
    if (state.phase !== 'round') return null;
    const R = state.round;
    const rules = E.rules(state), g = E.geo(state.boardId);
    const e = state.tray[slot]; if (!e) return null;
    const chk = check(state, g, rules, e, r, c);
    if (!chk.ok) return null;
    const events = [];
    if (!opts.preview) R.undo = E.snapshot(state);
    const p = e.piece;
    const sp = (p.sp === 'bomb' || p.sp === 'anchor' || p.sp === 'seed') ? p.sp : null;
    for (const i of chk.cells) state.blocks[i] = { c: p.color, f: p.fin || null, s: sp, p: p.pid };
    if (chk.mirror) for (const i of chk.mirror) state.blocks[i] = { c: p.color, f: p.fin || null, s: null, p: p.pid };
    state.tray[slot] = null;
    R.placed++; R.placedInTray++;
    if (!opts.preview) state.stats.placed++;
    events.push({ t: 'place', slot, cells: chk.cells, mirror: chk.mirror || [], color: p.color, board: snap(state) });

    const placed = { size: E.pieceSize(p), pid: p.pid };
    const cleared = resolve(state, events, { placed, fromPlace: true, preview: opts.preview });
    if (!cleared) {
      R.dry++;
      if (R.dry >= 3) R.combo = 0;
      for (const J of E.placedJokers(state)) { const D = BL.JOKERS[J.id]; if (D.onPlaceNoClear) D.onPlaceNoClear(state, J); }
    }
    if (checkWin(state, events, opts)) return events;
    afterPlaceBoss(state, events, rules, opts);
    if (checkWin(state, events, opts)) return events;
    if (opts.preview) return events;

    if (state.tray.every(x => !x)) {
      trayEnd(state, events);
      if (checkWin(state, events, opts)) return events;
      if (R.trayNum < R.trays) {
        R.trayNum++; R.placedInTray = 0;
        state.tray = state.nextTray.length ? state.nextTray : drawTray(state);
        state.nextTray = drawTray(state);
        events.push({ t: 'tray' });
      } else {
        lose(state, events, 'trays');
        return events;
      }
    }
    lockCheck(state, events);
    return events;
  };

  E.preview = function (state, slot, r, c) {
    const rules = E.rules(state);
    const chk = E.canPlace(state, slot, r, c, rules);
    if (!chk.ok) return { ok: false, cells: chk.cells || [] };
    const u = state.round.undo; state.round.undo = null;
    const clone = JSON.parse(JSON.stringify(state));
    state.round.undo = u;
    const ev = E.place(clone, slot, r, c, { preview: true }) || [];
    let total = 0, money = 0, type = null, lineCells = new Set(), clears = 0, flush = 0;
    for (const x of ev) {
      if (x.t !== 'clear') continue;
      clears++; total += x.total; money += x.money; flush += x.flush || 0;
      if (!type) { type = x.type; for (const L of x.lines) for (const i of L.cells) lineCells.add(i); }
    }
    return { ok: true, cells: chk.cells, mirror: chk.mirror, total, money, type, lineCells: [...lineCells], clears, flush, reach: state.round.score + total >= state.round.target };
  };

  // ---------------------------------------------------------------- clearing and scoring
  function lineFull(state, g, L, rules) {
    let empty = 0, clearable = 0;
    const allow = rules.near ? 1 : 0;
    for (const i of L.cells) {
      if (g.solid[i]) continue;
      const b = state.blocks[i];
      if (!b) { if (++empty > allow) return false; continue; }
      if (b.s !== 'anchor') clearable++;
    }
    return clearable > 0;
  }

  function resolve(state, events, o) {
    const g = E.geo(state.boardId), R = state.round;
    let chain = 0, any = false;
    for (;;) {
      const rules = E.rules(state);
      const full = buildLines(g, rules).filter(L => lineFull(state, g, L, rules));
      if (!full.length) break;
      any = true;
      if (o.fromPlace && chain === 0) { R.combo++; R.dry = 0; }
      const cellSet = new Set();
      for (const L of full) for (const i of L.cells) { const b = state.blocks[i]; if (b && b.s !== 'anchor') cellSet.add(i); }
      const rad = rules.bombRadius || 1, bombs = [], seenB = new Set();
      const queue = [...cellSet].filter(i => state.blocks[i].s === 'bomb');
      while (queue.length) {
        const bi = queue.pop(); if (seenB.has(bi)) continue; seenB.add(bi); bombs.push(bi);
        const [br, bc] = rc(g, bi);
        for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
          const rr = br + dr, cc = bc + dc;
          if (rr < 0 || rr >= g.H || cc < 0 || cc >= g.W) continue;
          const j = rr * g.W + cc, b = state.blocks[j];
          if (!b || b.s === 'anchor' || cellSet.has(j)) continue;
          cellSet.add(j); if (b.s === 'bomb') queue.push(j);
        }
      }
      const blocks = [...cellSet].sort((a, b) => a - b).map(i => ({ i, b: state.blocks[i] }));
      const blocksLeft = countBlocks(state) - blocks.length;
      const sc = score(state, g, rules, { lines: full, blocks, placed: (o.fromPlace && chain === 0) ? o.placed : null, chain, blocksLeft, preview: o.preview });
      for (const i of cellSet) state.blocks[i] = null;
      R.score += sc.total;
      state.money += sc.money;
      R.hadClear = true;
      if (!o.preview) {
        const S = state.stats;
        S.lines += full.length; S.clears++;
        if (sc.total > S.best) { S.best = sc.total; S.bestType = sc.type; }
        if (sc.type === 'sweep') S.sweeps++;
      }
      events.push({
        t: 'clear', lines: full.map(L => ({ kind: L.kind, cells: L.cells })), cells: blocks.map(x => x.i), colors: blocks.map(x => x.b.c),
        bombs, steps: sc.steps, type: sc.type, chips: sc.chips, mult: sc.mult, total: sc.total, money: sc.money, chain,
        combo: R.combo, score: R.score, moneyAfter: state.money, board: snap(state), flush: sc.flushCount, n: full.length,
      });
      if (!o.preview) {
        contractCheck(state, events, sc, (o.fromPlace && chain === 0) ? o.placed : null);
        if (!rules.nofinish) glassBreak(state, blocks, events);
      }
      if (!rules.landslide) break;
      if (!gravity(state, g, rules, 'down')) break;
      events.push({ t: 'move', kind: 'landslide', board: snap(state) });
      if (++chain > 30) break;
    }
    return any;
  }

  function isFlush(state, L, prismCells) {
    let col = null, n = 0, prism = false;
    for (const i of L.cells) {
      if (prismCells.has(i)) prism = true;
      const b = state.blocks[i]; if (!b) continue;
      if (b.s === 'vine') return prism;
      n++;
      if (col === null) col = b.c; else if (b.c !== col) col = -2;
    }
    if (prism && n > 0) return true;
    return col !== null && col >= 0 && n >= C.flushMinBlocks;
  }

  function score(state, g, rules, info) {
    const R = state.round, steps = [];
    let chips = 0, mult = 0, money = 0;
    const lines = info.lines;
    let rows = 0, cols = 0;
    for (const L of lines) { if (L.kind === 'row') rows++; else if (L.kind === 'col') cols++; }
    const n = lines.length, sweep = info.blocksLeft === 0;
    const type = sweep ? 'sweep' : (rows >= 2 && cols >= 2) ? 'hashtag' : n >= 4 ? 'mega' : n === 3 ? 'triple'
      : n === 2 ? (rows === 1 && cols === 1 ? 'cross' : 'double') : 'line';
    const T = BL.CLEARS[type], lv = state.levels[type];
    chips = T.chips + T.dc * (lv - 1); mult = T.mult + T.dm * (lv - 1);
    steps.push({ k: 'type', label: T.name + (lv > 1 ? ' (lv ' + lv + ')' : ''), chips, mult, src: { kind: 'type' } });

    const placedJ = E.placedJokers(state);
    const prismCells = new Set(placedJ.filter(J => BL.JOKERS[J.id].prism && jokerActive(g, rules, J)).map(J => J.cell));
    const flushLines = lines.filter(L => isFlush(state, L, prismCells));
    if (flushLines.length) {
      const F = BL.FLUSH, fl = state.levels.flush, k = flushLines.length;
      const fc = (F.chips + F.dc * (fl - 1)) * k, fm = (F.mult + F.dm * (fl - 1)) * k;
      chips += fc; mult += fm;
      const cells = []; for (const L of flushLines) cells.push(...L.cells);
      steps.push({ k: 'both', label: 'One colour' + (k > 1 ? ' ×' + k : ''), dc: fc, dm: fm, chips, mult, src: { kind: 'flush', cells } });
    }

    let nb = 0, stone = 0, spark = 0, glass = 0, gold = 0, lucky = 0;
    for (const { b } of info.blocks) {
      if (b.s === 'vine') continue;
      nb++;
      if (rules.nofinish) continue;
      if (b.f === 'stone') stone++; else if (b.f === 'spark') spark++; else if (b.f === 'glass') glass++;
      else if (b.f === 'gold') gold++; else if (b.f === 'lucky') lucky++;
    }
    if (nb) {
      const bc = nb * C.blockChips + stone * 20; chips += bc;
      steps.push({ k: 'chips', label: nb + (nb > 1 ? ' blocks' : ' block') + (stone ? ' (' + stone + ' stone)' : ''), d: bc, chips, mult, src: { kind: 'blocks' } });
    }
    if (spark) { mult += 2 * spark; steps.push({ k: 'mult', label: 'Spark ×' + spark, d: 2 * spark, chips, mult, src: { kind: 'finish' } }); }
    if (glass) { const x = Math.pow(1.25, glass); mult *= x; steps.push({ k: 'x', label: 'Glass ×' + glass, d: x, chips, mult, src: { kind: 'finish' } }); }
    if (gold) { money += gold; steps.push({ k: 'money', label: 'Gold', d: gold, chips, mult, src: { kind: 'finish' } }); }
    if (lucky && !info.preview) {
      let lm = 0, lc = 0;
      for (let q = 0; q < lucky; q++) { if (BL.rand(state) < 0.2) lm += 8; if (BL.rand(state) < 1 / 12) lc += 3; }
      if (lm) { mult += lm; steps.push({ k: 'mult', label: 'Lucky!', d: lm, chips, mult, src: { kind: 'finish' } }); }
      if (lc) { money += lc; steps.push({ k: 'money', label: 'Lucky!', d: lc, chips, mult, src: { kind: 'finish' } }); }
    }
    if (!rules.nocombo && R.combo >= 2) {
      const add = (R.combo - 1) * (rules.comboStep || 1);
      mult += add; steps.push({ k: 'mult', label: 'Combo ' + R.combo, d: add, chips, mult, src: { kind: 'combo' } });
    }
    if (info.chain > 0) {
      const x = 1 + info.chain; mult *= x;
      steps.push({ k: 'x', label: 'Chain ' + info.chain, d: x, chips, mult, src: { kind: 'chain' } });
    }

    const lineSets = lines.map(L => new Set(L.cells));
    let adjacentParallel = false;
    for (let a = 0; a < lines.length && !adjacentParallel; a++) for (let b = a + 1; b < lines.length; b++) {
      const A = lines[a], B = lines[b];
      if (A.kind === B.kind && (A.kind === 'row' || A.kind === 'col') && A.room === B.room && Math.abs(A.idx - B.idx) === 1) { adjacentParallel = true; break; }
    }
    const jstep = (k, J, d) => steps.push({ k, label: BL.JOKERS[J.id].name, d, chips, mult, src: { kind: 'joker', uid: J.uid, copy: J.copyOf || null } });
    const ctx = {
      n, rows, cols, type, lines, blocks: info.blocks, flushCount: flushLines.length,
      pieceSize: info.placed ? info.placed.size : 0, firstClear: !R.hadClear, blocksLeft: info.blocksLeft,
      isSweep: sweep, lastTray: R.trayNum >= R.trays, adjacentParallel, preview: !!info.preview,
      linesThrough(cell) { let k = 0; for (const s of lineSets) if (s.has(cell)) k++; return k; },
      touches(a, b) { return touch(g, a, b); },
      isCorner(i) { return !!g.corner[i]; },
      jokerNeighbours(cell) { return placedJ.filter(N => N.cell !== cell && touch(g, cell, N.cell)).length; },
      jokersInLine(cell) {
        const [r0, c0] = rc(g, cell);
        return placedJ.filter(N => { if (N.cell === cell) return false; const [r, c] = rc(g, N.cell); return (r === r0 || c === c0) && g.room[N.cell] === g.room[cell]; }).length;
      },
      addChips(v, J) { chips += v; jstep('chips', J, v); },
      addMult(v, J) { mult += v; jstep('mult', J, v); },
      xMult(x, J) { mult *= x; jstep('x', J, x); },
      addMoney(v, J) { money += v; jstep('money', J, v); },
    };
    const run = (J) => {
      const D = BL.JOKERS[J.id];
      const k = ctx.linesThrough(J.cell);
      if (D.onLine && k) D.onLine(ctx, J, k);
      if (D.onScore) D.onScore(ctx, J);
    };
    const ordered = placedJ.slice().sort((a, b) => a.cell - b.cell);
    for (const J of ordered) {
      if (!jokerActive(g, rules, J)) continue;
      const D = BL.JOKERS[J.id];
      if (D.copy) {
        for (const N of ordered) {
          if (N === J || BL.JOKERS[N.id].copy || !touch(g, J.cell, N.cell)) continue;
          run({ id: N.id, uid: J.uid, cell: J.cell, data: BL.clone(N.data || {}), copyOf: N.id });
        }
        continue;
      }
      run(J);
    }
    if (rules.tax) {
      const t = rules.tax * n; money -= t;
      steps.push({ k: 'money', label: 'Tax Man', d: -t, chips, mult, src: { kind: 'boss' } });
    }
    const total = Math.floor(chips * mult + 1e-9);
    return { steps, chips, mult, money, total, type, flushCount: flushLines.length, rows, cols, n };
  }

  function glassBreak(state, blocks, events) {
    const pids = new Set();
    for (const { b } of blocks) if (b.f === 'glass' && b.p) pids.add(b.p);
    for (const pid of pids) {
      if (BL.rand(state) >= 0.25) continue;
      if (state.bag.length <= C.minBag) continue;
      const k = state.bag.findIndex(p => p.pid === pid);
      if (k < 0) continue;
      const p = state.bag.splice(k, 1)[0];
      state.draw = state.draw.filter(x => x !== pid);
      events.push({ t: 'shatter', pid, shape: p.shape, color: p.color, cells: blocks.filter(x => x.b.p === pid).map(x => x.i) });
    }
  }

  function contractCheck(state, events, sc, placed) {
    const R = state.round, ct = R.contract;
    if (!ct || ct.done) return;
    let done = false;
    switch (ct.id) {
      case 'sweep': done = sc.type === 'sweep'; break;
      case 'cross': done = sc.rows >= 1 && sc.cols >= 1; break;
      case 'flush': done = sc.flushCount > 0; break;
      case 'triple': done = sc.n >= 3; break;
      case 'combo4': done = R.combo >= 4; break;
      case 'big': done = !!(placed && placed.size >= 5); break;
    }
    if (done) { ct.done = true; events.push({ t: 'contract', id: ct.id }); }
  }

  function checkWin(state, events, opts) {
    if (opts && opts.preview) return false;
    const R = state.round;
    if (state.phase !== 'round' || R.score < R.target) return false;
    const ct = R.contract;
    if (ct && !ct.done) {
      if (ct.id === 'noreroll' && !R.rerolled) ct.done = true;
      if (ct.id === 'spare2' && R.trays - R.trayNum >= 2) ct.done = true;
      if (ct.done) events.push({ t: 'contract', id: ct.id });
    }
    state.phase = 'cashout';
    state.stats.rounds++;
    state.cash = null;
    events.push({ t: 'won' });
    return true;
  }
  function lose(state, events, reason) {
    const R = state.round;
    state.phase = 'over';
    state.over = { reason, ante: state.ante, ri: state.ri, score: R ? R.score : 0, target: R ? R.target : 0 };
    events.push({ t: 'lost', reason });
  }

  function canHelpLock(state) {
    const R = state.round;
    if (R.rerolls > 0) return true;
    const ids = state.items.map(x => x.id);
    if (ids.includes('shuffle')) return true;
    if (ids.includes('undo') && R.undo) return true;
    if ((ids.includes('chisel') || ids.includes('dynamite')) && state.blocks.some(b => b)) return true;
    if (ids.includes('pebble')) {
      const g = E.geo(state.boardId), rules = E.rules(state);
      for (let i = 0; i < g.N; i++) if (cellOK(state, g, rules, i, false)) return true;
    }
    if (ids.includes('flip')) {
      for (const e of state.tray) if (e && E.fitsAnywhere(state, { piece: e.piece, rot: e.rot, flip: !e.flip })) return true;
    }
    return false;
  }
  function lockCheck(state, events) {
    if (state.phase !== 'round') return;
    const R = state.round;
    if (!state.tray.some(Boolean)) { R.locked = false; return; }
    if (E.anyFits(state)) { R.locked = false; return; }
    if (canHelpLock(state)) { R.locked = true; events.push({ t: 'locked' }); }
    else lose(state, events, 'locked');
  }
  E.lockCheck = (state) => { const ev = []; lockCheck(state, ev); return ev; };

  // ---------------------------------------------------------------- board movement
  function isWall(g, rules, i) { return !isActive(g, rules, i) || !!g.solid[i]; }
  function lanes(g, dir) {
    const out = [];
    if (dir === 'down' || dir === 'up') {
      for (let c = 0; c < g.W; c++) { const L = []; for (let r = 0; r < g.H; r++) L.push(r * g.W + c); if (dir === 'down') L.reverse(); out.push(L); }
    } else {
      for (let r = 0; r < g.H; r++) { const L = []; for (let c = 0; c < g.W; c++) L.push(r * g.W + c); if (dir === 'right') L.reverse(); out.push(L); }
    }
    return out;
  }
  function gravity(state, g, rules, dir) {
    let moved = false;
    for (const lane of lanes(g, dir)) {
      let target = -1;
      for (let k = 0; k < lane.length; k++) {
        const i = lane[k];
        if (isWall(g, rules, i)) { target = -1; continue; }
        const b = state.blocks[i];
        if (!b) { if (target === -1) target = k; continue; }
        if (b.s === 'anchor') { target = -1; continue; }
        if (target !== -1) { state.blocks[lane[target]] = b; state.blocks[i] = null; moved = true; target++; }
      }
    }
    return moved;
  }
  function quake(state, g, rules) {
    let moved = false;
    for (const lane of lanes(g, 'down')) {
      for (let k = 0; k < lane.length; k++) {
        const i = lane[k], b = state.blocks[i];
        if (!b || b.s === 'anchor' || isWall(g, rules, i)) continue;
        if (k === 0 || isWall(g, rules, lane[k - 1])) {
          if (k === 0) { state.blocks[i] = null; moved = true; }
          continue;
        }
        const below = lane[k - 1];
        if (!state.blocks[below]) { state.blocks[below] = b; state.blocks[i] = null; moved = true; }
      }
    }
    return moved;
  }
  function slideToCentre(state, g, rules) {
    let moved = false;
    const items = [];
    state.blocks.forEach((b, i) => {
      if (!b || b.s === 'anchor') return;
      const R = g.rooms[g.room[i]]; if (!R) return;
      const [r, c] = rc(g, i);
      const cr = R.r + (R.h - 1) / 2, cc = R.c + (R.w - 1) / 2;
      items.push({ i, r, c, cr, cc, d: Math.abs(cr - r) + Math.abs(cc - c) });
    });
    items.sort((a, b) => a.d - b.d);
    const free = (rr, cc, room) => {
      if (rr < 0 || rr >= g.H || cc < 0 || cc >= g.W) return -1;
      const j = rr * g.W + cc;
      if (g.room[j] !== room || isWall(g, rules, j) || state.blocks[j]) return -1;
      return j;
    };
    for (const it of items) {
      const b = state.blocks[it.i]; if (!b) continue;
      const room = g.room[it.i];
      const dr = Math.abs(it.cr - it.r) > 0.5 ? Math.sign(it.cr - it.r) : 0;
      const dc = Math.abs(it.cc - it.c) > 0.5 ? Math.sign(it.cc - it.c) : 0;
      if (!dr && !dc) continue;
      const tries = [];
      if (dr && dc) tries.push([dr, dc]);
      if (Math.abs(it.cr - it.r) >= Math.abs(it.cc - it.c)) { if (dr) tries.push([dr, 0]); if (dc) tries.push([0, dc]); }
      else { if (dc) tries.push([0, dc]); if (dr) tries.push([dr, 0]); }
      for (const [a, b2] of tries) {
        const j = free(it.r + a, it.c + b2, room);
        if (j >= 0) { state.blocks[j] = b; state.blocks[it.i] = null; moved = true; break; }
      }
    }
    return moved;
  }
  function spin(state, g) {
    const f = g.square ? (i) => { const [r, c] = rc(g, i); return c * g.W + (g.H - 1 - r); }
      : (i) => { const [r, c] = rc(g, i); return (g.H - 1 - r) * g.W + (g.W - 1 - c); };
    const nb = new Array(g.N).fill(null);
    state.blocks.forEach((b, i) => { if (b) nb[f(i)] = b; });
    state.blocks = nb;
    for (const J of state.jokers) if (J.cell != null) J.cell = f(J.cell);
    return true;
  }
  function afterPlaceBoss(state, events, rules, opts) {
    if (state.phase !== 'round') return;
    const R = state.round, g = E.geo(state.boardId);
    let moved = false, kind = null;
    if (rules.blackhole) { moved = slideToCentre(state, g, rules); kind = 'blackhole'; }
    else if (rules.quake && R.placed % 3 === 0) { moved = quake(state, g, rules); kind = 'quake'; }
    else if (rules.spinner && R.placed % 3 === 0) { moved = spin(state, g); kind = 'spin'; }
    else if (rules.collapse) {
      const dir = ['down', 'left', 'up', 'right'][(R.placed - 1) % 4];
      moved = gravity(state, g, rules, dir); kind = 'collapse-' + dir;
    }
    if (moved) {
      events.push({ t: 'move', kind, board: snap(state), jokers: jokerSnap(state) });
      resolve(state, events, { preview: opts && opts.preview });
    }
  }
  function trayEnd(state, events) {
    const g = E.geo(state.boardId), rules = E.rules(state);
    const grew = [];
    state.blocks.forEach((b, i) => {
      if (!b || b.s !== 'seed') return;
      const [r, c] = rc(g, i);
      const opts = [];
      for (const [dr, dc] of [[-1, 0], [0, 1], [1, 0], [0, -1]]) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr >= g.H || cc < 0 || cc >= g.W) continue;
        const j = rr * g.W + cc;
        if (g.room[j] === g.room[i] && cellOK(state, g, rules, j, false) && !grew.includes(j)) opts.push(j);
      }
      if (!opts.length) return;
      const j = BL.pick(state, opts);
      grew.push(j);
      state.blocks[j] = { c: b.c, f: null, s: null, p: b.p };
    });
    if (grew.length) { events.push({ t: 'grow', cells: grew, board: snap(state) }); resolve(state, events, {}); }
    if (rules.vines && state.phase === 'round') {
      const free = [];
      for (let i = 0; i < g.N; i++) if (cellOK(state, g, rules, i, false)) free.push(i);
      BL.shuffle(state, free);
      const cells = free.slice(0, rules.vines);
      for (const i of cells) state.blocks[i] = { c: -1, f: null, s: 'vine', p: 0 };
      if (cells.length) { events.push({ t: 'vines', cells, board: snap(state) }); resolve(state, events, {}); }
    }
  }
  function landlord(state) {
    const g = E.geo(state.boardId), rules = E.rules(state);
    const placed = E.placedJokers(state);
    const free = [];
    for (let i = 0; i < g.N; i++) if (g.room[i] >= 0 && !g.solid[i] && isActive(g, rules, i) && !placed.some(J => J.cell === i)) free.push(i);
    for (const J of placed) free.push(J.cell);
    BL.shuffle(state, free);
    const used = new Set();
    for (const J of placed) { const cell = free.find(i => !used.has(i)); if (cell != null) { used.add(cell); J.cell = cell; } }
  }

  // ---------------------------------------------------------------- round flow
  E.beginRound = function (state) {
    const events = [];
    const ri = state.ri, ante = state.ante;
    if (ri === 0) state.blocks = new Array(E.geo(state.boardId).N).fill(null);
    const boss = ri === 2 ? E.bossFor(state, ante) : null;
    state.phase = 'round';
    state.cash = null;
    state.round = {
      kind: ri, boss, target: E.target(state, ante, ri), score: 0, trays: 0, trayNum: 1, rerolls: 0,
      placed: 0, placedInTray: 0, combo: 0, dry: 0,
      contract: { id: state.introContract || pickContract(state), done: false },
      hadClear: false, rerolled: false, undo: null, locked: false,
    };
    const rules = E.rules(state);
    state.round.trays = Math.max(1, C.trays + (rules.trays || 0) - (state.stake >= 4 ? 1 : 0));
    state.round.rerolls = Math.max(0, C.rerolls + (rules.rerolls || 0) - (state.stake >= 3 ? 1 : 0));
    for (const J of state.jokers) if (J.id === 'slowburn') J.data.n = 0;
    if (boss) { state.seen.bosses[boss] = 1; events.push({ t: 'boss', id: boss }); }
    if (rules.landlord && E.placedJokers(state).length) { landlord(state); events.push({ t: 'move', kind: 'landlord', board: snap(state), jokers: jokerSnap(state) }); }
    state.draw = []; state.tray = []; state.nextTray = [];
    state.tray = drawTray(state);
    state.nextTray = drawTray(state);
    events.push({ t: 'tray' });
    lockCheck(state, events);
    return events;
  };

  E.reroll = function (state, free) {
    if (state.phase !== 'round') return null;
    const R = state.round;
    if (!free && R.rerolls <= 0) return null;
    const keep = state.tray.filter(Boolean);
    if (!keep.length) return null;
    if (!free) { R.rerolls--; R.rerolled = true; }
    R.undo = null;
    for (const e of keep) if (!e.piece.temp) state.draw.push(e.pid);
    const temps = keep.filter(e => e.piece.temp);
    const n = keep.length - temps.length;
    state.tray = (n ? drawTray(state, n) : []).concat(temps);
    const events = [{ t: 'reroll' }];
    lockCheck(state, events);
    return events;
  };

  E.rotate = function (state, slot, dir) {
    if (state.phase !== 'round') return false;
    const rules = E.rules(state);
    const e = state.tray[slot];
    if (!rules.rotate || !e || e.piece.sp === 'liquid') return false;
    e.rot = (((e.rot || 0) + (dir || 1)) % 4 + 4) % 4;
    return true;
  };

  E.useItem = function (state, idx, target) {
    if (state.phase !== 'round') return null;
    const it = state.items[idx]; if (!it) return null;
    const R = state.round, g = E.geo(state.boardId);
    const events = [];
    switch (it.id) {
      case 'chisel': {
        if (target == null || !state.blocks[target]) return null;
        state.blocks[target] = null;
        events.push({ t: 'blast', cells: [target], board: snap(state) });
        break;
      }
      case 'dynamite': {
        if (target == null || g.room[target] < 0) return null;
        const [r0, c0] = rc(g, target), cells = [];
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const rr = r0 + dr, cc = c0 + dc;
          if (rr < 0 || rr >= g.H || cc < 0 || cc >= g.W) continue;
          const j = rr * g.W + cc;
          if (state.blocks[j]) { state.blocks[j] = null; cells.push(j); }
        }
        events.push({ t: 'blast', cells, center: target, board: snap(state) });
        break;
      }
      case 'undo': {
        if (!R.undo) return null;
        const prev = JSON.parse(R.undo);
        const k = prev.items.findIndex(x => x.id === 'undo');
        if (k >= 0) prev.items.splice(k, 1);
        for (const key of Object.keys(state)) delete state[key];
        Object.assign(state, prev);
        state.round.undo = null;
        events.push({ t: 'undo' });
        lockCheck(state, events);
        return events;
      }
      case 'paint': {
        const b = target != null ? state.blocks[target] : null;
        if (!b || b.s === 'vine') return null;
        const [r] = rc(g, target), Rm = g.rooms[g.room[target]], cells = [];
        for (let c = Rm.c; c < Rm.c + Rm.w; c++) {
          const j = r * g.W + c, bb = state.blocks[j];
          if (bb && bb.s !== 'vine') { bb.c = b.c; cells.push(j); }
        }
        events.push({ t: 'paint', cells, color: b.c, board: snap(state) });
        break;
      }
      case 'pebble': {
        const p = { pid: 0, shape: 'p1', color: BL.randInt(state, BL.COLORS.length), fin: null, sp: null, temp: true };
        state.tray.push({ pid: 0, piece: p, rot: 0, flip: false });
        events.push({ t: 'tray' });
        break;
      }
      case 'flip': {
        const e = state.tray[target]; if (!e) return null;
        e.flip = !e.flip;
        events.push({ t: 'tray' });
        break;
      }
      case 'extra': R.trays++; events.push({ t: 'info', text: '+1 tray' }); break;
      case 'shuffle': {
        state.items.splice(idx, 1);
        const ev = E.reroll(state, true) || [];
        return ev;
      }
      default: return null;
    }
    state.items.splice(idx, 1);
    R.undo = null;
    lockCheck(state, events);
    return events;
  };

  // ---------------------------------------------------------------- cash out, shop, next round
  E.cashOut = function (state) {
    if (state.cash) return state.cash;
    const R = state.round, lines = [];
    const interest = Math.min(C.interestCap, Math.floor(Math.max(0, state.money) / 5));
    lines.push({ label: BL.ROUND_NAMES[R.kind] + ' beaten', amount: E.roundReward(state, R.kind) });
    const spare = Math.max(0, R.trays - R.trayNum);
    if (spare) lines.push({ label: spare + (spare > 1 ? ' spare trays' : ' spare tray'), amount: spare });
    if (interest) lines.push({ label: 'Interest ($1 per $5 saved)', amount: interest });
    if (R.contract && R.contract.done) lines.push({ label: 'Contract: ' + BL.CONTRACTS[R.contract.id].desc, amount: BL.CONTRACTS[R.contract.id].reward });
    for (const J of E.placedJokers(state)) {
      const D = BL.JOKERS[J.id];
      if (D.onRoundEnd) { const v = D.onRoundEnd(state, J); if (v) lines.push({ label: D.name, amount: v }); }
    }
    const total = lines.reduce((s, l) => s + l.amount, 0);
    state.money += total;
    state.stats.earned += total;
    state.cash = { lines, total };
    return state.cash;
  };
  E.isFinalWin = (state) => state.round && state.round.kind === 2 && state.ante === C.antes && !state.endless;
  E.leaveCashout = function (state) {
    if (!state.cash) E.cashOut(state);
    if (E.isFinalWin(state)) { state.phase = 'victory'; return; }
    state.phase = 'shop';
    E.genShop(state);
  };
  E.continueEndless = function (state) {
    state.endless = true;
    state.phase = 'shop';
    E.genShop(state);
  };

  function offerJoker(state, exclude) {
    const owned = new Set(state.jokers.map(J => J.id));
    const rar = BL.weighted(state, [[1, 66], [2, 27], [3, 7]]);
    let pool = BL.JOKER_IDS.filter(id => BL.JOKERS[id].rarity === rar && !owned.has(id) && !exclude.includes(id));
    if (!pool.length) pool = BL.JOKER_IDS.filter(id => !owned.has(id) && !exclude.includes(id));
    if (!pool.length) return null;
    const id = BL.pick(state, pool);
    state.seen.jokers[id] = 1;
    return { kind: 'joker', id, cost: BL.JOKERS[id].cost, sold: false };
  }
  function offerPiece(state) {
    if (BL.rand(state) < 0.5) {
      const sp = BL.pick(state, BL.SPECIAL_ORDER), D = BL.SPECIALS[sp];
      return { kind: 'piece', piece: { shape: BL.pick(state, D.shapes), color: BL.randInt(state, BL.COLORS.length), fin: null, sp }, cost: D.cost, sold: false };
    }
    const fin = BL.pick(state, BL.FINISH_ORDER);
    return {
      kind: 'piece', piece: { shape: BL.pick(state, BL.SHOP_SHAPES), color: BL.randInt(state, BL.COLORS.length), fin, sp: null },
      cost: (fin === 'glass' || fin === 'lucky' || fin === 'gold') ? 4 : 3, sold: false,
    };
  }
  const PLAN_WEIGHTS = [['line', 13], ['double', 13], ['cross', 13], ['triple', 12], ['mega', 10], ['hashtag', 8], ['sweep', 7], ['flush', 12]];

  // ---------------------------------------------------------------- shop: 2 jokers to buy + 2 booster packs
  function offerPack(state, exclude) {
    let type = null;
    for (let t = 0; t < 10; t++) {
      type = BL.weighted(state, BL.PACK_ORDER.map(id => [id, BL.PACKS[id].weight]));
      if (!exclude.includes(type)) break;
    }
    exclude.push(type);
    const size = BL.weighted(state, Object.keys(BL.PACK_SIZES).map(k => [k, BL.PACK_SIZES[k].weight]));
    return { kind: 'pack', type, size, cost: BL.PACK_SIZES[size].cost, sold: false };
  }
  function fillJokers(state) {
    const j1 = offerJoker(state, []);
    const j2 = offerJoker(state, j1 ? [j1.id] : []);
    state.shop.jokers = [j1, j2].filter(Boolean);
  }
  E.genShop = function (state) {
    state.shop = { jokers: [], packs: [], rerollCost: C.shopRerollBase, removeCost: C.removeCost };
    fillJokers(state);
    const ex = [];
    state.shop.packs = [offerPack(state, ex), offerPack(state, ex)];
    state.pack = null;
  };
  // Rerolling swaps the jokers; the packs stay until the next shop.
  E.rerollShop = function (state) {
    const S = state.shop;
    if (!S || state.money < S.rerollCost || state.pack) return false;
    state.money -= S.rerollCost; S.rerollCost++;
    fillJokers(state);
    return true;
  };
  // Older saves had piece and upgrade rows instead of packs.
  E.upgradeSave = function (state) {
    if (state.shop && !state.shop.packs) {
      const ex = [];
      state.shop.packs = [offerPack(state, ex), offerPack(state, ex)];
      delete state.shop.pieces; delete state.shop.cons;
    }
    if (state.pack === undefined) state.pack = null;
    return state;
  };

  // ---------------------------------------------------------------- booster packs
  function packContents(state, type, n) {
    const out = [], keys = new Set();
    const add = (o, key) => { if (o && !keys.has(key)) { keys.add(key); out.push(o); return true; } return false; };
    // Workshop packs always mix items with finishes (about 2 in 5 are finishes).
    const plain = state.bag.filter(p => !p.temp);
    const tools = type === 'workshop' && plain.length ? Math.max(1, Math.round(n * 0.4)) : 0;
    let made = 0;
    for (let tries = 0; out.length < n && tries < n * 12; tries++) {
      if (type === 'block') {
        const o = offerPiece(state), p = o.piece;
        add({ kind: 'piece', piece: p }, p.shape + ':' + (p.sp || '') + ':' + (p.fin || '') + ':' + p.color);
      } else if (type === 'joker') {
        const o = offerJoker(state, out.map(x => x.id));
        if (!o) break;
        add({ kind: 'joker', id: o.id }, o.id);
      } else if (type === 'plan') {
        const clear = BL.weighted(state, PLAN_WEIGHTS);
        add({ kind: 'plan', clear }, clear);
      } else if (made < tools) {
        const p = BL.pick(state, plain);
        const fin = BL.pick(state, BL.FINISH_ORDER.filter(f => f !== p.fin));
        if (add({ kind: 'tool', fin, pid: p.pid, piece: Object.assign({}, p, { fin }) }, 'tool:' + p.pid)) made++;
      } else {
        const id = BL.pick(state, BL.ITEM_ORDER);
        add({ kind: 'item', id }, 'item:' + id);
      }
    }
    return type === 'workshop' ? BL.shuffle(state, out) : out;
  }
  E.packInfo = function (offer) {
    const P = BL.PACKS[offer.type], Z = BL.PACK_SIZES[offer.size];
    return { name: (Z.name ? Z.name + ' ' : '') + P.name, show: offer.type === 'joker' ? Z.jshow : Z.show, pick: Z.pick, cost: Z.cost };
  };
  E.packBlocked = function (state, offer) {
    if (offer.type === 'joker' && state.jokers.length >= C.maxJokers) return 'Joker slots full';
    if (offer.type === 'joker' && !E.freeJokerCells(state).length) return 'No free tile';
    return '';
  };
  E.openPack = function (state, idx) {
    const S = state.shop; if (!S || state.phase !== 'shop') return { ok: false, why: 'The shop is closed' };
    const offer = S.packs && S.packs[idx];
    if (!offer || offer.sold) return { ok: false, why: 'Sold out' };
    if (state.pack) return { ok: false, why: 'Finish the open pack first' };
    if (state.pendingJoker) return { ok: false, why: 'Place your new joker first' };
    if (state.money < offer.cost) return { ok: false, why: 'Not enough cash' };
    const blocked = E.packBlocked(state, offer); if (blocked) return { ok: false, why: blocked };
    const info = E.packInfo(offer);
    state.money -= offer.cost;
    offer.sold = true;
    state.pack = { type: offer.type, size: offer.size, name: info.name, pick: info.pick, left: info.pick, offers: packContents(state, offer.type, info.show) };
    for (const o of state.pack.offers) o.taken = false;
    return { ok: true, pack: state.pack };
  };
  E.packTakeBlocked = function (state, o) {
    if (o.taken) return 'Already taken';
    if (o.kind === 'joker' && state.jokers.length >= C.maxJokers) return 'Joker slots full';
    if (o.kind === 'joker' && !E.freeJokerCells(state).length) return 'No free tile';
    if (o.kind === 'item' && state.items.length >= C.maxItems) return 'Item slots full';
    if (o.kind === 'tool' && !E.piece(state, o.pid)) return 'That piece is gone';
    return '';
  };
  E.takeFromPack = function (state, i) {
    const pk = state.pack; if (!pk) return { ok: false, why: 'No pack open' };
    const o = pk.offers[i]; if (!o) return { ok: false, why: 'Pick a card' };
    const why = E.packTakeBlocked(state, o); if (why) return { ok: false, why };
    switch (o.kind) {
      case 'piece': state.bag.push(Object.assign({}, o.piece, { pid: state.nextPid++ })); break;
      case 'joker': {
        const J = { uid: state.nextUid++, id: o.id, cell: null, data: BL.clone(BL.JOKERS[o.id].data || {}) };
        state.jokers.push(J);
        if (!state.pendingJoker) state.pendingJoker = J.uid;
        break;
      }
      case 'plan': state.levels[o.clear]++; break;
      case 'item': state.items.push({ id: o.id }); break;
      case 'tool': E.piece(state, o.pid).fin = o.fin; break;
    }
    o.taken = true;
    pk.left--;
    const done = pk.left <= 0 || pk.offers.every(x => x.taken || E.packTakeBlocked(state, x));
    if (done) state.pack = null;
    return { ok: true, offer: o, done };
  };
  E.skipPack = function (state) { state.pack = null; };
  // Jokers waiting for a tile take turns: placing one makes the next one current.
  function nextPending(state) {
    const J = state.jokers.find(j => j.cell == null);
    state.pendingJoker = J ? J.uid : null;
  }
  // Jokers are floor tiles: blocks can sit on top of them, but only one joker per tile.
  E.freeJokerCells = function (state) {
    const g = E.geo(state.boardId), out = [];
    for (let i = 0; i < g.N; i++) if (E.canHoldJoker(state, i)) out.push(i);
    return out;
  };
  E.canHoldJoker = function (state, i) {
    const g = E.geo(state.boardId);
    return i >= 0 && i < g.N && g.room[i] >= 0 && !g.solid[i] && !state.jokers.some(J => J.cell === i);
  };
  E.buy = function (state, group, idx, arg) {
    const S = state.shop; if (!S || state.phase !== 'shop') return { ok: false, why: 'The shop is closed' };
    const offer = S[group] && S[group][idx];
    if (!offer || offer.sold) return { ok: false, why: 'Sold out' };
    if (state.pack) return { ok: false, why: 'Finish the open pack first' };
    if (state.pendingJoker) return { ok: false, why: 'Place your new joker first' };
    if (state.money < offer.cost) return { ok: false, why: 'Not enough cash' };
    switch (offer.kind) {
      case 'joker': {
        if (state.jokers.length >= C.maxJokers) return { ok: false, why: 'All 5 joker slots are full. Sell one first.' };
        if (!E.freeJokerCells(state).length) return { ok: false, why: 'No free tile on the board for it' };
        const J = { uid: state.nextUid++, id: offer.id, cell: null, data: BL.clone(BL.JOKERS[offer.id].data || {}) };
        state.jokers.push(J);
        state.pendingJoker = J.uid;
        break;
      }
      case 'piece': state.bag.push(Object.assign({ pid: state.nextPid++ }, offer.piece)); break;
      case 'plan': state.levels[offer.clear]++; break;
      case 'item':
        if (state.items.length >= C.maxItems) return { ok: false, why: 'Item slots are full (2)' };
        state.items.push({ id: offer.id });
        break;
      case 'tool': {
        const p = E.piece(state, arg);
        if (!p) return { ok: false, why: 'Pick a piece from your bag' };
        p.fin = offer.fin;
        break;
      }
    }
    state.money -= offer.cost;
    offer.sold = true;
    return { ok: true, offer };
  };
  E.placeJoker = function (state, uid, cell) {
    const J = state.jokers.find(j => j.uid === uid);
    if (!J || !E.canHoldJoker(state, cell)) return false;
    J.cell = cell;
    if (state.pendingJoker === uid) nextPending(state);
    return true;
  };
  E.sellValue = (J) => Math.max(1, Math.floor(BL.JOKERS[J.id].cost / 2));
  E.sellJoker = function (state, uid) {
    const k = state.jokers.findIndex(j => j.uid === uid);
    if (k < 0) return 0;
    const J = state.jokers[k], v = E.sellValue(J);
    state.money += v;
    state.jokers.splice(k, 1);
    if (state.pendingJoker === uid) nextPending(state);
    return v;
  };
  E.removePiece = function (state, pid) {
    const S = state.shop;
    if (!S) return { ok: false, why: 'Only in the shop' };
    if (state.bag.length <= C.minBag) return { ok: false, why: 'Your bag needs at least ' + C.minBag + ' pieces' };
    if (state.money < S.removeCost) return { ok: false, why: 'Not enough cash' };
    const k = state.bag.findIndex(p => p.pid === pid);
    if (k < 0) return { ok: false, why: 'Pick a piece' };
    state.bag.splice(k, 1);
    state.money -= S.removeCost;
    S.removeCost++;
    return { ok: true };
  };
  E.nextRound = function (state) {
    state.pack = null;
    // Any joker still waiting for a tile goes on the first free one.
    for (const J of state.jokers) {
      if (J.cell != null) continue;
      const free = E.freeJokerCells(state);
      if (free.length) J.cell = free[0];
    }
    state.jokers = state.jokers.filter(J => J.cell != null);
    state.pendingJoker = null;
    state.shop = null;
    state.ri++;
    if (state.ri >= 3) { state.ri = 0; state.ante++; }
    state.phase = 'intro';
    state.introContract = pickContract(state);
    state.cash = null;
  };

  // A quick greedy player, used by the balance sim and the in-game "show me" hint.
  E.bestMove = function (state) {
    const rules = E.rules(state), g = E.geo(state.boardId);
    let best = null;
    state.tray.forEach((e, slot) => {
      if (!e) return;
      const rots = rules.rotate && e.piece.sp !== 'liquid' ? [0, 1, 2, 3] : [e.rot || 0];
      for (const rot of rots) {
        const saved = e.rot; e.rot = rot;
        for (let r = 0; r < g.H; r++) for (let c = 0; c < g.W; c++) {
          const chk = E.canPlace(state, slot, r, c, rules);
          if (!chk.ok) continue;
          const pv = E.preview(state, slot, r, c);
          const val = pv.total * 1.0 + boardQuality(state, g, chk.cells, pv.lineCells) + (pv.reach ? 1e9 : 0);
          if (!best || val > best.val) best = { slot, r, c, rot, val, total: pv.total };
        }
        e.rot = saved;
      }
    });
    return best;
  };
  function boardQuality(state, g, newCells, clearedCells) {
    const filled = new Set(); state.blocks.forEach((b, i) => { if (b) filled.add(i); });
    for (const i of newCells) filled.add(i);
    for (const i of clearedCells || []) filled.delete(i);
    let holes = 0, emptyN = 0;
    for (let i = 0; i < g.N; i++) {
      if (g.room[i] < 0 || g.solid[i] || filled.has(i)) continue;
      emptyN++;
      const [r, c] = rc(g, i); let nb = 0, tot = 0;
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const rr = r + dr, cc = c + dc; tot++;
        if (rr < 0 || rr >= g.H || cc < 0 || cc >= g.W) { nb++; continue; }
        const j = rr * g.W + cc;
        if (g.room[j] < 0 || g.solid[j] || filled.has(j)) nb++;
      }
      if (nb >= 3) holes++;
    }
    return emptyN * 2 - holes * 6;
  }
})(window.BL = window.BL || {});
