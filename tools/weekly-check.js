// Weekly game check for Plane Manager. Browser snippet, not a module.
//
// HOW TO RUN: open a tab on https://pilots.nimblebit.com/flash-update.js (a plain text file on the game's own site,
// so the page has the game's localStorage and can fetch its files, but the game itself does NOT start: never run
// this on the game page, and never open a second game tab). Paste this whole file into the browser's JS console
// or a javascript tool. It returns a short summary line and keeps the full report in window.__ppReport.
// Read the report in pieces (tool output is short):  __ppReport.slice(0, 900)  then  __ppReport.slice(900, 1800) ...
// When the week's findings are handled (script fixed and pushed, or nothing to fix), run  await __ppCommit()
// so next week's string diff starts from today's game. Nothing here taps the game or changes the save.
await (async () => {
  const LABELS = [
    // [fragment the game's bundle must still contain, what the script uses it for]
    ['Take the checkride · ', 'checkride, first tap'],
    ['Tap again to pay ', 'checkride, second tap'],
    ['Checkride ', 'landing card checkride line'],
    [' · need ', 'checkride not ready yet'],
    ['Buy · ', 'shop, first Buy tap'],
    ['Buy for you', 'shop, second tap when in a company'],
    ['Confirm', 'shop, second tap when not in a company'],
    ['Find a plane', 'Shop > Find a plane menu'],
    [' · buy at ', 'plane sold at another airport'],
    ['Best $ an hour', 'job board sort'],
    ['Fly to ', 'Fly button'],
    ['Fly leg ', 'route legs'],
    ['Fly the ', 'Fly button variant'],
    ['Fly your ', 'Fly button variant'],
    ['Take off', 'take-off button'],
    ['FLIGHT PLAN FILED', 'filed-plan card'],
    ['Filing flight plan', 'filing in progress'],
    ['Free flight', 'free flights (passport, licences, fetching planes)'],
    ['anywhere in range', 'free flight row'],
    ['Free flight to here', 'free flight from the map'],
    ['Next job from ', 'landing card button'],
    ['Check in · ', 'daily check-in'],
    ['Sell $', 'selling old planes'],
    ['NEARBY · ', 'shop nearby list'],
    ['Fatigue limit', 'fatigue stop'],
    ['Sign in to keep flying', 'signed-out screen'],
    ['No plane here', 'no plane at this airport'],
    ['reach the job board', 'offline job board'],
    ['World event', 'world event job tag'],
    ['for sale', 'find a plane results'],
    ['Later', 'update card'],
    ['Update', 'update card'],
    ['REGIONAL', 'airport size chip'],
    ['STRIP', 'airport size chip'],
    ['Barn find', 'barn find card (skipped)'],
    ['Can’t fly', 'job the game refuses (skipped)'],
    ['Hills block takeoff', 'job the game refuses (skipped)'],
    ['sellArm', 'game state: armed second tap'],
    ['boardTo', 'game state: board filter'],
    ['boardSort', 'game state: board sort'],
    ['__flashHot', 'game state handle'],
    ['flash.save.', 'save key'],
    ['earnedBy', 'save: earnings by kind'],
  ];
  const FILES = ['/build.json', '/api/changelog', '/api/world?v=2', '/air/codes.json', '/air/major.json'];
  const PROBLEM = /couldn.t|can.t|missing|stuck|skipped|fail|error|not found|isn.t|no \S+ button|gave up|reload|timed? ?out|unexpected|unknown|nothing happened|turned OFF/i;
  const IGNORE = /barn find skipped|resumed by you|turned OFF$/i;
  const rep = [], warn = [];
  const getJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const cache = await caches.open('pp-weekly');
  const getC = async (k, d) => { const r = await cache.match(k); return r ? r.json() : d; };

  // 1. Game build and what changed since the last check
  const build = await fetch('/build.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
  const state = await getC('/state', null);
  const last = state && state.build;
  rep.push(`GAME build ${build ? build.number : '?'} (${build ? build.build : '?'}) · last checked build ${last || 'never'}${state ? ' on ' + state.at : ''}`);
  const log = await fetch('/api/changelog', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
  const newer = ((log && log.b) || []).filter((b) => !last || b.n > last);
  for (const b of newer.slice(0, 12)) rep.push(`  #${b.n} ${b.at}: ${(b.items || []).join(' | ')}`);
  if (!newer.length) rep.push('  no new builds');

  // 2. Files the script reads
  for (const f of FILES) {
    const r = await fetch(f, { cache: 'no-store' }).catch(() => null);
    let ok = r && r.ok;
    if (ok) { try { await r.json(); } catch (e) { ok = false; } }
    if (!ok) warn.push(`file ${f}: ${r ? r.status : 'no answer'}`);
  }

  // 3. Labels the script taps or reads: still in the game's code?
  const html = await fetch('/', { cache: 'no-store' }).then((r) => r.text());
  const src = (html.match(/<script[^>]*src="(\/assets\/index-[^"]+\.js)"/) || [])[1];
  let js = src ? await fetch(src, { cache: 'no-store' }).then((r) => r.text()) : '';
  js = js.replace(/\\u([0-9a-fA-F]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
  if (!js) warn.push('could not load the game bundle (index-*.js not found in the page)');
  const missing = LABELS.filter(([f]) => js && !js.includes(f));
  for (const [f, why] of missing) warn.push(`label gone: "${f}" (${why})`);
  rep.push(`LABELS ${LABELS.length - missing.length}/${LABELS.length} found in ${src || '?'} (${Math.round(js.length / 1024)} KB)`);

  // 4. Every UI-looking string in the bundle, diffed against the last committed check
  const set = new Set();
  const add = (s) => { s = s.replace(/\$\{[^}]*\}/g, '{}').replace(/\s+/g, ' ').trim(); if (s.length >= 4 && s.length <= 140 && /[A-Za-z]{2}/.test(s) && / /.test(s) && /^[A-Z${]/.test(s) && !/[;=<>]|\(\)|=>|function/.test(s)) set.add(s); };
  for (const m of js.matchAll(/`((?:[^`\\]|\\.)*)`/g)) add(m[1]);
  for (const m of js.matchAll(/"((?:[^"\\\n]|\\.){4,140})"/g)) add(m[1]);
  for (const m of js.matchAll(/'((?:[^'\\\n]|\\.){4,140})'/g)) add(m[1]);
  const now = [...set].sort();
  const before = await getC('/strings', null);
  if (before) {
    const b = new Set(before), n = new Set(now);
    const added = now.filter((s) => !b.has(s)), removed = before.filter((s) => !n.has(s));
    rep.push(`STRINGS ${now.length} (was ${before.length}): +${added.length} -${removed.length}`);
    for (const s of added.slice(0, 150)) rep.push(`  + ${s}`);
    if (added.length > 150) rep.push(`  ...and ${added.length - 150} more added`);
    for (const s of removed.slice(0, 150)) rep.push(`  - ${s}`);
    if (removed.length > 150) rep.push(`  ...and ${removed.length - 150} more removed`);
  } else rep.push(`STRINGS ${now.length}: no earlier snapshot in this browser, so no diff this time (run __ppCommit() to start one)`);

  // 5. The script in this browser: version, settings, last 8 days of its log
  const ver = localStorage.getItem('ppManager:version') || '(not recorded: older than 6.9)';
  const run = getJ('ppManager:running', null);
  const runTxt = run ? `game tab runs v${run.v} (seen ${Math.round((Date.now() - run.t) / 60e3)} min ago)` : 'game tab version not recorded (older than 6.10, or game not opened since)';
  if (run && run.v !== ver && Date.now() - run.t < 864e5) warn.push(`game tab still runs v${run.v} but Tampermonkey has v${ver}: it switches at the next game reload`);
  rep.push(`SCRIPT v${ver} installed · ${runTxt} · on ${localStorage.getItem('ppManager:on')} · strategy ${localStorage.getItem('ppManager:strategy')} · mode ${localStorage.getItem('ppManager:mode')}`);
  const sv = (getJ('flash.save.main', {}) || {}).data || {};
  const plane = (sv.fleet || []).find((f) => f.reg === sv.plane);
  rep.push(`SAVE bank $${Math.round(sv.money || 0).toLocaleString()} · flying ${plane ? plane.type : '?'} · fleet ${(sv.fleet || []).map((f) => f.type).join(',')} · licences ${(sv.licenses || []).join(',')} · flights ${(sv.stats || {}).flights}`);
  const lines = getJ('ppManager:log', []);
  const since = Date.now() - 8 * 864e5, recent = [];
  for (const l of lines) { const t = Date.parse(l.slice(0, l.indexOf('  '))); if (!isNaN(t) && t >= since) recent.push([t, l.slice(l.indexOf('  ') + 2)]); }
  const days = {};
  for (const [t, m] of recent) { const d = new Date(t).toLocaleDateString(); days[d] = days[d] || { f: 0, p: 0 }; if (/^took off/.test(m)) days[d].f++; if (PROBLEM.test(m) && !IGNORE.test(m)) days[d].p++; }
  rep.push(`LOG ${recent.length} lines in 8 days · flights/problems by day: ${Object.entries(days).map(([d, v]) => `${d} ${v.f}/${v.p}`).join(', ') || 'none'}`);
  if (!recent.length) warn.push('no log lines in 8 days: the script has not been running (laptop asleep, tab closed, or script off)');
  const seen = {};
  for (const [, m] of recent) if (PROBLEM.test(m) && !IGNORE.test(m)) { const k = m.replace(/\d[\d,.]*/g, '#').slice(0, 120); seen[k] = seen[k] || { n: 0, ex: m.slice(0, 200) }; seen[k].n++; }
  const probs = Object.values(seen).sort((a, b) => b.n - a.n);
  for (const p of probs.slice(0, 30)) rep.push(`  x${p.n} ${p.ex}`);
  const key = recent.filter(([, m]) => /BOUGHT|SOLD|checkride|licence|GAME UPDATE|reloading|STUCK/i.test(m)).slice(-15);
  for (const [t, m] of key) rep.push(`  ${new Date(t).toLocaleString()} ${m.slice(0, 160)}`);
  const dbg = getJ('ppManager:debug', null);
  if (dbg) rep.push(`DEBUG ${dbg.t}: ${dbg.reason} · screen ${dbg.screen} · panel ${dbg.panel} · labels: ${(dbg.labels || []).slice(0, 25).join(' | ')}`);

  window.__ppReport = [...warn.map((w) => 'WARN ' + w), ...rep].join('\n');
  window.__ppCommit = async () => {
    await cache.put('/strings', new Response(JSON.stringify(now)));
    await cache.put('/state', new Response(JSON.stringify({ build: build && build.number, at: new Date().toLocaleString() })));
    return `saved: build ${build && build.number}, ${now.length} strings`;
  };
  return `build ${build ? build.number : '?'} (last ${last || 'never'}) · ${newer.length} new builds · ${warn.length} warnings · ${probs.length} problem kinds in log · script v${ver} · report ${window.__ppReport.length} chars in __ppReport`;
})();
