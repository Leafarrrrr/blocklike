// Headless balance sim: node tools/sim.js [runs] [board] [stake]
// Loads the same engine the browser uses and plays with a greedy bot.
const fs = require('fs'), path = require('path'), vm = require('vm');
globalThis.window = globalThis;
for (const f of ['util', 'data', 'jokers', 'bosses', 'engine']) {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), { filename: f + '.js' });
}
const BL = globalThis.BL, E = BL.engine;

const RUNS = +process.argv[2] || 20, BOARD = process.argv[3] || 'standard', STAKE = +process.argv[4] || 0;
const VERBOSE = process.argv.includes('-v');

function quick(state, g, rules, cells, lines) {
  // occupancy after placing, then count full lines + board shape (joker tiles don't take space)
  const occ = state.blocks.map(b => b ? 1 : 0);
  for (const i of cells) occ[i] = 1;
  let full = 0; const clearSet = new Set();
  for (const L of lines) {
    let ok = true, any = false;
    for (const i of L.cells) { if (g.solid[i]) continue; if (!occ[i]) { ok = false; break; } any = true; }
    if (ok && any) { full++; for (const i of L.cells) clearSet.add(i); }
  }
  for (const i of clearSet) occ[i] = 0;
  let empty = 0, holes = 0;
  for (let i = 0; i < g.N; i++) {
    if (g.room[i] < 0 || g.solid[i] || occ[i]) continue;
    empty++;
    const r = Math.floor(i / g.W), c = i % g.W; let nb = 0;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || rr >= g.H || cc < 0 || cc >= g.W) { nb++; continue; }
      const j = rr * g.W + cc; if (g.room[j] < 0 || g.solid[j] || occ[j]) nb++;
    }
    if (nb >= 3) holes++;
  }
  return full * 60 + empty * 2 - holes * 7;
}

function botMove(state) {
  const rules = E.rules(state), g = E.geo(state.boardId), lines = E.lines(state, rules);
  const cands = [];
  state.tray.forEach((e, slot) => {
    if (!e) return;
    const rots = rules.rotate && e.piece.sp !== 'liquid' ? [0, 1, 2, 3] : [e.rot || 0];
    for (const rot of rots) {
      e.rot = rot;
      for (let r = 0; r < g.H; r++) for (let c = 0; c < g.W; c++) {
        const chk = E.canPlace(state, slot, r, c, rules);
        if (chk.ok) cands.push({ slot, r, c, rot, h: quick(state, g, rules, chk.cells, lines) });
      }
    }
  });
  if (!cands.length) return null;
  cands.sort((a, b) => b.h - a.h);
  let best = null;
  for (const m of cands.slice(0, 6)) {
    state.tray[m.slot].rot = m.rot;
    const pv = E.preview(state, m.slot, m.r, m.c);
    const v = (pv.reach ? 1e9 : 0) + pv.total * 0.15 + m.h;
    if (!best || v > best.v) best = Object.assign({ v }, m);
  }
  state.tray[best.slot].rot = best.rot;
  return best;
}

function shop(state) {
  const S = state.shop;
  for (let pass = 0; pass < 3; pass++) {
    S.jokers.forEach((o, i) => {
      if (o.sold || state.money < o.cost || state.jokers.length >= BL.CONST.maxJokers) return;
      const res = E.buy(state, 'jokers', i);
      if (res.ok) placeCentre(state);
    });
  }
  // Packs: keep cash for interest; plans are the bot's favourite, then jokers, then the rest.
  const rank = { plan: 0, joker: 1, block: 2, workshop: 3 };
  S.packs.map((o, i) => ({ o, i })).sort((a, b) => rank[a.o.type] - rank[b.o.type]).forEach(({ o, i }) => {
    if (o.sold || state.money - o.cost < (o.type === 'plan' ? 5 : 8)) return;
    if (!E.openPack(state, i).ok) return;
    while (state.pack) {
      const k = state.pack.offers.findIndex(x => !E.packTakeBlocked(state, x));
      if (k < 0) { E.skipPack(state); break; }
      E.takeFromPack(state, k);
      while (state.pendingJoker) placeCentre(state);
    }
  });
}
function placeCentre(state) {
  const free = E.freeJokerCells(state);
  const g = E.geo(state.boardId);
  free.sort((a, b) => Math.abs(a % g.W - g.W / 2) + Math.abs(Math.floor(a / g.W) - g.H / 2) - (Math.abs(b % g.W - g.W / 2) + Math.abs(Math.floor(b / g.W) - g.H / 2)));
  E.placeJoker(state, state.pendingJoker, free[0]);
}

const results = [];
let crashes = 0;
const MEASURE = process.argv.includes('-m');
const potential = {};
function measure(state) {
  const sim = JSON.parse(JSON.stringify(state));
  sim.round.target = 1e18;
  let guard = 0;
  while (sim.phase === 'round' && guard++ < 500) {
    if (sim.round.locked) { if (sim.round.rerolls > 0) { E.reroll(sim); continue; } break; }
    const m = botMove(sim); if (!m) break;
    E.place(sim, m.slot, m.r, m.c);
  }
  const k = state.ante + '.' + state.ri;
  (potential[k] = potential[k] || []).push(sim.round.score / state.round.target);
}
for (let run = 0; run < RUNS; run++) {
  const state = E.newRun({ seed: 'SIM' + run, boardId: BOARD, stake: STAKE });
  const log = [];
  let guard = 0;
  try {
    while (guard++ < 20000) {
      if (state.phase === 'intro') { E.beginRound(state); if (MEASURE) measure(state); continue; }
      if (state.phase === 'round') {
        const R = state.round;
        if (R.locked) {
          if (R.rerolls > 0) { E.reroll(state); continue; }
          const k = state.items.findIndex(x => BL.LOCK_HELPERS.includes(x.id));
          if (k >= 0) { const it = state.items[k]; const tgt = it.id === 'flip' ? state.tray.findIndex(Boolean) : state.blocks.findIndex(Boolean); if (!E.useItem(state, k, tgt)) state.items.splice(k, 1); E.lockCheck(state); continue; }
          throw new Error('locked with no help but phase still round');
        }
        const m = botMove(state);
        if (!m) { if (R.rerolls > 0) { E.reroll(state); continue; } throw new Error('no move and not locked'); }
        const ev = E.place(state, m.slot, m.r, m.c);
        if (!ev) throw new Error('place returned null for a checked move');
        continue;
      }
      if (state.phase === 'cashout') {
        log.push({ ante: state.ante, ri: state.ri, score: state.round.score, target: state.round.target, trays: state.round.trayNum + '/' + state.round.trays });
        E.cashOut(state); E.leaveCashout(state); continue;
      }
      if (state.phase === 'shop') { shop(state); E.nextRound(state); continue; }
      if (state.phase === 'victory') break;
      if (state.phase === 'over') { log.push({ ante: state.ante, ri: state.ri, lost: state.over.reason, score: state.over.score, target: state.over.target }); break; }
    }
  } catch (err) {
    crashes++;
    console.log('CRASH run', run, err.stack);
  }
  results.push({ seed: state.seed, ante: state.ante, ri: state.ri, phase: state.phase, jokers: state.jokers.map(j => j.id), log, money: state.money, best: state.stats.best });
  if (VERBOSE) console.log(run, state.phase, 'ante', state.ante, 'ri', state.ri, state.jokers.map(j => j.id).join(','), JSON.stringify(log.slice(-1)));
}

const won = results.filter(r => r.phase === 'victory').length;
console.log(`\n${RUNS} runs on ${BOARD} stake ${STAKE}: won ${won}, crashes ${crashes}`);
const dist = {};
for (const r of results) { const k = r.phase === 'victory' ? 'WIN' : 'A' + r.ante + '.' + r.ri; dist[k] = (dist[k] || 0) + 1; }
console.log('ended at:', JSON.stringify(dist));
const byAnte = {};
for (const r of results) for (const l of r.log) {
  if (l.lost) continue;
  const k = l.ante + '.' + l.ri; (byAnte[k] = byAnte[k] || []).push(l.score / l.target);
}
console.log('score/target by round (median, n):');
for (const k of Object.keys(byAnte).sort((a, b) => parseFloat(a) - parseFloat(b))) {
  const a = byAnte[k].sort((x, y) => x - y);
  console.log('  ' + k + ': ' + a[Math.floor(a.length / 2)].toFixed(2) + '  n=' + a.length);
}
const reasons = {};
for (const r of results) for (const l of r.log) if (l.lost) reasons[l.lost] = (reasons[l.lost] || 0) + 1;
console.log('loss reasons:', JSON.stringify(reasons));
if (MEASURE) {
  console.log('potential (full round played out) / target: p25 median p75 n');
  for (const k of Object.keys(potential).sort((a, b) => parseFloat(a) - parseFloat(b))) {
    const a = potential[k].sort((x, y) => x - y), q = (p) => a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(2);
    console.log('  ' + k + ': ' + q(0.25) + '  ' + q(0.5) + '  ' + q(0.75) + '  n=' + a.length);
  }
}
