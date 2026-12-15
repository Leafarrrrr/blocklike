/* Blocklike - boot, profile, save/continue, title and setup screens, debug hooks. */
(function (BL) {
  'use strict';
  const E = BL.engine, FX = BL.fx, SFX = BL.sfx, UI = BL.ui;
  const $ = UI.$, $$ = UI.$$;
  const PKEY = 'blocklike.profile.v1', RKEY = 'blocklike.run.v1';
  const DEFAULTS = {
    settings: { volume: 0.7, shake: 1, speed: 1, calm: false, symbols: true, unlockAll: false, vibrate: true },
    runs: 0, wins: 0, bestAnte: 0, bestScore: 0, maxStake: 0, stakeWins: {},
    unlocked: { standard: true }, seenJokers: {}, seenBosses: {}, lastBoard: 'standard',
  };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  function merge(base, over) {
    for (const k in over) {
      if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object') merge(base[k], over[k]);
      else base[k] = over[k];
    }
    return base;
  }
  function loadProfile() {
    try { return merge(clone(DEFAULTS), JSON.parse(localStorage.getItem(PKEY)) || {}); } catch (e) { return clone(DEFAULTS); }
  }
  UI.saveProfile = function () { try { localStorage.setItem(PKEY, JSON.stringify(UI.P)); } catch (e) { /* storage full or blocked */ } };
  UI.save = function () {
    const S = UI.S; if (!S) return;
    try {
      if (S.phase === 'over') localStorage.removeItem(RKEY);
      else localStorage.setItem(RKEY, JSON.stringify(S));
    } catch (e) { /* ignore */ }
  };
  function loadRun() {
    try {
      const s = JSON.parse(localStorage.getItem(RKEY));
      if (s && s.v === 1 && s.phase !== 'over' && BL.BOARDS[s.boardId]) return E.upgradeSave(s);
    } catch (e) { /* ignore */ }
    return null;
  }

  UI.applySettings = function () {
    const s = UI.P.settings;
    SFX.setVolume(s.volume);
    FX.shakeAmt = s.shake; FX.speed = s.speed; FX.vibrate = s.vibrate !== false;
    FX.calm = !!s.calm || matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.documentElement.classList.toggle('calm', !!s.calm);
    document.body.classList.toggle('no-sym', !s.symbols);
    if ($('#scr-setup').classList.contains('on')) renderSetup();
  };

  const boardOpen = (id) => UI.P.settings.unlockAll || !BL.BOARDS[id].unlock || !!UI.P.unlocked[id];
  const maxStake = () => UI.P.settings.unlockAll ? BL.STAKES.length - 1 : Math.min(BL.STAKES.length - 1, UI.P.maxStake);

  function checkUnlocks() {
    const P = UI.P, u = P.unlocked, newly = [];
    const want = {
      donut: P.bestAnte >= 3,
      loft: P.bestAnte >= 5,
      twin: P.wins >= 1,
      woodoku: Object.keys(P.stakeWins).some(k => +k >= 1 && P.stakeWins[k] > 0),
    };
    for (const id in want) if (want[id] && !u[id]) { u[id] = true; newly.push(BL.BOARDS[id].name + ' board'); }
    return newly;
  }
  function absorbRun() {
    const S = UI.S, P = UI.P;
    P.bestAnte = Math.max(P.bestAnte, S.ante);
    Object.assign(P.seenJokers, S.seen.jokers);
    Object.assign(P.seenBosses, S.seen.bosses);
    if (S.stats.best > P.bestScore) P.bestScore = S.stats.best;
  }
  UI.onProgress = function () {
    absorbRun();
    checkUnlocks().forEach(n => UI.toast('Unlocked: ' + n, 'gold', 3600));
    UI.saveProfile();
  };
  UI.onRunEnd = function (kind) {
    const S = UI.S, P = UI.P;
    absorbRun();
    const before = maxStake();
    if (kind === 'won' && !S.wonCounted) {
      S.wonCounted = true;
      P.wins++;
      P.stakeWins[S.stake] = (P.stakeWins[S.stake] || 0) + 1;
      P.maxStake = Math.max(P.maxStake, Math.min(BL.STAKES.length - 1, S.stake + 1));
    }
    const newly = checkUnlocks();
    if (maxStake() > before) newly.push(BL.STAKES[maxStake()].name + ' stake');
    UI.saveProfile();
    if (kind === 'lost') { try { localStorage.removeItem(RKEY); } catch (e) { /* ignore */ } }
    else UI.save();
    return newly;
  };

  // ---------------------------------------------------------------- screens
  function show(name) {
    $$('.screen').forEach(s => s.classList.toggle('on', s.id === 'scr-' + name));
    UI.hideTip(); UI.hint(null);
  }
  UI.toTitle = function () { UI.closeAllModals(); UI.endCarry(); show('title'); renderTitle(); };
  UI.toSetup = function () { UI.closeAllModals(); show('setup'); renderSetup(); };
  UI.startRun = function (opts) {
    UI.closeAllModals();
    UI.S = E.newRun(opts);
    UI.P.runs++; UI.P.lastBoard = opts.boardId || 'standard';
    UI.saveProfile();
    UI.view = { clearName: '', clearSub: '', chips: 0, mult: 0, lastTotal: '' };
    show('game');
    UI.renderAll();
    UI.save();
    if (UI.P.runs <= 1) setTimeout(() => UI.toast(UI.mobile ? 'New here? Menu → How to play' : 'New here? Press Help (top right) for the rules in 6 lines.', 'gold', 5000), 600);
  };
  UI.abandon = function () { try { localStorage.removeItem(RKEY); } catch (e) { /* ignore */ } UI.S = null; UI.toTitle(); };
  UI.resetProgress = function () {
    const keep = UI.P.settings;
    try { localStorage.removeItem(PKEY); localStorage.removeItem(RKEY); } catch (e) { /* ignore */ }
    UI.P = clone(DEFAULTS); UI.P.settings = keep;
    UI.saveProfile();
    UI.S = null;
    UI.toTitle();
  };
  function continueRun() {
    const s = loadRun(); if (!s) { renderTitle(); return; }
    UI.S = s;
    UI.view = { clearName: '', clearSub: '', chips: 0, mult: 0, lastTotal: '' };
    show('game');
    UI.renderAll();
    if (s.phase === 'cashout') UI.showCashout();
    else if (s.phase === 'victory') UI.showVictory();
  }

  function renderTitle() {
    const logo = $('#logo');
    if (!logo.children.length) {
      'BLOCKLIKE'.split('').forEach((ch, k) => {
        if (k === 5) { const br = document.createElement('i'); br.className = 'logo-br'; logo.appendChild(br); }
        const s = document.createElement('span');
        s.className = 'lt bevel' + (FX.calm ? '' : ' drop');
        s.style.setProperty('--kc', `var(--k${[0, 1, 2, 3, 4, 3, 2, 1, 0][k]})`);
        s.style.animationDelay = (k * 55) + 'ms';
        s.textContent = ch;
        s.addEventListener('animationend', () => s.classList.remove('drop'), { once: true });
        logo.appendChild(s);
      });
    }
    const saved = loadRun();
    const cb = $('#btn-continue');
    cb.hidden = !saved;
    if (saved) cb.textContent = 'Continue run · Ante ' + saved.ante + ' · ' + BL.BOARDS[saved.boardId].name;
    const P = UI.P;
    $('#title-stats').innerHTML = P.runs ? `<span><b>${P.runs}</b>runs</span><span><b>${P.wins}</b>wins</span><span><b>${P.bestAnte}</b>best ante</span><span><b>${BL.fmt(P.bestScore)}</b>best clear</span>` : '';
  }

  let pickBoard = null, pickStake = 0;
  function miniBoard(id) {
    const g = E.geo(id);
    let html = `<div class="mini-board" style="--mw:${g.W}">`;
    for (let i = 0; i < g.N; i++) {
      const r = Math.floor(i / g.W), c = i % g.W;
      const cls = g.room[i] < 0 ? 'v' : g.solid[i] ? 's' : (g.boxes && (Math.floor(r / 3) + Math.floor(c / 3)) % 2 === 1) ? 'a' : '';
      html += `<i class="${cls}"></i>`;
    }
    return html + '</div>';
  }
  function renderSetup() {
    if (!pickBoard) pickBoard = UI.P.lastBoard || 'standard';
    if (!boardOpen(pickBoard)) pickBoard = 'standard';
    pickStake = Math.min(pickStake, maxStake());
    $('#board-pick').innerHTML = BL.BOARD_ORDER.map(id => {
      const B = BL.BOARDS[id], open = boardOpen(id);
      return `<button class="bcard${open ? '' : ' locked'}" data-board="${id}" aria-pressed="${id === pickBoard}"${open ? '' : ' aria-disabled="true"'}>
        ${miniBoard(id)}<span class="bname">${B.name}</span><span class="bblurb">${B.blurb}</span>
        ${open ? '' : `<span class="block-req">${BL.icon('lock')} ${B.unlock.text}</span>`}</button>`;
    }).join('');
    $('#stake-pick').innerHTML = BL.STAKES.map((s, k) => `<button class="stake" data-stake="${k}" aria-pressed="${k === pickStake}"${k > maxStake() ? ' disabled title="Win on the stake before it to unlock"' : ''}>${s.name}</button>`).join('');
    const rules = BL.STAKES.slice(1, pickStake + 1).map(s => s.desc);
    $('#stake-desc').textContent = rules.length ? rules.join(' ') : BL.STAKES[0].desc + ' Win a run to unlock the next stake.';
  }

  // ---------------------------------------------------------------- debug helpers (used by automated tests)
  BL.debug = {
    get state() { return UI.S; },
    async step() {
      const S = UI.S;
      if (!S || UI.busy) return false;
      const mb = $('.modal-back');
      if (mb) { const b = mb.querySelector('.btn.primary, .btn.go'); if (b) { b.click(); await FX.wait(30); return true; } return false; }
      if (S.phase === 'intro') { await UI.startRound(); return true; }
      if (S.phase === 'round') {
        if (S.round.locked) {
          if (S.round.rerolls > 0) { await UI.reroll(); return true; }
          const k = S.items.findIndex(x => BL.LOCK_HELPERS.includes(x.id));
          if (k < 0) return false;
          const id = S.items[k].id;
          const ev = E.useItem(S, k, id === 'flip' ? S.tray.findIndex(Boolean) : S.blocks.findIndex(Boolean));
          if (ev) await UI.play(ev); else S.items.splice(k, 1);
          return true;
        }
        const m = E.bestMove(S);
        if (!m) return false;
        S.tray[m.slot].rot = m.rot;
        UI.lastPlaceCells = E.canPlace(S, m.slot, m.r, m.c).cells;
        const ev = E.place(S, m.slot, m.r, m.c);
        await UI.play(ev);
        return true;
      }
      if (S.phase === 'shop') {
        if (S.pack) { UI.closePack && UI.closePack(true); E.skipPack(S); }
        S.shop.jokers.forEach((o, k) => {
          if (!o.sold && S.money >= o.cost && S.jokers.length < BL.CONST.maxJokers && !S.pendingJoker) {
            const r = E.buy(S, 'jokers', k);
            if (r.ok) { const free = E.freeJokerCells(S); E.placeJoker(S, S.pendingJoker, free[Math.floor(free.length / 2)]); }
          }
        });
        UI.hint(null);
        UI.nextRound();
        return true;
      }
      return false;
    },
    async auto(n) { for (let k = 0; k < (n || 50); k++) { if (!(await BL.debug.step())) return k; } return n; },
    give(id) {
      const S = UI.S; const free = E.freeJokerCells(S);
      if (!BL.JOKERS[id] || !free.length) return false;
      S.jokers.push({ uid: S.nextUid++, id, cell: free[Math.floor(free.length / 2)], data: JSON.parse(JSON.stringify(BL.JOKERS[id].data || {})) });
      UI.renderAll(); return true;
    },
    money(n) { UI.S.money = n; UI.renderAll(); },
  };

  // ---------------------------------------------------------------- boot
  function boot() {
    UI.P = loadProfile();
    UI.applyLayout();
    FX.init();
    UI.initCore();
    UI.initFlow();
    UI.applySettings();
    $('#btn-new').addEventListener('click', () => { SFX.unlock(); SFX.ui(); UI.toSetup(); });
    $('#btn-continue').addEventListener('click', () => { SFX.unlock(); SFX.ui(); continueRun(); });
    $('#btn-howto').addEventListener('click', () => UI.openHelp());
    $('#btn-collection').addEventListener('click', () => UI.openCollection());
    $('#btn-settings-t').addEventListener('click', () => UI.openSettings());
    $('#btn-setup-back').addEventListener('click', () => UI.toTitle());
    $('#btn-start').addEventListener('click', () => {
      SFX.unlock(); SFX.ui();
      const seed = $('#seed-in').value.trim();
      UI.startRun({ seed: seed || undefined, boardId: pickBoard, stake: pickStake });
    });
    $('#board-pick').addEventListener('click', (e) => {
      const b = e.target.closest('.bcard'); if (!b) return;
      if (!boardOpen(b.dataset.board)) { UI.toast(BL.BOARDS[b.dataset.board].unlock.text + ' to unlock this board', 'warn'); return; }
      pickBoard = b.dataset.board; SFX.ui(); renderSetup();
    });
    $('#stake-pick').addEventListener('click', (e) => {
      const b = e.target.closest('.stake'); if (!b || b.disabled) return;
      pickStake = +b.dataset.stake; SFX.ui(); renderSetup();
    });
    addEventListener('pointerdown', () => SFX.unlock(), { once: true });
    addEventListener('keydown', () => SFX.unlock(), { once: true });
    // iPhones only let sound start from a finished tap, so keep trying on every tap until it's running.
    addEventListener('touchend', () => SFX.unlock(), { passive: true });
    addEventListener('click', () => SFX.unlock());
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (UI.S && $('#scr-game').classList.contains('on')) UI.renderAll(); });
    // Offline play and "Add to Home Screen" (only on the real https site, never from a local file).
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { /* offline cache is optional */ }));
    }
    UI.toTitle();
  }
  boot();
})(window.BL = window.BL || {});
