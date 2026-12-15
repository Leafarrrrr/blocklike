/* Blocklike - static game data (no DOM) */
(function (BL) {
  'use strict';

  BL.VERSION = '0.1.0';

  BL.CONST = {
    trays: 5,            // trays of pieces per round
    rerolls: 2,          // tray rerolls per round
    traySize: 3,
    startMoney: 4,
    maxJokers: 5,
    maxItems: 2,
    interestCap: 5,
    blockChips: 5,
    rewards: [3, 4, 5],              // small, big, boss
    roundMult: [1, 1.5, 2],
    anteBase: [200, 600, 1500, 3500, 7500, 15000, 28000, 50000],
    antes: 8,
    minBag: 6,
    shopRerollBase: 4,
    removeCost: 3,
    flushMinBlocks: 3,
  };

  BL.COLORS = [
    { id: 0, name: 'Red', sym: 'circle' },
    { id: 1, name: 'Yellow', sym: 'triangle' },
    { id: 2, name: 'Green', sym: 'square' },
    { id: 3, name: 'Blue', sym: 'diamond' },
    { id: 4, name: 'Purple', sym: 'star' },
  ];

  // Shapes drawn as text so they are easy to read and edit.
  const S = (rows) => {
    const cells = [];
    rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') cells.push([r, c]); }));
    return cells;
  };
  BL.SHAPES = {
    p1: S(['#']),
    i2h: S(['##']), i2v: S(['#', '#']),
    i3h: S(['###']), i3v: S(['#', '#', '#']),
    i4h: S(['####']), i4v: S(['#', '#', '#', '#']),
    i5h: S(['#####']), i5v: S(['#', '#', '#', '#', '#']),
    o2: S(['##', '##']), o3: S(['###', '###', '###']),
    r23: S(['###', '###']), r32: S(['##', '##', '##']),
    v3a: S(['#.', '##']), v3b: S(['.#', '##']), v3c: S(['##', '#.']), v3d: S(['##', '.#']),
    l4a: S(['#.', '#.', '##']), l4b: S(['.#', '.#', '##']), l4c: S(['##', '#.', '#.']), l4d: S(['##', '.#', '.#']),
    l4e: S(['###', '#..']), l4f: S(['###', '..#']), l4g: S(['#..', '###']), l4h: S(['..#', '###']),
    v5a: S(['#..', '#..', '###']), v5b: S(['..#', '..#', '###']), v5c: S(['###', '#..', '#..']), v5d: S(['###', '..#', '..#']),
    t4a: S(['###', '.#.']), t4b: S(['.#.', '###']), t4c: S(['#.', '##', '#.']), t4d: S(['.#', '##', '.#']),
    s4a: S(['.##', '##.']), s4b: S(['##.', '.##']), s4c: S(['#.', '##', '.#']), s4d: S(['.#', '##', '#.']),
  };
  BL.SHOP_SHAPES = ['p1', 'i2h', 'i2v', 'i3h', 'i3v', 'i4h', 'i4v', 'o2', 'r23', 'r32', 'v3a', 'v3b', 'v3c', 'v3d',
    'l4a', 'l4b', 'l4e', 'l4h', 't4a', 't4b', 't4c', 't4d', 's4a', 's4b', 'i5h', 'i5v', 'v5a', 'v5c'];
  BL.STARTER_SHAPES = ['p1', 'i2h', 'i2v', 'i3h', 'i3v', 'i4h', 'i4v', 'i5h', 'i5v', 'o2', 'o2', 'o3', 'r23', 'r32',
    'v3a', 'v3b', 'v3c', 'v3d', 'l4a', 'l4f', 'v5a', 'v5d', 't4a', 't4b', 's4a', 's4c'];

  // Boards: rooms are rectangles; cells outside every room are void. Solid cells count as filled forever.
  BL.BOARDS = {
    standard: {
      id: 'standard', name: 'Standard', blurb: 'The classic 8×8.', W: 8, H: 8,
      rooms: [{ r: 0, c: 0, h: 8, w: 8 }], solid: [], boxes: false, unlock: null,
    },
    donut: {
      id: 'donut', name: 'Donut', blurb: 'A 2×2 hole in the middle counts as filled.', W: 8, H: 8,
      rooms: [{ r: 0, c: 0, h: 8, w: 8 }], solid: [[3, 3], [3, 4], [4, 3], [4, 4]], boxes: false,
      unlock: { type: 'ante', n: 3, text: 'Reach ante 3' },
    },
    loft: {
      id: 'loft', name: 'Loft', blurb: 'Wide and short. Long rows, quick columns.', W: 10, H: 6,
      rooms: [{ r: 0, c: 0, h: 6, w: 10 }], solid: [], boxes: false,
      unlock: { type: 'ante', n: 5, text: 'Reach ante 5' },
    },
    twin: {
      id: 'twin', name: 'Twin Rooms', blurb: 'Two 5×5 rooms. Lines stay inside their room.', W: 11, H: 5,
      rooms: [{ r: 0, c: 0, h: 5, w: 5 }, { r: 0, c: 6, h: 5, w: 5 }], solid: [], boxes: false,
      unlock: { type: 'win', n: 1, text: 'Win a run' },
    },
    woodoku: {
      id: 'woodoku', name: 'Woodoku', blurb: '9×9, and full 3×3 squares clear too.', W: 9, H: 9,
      rooms: [{ r: 0, c: 0, h: 9, w: 9 }], solid: [], boxes: true,
      unlock: { type: 'stakeWin', n: 1, text: 'Win on Red stake or higher' },
    },
  };
  BL.BOARD_ORDER = ['standard', 'donut', 'loft', 'twin', 'woodoku'];

  // Clear types are the "poker hands". Each can be levelled up with a Plan.
  BL.CLEARS = {
    line: { name: 'Line', desc: 'Clear 1 line.', chips: 10, mult: 1, dc: 10, dm: 1 },
    double: { name: 'Double', desc: 'Clear 2 lines at once.', chips: 25, mult: 2, dc: 15, dm: 1 },
    cross: { name: 'Cross', desc: 'Clear a row and a column at once.', chips: 35, mult: 3, dc: 20, dm: 2 },
    triple: { name: 'Triple', desc: 'Clear 3 lines at once.', chips: 50, mult: 4, dc: 25, dm: 2 },
    mega: { name: 'Mega', desc: 'Clear 4 or more lines at once.', chips: 80, mult: 5, dc: 30, dm: 3 },
    hashtag: { name: 'Hashtag', desc: 'Clear 2+ rows and 2+ columns at once.', chips: 100, mult: 7, dc: 35, dm: 3 },
    sweep: { name: 'Clean Sweep', desc: 'Any clear that leaves no blocks on the board.', chips: 150, mult: 8, dc: 40, dm: 4 },
  };
  BL.CLEAR_ORDER = ['line', 'double', 'cross', 'triple', 'mega', 'hashtag', 'sweep'];
  BL.FLUSH = { name: 'One colour', desc: 'Bonus for each cleared line where every block is the same colour (3+ blocks).', chips: 20, mult: 2, dc: 10, dm: 1 };

  BL.FINISHES = {
    gold: { name: 'Gold', desc: '+$1 when cleared.' },
    glass: { name: 'Glass', desc: '×1.25 Mult when cleared. 1 in 4 chance the piece breaks.' },
    spark: { name: 'Spark', desc: '+2 Mult when cleared.' },
    stone: { name: 'Stone', desc: '+20 Chips when cleared.' },
    lucky: { name: 'Lucky', desc: '1 in 5 chance of +8 Mult and 1 in 12 chance of +$3 when cleared.' },
  };
  BL.FINISH_ORDER = ['gold', 'glass', 'spark', 'stone', 'lucky'];

  BL.SPECIALS = {
    bomb: { name: 'Bomb', shapes: ['p1'], cost: 5, desc: 'When a line through it clears, it also blasts the 3×3 around it.' },
    liquid: { name: 'Liquid', shapes: ['p1'], cost: 5, desc: 'Drop it on an empty cell and it pours into the gap, filling up to 4 cells.' },
    ghost: { name: 'Ghost', shapes: ['o2', 'v3a', 'v3d', 'i3h', 'i3v', 't4a'], cost: 5, desc: 'Can go over blocks. Only fills the empty cells under it.' },
    anchor: { name: 'Anchor', shapes: ['p1'], cost: 3, desc: 'Never clears and always counts as filled.' },
    mirror: { name: 'Mirror', shapes: ['v3a', 'v3c', 'i2h', 'l4a', 't4c'], cost: 4, desc: 'Also places a flipped copy on the other side of the board if there is room.' },
    seed: { name: 'Seed', shapes: ['p1'], cost: 4, desc: 'At the end of each tray, it grows into an empty cell next to it.' },
  };
  BL.SPECIAL_ORDER = ['bomb', 'liquid', 'ghost', 'anchor', 'mirror', 'seed'];

  // One-use items, carried into rounds.
  BL.ITEMS = {
    chisel: { name: 'Chisel', cost: 3, target: 'block', desc: 'Remove one block.' },
    dynamite: { name: 'Dynamite', cost: 4, target: 'cell', desc: 'Blast a 3×3 area. Scores nothing.' },
    undo: { name: 'Undo', cost: 4, target: null, desc: 'Take back your last placement.' },
    paint: { name: 'Paint', cost: 3, target: 'block', desc: 'Every block in that row turns the colour of the block you pick.' },
    pebble: { name: 'Pebble', cost: 2, target: null, desc: 'Adds a free 1×1 piece to your tray.' },
    flip: { name: 'Flip', cost: 2, target: 'tray', desc: 'Mirror a piece in your tray.' },
    extra: { name: 'Extra Tray', cost: 5, target: null, desc: '+1 tray this round.' },
    shuffle: { name: 'Shuffle', cost: 2, target: null, desc: 'A free reroll.' },
  };
  BL.ITEM_ORDER = ['chisel', 'dynamite', 'undo', 'paint', 'pebble', 'flip', 'extra', 'shuffle'];
  BL.LOCK_HELPERS = ['chisel', 'dynamite', 'undo', 'pebble', 'flip', 'shuffle'];

  // Tools give a piece in your bag a finish.
  BL.TOOLS = {
    gold: { name: 'Gild', cost: 3 },
    glass: { name: 'Glaze', cost: 3 },
    spark: { name: 'Charge', cost: 3 },
    stone: { name: 'Harden', cost: 3 },
    lucky: { name: 'Charm', cost: 3 },
  };

  // Booster packs: pay to open one, then choose from what's inside (or skip).
  BL.PACKS = {
    block: { name: 'Block Pack', icon: 'piece', blurb: 'Special and finished pieces for your bag.', weight: 30 },
    joker: { name: 'Joker Pack', icon: 'crown', blurb: 'Jokers for your board.', weight: 20 },
    plan: { name: 'Plan Pack', icon: 'levels', blurb: 'Level up your clear types.', weight: 25 },
    workshop: { name: 'Workshop Pack', icon: 'gear', blurb: 'Items for your rounds and new finishes for your pieces.', weight: 25 },
  };
  BL.PACK_ORDER = ['block', 'joker', 'plan', 'workshop'];
  // show = cards inside, pick = how many you keep. Joker packs hold fewer cards, like Balatro's.
  BL.PACK_SIZES = {
    normal: { name: '', show: 3, jshow: 2, pick: 1, cost: 4, weight: 70 },
    jumbo: { name: 'Jumbo', show: 5, jshow: 4, pick: 1, cost: 6, weight: 20 },
    mega: { name: 'Mega', show: 5, jshow: 4, pick: 2, cost: 8, weight: 10 },
  };

  BL.CONTRACTS = {
    sweep: { desc: 'Make a Clean Sweep', reward: 5 },
    cross: { desc: 'Clear a Cross', reward: 3 },
    flush: { desc: 'Clear a one-colour line', reward: 3 },
    triple: { desc: 'Clear 3+ lines at once', reward: 4 },
    combo4: { desc: 'Reach Combo 4', reward: 3 },
    noreroll: { desc: 'Win without rerolling', reward: 2, atEnd: true },
    spare2: { desc: 'Win with 2+ trays to spare', reward: 3, atEnd: true },
    big: { desc: 'Complete a line with a 5+ cell piece', reward: 2 },
  };
  BL.CONTRACT_ORDER = ['sweep', 'cross', 'flush', 'triple', 'combo4', 'noreroll', 'spare2', 'big'];

  // Stakes stack: each one includes everything before it.
  BL.STAKES = [
    { name: 'Plain', desc: 'The standard run.' },
    { name: 'Red', desc: 'Small rounds pay no cash.' },
    { name: 'Green', desc: 'Targets grow faster each ante.' },
    { name: 'Black', desc: '1 fewer reroll each round.' },
    { name: 'Blue', desc: '1 fewer tray each round.' },
    { name: 'Gold', desc: 'Boss rounds need 2.5× instead of 2×.' },
  ];

  BL.ROUND_NAMES = ['Small round', 'Big round', 'Boss round'];
  BL.RARITY = { 1: 'Common', 2: 'Uncommon', 3: 'Rare' };
})(window.BL = window.BL || {});
