/* Blocklike - UI core: rendering, layout, drag and drop, keyboard, tooltips. (Flow, animation and modals: ui-flow.js) */
(function (BL) {
  'use strict';
  const E = BL.engine, FX = BL.fx, SFX = BL.sfx, C = BL.CONST;
  const UI = BL.ui = {};

  // ---------------------------------------------------------------- shared state
  UI.S = null;            // current run
  UI.P = null;            // profile
  UI.busy = false;        // an animation is playing
  UI.view = { clearName: '', clearSub: '', chips: 0, mult: 0, lastTotal: '' };
  let carry = null, armed = null, moving = null, kbAnchor = null;
  let cellEls = [], builtFor = null, cellPx = 64;
  UI.lastPlaceCells = [];

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  UI.$ = $; UI.$$ = $$;
  const esc = (s) => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  UI.esc = esc;
  const fmt = BL.fmt, fmtM = BL.fmtMult;
  const geo = () => E.geo(UI.S.boardId);
  UI.cellEls = () => cellEls;
  UI.cellPx = () => cellPx;

  // particle colours (match the block faces in style.css)
  UI.PCOL = ['#e8433d', '#f7bd0b', '#22c434', '#3562ee', '#9452e3'];
  UI.colorOf = (c) => c >= 0 ? UI.PCOL[c] : '#5f8f3e';
  UI.GOLD = '#ffc41c';

  // extra glyphs for special blocks
  Object.assign(BL.ICONS, {
    anchor: '<circle cx="12" cy="5" r="2.2"/><path d="M12 7.2V21M7.5 11h9M4.5 14.5c0 3.6 3.4 6.5 7.5 6.5s7.5-2.9 7.5-6.5"/>',
    sprout: '<path d="M12 21v-8M12 13c0-3.5-2.5-6-6.5-6 0 3.5 2.5 6 6.5 6zM12 15c0-3.3 2.2-5.6 5.8-5.6 0 3.3-2.2 5.6-5.8 5.6z"/>',
    leaf: '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14zM5 19l7-7"/>',
    clover: '<circle cx="9" cy="9" r="3.2" fill="currentColor"/><circle cx="15" cy="9" r="3.2" fill="currentColor"/><circle cx="9" cy="15" r="3.2" fill="currentColor"/><circle cx="15" cy="15" r="3.2" fill="currentColor"/>',
  });

  // ---------------------------------------------------------------- names and text
  const SHAPE_NAMES = { p1: 'Single', i2: 'Domino', i3: 'Bar of 3', i4: 'Bar of 4', i5: 'Bar of 5', o2: 'Square', o3: 'Big Square', r2: 'Slab', v3: 'Corner', l4: 'L', v5: 'Big Corner', t4: 'T', s4: 'S' };
  UI.shapeName = (sh) => sh[0] === 'r' ? 'Slab' : (SHAPE_NAMES[sh.slice(0, 2)] || sh);
  UI.pieceName = function (p) {
    if (p.temp) return 'Pebble';
    if (p.sp === 'ghost' || p.sp === 'mirror') return BL.SPECIALS[p.sp].name + ' ' + UI.shapeName(p.shape);
    if (p.sp) return BL.SPECIALS[p.sp].name;
    return (p.fin ? BL.FINISHES[p.fin].name + ' ' : '') + UI.shapeName(p.shape);
  };
  UI.pieceDesc = function (p) {
    const out = [];
    if (p.sp) out.push(BL.SPECIALS[p.sp].desc);
    if (p.fin) out.push(BL.FINISHES[p.fin].name + ': ' + BL.FINISHES[p.fin].desc);
    return out.join(' ');
  };
  UI.jokerValue = (J) => { const D = BL.JOKERS[J.id]; return D.value ? D.value(J) : ''; };
  // Joker artwork: an art style can set UI.jokerArt(id) to return its own picture; the default is the icon.
  UI.jokerArt = null;
  UI.jokerPic = (id) => (UI.jokerArt && UI.jokerArt(id)) || BL.icon(BL.JOKERS[id].icon);
  const ruleWord = { line: 'Line', near: 'Neighbours', always: 'Every clear', passive: 'Always on' };
  UI.ruleWord = ruleWord;

  // ---------------------------------------------------------------- HTML builders
  function blockHTML(b) {
    const cls = ['block', b.c >= 0 ? 'k' + b.c : 'kv'];
    if (b.f) cls.push('f-' + b.f);
    if (b.s) cls.push('s-' + b.s);
    let inner = '<i class="sym"></i>';
    if (b.s === 'bomb') inner += BL.icon('bomb', 'gl');
    else if (b.s === 'anchor') inner += BL.icon('anchor', 'gl');
    else if (b.s === 'seed') inner += BL.icon('sprout', 'gl');
    else if (b.s === 'vine') inner += BL.icon('leaf', 'gl');
    if (b.f === 'gold') inner += '<b class="fin">$</b>';
    else if (b.f === 'spark') inner += '<b class="fin">+</b>';
    else if (b.f === 'stone') inner += '<b class="fin">20</b>';
    else if (b.f === 'lucky') inner += '<b class="fin">' + BL.icon('clover') + '</b>';
    return `<div class="${cls.join(' ')}">${inner}</div>`;
  }
  UI.blockHTML = blockHTML;
  function specialOnBlock(p) { return (p.sp === 'bomb' || p.sp === 'anchor' || p.sp === 'seed') ? p.sp : null; }
  UI.pieceEl = function (p, rot, flip, mode) {
    const cells = p.sp === 'liquid' ? [[0, 0]] : E.transform(BL.SHAPES[p.shape], rot, flip);
    let w = 0, h = 0;
    for (const [r, c] of cells) { if (c + 1 > w) w = c + 1; if (r + 1 > h) h = r + 1; }
    const el = document.createElement('div');
    el.className = 'piece ' + mode + (p.sp ? ' sp-' + p.sp : '');
    el.style.setProperty('--pw', w); el.style.setProperty('--ph', h);
    const bh = blockHTML({ c: p.color, f: p.fin, s: specialOnBlock(p) });
    for (const [r, c] of cells) {
      const d = document.createElement('div');
      d.className = 'pc'; d.style.gridRow = r + 1; d.style.gridColumn = c + 1;
      d.innerHTML = bh;
      el.appendChild(d);
    }
    return el;
  };
  UI.tokenHTML = function (J, ord, sleep) {
    const D = BL.JOKERS[J.id];
    return `<div class="token r${D.rarity}${sleep ? ' sleep' : ''}${moving && moving.uid === J.uid ? ' sel' : ''}" data-uid="${J.uid}" data-j="${J.id}" data-tip="joker:${J.uid}"><span class="ord">${ord}</span>${UI.jokerPic(J.id)}</div>`;
  };

  // ---------------------------------------------------------------- layout
  // Two layouts: the 3-column PC layout on wide screens, and a single phone column everywhere else.
  UI.mobile = false;
  UI.applyLayout = function () {
    const m = innerWidth < 1180 || innerHeight < 540;
    const changed = m !== UI.mobile;
    UI.mobile = m;
    document.documentElement.classList.toggle('mobile', m);
    document.documentElement.classList.toggle('touch', matchMedia('(pointer: coarse)').matches);
    return changed;
  };
  UI.fitBoard = function () {
    if (!UI.S) return;
    if (UI.mobile) { fitMobile(); return; }
    const g = geo();
    const vw = innerWidth, vh = innerHeight;
    const wide = vw > 1180;
    const shop = UI.S.phase === 'shop';
    const side = wide ? (290 + (shop ? 520 : 330) + 26 * 2 + 48) : 40;
    const availW = Math.min(vw - side, 820) - 26;
    const below = shop ? 40 : 236;
    const availH = wide ? vh - 64 - 44 - below - 26 : 9999;
    cellPx = Math.floor(Math.max(30, Math.min(92, availW / g.W, availH / g.H)));
    document.documentElement.style.setProperty('--cell', cellPx + 'px');
    document.documentElement.style.setProperty('--mini', Math.round(Math.max(18, Math.min(30, cellPx * 0.42))) + 'px');
  };
  // Phone: the board takes whatever height is left once everything else in the column is laid out.
  function fitMobile() {
    const g = geo(), stage = $('#shake');
    if (!stage || !stage.clientWidth) return;
    const cs = getComputedStyle(stage);
    const innerW = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const W = Math.min(innerW, 680);
    const chrome = 12;
    const short = innerHeight <= 640;
    const slotW = Math.max(56, (W - 50 - 6 - 2 * 4) / 3);
    const slotH = slotW * (short ? 0.8 : 0.86);
    // Size tray pieces so a 5-long bar fits across a slot; a rare upright 5-bar may poke out a little (there are no slot boxes).
    document.documentElement.style.setProperty('--mini', Math.round(BL.clamp(Math.min(slotW / 5.05, slotH / 4.6), 10, 26)) + 'px');
    let cell = Math.floor((W - chrome) / g.W);
    if (UI.S.phase === 'shop') cell = Math.min(cell, 46);
    else {
      const H = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const gap = parseFloat(cs.rowGap) || 0;
      let used = 0, n = 0;
      for (const el of stage.querySelectorAll(':scope > * > *')) {
        if (el.id === 'board-wrap') continue;
        const h = el.offsetHeight;
        if (!h) continue;
        used += h; n++;
      }
      cell = Math.min(cell, Math.floor((H - used - gap * n - chrome) / g.H));
    }
    cellPx = Math.max(24, Math.min(76, cell));
    document.documentElement.style.setProperty('--cell', cellPx + 'px');
  }
  function onResize() {
    const changed = UI.applyLayout();
    if (!UI.S || !$('#scr-game').classList.contains('on')) return;
    if (changed) { endCarry(); UI.renderAll(); } else UI.fitBoard();
  }
  addEventListener('resize', onResize);
  addEventListener('orientationchange', () => setTimeout(onResize, 250));
  if (window.visualViewport) visualViewport.addEventListener('resize', onResize);

  function buildBoard() {
    const g = geo();
    if (builtFor === UI.S.boardId && cellEls.length === g.N && cellEls[0] && cellEls[0].isConnected) return;
    const board = $('#board');
    board.innerHTML = '';
    board.style.setProperty('--bw', g.W); board.style.setProperty('--bh', g.H);
    cellEls = [];
    for (let i = 0; i < g.N; i++) {
      const d = document.createElement('div');
      d.className = 'cell'; d.dataset.i = i;
      if (g.room[i] < 0) d.classList.add('void');
      if (g.solid[i]) d.classList.add('solid');
      if (g.boxes) { const r = Math.floor(i / g.W), c = i % g.W; if ((Math.floor(r / 3) + Math.floor(c / 3)) % 2 === 1) d.classList.add('alt'); }
      board.appendChild(d);
      cellEls.push(d);
    }
    builtFor = UI.S.boardId;
  }

  // ---------------------------------------------------------------- render
  UI.renderAll = function () {
    const S = UI.S; if (!S) return;
    $('#scr-game').dataset.phase = S.phase;
    if (!UI.mobile) UI.fitBoard();
    buildBoard();
    UI.renderTop();
    UI.renderBoard();
    UI.renderLeft();
    UI.renderRight();
    UI.renderTray();
    UI.renderIntro();
    $('#tray-row').hidden = S.phase !== 'round';
    if (S.phase === 'round' && S.round.locked) UI.showLockBanner(); else UI.hideBanner('lock');
    if (UI.mobile) UI.fitBoard();
    // a tooltip whose element was just re-rendered away would otherwise hang around (touch has no pointerout)
    const t = tip(); if (t && t._for && !t._for.isConnected) UI.hideTip();
  };

  UI.renderTop = function () {
    const S = UI.S;
    const track = $('#track');
    let from = 1, to = C.antes;
    if (S.ante > C.antes) { from = S.ante - 5; to = S.ante + 2; }
    let html = '';
    for (let a = from; a <= to; a++) {
      let pips = '';
      for (let ri = 0; ri < 3; ri++) {
        const done = a < S.ante || (a === S.ante && (ri < S.ri || (ri === S.ri && (S.phase === 'cashout' || S.phase === 'shop' || S.phase === 'victory'))));
        const now = a === S.ante && ri === S.ri && !done;
        const cls = 'pip' + (ri === 2 ? ' boss' : '') + (done ? ' done' : '') + (now ? ' now' : '');
        pips += ri === 2 ? `<i class="${cls}" data-tip="boss:${E.bossFor(S, a)}">${BL.icon('skull')}</i>` : `<i class="${cls}"></i>`;
      }
      html += `<li class="${a === S.ante ? 'now' : ''}"><span class="an">${a}</span>${pips}</li>`;
    }
    track.innerHTML = html;
    $('#money').textContent = '$' + S.money;
  };

  UI.renderBoard = function (blocks, jokers) {
    const S = UI.S; if (!cellEls.length) return;
    blocks = blocks || S.blocks;
    const g = geo();
    const rules = S.phase === 'round' ? E.rules(S) : {};
    const jpos = new Map();
    for (const J of S.jokers) if (J.cell != null) jpos.set(J.uid, J.cell);
    if (jokers) for (const j of jokers) jpos.set(j.uid, j.cell);
    const byCell = new Map();
    for (const J of S.jokers) { const c = jpos.get(J.uid); if (c != null) byCell.set(c, J); }
    const order = [...byCell.keys()].sort((a, b) => a - b);
    const ordOf = new Map(order.map((c, k) => [c, k + 1]));
    const freeTarget = (S.phase === 'shop' || S.phase === 'intro') && (S.pendingJoker || moving);
    for (let i = 0; i < g.N; i++) {
      const el = cellEls[i];
      if (g.room[i] < 0) continue;
      el.classList.toggle('off', S.phase === 'round' && !E.isActiveCell(S, i, rules));
      el.classList.toggle('jtarget', !!freeTarget && !g.solid[i] && !byCell.has(i));
      el.classList.toggle('itarget', !!armed && armed.target !== 'tray' && (armed.target === 'cell' || !!blocks[i]));
      const J = byCell.get(i);
      // A joker is a floor tile: the block (if any) sits on it and the joker shows as a badge on top.
      let html = blocks[i] ? blockHTML(blocks[i]) : '';
      if (J) {
        const Jtmp = Object.assign({}, J, { cell: i });
        const sleep = S.phase === 'round' && !E.jokerActive(S, Jtmp, rules);
        html += UI.tokenHTML(J, ordOf.get(i), sleep);
      }
      el.classList.toggle('jt', !!J);
      if (J) el.dataset.r = BL.JOKERS[J.id].rarity; else delete el.dataset.r;
      if (el._h !== html) { el.innerHTML = html; el._h = html; }
    }
  };
  UI.tokenEl = (uid) => $(`#board .token[data-uid="${uid}"]`);
  UI.popToken = function (cell) { const t = cellEls[cell] && cellEls[cell].querySelector('.token'); if (t) FX.pop(t, 'new', 520); };

  UI.renderLeft = function () {
    const S = UI.S, el = $('#left');
    if (S.phase === 'shop') {
      el.innerHTML = UI.nextRoundHTML() + UI.jokerPanelHTML(true) + UI.itemsPanelHTML(false) + UI.runInfoHTML();
      UI.bindJokerRows(el);
      return;
    }
    el.innerHTML = UI.roundCardHTML() + UI.runInfoHTML();
  };
  UI.runInfoHTML = function () {
    const S = UI.S;
    return `<div class="run-info"><span>Board <b>${BL.BOARDS[S.boardId].name}</b></span><span>Stake <b>${BL.STAKES[S.stake].name}</b></span><span>Seed <b>${S.seed}</b></span>${S.endless ? '<span><b>Endless</b></span>' : ''}</div>`;
  };
  UI.roundCardHTML = function () {
    const S = UI.S, R = S.round;
    const live = R && (S.phase === 'round' || S.phase === 'cashout' || S.phase === 'over' || S.phase === 'victory');
    const ri = live ? R.kind : S.ri;
    const boss = ri === 2 ? E.bossFor(S, S.ante) : null;
    const target = live ? R.target : E.target(S, S.ante, ri);
    const score = live ? R.score : 0;
    const pct = Math.min(100, score / target * 100);
    const B = boss ? BL.BOSSES[boss] : null;
    let trays = '', stats = '';
    if (live) {
      for (let k = 1; k <= R.trays; k++) trays += `<i class="${k < R.trayNum ? 'used' : ''}"></i>`;
      const left = R.trays - R.trayNum + 1;
      stats = `<div class="rc-stats">
        <div class="stat"><span>Trays left</span><b>${left}</b><div class="trays-pips">${trays}</div></div>
        <div class="stat"><span>Rerolls</span><b>${R.rerolls}</b></div>
      </div>
      <div class="combo" id="combo">${R.combo >= 2 && !E.rules(S).nocombo ? 'Combo ×' + R.combo : ''}</div>`;
    }
    const ct = live ? R.contract : { id: S.introContract, done: false };
    const CT = ct && BL.CONTRACTS[ct.id];
    if (UI.mobile) {
      const left = live ? R.trays - R.trayNum + 1 : 0;
      const combo = live && R.combo >= 2 && !E.rules(S).nocombo ? 'Combo ×' + R.combo : '';
      // On a phone the boss shows as a chip in the top line; its rule sits in the chips x mult strip until the first clear.
      return `<div class="round-card mob">
        <div class="mr1">${B ? `<span class="mboss" data-tip="boss:${boss}">${BL.icon(B.icon)}<span>${B.name}</span></span>` : `<span class="rc-kind">${BL.ROUND_NAMES[ri]}</span>`}
          ${CT ? `<button class="mcontract${ct.done ? ' done' : ''}" data-tip="contract" aria-label="Side goal: ${esc(CT.desc)}, $${CT.reward}">${BL.icon(ct.done ? 'check' : 'plan')}$${CT.reward}</button>` : ''}
          ${live ? `<span class="mtrays"><span class="trays-pips">${trays}</span><b>${left}</b>${left === 1 ? 'tray' : 'trays'}</span>` : ''}</div>
        <div class="mr2"><span class="score-big" id="score-big">${fmt(score)}</span><span class="mtarget">/ <b>${fmt(target)}</b></span>
          <span class="combo" id="combo">${combo}</span></div>
        <div class="bar${score >= target ? ' fire' : ''}" id="score-bar"><i style="width:${pct}%"></i></div>
      </div>`;
    }
    return `<div class="panel round-card">
      <div class="rc-top"><span class="rc-kind">${BL.ROUND_NAMES[ri]}</span><span class="rc-ante">Ante ${S.ante}</span></div>
      ${B ? `<div class="boss-line" data-tip="boss:${boss}">${BL.icon(B.icon)}<div><b>${B.name}</b><span>${B.desc}</span></div></div>` : ''}
      <div class="target-row"><span>Target</span><b>${fmt(target)}</b></div>
      <div class="score-big" id="score-big">${fmt(score)}</div>
      <div class="bar${score >= target ? ' fire' : ''}" id="score-bar"><i style="width:${pct}%"></i></div>
      ${stats}
      ${CT ? `<div class="contract${ct.done ? ' done' : ''}" data-tip="contract">${BL.icon(ct.done ? 'check' : 'plan')}<p>${CT.desc}</p><b>$${CT.reward}</b></div>` : ''}
    </div>`;
  };
  UI.updateScoreBar = function (score) {
    const R = UI.S.round; if (!R) return;
    const bar = $('#score-bar'); if (!bar) return;
    bar.querySelector('i').style.width = Math.min(100, score / R.target * 100) + '%';
    bar.classList.toggle('fire', score >= R.target);
  };

  UI.jokerRowsHTML = function (sell) {
    const S = UI.S;
    const rules = S.phase === 'round' ? E.rules(S) : {};
    const js = S.jokers.slice().sort((a, b) => (a.cell == null ? 1e9 : a.cell) - (b.cell == null ? 1e9 : b.cell));
    if (!js.length) return '<p class="empty-note">No jokers yet. Buy them in the shop and place them on the board.</p>';
    let k = 0;
    return js.map(J => {
      const D = BL.JOKERS[J.id];
      const ord = J.cell == null ? '' : ++k;
      const sleep = S.phase === 'round' && J.cell != null && !E.jokerActive(S, J, rules);
      const v = UI.jokerValue(J);
      return `<div class="jrow r${D.rarity}${sleep ? ' sleep' : ''}${J.cell == null ? ' pending' : ''}" data-uid="${J.uid}" data-tip="joker:${J.uid}">
        <div class="jt">${UI.jokerPic(J.id)}${ord ? `<i>${ord}</i>` : ''}</div>
        <div><div class="jn">${D.name}</div>${sell ? '' : `<div class="jd">${D.desc}</div>`}${v ? `<div class="jv">${v}</div>` : ''}</div>
        ${sell ? `<button class="btn small sell" data-sell="${J.uid}">Sell $${E.sellValue(J)}</button>` : ''}
      </div>`;
    }).join('');
  };
  UI.jokerPanelHTML = function (sell) {
    const S = UI.S;
    const tipText = UI.mobile ? 'Tap a joker on the board to see what it does' : 'Hover a joker for what it does';
    return `<div class="panel panel-jokers"><h3 class="panel-h">Jokers <span>${S.jokers.length}/${C.maxJokers}</span></h3><div class="jlist">${UI.jokerRowsHTML(sell)}</div>
      <p class="hint">${sell ? tipText + '. ' + (UI.mobile ? 'Tap' : 'Click') + ' one on the board to move it.' : 'They fire in reading order: left to right, top to bottom.'}</p></div>`;
  };
  UI.itemsPanelHTML = function (usable) {
    const S = UI.S;
    let html = '';
    for (let k = 0; k < C.maxItems; k++) {
      const it = S.items[k];
      if (!it) { html += '<div class="item slot-empty">Empty item slot</div>'; continue; }
      const D = BL.ITEMS[it.id];
      html += `<button class="item${armed && armed.idx === k ? ' armed' : ''}" data-item="${k}" data-tip="item:${k}" ${usable ? '' : 'tabindex="-1"'}>${BL.icon(it.id)}<b>${D.name}</b></button>`;
    }
    return `<div class="panel panel-items${S.items.length ? '' : ' empty'}"><h3 class="panel-h">Items <span>${S.items.length}/${C.maxItems}</span></h3><div class="items">${html}</div></div>`;
  };
  UI.bindJokerRows = function (root) {
    $$('.jrow', root).forEach(row => {
      row.addEventListener('pointerenter', () => { const t = UI.tokenEl(row.dataset.uid); if (t) t.classList.add('sel'); });
      row.addEventListener('pointerleave', () => { const t = UI.tokenEl(row.dataset.uid); if (t && !(moving && moving.uid === +row.dataset.uid)) t.classList.remove('sel'); });
    });
    $$('[data-sell]', root).forEach(b => b.addEventListener('click', () => UI.sell(+b.dataset.sell)));
  };

  UI.renderRight = function () {
    const S = UI.S, el = $('#right');
    if (S.phase === 'shop') { UI.renderShop(el); return; }
    const v = UI.view;
    const bossId = UI.mobile && S.phase === 'round' && S.round && S.round.boss;
    const idle = bossId ? `<span class="cn-empty boss">${esc(BL.BOSSES[bossId].desc)}</span>` : '<span class="cn-empty">Fill a row or column</span>';
    el.innerHTML = `<div class="panel scorebox">
        <div class="clear-name" id="clear-name">${v.clearName ? esc(v.clearName) : idle}${v.clearSub ? `<small>${esc(v.clearSub)}</small>` : ''}</div>
        <div class="cm"><div class="chips" id="chips">${fmt(v.chips)}</div><div class="times">×</div><div class="mult" id="mult">${fmtM(v.mult)}</div></div>
        <div class="last-total" id="last-total">${esc(v.lastTotal)}</div>
      </div>` + UI.jokerPanelHTML(false) + UI.itemsPanelHTML(S.phase === 'round');
    UI.bindJokerRows(el);
    $$('[data-item]', el).forEach(b => b.addEventListener('click', () => UI.onItem(+b.dataset.item)));
  };

  UI.renderTray = function (animate) {
    const S = UI.S;
    const tray = $('#tray');
    tray.innerHTML = '';
    if (S.phase !== 'round') return;
    const rules = E.rules(S);
    const n = Math.max(C.traySize, S.tray.length);
    for (let s = 0; s < n; s++) {
      const e = S.tray[s];
      const slot = document.createElement('div');
      slot.className = 'slot' + (e ? ' has' : '') + (animate && e ? ' in' : '');
      slot.dataset.slot = s;
      if (e) {
        slot.appendChild(UI.pieceEl(e.piece, e.rot, e.flip, 'pt'));
        slot.dataset.tip = 'tray:' + s;
        slot.insertAdjacentHTML('beforeend', `<span class="key">${s + 1}</span>`);
        if (e.piece.sp) slot.insertAdjacentHTML('beforeend', `<span class="sp-tag">${BL.SPECIALS[e.piece.sp].name}</span>`);
        if (!E.fitsAnywhere(S, e, rules) && !(rules.rotate && [1, 2, 3].some(k => E.fitsAnywhere(S, { piece: e.piece, rot: ((e.rot || 0) + k) % 4, flip: e.flip }, rules)))) slot.classList.add('nofit');
        if (carry && carry.slot === s) slot.classList.add(carry.sticky && carry.touch ? 'pick' : 'lifted');
        if (animate) slot.style.setProperty('animation-delay', (s * 60) + 'ms');
      }
      tray.appendChild(slot);
    }
    const rr = $('#btn-reroll');
    rr.disabled = S.round.rerolls <= 0 || UI.busy;
    $('#rerolls').textContent = S.round.rerolls;
    $('#btn-turn').hidden = !rules.rotate;
    const nt = $('#next-tray');
    if (rules.crystal && S.nextTray.length) {
      nt.hidden = false;
      nt.innerHTML = '<span>Next tray</span>' + S.nextTray.map(e => `<div class="nt">${UI.pieceEl(e.piece, e.rot, e.flip, 'mini').outerHTML}</div>`).join('');
    } else nt.hidden = true;
  };
  const slotEl = (s) => $(`#tray .slot[data-slot="${s}"]`);

  // ---------------------------------------------------------------- placement preview badge and banners
  function showBadge(pv, cells) {
    const b = $('#pv-badge');
    let minR = 1e9, minC = 1e9, maxC = -1;
    const g = geo();
    for (const i of cells) { const r = Math.floor(i / g.W), c = i % g.W; if (r < minR) minR = r; if (c < minC) minC = c; if (c > maxC) maxC = c; }
    const first = cellEls[0];
    const wrap = $('#board-wrap').getBoundingClientRect(), o = first.getBoundingClientRect();
    b.innerHTML = `<b>+${fmt(pv.total)}</b> ${esc(BL.CLEARS[pv.type] ? BL.CLEARS[pv.type].name : '')}${pv.clears > 1 ? ' +' + (pv.clears - 1) : ''}${pv.flush ? ' · One colour' : ''}${pv.money ? ` <b>${pv.money > 0 ? '+' : '-'}$${Math.abs(pv.money)}</b>` : ''}${pv.reach ? ` · <b>${UI.mobile ? 'Beats it!' : 'Beats the target'}</b>` : ''}`;
    b.classList.toggle('win', !!pv.reach);
    b.hidden = false;
    // keep the badge inside the board, even when the piece sits at an edge
    const half = b.offsetWidth / 2 + 4;
    const x = o.left - wrap.left + (minC + maxC + 1) / 2 * cellPx;
    b.style.left = Math.max(half, Math.min(wrap.width - half, x)) + 'px';
    b.style.top = Math.max(b.offsetHeight + 2, o.top - wrap.top + minR * cellPx - 6) + 'px';
  }
  function hideBadge() { $('#pv-badge').hidden = true; }

  UI.banner = function (text, small, ms) {
    const b = $('#board-banner');
    b.className = 'board-banner';
    b.innerHTML = esc(text) + (small ? `<small>${esc(small)}</small>` : '');
    b.hidden = false; void b.offsetWidth; b.classList.add('show');
    clearTimeout(b._t);
    b._t = setTimeout(() => { b.hidden = true; }, FX.dur(ms || 950));
  };
  UI.showLockBanner = function () {
    const S = UI.S, R = S.round;
    const b = $('#board-banner');
    const helpers = S.items.filter(x => BL.LOCK_HELPERS.includes(x.id)).map(x => BL.ITEMS[x.id].name);
    let how = [];
    if (R.rerolls > 0) how.push('reroll');
    if (helpers.length) how.push('use ' + helpers.join(' or '));
    b.className = 'board-banner lock';
    b.innerHTML = 'No room!<small>Nothing in your tray fits. ' + (how.length ? 'You can ' + how.join(', or ') + '.' : '') + '</small>';
    b.hidden = false;
  };
  UI.hideBanner = function (kind) { const b = $('#board-banner'); if (!kind || b.classList.contains(kind)) b.hidden = true; };

  UI.toast = function (text, cls, ms) {
    const t = document.createElement('div');
    t.className = 'toast ' + (cls || '');
    t.textContent = text;
    $('#toasts').appendChild(t);
    setTimeout(() => { t.style.transition = 'opacity .25s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 260); }, ms || 2400);
  };
  UI.hint = function (text) { const h = $('#hint'); if (!text) { h.hidden = true; return; } h.textContent = text; h.hidden = false; };

  // ---------------------------------------------------------------- carrying a piece (drag, click-to-carry, keyboard)
  function origin() { const r = cellEls[0].getBoundingClientRect(); return { x: r.left, y: r.top }; }
  function startCarry(slot, ev, viaKey) {
    const S = UI.S, e = S.tray[slot];
    if (!e) return;
    endCarry();
    UI.disarm();
    const el = UI.pieceEl(e.piece, e.rot, e.flip, 'carry');
    document.body.appendChild(el);
    // The piece grows from tray size to board size as you pick it up.
    if (!viaKey && !FX.calm) {
      const mini = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--mini')) || cellPx;
      el.style.scale = BL.clamp(mini / cellPx, 0.3, 1);
      requestAnimationFrame(() => requestAnimationFrame(() => { el.style.scale = 1; }));
    }
    carry = { slot, el, sx: ev ? ev.clientX : 0, sy: ev ? ev.clientY : 0, moved: false, sticky: false, touch: !!(ev && ev.pointerType === 'touch'), anchor: null, key: null, pv: null, kb: !!viaKey, x: ev ? ev.clientX : 0, y: ev ? ev.clientY : 0 };
    const se = slotEl(slot); if (se) se.classList.add('lifted');
    UI.hideTip();
    SFX.pick();
    if (viaKey) {
      const g = geo();
      kbAnchor = [Math.max(0, Math.floor(g.H / 2) - 1), Math.max(0, Math.floor(g.W / 2) - 1)];
      kbPlace();
    } else moveCarry(ev.clientX, ev.clientY);
  }
  function pieceSize(e) {
    const cells = E.entryCells(e); let w = 0, h = 0;
    for (const [r, c] of cells) { if (c + 1 > w) w = c + 1; if (r + 1 > h) h = r + 1; }
    return [w, h];
  }
  function moveCarry(x, y) {
    if (!carry) return;
    carry.x = x; carry.y = y;
    const e = UI.S.tray[carry.slot]; if (!e) return;
    const [w, h] = pieceSize(e);
    // On touch the piece floats fully above the finger so you can see where it lands.
    const lift = carry.touch ? (h / 2 + 0.9) * cellPx : 0;
    const cx = x, cy = y - lift;
    const left = cx - w * cellPx / 2, top = cy - h * cellPx / 2;
    carry.el.style.transform = `translate(${left}px, ${top}px)`;
    const o = origin(), g = geo();
    const m = cellPx * 1.2;
    const near = cx > o.x - m && cx < o.x + g.W * cellPx + m && cy > o.y - m && cy < o.y + g.H * cellPx + m;
    aimAt(near ? snapAnchor((top - o.y) / cellPx, (left - o.x) / cellPx) : null);
  }
  // Forgiving snap, like the original: if the nearest spot doesn't fit, use the closest neighbouring spot that does.
  function snapAnchor(fr, fc) {
    const best = [Math.round(fr), Math.round(fc)];
    const S = UI.S, rules = E.rules(S);
    if (rules.blackout || E.canPlace(S, carry.slot, best[0], best[1], rules).ok) return best;
    const cands = [];
    for (const r of [Math.floor(fr), Math.ceil(fr)]) for (const c of [Math.floor(fc), Math.ceil(fc)]) {
      if (r === best[0] && c === best[1]) continue;
      const d = Math.hypot(r - fr, c - fc);
      if (d < 0.95) cands.push({ r, c, d });
    }
    cands.sort((a, b) => a.d - b.d);
    for (const k of cands) if (E.canPlace(S, carry.slot, k.r, k.c, rules).ok) return [k.r, k.c];
    return best;
  }
  function kbPlace() {
    const o = origin();
    carry.el.style.transform = `translate(${o.x + kbAnchor[1] * cellPx}px, ${o.y + kbAnchor[0] * cellPx}px)`;
    carry.key = null;
    aimAt(kbAnchor.slice());
  }
  function aimAt(a) {
    if (!carry) return;
    const key = a ? a.join(',') : '';
    if (carry.key === key) return;
    carry.key = key; carry.anchor = a;
    clearAim();
    if (!a) { carry.pv = null; return; }
    const S = UI.S, rules = E.rules(S);
    if (rules.blackout) { const chk = E.canPlace(S, carry.slot, a[0], a[1], rules); carry.pv = { ok: chk.ok }; return; }
    const pv = E.preview(S, carry.slot, a[0], a[1]);
    carry.pv = pv;
    const col = S.tray[carry.slot].piece.color;
    if (pv.ok) {
      const all = pv.cells.concat(pv.mirror || []);
      for (const i of all) if (cellEls[i]) cellEls[i].classList.add('ghost', 'g' + col);
      // Like the original: every block in a line you're about to finish takes the piece's colour.
      for (const i of pv.lineCells) {
        if (!cellEls[i]) continue;
        cellEls[i].classList.add('will', 'g' + col);
        const tok = cellEls[i].querySelector('.token'); if (tok) tok.classList.add('lit');
      }
      if (pv.total > 0) showBadge(pv, all);
    } else for (const i of pv.cells) if (cellEls[i]) cellEls[i].classList.add('bad');
  }
  function clearAim() {
    for (const c of cellEls) {
      if (c.classList.length > 1) c.classList.remove('ghost', 'g0', 'g1', 'g2', 'g3', 'g4', 'will', 'bad');
      const tok = c.lastElementChild; if (tok && tok.classList.contains('lit')) tok.classList.remove('lit');
    }
    hideBadge();
  }
  function endCarry() {
    if (!carry) return;
    carry.el.remove();
    const se = slotEl(carry.slot); if (se) se.classList.remove('lifted', 'pick');
    if (carry.sticky) UI.hint(null);
    carry = null; kbAnchor = null;
    clearAim();
  }
  UI.endCarry = endCarry;
  async function tryPlace() {
    if (!carry) return;
    const S = UI.S, { slot, anchor } = carry;
    if (!anchor) { endCarry(); SFX.drop(); return; }
    const chk = E.canPlace(S, slot, anchor[0], anchor[1]);
    if (!chk.ok) { endCarry(); SFX.bad(); FX.haptic(20); return; }
    endCarry();
    UI.lastPlaceCells = chk.cells;
    const ev = E.place(S, slot, anchor[0], anchor[1]);
    if (ev) await UI.play(ev);
  }
  UI.rotateCarried = function (slot) {
    const S = UI.S;
    if (!E.rules(S).rotate) { UI.toast('Turning pieces needs the Free Spin joker', 'warn'); return; }
    const s = slot != null ? slot : carry ? carry.slot : null;
    if (s == null) return;
    E.rotate(S, s);
    SFX.ui();
    if (carry && carry.slot === s) {
      const e = S.tray[s];
      const el = UI.pieceEl(e.piece, e.rot, e.flip, 'carry');
      carry.el.replaceWith(el); carry.el = el; carry.key = null;
      if (carry.kb) kbPlace();
      else if (carry.sticky && carry.touch) el.style.transform = 'translate(-9999px, -9999px)';
      else moveCarry(carry.x, carry.y);
    }
    UI.renderTray();
  };

  // ---------------------------------------------------------------- items
  UI.onItem = async function (idx) {
    const S = UI.S;
    if (UI.busy || S.phase !== 'round') return;
    const it = S.items[idx]; if (!it) return;
    const D = BL.ITEMS[it.id];
    endCarry();
    if (armed && armed.idx === idx) { UI.disarm(); return; }
    if (!D.target) { await runItem(idx, null); return; }
    armed = { idx, id: it.id, target: D.target };
    const msg = { chisel: 'Pick a block to remove', dynamite: 'Pick the middle of the blast', paint: 'Pick a block. Its whole row takes that colour', flip: 'Pick a piece in your tray to flip' }[it.id];
    UI.hint(msg + (UI.mobile ? '. Tap the item again to cancel.' : '. Esc to cancel.'));
    UI.renderBoard(); UI.renderRight();
  };
  UI.disarm = function () { if (!armed) return; armed = null; UI.hint(null); UI.renderBoard(); UI.renderRight(); };
  async function runItem(idx, target) {
    const S = UI.S;
    const ev = E.useItem(S, idx, target);
    armed = null; UI.hint(null);
    if (!ev) { UI.toast('That item can\u2019t go there', 'warn'); SFX.bad(); UI.renderAll(); return; }
    SFX.ui();
    await UI.play(ev);
  }

  // ---------------------------------------------------------------- shop-time joker placing and moving
  function boardCellFrom(ev) { const c = ev.target.closest('.cell'); return c ? +c.dataset.i : null; }
  function jokerBoardClick(ev) {
    const S = UI.S;
    const i = boardCellFrom(ev);
    if (S.pendingJoker) {
      if (i == null) return;
      if (E.placeJoker(S, S.pendingJoker, i)) {
        SFX.place(1); UI.renderAll(); UI.popToken(i); UI.save();
        const next = S.pendingJoker && S.jokers.find(j => j.uid === S.pendingJoker);
        UI.hint(next ? 'Now place your ' + BL.JOKERS[next.id].name + ': ' + (UI.mobile ? 'tap' : 'click') + ' any tile.' : null);
      }
      else { UI.toast('That tile already has a joker', 'warn'); SFX.bad(); }
      return;
    }
    if (moving) {
      if (i == null) return;
      const J = S.jokers.find(j => j.uid === moving.uid);
      if (J && J.cell === i) { moving = null; UI.hint(null); UI.renderBoard(); return; }
      if (J && E.canHoldJoker(S, i)) { J.cell = i; moving = null; SFX.place(1); UI.hint(null); UI.renderAll(); UI.popToken(i); UI.save(); }
      else { UI.toast('That tile already has a joker', 'warn'); SFX.bad(); }
      return;
    }
    const J = i != null ? E.jokerAt(S, i) : null;
    if (J) { moving = { uid: J.uid }; SFX.pick(); UI.hint((UI.mobile ? 'Tap' : 'Pick') + ' a tile to move it to. ' + (UI.mobile ? 'Tap the joker again to cancel.' : 'Esc to cancel.')); UI.renderBoard(); }
  }
  UI.cancelMove = function () { if (moving) { moving = null; UI.hint(null); UI.renderBoard(); return true; } return false; };

  // ---------------------------------------------------------------- pointer + keyboard
  function inGame() { return UI.S && $('#scr-game').classList.contains('on'); }
  document.addEventListener('pointerdown', (ev) => {
    if (!inGame()) return;
    if (UI.busy) { if (ev.button === 0 && !ev.target.closest('.modal-back')) FX.skip = true; return; }
    if ($('.modal-back')) return;
    if (ev.button === 2) { if (carry) { ev.preventDefault(); UI.rotateCarried(); } return; }
    if (ev.button !== 0) return;
    const S = UI.S;
    const onBtn = ev.target.closest('button, input, a, .tool');
    const slotE = ev.target.closest('.slot.has');
    if (carry) {
      if (!carry.sticky) return;
      if (ev.target.closest('#btn-turn')) return;
      if (slotE && +slotE.dataset.slot !== carry.slot) { ev.preventDefault(); startCarry(+slotE.dataset.slot, ev); return; }
      if (ev.target.closest('#board-wrap')) {
        ev.preventDefault();
        if (ev.pointerType !== 'mouse') {
          // Tapped a piece, now dragging on the board: the piece follows the finger and drops on release.
          Object.assign(carry, { sticky: false, moved: true, touch: true, sx: ev.clientX, sy: ev.clientY, key: null });
          UI.hint(null);
          moveCarry(ev.clientX, ev.clientY);
          return;
        }
        if (carry.anchor) { tryPlace(); return; }
      }
      endCarry();
      if (!onBtn) return;
    }
    if (onBtn && !ev.target.closest('.rot')) return;
    if (S.phase === 'round') {
      if (armed) {
        if (armed.target === 'tray') { if (slotE) { ev.preventDefault(); runItem(armed.idx, +slotE.dataset.slot); } else if (!ev.target.closest('.item')) UI.disarm(); return; }
        const i = boardCellFrom(ev);
        if (i == null) { if (!ev.target.closest('.item')) UI.disarm(); return; }
        if (armed.target === 'block' && !S.blocks[i]) { UI.toast('Pick a cell with a block in it', 'warn'); return; }
        ev.preventDefault(); runItem(armed.idx, i); return;
      }
      if (slotE) { ev.preventDefault(); startCarry(+slotE.dataset.slot, ev); }
    }
  }, true);
  // Shop and round-intro board taps use click, so a finger that starts a scroll on the board never places a joker.
  document.addEventListener('click', (ev) => {
    if (!inGame() || UI.busy || $('.modal-back')) return;
    const S = UI.S;
    if ((S.phase === 'shop' || S.phase === 'intro') && ev.target.closest('#board')) jokerBoardClick(ev);
  });
  document.addEventListener('pointermove', (ev) => {
    if (!carry || carry.kb || (carry.sticky && carry.touch)) return;
    if (!carry.moved && Math.hypot(ev.clientX - carry.sx, ev.clientY - carry.sy) > 7) carry.moved = true;
    moveCarry(ev.clientX, ev.clientY);
  });
  document.addEventListener('pointerup', () => {
    if (!carry || carry.kb) return;
    if (carry.moved && !carry.sticky) { tryPlace(); return; }
    if (carry.sticky) return;
    carry.sticky = true;
    if (carry.touch) {
      // A tap (no drag) selects the piece: put it back in the tray, highlighted, until the next touch.
      carry.el.style.transform = 'translate(-9999px, -9999px)';
      clearAim(); carry.anchor = null; carry.key = null;
      const se = slotEl(carry.slot); if (se) { se.classList.remove('lifted'); se.classList.add('pick'); }
      UI.hint('Now drag on the board to place it');
    }
  });
  document.addEventListener('pointercancel', () => { if (carry && !carry.kb && !carry.sticky) { endCarry(); SFX.drop(); } });
  document.addEventListener('contextmenu', (ev) => { if (inGame() && (carry || ev.target.closest('#board-wrap, #tray'))) ev.preventDefault(); });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      if (UI.closeModal && UI.closeModal(true)) return;
      if (carry) { endCarry(); return; }
      if (armed) { UI.disarm(); return; }
      if (UI.cancelMove()) return;
    }
    if (!inGame() || $('.modal-back')) return;
    if (UI.busy) { if (ev.key === ' ' || ev.key === 'Enter') { FX.skip = true; ev.preventDefault(); } return; }
    const S = UI.S;
    if (S.phase !== 'round') return;
    if (/^[1-4]$/.test(ev.key)) { const s = +ev.key - 1; if (S.tray[s]) { ev.preventDefault(); startCarry(s, null, true); } return; }
    if (ev.key === 'r' || ev.key === 'R') { if (carry) UI.rotateCarried(); return; }
    if (ev.key === 'x' || ev.key === 'X') { UI.reroll(); return; }
    if (carry && carry.kb) {
      const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[ev.key];
      if (d) {
        const g = geo();
        kbAnchor = [BL.clamp(kbAnchor[0] + d[0], -2, g.H - 1), BL.clamp(kbAnchor[1] + d[1], -2, g.W - 1)];
        kbPlace(); ev.preventDefault(); return;
      }
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); tryPlace(); }
    }
  });

  // ---------------------------------------------------------------- tooltips
  const tip = () => $('#tooltip');
  UI.hideTip = function () { tip().hidden = true; tip()._for = null; };
  function tipHTML(key) {
    const S = UI.S;
    const [kind, a] = key.split(':');
    const jokerTip = (id, J) => {
      const D = BL.JOKERS[id];
      const v = J ? UI.jokerValue(J) : '';
      let ord = '';
      if (J && J.cell != null && D.trigger !== 'passive') {
        const sorted = E.placedJokers(S).sort((x, y) => x.cell - y.cell);
        ord = ' · fires #' + (sorted.findIndex(x => x.uid === J.uid) + 1);
      }
      const sleep = J && S.phase === 'round' && J.cell != null && !E.jokerActive(S, J) ? '<p class="tw">Asleep this round (boss rule).</p>' : '';
      return { c: `var(--r${D.rarity})`, h: `<div class="tn">${D.name}</div><div class="tm">${BL.RARITY[D.rarity]} · ${BL.TRIGGER_TEXT[D.trigger]}${ord}</div><p>${D.desc}</p>${v ? `<p class="tv">Now: ${v}</p>` : ''}${sleep}` };
    };
    const pieceTip = (p) => ({ c: null, h: `<div class="tn">${esc(UI.pieceName(p))}</div><div class="tm">${E.pieceSize(p)} cell${E.pieceSize(p) > 1 ? 's' : ''} · ${BL.COLORS[p.color].name}</div>${UI.pieceDesc(p) ? `<p>${UI.pieceDesc(p)}</p>` : ''}` });
    switch (kind) {
      case 'joker': { const J = S.jokers.find(j => j.uid === +a); return J ? jokerTip(J.id, J) : null; }
      case 'sj': { const o = S.shop && S.shop.jokers[+a]; return o ? jokerTip(o.id, null) : null; }
      case 'cj': return jokerTip(a, null);
      case 'tray': { const e = S.tray[+a]; return e ? pieceTip(e.piece) : null; }
      case 'bagp': { const p = E.piece(S, +a); return p ? pieceTip(p) : null; }
      case 'pk': {
        const o = S.shop && S.shop.packs && S.shop.packs[+a]; if (!o) return null;
        const info = E.packInfo(o), P = BL.PACKS[o.type];
        return { c: 'var(--gold)', h: `<div class="tn">${esc(info.name)}</div><div class="tm">Choose ${info.pick} of ${info.show} · $${o.cost}</div><p>${P.blurb}</p>` };
      }
      case 'item': { const it = S.items[+a]; if (!it) return null; const D = BL.ITEMS[it.id]; return { h: `<div class="tn">${D.name}</div><div class="tm">One use · click to use</div><p>${D.desc}</p>` }; }
      case 'boss': { const D = BL.BOSSES[a]; return D ? { c: 'var(--mult)', h: `<div class="tn">${D.name}</div><div class="tm">${D.final ? 'Final boss' : 'Boss rule'}</div><p>${D.desc}</p>` } : null; }
      case 'contract': {
        const ct = S.round && S.phase === 'round' ? S.round.contract : { id: S.introContract };
        const D = ct && BL.CONTRACTS[ct.id];
        return D ? { c: 'var(--gold)', h: `<div class="tn">Contract</div><div class="tm">Optional side goal</div><p>${D.desc} this round for an extra $${D.reward} at cash out.</p>${ct.done ? '<p class="tv">Done!</p>' : ''}` } : null;
      }
      case 'clear': { const D = a === 'flush' ? BL.FLUSH : BL.CLEARS[a]; return { h: `<div class="tn">${D.name}</div><p>${D.desc}</p>` }; }
    }
    return null;
  }
  function placeTip(target) {
    const t = tip(), r = target.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.top - h - 10;
    if (y < 70) y = r.bottom + 10;
    x = BL.clamp(x, 8, innerWidth - w - 8);
    if (y + h > innerHeight - 8) y = innerHeight - h - 8;
    t.style.left = x + 'px'; t.style.top = y + 'px';
  }
  document.addEventListener('pointerover', (ev) => {
    if (carry || !UI.S) return;
    const el = ev.target.closest('[data-tip]');
    if (!el) { if (tip()._for) UI.hideTip(); return; }
    if (tip()._for === el) return;
    const c = tipHTML(el.dataset.tip);
    if (!c) { UI.hideTip(); return; }
    const t = tip();
    t.innerHTML = c.h; t.style.setProperty('--tc', c.c || 'oklch(1 0 0 / .18)');
    t.hidden = false; t._for = el;
    placeTip(el);
  });
  document.addEventListener('focusin', (ev) => {
    const el = ev.target.closest && ev.target.closest('[data-tip]');
    if (!el || !UI.S) return;
    const c = tipHTML(el.dataset.tip); if (!c) return;
    const t = tip(); t.innerHTML = c.h; t.style.setProperty('--tc', c.c || 'oklch(1 0 0 / .18)'); t.hidden = false; t._for = el; placeTip(el);
  });
  document.addEventListener('focusout', () => UI.hideTip());

  // ---------------------------------------------------------------- buttons in the play area
  UI.reroll = async function () {
    const S = UI.S;
    if (UI.busy || S.phase !== 'round' || S.round.rerolls <= 0) { if (S.phase === 'round' && S.round.rerolls <= 0) UI.toast('No rerolls left this round', 'warn'); return; }
    endCarry();
    const ev = E.reroll(S);
    if (ev) await UI.play(ev);
  };
  UI.initCore = function () {
    $$('.tool, #btn-reroll, #btn-turn').forEach(el => { el.innerHTML = el.innerHTML.replace(/BL_ICON_(\w+)/g, (_, n) => BL.icon(n)); });
    $('#btn-reroll').addEventListener('click', () => UI.reroll());
    $('#btn-turn').addEventListener('click', () => { if (carry) UI.rotateCarried(); else UI.toast(UI.mobile ? 'Tap a piece first, then Turn' : 'Pick up a piece, then turn it (or press R)', 'gold'); });
  };
})(window.BL = window.BL || {});
