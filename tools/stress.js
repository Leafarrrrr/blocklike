// Stress test: every board, random jokers + special pieces + every boss, checking invariants after each action.
// node tools/stress.js [rounds]
const fs = require('fs'), path = require('path'), vm = require('vm');
globalThis.window = globalThis;
for (const f of ['util', 'data', 'jokers', 'bosses', 'engine']) {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), { filename: f + '.js' });
}
const BL = globalThis.BL, E = BL.engine;
const ROUNDS = +process.argv[2] || 200;
let errors = 0, placements = 0, clears = 0;
const evCount = {};

function invariants(state, where) {
  const g = E.geo(state.boardId);
  if (state.blocks.length !== g.N) throw new Error(where + ': blocks length ' + state.blocks.length);
  const jc = new Set();
  for (const J of state.jokers) if (J.cell != null) {
    if (jc.has(J.cell)) throw new Error(where + ': two jokers in one cell');
    jc.add(J.cell);
    if (g.room[J.cell] < 0 || g.solid[J.cell]) throw new Error(where + ': joker on void/solid');
  }
  state.blocks.forEach((b, i) => {
    if (!b) return;
    if (g.room[i] < 0) throw new Error(where + ': block in void ' + i);
    if (g.solid[i]) throw new Error(where + ': block on solid ' + i);
  });
  if (!isFinite(state.money)) throw new Error(where + ': money NaN');
  if (state.round && !isFinite(state.round.score)) throw new Error(where + ': score NaN');
}

for (let k = 0; k < ROUNDS; k++) {
  const boardId = BL.BOARD_ORDER[k % BL.BOARD_ORDER.length];
  const st = E.newRun({ seed: 'ST' + k, boardId });
  // random ante/round and boss
  st.ante = 1 + (k % 8); st.ri = k % 3;
  const bossId = BL.BOSS_IDS[k % BL.BOSS_IDS.length];
  st.bosses[st.ante - 1] = bossId; st.ri = 2;
  // fill the bag with specials and finishes
  for (const sp of BL.SPECIAL_ORDER) st.bag.push({ pid: st.nextPid++, shape: BL.SPECIALS[sp].shapes[0], color: k % 5, fin: null, sp });
  st.bag.forEach((p, i) => { if (i % 4 === 0) p.fin = BL.FINISH_ORDER[i % 5]; });
  // up to 5 random jokers at random free cells
  const ids = BL.shuffle(st, BL.JOKER_IDS.slice()).slice(0, 5);
  for (const id of ids) {
    const free = E.freeJokerCells(st);
    const J = { uid: st.nextUid++, id, cell: null, data: BL.clone(BL.JOKERS[id].data || {}) };
    st.jokers.push(J); E.placeJoker(st, J.uid, BL.pick(st, free));
  }
  st.items = [{ id: BL.ITEM_ORDER[k % 8] }, { id: BL.ITEM_ORDER[(k + 3) % 8] }];
  try {
    for (const ev of E.beginRound(st)) evCount[ev.t] = (evCount[ev.t] || 0) + 1;
    st.round.target = 1e15;
    invariants(st, 'begin');
    let guard = 0;
    while (st.phase === 'round' && guard++ < 300) {
      const R = st.round;
      if (R.locked) {
        if (R.rerolls > 0) { E.reroll(st); continue; }
        const idx = st.items.findIndex(x => BL.LOCK_HELPERS.includes(x.id));
        if (idx < 0) throw new Error('locked without helpers');
        const it = st.items[idx];
        const tgt = it.id === 'flip' ? st.tray.findIndex(Boolean) : st.blocks.findIndex(Boolean);
        const ev = E.useItem(st, idx, tgt);
        if (!ev) { st.items.splice(idx, 1); E.lockCheck(st); }
        invariants(st, 'item ' + it.id);
        continue;
      }
      // occasionally use an item or rotate
      if (st.items.length && Math.random() < 0.05) {
        const it = st.items[0];
        const tgt = it.id === 'flip' ? st.tray.findIndex(Boolean) : st.blocks.findIndex(Boolean);
        E.useItem(st, 0, tgt); invariants(st, 'use ' + it.id); continue;
      }
      if (Math.random() < 0.1) E.rotate(st, st.tray.findIndex(Boolean));
      const moves = [];
      const g = E.geo(st.boardId);
      const rotOK = E.rules(st).rotate;
      for (let turn = 0; turn < (rotOK ? 4 : 1) && !moves.length; turn++) {
        if (turn) st.tray.forEach((e, s) => { if (e) E.rotate(st, s); });
        st.tray.forEach((e, s) => { if (!e) return; for (let r = 0; r < g.H; r++) for (let c = 0; c < g.W; c++) if (E.canPlace(st, s, r, c).ok) moves.push([s, r, c]); });
      }
      if (!moves.length) throw new Error('no moves but not locked (phase ' + st.phase + ')');
      const m = moves[Math.floor(Math.random() * moves.length)];
      const pv = E.preview(st, m[0], m[1], m[2]);
      const before = st.round.score;
      const ev = E.place(st, m[0], m[1], m[2]);
      if (!ev) throw new Error('place failed');
      placements++;
      for (const x of ev) { evCount[x.t] = (evCount[x.t] || 0) + 1; if (x.t === 'clear') clears++; }
      // preview should match the first placement's clears when nothing random was involved
      const gained = ev.filter(x => x.t === 'clear').reduce((s, x) => s + x.total, 0);
      if (pv.total && gained === 0) throw new Error('preview said ' + pv.total + ' but nothing cleared');
      invariants(st, 'place');
    }
    // the shop: open every pack, take random cards, place the jokers, then move on
    st.phase = 'shop'; st.money = 60; st.round = st.round || null;
    if (k % 3 === 0) st.jokers = st.jokers.slice(0, 2);
    E.genShop(st);
    for (let pi = 0; pi < st.shop.packs.length; pi++) {
      const o = st.shop.packs[pi];
      const r = E.openPack(st, pi);
      if (!r.ok) { if (!E.packBlocked(st, o) && st.money >= o.cost && !st.pendingJoker) throw new Error('openPack refused: ' + r.why); continue; }
      evCount['pack:' + o.type] = (evCount['pack:' + o.type] || 0) + 1;
      if (st.pack.offers.length < 1) throw new Error('empty pack ' + o.type);
      let guard2 = 0;
      while (st.pack && guard2++ < 10) {
        const k = st.pack.offers.findIndex(x => !E.packTakeBlocked(st, x));
        if (k < 0 || Math.random() < 0.15) { E.skipPack(st); break; }
        const before = { bag: st.bag.length, jok: st.jokers.length, items: st.items.length };
        const t = E.takeFromPack(st, k);
        if (!t.ok) throw new Error('take failed: ' + t.why);
        if (t.offer.kind === 'piece' && st.bag.length !== before.bag + 1) throw new Error('piece not added');
        if (t.offer.kind === 'joker' && (st.jokers.length !== before.jok + 1 || !st.pendingJoker)) throw new Error('joker not pending');
        if (st.items.length > BL.CONST.maxItems) throw new Error('too many items');
      }
      while (st.pendingJoker) {
        const free = E.freeJokerCells(st);
        if (!E.placeJoker(st, st.pendingJoker, BL.pick(st, free))) throw new Error('could not place pending joker');
      }
      invariants(st, 'pack ' + o.type);
    }
    if (st.jokers.length > BL.CONST.maxJokers) throw new Error('too many jokers: ' + st.jokers.length);
    E.rerollShop(st);
    E.nextRound(st);
    if (st.jokers.some(J => J.cell == null)) throw new Error('unplaced joker after nextRound');
    invariants(st, 'next');
  } catch (err) {
    errors++;
    console.log('ERR round', k, boardId, bossId, st.jokers.map(j => j.id).join(','), '\n ', err.stack.split('\n').slice(0, 3).join('\n  '));
    if (errors > 8) break;
  }
}
console.log(`\nstress: ${ROUNDS} rounds, ${placements} placements, ${clears} clears, errors ${errors}`);
console.log('events:', JSON.stringify(evCount));
