// A job the game won't fly (builds 257-264): the Fly button shows "Can’t fly" / "Tap for details" instead.
// The script must skip that destination and fly the next best job. VARIANT=all: every job is refused, so it alerts
// "stranded" and holds rather than looping on the board.
const h = require('./harness');
const { st, sv, writeSave, logs, alerts, errs, tick } = h;
const out = (...a) => process.stdout.write(a.join(' ') + '\n');
Object.assign(sv, { money: 500000, plane: 'YV3458', fleet: [{ reg: 'YV3458', type: 'a220', at: { code: 'KSEA' } }], licenses: ['student', 'ppl', 'cpl', 'multi', 'jet', 'atp'] });
writeSave();
const ALL = process.env.VARIANT === 'all';
const refused = (to) => to === 'KPDX' || ALL;
let filed = false;
const job = (to, pay) => ({ id: 'j-' + to, to, from: 'KSEA', what: 'Charter', kind: 'pax', pay, lat: 45, lon: -122 });
const view = () => {
  if (st.screen !== 'airport') return [];
  const tabs = [['Jobs', 1527, 102, () => { st.panel = 'jobs'; }], ['Shop', 1743, 102, () => { st.panel = 'shop'; }]];
  if (st.panel === 'shop') return [...tabs, ['Find a plane   ', 1547, 160], ['Nothing for sale here today.', 1600, 200]];
  if (st.panel !== 'jobs') return tabs;
  if (filed) return [['FLIGHT PLAN FILED', 1692, 145], ['Take off · 45m', 1602, 1035, () => { st.screen = 'flight'; }]];
  if (!st.job) st.job = job('KPDX', 60000); // the game selects the top row
  const v = [...tabs, ['Best $ an hour   ', 1554, 149], ['PAX', 1520, 189], ['KPDX Portland', 1610, 180], ['REGIONAL', 1700, 180], ['$60,000', 1865, 180, () => { st.job = job('KPDX', 60000); }], ['120 nm · 45m', 1846, 198],
    ['CARGO', 1520, 243], ['KBFI Boeing Field', 1610, 234], ['REGIONAL', 1700, 234], ['$9,000', 1865, 234, () => { st.job = job('KBFI', 9000); }], ['10 nm · 15m', 1846, 252]];
  if (refused(st.job.to)) v.push(['Can’t fly', 1602, 1016], ['Tap for details', 1602, 1034]);
  else v.push([`Fly to ${st.job.to}`, 1602, 1025, () => { filed = true; }], [`$${st.job.pay.toLocaleString()} · 45m`, 1602, 1044]);
  return v;
};
(async () => {
  for (let i = 0; i < 120 && st.screen === 'airport'; i++) await tick(view);
  out(`took off: ${st.screen === 'flight'} to ${st.job && st.job.to}`);
  out(`stranded alert: ${alerts.some((a) => /Stranded/.test(a.body))}`);
  out(logs.filter((l) => /fly:|jobs|took off/.test(l)).slice(-8).map((l) => '   ' + l.replace(/^\[manager\] \S+ \S+ \S+\s+/, '')).join('\n'));
  if (errs.length) out('errors: ' + errs.slice(0, 3).join(' | '));
})();
