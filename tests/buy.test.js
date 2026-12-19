// Dec 2026 shop: second button reads "Buy for you · $14M" (in a company). Bank $17.4M, Gannet, Heavy licence.
const h = require('./harness');
const { st, sv, writeSave, logs, alerts, errs, tick } = h;
const out = (...a) => process.stdout.write(a.join(' ') + '\n');
Object.assign(sv, { money: 17438004, co: 'j4ew0jbw', company: { bases: [], members: {}, fleet: [] }, plane: 'YV3458', fleet: [{ reg: 'YV3458', type: 'a220', at: { code: 'OPRS' } }],
  licenses: ['student', 'ppl', 'night', 'heli', 'ifr', 'cpl', 'multi', 'jet', 'atp', 'balloon', 'heavy'], at: { code: 'OPRS', lat: 34.05, lon: 71.47 } });
writeSave();
const CONFIRM = process.env.OLD ? 'Confirm' : 'Buy for you';
global.__tapLog = (t) => out(`  tap → ${t}`);
const view = () => {
  if (st.screen !== 'airport') return [];
  const tabs = [['Jobs', 1527, 102, () => { st.panel = 'jobs'; }], ['Hangar', 1629, 102], ['Shop', 1743, 102, () => { st.panel = 'shop'; }]];
  if (st.panel === 'shop') return [...tabs, ['Find a plane   ', 1547, 160], ['FOR SALE HERE TODAY', 1600, 200], ['Albatross', 1560, 240, () => { st.panel = 'info'; st.info = { type: 'albatross', reg: '', back: 'shop' }; }], ['$14M', 1860, 240], ['Kestrel', 1560, 300, () => { st.panel = 'info'; st.info = { type: 'kestrel', reg: '' }; }], ['$7M', 1860, 300], ['NEARBY · WITHIN 100 NM', 1600, 360]];
  if (st.panel === 'info' && st.info) {
    const t = st.info.type, name = t === 'albatross' ? 'Albatross' : 'Kestrel', price = t === 'albatross' ? '$14M' : '$7M';
    const armed = st.sellArm === `buy:${t}`;
    return [['Bank $17.4M', 1858, 38], [name, 1551, 38], ['Back', 1538, 1039, () => { st.panel = 'shop'; st.info = null; }],
      armed ? [`${CONFIRM} · ${price}`, 1746, 1039, () => { sv.money -= t === 'albatross' ? 14e6 : 7e6; sv.fleet.push({ reg: 'NEW1', type: t, at: { code: 'OPRS' } }); sv.plane = 'NEW1'; st.sellArm = ''; writeSave(); }]
        : [`Buy · ${price}`, 1746, 1039, () => { st.sellArm = `buy:${t}`; }]];
  }
  if (st.panel === 'fleet') return [...tabs];
  return [...tabs, ['Best $ an hour   ', 1554, 149]];
};
(async () => {
  for (let i = 0; i < 40; i++) { await tick(view); if (sv.fleet.some((f) => f.type === 'albatross')) { for (let j = 0; j < 4; j++) await tick(view); break; } }
  out(`${CONFIRM}: fleet ${sv.fleet.map((f) => f.type).join(', ')} · bank $${Math.round(sv.money).toLocaleString()}`);
  out(logs.filter((l) => /shop|BOUGHT|plane:|find plane|SOLD|sell/i.test(l)).map((l) => '   ' + l.replace(/^\[manager\] \S+ \S+ \S+\s+/, '')).join('\n'));
  if (errs.length) out('errors: ' + errs.slice(0, 3).join(' | '));
})();
