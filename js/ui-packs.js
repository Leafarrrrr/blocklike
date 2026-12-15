/* Blocklike - booster packs: the packet art in the shop and the opening show (choose N of M, or skip). */
(function (BL) {
  'use strict';
  const E = BL.engine, FX = BL.fx, SFX = BL.sfx, C = BL.CONST, UI = BL.ui;
  const $ = UI.$, $$ = UI.$$, esc = UI.esc;

  // ---------------------------------------------------------------- art
  const bev = (k, extra) => `<i class="bevel k${k}${extra ? ' ' + extra : ''}"></i>`;
  function emblem(type) {
    if (type === 'block') return `<span class="em-blocks">${bev(0)}${bev(1)}<i></i>${bev(3)}</span>`;
    if (type === 'joker') return `<span class="em-toks"><i class="t r1">${BL.icon('spot')}</i><i class="t r3">${BL.icon('crown')}</i><i class="t r2">${BL.icon('amp')}</i></span>`;
    if (type === 'plan') return planDiagram('cross', 'em-plan');
    return `<span class="em-work">${BL.icon('gear')}${BL.icon('sparkle', 'sp')}</span>`;
  }
  UI.packetHTML = function (type, size) {
    const P = BL.PACKS[type], Z = BL.PACK_SIZES[size];
    const words = P.name.split(' ');
    return `<div class="packet t-${type} z-${size}" aria-hidden="true">
      <span class="pk-in">${Z.name ? `<span class="pk-size">${Z.name}</span>` : '<span></span>'}<span class="pk-em">${emblem(type)}</span>
      <span class="pk-name">${words[0]}<small>${words.slice(1).join(' ')}</small></span><i class="pk-shine"></i></span></div>`;
  };
  // A little 4x4 board showing which lines a clear type needs.
  const PLAN_LINES = {
    line: { rows: [1], cols: [] }, double: { rows: [1, 2], cols: [] }, cross: { rows: [1], cols: [2] },
    triple: { rows: [0, 1, 2], cols: [] }, mega: { rows: [0, 1, 2], cols: [3] }, hashtag: { rows: [1, 2], cols: [1, 2] },
    sweep: { all: true }, flush: { rows: [1], cols: [], one: true },
  };
  function planDiagram(clear, cls) {
    const L = PLAN_LINES[clear] || PLAN_LINES.line;
    let html = `<span class="pdia ${cls || ''}">`;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const lit = L.all || L.rows.includes(r) || L.cols.includes(c);
      html += lit ? bev(L.all ? 1 : L.one ? 4 : (r * 3 + c) % 5) : '<i></i>';
    }
    return html + '</span>';
  }
  UI.planDiagram = planDiagram;

  function cardFace(o) {
    const S = UI.S;
    switch (o.kind) {
      case 'joker': {
        const D = BL.JOKERS[o.id];
        return { art: `<span class="pc-tok r${D.rarity}" data-j="${o.id}">${UI.jokerPic(o.id)}</span>`, name: D.name, tag: BL.RARITY[D.rarity] + ' joker', r: D.rarity,
          desc: D.desc, meta: BL.RARITY[D.rarity] + ' · ' + BL.TRIGGER_TEXT[D.trigger] };
      }
      case 'piece': {
        const p = o.piece;
        return { art: UI.pieceEl(p, 0, false, 'card-p' + (E.pieceSize(p) === 1 || p.sp === 'liquid' ? ' one' : '')).outerHTML, name: UI.pieceName(p),
          tag: E.pieceSize(p) + ' cell' + (E.pieceSize(p) > 1 ? 's' : '') + ' · ' + BL.COLORS[p.color].name,
          desc: (UI.pieceDesc(p) || 'A plain piece.') + ' Goes into your bag.', meta: 'Piece for your bag' };
      }
      case 'plan': {
        const D = o.clear === 'flush' ? BL.FLUSH : BL.CLEARS[o.clear], lv = S.levels[o.clear];
        return { art: planDiagram(o.clear), name: D.name, tag: 'Level ' + lv + ' → ' + (lv + 1),
          desc: D.desc + ' Gets +' + D.dc + ' Chips and +' + D.dm + ' Mult.', meta: 'Plan · upgrades a clear type' };
      }
      case 'item': {
        const D = BL.ITEMS[o.id];
        return { art: `<span class="pc-disc">${BL.icon(o.id)}</span>`, name: D.name, tag: 'Item', desc: D.desc + ' One use, in any round.', meta: 'Item · ' + S.items.length + '/' + C.maxItems + ' slots used' };
      }
      case 'tool': {
        const F = BL.FINISHES[o.fin];
        return { art: UI.pieceEl(o.piece, 0, false, 'card-p' + (E.pieceSize(o.piece) === 1 ? ' one' : '')).outerHTML + `<span class="pc-fin">${esc(F.name)}</span>`,
          name: BL.TOOLS[o.fin].name, tag: F.name + ' finish', desc: 'Your ' + UI.shapeName(o.piece.shape) + ' gets the ' + F.name + ' finish: ' + F.desc, meta: 'Finish for a piece in your bag' };
      }
    }
    return { art: '', name: '?', tag: '', desc: '', meta: '' };
  }
  function cardHTML(o, i, n, rowCount) {
    const f = cardFace(o);
    const mid = (n - 1) / 2, d = i - mid;
    const fan = rowCount === 1 ? `--rot:${(d * 3.2).toFixed(1)}deg;--arc:${(d * d * 3.5).toFixed(1)}px;` : '';
    return `<button class="pcard k-${o.kind}${f.r ? ' r' + f.r : ''}${o.taken ? ' taken' : ''}" data-i="${i}" style="${fan}--d:${(i * 0.37).toFixed(2)}s" aria-label="${esc(f.name)}: ${esc(f.desc)}">
      <span class="pc-fly"><span class="pc-idle"><span class="pc-inner">
        <span class="pc-face"><span class="pc-art">${f.art}</span><span class="pc-name">${esc(f.name)}</span><span class="pc-tag">${esc(f.tag)}</span></span>
        <span class="pc-back"></span>
      </span></span></span></button>`;
  }

  // ---------------------------------------------------------------- the opening show
  let stage = null, sel = -1, opening = false;
  const dest = (o) => {
    const S = UI.S;
    if (!o) return null;
    if (o.kind === 'joker') return { icon: 'crown', label: 'Your board', n: S.jokers.length + '/' + C.maxJokers };
    if (o.kind === 'plan') return { icon: 'levels', label: 'Clear types', n: '' };
    if (o.kind === 'item') return { icon: o.id, label: 'Items', n: S.items.length + '/' + C.maxItems };
    return { icon: 'bag', label: 'Your bag', n: S.bag.length };
  };
  function updateHead() {
    const pk = UI.S.pack; if (!pk || !stage) return;
    const total = BL.PACK_SIZES[pk.size].pick, got = total - pk.left;
    $('#ps-sub', stage).innerHTML = got ? `Choose <b>${pk.left}</b> more` : `Choose <b>${pk.left}</b> of ${pk.offers.length}`;
  }
  function updateDock(o) {
    const pk = UI.S.pack;
    const d = dest(o || (sel >= 0 && pk ? pk.offers[sel] : null) || (pk ? pk.offers.find(x => !x.taken) : null));
    const el = stage && $('#ps-dock', stage); if (!el || !d) return;
    el.innerHTML = `${BL.icon(d.icon)}<span>${d.label}</span>${d.n !== '' ? `<b>${d.n}</b>` : ''}`;
  }
  function updateInfo() {
    const S = UI.S, pk = S.pack, el = stage && $('#ps-info', stage); if (!el) return;
    const o = pk && sel >= 0 ? pk.offers[sel] : null;
    if (!o) { el.innerHTML = `<p class="pi-hint">${UI.mobile ? 'Tap' : 'Click'} a card to look at it.</p>`; el.classList.remove('on'); return; }
    const f = cardFace(o), why = E.packTakeBlocked(S, o);
    el.innerHTML = `<div class="pi-text"><div class="pi-name">${esc(f.name)}</div><div class="pi-meta">${esc(f.meta)}</div><p>${esc(f.desc)}</p></div>
      <div class="pi-act"><button class="btn go big" id="ps-take"${why ? ' aria-disabled="true"' : ''}>${BL.icon('check')} Take</button>${why ? `<div class="cant">${esc(why)}</div>` : ''}</div>`;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    $('#ps-take', el).addEventListener('click', take);
  }
  function layout() {
    const pk = UI.S.pack, box = $('#ps-cards', stage), n = pk.offers.length;
    const mob = UI.mobile, W = innerWidth, H = innerHeight;
    const cols = mob && n >= 4 ? Math.ceil(n / 2) : n, rows = Math.ceil(n / cols);
    const gap = mob ? 10 : 18;
    const availH = H - (mob ? 330 : 360);
    let cw = Math.min(mob ? 128 : 176, (Math.min(W, 1100) - 28 - gap * (cols - 1)) / cols);
    cw = Math.min(cw, (availH - gap * (rows - 1)) / rows / 1.4);
    box.style.setProperty('--cols', cols); box.style.setProperty('--gap', gap + 'px');
    box.style.setProperty('--cw', Math.floor(Math.max(72, cw)) + 'px');
    return rows;
  }
  function build(fresh) {
    const S = UI.S, pk = S.pack;
    sel = -1;
    UI.hideTip();
    stage = document.createElement('div');
    stage.className = 'pack-stage t-' + pk.type + (fresh ? ' opening' : '');
    stage.setAttribute('role', 'dialog'); stage.setAttribute('aria-modal', 'true'); stage.setAttribute('aria-label', pk.name);
    stage.innerHTML = `<div class="ps-rays" aria-hidden="true"></div>
      <div class="ps-head"><h2 class="ps-title">${esc(pk.name)}</h2><div class="ps-sub" id="ps-sub"></div></div>
      <div class="ps-cards" id="ps-cards"></div>
      <div class="ps-info" id="ps-info"></div>
      <div class="ps-foot"><div class="ps-dock" id="ps-dock"></div><button class="btn" id="ps-skip">Skip ${BL.icon('arrow')}</button></div>`;
    document.body.appendChild(stage);
    const n = pk.offers.length;
    const rows = layout();
    $('#ps-cards', stage).innerHTML = pk.offers.map((o, i) => cardHTML(o, i, n, rows)).join('');
    $$('.pcard', stage).forEach(c => {
      c.addEventListener('click', () => onCard(+c.dataset.i));
      if (matchMedia('(pointer: fine)').matches) { c.addEventListener('pointermove', tilt); c.addEventListener('pointerleave', untilt); }
    });
    $('#ps-skip', stage).addEventListener('click', onSkip);
    updateHead(); updateInfo(); updateDock();
  }
  function tilt(ev) {
    const c = ev.currentTarget, r = c.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width - 0.5, y = (ev.clientY - r.top) / r.height - 0.5;
    c.style.setProperty('--tx', (-y * 16).toFixed(1) + 'deg'); c.style.setProperty('--ty', (x * 18).toFixed(1) + 'deg');
    c.style.setProperty('--gx', ((x + 0.5) * 100).toFixed(0) + '%'); c.style.setProperty('--gy', ((y + 0.5) * 100).toFixed(0) + '%');
  }
  function untilt(ev) { const c = ev.currentTarget; c.style.removeProperty('--tx'); c.style.removeProperty('--ty'); }

  UI.openPackAt = async function (idx) {
    const S = UI.S;
    if (UI.busy || S.pack || stage) return;
    const pkEl = $(`.pack-offer[data-k="${idx}"] .packet`);
    const from = pkEl ? pkEl.getBoundingClientRect() : null;
    const r = E.openPack(S, idx);
    if (!r.ok) { UI.toast(r.why, 'warn'); SFX.bad(); return; }
    SFX.buy(); FX.haptic(12);
    UI.save();
    opening = true;
    build(true);
    UI.renderAll();
    try { await openShow(from); } finally { opening = false; }
  };
  UI.resumePack = function () {
    if (!UI.S || !UI.S.pack || stage || opening || UI.S.phase !== 'shop') return;
    build(false);
    stage.classList.add('ready');
  };
  UI.closePack = function () { if (stage) { stage.remove(); stage = null; } sel = -1; };

  async function openShow(from) {
    UI.busy = true; FX.skip = false;
    const pk = UI.S.pack, cards = $$('.pcard', stage);
    cards.forEach(c => c.classList.add('down', 'hide'));
    const P = document.createElement('div');
    P.className = 'ps-packet';
    P.innerHTML = UI.packetHTML(pk.type, pk.size);
    stage.appendChild(P);
    const pr = P.getBoundingClientRect(), cx = pr.left + pr.width / 2, cy = pr.top + pr.height / 2;
    const calm = FX.calm;
    // 1. the packet flies from the shop to the middle
    if (from && from.width && !calm) {
      const dx = from.left + from.width / 2 - cx, dy = from.top + from.height / 2 - cy, s = from.width / pr.width;
      await P.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: 'translate(0, -10px) scale(1.06)', offset: 0.75 }, { transform: 'none' }],
        { duration: FX.dur(440), easing: 'cubic-bezier(.23,1,.32,1)' }).finished.catch(() => {});
    } else await FX.wait(120);
    // 2. it rattles, harder each time
    if (!calm) {
      for (let k = 0; k < 3; k++) {
        SFX.rattle(k); FX.haptic(6 + k * 4);
        const a = 5 + k * 3, s = 1 + k * 0.03;
        await P.animate([{ transform: `rotate(0) scale(${s})` }, { transform: `rotate(${-a}deg) scale(${s + 0.02})` }, { transform: `rotate(${a}deg) scale(${s + 0.03})` }, { transform: `rotate(0) scale(${s + 0.04})` }],
          { duration: FX.dur(150 - k * 20), easing: 'ease-in-out' }).finished.catch(() => {});
        await FX.wait(70 - k * 15);
      }
    }
    // 3. it bursts open: the sealed top tears off
    SFX.tear(); FX.haptic([18, 30, 40]); FX.shake(0.32);
    P.classList.add('torn');
    const lid = document.createElement('div'); lid.className = 'ps-lid'; P.appendChild(lid);
    lid.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(-40px, -150px) rotate(-38deg)', opacity: 0 }],
      { duration: FX.dur(calm ? 1 : 620), easing: 'cubic-bezier(.23,1,.32,1)', fill: 'forwards' });
    const flash = document.createElement('div'); flash.className = 'ps-flash'; stage.appendChild(flash);
    setTimeout(() => flash.remove(), FX.dur(520));
    const col = getComputedStyle(stage).getPropertyValue('--pc').trim() || '#ffffff';
    FX.burst(cx, cy - pr.height * 0.3, col, 30, { speed: 560, up: 260, size: 10 });
    FX.burst(cx, cy - pr.height * 0.3, UI.GOLD, 22, { speed: 460, up: 200, size: 7 });
    FX.burst(cx, cy - pr.height * 0.3, '#ffffff', 12, { speed: 360, up: 160, size: 5, shape: 'dot' });
    stage.classList.add('burst');
    // 4. the cards fly out of the packet to their places, face down
    cards.forEach((c, i) => {
      const r = c.getBoundingClientRect();
      const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
      c.classList.remove('hide');
      c.querySelector('.pc-fly').animate([
        { transform: `translate(${dx}px, ${dy}px) scale(.25) rotate(${(i - cards.length / 2) * 14}deg)`, opacity: 0 },
        { opacity: 1, offset: 0.15 },
        { transform: `translate(${dx * 0.15}px, ${dy * 0.15 - 30}px) scale(1.08) rotate(${(i - cards.length / 2) * -3}deg)`, offset: 0.7 },
        { transform: 'none', opacity: 1 },
      ], { duration: FX.dur(calm ? 1 : 560), delay: FX.dur(calm ? 0 : 70 * i), easing: 'cubic-bezier(.23,1,.32,1)', fill: 'backwards' });
      if (!calm) setTimeout(() => SFX.whoosh(), FX.dur(70 * i));
    });
    P.animate([{ opacity: 1, transform: 'scale(1.12)' }, { opacity: 0, transform: 'translateY(90px) scale(.6) rotate(8deg)' }],
      { duration: FX.dur(420), easing: 'cubic-bezier(.55,0,1,.45)', fill: 'forwards' });
    await FX.wait(calm ? 80 : 560 + 70 * cards.length);
    P.remove();
    // 5. they flip face up, one by one
    for (let i = 0; i < cards.length; i++) {
      cards[i].classList.remove('down'); cards[i].classList.add('flipin');
      SFX.flip(i);
      const r = cards[i].getBoundingClientRect();
      if (!calm) FX.burst(r.left + r.width / 2, r.top + r.height / 2, UI.GOLD, 5, { speed: 180, size: 5, up: 60 });
      await FX.wait(calm ? 0 : 110);
    }
    await FX.wait(calm ? 0 : 240);
    if (stage) { stage.classList.remove('opening', 'burst'); stage.classList.add('ready'); }
    UI.busy = false; FX.skip = false;
  }

  function onCard(i) {
    if (UI.busy || !stage || !stage.classList.contains('ready')) return;
    const o = UI.S.pack && UI.S.pack.offers[i]; if (!o || o.taken) return;
    if (sel === i) { take(); return; }
    sel = i;
    $$('.pcard', stage).forEach(c => c.classList.toggle('sel', +c.dataset.i === i));
    stage.classList.add('has-sel');
    SFX.pick(); FX.haptic(6);
    updateInfo(); updateDock();
  }
  async function take() {
    const S = UI.S, i = sel; if (i < 0 || UI.busy || !stage) return;
    const card = $(`.pcard[data-i="${i}"]`, stage);
    const o = S.pack.offers[i];
    const why = E.packTakeBlocked(S, o);
    if (why) { UI.toast(why, 'warn'); SFX.bad(); FX.pop(card, 'nope', 320); return; }
    const r = E.takeFromPack(S, i);
    if (!r.ok) { UI.toast(r.why, 'warn'); SFX.bad(); return; }
    UI.busy = true; FX.skip = false;
    sel = -1; stage.classList.remove('has-sel');
    SFX.take(); FX.haptic([10, 30, 16]);
    updateDock(r.offer);
    const dock = $('#ps-dock', stage);
    const a = card.getBoundingClientRect(), b = dock.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2, bx = b.left + b.width / 2, by = b.top + b.height / 2;
    FX.burst(ax, ay, UI.GOLD, 16, { speed: 340, size: 7 });
    card.classList.remove('sel'); card.classList.add('going'); stage.classList.add('taking');
    await card.querySelector('.pc-fly').animate([
      { transform: 'none' },
      { transform: 'translateY(-28px) scale(1.14) rotate(-5deg)', offset: 0.28 },
      { transform: `translate(${bx - ax}px, ${by - ay}px) scale(.16) rotate(22deg)`, opacity: 0.25 },
    ], { duration: FX.dur(FX.calm ? 1 : 560), easing: 'cubic-bezier(.77,0,.175,1)', fill: 'forwards' }).finished.catch(() => {});
    card.classList.add('taken'); stage.classList.remove('taking');
    FX.pop(dock, 'bump', 380);
    FX.burst(bx, by, UI.GOLD, 12, { speed: 240, size: 6 });
    updateDock(r.offer);
    FX.float(takenText(r.offer), bx, by - 34, 'label', { rise: 26, dur: 1000 });
    UI.save();
    UI.busy = false;
    if (r.done || !UI.S.pack) await close();
    else { updateHead(); updateInfo(); updateDock(); }
  }
  function takenText(o) {
    const S = UI.S;
    if (o.kind === 'plan') { const D = o.clear === 'flush' ? BL.FLUSH : BL.CLEARS[o.clear]; return D.name + ' lv ' + S.levels[o.clear] + '!'; }
    if (o.kind === 'joker') return 'New joker!';
    if (o.kind === 'item') return BL.ITEMS[o.id].name + ' ready';
    if (o.kind === 'tool') return 'Now ' + BL.FINISHES[o.fin].name + '!';
    return '+1 piece';
  }
  function onSkip() {
    if (UI.busy || !stage) return;
    E.skipPack(UI.S); UI.save();
    SFX.whoosh();
    close();
  }
  async function close() {
    if (!stage) return;
    UI.busy = true;
    const left = $$('.pcard:not(.taken)', stage);
    left.forEach((c, k) => c.querySelector('.pc-fly').animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${70 + k * 6}px) rotate(${k % 2 ? 9 : -9}deg) scale(.9)`, opacity: 0 }],
      { duration: FX.dur(FX.calm ? 1 : 320), delay: FX.dur(FX.calm ? 0 : k * 45), easing: 'cubic-bezier(.55,0,1,.45)', fill: 'forwards' }));
    await FX.wait(FX.calm ? 0 : 280 + left.length * 45);
    stage.classList.add('closing');
    await FX.wait(FX.calm ? 0 : 220);
    UI.closePack();
    UI.busy = false; FX.skip = false;
    UI.renderAll(); UI.save();
    FX.pop($('#money'), 'pop', 360);
    const S = UI.S;
    if (S.pendingJoker) {
      const J = S.jokers.find(j => j.uid === S.pendingJoker);
      UI.hint('Place your ' + BL.JOKERS[J.id].name + ': ' + (UI.mobile ? 'tap' : 'click') + ' any tile on the board.');
      if (UI.mobile) $('#board-wrap').scrollIntoView({ behavior: FX.calm ? 'auto' : 'smooth', block: 'center' });
    }
  }
  addEventListener('resize', () => { if (stage && UI.S && UI.S.pack) layout(); });
})(window.BL = window.BL || {});
