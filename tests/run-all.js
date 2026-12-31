// Runs every test against pocket-pilots-manager.user.js and exits non-zero if any fails.
//   node tests/run-all.js
// Each case runs in its own process (the harness mocks the browser globally). A case passes when its output
// matches every `want` pattern and none of the `never` patterns.
// When you add a fix for a game change, add a case here that reproduces the change first (fails on the old script).
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'pocket-pilots-manager.user.js');

const CASES = [
  { name: 'smoke: job → take off → land → back to the board', file: 'smoke.test.js', want: [/took off: true to KPDX/, /after landing: screen airport/] },
  { name: 'buy: "Buy for you" second button (in a company)', file: 'buy.test.js', want: [/fleet a220, albatross/] },
  { name: 'buy: "Confirm" second button (no company)', file: 'buy.test.js', env: { OLD: '1' }, want: [/fleet a220, albatross/] },
  { name: 'final plane (old target condor): buys the Condor when flying the Albatross with $35M', file: 'condor.test.js', env: { FINAL: 'condor' }, want: [/fleet albatross, condor/] },
  { name: 'final plane Cloudliner (6.13 default): keeps saving, no Condor with $35M', file: 'condor.test.js', want: [/fleet albatross · bank \$35,000,000/] },
  { name: 'final plane: no Condor with only $20M', file: 'condor.test.js', env: { MONEY: '20000000' }, want: [/fleet albatross · bank \$20,000,000/] },
  { name: 'unflyable job ("Can’t fly"): skips it, flies the next best', file: 'nofly.test.js', want: [/took off: true to KBFI/] },
  { name: 'unflyable: every job refused, alerts stranded and holds', file: 'nofly.test.js', env: { VARIANT: 'all' }, want: [/took off: false/, /stranded alert: true/] },
  { name: 'find a plane: long scrolling menu', file: 'find.test.js', env: { VARIANT: 'menu' }, want: [/Albatross for sale today at OPRS/] },
  { name: 'find a plane: menu drawn late', file: 'find.test.js', env: { VARIANT: 'lazy' }, want: [/Albatross for sale today at OPRS/] },
  { name: 'find a plane: Close not readable', file: 'find.test.js', env: { VARIANT: 'noclose' }, want: [/Albatross for sale today at OPRS/] },
];
const NEVER = [/^errors:/m];

let failed = 0;
try {
  execFileSync(process.execPath, ['--check', SCRIPT], { stdio: 'pipe' });
  console.log('PASS  syntax check');
} catch (e) {
  failed++;
  console.log('FAIL  syntax check\n' + String(e.stderr || e.message));
}

const version = (fs.readFileSync(SCRIPT, 'utf8').match(/^\/\/ @version\s+(\S+)/m) || [])[1];
const fallback = (fs.readFileSync(SCRIPT, 'utf8').match(/GM_info\.script\.version\) \|\| '([^']+)'/) || [])[1];
if (!version || version !== fallback) { failed++; console.log(`FAIL  version: header says ${version}, fallback says ${fallback} (keep them equal)`); }
else console.log(`PASS  version ${version} (header and fallback match)`);

for (const c of CASES) {
  let out = '';
  try {
    out = execFileSync(process.execPath, [path.join(__dirname, c.file)], { env: { ...process.env, ...(c.env || {}) }, timeout: 60000, encoding: 'utf8' });
  } catch (e) {
    out = String(e.stdout || '') + '\n' + String(e.stderr || e.message);
  }
  const bad = c.want.filter((r) => !r.test(out)).map((r) => 'missing ' + r).concat(NEVER.filter((r) => r.test(out)).map((r) => 'found ' + r));
  if (bad.length) { failed++; console.log(`FAIL  ${c.name}\n      ${bad.join('; ')}\n      ${out.trim().split('\n').slice(-8).join('\n      ')}`); }
  else console.log(`PASS  ${c.name}`);
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
