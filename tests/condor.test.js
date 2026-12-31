// Final plane: flying the Albatross with enough money, the script buys the Condor (only ~15% better, but it's the biggest).
// MONEY=20000000: can't afford it, so nothing is bought.
// FINAL=condor: runs a copy of the script with the old target (CFG.finalPlane 'condor'), which buys it.
// Default (6.13): the target is the Cloudliner ('a380'), so the Condor is NOT bought even with $35M.
if (process.env.FINAL) {
  const fs = require('fs'), path = require('path'), os = require('os');
  const src = fs.readFileSync(path.join(__dirname, '..', 'pocket-pilots-manager.user.js'), 'utf8').replace(/finalPlane: '[^']*'/, `finalPlane: '${process.env.FINAL}'`);
  const tmp = path.join(os.tmpdir(), `ppm-final-${process.pid}.user.js`);
  fs.writeFileSync(tmp, src); process.env.PPM = tmp;
}
const h = require('./harness');
const { st, sv, writeSave, logs, alerts, errs, tick } = h;
const out = (...a) => process.stdout.write(a.join(' ') + '\n');
Object.assign(sv, { money: +(process.env.MONEY || 35000000), co: 'j4ew0jbw', company: { bases: [], members: {}, fleet: [] }, plane: 'YV3458', fleet: [{ reg: 'YV3458', type: 'albatross', at: { code: 'OPRS' } }],
  licenses: ['student', 'ppl', 'night', 'heli', 'ifr', 'cpl', 'multi', 'jet', 'atp', 'balloon', 'heavy'], at: { code: 'OPRS', lat: 34.05, lon: 71.47 } });
writeSave();
const CONFIRM = process.env.OLD ? 'Confirm' : 'Buy for you';
global.__tapLog = (t) => out(`  tap → ${t}`);
const view = () => {
  if (st.screen !== 'airport') return [];
  const tabs = [['Jobs', 1527, 102, () => { st.panel = 'jobs'; }], ['Hangar', 1629, 102], ['Shop', 1743, 102, () => { st.panel = 'shop'; }]];
  if (st.panel === 'shop') return [...tabs, ['Find a plane   ', 1547, 160], ['FOR SALE HERE TODAY', 1600, 200], ['Condor', 1560, 240, () => { st.panel = 'info'; st.info = { type: 'condor', reg: '', back: 'shop' }; }], ['$28M', 1860, 240], ['Kestrel', 1560, 300, () => { st.panel = 'info'; st.info = { type: 'kestrel', reg: '' }; }], ['$7M', 1860, 300], ['NEARBY · WITHIN 100 NM', 1600, 360]];
  if (st.panel === 'info' && st.info) {
    const t = st.info.type, name = t === 'condor' ? 'Condor' : 'Kestrel', price = t === 'condor' ? '$28M' : '$7M';
    const armed = st.sellArm === `buy:${t}`;
    return [['Bank $17.4M', 1858, 38], [name, 1551, 38], ['Back', 1538, 1039, () => { st.panel = 'shop'; st.info = null; }],
      armed ? [`${CONFIRM} · ${price}`, 1746, 1039, () => { sv.money -= t === 'condor' ? 28e6 : 7e6; sv.fleet.push({ reg: 'NEW1', type: t, at: { code: 'OPRS' } }); sv.plane = 'NEW1'; st.sellArm = ''; writeSave(); }]
        : [`Buy · ${price}`, 1746, 1039, () => { st.sellArm = `buy:${t}`; }]];
  }
  if (st.panel === 'fleet') return [...tabs];
  return [...tabs, ['Best $ an hour   ', 1554, 149]];
};
(async () => {
  for (let i = 0; i < 40; i++) { await tick(view); if (sv.fleet.some((f) => f.type === 'condor')) { for (let j = 0; j < 4; j++) await tick(view); break; } }
  out(`${CONFIRM}: fleet ${sv.fleet.map((f) => f.type).join(', ')} · bank $${Math.round(sv.money).toLocaleString()}`);
  out(logs.filter((l) => /shop|BOUGHT|plane:|find plane|SOLD|sell/i.test(l)).map((l) => '   ' + l.replace(/^\[manager\] \S+ \S+ \S+\s+/, '')).join('\n'));
  if (errs.length) out('errors: ' + errs.slice(0, 3).join(' | '));
})();
