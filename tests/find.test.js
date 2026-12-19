// "Find a plane" with the Dec 2026 menu (40+ planes, scrolls) and an Albatross row in the Shop's nearby list.
// VARIANT=noclose: the menu's "Close" isn't readable, so the script may tap the Shop row (opens the plane's page).
const h = require('./harness');
const { st, sv, writeSave, logs, errs, tick } = h;
const out = (...a) => process.stdout.write(a.join(' ') + '\n');
const V = process.env.VARIANT || 'menu';
Object.assign(sv, { money: 17438004, plane: 'YV3458', fleet: [{ reg: 'YV3458', type: 'a220', at: { code: 'OPPS' } }],
  licenses: ['student', 'ppl', 'night', 'heli', 'ifr', 'cpl', 'multi', 'jet', 'atp', 'balloon', 'heavy'], at: { code: 'OPPS', lat: 34.0, lon: 71.6 } });
writeSave();
const NAMES = ['Sparrow', 'Skylark', 'Bushmaster', 'Dragonfly', 'Swallow', 'Packhorse', 'Puffin', 'Seal', 'Fire Eagle', 'Water Dragon', 'Monarch', 'Shire', 'Swift', 'Stratus', 'Zephyr', 'Heron', 'Pelican', 'Gannet', 'Skyliner', 'Kestrel', 'Albatross', 'Condor', 'Bentwing', 'Stallion', 'Bumblebee', 'Racer', 'Barnstormer', 'Alley Cat', 'Concorde', 'Kingfisher', 'Goldfinch', 'Hummingbird', 'Petrel', 'Stork', 'Kite', 'Thunderhawk', 'Thumper', 'Hind', 'Splashdown', 'Jackdaw', 'Godwit', 'Panther'];
let menu = false, findType = null;
global.__tapLog = (t) => out(`  tap → ${t}`);
const view = () => {
  if (st.screen !== 'airport') return [];
  const tabs = [['Jobs', 1527, 102, () => { st.panel = 'jobs'; menu = false; }], ['Hangar', 1629, 102], ['Shop', 1743, 102, () => { st.panel = 'shop'; }]];
  if (st.panel === 'info' && st.info) return [['Albatross', 1551, 38], ['See OPRS on the map', 1707, 660], ['Back', 1538, 1039, () => { st.panel = 'shop'; st.info = null; }], ['$14M · buy at OPRS', 1746, 1039]];
  if (st.panel !== 'shop') return [...tabs, ['Best $ an hour   ', 1554, 149], ['Free flight: anywhere in range, no pay', 1690, 700]];
  const v = [...tabs, [findType ? 'Where to buy: Albatross   ' : 'Find a plane   ', 1547, 160, () => { menu = true; }]];
  if (findType) { v.push(['ALBATROSS FOR SALE TODAY · NEAREST', 1600, 200], ['OPRS', 1520, 236], ['31 nm ›', 1860, 236], ['OPIS', 1520, 292], ['236 nm ›', 1860, 292]); return v; }
  if (V !== 'lazy' || menu) v.push(['Nothing for sale here today.', 1600, 200], ['NEARBY · WITHIN 100 NM', 1600, 240], ['OPRS', 1520, 280], ['Albatross', 1600, 300, () => { st.panel = 'info'; st.info = { type: 'albatross', reg: '', sold: 'OPRS' }; menu = false; }], ['$14M', 1860, 300]);
  if (menu) {
    const items = ['Close', ...NAMES], rows = Math.ceil(items.length / 2), s = st.scroll || 0;
    items.forEach((n, i) => { const col = Math.floor(i / rows), y = 220 + (i % rows) * 44 - s, x = 1500 + col * 200 + n.length * 3.5;
      if (y > 200 && y < 1060 && !(n === 'Close' && V === 'noclose')) v.push([n, x, y, () => { menu = false; if (n !== 'Close') findType = n; st.scroll = 0; }]); });
  }
  return v;
};
(async () => {
  for (let i = 0; i < 40 && !logs.some((l) => /find plane: (Albatross for sale|flying|nearest|Albatross isn't)/.test(l)); i++) await tick(view);
  out(`${V}: ` + logs.filter((l) => /find plane|shop|plane:/i.test(l)).map((l) => l.replace(/^\[manager\] \S+ \S+ \S+\s+/, '')).join(' || '));
  if (errs.length) out('errors: ' + errs.slice(0, 3).join(' | '));
})();
