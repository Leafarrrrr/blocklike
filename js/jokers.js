/* Blocklike - jokers. They're tiles on the board floor: blocks go on top of them, they never take up space,
   and they fire in reading order (left to right, top to bottom) when you clear. */
(function (BL) {
  'use strict';

  // trigger: 'line' = fires when a cleared line runs through its tile
  //          'near' = cares about what's around it
  //          'always' = fires on every clear
  //          'passive' = changes the rules while it's on the board
  BL.JOKERS = {
    // ---------- Common ----------
    spotlight: {
      name: 'Spotlight', rarity: 1, cost: 4, trigger: 'line', icon: 'spot',
      desc: '+6 Mult for each cleared line through it.',
      onLine(ctx, J, k) { ctx.addMult(6 * k, J); },
    },
    chipstack: {
      name: 'Chip Stack', rarity: 1, cost: 4, trigger: 'line', icon: 'stack',
      desc: '+40 Chips for each cleared line through it.',
      onLine(ctx, J, k) { ctx.addChips(40 * k, J); },
    },
    piggy: {
      name: 'Piggy Bank', rarity: 1, cost: 4, trigger: 'line', icon: 'coin',
      desc: '+$1 for each cleared line through it.',
      onLine(ctx, J, k) { ctx.addMoney(k, J); },
    },
    corner: {
      name: 'Corner Office', rarity: 1, cost: 4, trigger: 'always', icon: 'corner',
      desc: '+40 Chips for each cleared corner block.',
      onScore(ctx, J) { const n = ctx.blocks.filter(b => ctx.isCorner(b.i)).length; if (n) ctx.addChips(40 * n, J); },
    },
    biggame: {
      name: 'Big Game', rarity: 1, cost: 4, trigger: 'always', icon: 'big',
      desc: '+35 Chips when the piece you placed has 5 or more cells.',
      onScore(ctx, J) { if (ctx.pieceSize >= 5) ctx.addChips(35, J); },
    },
    smallwonder: {
      name: 'Small Wonder', rarity: 1, cost: 4, trigger: 'always', icon: 'small',
      desc: '+6 Mult when the piece you placed has 1 or 2 cells.',
      onScore(ctx, J) { if (ctx.pieceSize > 0 && ctx.pieceSize <= 2) ctx.addMult(6, J); },
    },
    painter: {
      name: 'Painter', rarity: 1, cost: 5, trigger: 'always', icon: 'brush',
      desc: '+5 Mult for each one-colour line you clear.',
      onScore(ctx, J) { if (ctx.flushCount) ctx.addMult(5 * ctx.flushCount, J); },
    },
    reroller: {
      name: 'Spare Hands', rarity: 1, cost: 4, trigger: 'passive', icon: 'reroll',
      desc: '+1 reroll each round.', mods: { rerolls: 1 },
    },
    crystal: {
      name: 'Crystal Ball', rarity: 1, cost: 5, trigger: 'passive', icon: 'ball',
      desc: 'Shows your next tray.', mods: { crystal: true },
    },
    allowance: {
      name: 'Allowance', rarity: 1, cost: 4, trigger: 'passive', icon: 'wallet',
      desc: '+$2 at the end of each round.',
      onRoundEnd() { return 2; },
    },
    neighbour: {
      name: 'Good Neighbour', rarity: 1, cost: 5, trigger: 'near', icon: 'house',
      desc: '+3 Mult for each cleared block on it or next to it.',
      onScore(ctx, J) { const n = ctx.blocks.filter(b => b.i === J.cell || ctx.touches(J.cell, b.i)).length; if (n) ctx.addMult(3 * n, J); },
    },
    lonewolf: {
      name: 'Lone Wolf', rarity: 1, cost: 4, trigger: 'always', icon: 'one',
      desc: '+12 Mult when you clear exactly one line.',
      onScore(ctx, J) { if (ctx.n === 1) ctx.addMult(12, J); },
    },
    hermit: {
      name: 'Hermit', rarity: 1, cost: 4, trigger: 'near', icon: 'hermit',
      desc: '+10 Mult on every clear if no other joker touches it.',
      onScore(ctx, J) { if (ctx.jokerNeighbours(J.cell) === 0) ctx.addMult(10, J); },
    },

    // ---------- Uncommon ----------
    amplifier: {
      name: 'Amplifier', rarity: 2, cost: 6, trigger: 'line', icon: 'amp',
      desc: '×1.5 Mult for each cleared line through it.',
      onLine(ctx, J, k) { ctx.xMult(Math.pow(1.5, k), J); },
    },
    battery: {
      name: 'Battery', rarity: 2, cost: 6, trigger: 'line', icon: 'battery', data: { m: 0 },
      desc: 'Gains +1 Mult for each cleared line through it. Adds its Mult to every clear.',
      value(J) { return '+' + J.data.m + ' Mult'; },
      onScore(ctx, J) {
        const k = ctx.linesThrough(J.cell);
        if (k) J.data.m += k;
        if (J.data.m) ctx.addMult(J.data.m, J);
      },
    },
    prism: {
      name: 'Prism', rarity: 2, cost: 6, trigger: 'line', icon: 'prism', prism: true,
      desc: 'Cleared lines through it count as one colour.',
    },
    partyline: {
      name: 'Party Line', rarity: 2, cost: 6, trigger: 'near', icon: 'party',
      desc: '+4 Mult for each other joker in its row or column.',
      onScore(ctx, J) { const n = ctx.jokersInLine(J.cell); if (n) ctx.addMult(4 * n, J); },
    },
    hoarder: {
      name: 'Hoarder', rarity: 2, cost: 6, trigger: 'always', icon: 'hoard',
      desc: '+1 Mult for each block left on the board after the clear.',
      onScore(ctx, J) { if (ctx.blocksLeft) ctx.addMult(ctx.blocksLeft, J); },
    },
    slowburn: {
      name: 'Slow Burn', rarity: 2, cost: 6, trigger: 'always', icon: 'flame', data: { n: 0 },
      desc: '+4 Mult for each placement since your last clear.',
      value(J) { return '+' + (4 * J.data.n) + ' Mult ready'; },
      onScore(ctx, J) { if (J.data.n) ctx.addMult(4 * J.data.n, J); J.data.n = 0; },
      onPlaceNoClear(state, J) { J.data.n++; },
    },
    cleanfreak: {
      name: 'Clean Freak', rarity: 2, cost: 7, trigger: 'always', icon: 'sparkle',
      desc: '×3 Mult on a Clean Sweep.',
      onScore(ctx, J) { if (ctx.isSweep) ctx.xMult(3, J); },
    },
    comboking: {
      name: 'Combo King', rarity: 2, cost: 6, trigger: 'passive', icon: 'crown',
      desc: 'Combos give +2 Mult per step instead of +1.', mods: { comboStep: 2 },
    },
    traysaver: {
      name: 'Extra Hands', rarity: 2, cost: 7, trigger: 'passive', icon: 'tray',
      desc: '+1 tray each round.', mods: { trays: 1 },
    },
    freespin: {
      name: 'Free Spin', rarity: 2, cost: 6, trigger: 'passive', icon: 'rotate',
      desc: 'You can rotate pieces (right-click, R, or the turn button).', mods: { rotate: true },
    },
    wrap: {
      name: 'Wraparound', rarity: 2, cost: 6, trigger: 'passive', icon: 'wrap',
      desc: 'Pieces can hang off one edge and come in on the other side.', mods: { wrap: true },
    },
    momentum: {
      name: 'Momentum', rarity: 2, cost: 6, trigger: 'always', icon: 'arrow', data: { c: 0 },
      desc: 'Gains +3 Chips for every line you clear. Adds its Chips to every clear.',
      value(J) { return '+' + J.data.c + ' Chips'; },
      onScore(ctx, J) { J.data.c += 3 * ctx.n; ctx.addChips(J.data.c, J); },
    },
    demolition: {
      name: 'Demolition', rarity: 2, cost: 5, trigger: 'passive', icon: 'bomb',
      desc: 'Bombs blast a 5×5 area instead of 3×3.', mods: { bombRadius: 2 },
    },
    lastcall: {
      name: 'Last Call', rarity: 2, cost: 6, trigger: 'always', icon: 'clock',
      desc: '×2 Mult during your last tray of the round.',
      onScore(ctx, J) { if (ctx.lastTray) ctx.xMult(2, J); },
    },
    twinlines: {
      name: 'Twin Lines', rarity: 2, cost: 6, trigger: 'always', icon: 'twin',
      desc: '×1.5 Mult when two side-by-side lines clear together.',
      onScore(ctx, J) { if (ctx.adjacentParallel) ctx.xMult(1.5, J); },
    },

    // ---------- Rare ----------
    copycat: {
      name: 'Copycat', rarity: 3, cost: 8, trigger: 'near', icon: 'copy', copy: true,
      desc: 'Copies every joker touching it, as if they were in its spot.',
    },
    diagonal: {
      name: 'Diagonal Thinking', rarity: 3, cost: 8, trigger: 'passive', icon: 'diag',
      desc: 'Full-length diagonals clear too.', mods: { diagonals: true },
    },
    nearenough: {
      name: 'Near Enough', rarity: 3, cost: 9, trigger: 'passive', icon: 'gap',
      desc: 'A line with one gap still clears.', mods: { near: true },
    },
    secondhelping: {
      name: 'Second Helping', rarity: 3, cost: 8, trigger: 'always', icon: 'plate',
      desc: '×2 Mult on your first clear each round.',
      onScore(ctx, J) { if (ctx.firstClear) ctx.xMult(2, J); },
    },
    overdrive: {
      name: 'Overdrive', rarity: 3, cost: 9, trigger: 'line', icon: 'bolt',
      desc: '×2 Mult for each cleared line through it.',
      onLine(ctx, J, k) { ctx.xMult(Math.pow(2, k), J); },
    },
    landslide: {
      name: 'Landslide', rarity: 3, cost: 9, trigger: 'passive', icon: 'fall',
      desc: 'After a clear, blocks fall down. Lines made by the fall clear too, with ×2, ×3, ×4 Mult.',
      mods: { landslide: true },
    },
  };

  BL.JOKER_IDS = Object.keys(BL.JOKERS);
  BL.TRIGGER_TEXT = {
    line: 'Fires when a cleared line runs through its tile',
    near: 'Cares about what is next to it',
    always: 'Fires on every clear',
    passive: 'Always on while it is on the board',
  };
})(window.BL = window.BL || {});
