/* Blocklike - bosses. Each one breaks a single habit. The final boss is fixed. */
(function (BL) {
  'use strict';

  BL.BOSSES = {
    shrink: { name: 'The Shrink', icon: 'shrink', desc: 'The outer ring is out of play. Jokers there sleep.', rules: { shrink: true } },
    rowsonly: { name: 'Rows Only', icon: 'rows', desc: 'Only rows clear.', rules: { rowsOnly: true } },
    colsonly: { name: 'Columns Only', icon: 'cols', desc: 'Only columns clear.', rules: { colsOnly: true } },
    mirror: { name: 'Mirror World', icon: 'mirror', desc: 'Every piece arrives flipped.', rules: { mirrorWorld: true } },
    blackhole: { name: 'Black Hole', icon: 'hole', desc: 'After each placement, blocks slide one step toward the centre.', rules: { blackhole: true } },
    quake: { name: 'Earthquake', icon: 'quake', desc: 'Every 3rd placement, blocks drop a row. The bottom row falls off.', rules: { quake: true } },
    vines: { name: 'Vines', icon: 'vine', desc: 'After each tray, vines grow into 3 empty cells.', rules: { vines: 3 } },
    pickpocket: { name: 'Pickpocket', icon: 'hand', desc: 'Each tray loses its biggest piece.', rules: { pickpocket: true } },
    spinner: { name: 'Spinner', icon: 'spin', desc: 'Every 3rd placement, the whole board turns.', rules: { spinner: true } },
    landlord: { name: 'The Landlord', icon: 'key', desc: 'Your jokers get moved to random spots.', rules: { landlord: true } },
    taxman: { name: 'Tax Man', icon: 'tax', desc: 'Each line you clear costs $1.', rules: { tax: 1 } },
    heavy: { name: 'Heavyweights', icon: 'weight', desc: 'No pieces smaller than 4 cells.', rules: { heavy: 4 } },
    blackout: { name: 'Blackout', icon: 'dark', desc: 'No placement preview and no score preview.', rules: { blackout: true } },
    chill: { name: 'The Chill', icon: 'snow', desc: 'Combos are frozen.', rules: { nocombo: true } },
    static: { name: 'Static', icon: 'static', desc: 'Block finishes do nothing.', rules: { nofinish: true } },
    blindspot: { name: 'Blind Spot', icon: 'eye', desc: 'Jokers on the left half of the board don\u2019t fire.', rules: { blindLeft: true } },
  };
  BL.BOSS_IDS = Object.keys(BL.BOSSES);

  BL.FINAL_BOSS = 'collapse';
  BL.BOSSES.collapse = {
    name: 'The Collapse', icon: 'collapse', final: true,
    desc: 'After every placement, everything falls. The direction turns each time.',
    rules: { collapse: true },
  };
})(window.BL = window.BL || {});
