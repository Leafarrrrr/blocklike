/* Blocklike - UI flow: event playback (the joker relay), round intro, shop, modals. */
(function (BL) {
  'use strict';
  const E = BL.engine, FX = BL.fx, SFX = BL.sfx, C = BL.CONST, UI = BL.ui;
  const $ = UI.$, $$ = UI.$$, esc = UI.esc, fmt = BL.fmt, fmtM = BL.fmtMult;
  const cells = () => UI.cellEls();

  // ---------------------------------------------------------------- playback
  let placeColor = null;   // colour of the piece just placed: the lines it finishes burst in that colour
  UI.play = async function (events) {
    UI.busy = true; document.body.classList.add('busy'); FX.skip = false;
    UI.hideTip();
    placeColor = null;
    try { for (const ev of events) await playOne(ev); }
    catch (err) { console.error('playback', err); }
    finally {
      UI.busy = false; FX.skip = false; document.body.classList.remove('busy');
      UI.renderAll(); UI.save();
      await UI.afterPlay();
    }
  };
  UI.afterPlay = async function () {
    const S = UI.S;
    if (S.phase === 'cashout') { await FX.wait(200); UI.showCashout(); }
    else if (S.phase === 'over') { await FX.wait(300); UI.showGameOver(); }
  };

  function centreOf(list) {
    const els = cells(); let x = 0, y = 0, n = 0;
    for (const i of list) { const el = els[i]; if (!el) continue; const p = FX.centre(el); x += p.x; y += p.y; n++; }
    if (!n) return FX.centre($('#board'));
    return { x: x / n, y: y / n };
  }
  const boardCentre = () => FX.centre($('#board'));
  function floatLabel(text, cls) { const c = boardCentre(); FX.float(text, c.x, c.y - UI.cellPx() * 1.5, 'label ' + (cls || ''), { rise: 30, dur: 1100 }); }
  UI.floatLabel = floatLabel;
  function popBlocks(list) { const els = cells(); for (const i of list) { const b = els[i] && els[i].querySelector('.block'); if (b) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); } } }

  async function playOne(ev) {
    const S = UI.S;
    switch (ev.t) {
      case 'place': {
        UI.renderBoard(ev.board);
        popBlocks(ev.cells.concat(ev.mirror || []));
        SFX.place(ev.cells.length);
        FX.haptic(8);
        placeColor = ev.color;
        const se = $(`#tray .slot[data-slot="${ev.slot}"]`);
        if (se) { se.innerHTML = ''; se.className = 'slot'; delete se.dataset.tip; }
        await FX.wait(70);
        break;
      }
      case 'clear': await animClear(ev); break;
      case 'move': {
        SFX.move();
        UI.renderBoard(ev.board, ev.jokers);
        const b = $('#board'); b.classList.remove('settle'); void b.offsetWidth; b.classList.add('settle');
        const k = ev.kind;
        const label = k === 'landslide' ? 'Landslide!' : k === 'blackhole' ? '' : k === 'quake' ? 'Earthquake!' : k === 'spin' ? 'The board turns!'
          : k === 'landlord' ? 'The Landlord moved your jokers' : k.startsWith('collapse') ? 'Everything falls ' + k.split('-')[1] : '';
        if (label) floatLabel(label);
        FX.shake(k === 'quake' || k === 'spin' ? 0.35 : 0.12);
        await FX.wait(k === 'landlord' ? 900 : k === 'blackhole' ? 160 : 320);
        break;
      }
      case 'grow': UI.renderBoard(ev.board); popBlocks(ev.cells); SFX.grow(); floatLabel('Seeds grow'); await FX.wait(260); break;
      case 'vines': UI.renderBoard(ev.board); popBlocks(ev.cells); SFX.grow(); floatLabel('Vines creep in'); await FX.wait(320); break;
      case 'shatter': {
        for (const i of ev.cells) { const p = FX.centre(cells()[i]); FX.burst(p.x, p.y, '#eaf4ff', 10, { speed: 340, size: 6 }); }
        SFX.shatter();
        UI.toast('A Glass ' + UI.shapeName(ev.shape) + ' broke and left your bag', 'warn');
        await FX.wait(220);
        break;
      }
      case 'contract': {
        SFX.contract();
        const D = BL.CONTRACTS[ev.id];
        UI.toast('Contract done: +$' + D.reward + ' at cash out', 'good');
        const el = $('.contract'); if (el) { el.classList.add('done'); FX.pop(el, 'pop', 300); }
        await FX.wait(160);
        break;
      }
      case 'tray': UI.renderTray(true); SFX.tray(); await FX.wait(180); break;
      case 'reroll': UI.renderTray(true); SFX.tray(); await FX.wait(140); break;
      case 'locked': SFX.locked(); break;
      case 'won': {
        SFX.win(); FX.haptic([30, 60, 30]);
        UI.banner('Target beaten!', '', 1200);
        const c = boardCentre(); FX.confetti(c.x, c.y, UI.PCOL.concat(UI.GOLD), 70);
        await FX.wait(1100);
        break;
      }
      case 'lost': {
        SFX.lose(); FX.shake(0.45); FX.haptic([80, 50, 80]);
        UI.banner(ev.reason === 'locked' ? 'No room left' : 'Out of trays', '', 1500);
        await FX.wait(1300);
        break;
      }
      case 'boss': await bossIntro(ev.id); break;
      case 'blast': {
        for (const i of ev.cells) { const p = FX.centre(cells()[i]); FX.burst(p.x, p.y, '#ffb347', 9, { speed: 380 }); }
        UI.renderBoard(ev.board); SFX.blast(); FX.shake(0.3);
        await FX.wait(260);
        break;
      }
      case 'paint': UI.renderBoard(ev.board); popBlocks(ev.cells); SFX.paint(); await FX.wait(260); break;
      case 'undo': UI.renderAll(); UI.toast('Took back your last placement', 'gold'); break;
      case 'info': UI.toast(ev.text, 'gold'); await FX.wait(100); break;
    }
  }

  function bossIntro(id) {
    return new Promise(res => {
      const D = BL.BOSSES[id];
      const el = document.createElement('div');
      el.className = 'boss-intro';
      el.innerHTML = `<div class="boss-card">${BL.icon(D.icon)}<div class="bk">${D.final ? 'Final boss' : 'Boss round'}</div><h2>${esc(D.name)}</h2><p>${esc(D.desc)}</p></div>`;
      document.body.appendChild(el);
      SFX.boss(); FX.shake(0.25); FX.haptic([40, 80, 40]);
      let done = false;
      const finish = () => { if (done) return; done = true; el.remove(); res(); };
      el.addEventListener('pointerdown', finish);
      setTimeout(finish, FX.skip ? 0 : 2300);
    });
  }

  // ---------------------------------------------------------------- the clear + the joker relay (signature moment)
  function setCM(chips, mult) { UI.view.chips = chips; UI.view.mult = mult; const c = $('#chips'), m = $('#mult'); if (c) c.textContent = fmt(chips); if (m) m.textContent = fmtM(mult); }
  // A flash of light runs along every cleared row, column and box, in the colour the line bursts in.
  function spawnBeams(ev, tint) {
    if (FX.calm) return;
    const wrap = $('#board-wrap'), els = cells(); if (!wrap) return;
    const wr = wrap.getBoundingClientRect();
    const colOf = new Map(ev.cells.map((i, k) => [i, ev.colors[k]]));
    for (const L of ev.lines) {
      if (L.kind === 'diag') continue;
      const a = els[L.cells[0]], b = els[L.cells[L.cells.length - 1]]; if (!a || !b) continue;
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      const x = Math.min(ra.left, rb.left) - wr.left, y = Math.min(ra.top, rb.top) - wr.top;
      const w = Math.max(ra.right, rb.right) - wr.left - x, h = Math.max(ra.bottom, rb.bottom) - wr.top - y;
      const c = tint != null ? tint : L.cells.map(i => colOf.get(i)).find(v => v != null && v >= 0);
      const d = document.createElement('div');
      d.className = 'beam' + (L.kind === 'col' ? ' col' : '');
      d.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;--bc:${c != null ? UI.PCOL[c] : '#ffffff'}`;
      wrap.appendChild(d);
      setTimeout(() => d.remove(), 480);
    }
  }
  // Praise words, as in the original: the bigger the clear, the bigger the word. The total sits under it.
  function praiseFor(ev) {
    const combo = ev.combo >= 3 && !E.rules(UI.S).nocombo ? 'Combo ×' + ev.combo : '';
    const W = { double: ['Good!', 1], cross: ['Good!', 1], triple: ['Great!', 2], mega: ['Excellent!', 3], hashtag: ['Amazing!', 3], sweep: ['Unbelievable!', 3] }[ev.type];
    const total = '+' + fmt(ev.total);
    if (W) return { text: W[0], tier: W[1], sub: total + (combo ? ' · ' + combo : '') };
    if (combo) return { text: combo, tier: 1, sub: total };
    return null;
  }
  function showPraise(p) {
    const wrap = $('#board-wrap'); if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'praise' + (p.tier > 1 ? ' p' + p.tier : '');
    el.textContent = p.text;
    wrap.appendChild(el);
    let sub = null;
    if (p.sub) { sub = document.createElement('div'); sub.className = 'praise-sub'; sub.textContent = p.sub; wrap.appendChild(sub); }
    setTimeout(() => { el.remove(); if (sub) sub.remove(); }, FX.calm ? 900 : 1050);
  }
  async function animClear(ev) {
    const els = cells(), S = UI.S;
    const lineCells = new Set();
    for (const L of ev.lines) for (const i of L.cells) lineCells.add(i);
    // As in the original, the lines you finish burst in the colour of the piece you just placed.
    const tint = ev.chain === 0 && placeColor != null && placeColor >= 0 ? placeColor : null;
    placeColor = null;
    for (const i of lineCells) { els[i].classList.add('flash'); if (tint != null) els[i].classList.add('tint', 'g' + tint); }
    spawnBeams(ev, tint);
    ev.lines.forEach((L, k) => SFX.clear(k, Math.min(ev.combo, 8)));
    FX.haptic(ev.n >= 3 || ev.type === 'sweep' ? [25, 40, 35] : 14);
    // name of the clear
    const T = BL.CLEARS[ev.type];
    UI.view.clearName = T.name + (ev.chain ? ' · chain ' + ev.chain : '');
    UI.view.clearSub = ev.combo >= 2 && !E.rules(S).nocombo ? 'Combo ' + ev.combo : '';
    const cn = $('#clear-name');
    if (cn) { cn.innerHTML = esc(UI.view.clearName) + (UI.view.clearSub ? `<small>${esc(UI.view.clearSub)}</small>` : ''); FX.pop(cn, 'pop', 300); }
    const comboEl = $('#combo'); if (comboEl && UI.view.clearSub) { comboEl.textContent = 'Combo ×' + ev.combo; FX.pop(comboEl, 'hot', 300); }
    await FX.wait(ev.n >= 3 || ev.type === 'sweep' ? 170 : 110);   // hit-stop: heavier clears hold longer
    // burst blocks outward from the piece just placed
    const from = centreOf(UI.lastPlaceCells.length ? UI.lastPlaceCells : ev.cells);
    const order = ev.cells.map((i, k) => { const p = FX.centre(els[i]); return { i, c: lineCells.has(i) && tint != null ? tint : ev.colors[k], p, d: Math.hypot(p.x - from.x, p.y - from.y) }; }).sort((a, b) => a.d - b.d);
    const stagger = Math.max(6, Math.min(16, 260 / Math.max(1, order.length)));
    order.forEach((o, k) => setTimeout(() => {
      const b = els[o.i].querySelector('.block'); if (b) b.classList.add('boom');
      FX.burst(o.p.x, o.p.y, UI.colorOf(o.c), 7, { speed: 280, size: UI.cellPx() * 0.15 });
    }, FX.dur(k * stagger)));
    for (const bi of ev.bombs || []) { const p = FX.centre(els[bi]); FX.burst(p.x, p.y, '#ffb347', 18, { speed: 480 }); FX.shake(0.25); SFX.blast(); }
    await FX.wait(Math.min(300, order.length * stagger) + 140);
    for (const i of lineCells) els[i].classList.remove('flash', 'tint', 'g0', 'g1', 'g2', 'g3', 'g4');
    UI.renderBoard(ev.board);
    await runSteps(ev);
    await slam(ev);
  }

  async function runSteps(ev) {
    const n = ev.steps.length;
    const base = n > 12 ? 80 : n > 7 ? 110 : 140;
    const chipsEl = () => $('#chips'), multEl = () => $('#mult');
    let money = ev.moneyAfter - ev.money, k = 0, floats = 0;
    for (const st of ev.steps) {
      k++;
      const src = st.src || {};
      if (st.k === 'type') { setCM(st.chips, st.mult); FX.pop(chipsEl(), 'pop', 260); FX.pop(multEl(), 'pop', 260); SFX.chips(0); await FX.wait(base + 40); continue; }
      const tok = src.kind === 'joker' ? UI.tokenEl(src.uid) : null;
      const from = tok ? FX.centre(tok) : src.kind === 'flush' ? centreOf(src.cells) : (src.kind === 'blocks' || src.kind === 'finish') ? centreOf(ev.cells) : src.kind === 'combo' ? FX.centre($('#combo') || $('#board')) : boardCentre();
      const label = st.k === 'chips' ? '+' + fmt(st.d) : st.k === 'mult' ? '+' + fmtM(st.d) + ' Mult' : st.k === 'x' ? '×' + fmtM(st.d) + ' Mult'
        : st.k === 'money' ? (st.d < 0 ? '-$' : '+$') + Math.abs(st.d) : st.k === 'both' ? '+' + fmt(st.dc) + ' & +' + fmtM(st.dm) : '';
      const cls = st.k === 'chips' ? 'chips' : st.k === 'money' ? 'money' : st.k === 'x' ? 'x' : 'mult';
      if (tok) {
        FX.pop(tok, 'fire', 460);
        const to = st.k === 'money' ? FX.centre($('#money')) : FX.centre(st.k === 'chips' ? chipsEl() : multEl());
        await FX.fly(label + (src.copy ? ' (copy)' : ''), from, to, cls, 400);
      } else {
        FX.float(st.k === 'both' ? 'One colour! ' + label : (st.label && st.k !== 'chips' ? st.label + ' ' : '') + label, from.x, from.y - 8 - (floats++ % 4) * 34, cls, { dur: 900 });
      }
      if (st.k === 'money') { money += st.d; $('#money').textContent = '$' + money; FX.pop($('#money'), 'pop', 360); SFX.money(); }
      else {
        setCM(st.chips, st.mult);
        if (st.k === 'chips') { FX.pop(chipsEl(), 'pop', 260); SFX.chips(k); }
        else if (st.k === 'x') { FX.pop(multEl(), 'xpop', 380); SFX.xmult(k); FX.shake(0.1); }
        else { FX.pop(multEl(), 'pop', 260); if (st.k === 'both') FX.pop(chipsEl(), 'pop', 260); SFX.mult(k); }
      }
      await FX.wait(tok ? 70 : base);
    }
  }

  async function slam(ev) {
    const S = UI.S, R = S.round;
    const target = R ? R.target : 1;
    const big = ev.total >= target * 0.5 || ev.type === 'sweep';
    const c = boardCentre();
    const praise = praiseFor(ev);
    if (praise) showPraise(praise);
    else FX.float('+' + fmt(ev.total), c.x, c.y, 'total' + (big ? ' big' : ''), { rise: 36, dur: 1100 });
    SFX.total(big);
    FX.shake(Math.min(0.55, 0.1 + (ev.total / target) * 0.4));
    UI.view.lastTotal = fmt(ev.chips) + ' × ' + fmtM(ev.mult) + ' = ' + fmt(ev.total);
    const lt = $('#last-total'); if (lt) lt.textContent = UI.view.lastTotal;
    if (ev.type === 'sweep') {
      SFX.sweep();
      FX.confetti(c.x, c.y, UI.PCOL.concat(UI.GOLD), 150);
    }
    const scoreEl = $('#score-big');
    const prev = ev.score - ev.total;
    UI.updateScoreBar(ev.score);
    if (scoreEl) { await FX.countTo(scoreEl, prev, ev.score, 520); FX.pop(scoreEl, 'bump', 300); }
    $('#money').textContent = '$' + ev.moneyAfter;
    await FX.wait(ev.type === 'sweep' ? 500 : 120);
  }

  // ---------------------------------------------------------------- round intro
  UI.renderIntro = function () {
    const S = UI.S, box = $('#intro');
    if (S.phase !== 'intro') { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    const a = S.ante;
    const cards = [0, 1, 2].map(ri => {
      const boss = ri === 2 ? E.bossFor(S, a) : null, D = boss && BL.BOSSES[boss];
      return `<div class="rcard${ri < S.ri ? ' done' : ''}${ri === S.ri ? ' now' : ''}${ri === 2 ? ' boss' : ''}">
        <div class="rk">${BL.ROUND_NAMES[ri]}</div>
        <div class="rt">${ri < S.ri ? 'Beaten' : 'Target'}</div><div class="rv">${fmt(E.target(S, a, ri))}</div>
        <div class="rr">Reward $${E.roundReward(S, ri)}</div>
        ${D ? `<div class="rb" data-tip="boss:${boss}"><b>${esc(D.name)}</b>${esc(D.desc)}</div>` : ''}
      </div>`;
    }).join('');
    const ct = BL.CONTRACTS[S.introContract];
    const carried = S.ri > 0 && S.blocks.some(Boolean);
    const hasJ = E.placedJokers(S).length > 0;
    if (UI.mobile) {
      const bossId = E.bossFor(S, a), BD = BL.BOSSES[bossId];
      const mcards = [0, 1, 2].map(ri => `<div class="rcard${ri < S.ri ? ' done' : ''}${ri === S.ri ? ' now' : ''}${ri === 2 ? ' boss' : ''}">
          <div class="rk">${ri === 2 ? 'Boss' : BL.ROUND_NAMES[ri].replace(' round', '')}</div>
          <div class="rv">${fmt(E.target(S, a, ri))}</div>
          <div class="rr">${ri < S.ri ? 'Beaten' : 'Reward $' + E.roundReward(S, ri)}</div>
        </div>`).join('');
      box.innerHTML = `<div class="intro-inner mob">
        <div class="mi-head"><span class="intro-ante">Ante ${a}<small>${a <= C.antes ? 'of ' + C.antes : 'Endless'}</small></span>
          ${ct ? `<span class="intro-contract" data-tip="contract">${BL.icon('plan')}<span>${esc(ct.desc)} <b>+$${ct.reward}</b></span></span>` : ''}</div>
        <div class="rcards">${mcards}</div>
        <div class="boss-line mob${S.ri === 2 ? ' now' : ''}" data-tip="boss:${bossId}">${BL.icon(BD.icon)}<b>${esc(BD.name)}</b><span>${esc(BD.desc)}</span></div>
        ${carried || hasJ ? `<div class="intro-carry">${carried ? 'Your blocks stay until this ante ends. ' : ''}${hasJ ? 'Tap a joker to move it.' : ''}</div>` : ''}
        <button class="btn go big" id="btn-play">${BL.icon('play')} Play the ${BL.ROUND_NAMES[S.ri].toLowerCase()}</button>
      </div>`;
      $('#btn-play').addEventListener('click', UI.startRound);
      return;
    }
    box.innerHTML = `<div class="intro-inner">
      <div class="intro-left">
        <div class="intro-ante">Ante ${a}<small>${a <= C.antes ? 'of ' + C.antes : 'Endless'}</small></div>
        ${ct ? `<div class="intro-contract" data-tip="contract">${BL.icon('plan')}<span>${esc(ct.desc)} <b>+$${ct.reward}</b></span></div>` : ''}
        <button class="btn go big" id="btn-play">${BL.icon('play')} Play</button>
      </div>
      <div class="rcards">${cards}</div>
      ${carried || hasJ ? `<div class="intro-carry">${carried ? 'Your blocks stay on the board until this ante ends. ' : ''}${hasJ ? 'Click a joker on the board to move it before you play.' : ''}</div>` : ''}
    </div>`;
    $('#btn-play').addEventListener('click', UI.startRound);
  };
  UI.startRound = async function () {
    const S = UI.S;
    if (S.phase !== 'intro' || UI.busy) return;
    UI.cancelMove();
    UI.view = { clearName: '', clearSub: '', chips: 0, mult: 0, lastTotal: '' };
    UI.lastPlaceCells = [];
    const ev = E.beginRound(S);
    UI.renderAll();
    await UI.play(ev);
  };

  // ---------------------------------------------------------------- shop
  function cantBuy(o) {
    const S = UI.S;
    if (o.sold) return '';
    if (S.money < o.cost) return 'Need $' + (o.cost - S.money) + ' more';
    if (o.kind === 'joker' && S.jokers.length >= C.maxJokers) return 'Joker slots full';
    if (o.kind === 'joker' && !E.freeJokerCells(S).length) return 'No free tile';
    if (o.kind === 'item' && S.items.length >= C.maxItems) return 'Item slots full';
    return '';
  }
  function buyBtn(group, k, o) {
    const why = cantBuy(o);
    return `<button class="btn primary buy" data-buy="${group}:${k}"${why ? ' aria-disabled="true"' : ''}>Buy $${o.cost}</button><div class="cant">${why}</div>`;
  }
  function jokerCard(o, k) {
    const D = BL.JOKERS[o.id];
    return `<div class="card r${D.rarity}${o.sold ? ' sold' : ''}" data-tip="sj:${k}">
      <div class="art"><div class="tok">${BL.icon(D.icon)}</div></div>
      <div class="name">${esc(D.name)}</div><div class="meta">${BL.RARITY[D.rarity]} · ${UI.ruleWord[D.trigger]}</div>
      <p>${esc(D.desc)}</p>${buyBtn('jokers', k, o)}</div>`;
  }
  function pieceCard(o, k) {
    const p = o.piece;
    return `<div class="card${o.sold ? ' sold' : ''}" data-tip="sp:${k}">
      <div class="art">${UI.pieceEl(p, 0, false, 'card-p' + (E.pieceSize(p) === 1 || p.sp === 'liquid' ? ' one' : '')).outerHTML}</div>
      <div class="name">${esc(UI.pieceName(p))}</div><div class="meta">${E.pieceSize(p)} cell${E.pieceSize(p) > 1 ? 's' : ''} · ${BL.COLORS[p.color].name} · adds to your bag</div>
      <p>${esc(UI.pieceDesc(p) || 'A plain piece for your bag.')}</p>${buyBtn('pieces', k, o)}</div>`;
  }
  function consCard(o, k) {
    const S = UI.S;
    let icon, name, meta, desc;
    if (o.kind === 'plan') {
      const D = o.clear === 'flush' ? BL.FLUSH : BL.CLEARS[o.clear], lv = S.levels[o.clear];
      icon = 'plan'; name = 'Plan: ' + D.name; meta = 'Upgrade · level ' + lv + ' → ' + (lv + 1);
      desc = D.name + ' gets +' + D.dc + ' Chips and +' + D.dm + ' Mult.';
    } else if (o.kind === 'item') {
      const D = BL.ITEMS[o.id]; icon = o.id; name = D.name; meta = 'Item · one use in a round'; desc = D.desc;
    } else {
      const F = BL.FINISHES[o.fin]; icon = 'sparkle'; name = BL.TOOLS[o.fin].name; meta = 'Tool · pick a piece in your bag';
      desc = 'Give one piece the ' + F.name + ' finish: ' + F.desc;
    }
    return `<div class="card${o.sold ? ' sold' : ''}"><div class="art">${BL.icon(icon)}</div>
      <div class="name">${esc(name)}</div><div class="meta">${esc(meta)}</div><p>${esc(desc)}</p>${buyBtn('cons', k, o)}</div>`;
  }
  UI.renderShop = function (el) {
    const S = UI.S, sh = S.shop;
    const pending = S.pendingJoker ? S.jokers.find(j => j.uid === S.pendingJoker) : null;
    el.innerHTML = `<div class="panel shop">
      <div class="shop-head"><h2>Shop</h2><div class="money">$${S.money}</div><button class="btn go" id="btn-next"${pending ? ' disabled' : ''}>Next round ${BL.icon('play')}</button></div>
      ${pending ? `<div class="shop-note">Place your <b>${esc(BL.JOKERS[pending.id].name)}</b>: ${UI.mobile ? 'tap' : 'click'} any tile on the board. Blocks can sit on top of it.</div>` : ''}
      <div class="shop-sec"><h3>Jokers</h3><div class="cards">${sh.jokers.map(jokerCard).join('') || '<p class="empty-note">Nothing left to buy.</p>'}</div></div>
      <div class="shop-sec"><h3>Pieces for your bag</h3><div class="cards">${sh.pieces.map(pieceCard).join('')}</div></div>
      <div class="shop-sec"><h3>Upgrades and items</h3><div class="cards">${sh.cons.map(consCard).join('')}</div></div>
      <div class="shop-actions">
        <button class="btn" id="btn-shop-reroll"${S.money < sh.rerollCost ? ' aria-disabled="true"' : ''}>${BL.icon('reroll')} Reroll shop $${sh.rerollCost}</button>
        <button class="btn" id="btn-remove"${S.money < sh.removeCost || S.bag.length <= C.minBag ? ' aria-disabled="true"' : ''}>${BL.icon('bag')} Remove a piece $${sh.removeCost}</button>
      </div>
    </div>`;
    $$('[data-buy]', el).forEach(b => b.addEventListener('click', () => { const [g, k] = b.dataset.buy.split(':'); onBuy(g, +k); }));
    $('#btn-shop-reroll').addEventListener('click', () => {
      if (S.pendingJoker) { UI.toast('Place your new joker first', 'warn'); return; }
      if (!E.rerollShop(S)) { UI.toast('Not enough cash', 'warn'); SFX.bad(); return; }
      SFX.tray(); UI.renderAll(); UI.save();
    });
    $('#btn-remove').addEventListener('click', () => {
      if (S.bag.length <= C.minBag) { UI.toast('Your bag needs at least ' + C.minBag + ' pieces', 'warn'); return; }
      if (S.money < sh.removeCost) { UI.toast('Not enough cash', 'warn'); return; }
      UI.openBag({ title: 'Remove a piece', sub: 'Costs $' + sh.removeCost + '. A smaller bag means you see your best pieces more often.', onPick: (pid) => {
        const r = E.removePiece(S, pid);
        if (!r.ok) { UI.toast(r.why, 'warn'); return; }
        SFX.sell(); UI.toast('Piece removed', 'gold'); UI.renderAll(); UI.save();
      } });
    });
    $('#btn-next').addEventListener('click', UI.nextRound);
  };
  function onBuy(group, k) {
    const S = UI.S, o = S.shop[group][k];
    if (!o || o.sold) return;
    const why = cantBuy(o);
    if (S.pendingJoker) { UI.toast('Place your new joker first', 'warn'); return; }
    if (why) { UI.toast(why, 'warn'); SFX.bad(); return; }
    if (o.kind === 'tool') {
      const F = BL.FINISHES[o.fin];
      UI.openBag({ title: BL.TOOLS[o.fin].name + ' a piece', sub: 'Pick a piece. It gets the ' + F.name + ' finish: ' + F.desc, onPick: (pid) => afterBuy(E.buy(S, group, k, pid)) });
      return;
    }
    afterBuy(E.buy(S, group, k));
  }
  function afterBuy(r) {
    if (!r.ok) { UI.toast(r.why, 'warn'); SFX.bad(); return; }
    SFX.buy(); FX.haptic(10);
    const o = r.offer;
    if (o.kind === 'joker') UI.hint('Place your ' + BL.JOKERS[o.id].name + ': ' + (UI.mobile ? 'tap' : 'click') + ' any tile on the board.');
    else if (o.kind === 'plan') { const D = o.clear === 'flush' ? BL.FLUSH : BL.CLEARS[o.clear]; UI.toast(D.name + ' is now level ' + UI.S.levels[o.clear], 'gold'); }
    else if (o.kind === 'piece') UI.toast(UI.pieceName(o.piece) + ' added to your bag', 'gold');
    else if (o.kind === 'item') UI.toast(BL.ITEMS[o.id].name + ' ready for the next round', 'gold');
    else if (o.kind === 'tool') UI.toast('Done: the piece is now ' + BL.FINISHES[o.fin].name, 'gold');
    UI.renderAll(); UI.save();
    // On a phone the board is above the shop: bring it into view so the new joker can be placed.
    if (o.kind === 'joker' && UI.mobile) $('#board-wrap').scrollIntoView({ behavior: FX.calm ? 'auto' : 'smooth', block: 'center' });
  }
  UI.sell = function (uid) {
    const S = UI.S;
    if (S.phase !== 'shop') return;
    const J = S.jokers.find(j => j.uid === uid); if (!J) return;
    const v = E.sellJoker(S, uid);
    SFX.sell(); UI.toast('Sold ' + BL.JOKERS[J.id].name + ' for $' + v, 'gold');
    UI.cancelMove(); UI.hint(null);
    UI.renderAll(); UI.save();
  };
  UI.nextRound = function () {
    const S = UI.S;
    if (S.pendingJoker) { UI.toast('Place your new joker first', 'warn'); return; }
    UI.cancelMove(); UI.hint(null);
    E.nextRound(S);
    if (UI.onProgress) UI.onProgress();
    SFX.ui();
    UI.renderAll(); UI.save();
  };
  UI.nextRoundHTML = function () {
    const S = UI.S;
    const ri = (S.ri + 1) % 3, ante = S.ri === 2 ? S.ante + 1 : S.ante;
    const boss = ri === 2 ? E.bossFor(S, ante) : null;
    return `<div class="panel next-round"><h3 class="panel-h">Up next</h3>
      <div class="nr-k">${BL.ROUND_NAMES[ri]} · Ante ${ante}</div>
      <div class="nr-t">Target <b>${fmt(E.target(S, ante, ri))}</b></div>
      ${boss ? `<div class="boss-line" data-tip="boss:${boss}">${BL.icon(BL.BOSSES[boss].icon)}<div><b>${esc(BL.BOSSES[boss].name)}</b><span>${esc(BL.BOSSES[boss].desc)}</span></div></div>` : ''}
      ${ri === 0 ? '<p class="hint">A new ante starts with a clean board.</p>' : '<p class="hint">Your blocks stay on the board.</p>'}
    </div>`;
  };

  // ---------------------------------------------------------------- modals
  const stack = [];
  UI.openModal = function (html, opts) {
    opts = opts || {};
    UI.endCarry(); UI.hideTip();
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal${opts.wide ? ' wide' : ''}" role="dialog" aria-modal="true">${opts.noClose ? '' : `<button class="btn x" data-close aria-label="Close">${BL.icon('close')}</button>`}${html}</div>`;
    document.body.appendChild(back);
    back.addEventListener('click', (e) => {
      if (opts.noClose) return;
      if (e.target === back || e.target.closest('[data-close]')) UI.closeModal();
    });
    stack.push({ back, opts });
    const f = back.querySelector('.btn.primary, .btn.go') || back.querySelector('button');
    if (f) setTimeout(() => f.focus({ preventScroll: true }), 40);
    return back.querySelector('.modal');
  };
  UI.closeModal = function (viaEsc) {
    const top = stack[stack.length - 1];
    if (!top) return false;
    if (viaEsc && top.opts.noClose) return true;
    top.back.remove(); stack.pop();
    if (top.opts.onClose) top.opts.onClose();
    return true;
  };
  UI.closeAllModals = function () { while (stack.length) { const t = stack.pop(); t.back.remove(); } };

  UI.showCashout = function () {
    const S = UI.S;
    const cash = E.cashOut(S);
    UI.save();
    const R = S.round;
    const rows = cash.lines.map((l, k) => `<div class="cash-line in" style="animation-delay:${k * 130}ms"><span>${esc(l.label)}</span><b>+$${l.amount}</b></div>`).join('');
    UI.openModal(`<h2>Round beaten!</h2>
      <p class="sub">You scored ${fmt(R.score)} against a target of ${fmt(R.target)}.</p>
      <div class="cash-lines">${rows}<div class="cash-line total in" style="animation-delay:${cash.lines.length * 130}ms"><span>Cash out</span><b>+$${cash.total}</b></div></div>
      <div class="modal-actions"><button class="btn primary big" id="btn-cash">${E.isFinalWin(S) ? 'Finish the run' : 'To the shop'}</button></div>`, { noClose: true });
    cash.lines.forEach((l, k) => setTimeout(() => SFX.money(), FX.dur(k * 130 + 80)));
    $('#money').textContent = '$' + S.money;
    $('#btn-cash').addEventListener('click', () => {
      UI.closeModal();
      E.leaveCashout(S);
      if (UI.onProgress) UI.onProgress();
      UI.save();
      if (S.phase === 'victory') { UI.renderAll(); UI.showVictory(); return; }
      SFX.ui(); UI.renderAll();
    });
  };
  function statsHTML(S) {
    const st = S.stats;
    return `<div class="over-stats">
      <div><span>Reached</span><b>Ante ${S.ante}</b></div>
      <div><span>Best clear</span><b>${fmt(st.best)}</b></div>
      <div><span>Lines cleared</span><b>${fmt(st.lines)}</b></div>
      <div><span>Clean Sweeps</span><b>${st.sweeps}</b></div>
      <div><span>Board</span><b>${BL.BOARDS[S.boardId].name}</b></div>
      <div><span>Seed</span><b>${S.seed}</b></div>
    </div>`;
  }
  UI.showGameOver = function () {
    const S = UI.S;
    const unlocked = UI.onRunEnd ? UI.onRunEnd('lost') : [];
    const o = S.over || {};
    const why = o.reason === 'locked' ? 'Nothing in your tray could fit on the board.' : 'You ran out of trays before reaching the target.';
    UI.openModal(`<h2>Run over</h2>
      <p class="sub">${why} ${o.target ? 'You had ' + fmt(o.score) + ' of ' + fmt(o.target) + '.' : ''}</p>
      ${statsHTML(S)}
      ${unlocked.length ? `<p class="shop-note">Unlocked: ${unlocked.map(esc).join(', ')}</p>` : ''}
      <div class="modal-actions">
        <button class="btn" id="btn-over-menu">Main menu</button>
        <button class="btn" id="btn-over-same">Same seed again</button>
        <button class="btn primary big" id="btn-over-new">New run</button>
      </div>`, { noClose: true });
    $('#btn-over-menu').addEventListener('click', () => { UI.closeModal(); UI.toTitle(); });
    $('#btn-over-new').addEventListener('click', () => { UI.closeModal(); UI.toSetup(); });
    $('#btn-over-same').addEventListener('click', () => { UI.closeModal(); UI.startRun({ seed: S.seed, boardId: S.boardId, stake: S.stake }); });
  };
  UI.showVictory = function () {
    const S = UI.S;
    const unlocked = UI.onRunEnd ? UI.onRunEnd('won') : [];
    SFX.win();
    const c = { x: innerWidth / 2, y: innerHeight / 3 };
    FX.confetti(c.x, c.y, UI.PCOL.concat(UI.GOLD), 220);
    UI.openModal(`<h2>You beat ante ${C.antes}!</h2>
      <p class="sub">The Collapse is down. Keep going in Endless, where the targets explode.</p>
      ${statsHTML(S)}
      ${unlocked.length ? `<p class="shop-note">Unlocked: ${unlocked.map(esc).join(', ')}</p>` : ''}
      <div class="modal-actions">
        <button class="btn" id="btn-v-menu">Main menu</button>
        <button class="btn" id="btn-v-new">New run</button>
        <button class="btn primary big" id="btn-v-endless">Keep going</button>
      </div>`, { noClose: true });
    $('#btn-v-menu').addEventListener('click', () => { UI.closeModal(); UI.toTitle(); });
    $('#btn-v-new').addEventListener('click', () => { UI.closeModal(); UI.toSetup(); });
    $('#btn-v-endless').addEventListener('click', () => { UI.closeModal(); E.continueEndless(S); UI.renderAll(); UI.save(); });
  };

  UI.openBag = function (pick) {
    const S = UI.S;
    const pile = new Set(S.phase === 'round' ? S.draw : []);
    const sorted = S.bag.slice().sort((a, b) => E.pieceSize(a) - E.pieceSize(b) || a.shape.localeCompare(b.shape) || a.color - b.color);
    const sp = S.bag.filter(p => p.sp).length, fin = S.bag.filter(p => p.fin).length;
    const sub = pick ? pick.sub : (S.phase === 'round' ? `Each tray draws 3 from here. ${S.draw.length} of ${S.bag.length} are still waiting in the pile (faded ones have been drawn).` : 'Each tray draws 3 pieces from your bag. Buy pieces in the shop, or remove weak ones.');
    const m = UI.openModal(`<h2>${esc(pick ? pick.title : 'Your bag')}</h2><p class="sub">${esc(sub)}</p>
      <div class="bag-sum"><span><b>${S.bag.length}</b> pieces</span><span><b>${sp}</b> special</span><span><b>${fin}</b> with a finish</span></div>
      <div class="bag-grid">${sorted.map(p => `<button class="bag-item${pick ? ' pickable' : ''}${!pick && S.phase === 'round' && !pile.has(p.pid) ? ' used' : ''}" data-pid="${p.pid}" data-tip="bagp:${p.pid}">${UI.pieceEl(p, 0, false, 'mini').outerHTML}<span class="bl">${esc(UI.pieceName(p))}</span></button>`).join('')}</div>`, { wide: true });
    if (pick) $$('.bag-item', m).forEach(b => b.addEventListener('click', () => { UI.closeModal(); pick.onPick(+b.dataset.pid); }));
  };
  UI.openLevels = function () {
    const S = UI.S;
    const row = (key, D) => {
      const lv = S.levels[key];
      return `<tr data-tip="clear:${key}"><td>${esc(D.name)}</td><td class="lv">Lv ${lv}</td><td class="c">${D.chips + D.dc * (lv - 1)}</td><td class="m">×${D.mult + D.dm * (lv - 1)}</td><td>${esc(D.desc)}</td></tr>`;
    };
    UI.openModal(`<h2>Clear types</h2><p class="sub">Every clear is one of these. Plans in the shop level them up. Each cleared block also adds ${C.blockChips} Chips.</p>
      <table class="lv-table"><thead><tr><th>Clear</th><th>Level</th><th>Chips</th><th>Mult</th><th>How</th></tr></thead>
      <tbody>${BL.CLEAR_ORDER.map(k => row(k, BL.CLEARS[k])).join('')}${row('flush', Object.assign({}, BL.FLUSH, { name: 'One colour (bonus)' }))}</tbody></table>`, { wide: true });
  };
  UI.openHelp = function () {
    const touch = UI.mobile || matchMedia('(pointer: coarse)').matches;
    const controls = touch ? `<div class="keys">
        <div><b>Drag</b> a piece up onto the board. It floats above your finger so you can see where it lands.</div>
        <div>Or <b>tap</b> a piece, then drag anywhere on the board.</div>
        <div><b>Tap</b> a joker, a boss or the side goal to see what it does.</div>
        <div><b>Tap</b> during scoring to speed it up.</div>
      </div>` : `<div class="keys">
        <div><kbd>Drag</kbd> or <kbd>click</kbd> a piece, then click the board</div>
        <div><kbd>1</kbd>–<kbd>4</kbd> pick a piece, <kbd>arrows</kbd> move, <kbd>Enter</kbd> place</div>
        <div><kbd>R</kbd> or right-click: turn (needs Free Spin)</div>
        <div><kbd>X</kbd> reroll the tray · <kbd>Esc</kbd> drop or cancel</div>
        <div>Click during scoring to speed it up</div>
      </div>`;
    UI.openModal(`<h2>How to play</h2><p class="sub">Block Blast rules, with a roguelite run on top.</p>
      <ol class="help-list">
        <li><div><b>Drag a piece from your tray onto the board.</b> Fill a whole row or column and it clears. You can't turn pieces unless a joker lets you.</div></li>
        <li><div><b>Clears score Chips × Mult.</b> More lines at once, combos and one-colour lines score more. Beat the target before your trays run out.</div></li>
        <li><div><b>Jokers are tiles on the board.</b> Blocks go right on top of them, so they never take up space. Line jokers fire when a cleared line runs through their tile. They fire in reading order: left to right, top to bottom.</div></li>
        <li><div><b>Blocks stay between the 3 rounds of an ante.</b> Leave yourself room for the boss. Each new ante starts with a clean board.</div></li>
        <li><div><b>Bosses break one rule.</b> You can see each ante's boss before you start.</div></li>
        <li><div><b>Spend cash in the shop between rounds.</b> Or save it: you get $1 interest for every $5 you hold (up to $5).</div></li>
      </ol>
      ${controls}`);
  };
  UI.openMenu = function () {
    const S = UI.S;
    const m = UI.openModal(`<h2>Paused</h2><p class="sub">Your run saves automatically.</p>
      <div class="menu-grid">
        <button class="btn primary big" data-close>${BL.icon('play')} Keep playing</button>
        <button class="btn" id="m-bag">${BL.icon('bag')} Bag</button>
        <button class="btn" id="m-levels">${BL.icon('levels')} Clear types</button>
        <button class="btn" id="m-help">${BL.icon('help')} How to play</button>
        <button class="btn" id="m-settings">${BL.icon('gear')} Settings</button>
        <button class="btn" id="m-quit">${BL.icon('home')} Save and quit</button>
        <button class="btn danger" id="m-abandon">Abandon this run</button>
      </div>
      ${S ? UI.runInfoHTML() : ''}`);
    const swap = (fn) => () => { UI.closeModal(); fn(); };
    $('#m-bag', m).addEventListener('click', swap(() => UI.openBag()));
    $('#m-levels', m).addEventListener('click', swap(() => UI.openLevels()));
    $('#m-help', m).addEventListener('click', swap(() => UI.openHelp()));
    $('#m-settings', m).addEventListener('click', swap(() => UI.openSettings()));
    $('#m-quit', m).addEventListener('click', () => { UI.closeModal(); UI.toTitle(); });
    $('#m-abandon', m).addEventListener('click', () => {
      const b = $('#m-abandon', m);
      if (b.dataset.sure) { UI.closeModal(); UI.abandon(); return; }
      b.dataset.sure = '1'; b.textContent = 'Click again to abandon';
    });
  };
  UI.openSettings = function () {
    const P = UI.P, s = P.settings;
    const sw = (id, on) => `<button class="switch" role="switch" id="${id}" aria-checked="${on ? 'true' : 'false'}"></button>`;
    const m = UI.openModal(`<h2>Settings</h2><p class="sub">Saved on this ${UI.mobile ? 'device' : 'computer'}.</p>
      <div class="set-row"><label for="s-vol">Sound volume</label><input type="range" id="s-vol" min="0" max="100" value="${Math.round(s.volume * 100)}"></div>
      <div class="set-row"><label for="s-shake">Screen shake<small>0 turns it off</small></label><input type="range" id="s-shake" min="0" max="100" value="${Math.round(s.shake * 100)}"></div>
      <div class="set-row"><span>Game speed<small>How fast scoring plays out</small></span><div class="seg" id="s-speed">${[1, 1.5, 2, 3].map(v => `<button data-v="${v}" aria-pressed="${s.speed === v}">${v}×</button>`).join('')}</div></div>
      <div class="set-row"><span>Reduce motion<small>Fades instead of movement</small></span>${sw('s-calm', s.calm)}</div>
      <div class="set-row"><span>Vibration<small>Little buzzes on Android phones</small></span>${sw('s-vib', s.vibrate)}</div>
      <div class="set-row"><span>Colour symbols on blocks<small>Shapes as well as colours, for one-colour lines</small></span>${sw('s-sym', s.symbols)}</div>
      <div class="set-row"><span>Unlock everything<small>All boards and stakes, for trying things out</small></span>${sw('s-all', s.unlockAll)}</div>
      <div class="set-row"><span>Reset progress<small>Clears unlocks, stats and the saved run</small></span><button class="btn small danger" id="s-reset">Reset</button></div>`);
    const apply = () => { UI.applySettings(); UI.saveProfile(); };
    $('#s-vol', m).addEventListener('input', (e) => { s.volume = +e.target.value / 100; apply(); });
    $('#s-vol', m).addEventListener('change', () => SFX.ui());
    $('#s-shake', m).addEventListener('input', (e) => { s.shake = +e.target.value / 100; apply(); });
    $$('#s-speed button', m).forEach(b => b.addEventListener('click', () => { s.speed = +b.dataset.v; $$('#s-speed button', m).forEach(x => x.setAttribute('aria-pressed', x === b)); apply(); }));
    const tog = (id, key) => $('#' + id, m).addEventListener('click', (e) => { s[key] = !s[key]; e.currentTarget.setAttribute('aria-checked', s[key]); apply(); });
    tog('s-calm', 'calm'); tog('s-vib', 'vibrate'); tog('s-sym', 'symbols'); tog('s-all', 'unlockAll');
    $('#s-reset', m).addEventListener('click', (e) => {
      const b = e.currentTarget;
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Click again'; return; }
      UI.resetProgress(); UI.closeModal(); UI.toast('Progress reset', 'warn');
    });
  };
  UI.openCollection = function () {
    const P = UI.P;
    const seenJ = Object.assign({}, P.seenJokers, UI.S ? UI.S.seen.jokers : {});
    const seenB = Object.assign({}, P.seenBosses, UI.S ? UI.S.seen.bosses : {});
    const js = BL.JOKER_IDS.slice().sort((a, b) => BL.JOKERS[a].rarity - BL.JOKERS[b].rarity);
    const jHTML = js.map(id => { const D = BL.JOKERS[id], s = seenJ[id]; return `<div class="coll r${D.rarity}${s ? '' : ' unseen'}" ${s ? `data-tip="cj:${id}"` : ''}><div class="jt">${BL.icon(s ? D.icon : 'help')}</div><div><b>${s ? esc(D.name) : '???'}</b><span>${esc(D.desc)}</span></div></div>`; }).join('');
    const bHTML = BL.BOSS_IDS.map(id => { const D = BL.BOSSES[id], s = seenB[id]; return `<div class="coll${s ? '' : ' unseen'}"><div class="jt" style="--rc:var(--mult)">${BL.icon(s ? D.icon : 'help')}</div><div><b>${s ? esc(D.name) : '???'}</b><span>${esc(D.desc)}</span></div></div>`; }).join('');
    const nJ = js.filter(id => seenJ[id]).length, nB = BL.BOSS_IDS.filter(id => seenB[id]).length;
    UI.openModal(`<h2>Collection</h2><p class="sub">Jokers you've seen in a shop and bosses you've met.</p>
      <div class="coll-h">Jokers ${nJ}/${js.length}</div><div class="coll-grid">${jHTML}</div>
      <div class="coll-h">Bosses ${nB}/${BL.BOSS_IDS.length}</div><div class="coll-grid">${bHTML}</div>`, { wide: true });
  };

  UI.initFlow = function () {
    $$('.tool').forEach(b => b.addEventListener('click', () => {
      if (UI.busy) return;
      const k = b.dataset.open;
      if (k === 'bag') UI.openBag();
      else if (k === 'levels') UI.openLevels();
      else if (k === 'help') UI.openHelp();
      else if (k === 'settings') UI.openSettings();
      else if (k === 'menu') UI.openMenu();
    }));
  };
})(window.BL = window.BL || {});
