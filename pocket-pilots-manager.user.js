// ==UserScript==
// @name         Pocket Pilots Manager
// @namespace    justus.pocketpilots
// @version      6.13
// @description  Plays Pocket Pilots on its own toward the big passenger jets: picks jobs by $/hr (company, route, world-event and new-airport aware), takes checkrides, buys and sells planes, daily check-in, taps the game's Update card. Phone alerts (free ntfy app), dead-man alarm, overnight and weekly reports, licence progress, logbook, records, passport, projections, company scoreboard. Updates itself weekly from GitHub. Toggle: bar top-left or Alt+Shift+A.
// @match        https://pilots.nimblebit.com/*
// @run-at       document-start
// @grant        none
// @sandbox      raw
// @homepageURL  https://github.com/Cactus11736/plane-manager
// @updateURL    https://raw.githubusercontent.com/Cactus11736/plane-manager/main/pocket-pilots-manager.user.js
// @downloadURL  https://raw.githubusercontent.com/Cactus11736/plane-manager/main/pocket-pilots-manager.user.js
// ==/UserScript==

(function () {
  'use strict';
  if (window.__ppAutofly) return; // same guard as v1: only one copy ever runs
  window.__ppAutofly = true;
  const VERSION = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '6.13'; // keep the fallback equal to @version
  try { localStorage.setItem('ppManager:version', VERSION); } catch (e) {} // read by the weekly check (tools/weekly-check.js)

  // ===================== SETTINGS =====================
  const CFG = {
    tickMs: 2000,
    checkrides: true,            // take every checkride the landing card offers
    skipCheckrides: ['heli', 'twinheli', 'heavylift'], // no helicopters: the jet path is PPL > CPL > Multi > (IFR) > Jet > ATP > Heavy
    buyPlanes: true,             // buy upgrades from the Shop at airports you land at
    upgradeRatio: 1.2,           // only buy a plane that scores at least 1.2x your current one
    finalPlane: 'a380',          // ...except this one (the biggest): bought once it's affordable even if it scores only a bit better.
                                 // 'a380' is the 525-seat Cloudliner (Dec 25 2026). Until its specs are in PLANES the script won't buy it,
                                 // and the Condor isn't bought either (the game says it earns about the same as the Albatross), so the
                                 // bank keeps growing toward the Cloudliner. 'condor' for the old target, '' to stop at the Albatross.
    waitForBetterHours: 24,      // ...but skip it if a plane 15% better than that is within this many hours of your recent earnings
    sellOld: true,               // after buying, sell the old plane parked here (55% back)
    sellRemote: true,            // sell planes you no longer fly wherever they're parked (35% back elsewhere)
    fetchPlanes: true,           // can afford the next plane but it isn't sold here? Look it up ("Find a plane") and go get it
    fetchMaxNm: 800,             // ...if the nearest one is within this many nm: a paid job there if the board has one, else a free flight
    routes: true,                // take the board's multi-leg routes when leg pay plus the end bonus (15% of pay per leg) beats the best job.
                                 // A route that's under way is always finished, whatever this says: anything else in that plane ends it

    // Since the game's Nov 17 update every job flies itself: passengers take the sight photo ("always a good one"),
    // the survey camera fires on its own, the captain flies fire runs, the crew spots search parties. So the script
    // no longer takes photos, taps drops or skips any kind of job. (Old settings kept off, for the record.)
    sightPhotos: false,
    photoTarget: 80,
    maxPhotoShots: 8,
    surveyPhotos: false,
    fireDrops: false,
    dailyCheckin: true,          // tap the free daily check-in once a day
    alerts: true,                // phone alerts through the free ntfy app (topic is shown under Report)
    summaryHour: 8,              // overnight summary at 8 AM
    handsOffSec: 30,             // the script pauses whenever you've clicked or typed in the game this recently (click the status line to resume early)
    copilotPhotoWaitSec: 60,     // (unused since jobs went passive)
    sarIfActiveMin: 15,          // (unused since jobs went passive)
    autoSleep: true,             // switch to Asleep after an hour without touching the game between 11 PM and 8 AM; back to Around after the 8 AM summary
    heartbeatMin: 5,             // ping your healthchecks.io check this often (set the URL under Report > Setup)
    sampleMin: 15,               // history sample every 15 min (charts), kept for 7 days; plus one per day for 400 days
    keepAliveInBackground: true, // keep the game running while you're on another tab (only while ON)
    backgroundFps: 20,           // frame rate while hidden (the game needs 12+ to keep real time)
    barnFinds: 'skip',           // barn-find cards: 'skip' taps Later. A restored barn find can never be sold, so it only costs the jet path
    homeField: { code: 'S43', name: 'Harvey Field', lat: 47.908, lon: -122.103 }, // "Home" strategy target (Snohomish, WA)
    localRadiusNm: 300,          // Home / Company field: once within this many nm, stay within it
    placeMargin: 0.25,           // Home / Company field: accept up to 25% lower $/hr to head there or stay local
    licenceMargin: 0.70,         // Licences: accept up to 70% lower $/hr for hub / new-country / new-airport jobs
    eventHelpOnce: true,         // world events: make sure of one delivery a week (it shares in tier payouts worth up to $80,000)
    eventMargin: 0.50,           // ...taking an event job if it pays at least half the best rate (not on Home / Company field)
    skipUnflyable: true,         // a job the game won't fly (its Fly button reads "Can’t fly", "UBBB · Hills block takeoff"...): skip that
                                 // destination for an hour and fly the next best job; alert if no job here can be flown (false = old behaviour)
    autoUpdateGame: true,        // tap Update on the game's "New version" card when on the ground (else it waits for you forever)
    licenceFreeFlightNm: 600,    // Licences, when a licence needs countries: free-fly to the nearest new country if it's this close (double when all in; 0 = never)
                                 // (any pay once all you're waiting on is a licence)
    maxFlights: 0,               // stop after N take-offs per page load (0 = no limit)
    dryRun: false,               // true = log what it would tap, tap nothing
  };
  const KEY_ON = 'ppManager:on', KEY_LOG = 'ppManager:log', KEY_CHECKIN = 'ppManager:checkinTry';
  const KEY_MODE = 'ppManager:mode', KEY_STRAT = 'ppManager:strategy', KEY_NTFY = 'ppManager:ntfy';
  const KEY_SNAP = 'ppManager:snap', KEY_SUMDAY = 'ppManager:summaryDay', KEY_EVENTS = 'ppManager:events';
  const KEY_HC = 'ppManager:healthcheck', KEY_BOOK = 'ppManager:logbook', KEY_PENDING = 'ppManager:pendingFlight';
  const KEY_HOURLY = 'ppManager:hourly', KEY_DAILY = 'ppManager:daily', KEY_ACH = 'ppManager:achievements';
  const KEY_SEEN = 'ppManager:seen', KEY_AUTO = 'ppManager:autoAsleep', KEY_APTS = 'ppManager:airports';
  const getJ = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const setJ = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('[manager] could not save', k, e); } };
  let on = localStorage.getItem(KEY_ON) === '1';
  let mode = localStorage.getItem(KEY_MODE) || 'around';       // 'around' (co-pilot) or 'asleep'
  let strategy = localStorage.getItem(KEY_STRAT) || 'money';
  // How much $/hr the script gives up to prefer company jobs (co) or jobs to new airports (nw).
  const STRATEGIES = {
    money: { label: 'Max money', co: 0.15, nw: 0.10, nwNeeded: 0.30, about: 'Best $/hr. Company jobs win if within 15% of it, new airports within 10%.' },
    passport: { label: 'Passport run', co: 0.15, nw: 0.50, nwNeeded: 0.50, about: 'Collects stamps: a job to an airport you haven\'t landed at wins if it pays at least half the best rate. The game pays $250 per new airport, $5,000 per new country.' },
    company: { label: 'Company grinder', co: 0.50, nw: 0.10, nwNeeded: 0.30, about: 'Company jobs whenever they pay at least half the best rate.' },
    home: { label: 'Home: Harvey Field', kind: 'place', target: 'home', co: 0, nw: 0, nwNeeded: 0, about: 'Works within 300 nm of Harvey Field (S43); when away, picks jobs that head back. Up to 25% less pay.' },
    cofield: { label: 'Company field', kind: 'place', target: 'company', co: 0, nw: 0, nwNeeded: 0, about: 'Same as Home, around your company\'s base.' },
    licence: { label: 'Licences', kind: 'licence', co: 0, nw: 0, nwNeeded: 0, about: 'Goes after what your next licence still needs (new countries, hubs, airports) for up to 70% less pay. Short of countries, it heads for the nearest border and free-flies across when close.' },
  };
  const strat = () => STRATEGIES[strategy] || STRATEGIES.money;

  // Your own clicks and keys (not the script's) put it hands-off for a while.
  let lastUserInput = 0, ui = null;
  const NOT_PLAYING_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'OS', 'AltGraph', 'CapsLock', 'NumLock', 'ScrollLock', 'PrintScreen', 'Fn', 'Tab', 'ContextMenu']);
  for (const ev of ['pointerdown', 'keydown', 'wheel']) {
    window.addEventListener(ev, (e) => {
      if (!e.isTrusted || (ui && ui.root.contains(e.target))) return;
      // Modifier keys and shortcuts (screenshots, Alt+Tab, Ctrl+T...) aren't playing the game.
      if (ev === 'keydown' && (NOT_PLAYING_KEYS.has(e.key) || e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key))) return;
      lastUserInput = Date.now();
    }, true);
  }

  // ===================== BACKGROUND KEEP-ALIVE =====================
  // The game stops its loop when document.hidden is true. Chrome stops requestAnimationFrame in hidden tabs,
  // and can hold a tab that isn't in front to ~1 frame/s even when it still reports "visible" (tested).
  // While ON: the game is told the tab is visible, and a Web Worker clock (which Chrome doesn't slow) serves
  // any frame the browser is late with, plus this script's own timers.
  const DocP = Document.prototype;
  const hiddenD = Object.getOwnPropertyDescriptor(DocP, 'hidden'), visD = Object.getOwnPropertyDescriptor(DocP, 'visibilityState');
  const realHidden = () => hiddenD.get.call(document);
  const keepAlive = () => CFG.keepAliveInBackground && on;
  Object.defineProperty(DocP, 'hidden', { configurable: true, enumerable: hiddenD.enumerable, get() { return keepAlive() ? false : hiddenD.get.call(this); } });
  Object.defineProperty(DocP, 'visibilityState', { configurable: true, enumerable: visD.enumerable, get() { return keepAlive() ? 'visible' : visD.get.call(this); } });

  const nativeRAF = window.requestAnimationFrame.bind(window), nativeCAF = window.cancelAnimationFrame.bind(window);
  const rafs = new Map();
  let rafId = 0, lastBgFrame = 0;
  const bgFrames = () => keepAlive() && realHidden();
  const framePeriod = () => 1000 / CFG.backgroundFps;
  // The game steps a flight at most 5 x 1/60 s per frame and drops whatever time is left over, so late frames (a
  // throttled background tab, a busy or half-asleep laptop) lose flight time for good: some flights took 2 to 4 times
  // as long as they should (Nov 17-19 logbook). The dropped time is handed back as Q.away, the game's own catch-up
  // for an app that was closed mid-flight, which fast-forwards the plane to where it really is.
  let lastGameFrame = 0, lastFrameFlying = false, awayGiven = 0;
  function giveBackTime() {
    const now = performance.now(), gap = now - lastGameFrame;
    if (gap < 2) return; // another callback of the same frame
    let flying = false;
    try {
      const st = window.__flashHot && window.__flashHot.state;
      flying = !!(st && st.screen === 'flight' && st.flight && !st.watch && !st.live);
      // only between two frames of the same flight: the gap before take-off was airport time
      if (flying && lastFrameFlying && keepAlive() && gap > 150) { const s = Math.min(gap - 1000 / 12, 6 * 3600e3) / 1000; st.away = (st.away || 0) + s; awayGiven += s; }
    } catch (e) {}
    lastGameFrame = now; lastFrameFlying = flying;
  }
  const armNative = (id, e) => { e.n = nativeRAF((ts) => { if (rafs.get(id) === e) { rafs.delete(id); giveBackTime(); e.cb(ts); } }); };
  window.requestAnimationFrame = function (cb) {
    const id = ++rafId, e = { cb, n: 0, t: performance.now() };
    rafs.set(id, e);
    if (!bgFrames()) armNative(id, e);
    return id;
  };
  window.cancelAnimationFrame = function (id) { const e = rafs.get(id); if (e) { rafs.delete(id); if (e.n) nativeCAF(e.n); } };
  function runBgFrame(ts) {
    const batch = [...rafs.values()];
    rafs.clear();
    if (batch.length) giveBackTime();
    for (const e of batch) { if (e.n) nativeCAF(e.n); try { e.cb(ts); } catch (err) { console.error('[manager] frame', err); } }
  }
  window.addEventListener('visibilitychange', (e) => {
    if (!realHidden()) for (const [id, f] of rafs) if (!f.n) armNative(id, f); // back on screen: hand frames back to the browser
    keepAwake();
    if (keepAlive()) e.stopImmediatePropagation(); // the game never hears that it was hidden
  }, true);

  // One heartbeat for everything: frames while hidden, this script's timers and its main tick.
  const timers = [];
  let heart = false, lastTick = 0;
  function after(ms, fn) { if (heart) timers.push({ at: performance.now() + ms, fn }); else setTimeout(fn, ms); }
  function beat() {
    const t = performance.now();
    if (timers.length) {
      const due = [];
      for (let i = timers.length - 1; i >= 0; i--) if (timers[i].at <= t) due.push(timers.splice(i, 1)[0]);
      due.sort((a, b) => a.at - b.at).forEach((d) => { try { d.fn(); } catch (err) { console.error('[manager] timer', err); } });
    }
    if (keepAlive() && rafs.size && t - lastBgFrame >= framePeriod() - 5) {
      let oldest = t;
      for (const e of rafs.values()) if (e.t < oldest) oldest = e.t;
      if (realHidden() || t - oldest > framePeriod() - 5) { lastBgFrame = t; runBgFrame(t); } // hidden, or the browser is late
    }
    if (t - lastTick >= CFG.tickMs) { lastTick = t; try { tick(); } catch (err) { console.error('[manager] tick', err); } }
    if (ui && ui.open && Date.now() - (ui.rendered || 0) >= 2000) { try { renderPanel(); } catch (err) { console.error('[manager] panel', err); } } // same clock as ui.rendered
  }
  try {
    const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 15);'], { type: 'text/javascript' })));
    w.onmessage = beat;
    heart = true;
  } catch (err) {
    console.warn('[manager] Worker clock unavailable, background play will be slow', err);
  }

  // Fixed-wing ladder: [name, license, cruiseKt, seats, cargoKg, price]. From the game's own plane table.
  const PLANES = {
    sparrow: ['Sparrow', 'student', 82, 1, 50, 35000],
    skylark: ['Skylark', 'student', 122, 3, 100, 60000],
    bushmaster: ['Bushmaster', 'ppl', 125, 6, 600, 75000],
    swallow: ['Swallow', 'ppl', 172, 4, 200, 95000],
    packhorse: ['Packhorse', 'cpl', 180, 9, 1300, 150000],
    puffin: ['Puffin', 'multi', 170, 19, 1800, 220000],
    monarch: ['Monarch', 'multi', 290, 9, 900, 400000],
    shire: ['Shire', 'multi', 215, 36, 3400, 600000],
    swift: ['Swift', 'jet', 305, 5, 200, 500000],
    stratus: ['Stratus', 'jet', 470, 8, 700, 1200000],
    zephyr: ['Zephyr', 'jet', 445, 50, 5500, 1900000],
    heron: ['Heron', 'atp', 340, 76, 7500, 2000000],
    pelican: ['Pelican', 'atp', 410, 85, 9000, 2700000],
    a220: ['Gannet', 'atp', 447, 120, 12000, 3200000], // added Nov 19, 2026: shorter runway than the Skyliner
    skyliner: ['Skyliner', 'atp', 450, 150, 15000, 4000000],
    kestrel: ['Kestrel', 'heavy', 460, 200, 20000, 7000000],
    albatross: ['Albatross', 'heavy', 490, 300, 30000, 14000000],
    condor: ['Condor', 'heavy', 490, 400, 40000, 28000000],
  };
  // [endurance hours, runway m] from the game's tables (Nov 2026): range ≈ endurance x cruise.
  const PERF = { sparrow: [3, 200], skylark: [4.5, 450], bushmaster: [4.5, 300], swallow: [5, 550], packhorse: [5.5, 600], puffin: [4.5, 400], monarch: [6, 1000], shire: [4, 1200],
    swift: [4, 750], stratus: [7, 1100], zephyr: [4, 1650], heron: [3.5, 1280], pelican: [3.5, 1350], a220: [7.6, 1463], skyliner: [9, 1900], kestrel: [8, 2100], albatross: [15, 2700], condor: [14.3, 3000] };
  const rangeNm = (type) => (PERF[type] && PLANES[type] ? PERF[type][0] * PLANES[type][2] : 0);
  // Earning-power estimate: speed x sqrt(capacity). Job pay grows with load and distance; sqrt because big planes rarely fill.
  const score = (type) => { const p = PLANES[type]; return p ? p[2] * Math.sqrt(p[3] + p[4] / 100) : 0; };
  const TYPE_BY_NAME = Object.fromEntries(Object.entries(PLANES).map(([t, p]) => [p[0], t]));
  const MAIN_LINE = ['ppl', 'cpl', 'multi', 'jet', 'atp', 'heavy'];
  // Checkride fees are unique, so the fee on the button tells which license it is.
  const JET_PATH = ['ppl', 'cpl', 'multi', 'ifr', 'jet', 'atp', 'heavy'];
  // The game's own licence names and short codes.
  const LIC_NAMES = { student: 'Student Pilot', ppl: 'Private Pilot', night: 'Night Rating', ifr: 'Instrument Rating', cpl: 'Commercial Pilot', multi: 'Multi-Engine Rating', jet: 'Jet Type Rating', atp: 'Airline Transport Pilot', heavy: 'Heavy Jet Rating', heli: 'Helicopter Rating', twinheli: 'Twin-Turbine Helicopter Rating', heavylift: 'Heavy-Lift Helicopter Rating', tiltrotor: 'Tiltrotor Rating' };
  const LIC_SHORT = { student: 'SPL', ppl: 'PPL', night: 'NIGHT', ifr: 'IFR', cpl: 'CPL', multi: 'ME', jet: 'JET', atp: 'ATP', heavy: 'HVY', heli: 'HELI', twinheli: 'TWIN-H', heavylift: 'LIFT', tiltrotor: 'TILT' };
  const licName = (id) => LIC_NAMES[id] || id;
  const licShort = (id) => LIC_SHORT[id] || id;
  const CHECKRIDE_FEE = { ppl: 1500, night: 1000, ifr: 5000, cpl: 10000, multi: 20000, jet: 60000, atp: 120000, heavy: 750000, heli: 8000, twinheli: 40000, heavylift: 150000 };
  const AIRPORTS_NEEDED = { ppl: 3, cpl: 8, multi: 15, jet: 0, atp: 30, heavy: 0 };

  // ===================== CANVAS TEXT TRACKER =====================
  // The UI is canvas-only, so record where every string is drawn (including into off-screen caches later copied onto #game).
  const labels = new WeakMap();   // canvas -> Map(key -> {text, x, y, t})
  const lastFill = new WeakMap();
  const store = (c) => { let m = labels.get(c); if (!m) labels.set(c, (m = new Map())); return m; };
  const put = (c, text, x, y, t) => store(c).set(text + '|' + Math.round(x) + ',' + Math.round(y), { text, x, y, t });

  // The game redraws its menus only when something tells it to (input, or its own actions). The script changes the
  // game's state directly, so after each change it nudges a redraw with a key-up of an unused key (F24), which the
  // game otherwise ignores. Without this, an idle game (overnight, or in a background tab) kept showing the old panel.
  let lastGameDraw = 0;
  function nudge() { if (CFG.dryRun) return; try { window.dispatchEvent(new KeyboardEvent('keyup', { code: 'F24', key: 'F24', bubbles: true })); } catch (e) {} }

  function record(ctx, text, x, y) {
    if (typeof text !== 'string' || !text.trim()) return;
    const c = ctx.canvas, now = performance.now();
    if (c.id === 'game') lastGameDraw = now;
    if (c.id !== 'game' && now - (lastFill.get(c) || 0) > 30) labels.delete(c); // a cache re-render starts clean
    lastFill.set(c, now);
    const m = ctx.getTransform(), w = ctx.measureText(text).width, a = ctx.textAlign, b = ctx.textBaseline;
    const fs = +((ctx.font.match(/([\d.]+)px/) || [0, 12])[1]);
    const cx = a === 'center' ? x : (a === 'right' || a === 'end') ? x - w / 2 : x + w / 2;
    const cy = b === 'middle' ? y : (b === 'top' || b === 'hanging') ? y + fs / 2
      : (b === 'bottom' || b === 'ideographic') ? y - fs / 2 : y - fs * 0.35;
    put(c, text, m.a * cx + m.c * cy + m.e, m.b * cx + m.d * cy + m.f, now);
  }

  function copyLabels(ctx, args) {
    const img = args[0], src = labels.get(img);
    if (!src || !src.size) return;
    let sx = 0, sy = 0, sw = img.width, sh = img.height, dx, dy, dw, dh;
    if (args.length === 3) { dx = args[1]; dy = args[2]; dw = sw; dh = sh; }
    else if (args.length === 5) { [, dx, dy, dw, dh] = args; }
    else { [, sx, sy, sw, sh, dx, dy, dw, dh] = args; }
    const m = ctx.getTransform(), t = performance.now();
    if (ctx.canvas.id === 'game') lastGameDraw = t;
    for (const p of src.values()) {
      if (p.x < sx || p.x > sx + sw || p.y < sy || p.y > sy + sh) continue;
      const lx = dx + (p.x - sx) * dw / sw, ly = dy + (p.y - sy) * dh / sh;
      put(ctx.canvas, p.text, m.a * lx + m.c * ly + m.e, m.b * lx + m.d * ly + m.f, t);
    }
  }

  for (const C of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D]) {
    if (!C) continue;
    const P = C.prototype, oFill = P.fillText, oDraw = P.drawImage, oClear = P.clearRect;
    P.fillText = function (text, x, y) { try { record(this, text, x, y); } catch (e) {} return oFill.apply(this, arguments); };
    P.drawImage = function () { const r = oDraw.apply(this, arguments); try { copyLabels(this, arguments); } catch (e) {} return r; };
    P.clearRect = function (x, y, w, h) {
      try { const c = this.canvas, m = this.getTransform(); if (x <= 0 && y <= 0 && w * m.a >= c.width && h * m.d >= c.height) labels.delete(c); } catch (e) {}
      return oClear.apply(this, arguments);
    };
  }
  for (const C of [window.HTMLCanvasElement, window.OffscreenCanvas]) {
    if (!C) continue;
    for (const k of ['width', 'height']) {
      const d = Object.getOwnPropertyDescriptor(C.prototype, k);
      if (!d || !d.set) continue;
      Object.defineProperty(C.prototype, k, { configurable: true, enumerable: d.enumerable, get: d.get, set(v) { labels.delete(this); d.set.call(this, v); } });
    }
  }

  // All labels from the newest frame matching test, in viewport coords, sorted top to bottom.
  function findAll(test) {
    const g = document.getElementById('game'), m = g && labels.get(g);
    if (!m) return [];
    if (m.size > 4000) { const cut = performance.now() - 2000; for (const [k, v] of m) if (v.t < cut) m.delete(k); }
    let latest = 0;
    for (const v of m.values()) if (v.t > latest) latest = v.t;
    const r = g.getBoundingClientRect(), kx = r.width / g.width, ky = r.height / g.height, out = [];
    for (const v of m.values()) if (v.t >= latest - 500 && test(v.text)) out.push({ text: v.text, x: r.left + v.x * kx, y: r.top + v.y * ky });
    return out.sort((a, b) => a.y - b.y);
  }
  const findLast = (test) => { const a = findAll(test); return a.length ? a[a.length - 1] : null; };
  const rx = (r) => (t) => r.test(t);
  // Game money format: "$4,778", "$1.25M", "$14M"
  const dollars = (s) => { const m = String(s).match(/\$([\d,]+(?:\.\d+)?)(M?)/); return m ? +m[1].replace(/,/g, '') * (m[2] ? 1e6 : 1) : 0; };
  const fmt = (n) => '$' + Math.round(n).toLocaleString('en-US');

  // ===================== TAPPING (with real-money guard) =====================
  const REAL_MONEY = /\$\d+\.\d\d(?!\d*M)|\/mo\b|Club|[Ll]ivery|[Ll]iveries|Stripe|Restore purchases/; // never tap these
  const CASH_PRICE = /\$\d+\.\d\d(?!\d*M)/; // store packs show cents ($1.99); in-game money never does ($1.25M is skipped)
  let waitUntil = 0;
  function tap(p, cooldownMs, why) {
    waitUntil = Date.now() + cooldownMs;
    if (REAL_MONEY.test(p.text)) { log(`REFUSED to tap "${p.text}": real-money UI`); return false; }
    if (CFG.dryRun) { log(`[dry run] ${why}: "${p.text}" at ${Math.round(p.x)},${Math.round(p.y)}`); return true; }
    const g = document.getElementById('game');
    const base = { bubbles: true, cancelable: true, composed: true, pointerId: 9001, pointerType: 'mouse', isPrimary: true, button: 0, clientX: p.x, clientY: p.y };
    g.dispatchEvent(new PointerEvent('pointerdown', { ...base, buttons: 1 }));
    after(60, () => g.dispatchEvent(new PointerEvent('pointerup', { ...base, buttons: 0 })));
    return true;
  }
  const pause = (ms) => { waitUntil = Date.now() + ms; nudge(); after(150, nudge); };

  // ===================== HELPERS =====================
  const sleep = (ms) => new Promise((r) => after(ms, r));
  function key(code) {
    const k = code === 'Space' ? ' ' : code === 'Escape' ? 'Escape' : code.replace('Key', '').toLowerCase();
    const o = { code, key: k, bubbles: true, cancelable: true };
    if (CFG.dryRun) return log(`[dry run] key ${code}`);
    window.dispatchEvent(new KeyboardEvent('keydown', o));
    after(50, () => window.dispatchEvent(new KeyboardEvent('keyup', o)));
  }
  const distM = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(x)); };
  // Job kinds. Nothing is skipped any more: every kind flies itself since the game's Nov 17 update, and a job the plane
  // can't do sits in the board's separate "can't take" list, which the script never reads.
  const isSar = (j) => !!j && (j.kind === 'sar' || !!j.sar);
  const isFire = (j) => !!j && (j.kind === 'fire' || !!j.fire);
  const isSurvey = (j) => !!j && (j.kind === 'survey' || !!j.survey);
  const sarOk = () => mode === 'around' && Date.now() - lastUserInput < CFG.sarIfActiveMin * 60e3;
  const badJob = () => false;
  // Jobs the game won't let this plane fly (builds 257-264, Dec 2026: hills, poles, short runways, full groups). The Fly
  // button is replaced by the reason, split on " · " ("UBBB" / "Hills block takeoff"), or by "Can’t fly" / "Tap for
  // details" when the reason is long. Such a destination is skipped for an hour (CFG.skipUnflyable). If job after job is
  // refused at one airport, the plane itself probably can't leave it (that takes a jump): alert and hold.
  const NOFLY_RX = /^(Can.t fly|Tap for details|Hills block takeoff|That group.s full)$| · Hills block takeoff$|runway is too short|can.t climb (back )?out|: jump it /;
  const noFly = new Map(); // 'to:CODE' → when it was refused
  const noFlyHit = (r) => !!r.code && Date.now() - (noFly.get('to:' + r.code) || 0) < 3600e3;
  let noFlyRun = { at: '', n: 0 };
  // The board's Fly button: "Fly to KPAE", "Fly the tour", "Fly your first solo", "Fly to X & back", and on a route "Fly leg 2 to CYXE".
  const FLY_RX = /^Fly (to |the |your |leg \d+ to )/;
  // Multi-leg routes (game update, Nov 2026). The save holds the route under way: { id, name, reg, legs: [...], i (next leg), bonus, by }.
  // Only the plane it's booked to flies it, each leg is its own Fly, and the bonus (15% of the legs' pay per leg) comes on the last landing.
  // Flying anything else in that plane ends it and the bonus is lost; so does waiting more than 24 h between legs.
  const ROUTE_BONUS = 0.15;
  const liveRoute = (sv) => { const r = sv && sv.route; return r && Array.isArray(r.legs) && r.i < r.legs.length && !(r.by && Date.now() > r.by + 60e3) ? r : null; };
  const routeHere = (sv) => { const r = liveRoute(sv); return r && r.reg === sv.plane ? r : null; };
  const isLeg = (j, r) => !!(j && j.rl && r && j.rl.id === r.id && j.rl.i === r.i);
  let routeGaveUp = ''; // "routeId:leg" when the next leg couldn't be found on the board (it lapsed): don't insist on it
  // Pay labels of the board's rows, top to bottom (between the sort menu and the Fly button).
  function boardRows() {
    const sort = findLast(rx(/^Best \$ an hour/));
    const fly = findLast((t) => FLY_RX.test(t) || /^(Take off|Filing flight plan)/.test(t));
    const top = sort ? sort.y + 10 : 0, bottom = fly ? fly.y - 30 : window.innerHeight;
    return findAll(rx(/^\$[\d,]+(\.\d+)?M?$/)).filter((r) => r.y > top && r.y < bottom && r.x > window.innerWidth * 0.5);
  }

  // ===================== GAME DATA =====================
  function readSave() { try { return JSON.parse(localStorage.getItem('flash.save.main')).data; } catch (e) { return null; } }
  const currentType = (sv) => (sv.fleet.find((f) => f.reg === sv.plane) || ((sv.company && sv.company.fleet) || []).find((f) => f.reg === sv.plane) || {}).type;
  const flyingCompanyPlane = (sv) => !sv.fleet.some((f) => f.reg === sv.plane) && ((sv.company && sv.company.fleet) || []).some((f) => f.reg === sv.plane);
  const visitedCount = (sv) => Object.values(sv.visited || {}).filter((v) => v && v.n > 0).length;
  function airportsAreBottleneck(sv) {
    const next = MAIN_LINE.find((id) => !sv.licenses.includes(id));
    return !!next && visitedCount(sv) < (AIRPORTS_NEEDED[next] || 0);
  }
  // The Fly button's subtitle: "$4,778 · 44m" or "$9,120 · 1h 05m" (after-cost pay, flight time).
  function selectedRate() {
    const RATE = /^(\$[\d,]+(?:\.\d+)?M?) · (?:(\d+)h (\d+)m|(\d+)m)/;
    const s = findLast(rx(RATE));
    if (!s) return null;
    const m = s.text.match(RATE);
    const mins = m[2] ? +m[2] * 60 + +m[3] : +m[4];
    const net = dollars(m[1]);
    return { net, mins, perHour: net / Math.max(1, mins) * 60 };
  }

  // A flight plan in progress or filed (the game's panel and button texts).
  const planInProgress = () => findLast(rx(/^(FLIGHT PLAN FILED|FILING FLIGHT PLAN|Filing flight plan)/));
  const takeOffButton = () => findLast(rx(/^Take off( ·|$)/));
  // ===================== WORLD EVENT =====================
  // One a week, Monday to Monday UTC (World screen). Event jobs pay x1.3 (x1.1 once the goal is reached) and each tier
  // the shared goal reaches pays EVERYONE who delivered at least one load: 25% $5,000, 50% $15,000, 100% $40,000,
  // 150% and 200% $10,000 each (the game's own table). One delivery a week is worth up to $80,000, so the script makes
  // sure of that one; after it, event jobs are just jobs. Live numbers come from the game's /api/world feed.
  const EVENT = { d: null, t: 0, helped: '' };
  const EVENT_TIERS = [[0.25, 5000], [0.5, 15000], [1, 40000], [1.5, 10000], [2, 10000]];
  function worldEvent() {
    if (Date.now() - EVENT.t > 10 * 60e3) {
      EVENT.t = Date.now();
      fetch('/api/world?v=2').then((r) => r.json()).then((w) => { EVENT.d = w && w.event && w.event.name ? w.event : null; }).catch(() => {});
    }
    const e = EVENT.d;
    return e && (!e.ends || Date.now() < e.ends) ? e : null;
  }
  const eventMine = (sv, e) => (e && e.mine && sv && sv.pid ? e.mine[sv.pid] || 0 : 0);
  function eventHelpWanted(sv) {
    if (!CFG.eventHelpOnce || strat().kind === 'place') return false;
    const e = worldEvent();
    return !!(e && !eventMine(sv, e) && EVENT.helped !== e.key);
  }
  const eventUnits = (e, u) => (e.unit === '100 kg' ? `${(u / 10).toFixed(1)} t` : `${Math.round(u).toLocaleString('en-US')} ${e.unit || ''}`.trim());
  function eventLine(sv) {
    const e = worldEvent();
    if (!e) return '';
    const pct = e.goal ? e.units / e.goal : 0, mine = eventMine(sv, e);
    const paid = EVENT_TIERS.filter(([at]) => pct >= at).reduce((a, [, p]) => a + p, 0);
    const rank = mine ? Object.values(e.mine || {}).filter((x) => x > mine).length + 1 : 0;
    const left = e.ends ? Math.max(0, Math.round((e.ends - Date.now()) / 3600e3)) : 0;
    return `${e.name} (${e.mode || 'inside'}) · goal ${e.goal ? Math.round(pct * 100) + '%' : 'set after day one'} · `
      + (mine ? `you ${eventUnits(e, mine)}, ${rank}th of ${e.pilots}: tiers so far pay you ${fmt(paid)}` : `you haven't delivered yet: one load shares in up to ${fmt(80000)}`)
      + ` · ${left} h left`;
  }

  function doTakeOff(st, t) {
    tap(t, 10000, 'take off');
    departedAt = Date.now(); plan = [];
    if (!CFG.dryRun) flights++;
    const j = st.job, sv = readSave();
    if (j) {
      if (j.event && EVENT.d && !EVENT.helped) { EVENT.helped = EVENT.d.key; if (sv && !eventMine(sv, EVENT.d)) log(`WORLD EVENT: first delivery this week (${EVENT.d.name}): you share in the tier payouts from here`); }
      recordEvent('takeoff', { gross: j.pay });
      if (sv) finishFlight(sv);
      setJ(KEY_PENDING, { t0: Date.now(), from: j.from, to: j.to, what: j.what, kind: j.kind, gross: j.pay, earned0: sv ? sv.stats.earned || 0 : 0, plane: sv ? currentType(sv) : '' });
      log(`took off: ${j.what} to ${j.to} · ${fmt(j.pay)} gross`);
    } else log('took off (filed plan)');
  }

  // ===================== AIRPORT STEPS =====================
  let plan = [], stepStart = 0, visit = '', reserve = 0, flights = 0, departedAt = 0;
  const DONE = 'done';
  const nextStep = () => { plan.shift(); stepStart = Date.now(); };
  const backToJobs = (st) => { st.info = null; st.sellArm = ''; st.panel = 'jobs'; st.scroll = 0; nudge(); };

  function stepCheckin() {
    return {
      name: 'check-in', k: 0, timeout: 30000, cleanup: backToJobs,
      run(st, sv) {
        if (this.k === 0) {
          const c = sv.checkin || { day: -1, t: 0 };
          const eligible = Math.floor(Date.now() / 864e5) > (c.day ?? -1) && Date.now() - (c.t || 0) >= 8 * 3600e3;
          const lastTry = +localStorage.getItem(KEY_CHECKIN) || 0;
          if (!CFG.dailyCheckin || !eligible || Date.now() - lastTry < 3600e3) return DONE;
          localStorage.setItem(KEY_CHECKIN, String(Date.now()));
          st.panel = 'jumps'; st.scroll = 0; this.k = 1; pause(2000); return;
        }
        if (this.k === 1) {
          const b = findLast(rx(/^Check in · /));
          if (b) { tap(b, 3000, 'daily check-in'); log(`daily check-in: ${b.text}`); }
          else log('daily check-in: button not found, skipped');
          this.k = 2; return;
        }
        backToJobs(st); pause(1500); return DONE;
      },
    };
  }

  function stepShop() {
    return {
      name: 'shop', k: 0, timeout: 45000, cleanup: backToJobs,
      run(st, sv) {
        if (this.k === 0) {
          if (!CFG.buyPlanes) return DONE;
          st.panel = 'shop'; st.scroll = 0; this.k = 1; pause(2000); return;
        }
        if (this.k === 1) {
          // A company plane keeps 30% of every job's pay, so it counts as 70% of its score: owning beats borrowing.
          const cur = currentType(sv), curScore = (score(cur) || score('skylark')) * (flyingCompanyPlane(sv) ? 0.7 : 1);
          const owned = new Set(sv.fleet.map((f) => f.type));
          const nearby = findLast(rx(/^NEARBY · /));
          const cutoff = nearby ? nearby.y : window.innerHeight - 60;
          const budget = sv.money - reserve;
          const rows = findAll((t) => t in TYPE_BY_NAME).filter((r) => r.y < cutoff);
          let best = null;
          for (const r of rows) {
            const type = TYPE_BY_NAME[r.text], p = PLANES[type];
            if (owned.has(type) || !sv.licenses.includes(p[1]) || p[5] > budget) continue;
            if (!worthIt(type, curScore)) continue;
            if (!best || score(type) > score(best.type)) best = { type, row: r };
          }
          if (!best) { backToJobs(st); pause(1500); return DONE; }
          this.type = best.type;
          tap(best.row, 2000, `open ${best.row.text}`);
          this.k = 2; return;
        }
        if (this.k === 2) {
          if (st.panel !== 'info' || !st.info || st.info.type !== this.type || st.info.sold) {
            log(`shop: ${PLANES[this.type][0]} page didn't open as expected, skipped`);
            backToJobs(st); pause(1500); return DONE;
          }
          const b = findLast(rx(/^Buy · [−-]?\$/));
          if (!b) { log(`shop: no Buy button for ${PLANES[this.type][0]}, skipped`); backToJobs(st); pause(1500); return DONE; }
          tap(b, 1500, 'buy'); this.k = 3; return;
        }
        if (this.k === 3) {
          // The second tap: "Confirm · $X", or "Buy for you · $X" when you're in a company (Dec 2026). It's your own
          // money either way; the company's treasury is a different button ("For TAG"), never tapped.
          const c = findLast(rx(/^(Confirm|Buy for you) · [−-]?\$/));
          if ((!c || st.sellArm !== 'buy:' + this.type) && (this.k3 = (this.k3 || 0) + 1) <= 3) { nudge(); pause(1000); return; }
          if (!c || st.sellArm !== 'buy:' + this.type) { log('shop: second Buy button missing, skipped'); debugDump(st, 'no confirm button', true); backToJobs(st); pause(1500); return DONE; }
          this.before = sv.fleet.length;
          tap(c, 3000, 'confirm buy'); this.k = 4; return;
        }
        if (this.k === 4) {
          const ok = sv.fleet.length > this.before && currentType(sv) === this.type;
          log(ok ? `BOUGHT ${PLANES[this.type][0]} for ${fmt(PLANES[this.type][5])} · bank now ${fmt(sv.money)}`
                 : `shop: buy of ${PLANES[this.type][0]} not confirmed in save yet`);
          if (ok) {
            recordEvent('bought', { plane: this.type, price: PLANES[this.type][5] });
            alertPhone('event', `Bought a ${PLANES[this.type][0]}`, `${fmt(PLANES[this.type][5])} at ${sv.at ? sv.at.code : '?'}. Bank now ${fmt(sv.money)}.`, { tags: 'tada' });
          }
          if (ok && CFG.sellOld) plan.splice(1, 0, stepSell());
          backToJobs(st); st.job = null; st.dest = null; pause(2500); return DONE;
        }
      },
    };
  }

  // Sell planes you no longer fly: those parked here first (55% back), then, with sellRemote, those parked
  // elsewhere (35%). Never the current plane; the game also refuses to strand you without a plane here.
  function stepSell() {
    return {
      name: 'sell old plane', k: 0, timeout: 40000, cleanup: backToJobs, tried: new Set(),
      run(st, sv) {
        const here = sv.at && sv.at.code;
        if (this.k === 0) {
          const idle = sv.fleet.filter((f) => f.reg !== sv.plane && f.at && !f.co && !(PLANES[f.type] === undefined && /barn|find/i.test(f.type)) && !this.tried.has(f.reg)
            && !(sv.route && sv.route.reg === f.reg)); // the game won't sell a plane booked on a route
          const old = idle.find((f) => f.at.code === here) || (CFG.sellRemote ? idle.find((f) => f.at.code !== here) : null);
          if (!old || !here || sv.fleet.length < 2) return DONE;
          this.tried.add(old.reg);
          this.reg = old.reg; this.type = old.type;
          st.info = { type: old.type, reg: old.reg, back: 'fleet', scroll: 0 }; st.panel = 'info'; st.scroll = 0; st.sellArm = '';
          this.k = 1; pause(2000); return;
        }
        if (this.k === 1) {
          if (st.panel !== 'info' || !st.info || st.info.reg !== this.reg || this.reg === sv.plane) { backToJobs(st); return DONE; }
          const b = findLast((t) => t === 'Sell');
          if (!b) { log(`sell: no Sell button for ${this.reg}, kept it`); backToJobs(st); this.k = 0; pause(1500); return; } // try the next idle plane
          tap(b, 1500, 'sell'); this.k = 2; return;
        }
        if (this.k === 2) {
          const c = findLast(rx(/^Sell \$/));
          if (!c || st.sellArm !== this.reg || this.reg === sv.plane) { log('sell: confirm step missing, kept it'); backToJobs(st); return DONE; }
          tap(c, 3000, 'confirm sell'); this.k = 3; this.price = c.text; this.where = st.info && sv.fleet.find((f) => f.reg === this.reg); return;
        }
        if (this.k === 3) {
          const gone = !sv.fleet.some((f) => f.reg === this.reg);
          log(gone ? `SOLD ${this.reg} (${this.type}) · ${this.price.replace('Sell ', '')} back · bank now ${fmt(sv.money)}` : `sell: ${this.reg} still in fleet`);
          if (gone) alertPhone('event', `Sold the ${(PLANES[this.type] || [this.type])[0]}`, `${this.reg}, ${this.price.replace('Sell ', '')} back. Bank now ${fmt(sv.money)}.`, { tags: 'airplane' });
          backToJobs(st); pause(2000);
          if (gone) { recordEvent('sold', { plane: this.type, amount: dollars(this.price) }); this.k = 0; return; } // look for another old plane here
          return DONE;
        }
      },
    };
  }

  // What the shop step would buy if it were in stock: the best upgrade you're licensed for and can afford.
  // Is this plane worth buying over one that scores `cur`? 1.2x better, or just better for the final (biggest) plane.
  function worthIt(type, cur) { return score(type) >= cur * (type === CFG.finalPlane ? 1.05 : CFG.upgradeRatio); }
  function upgradeTarget(sv) {
    const cur = currentType(sv), curScore = (score(cur) || score('skylark')) * (flyingCompanyPlane(sv) ? 0.7 : 1);
    const owned = new Set(sv.fleet.map((f) => f.type)), budget = sv.money - reserve;
    let best = null;
    for (const [type, p] of Object.entries(PLANES)) {
      if (owned.has(type) || !sv.licenses.includes(p[1]) || p[5] > budget || !worthIt(type, curScore)) continue;
      if (!best || score(type) > score(best)) best = type;
    }
    // A plane bought now and replaced a day later sells back at 55%: if one at least 15% better than the best
    // affordable one is within CFG.waitForBetterHours of your recent earnings, wait for it instead.
    upgradeWait = null;
    if (best && CFG.waitForBetterHours > 0) {
      const perHour = recentEarnPerHour();
      for (const [type, p] of Object.entries(PLANES)) {
        if (owned.has(type) || !sv.licenses.includes(p[1]) || p[5] <= budget || score(type) < score(best) * 1.15) continue;
        const hrs = perHour > 0 ? (p[5] - budget) / perHour : Infinity;
        if (hrs <= CFG.waitForBetterHours && (!upgradeWait || score(type) > score(upgradeWait.type))) upgradeWait = { type, hrs, instead: best };
      }
      if (upgradeWait) {
        const k = `${upgradeWait.type}/${upgradeWait.instead}`;
        if (k !== upgradeTarget.said) { upgradeTarget.said = k; log(`plane: waiting for the ${PLANES[upgradeWait.type][0]} (${fmt(PLANES[upgradeWait.type][5])}, about ${Math.max(1, Math.round(upgradeWait.hrs))} h of flying away) instead of buying the ${PLANES[upgradeWait.instead][0]} now`); }
        return null;
      }
    }
    return best;
  }
  let upgradeWait = null;
  // Money earned per hour over the last 3 days of flights (the logbook), counting idle time too.
  function recentEarnPerHour() {
    const book = getJ(KEY_BOOK, []), from = Date.now() - 3 * 864e5, recent = book.filter((e) => e.t0 >= from);
    if (recent.length < 5) return 0;
    const span = Math.max(12 * 3600e3, Date.now() - Math.min(...recent.map((e) => e.t0)));
    return recent.reduce((a, e) => a + (e.net || 0), 0) / (span / 3600e3);
  }
  // Rows of the game's "Find a plane" list: code on the left, "123 nm ›" (or "Here") on the right.
  function readFindRows(head) {
    const all = findAll(() => true), W = window.innerWidth, top = head ? head.y : 0, rows = [];
    for (const r of all.filter((l) => l.y > top && l.x > W * 0.55 && /^([\d,]+ nm ›|Here)$/.test(l.text))) {
      const code = all.filter((l) => Math.abs(l.y - r.y) < 4 && /^[A-Z0-9]{3,4}$/.test(l.text) && l.x < r.x - 60).sort((a, b) => a.x - b.x)[0];
      if (code) rows.push({ code: code.text, nm: r.text === 'Here' ? 0 : +r.text.replace(/[^\d]/g, ''), here: r.text === 'Here' });
    }
    return rows.sort((a, b) => a.nm - b.nm);
  }
  let fetchState = { type: '', codes: [], t: 0, none: 0 };
  const dropChooser = () => { const i = plan.findIndex((x, idx) => idx > 0 && x.name === 'choose job'); if (i > 0) plan.splice(i, 1); };

  // You can afford the next plane but it isn't for sale here: ask the game where it's sold today, then fly there
  // (a paid job to one of those airports if the board has one, otherwise a free flight to the nearest).
  function stepFetchPlane() {
    return {
      name: 'find the next plane', k: 0, timeout: 75000, cleanup: (st) => { if (st.panel === 'map') { st.pick = ''; st.sel = ''; } backToJobs(st); },
      run(st, sv) {
        if (this.k === 0) {
          if (!CFG.buyPlanes || !CFG.fetchPlanes || planInProgress()) return DONE;
          const T = upgradeTarget(sv);
          if (!T) return DONE;
          if (fetchState.type === T && fetchState.none && Date.now() - fetchState.none < 30 * 60e3) return DONE; // none close enough lately
          this.T = T; this.nm = PLANES[T][0];
          st.panel = 'shop'; st.scroll = 0; this.k = 1; pause(2000); return;
        }
        if (this.k === 1) { // open the game's "Find a plane" menu (top of the Shop tab)
          // The game draws this dropdown's label with three trailing spaces ("Find a plane   "), so match loosely.
          const btn = findLast((t) => /^\s*(Find a plane|Where to buy: .+?)\s*$/.test(t));
          if (!btn) { log(`find plane: no "Find a plane" button in the Shop here, trying again at the next airport`); backToJobs(st); pause(1500); return DONE; }
          this.seen = new Set(findAll((t) => t === this.nm).map((l) => `${Math.round(l.x)},${Math.round(l.y)}`));
          this.tries = 0; tap(btn, 1500, 'Find a plane'); this.k = 2; return;
        }
        if (this.k === 2) { // pick the plane in the menu (a label that wasn't on screen before the menu opened)
          // The menu's first item is "Close"; its plane names sit in columns from there down. A Shop row of the same
          // plane can also be on screen (it opens the plane's page instead), so take the label lined up with the menu.
          const closeNow = findLast((t) => t === 'Close');
          if (closeNow) this.closeRef = { x: closeNow.x, y: closeNow.y, s: st.scroll || 0 };
          // where "Close" is now, even once the menu has scrolled it out of sight
          const close = closeNow || (this.closeRef && { x: this.closeRef.x, y: this.closeRef.y - ((st.scroll || 0) - this.closeRef.s) });
          const items = findAll((t) => t === this.nm).filter((l) => !this.seen.has(`${Math.round(l.x)},${Math.round(l.y)}`));
          // Menu rows are 44 px apart from "Close" (same column or the next); prefer a label on that grid.
          const onGrid = (l) => { const k = (l.y - close.y) / 44; return Math.abs(k - Math.round(k)) < 0.12; };
          const inMenu = close ? items.filter((l) => l.y >= close.y - 4 && l.x >= close.x - 40) : items;
          // Off the grid is likely a Shop row: scroll the menu first, and only take one of those as a last resort
          // (a Shop row opens the plane's page, which also says where it's sold).
          const item = close ? inMenu.find(onGrid) || (this.tries >= 6 && inMenu[0]) : items[0];
          if (item) { tap(item, 2500, `find ${this.nm}`); this.k = 3; this.waitT = Date.now(); return; }
          if (++this.tries > 8) {
            log(`find plane: ${this.nm} isn't in the menu`);
            if (closeNow) tap(closeNow, 1200, 'close the menu'); else key('Escape');
            this.k = 99; return;
          }
          st.scroll = (st.scroll || 0) + 220; nudge(); pause(1400); return; // a long menu scrolls (it has 40+ planes now)
        }
        if (this.k === 99) { backToJobs(st); pause(1500); return DONE; }
        if (this.k === 3) { // read the nearest airports selling it today
          // A plane's page instead of the list (a Shop row was tapped): it says where it's sold ("$14M · buy at OPRS").
          if (st.panel === 'info' && st.info && st.info.type === this.T && st.info.sold) {
            const code = st.info.sold, p = aptPos(code), here = herePos(sv);
            const nm = p && here ? Math.round(distM(here.lat, here.lon, p.lat, p.lon) / NM) : 100;
            this.rows = [{ code, nm, here: false }];
            fetchState = { type: this.T, codes: [code], t: Date.now(), none: 0 };
            log(`find plane: ${this.nm} for sale at ${code} (${nm} nm)`);
            st.info = null; st.panel = 'jobs'; st.boardTo = null; st.boardSort = 'rate'; st.scroll = 0; this.k = 4; pause(2200); return;
          }
          const head = findLast((t) => t === `${this.nm.toUpperCase()} FOR SALE TODAY · NEAREST`);
          const none = findLast((t) => t.startsWith(`No ${this.nm} for sale within`));
          const rows = readFindRows(head).filter((r) => !r.here);
          if (none && !rows.length) { fetchState = { type: this.T, codes: [], t: Date.now(), none: Date.now() }; log(`find plane: ${none.text}`); backToJobs(st); pause(1500); return DONE; }
          if ((!head || findLast((t) => /^Looking/.test(t))) && rows.length < 3 && Date.now() - this.waitT < 15000) { pause(1500); return; }
          if (!rows.length) { log(`find plane: couldn't read where ${this.nm}s are for sale`); debugDump(st, 'find list unreadable'); backToJobs(st); pause(1500); return DONE; }
          fetchState = { type: this.T, codes: rows.map((r) => r.code), t: Date.now(), none: 0 };
          this.rows = rows;
          log(`find plane: ${this.nm} for sale today at ${rows.slice(0, 4).map((r) => `${r.code} (${r.nm} nm)`).join(', ')}`);
          st.panel = 'jobs'; st.boardTo = null; st.boardSort = 'rate'; st.scroll = 0; this.k = 4; pause(2200); return;
        }
        if (this.k === 4) { // a paid job to one of those airports beats flying there for free
          const row = readBoard().find((r) => !badChip(r.chip) && !r.route && r.code && fetchState.codes.includes(r.code)); // not a route: it would hold the purchase up
          if (row) { this.target = row.code; this.before = st.job ? st.job.id : null; tap(row.pay, 1800, `select job to ${row.code}`); this.k = 5; return; }
          const near = this.rows[0];
          if (near.nm > CFG.fetchMaxNm) { fetchState.none = Date.now(); log(`find plane: nearest ${this.nm} is ${near.nm} nm away (over ${CFG.fetchMaxNm}); flying jobs and checking again later`); return DONE; }
          this.target = near.code; st.scroll = 100000; this.k = 6; pause(1500); return; // "Free flight" is at the bottom of the board
        }
        if (this.k === 5) {
          if (st.job && st.job.to === this.target) { dropChooser(); log(`find plane: flying a paid job to ${this.target}, where a ${this.nm} is for sale`); return DONE; }
          this.target = this.rows[0].code; st.scroll = 100000; this.k = 6; pause(1500); return;
        }
        if (this.k === 6) {
          const ff = findLast(rx(/^Free flight: anywhere in range/));
          if (!ff) { log('find plane: no "Free flight" button on the board'); backToJobs(st); return DONE; }
          tap(ff, 1500, 'free flight'); this.k = 7; return;
        }
        if (this.k === 7) { // pick the airport, exactly as tapping it on the map does
          if (st.panel !== 'map' || st.pick !== 'free') { log('find plane: the map didn\'t open for a free flight'); st.pick = ''; backToJobs(st); return DONE; }
          mapPick(st, this.target); this.k = 8; this.t8 = Date.now(); pause(1500); return;
        }
        if (this.k === 8) {
          const go = mapGo();
          if (!go && Date.now() - this.t8 < 9000) { mapPick(st, this.target); pause(1000); return; } // the game is loading that part of the map
          if (!go) {
            const why = findAll(() => true).filter((l) => l.y > window.innerHeight * 0.55).map((l) => l.text).slice(-4).join(' | ');
            fetchState.none = Date.now(); log(`find plane: can't free-fly to ${this.target}${why ? ` (${why})` : ''}`);
            st.sel = ''; st.pick = ''; backToJobs(st); pause(1500); return DONE;
          }
          tap(go, 2500, `free flight to ${this.target}`); this.k = 9; return;
        }
        if (this.k === 9) {
          if (st.dest && st.dest.code === this.target) {
            dropChooser();
            const r = this.rows.find((x) => x.code === this.target);
            log(`FREE FLIGHT to ${this.target}${r ? ` (${r.nm} nm)` : ''} to buy a ${this.nm}`);
            recordEvent('fetch', { text: `Free flight to ${this.target} for a ${this.nm}` });
            return DONE;
          }
          log('find plane: the free flight didn\'t get set'); st.sel = ''; st.pick = ''; backToJobs(st); pause(1500); return DONE;
        }
      },
    };
  }

  // Picking an airport on the free-flight map. The game only knows airports in the parts of the map it has loaded, so
  // the map is also centred on the airport (Q.mapView is web-mercator 0..1), which makes the game load that area.
  function mapPick(st, code) {
    st.sel = code;
    const p = aptPos(code);
    if (p && st.mapView && typeof st.mapView === 'object') {
      const s = Math.sin(Math.max(-85.05, Math.min(85.05, p.lat)) * Math.PI / 180);
      st.mapView = { ...st.mapView, mx: (p.lon + 180) / 360, my: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) };
    }
    nudge();
  }
  // "Free flight to here · 1h 05m · -$3,200" once the game has the airport; plain "Free flight to here" means it hasn't yet.
  const mapGo = () => findLast(rx(/^Free flight to here · /));

  // A free flight to one airport, the way you'd do it: "Free flight: anywhere in range" at the bottom of the board, the
  // airport picked on the map, then "Free flight to here". The Fly step then files and takes off ("Free flight to CODE").
  function stepFreeFlight(code, why) {
    const fail = (st, msg) => { ffFailed[code] = Date.now(); log(`free flight to ${code}: ${msg} · choosing a job instead`); if (st.panel === 'map') { st.pick = ''; st.sel = ''; } backToJobs(st); plan.splice(0, 1, stepChooseJob()); stepStart = Date.now(); };
    return {
      name: 'free flight', k: 0, timeout: 45000, cleanup: (st) => { ffFailed[code] = Date.now(); if (st.panel === 'map') { st.pick = ''; st.sel = ''; } backToJobs(st); },
      run(st, sv) {
        if (planInProgress()) return DONE;
        if (this.k === 0) { st.panel = 'jobs'; st.boardTo = null; st.job = null; st.dest = null; st.stops = []; st.scroll = 100000; this.k = 1; pause(1500); return; }
        if (this.k === 1) {
          const ff = findLast(rx(/^Free flight: anywhere in range/));
          if (!ff) return fail(st, 'no "Free flight" button on the board');
          tap(ff, 1500, 'free flight'); this.k = 2; return;
        }
        if (this.k === 2) {
          if (st.panel !== 'map' || st.pick !== 'free') return fail(st, 'the map didn\'t open');
          mapPick(st, code); this.k = 3; this.t3 = Date.now(); pause(1500); return;
        }
        if (this.k === 3) {
          const go = mapGo();
          if (!go && Date.now() - this.t3 < 9000) { mapPick(st, code); pause(1000); return; } // the game is loading that part of the map
          if (!go) { const w = findAll(() => true).filter((l) => l.y > window.innerHeight * 0.55).map((l) => l.text).slice(-3).join(' | '); return fail(st, `can't pick it on the map${w ? ` (${w})` : ''}`); }
          tap(go, 2500, `free flight to ${code}`); this.k = 4; return;
        }
        if (this.k === 4) {
          if (st.dest && st.dest.code === code) {
            dropChooser();
            log(`FREE FLIGHT to ${code} for ${why}`);
            recordEvent('fetch', { text: `Free flight to ${code} for ${why}` });
            return DONE;
          }
          return fail(st, 'it didn\'t get set (out of range or runway too short?)');
        }
      },
    };
  }

  // The job board read straight off the screen: each visible row's pay, flight time and job-type tag.
  // Rows come in the game's own "Best $ an hour" order. Nothing here depends on which job is selected.
  const KEY_DEBUG = 'ppManager:debug';
  const badChip = () => false; // see badJob
  function readBoard() {
    const labels = findAll(() => true), W = window.innerWidth;
    const sort = labels.filter((l) => /^Best \$ an hour/.test(l.text)).pop();
    const fly = labels.filter((l) => FLY_RX.test(l.text) || /^(Take off|Filing flight plan|Free flight)/.test(l.text)).pop();
    const top = sort ? sort.y + 8 : 0, bottom = fly ? fly.y - 25 : window.innerHeight;
    const inBoard = labels.filter((l) => l.y > top && l.y < bottom && l.x > W * 0.55);
    const times = inBoard.filter((l) => /^[\d.,]+ nm · (\d+h \d+m|\d+m)$/.test(l.text));
    const rows = [];
    // A route's row (always at the top of the board) carries tags under its title: "Route to X · 4 legs" and "+$45,320 at the end"
    // for a new one, "Route to X · leg 2 of 4" and "+$45,320 at CYNL" for the one you're on, sometimes "3 new airports".
    const routeOf = (p) => {
      const band = inBoard.filter((c) => c.y > p.y + 8 && c.y < p.y + 64), m = (re) => band.map((c) => c.text.match(re)).find(Boolean);
      const bon = m(/^\+\$([\d,]+) at (the end|[A-Z0-9]{3,4})$/);
      if (!bon) return null;
      const legs = m(/ · (\d+) legs$/), leg = m(/ · leg (\d+) of (\d+)$/), nw = m(/^(\d+) new airports?$/);
      return { offer: bon[2] === 'the end', bonus: +bon[1].replace(/,/g, ''), end: bon[2] === 'the end' ? '' : bon[2],
        n: leg ? +leg[2] : legs ? +legs[1] : 0, leg: leg ? +leg[1] : 1, newApts: nw ? +nw[1] : 0 };
    };
    for (const p of inBoard.filter((l) => /^\$[\d,]+(\.\d+)?M?$/.test(l.text))) {
      const t = times.find((x) => x.y > p.y && x.y - p.y < 32 && Math.abs(x.x - p.x) < 160);
      if (!t) continue;
      const m = t.text.match(/(?:(\d+)h (\d+)m|(\d+)m)$/), mins = m[1] ? +m[1] * 60 + +m[2] : +m[3];
      // The tag (PAX, CARGO, MED, CROP...) is the left-most all-caps word on the row's first line.
      const chip = inBoard.filter((c) => /^[A-Z]{2,8}$/.test(c.text) && Math.abs(c.y - p.y) < 24 && c.x < p.x - 120).sort((a, b) => a.x - b.x)[0];
      // The row title starts with the destination code ("CFG3 Consort"), with its size (HUB / REGIONAL / STRIP) beside it.
      const title = inBoard.filter((c) => Math.abs(c.y - p.y) < 8 && c.x < p.x - 100 && /^[A-Z0-9]{3,4} \S/.test(c.text)).sort((a, b) => a.x - b.x)[0];
      const size = inBoard.find((c) => Math.abs(c.y - p.y) < 8 && /^(HUB|REGIONAL|STRIP|SEA|HELI)$/.test(c.text));
      const perHour = (dollars(p.text) / Math.max(1, mins)) * 60, route = routeOf(p);
      const event = inBoard.some((c) => c.text === 'World event' && c.y > p.y + 8 && c.y < p.y + 64);
      // A new route is worth its first leg's rate plus the end bonus (later legs are made for the same plane, so assume they pay alike).
      // Unknown leg count: assume 3, the fewest a route has.
      const eff = route && route.offer ? perHour * (1 + ROUTE_BONUS * (route.n || 3)) : perHour;
      rows.push({ pay: p, net: dollars(p.text), mins, perHour, eff, route, event, chip: chip ? chip.text : '', code: title ? title.text.split(' ')[0] : '', size: size ? size.text : '', key: `${p.text} · ${t.text.split(' · ')[1]}` });
    }
    // The game's explorer bonus, paid on landing somewhere new (Career › Passport): $250 for a new airport, $5,000 for
    // a new country. It isn't in the board's pay, so it's added to the row's worth here.
    const sv = rows.length ? readSave() : null;
    if (sv) {
      const have = new Set(visitedList(sv).map((v) => v.c).filter(Boolean));
      for (const r of rows) {
        const v = r.code && (sv.visited || {})[r.code];
        if (!r.code || (v && v.n > 0)) continue;
        const c = countryOf(sv, r.code);
        r.newCountry = c && c !== '?' && !have.has(c) ? c : '';
        r.explore = 250 + (r.newCountry ? 5000 : 0);
        r.eff = (r.eff || r.perHour) + (r.explore / Math.max(0.25, r.mins / 60));
      }
    }
    // Destinations the game refused this hour are left out (never the next leg of your route: anything else ends it).
    return CFG.skipUnflyable ? rows.filter((r) => (r.route && !r.route.offer) || !noFlyHit(r)) : rows;
  }
  // The board's best row for money. The game always lists routes first, whatever the sort, so they're judged on their own:
  // the next leg of the route you're on always wins (anything else ends it), and a new route wins if leg pay + bonus beats the best job.
  function bestRow(rows) {
    const leg = rows.find((r) => r.route && !r.route.offer);
    if (leg) return leg;
    // Highest rate rather than the first row: if a route's tags can't be read, its row (top, whatever its rate) mustn't pass for the best job.
    const ok = rows.filter((r) => !badChip(r.chip)), plain = ok.filter((r) => !r.route).reduce((m, r) => (!m || rowRate(r) > rowRate(m) ? r : m), null);
    const offer = CFG.routes ? ok.find((r) => r.route && r.route.offer) : null;
    const top = offer && (!plain || rowRate(offer) >= rowRate(plain)) ? offer : plain;
    // No delivery yet for this week's world event: its job wins if it pays at least half as well (see WORLD EVENT).
    const ev = ok.filter((r) => r.event && !r.route).sort((a, b) => rowRate(b) - rowRate(a))[0];
    if (ev && top && !top.event && rowRate(ev) >= rowRate(top) * (1 - CFG.eventMargin) && eventHelpWanted(readSave())) return ev;
    return top;
  }
  // A row's worth in $/hr: pay, plus a route's end bonus and the explorer bonus where they apply.
  function rowRate(r) { return r ? r.eff || r.perHour : 0; }
  const routeWord = (r) => (r && r.route ? (r.route.offer ? ` route ${r.route.n || '?'} legs +${fmt(r.route.bonus)}` : ` route leg ${r.route.leg}/${r.route.n || '?'}`) : '');
  // What the Fly button says is selected right now: "$2,189 · 21m".
  const selectedKey = () => { const s = findLast(rx(/^\$[\d,]+(\.\d+)?M? · (\d+h \d+m|\d+m)/)); return s ? s.text.replace(/ · via .*$/, '') : ''; };
  function debugDump(st, reason, all) {
    const labels = findAll(() => true).filter((l) => all || l.x > window.innerWidth * 0.55).slice(0, 120).map((l) => `${Math.round(l.x)},${Math.round(l.y)} ${l.text}`);
    setJ(KEY_DEBUG, { t: new Date().toLocaleString(), reason, screen: st.screen, job: st.job && { id: st.job.id, kind: st.job.kind, to: st.job.to }, boardTo: st.boardTo, panel: st.panel,
      photoCard: !!photoCard(), find: st.find || st.findNear || '', status, lastDraw: Math.round((Date.now() - lastGameDraw) / 1000), labels });
  }

  // ===================== PLACE AND LICENCE STRATEGIES =====================
  // Airport coordinates, learned as you go: where you're parked, each flight's start and end, every job that gets
  // selected (its lat/lon is the destination), and the company's bases. Kept between sessions.
  const aptCache = getJ(KEY_APTS, {});
  function learnApt(code, lat, lon) {
    if (!code || typeof lat !== 'number' || typeof lon !== 'number') return;
    const c = aptCache[code];
    if (c && Math.abs(c.lat - lat) < 1e-4 && Math.abs(c.lon - lon) < 1e-4) return;
    aptCache[code] = { lat: +lat.toFixed(5), lon: +lon.toFixed(5) };
    setJ(KEY_APTS, aptCache);
  }
  function learnApts(sv, st) {
    if (sv.at) learnApt(sv.at.code, sv.at.lat, sv.at.lon);
    if (sv.trip) { for (const a of [sv.trip.from, sv.trip.dest]) if (a) learnApt(a.code, a.lat, a.lon); }
    for (const b of (sv.company && sv.company.bases) || []) learnApt(b.code, b.lat, b.lon);
    const j = st && st.job;
    if (j && j.to && !(j.tour || j.sar || j.fire || j.survey || j.crop || j.photo && j.to === j.from)) learnApt(j.to, j.lat, j.lon);
  }
  // A new route's stops, read off the selected job (tapping its row selects it), by airport and row ("$4,778 · 44m").
  const routeStops = new Map();
  function noteRouteStops(st, sv) {
    const j = st && st.job;
    if (!j || !j.rl || j.rl.i !== 0 || !Array.isArray(j.route) || !sv.at) return;
    const k = selectedKey();
    if (!k) return;
    const stops = j.route.filter((l) => typeof l.lat === 'number').map((l) => ({ code: l.to, lat: l.lat, lon: l.lon }));
    if (!stops.length) return;
    for (const s of stops) learnApt(s.code, s.lat, s.lon);
    routeStops.set(`${sv.at.code}|${k}`, stops);
    if (routeStops.size > 60) routeStops.delete(routeStops.keys().next().value);
  }
  const stopsOf = (sv, r) => (sv.at && routeStops.get(`${sv.at.code}|${r.key}`)) || null;
  const NM = 1852;
  // The game's own airport files (same site, already cached by the map): /air/codes.json says which 5° cell file holds
  // each code, and /air/<cell>.json gives every airport's position, size (0 = hub) and country. So a destination's
  // position and country are known without tapping its row.
  const AIR = { cellOf: null, idxT: 0, cells: new Map(), info: new Map() };
  function airIndex() {
    if (AIR.cellOf || Date.now() - AIR.idxT < 30e3) return AIR.cellOf;
    AIR.idxT = Date.now();
    fetch('/air/codes.json').then((r) => r.json()).then((j) => {
      const m = new Map(); for (const [k, v] of Object.entries(j || {})) for (const c of String(v).split(' ')) if (c) m.set(c, k);
      if (m.size) AIR.cellOf = m;
    }).catch(() => {});
    return null;
  }
  function airCell(key) {
    const s = AIR.cells.get(key);
    if (s === 'ok' || (typeof s === 'number' && Date.now() - s < 30e3)) return;
    AIR.cells.set(key, Date.now());
    fetch(`/air/${key}.json`).then((r) => r.json()).then((rows) => {
      for (const r of rows || []) if (Array.isArray(r) && r[0] && typeof r[3] === 'number') AIR.info.set(r[0], { lat: r[3], lon: r[4], size: r[6], c: r[8] || '' });
      AIR.cells.set(key, 'ok');
    }).catch(() => {});
  }
  // { lat, lon, size, c } for a code, or null while its file loads (ask again a moment later).
  function airInfo(code) {
    if (!code) return null;
    const i = AIR.info.get(code);
    if (i) return i;
    const idx = airIndex(), k = idx && idx.get(code);
    if (k) airCell(k);
    return null;
  }
  const aptPos = (code) => { if (aptCache[code]) return aptCache[code]; const i = airInfo(code); return i ? { lat: i.lat, lon: i.lon } : null; };
  const herePos = (sv) => (sv.at && typeof sv.at.lat === 'number' ? sv.at : sv.at ? aptPos(sv.at.code) : null);
  function placeTarget(sv) {
    const s = strat();
    if (s.kind !== 'place') return null;
    if (s.target === 'home') return { ...CFG.homeField, ...(aptPos(CFG.homeField.code) || {}) };
    const b = ((sv.company && sv.company.bases) || [])[0];
    return b ? { code: b.code, name: b.name, lat: b.lat, lon: b.lon } : null;
  }

  // Country from an airport code: the game's own airport files first, then a table. US: K + 3, or FAA codes with a
  // digit (S43, 2AR4); P = Alaska/Hawaii/Pacific; C + 3 = Canada. The game counts Puerto Rico (TJ), the US Virgin
  // Islands (TI) and Saint-Pierre (LFVP) as countries of their own (checked against its files, Nov 2026).
  const PREFIX = { MM: 'MX', MY: 'BS', MU: 'CU', MK: 'JM', MD: 'DO', MT: 'HT', MR: 'CR', MP: 'PA', MG: 'GT', MH: 'HN', MN: 'NI', MS: 'SV', MZ: 'BZ', MW: 'KY', MB: 'TC',
    TJ: 'PR', TI: 'VI', TX: 'BM', TA: 'AG', TB: 'BB', TD: 'DM', TG: 'GD', TK: 'KN', TL: 'LC', TQ: 'AI', TR: 'MS', TT: 'TT', TU: 'VG', TV: 'VC',
    SV: 'VE', SY: 'GY', SM: 'SR', SO: 'GF', GV: 'CV', BG: 'GL', BI: 'IS', EG: 'GB', EI: 'IE', LF: 'FR', ED: 'DE', LE: 'ES', LP: 'PT', LI: 'IT', EH: 'NL',
    RJ: 'JP', YS: 'AU', YM: 'AU', YB: 'AU', NZ: 'NZ', SB: 'BR', SA: 'AR', SK: 'CO', SP: 'PE', SC: 'CL' };
  function countryOf(sv, code) {
    if (!code) return '';
    const v = sv.visited && sv.visited[code];
    if (v && v.c) return v.c;
    const ai = airInfo(code);
    if (ai && ai.c) return ai.c;
    if (/^[A-Z]{2}-/.test(code)) return code.slice(0, 2); // local codes like "BZ-CUK" start with the country
    if (/^LFV[PM]$/.test(code)) return 'PM';
    if (/\d/.test(code) && code.length <= 4 && !/^C[A-Z]{3}$/.test(code) && !/^C[A-Z0-9]{3}$/.test(code)) return 'US';
    if (/^K[A-Z0-9]{3}$/.test(code) || /^P[A-Z]{3}$/.test(code)) return 'US';
    if (/^C[A-Z0-9]{3}$/.test(code)) return 'CA';
    const p = code.slice(0, 2);
    for (const [k, vv] of Object.entries(sv.visited || {})) if (k.length === 4 && k.slice(0, 2) === p && vv.c) return vv.c;
    return PREFIX[p] || '?';
  }

  // What the next jet-path licence is still waiting on, and which board rows would help.
  function licenceNeeds(sv) {
    const id = JET_PATH.find((l) => !sv.licenses.includes(l) && !CFG.skipCheckrides.includes(l));
    const lp = id && licenceProgress(sv).find((l) => l.id === id);
    if (!lp) return null;
    const unmet = (re) => lp.reqs.some(([label, v, need]) => re.test(label) && v < need);
    const vis = visitedList(sv), lh = sv.licH || {};
    const since = id === 'heavy' ? 'atp' : 'jet';
    return {
      id, name: licName(id),
      hubs: unmet(/^Hubs/), countries: unmet(/^Countries/), airports: unmet(/^Airports/), hours: unmet(/^Job hours/),
      countedHubs: new Set(vis.filter((v) => v.h && lh[since] != null && (v.hh != null ? v.hh : -1) >= lh[since]).map((v) => v.code)),
      countedCountries: new Set(vis.filter((v) => id !== 'heavy' || (lh.atp != null && (v.hh != null ? v.hh : -1) >= lh.atp)).map((v) => v.c).filter(Boolean)),
      blockedBy: lp.after.filter((a) => !sv.licenses.includes(a)),
    };
  }
  // Where to go for a new country: the nearest of the game's major airports (/air/major.json, ~3,300 worldwide)
  // in a country that doesn't count yet, with a runway long enough for the plane.
  const MAJOR = { list: null, t: 0 };
  function majorAirports() {
    if (MAJOR.list || Date.now() - MAJOR.t < 60e3) return MAJOR.list;
    MAJOR.t = Date.now();
    fetch('/air/major.json').then((r) => r.json()).then((j) => {
      const l = (j || []).filter((a) => Array.isArray(a) && typeof a[3] === 'number').map((a) => ({ code: a[0], name: a[1], city: a[2], lat: a[3], lon: a[4], rwy: a[9] || 0 }));
      if (l.length) MAJOR.list = l;
    }).catch(() => {});
    return null;
  }
  const notNewThere = new Set(); // targets whose airport file showed a country that already counts
  function countryTarget(sv, counted, here) {
    const list = majorAirports();
    if (!list || !here) return null;
    const minRwy = (PERF[currentType(sv)] || [0, 1200])[1] + 100;
    let best = null;
    for (const a of list) {
      if ((a.rwy && a.rwy < minRwy) || notNewThere.has(a.code)) continue;
      const c = countryOf(sv, a.code);
      if (!c || c === '?' || counted.has(c)) continue;
      const d = distM(here.lat, here.lon, a.lat, a.lon) / NM;
      if (!best || d < best.d) best = { ...a, c, d };
    }
    if (best) { const ai = airInfo(best.code); if (ai && ai.c && counted.has(ai.c)) { notNewThere.add(best.code); return countryTarget(sv, counted, here); } }
    return best;
  }
  const ffFailed = {}; // code -> time a free flight there couldn't be set up

  // "All you're waiting on is a licence": you can afford an upgrade that needs a licence you don't have,
  // and there's no upgrade you're licensed for and can afford (the shop would just buy that).
  function waitingOnLicence(sv) {
    const cur = (score(currentType(sv)) || score('skylark')) * (flyingCompanyPlane(sv) ? 0.7 : 1);
    const ladder = Object.entries(PLANES).filter(([t]) => worthIt(t, cur));
    const can = (p) => p[5] <= sv.money;
    return ladder.some(([, p]) => !sv.licenses.includes(p[1]) && can(p)) && !ladder.some(([, p]) => sv.licenses.includes(p[1]) && can(p));
  }

  // Board rows with where they go. Rows whose destination isn't known yet are tapped once to learn it.
  function stepChooseSpecial() {
    return {
      name: 'choose job', k: 0, timeout: 90000, cleanup: (st) => { st.boardTo = null; },
      run(st, sv) {
        if (planInProgress()) return DONE;
        const s = strat();
        if (this.k === 0) {
          st.panel = 'jobs'; st.boardSort = 'rate'; st.boardTo = null; st.job = null; st.dest = null; st.stops = []; st.scroll = 0;
          this.taps = 0; this.done = new Set(); this.k = 1; this.t1 = Date.now() + 2200; pause(2200); return;
        }
        if (this.k === 1) { // learn destinations we don't know, and the stops of a new route
          if (st.job && st.job.to) learnApts(sv, st);
          noteRouteStops(st, sv);
          const rows = readBoard().filter((r) => !badChip(r.chip));
          // Positions matter to the place strategies, and to Licences when it needs countries (to head for a border).
          const N = s.kind === 'licence' ? licenceNeeds(sv) : null, needPos = s.kind === 'place' || !!(N && N.countries);
          if (N && N.countries) majorAirports();
          for (const r of rows) if (r.code) countryOf(sv, r.code); // starts loading their airport files
          // Give the game's airport files a few seconds before falling back to tapping rows to learn where they go.
          if (needPos && Date.now() - this.t1 < 6000 && (rows.some((r) => r.code && !aptPos(r.code)) || (N && N.countries && !MAJOR.list))) { pause(1000); return; }
          const unknown = needPos ? rows.find((r) => r.code && !aptPos(r.code) && !this.done.has(r.key)) : null;
          const offer = s.kind === 'place' && CFG.routes ? rows.find((r) => r.route && r.route.offer && !stopsOf(sv, r) && !this.done.has(r.key)) : null;
          const look = offer || unknown;
          if (look && this.taps < 8) { this.done.add(look.key); this.taps++; tap(look.pay, 1800, offer ? 'look at the route\'s stops' : `look up ${look.code}`); return; }
          this.k = 2;
        }
        if (this.k === 2) {
          const all = readBoard().filter((r) => !badChip(r.chip) || (r.route && !r.route.offer));
          if (!all.length) {
            if (st.job && !badJob(st.job)) { log('choose job: couldn\'t read the board, flying the selected job'); return DONE; }
            log('choose job: nothing flyable on the board, waiting'); this.k = 0; pause(30000); return;
          }
          const leg = all.find((r) => r.route && !r.route.offer);
          const rows = all.filter((r) => !r.route || (r.route.offer && CFG.routes));
          const plain = rows.filter((r) => !r.route);
          const best = (plain.length ? plain : rows.length ? rows : all).reduce((m, r) => (rowRate(r) > rowRate(m) ? r : m));
          let pick;
          const evRow = rows.filter((r) => r.event && !r.route && rowRate(r) >= rowRate(best) * (1 - CFG.eventMargin)).sort((a, b) => rowRate(b) - rowRate(a))[0];
          if (leg) { log(`${strat().label}: next leg of your route first (anything else in this plane ends it)`); pick = leg; }
          else if (evRow && eventHelpWanted(sv)) { log(`${strat().label}: this week's first world-event delivery · ${evRow.code} ${fmt(rowRate(evRow))}/h (best ${fmt(rowRate(best))}/h)`); pick = evRow; }
          else pick = s.kind === 'place' ? this.choosePlace(sv, rows, best) : this.chooseLicence(sv, rows, best);
          if (pick && pick.free) { // a free flight straight to a new country
            plan.splice(0, 1, stepFreeFlight(pick.free.code, `a new country (${COUNTRY[pick.free.c] || pick.free.c})`)); stepStart = Date.now(); return;
          }
          this.want = pick.key; this.tries = 0; this.tapped = false;
          this.k = 3; return;
        }
        if (this.k === 3) { // select the chosen row (same as the money strategies)
          if (selectedKey() === this.want && st.job && !badJob(st.job)) return DONE;
          if (this.tapped && st.job && st.job.id !== this.before && !badJob(st.job) && selectedKey() === this.want) return DONE;
          const rows = readBoard(), target = rows.find((r) => r.key === this.want);
          if (!target || this.tries >= 3) { if (st.job && !badJob(st.job)) return DONE; debugDump(st, 'could not select the chosen row'); this.k = 0; pause(10000); return; }
          this.tries++; this.before = st.job ? st.job.id : null; this.tapped = true;
          tap(target.pay, 1800, `select ${target.code || target.chip || 'job'}`); return;
        }
      },
      choosePlace(sv, rows, best) {
        const T = placeTarget(sv), here = herePos(sv), floor = rowRate(best) * (1 - CFG.placeMargin), R = CFG.localRadiusNm;
        if (!T || !here) { log(`${strat().label}: ${!T ? 'no target airport' : 'current airport position unknown'}, flying the best-paid job`); return best; }
        const nmTo = (p) => distM(p.lat, p.lon, T.lat, T.lon) / NM, dNow = nmTo(here);
        const dest = (r) => (r.code ? aptPos(r.code) : here); // tours and local work end where they start
        // A new route counts only while you're local and every one of its stops is local too; its distance is its farthest stop.
        const cand = rows.map((r) => {
          if (!r.route) { const p = dest(r); return p ? { r, p, d: nmTo(p) } : null; }
          const stops = stopsOf(sv, r);
          return stops && dNow <= R ? { r, p: stops[stops.length - 1], d: Math.max(...stops.map(nmTo)) } : null;
        }).filter(Boolean);
        const fmtR = (x) => `${x.r.code || x.r.chip}${routeWord(x.r)} ${fmt(rowRate(x.r))}/h → ${Math.round(x.d)} nm from ${T.code}`;
        if (dNow > R) {
          const ok = cand.filter((x) => x.r.perHour >= floor).map((x) => ({ ...x, prog: (dNow - x.d) / Math.max(0.25, x.r.mins / 60) }));
          const top = ok.sort((a, b) => b.prog - a.prog)[0];
          if (top && top.prog > 0) { log(`${strat().label}: ${Math.round(dNow)} nm away · ${fmtR(top)} (best pay ${fmt(rowRate(best))}/h)`); return top.r; }
          log(`${strat().label}: ${Math.round(dNow)} nm away, no job within ${Math.round(CFG.placeMargin * 100)}% of the best pay heads that way · flying the best-paid`); return best;
        }
        const local = cand.filter((x) => x.d <= R).sort((a, b) => rowRate(b.r) - rowRate(a.r))[0];
        if (local && rowRate(local.r) >= floor) { log(`${strat().label}: local (${Math.round(dNow)} nm from ${T.code}) · ${fmtR(local)}`); return local.r; }
        log(`${strat().label}: no local job within ${Math.round(CFG.placeMargin * 100)}% of the best pay · flying the best-paid, will head back after`); return best;
      },
      chooseLicence(sv, rows, best) {
        const N = licenceNeeds(sv);
        if (!N) { log('Licences: nothing left on the jet path, flying the best-paid job'); return best; }
        const allIn = waitingOnLicence(sv), floor = allIn ? 0 : rowRate(best) * (1 - CFG.licenceMargin);
        const scored = rows.map((r) => {
          const why = [], cty = countryOf(sv, r.code);
          if (N.countries && r.code && cty !== '?' && !N.countedCountries.has(cty)) why.push([3, `new country (${COUNTRY[cty] || cty})`]);
          if (N.hubs && r.size === 'HUB' && r.code && !N.countedHubs.has(r.code)) why.push([2, 'hub']);
          if (N.airports && r.code && !(sv.visited || {})[r.code]) why.push([1, 'new airport']);
          if (N.airports && r.route && r.route.newApts > 1) why.push([1, `${r.route.newApts} new airports on the route`]);
          return { r, w: why.reduce((a, [w]) => a + w, 0), why: why.map(([, t]) => t) };
        }).filter((x) => x.w > 0 && rowRate(x.r) >= floor).sort((a, b) => b.w - a.w || rowRate(b.r) - rowRate(a.r));
        const wants = [N.countries && 'countries', N.hubs && 'hubs', N.airports && 'airports', N.hours && 'job hours'].filter(Boolean).join(', ') || 'nothing more: the checkride comes up on a landing card';
        const mode = allIn ? 'all in: you can afford the next plane but need the licence' : `up to ${Math.round(CFG.licenceMargin * 100)}% less pay`;
        const head = `Licences (${N.name}: needs ${wants}; ${mode})`;
        // A job into a new country beats steering; otherwise steer while countries are what's missing (hubs and new
        // airports turn up on most boards, countries only near a border).
        const newCty = scored.find((x) => x.why.some((w) => /^new country/.test(w)));
        if (scored[0] && (newCty || !N.countries)) { const x = newCty || scored[0]; log(`${head} · ${x.r.code}${routeWord(x.r)} ${x.why.join(' + ')} at ${fmt(rowRate(x.r))}/h (best ${fmt(rowRate(best))}/h)`); return x.r; }
        if (N.countries) {
          const here = herePos(sv), T = countryTarget(sv, N.countedCountries, here);
          if (T) {
            const where = `${COUNTRY[T.c] || T.c} (${T.code} ${T.city || T.name}, ${Math.round(T.d)} nm)`;
            const rng = rangeNm(currentType(sv)), ffNm = Math.min(allIn ? CFG.licenceFreeFlightNm * 2 : CFG.licenceFreeFlightNm, rng ? rng * 0.85 : 600);
            if (CFG.licenceFreeFlightNm > 0 && T.d <= ffNm && !(ffFailed[T.code] && Date.now() - ffFailed[T.code] < 30 * 60e3)) {
              log(`${head} · no job goes abroad, and ${where} is within free-flight reach: flying there`); return { free: T };
            }
            const cand = rows.filter((r) => !r.route && r.code && rowRate(r) >= floor).map((r) => { const p = aptPos(r.code); return p ? { r, d: distM(p.lat, p.lon, T.lat, T.lon) / NM } : null; })
              .filter(Boolean).map((x) => ({ ...x, prog: (T.d - x.d) / Math.max(0.25, x.r.mins / 60) })).sort((a, b) => b.prog - a.prog);
            if (cand[0] && cand[0].prog > 0) { log(`${head} · heading for ${where}: ${cand[0].r.code} ${fmt(rowRate(cand[0].r))}/h → ${Math.round(cand[0].d)} nm from it`); return cand[0].r; }
            log(`${head} · heading for ${where}, but no job within ${Math.round(CFG.licenceMargin * 100)}% of the best pay goes that way · flying the best-paid`); return best;
          }
        }
        if (scored[0]) { log(`${head} · ${scored[0].r.code}${routeWord(scored[0].r)} ${scored[0].why.join(' + ')} at ${fmt(rowRate(scored[0].r))}/h (best ${fmt(rowRate(best))}/h)`); return scored[0].r; }
        log(`${head} · nothing on this board helps, flying the best-paid`); return best;
      },
    };
  }

  function stepChooseJob() {
    if (strat().kind) return stepChooseSpecial();
    return {
      name: 'choose job', k: 0, timeout: 90000, cleanup: (st) => { st.boardTo = null; }, // keep the job: clearing it can strand a filed plan
      run(st, sv) {
        if (planInProgress()) return DONE; // a plan is already filed: changing jobs now would block the board (game update, Nov 2026)
        if (this.k === 0) {
          this.opts = ['all', ...(sv.co ? ['co'] : []), ...(strat().nw > 0 ? ['new'] : [])];
          this.res = {}; this.i = 0; this.k = 1;
        }
        if (this.k === 1) { // switch the board filter, the way the game's own filter menu does
          const o = this.opts[this.i];
          st.panel = 'jobs'; st.boardSort = 'rate'; st.boardTo = o === 'all' ? null : { kind: o };
          st.job = null; st.dest = null; st.stops = []; st.scroll = 0;
          this.k = 2; pause(2200); return;
        }
        if (this.k === 2) { // read every visible row and keep the best one we can fly
          const o = this.opts[this.i], rows = readBoard(), b = bestRow(rows);
          this.res[o] = b ? { ...b, rows: rows.length } : null;
          this.i++; this.k = this.i < this.opts.length ? 1 : 3; return;
        }
        if (this.k === 3) {
          const a = this.res.all, co = this.res.co, nw = this.res.new;
          if (!a && !co && !nw) {
            st.boardTo = null;
            if (st.job && !badJob(st.job)) { log(`choose job: couldn't read the board, flying the selected job to ${st.job.to}`); debugDump(st, 'board unreadable, flew selected job'); return DONE; }
            debugDump(st, 'nothing flyable');
            log(`choose job: nothing flyable on the board, waiting (job ${st.job ? st.job.kind || 'set' : 'none'}, rows read ${['all', 'co', 'new'].map((k) => this.res[k] ? this.res[k].rows : 0).join('/')})`);
            this.k = 0; pause(30000); return;
          }
          const base = rowRate(a);
          let pick = a ? 'all' : (co ? 'co' : 'new');
          const newMargin = airportsAreBottleneck(sv) ? strat().nwNeeded : strat().nw;
          if (nw && rowRate(nw) >= base * (1 - newMargin)) pick = 'new';
          if (co && rowRate(co) >= base * (1 - strat().co)) pick = 'co';
          if (a && a.route && !a.route.offer) pick = 'all'; // the next leg of your route: anything else ends it
          if (a && a.event && eventHelpWanted(sv)) pick = 'all'; // this week's first world-event delivery
          const show = (k, r) => (r ? `${k} ${fmt(rowRate(r))}/h${r.chip ? ' ' + r.chip : ''}${r.event ? ' WORLD EVENT' : ''}${routeWord(r)}${r.newCountry ? ` (new country ${COUNTRY[r.newCountry] || r.newCountry}, +$5,000)` : ''}` : `${k} none`);
          log(`jobs (${strat().label}): ${['all', 'co', 'new'].filter((k) => k in this.res).map((k) => show(k, this.res[k])).join(' · ')} → ${pick}`);
          this.pick = pick; this.want = this.res[pick].key; this.tries = 0;
          st.boardTo = pick === 'all' ? null : { kind: pick }; st.job = null; st.dest = null; st.scroll = 0;
          this.k = 4; pause(2200); return;
        }
        if (this.k === 4) { // select the chosen row unless the game already has
          if (selectedKey() === this.want && st.job && !badJob(st.job)) return DONE;
          if (this.tapped && st.job && st.job.id !== this.before && !badJob(st.job)) return DONE; // our tap changed the selection: done, never tap it twice
          const rows = readBoard(), target = rows.find((r) => r.key === this.want) || bestRow(rows);
          if (!target || this.tries >= 3) {
            if (st.job && !badJob(st.job)) return DONE; // close enough: fly the selected job rather than stall
            debugDump(st, 'could not select the chosen row'); this.k = 0; pause(10000); return;
          }
          if (selectedKey() === target.key && st.job && !badJob(st.job)) return DONE;
          this.want = target.key; this.tries++; this.before = st.job ? st.job.id : null; this.tapped = true;
          tap(target.pay, 1800, `select ${target.chip || 'job'} row`); return;
        }
      },
    };
  }

  // On a route, in the plane it's booked to: select its next leg and nothing else. Its row is tagged "... · leg 2 of 4" /
  // "+$X at CODE" and the game lists it first. Tapping a row only selects it, and the game's own state says whether the
  // selection is the leg, so if the tags can't be read, rows are tried top down until one is.
  function stepRouteLeg() {
    return {
      name: 'route leg', k: 0, timeout: 60000, tried: new Set(),
      cleanup: () => { const r = routeHere(readSave()); if (r) routeGaveUp = `${r.id}:${r.i}`; },
      run(st, sv) {
        const r = routeHere(sv);
        if (!r) return DONE; // over or lapsed: the usual steps take it from here
        const what = `${r.name || 'route'}: leg ${r.i + 1} of ${r.legs.length} to ${(r.legs[r.i] || {}).to || '?'}`;
        if (isLeg(st.job, r)) { log(`ROUTE ${what}${r.bonus ? ` · ${fmt(r.bonus)} bonus at ${(r.legs.at(-1) || {}).to || 'the end'}` : ''}`); return DONE; }
        if (this.k === 0) {
          if (planInProgress()) return DONE;
          st.info = null; st.sellArm = ''; st.panel = 'jobs'; st.boardSort = 'rate'; st.scroll = 0;
          if (st.boardTo) { st.boardTo = null; st.job = null; } // a filter (Company, New airports) can hide the route's row
          this.k = 1; nudge(); pause(2000); return;
        }
        const rows = readBoard().sort((a, b) => a.pay.y - b.pay.y), tagged = rows.find((x) => x.route && !x.route.offer);
        const next = [...(tagged ? [tagged] : []), ...rows].find((x) => !this.tried.has(x.key));
        if (next && this.tried.size < 6) { this.tried.add(next.key); tap(next.pay, 1800, `select ${what}`); return; }
        if (!rows.length && Date.now() - stepStart < 15000) { pause(1500); return; }
        routeGaveUp = `${r.id}:${r.i}`;
        log(`route: ${what} isn't on the board (lapsed?) · choosing a job as usual`);
        debugDump(st, 'route leg not on the board');
        plan = [stepChooseJob(), stepFly()]; stepStart = Date.now();
      },
    };
  }
  let routeWarned = {}; // "routeId:leg" → times the game said a Fly would end the route
  // On a route in its plane, unless the leg couldn't be found this visit.
  const routeDue = (sv) => { const r = routeHere(sv); return r && routeGaveUp !== `${r.id}:${r.i}` ? r : null; };

  function stepFly() {
    return {
      name: 'fly', k: 0, timeout: 300000, dumped: false,
      run(st, sv) {
        const t0 = takeOffButton();
        if (t0) { doTakeOff(st, t0); return DONE; }
        if (findLast(rx(/^Filing flight plan/))) return show('filing flight plan');
        const r = routeDue(sv);
        if (!st.job) {
          if (planInProgress()) return show('waiting for the flight plan');
          const ff = !r && st.dest && findLast(rx(/^Free flight to (?!here)/));
          if (ff) { tap(ff, 6000, 'file free flight'); return show(`filing: ${ff.text}`); }
          plan.unshift(r ? stepRouteLeg() : stepChooseJob()); stepStart = Date.now(); return;
        }
        // Never fly something else in a route's plane: the game warns once ("This ends your route") and a second Fly ends it.
        if (r && !isLeg(st.job, r)) { if (st.sellArm === 'route-end') st.sellArm = ''; plan.unshift(stepRouteLeg()); stepStart = Date.now(); return; }
        // The game armed "This ends your route... Tap Fly again": the route is live after all. Never confirm; look for the leg again.
        const live = routeHere(sv), wk = live ? `${live.id}:${live.i}` : '';
        if (live && !isLeg(st.job, live)) {
          if (st.sellArm === 'route-end') {
            routeWarned[wk] = (routeWarned[wk] || 0) + 1; st.sellArm = '';
            if (routeWarned[wk] <= 2) {
              log('route: the game warned this Fly would end the route · not confirming, looking for the leg again');
              routeGaveUp = ''; plan.unshift(stepRouteLeg()); stepStart = Date.now(); return;
            }
          }
          if (routeWarned[wk] > 2) { // hold until you pick the leg or end the route yourself
            alertPhone('stuck', 'Plane Manager: route', `Can't find the next leg of ${live.name || 'the route'} at ${sv.at ? sv.at.code : '?'}, and anything else in this plane would end it. Pick the leg on the board (or end the route).`, { key: 'route-stuck', gapMin: 60, tags: 'warning', priority: 4 });
            pause(30000); return show('route: next leg not found, holding (flying anything else would end the route)');
          }
        }
        const block = findLast(rx(/^(Sign in to keep flying|No plane here)/));
        if (block) { setOn(false, `The game says "${block.text}"`); return; }
        let f = findLast(rx(FLY_RX));
        // A Fly label this script doesn't know yet: the bottom-most "Fly ..." with the job's "$pay · time" right under it.
        if (!f && Date.now() - stepStart > 15000) {
          const sub = findLast(rx(/^\$[\d,]+(\.\d+)?M? · (\d+h \d+m|\d+m)/));
          f = sub && findAll(rx(/^Fly \S/)).filter((l) => l.y < sub.y && sub.y - l.y < 40).pop();
        }
        if (f) { tap(f, 6000, 'file plan'); return show(`filing: ${f.text}`); }
        const no = CFG.skipUnflyable && st.job && !r && findAll(rx(NOFLY_RX)).filter((l) => l.y > window.innerHeight * 0.7).pop();
        if (no) { skipUnflyable(st, sv, no); return; }
        if (!this.dumped && Date.now() - stepStart > 60000) { this.dumped = true; debugDump(st, 'no Fly button'); log('fly: no Fly button for a minute (screen labels saved to ppManager:debug)'); }
        show('looking for Fly button');
      },
    };
  }

  // The selected job can't be flown (see NOFLY_RX): skip its destination for an hour and choose again.
  function skipUnflyable(st, sv, no) {
    const here = sv.at ? sv.at.code : '?', to = st.job.to || '?';
    if (noFlyRun.at !== here) noFlyRun = { at: here, n: 0 };
    noFlyRun.n++;
    noFly.set('to:' + to, Date.now());
    const why = findAll(rx(NOFLY_RX)).filter((l) => l.y > window.innerHeight * 0.7).map((l) => l.text).join(' / ') || no.text;
    log(`fly: the game won't fly the job to ${to} ("${why}") · skipping ${to} for an hour`);
    st.job = null; st.dest = null;
    if (noFlyRun.n >= 4) { // four different jobs refused here: it's this airport, not the jobs
      noFlyRun.n = 0;
      debugDump(st, `every job refused at ${here}`, true);
      const name = (PLANES[currentType(sv)] || ['the plane'])[0];
      log(`fly: the game won't fly any job from ${here} in the ${name} · holding 10 min (it may need a jump to a lower airport or a longer runway)`);
      alertPhone('stuck', 'Plane Manager: stranded', `The game won't fly any job from ${here} in the ${name} ("${why}"). It may need a jump somewhere lower or to a longer runway: open the game and tap the button for details.`, { key: 'nofly', gapMin: 120, tags: 'warning', priority: 4 });
      noFly.clear(); pause(10 * 60000);
    }
    plan.unshift(routeDue(sv) ? stepRouteLeg() : stepChooseJob()); stepStart = Date.now();
  }

  // ===================== IN-FLIGHT: PHOTOS AND FIRE =====================
  let busy = false, lastShot = 0;
  const bestPhoto = () => { const sv = readSave(); return (sv && sv.active && sv.active.log && sv.active.log.photo && sv.active.log.photo.score) || 0; };

  // After a photo, the game "develops" it (up to 2 s), scores it, then opens a full-screen photo card
  // (<div id="pilots-photo">: the picture, its score, Share / Save / Postcard / Close). It stays until closed.
  const photoCard = () => document.getElementById('pilots-photo');
  let lastCardSeen = null;
  function closePhotoCard(card) {
    const c = card || photoCard();
    if (!c) return '';
    const text = String(c.textContent || '').replace(/\s+/g, ' ').trim();
    const btn = [...c.querySelectorAll('button')].find((b) => /^Close$/i.test(String(b.textContent).trim()));
    // Close is the game's own button; removing the card is what it does too. If the same card is still here after a
    // Close, remove it outright.
    if (btn && lastCardSeen !== c) btn.click(); else c.remove();
    lastCardSeen = c;
    return text;
  }
  const cardScore = (text) => { const m = String(text).match(/\d{1,3}\/100(?:[^]*?)(?=Share|Save|Postcard|Delete|Close|Hold the photo|$)/); return m ? m[0].trim() : ''; };

  // P opens photo mode, Space shoots, then wait for the photo card, close it, and Escape out of photo mode.
  async function shoot(st) {
    if (st.screen !== 'flight' || st.panel) return null;
    key('KeyP'); await sleep(500);
    if (st.panel !== 'photo') return null;
    const before = photoCard();
    key('Space');
    let card = null;
    for (let i = 0; i < 40 && !card; i++) { await sleep(200); const c = photoCard(); if (c && c !== before) card = c; }
    const text = card ? closePhotoCard(card) : '';
    for (let i = 0; i < 4 && st.panel === 'photo'; i++) { key('Escape'); await sleep(400); }
    lastShot = Date.now();
    return { text, card: !!card, closed: st.panel !== 'photo' };
  }

  // Aimed sight photos. The game scores a photo 0 unless the sight is in the frame; it only scores within
  // max(14 km, 3.5 x sight radius) of the sight, and best when the sight is big enough (about 4 km per km of radius).
  // The free camera looks along heading + freeYaw, tilted down by -freePitch, with the plane in the middle, so aiming
  // it at the sight puts the sight dead centre behind the plane. Same maths as the game's own sight camera.
  const bearing = (a, b, c, d) => { const r = Math.PI / 180, p1 = a * r, p2 = c * r, dl = (d - b) * r; return (Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) + 2 * Math.PI) % (2 * Math.PI); };
  const wrapPi = (x) => Math.atan2(Math.sin(x), Math.cos(x));
  function sightAim(f, sight) {
    const d = distM(f.lat, f.lon, sight.lat, sight.lon);
    const ground = f.agl != null ? f.alt - f.agl : 0; // ground under the plane, used as the sight's ground height
    const drop = Math.max(0, f.alt - (ground + 60)); // the game aims at a point 60 m above the sight's ground
    const down = Math.atan2(drop, Math.max(1, d));
    return { d, slant: Math.hypot(d, drop), yaw: wrapPi(bearing(f.lat, f.lon, sight.lat, sight.lon) - f.hdg), pitch: -Math.min(down, 0.9), downDeg: (down * 180) / Math.PI };
  }
  const sightRange = (sight) => Math.max(14000, (sight.r || 1) * 3500);
  let photoState = { job: '', shots: 0, lastSlant: Infinity, minD: Infinity, closest: false };

  async function aimedShot(st, why) {
    const cam = st.camera, saved = { shot: cam.shot, auto: cam.auto, freeYaw: cam.freeYaw, freePitch: cam.freePitch, zoom: cam.zoom };
    const sight = st.job.photo, before = bestPhoto();
    let a = sightAim(st.flight, sight), missed = '';
    try {
      Object.assign(cam, { shot: 'free', auto: false, freeYaw: a.yaw, freePitch: a.pitch, zoom: 1 });
      await sleep(600);
      if (!on || st.screen !== 'flight' || st.panel) return;
      a = sightAim(st.flight, sight); // re-aim for where the plane is now
      Object.assign(cam, { freeYaw: a.yaw, freePitch: a.pitch });
      await sleep(150);
      const r = await shoot(st);
      const sc = r && cardScore(r.text);
      if (sc) missed = ` · card: "${sc}"`;
      else if (r && !r.card) missed = ' · no photo card (the picture may not have come out)';
      if (r && !r.closed) missed += ' · photo mode still open';
    } finally { Object.assign(cam, saved); }
    await sleep(600);
    const best = bestPhoto();
    recordEvent('photo', { score: best });
    log(`photo of ${sight.name} (${why}): ${(a.d / 1000).toFixed(1)} km away, ${Math.round(a.downDeg)}° down · best ${best}/100 (was ${before})${missed}`);
  }

  let copilot = { job: '', sent: {}, tipSince: 0 };
  const cruiseMs = (sv) => ((PLANES[currentType(sv)] || [0, 0, 120])[2]) * 0.5144;
  function copilotAlerts(sv, j, f) {
    const atGame = Date.now() - lastUserInput < 60000; // you're already there: no need to buzz your phone
    const eta = (lat, lon) => (typeof lat === 'number' && typeof lon === 'number') ? distM(f.lat, f.lon, lat, lon) / cruiseMs(sv) / 60 : NaN;
    const away = (lat, lon) => { const m = eta(lat, lon); return Number.isFinite(m) ? ` About ${Math.max(1, Math.round(m))} min away.` : ''; };
    const once = (k, fn) => { if (!copilot.sent[k]) { copilot.sent[k] = 1; if (!atGame) fn(); } };
    if (isSar(j)) {
      once('sar', () => alertPhone('copilot', `Search and rescue to ${j.to}`, `Open the game and tap the orange tent when you see it: +50% if found, -40% if missed.${away(j.lat, j.lon)}`, { tags: 'mag', priority: 4 }));
      if (eta(j.lat, j.lon) < 2.5) once('sarNear', () => alertPhone('copilot', 'Search area in 2 min', `Search and rescue near ${j.to}: watch for the orange tent.`, { tags: 'mag', priority: 5 }));
    }
    if (j.photo && bestPhoto() < CFG.photoTarget && eta(j.photo.lat, j.photo.lon) < 2.5) {
      once('photo', () => alertPhone('copilot', `Photo: ${j.photo.name} in 2 min`, `Up to +${fmt(j.pay * 0.25)} for a good shot. P opens photo mode, drag to frame, Space shoots. If you don't, I'll shoot ${CFG.copilotPhotoWaitSec}s after it comes in range.`, { tags: 'camera', priority: 4 }));
    }
    if (isFire(j)) once('fire', () => alertPhone('copilot', `Fire job to ${j.to}`, `3 water drops, +40% if all hit.${away(j.lat, j.lon)} I'll tap DROP NOW if you don't.`, { tags: 'fire', priority: 3 }));
  }

  function onFlight(st, sv) {
    visit = ''; plan = [];
    const j = st.job, f = st.flight;
    if (!j) return show('flying');
    const label = `flying ${j.from} to ${j.to} · ${fmt(j.pay)}${j.rl ? ` · route leg ${j.rl.i + 1}/${j.rl.n}` : ''}`;
    if (copilot.job !== j.id) copilot = { job: j.id, sent: {}, tipSince: 0 };
    if (busy) return show(label + ' · taking photos');
    if (CFG.fireDrops && (j.fire || j.kind === 'fire')) {
      const d = findLast(rx(/^DROP NOW/));
      if (d) { tap(d, 4000, 'water drop'); return log('fire: DROP NOW tapped'); }
    }
    if (CFG.surveyPhotos && (j.survey || j.kind === 'survey') && Date.now() - lastShot > 5000) {
      const m = findLast(rx(/^Over mark \d+ · tap the camera/));
      if (m) { busy = true; shoot(st).then(() => log(`survey: photo at ${m.text.split(' · ')[0]}`)).finally(() => { busy = false; }); return; }
    }
    if (CFG.sightPhotos && j.photo && f) {
      if (photoState.job !== j.id) photoState = { job: j.id, shots: 0, lastSlant: Infinity, minD: Infinity, closest: false };
      const a = sightAim(f, j.photo), inRange = a.d < sightRange(j.photo) - 300; // a little inside the game's limit
      const passing = inRange && a.d > photoState.minD + 250; // closest approach just went by
      photoState.minD = Math.min(photoState.minD, a.d);
      if (inRange && !copilot.tipSince) copilot.tipSince = Date.now();
      const best = bestPhoto(), wanted = inRange && best < CFG.photoTarget && photoState.shots < CFG.maxPhotoShots;
      const yourTurn = mode === 'around' && wanted && Date.now() - copilot.tipSince < CFG.copilotPhotoWaitSec * 1000;
      if (yourTurn) return show(`${label} · ${j.photo.name} in range, your shot`);
      // Shoot when it comes in range, again each time it's 25% closer, and once more at the closest point.
      const why = photoState.shots === 0 ? 'in range' : a.slant < photoState.lastSlant * 0.75 ? 'closer' : passing && !photoState.closest ? 'closest point' : '';
      if (wanted && why && Date.now() - lastShot > 6000 && !st.panel) {
        if (why === 'closest point') photoState.closest = true;
        photoState.shots++; photoState.lastSlant = a.slant; busy = true;
        aimedShot(st, why).finally(() => { busy = false; });
        return show(`${label} · photographing ${j.photo.name}`);
      }
    }
    show(label);
  }

  // ===================== SCREENS =====================
  function onResult(st, sv) {
    if (onResult.landing !== sv.stats.flights) { onResult.landing = sv.stats.flights; onResult.arms = 0; onResult.armWait = 0; }
    visit = ''; plan = [];
    logLanding(sv);
    if (photoCard()) { closePhotoCard(); pause(600); return show('closing the photo card'); }
    if (st.panel === 'photo') { onResult.esc = (onResult.esc || 0) + 1; if (onResult.esc > 3) st.panel = ''; else key('Escape'); pause(800); return show('closing photo mode'); }
    onResult.esc = 0;
    if (CFG.checkrides) {
      const next = findLast((t) => /^Next job from /.test(t) || t === 'Continue');
      // Since late Nov 2026 a checkride takes two taps: "Take the checkride · −$750,000" arms it (Q.sellArm = "ride:heavy"),
      // then the same button reads "Tap again to pay $750,000".
      const armed = typeof st.sellArm === 'string' && st.sellArm.startsWith('ride:') ? st.sellArm.slice(5) : '';
      const pay = armed && findLast(rx(/^Tap again to pay \$/));
      if (pay && !CFG.skipCheckrides.includes(armed)) {
        tap(pay, 4000, 'checkride: pay');
        recordEvent('checkride', { lic: armed, fee: dollars(pay.text) });
        alertPhone('event', `Licence: ${licName(armed)}`, `Checkride taken for ${fmt(dollars(pay.text))}. ${nextLicLine(sv)}.`, { tags: 'mortar_board' });
        return log(`CHECKRIDE: ${licName(armed)} for ${fmt(dollars(pay.text))}`);
      }
      const c = findLast(rx(/^Take the checkride · [−-]?\$/));
      const skip = CFG.skipCheckrides.some((id) => CHECKRIDE_FEE[id] === dollars(c && c.text));
      if (armed && !pay && (onResult.armWait = (onResult.armWait || 0) + 1) <= 3) { nudge(); pause(800); return show('checkride: waiting for "Tap again to pay"'); }
      if (c && !skip && (!next || c.y < next.y - 30) && c.y < window.innerHeight - 20 && (onResult.arms = (onResult.arms || 0) + 1) <= 3) {
        onResult.armWait = 0;
        tap(c, 1500, 'checkride: arm');
        return log(`checkride: ${c.text} (first tap; it asks for a second)`);
      }
      const short = findLast(rx(/^Checkride [−-]?\$[\d,]+(\.\d+)?M? · need /));
      const shortSkip = short && CFG.skipCheckrides.some((id) => CHECKRIDE_FEE[id] === dollars(short.text));
      reserve = short && !shortSkip ? dollars(short.text) : 0; // hold cash for a checkride we can't yet afford
    }
    const b = findLast((t) => /^Next job from /.test(t) || t === 'Continue');
    if (!b) return show('landed, looking for Next job');
    tap(b, 4000, 'next job');
    show('landed, opening next board');
  }

  // Barn-find cards ("Barn find nearby!" and "Barn find!") cover the whole screen until answered.
  // The game's Later button only closes the card (it clears find/findNear); Start would pay for stage 1.
  function handleCards(st) {
    if (!(st.findNear || st.find)) return false;
    const later = findLast((t) => t === 'Later');
    const kind = st.find ? 'here' : 'nearby';
    if (CFG.barnFinds === 'skip') {
      if (later) tap(later, 2500, 'barn find: Later'); else { st.find = ''; st.findNear = ''; } // same as the game's Later
      if (!handleCards.seen) handleCards.seen = {};
      const id = st.find || st.findNear;
      if (!handleCards.seen[id]) { handleCards.seen[id] = 1; recordEvent('barn', { text: `skipped barn find ${id} (${kind})` }); log(`barn find ${kind} (${id}): skipped with Later. Restored finds can't be sold, so they only cost the jet path`); }
      return true;
    }
    return false;
  }

  function onAirport(st, sv) {
    if (handleCards(st)) return;
    if (Date.now() - departedAt < 60000) return show('departing');
    const key = (sv.at ? sv.at.code : '?') + '#' + sv.stats.flights;
    if (key !== visit) {
      visit = key;
      // Mid-route in its plane: no shopping, selling or fetching (a new plane or a free flight would end the route); just the next leg.
      // Buying waits for the route's last landing, a few hours at most.
      plan = routeDue(sv) ? [stepCheckin(), stepRouteLeg(), stepFly()]
        : [stepCheckin(), stepShop(), ...(CFG.sellRemote ? [stepSell()] : []), stepFetchPlane(), stepChooseJob(), stepFly()];
      stepStart = Date.now();
    }
    const inCheckin = plan[0] && plan[0].name === 'check-in' && plan[0].k > 0;
    if (!inCheckin && findAll(rx(CASH_PRICE)).length) { backToJobs(st); pause(2000); return show('store screen open, backing out'); }
    const fatigue = findLast(rx(/^Fatigue limit/));
    if (fatigue) return show(fatigue.text);
    const filed = takeOffButton();
    if (filed) { doTakeOff(st, filed); return; } // a filed plan (yours or mine) beats every other step, whatever panel is open
    if (findLast(rx(/^Filing flight plan/))) return show('filing flight plan');
    const s = plan[0];
    if (!s) { plan = [routeDue(sv) ? stepRouteLeg() : stepChooseJob(), stepFly()]; stepStart = Date.now(); return; }
    if (Date.now() - stepStart > s.timeout) { log(`${s.name}: timed out, skipping`); if (s.cleanup) s.cleanup(st); nextStep(); return; }
    if (s.name !== 'fly') show(s.name);
    if (s.run(st, sv) === DONE) nextStep();
  }

  let ranAt = 0;
  function tick() {
    keepAwake();
    if (window.__flashHot && Date.now() - ranAt > 60e3) { // which version the GAME tab is running (the weekly check reads it)
      ranAt = Date.now();
      try { localStorage.setItem('ppManager:running', JSON.stringify({ v: VERSION, t: ranAt })); } catch (e) {}
    }
    if (!on) return show('OFF');
    const st = window.__flashHot && window.__flashHot.state, sv = readSave();
    if (!st || !sv) return show('waiting for game to load');
    if (realHidden() && !keepAlive()) return show('tab hidden: game is paused');
    if (busy) return;
    const handsOff = Date.now() - lastUserInput < CFG.handsOffSec * 1000;
    getSnap(sv);
    watchStuck(st, sv, handsOff);
    housekeeping(sv);
    if (st.screen === 'result') logLanding(sv); // log the landing even if you're at the controls
    maybeSummary(sv);
    if (st.screen !== 'flight' && performance.now() - lastGameDraw > 1200) nudge(); // keep the menus drawn so they can be read
    if (handsOff) return show(`hands off: you're playing · resumes in ${Math.ceil((CFG.handsOffSec * 1000 - (Date.now() - lastUserInput)) / 1000)}s (click here to resume now)`);
    if (Date.now() - lastUserInput > 45000 && Date.now() - lastShot > 5000) { // leftovers from a photo (yours after 45 s idle)
      if (photoCard()) { const t = closePhotoCard(); log(`closed a photo card left on screen${cardScore(t) ? ` (${cardScore(t)})` : ''}`); return; }
      if (st.panel === 'photo' && st.screen === 'flight') { key('Escape'); pause(800); return show('closing photo mode'); }
    }
    if (Date.now() < waitUntil) return;
    if (CFG.maxFlights && flights >= CFG.maxFlights) { setOn(false); return log(`stopped after ${flights} flights`); }
    if (gameUpdate(st)) return;
    if (st.screen === 'result') return onResult(st, sv);
    if (st.screen === 'airport') return onAirport(st, sv);
    if (st.screen === 'flight') return onFlight(st, sv);
    show(`screen: ${st.screen}`);
  }

  // ===================== WAKE LOCK =====================
  let wake = null;
  async function keepAwake() {
    if (!on || realHidden() || wake || !navigator.wakeLock) return;
    try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch (e) {}
  }

  // ===================== PHONE ALERTS (ntfy) =====================
  function ntfyTopic() {
    let t = localStorage.getItem(KEY_NTFY);
    if (!t) { t = 'pp-' + Array.from(crypto.getRandomValues(new Uint8Array(14)), (b) => (b % 36).toString(36)).join(''); localStorage.setItem(KEY_NTFY, t); }
    return t;
  }
  const lastAlert = {};
  // The emoji goes at the start of the message body. Sent as an ntfy tag, it would sit in front of the title instead.
  const EMOJI = { white_check_mark: '✅', tada: '🎉', mortar_board: '🎓', camera: '📷', mag: '🔍', fire: '🔥', warning: '⚠️', sunrise: '🌅', airplane: '✈️' };
  // kind: 'copilot' | 'event' | 'stuck' | 'summary' | 'test'. Asleep mode only lets 'stuck', 'summary' and 'test' through.
  const alertQueue = [];
  function retryAlerts() {
    if (!alertQueue.length || navigator.onLine === false) return;
    const a = alertQueue.shift();
    if (Date.now() - a.t > 24 * 3600e3) return;
    const when = new Date(a.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    alertPhone(a.kind, a.title, `(from ${when}, sent late: the computer was offline) ${a.body}`, { ...a.o, key: `${a.o.key || a.title}#late${a.t}`, gapMin: 0, late: true });
  }
  function alertPhone(kind, title, body, o = {}) {
    if (!CFG.alerts) return;
    if (mode === 'asleep' && !['stuck', 'summary', 'test'].includes(kind)) return;
    const key = o.key || title, now = Date.now();
    if (o.gapMin && now - (lastAlert[key] || 0) < o.gapMin * 60e3) return;
    lastAlert[key] = now;
    const ascii = (x) => String(x).replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim(); // HTTP headers must be plain ASCII
    if (CFG.dryRun) return log(`[dry run] alert: ${ascii(title)}`);
    // Every alert is titled "Plane Manager"; what happened goes in the body: emoji, headline, details.
    let head = String(title).replace(/^Plane Manager:?\s*/, '');
    head = head && head[0].toUpperCase() + head.slice(1);
    const sep = body.includes('\n') ? '\n' : '. ';
    const text = `${EMOJI[o.tags || 'airplane'] || ''} ${head ? head + sep : ''}${body}`.trim();
    try {
      fetch('https://ntfy.sh/' + ntfyTopic(), { method: 'POST', body: text, headers: { Title: 'Plane Manager', Priority: String(o.priority || 3) } })
        .then((r) => { if (!r.ok) log(`alert failed (HTTP ${r.status}): ${ascii(title)}`); else if (o.late) log(`alert sent late: ${ascii(title)}`); })
        .catch(() => {
          log(`alert failed (offline?): ${ascii(title)}`);
          // Offline: keep the summary and event alerts (not "stuck" ones, stale by then) and resend when back online.
          if (kind !== 'stuck' && !o.late && alertQueue.length < 6) alertQueue.push({ kind, title, body, o, t: now });
        });
    } catch (e) { log(`alert failed: ${e.message}`); }
  }

  // ===================== STUCK WATCH =====================
  const watch = { screen: '', since: Date.now(), pos: '', posSince: Date.now() };
  function watchStuck(st, sv, handsOff) {
    const now = Date.now(), f = st.flight;
    if (st.screen !== watch.screen) { watch.screen = st.screen; watch.since = now; }
    if (st.screen === 'flight' && f) { const k = f.lat.toFixed(4) + ',' + f.lon.toFixed(4); if (k !== watch.pos) { watch.pos = k; watch.posSince = now; } }
    else watch.posSince = now;
    if (handsOff) return;
    const mins = (now - watch.since) / 60000, where = sv.at ? sv.at.code : 'the air';
    let why = null;
    const offline = findLast(rx(/^Can.t reach the job board/));
    if (st.screen === 'airport' && mins > 10) why = offline ? `The game can't reach its job board at ${where} (${Math.round(mins)} min): internet down?` : `On the ground at ${where} for ${Math.round(mins)} min without taking off. Status: ${status}`;
    else if (st.screen === 'result' && mins > 4) why = `Sitting on the landing card at ${where} for ${Math.round(mins)} min. Status: ${status}`;
    else if (st.screen === 'flight' && now - watch.posSince > 5 * 60000) why = `The plane hasn't moved for ${Math.round((now - watch.posSince) / 60000)} min.`;
    if (why) alertPhone('stuck', 'Plane Manager: stuck', why, { key: 'stuck', gapMin: 30, tags: 'warning', priority: 4 });
    unstick(st, mins, offline, now - watch.posSince);
  }

  // The game's "New version" card: a page overlay (flash-update.js) with Later and Update, shown when a new build is
  // waiting. The game only updates by itself after 10 minutes with no input, and the script's own taps count as input,
  // so with the manager running it never would: the card just waits (Nov 19: an hour on the landing card at CYSB).
  // On the ground the script taps Update: the page reloads into the new build, as the game's own auto-update does,
  // and the script carries on. Not in flight (the flight carries on through a reload, but there's no need).
  function updateCard() {
    try {
      for (const d of document.querySelectorAll('body > div')) {
        if (!/^\s*New version/.test(d.textContent || '')) continue;
        const up = [...d.querySelectorAll('button')].find((b) => /^(Update|Updating)/i.test(String(b.textContent).trim()));
        if (up) return { d, up };
      }
    } catch (e) {}
    return null;
  }
  let updateTapped = 0;
  function gameUpdate(st) {
    if (!CFG.autoUpdateGame) return false;
    const u = updateCard();
    if (!u || st.screen === 'flight' || planInProgress() || takeOffButton()) return false;
    if (!u.up.disabled && Date.now() - updateTapped > 60000) {
      updateTapped = Date.now();
      const notes = [...u.d.querySelectorAll('li')].map((li) => li.textContent.trim()).filter(Boolean).join(' | ');
      log(`GAME UPDATE: tapping Update (the page reloads into the new version)${notes ? ` · ${notes}` : ''}`);
      recordEvent('reload', { text: 'game update' });
      u.up.click();
    }
    show('updating the game (page reloads)');
    return true;
  }

  // Getting unstuck. On the landing card (Nov 19: stuck there 64 min at CYSB, cause not seen): after 30 s, close
  // anything that may sit on top (a panel, photo mode, a photo card, a barn-find card); after 3 min, save what's on
  // screen (ppManager:debug) and reload the game. A reload is what the game does itself for updates: the flight is
  // already paid, it comes back at the airport, and the script carries on. Also reloads after 25 min on the ground
  // (not when the game can't reach its server) or 15 min with the plane not moving. At most 3 reloads an hour, only
  // when the game's server answers, and never while you've touched the game in the last 5 minutes.
  const KEY_RELOADS = 'ppManager:reloads';
  let unstickStage = '';
  function unstick(st, mins, offline, stillMs) {
    const stage = `${st.screen}#${watch.since}`;
    if (st.screen === 'result' && mins > 0.5 && unstickStage !== stage) {
      unstickStage = stage;
      const was = [st.panel && `panel "${st.panel}"`, photoCard() && 'a photo card', (st.find || st.findNear) && 'a barn-find card'].filter(Boolean);
      debugDump(st, 'landing card for 30 s', true);
      log(`landing card: still here after 30 s${was.length ? ` (closing ${was.join(', ')})` : ''} · ${status}`);
      if (photoCard()) closePhotoCard();
      if (st.panel) { st.panel = ''; key('Escape'); }
      if (st.find || st.findNear) { st.find = ''; st.findNear = ''; }
      nudge();
      return;
    }
    const why = st.screen === 'result' && mins > 3 ? `stuck on the landing card for ${Math.round(mins)} min`
      : st.screen === 'airport' && mins > 25 && !offline && !findLast(rx(/^(Fatigue limit|Over your fatigue limit)/)) ? `no take-off in ${Math.round(mins)} min on the ground`
      : st.screen === 'flight' && stillMs > 15 * 60000 ? `the plane hasn't moved for ${Math.round(stillMs / 60000)} min` : '';
    if (why) safeReload(st, why);
  }
  let reloading = false;
  function safeReload(st, why) {
    if (reloading || navigator.onLine === false || Date.now() - lastUserInput < 5 * 60000) return;
    const recent = getJ(KEY_RELOADS, []).filter((t) => Date.now() - t < 3600e3);
    if (recent.length >= 3) return;
    reloading = true;
    debugDump(st, `before reload: ${why}`, true);
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (ctl) setTimeout(() => ctl.abort(), 6000);
    fetch('/build.json', { cache: 'no-store', ...(ctl ? { signal: ctl.signal } : {}) }).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      setJ(KEY_RELOADS, [...recent, Date.now()]);
      log(`RELOAD: ${why} · reloading the game to get going again`);
      recordEvent('reload', { text: why });
      alertPhone('stuck', 'Plane Manager: reloaded', `${why[0].toUpperCase() + why.slice(1)}, so I reloaded the game. It should carry on by itself.`, { key: 'reload', gapMin: 10, tags: 'warning', priority: 3 });
      const u = updateCard();
      if (u && !u.up.disabled) { u.up.click(); return; } // installs the waiting build and reloads
      setTimeout(() => location.reload(), 3000);
    }).catch(() => { reloading = false; });
  }

  // ===================== REPORT, SUMMARY, SCOREBOARD =====================
  function recordEvent(type, data) {
    const a = JSON.parse(localStorage.getItem(KEY_EVENTS) || '[]');
    a.push({ t: Date.now(), type, ...data });
    localStorage.setItem(KEY_EVENTS, JSON.stringify(a.slice(-600)));
  }
  const snapshot = (sv) => ({ t: Date.now(), money: sv.money, flights: sv.stats.flights, visited: visitedCount(sv), licenses: [...sv.licenses] });
  function getSnap(sv) {
    try { const x = JSON.parse(localStorage.getItem(KEY_SNAP)); if (x && x.t) return x; } catch (e) {}
    const x = snapshot(sv); localStorage.setItem(KEY_SNAP, JSON.stringify(x)); return x;
  }
  const signed = (n) => (n < 0 ? '-' : '+') + fmt(Math.abs(n));
  function nextPlaneLine(sv) {
    const cur = (score(currentType(sv)) || score('skylark')) * (flyingCompanyPlane(sv) ? 0.7 : 1);
    const ladder = Object.entries(PLANES).filter(([t]) => worthIt(t, cur)).sort((a, b) => a[1][5] - b[1][5]);
    const ok = ladder.find(([, p]) => sv.licenses.includes(p[1]));
    if (!ok) return ladder.length ? `Next plane: ${ladder[0][1][0]}, after the ${licName(ladder[0][1][1])}` : 'Next plane: none';
    const togo = ok[1][5] - sv.money;
    return `Next plane: ${ok[1][0]} (${fmt(ok[1][5])})` + (togo > 0 ? `, ${fmt(togo)} to go` : ', affordable now: buys at the next airport selling one');
  }
  function nextLicLine(sv) {
    const id = JET_PATH.find((l) => !sv.licenses.includes(l) && !CFG.skipCheckrides.includes(l));
    return id ? `Next licence: ${licName(id)} (${fmt(CHECKRIDE_FEE[id])} checkride)` : 'Next licence: none left on the jet path';
  }
  function buildReport(sv) {
    const s = getSnap(sv), ev = JSON.parse(localStorage.getItem(KEY_EVENTS) || '[]').filter((e) => e.t >= s.t);
    const of = (type) => ev.filter((e) => e.type === type), sum = (type, k) => of(type).reduce((a, e) => a + (e[k] || 0), 0);
    const spent = sum('bought', 'price'), back = sum('sold', 'amount'), fees = sum('checkride', 'fee');
    const delta = sv.money - s.money, earned = delta + spent - back + fees, hrs = (Date.now() - s.t) / 36e5;
    const newLic = sv.licenses.filter((l) => !s.licenses.includes(l)), photos = of('photo').map((e) => e.score);
    const out = [
      `Since ${new Date(s.t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })} (${hrs.toFixed(1)} h)`,
      `Flights: ${sv.stats.flights - s.flights} · new airports: ${visitedCount(sv) - s.visited}`,
      `Bank: ${fmt(s.money)} → ${fmt(sv.money)} (${signed(delta)})`,
      `Earned about ${fmt(earned)}${hrs > 0.3 ? ` (${fmt(earned / hrs)}/h)` : ''}, before purchases`,
    ];
    if (of('bought').length) out.push(`Bought: ${of('bought').map((b) => `${(PLANES[b.plane] || [b.plane])[0]} (${fmt(b.price)})`).join(', ')}`);
    if (of('sold').length) out.push(`Sold: ${of('sold').map((x) => `${(PLANES[x.plane] || [x.plane])[0]} (+${fmt(x.amount)})`).join(', ')}`);
    if (newLic.length) out.push(`New licences: ${newLic.map(licName).join(', ')}`);
    if (photos.length) out.push(`Best photo: ${Math.max(...photos)}/100`);
    for (const [type, label] of [['achv', 'Achievements'], ['rec', 'Records'], ['country', 'New countries'], ['rank', 'Company']]) if (of(type).length) out.push(`${label}: ${of(type).map((e) => e.text).join('; ')}`);
    out.push(nextPlaneLine(sv), nextLicLine(sv));
    const P = project(sv);
    if (P) {
      const nx = P.events.find((e) => e.kind === 'plane'), zx = P.events.find((e) => e.kind === 'plane' && e.id === 'zephyr');
      out.push(`Projected: ${fmt(P.at.eod.cash)} by midnight, ${fmt(P.at.eow.cash)} by Sunday` + (nx ? ` · ${nx.name} ${etaText(P.now, nx.t)}` : '') + (zx ? ` · Zephyr ${etaText(P.now, zx.t)}` : ''));
    }
    const rank = companyRank(sv);
    if (rank) out.push(rank);
    return out.join('\n');
  }
  // Member fields, as the game's member cards use them: jobs = company jobs flown, earned = their pay from those jobs,
  // gave = money put into the treasury, brought = what their flying brought the treasury. The game's own
  // contribution ranking is gave + brought.
  const RANKS = { chief: 'Chief', cpt: 'Captain', fo: 'First Officer' };
  function companyRows(sv) {
    const c = sv.company;
    if (!c || !c.members) return [];
    return Object.entries(c.members).map(([pid, m]) => ({ me: pid === sv.pid, cs: String(m.cs || pid.slice(0, 6)), rank: RANKS[m.rank] || String(m.rank || ''), jobs: +m.jobs || 0, earned: +m.earned || 0, gave: +m.gave || 0, brought: +m.brought || 0 }))
      .map((r) => ({ ...r, total: r.gave + r.brought })).sort((a, b) => b.total - a.total);
  }
  function companyRank(sv) {
    const rows = companyRows(sv), i = rows.findIndex((r) => r.me);
    return i < 0 ? '' : `Company ${sv.company.name || ''}: you're #${i + 1} of ${rows.length} by contribution (put in + what your flying brought)`;
  }
  function companyBoard(sv) {
    const rows = companyRows(sv);
    if (!rows.length) return 'Company: none';
    return [companyRank(sv), '', '    pilot        rank            put in    brought      total   company jobs',
      ...rows.slice(0, 12).map((r, i) => `${String(i + 1).padStart(2)}. ${r.cs.slice(0, 12).padEnd(12)} ${r.rank.padEnd(13)} ${fmt(r.gave).padStart(9)} ${fmt(r.brought).padStart(10)} ${fmt(r.total).padStart(10)}   ${r.jobs} (${fmt(r.earned)})${r.me ? '  ◀ you' : ''}`)].join('\n');
  }
  function maybeSummary(sv) {
    const d = new Date(), today = d.toDateString();
    if (localStorage.getItem(KEY_SUMDAY) === today || d.getHours() < CFG.summaryHour) return;
    localStorage.setItem(KEY_SUMDAY, today);
    let text = buildReport(sv);
    if (d.getDay() === 1) text += '\n\n' + weeklyText(sv); // Mondays: the week in review
    alertPhone('summary', 'Plane Manager: overnight summary', text, { tags: 'sunrise' });
    localStorage.setItem(KEY_SNAP, JSON.stringify(snapshot(sv)));
    log('sent the overnight summary');
    if (localStorage.getItem(KEY_AUTO)) { localStorage.removeItem(KEY_AUTO); setMode('around', 'auto'); }
  }
  function weeklyText(sv) {
    const d = getJ(KEY_DAILY, []).concat([sample(sv)]), at = (n) => d[Math.max(0, d.length - 1 - n)];
    const wk = (a, b) => ({ earned: a.earned - b.earned, flights: a.flights - b.flights, airports: a.airports - b.airports, countries: a.countries - b.countries, nw: a.nw - b.nw });
    const t = wk(at(0), at(7)), l = d.length > 8 ? wk(at(7), at(14)) : null;
    const vs = (k, money) => (l ? ` (last week ${money ? fmt(l[k]) : l[k]})` : '');
    return ['THIS WEEK', `Earned ${fmt(t.earned)}${vs('earned', 1)}`, `Flights ${t.flights}${vs('flights')}`, `New airports ${t.airports}${vs('airports')} · new countries ${t.countries}`, `Net worth ${signed(t.nw)}`].join('\n');
  }
  // Installed after today's summary time: start tomorrow instead of sending an empty one now.
  if (!localStorage.getItem(KEY_SUMDAY) && new Date().getHours() >= CFG.summaryHour) localStorage.setItem(KEY_SUMDAY, new Date().toDateString());

  // ===================== CAREER: LOGBOOK, RECORDS, ACHIEVEMENTS, PASSPORT, HISTORY =====================
  const TWINS = new Set(['puffin', 'monarch', 'shire', 'swift', 'stratus', 'zephyr', 'heron', 'pelican', 'a220', 'skyliner', 'kestrel', 'albatross', 'condor']);
  const JETS = new Set(['swift', 'stratus', 'zephyr', 'pelican', 'a220', 'skyliner', 'kestrel', 'albatross', 'condor']);
  const AIRLINERS = new Set(['heron', 'pelican', 'a220', 'skyliner', 'kestrel', 'albatross', 'condor']);
  const HEAVIES = new Set(['kestrel', 'albatross', 'condor']);
  const COUNTRY = { US: 'United States', CA: 'Canada', MX: 'Mexico', BS: 'Bahamas', CU: 'Cuba', JM: 'Jamaica', PR: 'Puerto Rico', VI: 'US Virgin Islands', PM: 'Saint-Pierre and Miquelon', BM: 'Bermuda', KY: 'Cayman Islands', TC: 'Turks and Caicos', DO: 'Dominican Republic', HT: 'Haiti', BZ: 'Belize', GT: 'Guatemala', HN: 'Honduras', SV: 'El Salvador', NI: 'Nicaragua', CR: 'Costa Rica', PA: 'Panama', VG: 'British Virgin Islands', AI: 'Anguilla', KN: 'St Kitts and Nevis', AG: 'Antigua and Barbuda', GB: 'United Kingdom', IE: 'Ireland', FR: 'France', DE: 'Germany', ES: 'Spain', PT: 'Portugal', IT: 'Italy', NL: 'Netherlands', IS: 'Iceland', GL: 'Greenland', JP: 'Japan', AU: 'Australia', NZ: 'New Zealand', BR: 'Brazil', AR: 'Argentina', CN: 'China', KR: 'South Korea', RU: 'Russia', IN: 'India', ZA: 'South Africa', NO: 'Norway', SE: 'Sweden', FI: 'Finland', CH: 'Switzerland', AT: 'Austria', GR: 'Greece', TR: 'Turkey', AE: 'UAE', EG: 'Egypt', CR: 'Costa Rica', PA: 'Panama', CO: 'Colombia', PE: 'Peru', CL: 'Chile' };
  const visitedList = (sv) => Object.entries(sv.visited || {}).filter(([, v]) => v && v.n > 0).map(([code, v]) => ({ code, ...v }));
  const countryCount = (sv) => new Set(visitedList(sv).map((v) => v.c).filter(Boolean)).size;
  // Resale = 55% of the catalogue price (sold where it's parked; 35% elsewhere). The save's fleet "paid" field is
  // what the plane has EARNED you, not its price, so it isn't used. Restored barn finds can't be sold: worth 0 here.
  const resaleOf = (type) => 0.55 * ((PLANES[type] || [])[5] || 0);
  const fleetValue = (sv) => sv.fleet.reduce((a, f) => a + resaleOf(f.type), 0);
  const netWorth = (sv) => sv.money + fleetValue(sv);
  const bar = (v, max, w = 10) => { const k = Math.max(0, Math.min(w, Math.round((v / max) * w))); return '█'.repeat(k) + '░'.repeat(w - k); };
  const spark = (vals) => { if (vals.length < 2) return '(collecting data)'; const lo = Math.min(...vals), hi = Math.max(...vals), c = '▁▂▃▄▅▆▇█'; return vals.map((v) => c[hi > lo ? Math.round(((v - lo) / (hi - lo)) * 7) : 3]).join(''); };
  const hrs = (h) => { const m = Math.round(h * 60); return m < 60 ? `${m} min` : h < 48 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${(h / 24).toFixed(1)} days`; };

  // Flight logbook. Pay = the change in the game's lifetime job earnings (stats.earned) from this take-off to the
  // next one, so it counts whenever the game credits it. (Reading the bank at landing missed pay credited a bit later.)
  function logLanding(sv) {
    const p = getJ(KEY_PENDING, null);
    if (p && !p.t1) setJ(KEY_PENDING, { ...p, t1: Date.now() }); // landing time; the pay is settled at the next take-off
  }
  function finishFlight(sv) {
    const p = getJ(KEY_PENDING, null);
    setJ(KEY_PENDING, null);
    if (!p || !p.t1 || p.earned0 == null) return;
    const mins = (p.t1 - p.t0) / 60000;
    if (mins < 1 || mins > 24 * 60) return;
    const book = getJ(KEY_BOOK, []), entry = { t0: p.t0, t1: p.t1, from: p.from, to: p.to, what: p.what, kind: p.kind, plane: p.plane, mins: Math.round(mins), net: Math.max(0, (sv.stats.earned || 0) - p.earned0) };
    checkFlightRecords(book, entry);
    book.push(entry);
    setJ(KEY_BOOK, book.slice(-1500));
  }
  function bestOf(book) {
    const timed = book.filter((b) => b.mins >= 10);
    return {
      job: book.reduce((m, b) => (b.net > (m ? m.net : -Infinity) ? b : m), null),
      long: book.reduce((m, b) => (b.mins > (m ? m.mins : -1) ? b : m), null),
      rate: timed.reduce((m, b) => (b.net / b.mins > (m ? m.net / m.mins : -Infinity) ? b : m), null),
    };
  }
  function checkFlightRecords(book, e) {
    if (book.length < 10) return; // records only mean something after a few flights
    const b = bestOf(book), news = [];
    if (b.job && e.net > b.job.net) news.push(`biggest job: ${fmt(e.net)} to ${e.to} (was ${fmt(b.job.net)})`);
    if (b.long && e.mins > b.long.mins) news.push(`longest flight: ${hrs(e.mins / 60)} to ${e.to} (was ${hrs(b.long.mins / 60)})`);
    if (b.rate && e.mins >= 10 && e.net / e.mins > b.rate.net / b.rate.mins) news.push(`best rate: ${fmt((e.net / e.mins) * 60)}/h (was ${fmt((b.rate.net / b.rate.mins) * 60)}/h)`);
    for (const n of news) { recordEvent('rec', { text: n }); alertPhone('event', 'New record', n, { tags: 'trophy', key: 'rec' + n }); log(`RECORD: ${n}`); }
  }

  // History: an hourly and a daily sample, kept for 2 weeks and 400 days.
  const sample = (sv) => ({ t: Date.now(), d: new Date().toDateString(), money: sv.money, nw: Math.round(netWorth(sv)), earned: sv.stats.earned || 0, jobH: sv.stats.jobH || 0, flights: sv.stats.flights || 0, airports: visitedList(sv).length, countries: countryCount(sv) });
  function takeSamples(sv) {
    const h = getJ(KEY_HOURLY, []), d = getJ(KEY_DAILY, []);
    if (!h.length || Date.now() - h[h.length - 1].t >= CFG.sampleMin * 60e3) { h.push(sample(sv)); setJ(KEY_HOURLY, h.slice(-672)); }
    if (!d.length || d[d.length - 1].d !== new Date().toDateString()) { d.push(sample(sv)); setJ(KEY_DAILY, d.slice(-400)); }
  }
  // Rates over the last 24 hours (or as far back as the history goes).
  function rates(sv) {
    const h = getJ(KEY_HOURLY, []), now = sample(sv), ago = Date.now() - 24 * 3600e3;
    const base = h.find((x) => x.t >= ago) || h[0];
    if (!base || now.t - base.t < 3600e3) return null; // under an hour of history says nothing yet
    const span = (now.t - base.t) / 3600e3;
    // Daily growth % only once there are 6+ hours to go on; extrapolating minutes to a day is meaningless.
    return { span, earnPerH: (now.earned - base.earned) / span, jobHPerH: (now.jobH - base.jobH) / span, nwPct: base.nw > 0 && span >= 6 ? Math.pow(now.nw / base.nw, 24 / span) - 1 : 0 };
  }

  // Licence progress, read from the save (job hours at each licence, hours per plane type, airports with country and hub flags).
  // Same arithmetic as the game's licence page (Nov 2026 build): job hours leave out helicopter job hours (stats.rotJ),
  // "since X" counts from the job hours saved when X was earned (licJ, else licH), and "hubs/countries since X"
  // count airports whose last landing (hh) came at or after that licence.
  function licenceProgress(sv) {
    const st = sv.stats || {}, jobH = (st.jobH != null ? st.jobH : st.hours || 0) - (st.rotJ || 0), lh = sv.licH || {}, lj = sv.licJ || {}, vis = visitedList(sv);
    const at = (id) => (lj[id] != null ? lj[id] : lh[id]);
    const since = (id) => (!sv.licenses.includes(id) || at(id) == null ? 0 : jobH - at(id));
    const twinH = Object.entries(st.byType || {}).reduce((a, [t, h]) => a + (TWINS.has(t) ? h : 0), 0);
    const hubsAfter = (id) => (!sv.licenses.includes(id) ? 0 : vis.filter((v) => v.h && (v.hh != null ? v.hh : -1) >= (lh[id] || 0)).length);
    const countriesAfter = (id) => (!sv.licenses.includes(id) ? 0 : new Set(vis.filter((v) => v.c && (v.hh != null ? v.hh : -1) >= (lh[id] || 0)).map((v) => v.c)).size);
    return [
      { id: 'multi', after: ['cpl'], reqs: [['Airports landed at', vis.length, 15, false], ['Job hours since Commercial', since('cpl'), 15, true]] },
      { id: 'jet', after: ['multi', 'ifr'], reqs: [['Hours in twins', twinH, 15, true], ['Job hours since Multi-Engine', since('multi'), 25, true]] },
      { id: 'atp', after: ['jet'], reqs: [['Job hours since Jet', since('jet'), 100, true], ['Airports landed at', vis.length, 30, false], ['Countries landed in', countryCount(sv), 5, false], ['Hubs since Jet', hubsAfter('jet'), 5, false]] },
      { id: 'heavy', after: ['atp'], reqs: [['Job hours since ATP', since('atp'), 100, true], ['Hubs since ATP', hubsAfter('atp'), 10, false], ['Countries since ATP', countriesAfter('atp'), 8, false]] },
    ].filter((l) => !sv.licenses.includes(l.id));
  }

  const bestPhotoEver = () => getJ(KEY_EVENTS, []).filter((e) => e.type === 'photo').reduce((m, e) => Math.max(m, e.score || 0), 0);
  const companyPos = (sv) => { const r = companyRows(sv), i = r.findIndex((x) => x.me); return i < 0 ? 0 : i + 1; };
  const has = (set) => (sv) => (sv.fleet.some((f) => set.has(f.type)) ? 1 : 0);
  const ACHIEVEMENTS = [
    ...[25, 50, 100, 250, 500, 1000, 2500, 5000].map((n) => ({ id: 'flights' + n, label: `${n} flights`, val: (sv) => sv.stats.flights || 0, need: n })),
    ...[24, 100, 250, 500, 1000].map((n) => ({ id: 'hours' + n, label: `${n} hours flown`, val: (sv) => sv.stats.hours || 0, need: n })),
    ...[1e5, 2.5e5, 5e5, 1e6, 2.5e6, 5e6, 1e7, 2.5e7, 5e7].map((n) => ({ id: 'nw' + n, label: `Net worth ${fmt(n)}`, val: netWorth, need: n })),
    ...[2.5e5, 1e6, 1e7, 1e8].map((n) => ({ id: 'earned' + n, label: `${fmt(n)} earned`, val: (sv) => sv.stats.earned || 0, need: n })),
    ...[25, 50, 100, 200, 500].map((n) => ({ id: 'apt' + n, label: `${n} airports`, val: (sv) => visitedList(sv).length, need: n })),
    ...[2, 3, 5, 8, 12, 20].map((n) => ({ id: 'cty' + n, label: `${n} countries`, val: countryCount, need: n })),
    ...['multi', 'jet', 'atp', 'heavy'].map((id) => ({ id: 'lic' + id, label: licName(id), val: (sv) => (sv.licenses.includes(id) ? 1 : 0), need: 1 })),
    { id: 'twin', label: 'First twin', val: has(TWINS), need: 1 },
    { id: 'jetplane', label: 'First jet plane (owned)', val: has(JETS), need: 1 },
    { id: 'airliner', label: 'First airliner', val: has(AIRLINERS), need: 1 },
    { id: 'heavyplane', label: 'First heavy jet', val: has(HEAVIES), need: 1 },
    { id: 'photo80', label: 'Photo scored 80+', val: bestPhotoEver, need: 80 },
    { id: 'photo95', label: 'Photo scored 95+', val: bestPhotoEver, need: 95 },
    { id: 'co1', label: '#1 in your company', val: (sv) => (companyPos(sv) === 1 ? 1 : 0), need: 1 },
  ];
  // First run: whatever is already true is unlocked quietly, so you aren't flooded with old news.
  function checkAchievements(sv) {
    const got = getJ(KEY_ACH, null), first = got === null, next = { ...(got || {}) };
    let changed = first;
    for (const a of ACHIEVEMENTS) {
      if (next[a.id] || a.val(sv) < a.need) continue;
      next[a.id] = Date.now(); changed = true;
      if (!first) { recordEvent('achv', { text: a.label }); alertPhone('event', 'Achievement', `🏆 ${a.label}`, { tags: 'trophy' }); log(`ACHIEVEMENT: ${a.label}`); }
    }
    if (changed) setJ(KEY_ACH, next);
  }
  // New countries and climbing the company table.
  function checkPassportAndCompany(sv) {
    const seen = getJ(KEY_SEEN, null), first = seen === null, now = { countries: [...new Set(visitedList(sv).map((v) => v.c).filter(Boolean))], pos: companyPos(sv) };
    if (!first) {
      for (const c of now.countries.filter((c) => !seen.countries.includes(c))) {
        const name = COUNTRY[c] || c, n = now.countries.length;
        recordEvent('country', { text: name }); log(`NEW COUNTRY: ${name}`);
        alertPhone('event', `New country: ${name}`, `Country #${n}.${n < 5 ? ` ATP needs 5.` : ''}`, { tags: 'earth_americas' });
      }
      if (now.pos && seen.pos && now.pos < seen.pos) {
        const passed = companyRows(sv)[now.pos]; // the pilot now just below you
        recordEvent('rank', { text: `#${now.pos}` }); log(`COMPANY: up to #${now.pos}`);
        alertPhone('event', `Company: up to #${now.pos}`, `You passed ${passed ? passed.cs : 'someone'} in money brought in.`, { tags: 'chart_with_upwards_trend' });
      }
    }
    setJ(KEY_SEEN, now);
  }

  // Dead-man alarm: ping healthchecks.io; if the pings stop (laptop asleep, tab unloaded), healthchecks.io alerts your phone itself.
  let lastBeat = 0;
  function heartbeat(failReason) {
    const url = localStorage.getItem(KEY_HC);
    if (!url || CFG.dryRun) return;
    try {
      if (failReason) { fetch(url.replace(/\/+$/, '') + '/fail', { method: 'POST', mode: 'no-cors', body: failReason }).catch(() => {}); return; }
      if (Date.now() - lastBeat < CFG.heartbeatMin * 60e3) return;
      lastBeat = Date.now();
      fetch(url, { mode: 'no-cors', cache: 'no-store' }).catch(() => {});
    } catch (e) { console.warn('[manager] heartbeat', e); }
  }

  // Night-time: switch to Asleep after an hour away; back to Around after the 8 AM summary.
  function autoSleep() {
    if (!CFG.autoSleep || mode !== 'around') return;
    const hr = new Date().getHours(), night = hr >= 23 || hr < CFG.summaryHour;
    if (night && Date.now() - lastUserInput > 3600e3) { localStorage.setItem(KEY_AUTO, '1'); setMode('asleep', 'auto'); }
  }

  // One-time fix (5.6): history and achievements were built with an inflated plane value, and the logbook missed
  // pay credited after landing. Recompute net worth in the stored history, re-date or withdraw net-worth
  // achievements from the corrected history, and restart the logbook (its records were unreliable).
  function migrate56(sv) {
    if (localStorage.getItem('ppManager:fix56')) return;
    const ev = getJ(KEY_EVENTS, []), cur = currentType(sv);
    const buys = ev.filter((e) => e.type === 'bought').sort((a, b) => a.t - b.t), sold = ev.filter((e) => e.type === 'sold').sort((a, b) => a.t - b.t);
    const typeAt = (t) => { let ty = sold.length ? sold[0].plane : cur; for (const b of buys) if (b.t <= t) ty = b.plane; return ty; };
    for (const k of [KEY_HOURLY, KEY_DAILY]) setJ(k, getJ(k, []).map((x) => ({ ...x, nw: Math.round(x.money + resaleOf(typeAt(x.t))) })));
    const ach = getJ(KEY_ACH, null);
    if (ach) {
      const hist = getJ(KEY_HOURLY, []).concat(getJ(KEY_DAILY, [])).sort((a, b) => a.t - b.t), nowNW = netWorth(sv);
      for (const a of ACHIEVEMENTS.filter((a) => /^nw/.test(a.id) && ach[a.id])) {
        const hit = hist.find((x) => x.nw >= a.need);
        if (hit) ach[a.id] = Math.max(ach[a.id], hit.t);
        else if (nowNW >= a.need) ach[a.id] = Date.now();
        else delete ach[a.id];
      }
      setJ(KEY_ACH, ach);
    }
    setJ(KEY_BOOK, []); setJ(KEY_PENDING, null);
    setJ(KEY_EVENTS, ev.filter((e) => e.type !== 'rec'));
    localStorage.setItem('ppManager:fix56', String(Date.now()));
    log('report data corrected: plane value, net-worth history and achievements fixed; logbook restarted with exact pay');
  }

  // Routes: log and alert when one starts, each leg, and how it ends (bonus paid, or lapsed / ended early).
  const KEY_ROUTE = 'ppManager:route';
  function watchRoute(sv) {
    const prev = getJ(KEY_ROUTE, null), r = sv.route && Array.isArray(sv.route.legs) ? sv.route : null;
    const end = (x) => (x.legs.at(-1) || {}).to || '?';
    if (prev && (!r || r.id !== prev.id)) {
      const done = prev.i >= prev.n - 1 && sv.stats.flights > prev.flightsAt;
      if (done) {
        log(`ROUTE COMPLETE: ${prev.name} · ${fmt(prev.bonus)} bonus · bank now ${fmt(sv.money)}`);
        recordEvent('route', { text: `${prev.name} done +${fmt(prev.bonus)}`, bonus: prev.bonus });
        alertPhone('event', 'Route complete', `${prev.name}: ${prev.n} legs, ${fmt(prev.bonus)} bonus paid at ${prev.end}. Bank now ${fmt(sv.money)}.`, { tags: 'tada' });
      } else {
        log(`route ${prev.name} ended after ${prev.i} of ${prev.n} legs (lapsed or ended on the board): no bonus`);
        recordEvent('route', { text: `${prev.name} ended at leg ${prev.i + 1}/${prev.n}` });
      }
      setJ(KEY_ROUTE, null);
    }
    if (!r) return;
    const cur = getJ(KEY_ROUTE, null);
    if (!cur) {
      setJ(KEY_ROUTE, { id: r.id, name: r.name || 'Route', n: r.legs.length, i: r.i, bonus: r.bonus || 0, end: end(r), flightsAt: sv.stats.flights });
      log(`ROUTE started: ${r.name || 'route'} · ${r.legs.length} legs ${r.legs.map((l) => l.to).join(' → ')} · ${fmt(r.bonus || 0)} at the end`);
      recordEvent('route', { text: `Started ${r.name || 'a route'} (${r.legs.length} legs)` });
      alertPhone('event', 'Route started', `${r.name || 'Route'}: ${r.legs.length} legs to ${end(r)}, ${fmt(r.bonus || 0)} bonus at the end.`, { tags: 'airplane' });
    } else if (cur.i !== r.i) {
      setJ(KEY_ROUTE, { ...cur, i: r.i, flightsAt: sv.stats.flights });
      log(`route: ${r.i} of ${r.legs.length} legs done · ${fmt(r.bonus || 0)} waits at ${end(r)}`);
    }
  }

  let lastHouse = 0;
  function housekeeping(sv) {
    migrate56(sv);
    learnApts(sv, window.__flashHot && window.__flashHot.state);
    watchRoute(sv);
    worldEvent(); // keeps the week's event fresh (fetched every 10 min)
    heartbeat();
    autoSleep();

    if (Date.now() - lastHouse < 60e3) return;
    lastHouse = Date.now();
    retryAlerts();
    takeSamples(sv);
    checkAchievements(sv);
    checkPassportAndCompany(sv);
  }

  // ===================== REPORT TABS =====================
  function careerText(sv) {
    const r = rates(sv), nw = netWorth(sv), d = getJ(KEY_DAILY, []), h = getJ(KEY_HOURLY, []);
    const out = [`Net worth ${fmt(nw)}  (cash ${fmt(sv.money)} + planes ${fmt(fleetValue(sv))} resale)`,
      `Last 30 days ${spark(d.slice(-30).map((x) => x.nw).concat([nw]))}`, `Last 48 hours ${spark(h.slice(-48).map((x) => x.nw).concat([nw]))}`];
    if (r) {
      const dbl = r.nwPct > 0 ? Math.log(2) / Math.log(1 + r.nwPct) : 0;
      out.push(`Earning about ${fmt(r.earnPerH)}/h (last ${hrs(r.span)})` + (r.nwPct > 0 ? ` · net worth ${(r.nwPct * 100).toFixed(1)}%/day, doubles every ${dbl.toFixed(1)} days at this pace` : ''));
    } else out.push('Earning rate: shows after about an hour of history');
    out.push(nextPlaneLine(sv) + (r && r.earnPerH > 0 ? (() => { const n = nextPlaneLine(sv).match(/\(\$([\d,]+)\)/); const p = n ? +n[1].replace(/,/g, '') : 0; return p > sv.money ? ` · about ${hrs((p - sv.money) / r.earnPerH)} of flying` : ''; })() : ''));
    if (r && r.earnPerH > 0 && sv.money < 19e5) out.push(`First passenger jet (Zephyr $1.9M): about ${hrs((19e5 - sv.money) / r.earnPerH)} money-wise at today's pace (sooner as you upgrade)`);
    out.push('', 'LICENCES TOWARD THE JETS');
    for (const l of licenceProgress(sv)) {
      const blocked = l.after.filter((a) => !sv.licenses.includes(a));
      out.push(`${licName(l.id)} (${fmt(CHECKRIDE_FEE[l.id])})${blocked.length ? `  needs ${blocked.map(licName).join(' + ')} first` : ''}`);
      for (const [label, v, need, isHours] of l.reqs) {
        const left = Math.max(0, need - v);
        const eta = left <= 0 || blocked.length ? '' : /twins/.test(label) && !sv.fleet.some((f) => TWINS.has(f.type)) ? '  (needs a twin)' : isHours && r && r.jobHPerH > 0 && !/twins/.test(label) ? `  ~${hrs(left / r.jobHPerH)}` : '';
        out.push(`  ${label.padEnd(28)} ${bar(v, need)} ${(isHours ? v.toFixed(1) : String(v)).padStart(5)}/${need}${left <= 0 ? ' ✓' : eta}`);
      }
    }
    const got = getJ(KEY_ACH, {}), locked = ACHIEVEMENTS.filter((a) => !got[a.id]);
    const closest = locked.map((a) => ({ a, f: Math.min(1, a.val(sv) / a.need) })).sort((x, y) => y.f - x.f).slice(0, 5);
    out.push('', `ACHIEVEMENTS ${ACHIEVEMENTS.length - locked.length}/${ACHIEVEMENTS.length}`);
    for (const { a, f } of closest) out.push(`  ${a.label.padEnd(28)} ${bar(f, 1)} ${Math.round(f * 100)}%`);
    const recent = ACHIEVEMENTS.filter((a) => got[a.id]).sort((x, y) => got[y.id] - got[x.id]).slice(0, 3);
    if (recent.length) out.push(`  Latest: ${recent.map((a) => a.label).join(', ')}`);
    return out.join('\n');
  }
  // ===================== PROJECTIONS =====================
  // A forward simulation in 15-minute steps, up to 60 days. It does what the script does: takes checkrides when
  // they're ready (skipping the ones you skip), buys the best upgrade it can afford, sells the old plane.
  // Rates come from your last 24 hours, including time the game was closed. Assumptions (shown in the report):
  // planes are in stock when affordable; income grows with plane score^0.8 (my model, not game data);
  // hubs for ATP/Heavy aren't modelled.
  const PROJ_DAYS = 60;
  // How much more a bigger plane earns per hour, fitted to your own planes (the game keeps earnings and hours per type):
  // earnings/hour ~ score^g. With fewer than two planes of 3+ hours each, it uses 0.5 as a neutral guess.
  // How much a plane earns per flight hour. Planes you've flown 3+ hours use what they actually earned (the game keeps
  // earnings and hours per type); the rest come from a fit of log(earnings/hour) on log(plane score) across your planes,
  // so every new plane you fly makes the estimates better. Below two measured planes, slope 0.5 is a neutral guess.
  function growthFit(sv) {
    const st = sv.stats || {}, by = st.earnedBy || {}, hrsBy = st.byType || {};
    const measured = {};
    for (const t of Object.keys(by)) if (PLANES[t] && (hrsBy[t] || 0) >= 3 && by[t] > 0) measured[t] = { rate: by[t] / hrsBy[t], hours: hrsBy[t] };
    const pts = Object.entries(measured).map(([t, m]) => [Math.log(score(t)), Math.log(m.rate)]);
    let g = 0.5, a = null;
    if (pts.length >= 2) {
      const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      const sxx = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0), sxy = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0);
      g = Math.max(0.1, Math.min(0.9, sxx > 0 ? sxy / sxx : 0.5)); a = my - g * mx;
    } else if (pts.length === 1) a = pts[0][1] - g * pts[0][0];
    const rateFor = (t) => (measured[t] ? measured[t].rate : a != null && PLANES[t] ? Math.exp(a + g * Math.log(score(t))) : null);
    const names = Object.entries(measured).map(([t, m]) => `${PLANES[t][0]} ${fmt(m.rate)}/h`);
    return { g, a, measured, rateFor, fitted: pts.length >= 2, n: pts.length, hours: Object.values(measured).reduce((s, m) => s + m.hours, 0),
      text: pts.length >= 2 ? `fitted to your planes (${names.join(', ')})` : 'a neutral guess until you have flown two planes for 3+ hours each' };
  }
  function project(sv) {
    const r = rates(sv);
    if (!r || r.earnPerH <= 0) return null;
    const h = getJ(KEY_HOURLY, []), now = Math.floor(Date.now() / 60000) * 60000;
    const base = h.find((x) => x.t >= Date.now() - 24 * 3600e3) || h[0], span = Math.max(1, (Date.now() - base.t) / 3600e3);
    const aptRate = Math.max(0, (visitedList(sv).length - (base.airports || 0)) / span), ctyRate = Math.max(0, (countryCount(sv) - (base.countries || 0)) / span);
    const st = sv.stats || {}, lic = new Set(sv.licenses), licAt = { ...(sv.licH || {}) }, ctyAt = {};
    let type = currentType(sv) || 'skylark', cash = sv.money, earned = 0, jobH = st.jobH || 0, apts = visitedList(sv).length, ctys = countryCount(sv);
    let twinH = Object.entries(st.byType || {}).reduce((a, [t, v]) => a + (TWINS.has(t) ? v : 0), 0);
    const type0 = type, s0 = score(type) || score('skylark'), J = Math.max(0, r.jobHPerH), dt = 0.25, fit = growthFit(sv);
    const resale = () => 0.55 * (PLANES[type] ? PLANES[type][5] : 0), nw = () => cash + resale();
    const since = (id) => (licAt[id] == null ? 0 : jobH - licAt[id]);
    const ready = {
      multi: () => lic.has('cpl') && apts >= 15 && since('cpl') >= 15,
      jet: () => lic.has('multi') && lic.has('ifr') && twinH >= 15 && since('multi') >= 25,
      atp: () => lic.has('jet') && since('jet') >= 100 && apts >= 30 && ctys >= 5,
      heavy: () => lic.has('atp') && since('atp') >= 100 && ctys - (ctyAt.atp ?? ctys) >= 8,
    };
    const d = new Date(now), eod = new Date(d).setHours(24, 0, 0, 0), sun = new Date(d);
    sun.setDate(sun.getDate() + ((7 - sun.getDay()) % 7)); sun.setHours(24, 0, 0, 0);
    const eom = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
    const marks = { eod: (eod - now) / 3600e3, eow: (sun.getTime() - now) / 3600e3, eom: (eom - now) / 3600e3, d30: 720 };
    const at = {}, events = [], curve = [], affordAt = {};
    for (let t = 0; t <= PROJ_DAYS * 24; t += dt) {
      for (const [k, mh] of Object.entries(marks)) if (!(k in at) && t >= mh) at[k] = { cash, nw: nw(), earned, plane: PLANES[type] ? PLANES[type][0] : type };
      if (Math.round(t / dt) % 24 === 0) curve.push({ t: now + t * 3600e3, v: Math.round(nw()) });
      for (const id of ['multi', 'jet', 'atp', 'heavy']) {
        if (lic.has(id) || CFG.skipCheckrides.includes(id) || !ready[id]() || cash < CHECKRIDE_FEE[id]) continue;
        cash -= CHECKRIDE_FEE[id]; lic.add(id); licAt[id] = jobH; ctyAt[id] = ctys;
        events.push({ t, kind: 'licence', id, name: licName(id), price: CHECKRIDE_FEE[id] });
      }
      const buy = Object.entries(PLANES).filter(([k, p]) => lic.has(p[1]) && worthIt(k, score(type)) && p[5] <= cash).sort((a, b) => score(b[0]) - score(a[0]))[0];
      if (buy) { cash -= buy[1][5]; if (CFG.sellOld) cash += resale(); type = buy[0]; events.push({ t, kind: 'plane', id: buy[0], name: buy[1][0], price: buy[1][5] }); }
      for (const [k, p] of Object.entries(PLANES)) if (affordAt[k] == null && lic.has(p[1]) && nw() >= p[5]) affordAt[k] = t;
      // Your real pace (downtime included), scaled by how much this plane earns per flight hour vs the one you fly now.
      const r0 = fit.rateFor(type0), r1 = fit.rateFor(type);
      const rate = r.earnPerH * (r0 && r1 ? r1 / r0 : Math.pow(score(type) / s0, fit.g));
      cash += rate * dt; earned += rate * dt; jobH += J * dt; apts += aptRate * dt; ctys += ctyRate * dt;
      if (TWINS.has(type)) twinH += J * dt;
    }
    return { now, rate: r.earnPerH, span: r.span, jobHRate: J, aptRate, ctyRate, fit, countries: countryCount(sv), at, events, curve, affordAt, end: { plane: PLANES[type] ? PLANES[type][0] : type, lic: [...lic] } };
  }
  const etaText = (now, hours) => {
    if (hours == null) return 'not within 60 days';
    if (hours < 0.25) return 'now';
    const when = new Date(now + hours * 3600e3);
    const sameDay = when.toDateString() === new Date(now).toDateString();
    const w = hours < 24 * 6 ? when.toLocaleString([], sameDay ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'short', hour: 'numeric' }) : when.toLocaleDateString([], { month: 'short', day: 'numeric' });
    return `${w} (in ${hrs(hours)})`;
  };

  // Everything the Career tab draws, as plain data (the view below only draws it).
  function careerData(sv) {
    const r = rates(sv), nw = Math.round(netWorth(sv)), h = getJ(KEY_HOURLY, []), d = getJ(KEY_DAILY, []), now = Date.now();
    const nw48 = h.filter((x) => x.t >= now - 48 * 3600e3).map((x) => ({ t: x.t, v: x.nw })).concat([{ t: now, v: nw }]);
    const nw30 = d.length >= 2 ? d.slice(-30).map((x) => ({ t: x.t, v: x.nw })).concat([{ t: now, v: nw }]) : d.map((x) => ({ t: x.t, v: x.nw }));
    // Earnings per clock hour, last 24 h, from the game's lifetime "earned" counter between samples.
    const pts = h.filter((x) => x.t >= now - 25 * 3600e3).concat([{ t: now, earned: sv.stats.earned || 0 }]), buckets = {};
    for (let i = 1; i < pts.length; i++) { const k = Math.floor(pts[i].t / 3600e3); buckets[k] = (buckets[k] || 0) + Math.max(0, pts[i].earned - pts[i - 1].earned); }
    const keys = Object.keys(buckets).map(Number), earnHourly = [];
    if (keys.length) for (let k = Math.max(Math.min(...keys), Math.floor(now / 3600e3) - 23); k <= Math.floor(now / 3600e3); k++) earnHourly.push({ t: k * 3600e3, v: buckets[k] || 0 });
    const dbl = r && r.nwPct > 0 ? Math.log(2) / Math.log(1 + r.nwPct) : 0;
    const cards = [
      ['Net worth', fmt(nw), 'cash + planes'],
      ['Cash', fmt(sv.money), ''],
      ['Planes', fmt(fleetValue(sv)), 'resale (55%)'],
      ['Earning', r ? fmt(r.earnPerH) + '/h' : 'not yet', r ? `last ${hrs(r.span)}` : 'needs 1 h data'],
      ['Growth', r && r.nwPct ? `${(r.nwPct * 100).toFixed(1)}%/day` : 'not yet', dbl ? `2× in ${dbl.toFixed(1)} days` : 'needs 6 h data'],
    ];
    const projections = [], nextLine = nextPlaneLine(sv), m = nextLine.match(/^Next plane: (.+?) \(\$([\d,]+)\)/);
    if (m) {
      const price = +m[2].replace(/,/g, ''), left = price - sv.money;
      projections.push({ label: `Next plane: ${m[1]}`, value: fmt(price), f: Math.min(1, sv.money / price), note: left <= 0 ? 'affordable now' : `${fmt(left)} to go${r && r.earnPerH > 0 ? ` · ~${hrs(left / r.earnPerH)}` : ''}` });
    } else projections.push({ label: nextLine, value: '', f: 0, note: '' });
    if (sv.money < 19e5) projections.push({ label: 'First passenger jet: Zephyr', value: '$1.9M', f: sv.money / 19e5, note: r && r.earnPerH > 0 ? `~${hrs((19e5 - sv.money) / r.earnPerH)} at today's pace` : '' });
    const licences = licenceProgress(sv).map((l) => {
      const blocked = l.after.filter((a) => !sv.licenses.includes(a));
      return { name: licName(l.id), fee: fmt(CHECKRIDE_FEE[l.id]), blocked: blocked.map(licName), reqs: l.reqs.map(([label, v, need, isHours]) => {
        const left = Math.max(0, need - v);
        const note = left <= 0 || blocked.length ? '' : /twins/.test(label) && !sv.fleet.some((f) => TWINS.has(f.type)) ? 'needs a twin' : isHours && r && r.jobHPerH > 0 ? `~${hrs(left / r.jobHPerH)}` : '';
        return { label, v, need, text: `${isHours ? v.toFixed(1) : v}/${need}`, note };
      }) };
    });
    const got = getJ(KEY_ACH, {}), locked = ACHIEVEMENTS.filter((a) => !got[a.id]);
    const achievements = { done: ACHIEVEMENTS.length - locked.length, total: ACHIEVEMENTS.length,
      next: locked.map((a) => ({ label: a.label, f: Math.min(1, a.val(sv) / a.need) })).sort((x, y) => y.f - x.f).slice(0, 5),
      latest: ACHIEVEMENTS.filter((a) => got[a.id]).sort((x, y) => got[y.id] - got[x.id]).slice(0, 3).map((a) => a.label) };
    const marks = getJ(KEY_EVENTS, []).filter((e) => e.type === 'bought' || e.type === 'checkride').map((e) => ({ t: e.t, label: e.type === 'bought' ? (PLANES[e.plane] || [e.plane])[0] : licName(e.lic) }));
    const P = project(sv);
    let proj = null;
    if (P) {
      const card = (k, label) => [label, fmt(P.at[k].cash), `+${fmt(P.at[k].earned)} earned`, `flying a ${P.at[k].plane}`];
      const owned = new Set(sv.fleet.map((f) => f.type)), cur = currentType(sv);
      const planeRows = Object.entries(PLANES).filter(([k]) => score(k) > (score(cur) || 0) && !owned.has(k)).map(([k, p]) => {
        const ev = P.events.find((e) => e.kind === 'plane' && e.id === k);
        return { name: p[0], price: fmt(p[5]), lic: licShort(p[1]), how: ev ? 'script buys it' : P.affordAt[k] != null ? 'affordable, script skips it' : '', eta: etaText(P.now, ev ? ev.t : P.affordAt[k]), sort: ev ? ev.t : P.affordAt[k] ?? 1e9, jet: k === 'zephyr' };
      }).sort((a, b) => a.sort - b.sort);
      proj = {
        head: `${fmt(P.rate)}/h over the last ${hrs(P.span)}`,
        cards: [card('eod', 'By midnight'), card('eow', 'By Sunday night'), card('eom', 'End of month'), card('d30', 'In 30 days')],
        curve: P.curve, events: P.events.filter((e) => e.t <= 30 * 24).map((e) => ({ t: P.now + e.t * 3600e3, label: e.name })),
        timeline: P.events.slice(0, 12).map((e) => ({ icon: e.kind === 'plane' ? '✈' : '🎓', text: e.kind === 'plane' ? `Buy ${e.name} (${fmt(e.price)})` : `${e.name} (${fmt(e.price)} checkride)`, eta: etaText(P.now, e.t) })),
        planes: planeRows,
        note: `Rough model. Your real pace (time the game was closed counts): ${fmt(P.rate)}/h, ${P.jobHRate.toFixed(2)} job hours/h, ${(P.aptRate * 24).toFixed(1)} new airports and ${(P.ctyRate * 24).toFixed(1)} new countries a day. `
          + `Earnings per plane: measured for planes you've flown, otherwise estimated as score^${P.fit.g.toFixed(2)}, ${P.fit.text}. Assumes planes are in stock when affordable; ATP/Heavy hub counts aren't modelled.`
          + (P.ctyRate === 0 && P.countries < 5 ? ` ATP needs 5 countries and you've added none lately, so it never arrives here: the Passport run strategy helps.` : ''),
      };
      const nx = P.events.find((e) => e.kind === 'plane');
      if (nx && projections[0]) projections[0].note = `${projections[0].note.split(' · ~')[0]} · projected ${etaText(P.now, nx.t)}`;
      const zx = P.events.find((e) => e.kind === 'plane' && e.id === 'zephyr');
      if (projections[1]) projections[1].note = zx ? `projected ${etaText(P.now, zx.t)}` : 'not within 60 days at this pace';
    }
    const fit = growthFit(sv), cur = currentType(sv), owned = new Set(sv.fleet.map((f) => f.type));
    const show = Object.keys(PLANES).filter((t) => fit.measured[t] || t === cur || (score(t) > score(cur || 'skylark') && ['packhorse', 'puffin', 'monarch', 'shire', 'stratus', 'zephyr', 'heron', 'pelican', 'a220', 'skyliner', 'kestrel', 'albatross', 'condor'].includes(t)));
    const planeRates = fit.a == null ? null : {
      head: fit.fitted ? `fit from ${fit.n} planes, ${fit.hours.toFixed(0)} flight hours` : 'estimate',
      rows: show.map((t) => ({ name: PLANES[t][0], rate: fit.rateFor(t), measured: !!fit.measured[t], current: t === cur && owned.has(t), note: fit.measured[t] ? `${fit.measured[t].hours.toFixed(1)} h flown` : 'estimate' }))
        .filter((p) => p.rate > 0).sort((x, y) => x.rate - y.rate),
      foot: `Green = what your planes actually earned per flight hour. Amber = estimated from those, as plane score^${fit.g.toFixed(2)} (score = speed × √seats+cargo). The game pays the same for a job whatever you fly, so speed and room for bigger loads are what raise this. Each plane you fly for 3+ hours replaces its estimate with the real number and refits the rest. Jets are the furthest extrapolation, so treat those as rough.`,
    };
    return { cards, nw48, nw30, earnHourly, projections, licences, achievements, marks, proj, planeRates };
  }

  // ---------- data for the styled tabs ----------
  function todayData(sv) {
    const s = getSnap(sv), ev = getJ(KEY_EVENTS, []).filter((e) => e.t >= s.t), of = (t) => ev.filter((e) => e.type === t);
    const sum = (t, k) => of(t).reduce((a, e) => a + (e[k] || 0), 0);
    const delta = sv.money - s.money, earned = delta + sum('bought', 'price') - sum('sold', 'amount') + sum('checkride', 'fee'), h = (Date.now() - s.t) / 36e5;
    const newApts = visitedList(sv).length - s.visited, flightsN = sv.stats.flights - s.flights;
    const chips = [
      ...of('bought').map((e) => ['✈', `Bought ${(PLANES[e.plane] || [e.plane])[0]} ${fmt(e.price)}`]),
      ...of('sold').map((e) => ['↩', `Sold ${(PLANES[e.plane] || [e.plane])[0]} +${fmt(e.amount)}`]),
      ...sv.licenses.filter((l) => !s.licenses.includes(l)).map((l) => ['🎓', licName(l)]),
      ...of('achv').filter((e) => !Object.values(LIC_NAMES).includes(e.text)).map((e) => ['🏆', e.text]), // licences already have their own chip
      ...of('rec').map((e) => ['⭐', e.text]), ...of('country').map((e) => ['🌎', `New country: ${e.text}`]),
      ...of('rank').map((e) => ['📈', `Company ${e.text}`]), ...of('fetch').map((e) => ['🛫', e.text]), ...of('barn').map(() => ['🏚', 'Barn find skipped']),
      ...of('route').map((e) => ['🧭', e.text]),
    ];
    const photos = of('photo').map((e) => e.score);
    if (photos.length) chips.push(['📷', `Best photo ${Math.max(...photos)}/100`]);
    const C = careerData(sv), lic = JET_PATH.find((l) => !sv.licenses.includes(l) && !CFG.skipCheckrides.includes(l));
    const lp = licenceProgress(sv).find((l) => l.id === lic);
    let licence = null;
    if (lp) {
      const f = lp.reqs.reduce((a, [, v, need]) => a + Math.min(1, v / need), 0) / lp.reqs.length; // average across its requirements
      const missing = lp.reqs.filter(([, v, need]) => v < need).map(([label, v, need, isH]) => `${label} ${isH ? v.toFixed(1) : v}/${need}`);
      licence = { label: `Next licence: ${licName(lic)}`, value: fmt(CHECKRIDE_FEE[lic]), f, note: missing.length ? missing.join(' · ') : 'ready: taken on the next landing' };
    }
    return {
      since: new Date(s.t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }).toUpperCase(), span: hrs(h),
      cards: [['Flights', String(flightsN), `${(flightsN / Math.max(h, 0.1)).toFixed(1)}/h`], ['New airports', String(newApts), `${visitedList(sv).length} total`], ['Earned', fmt(earned), h > 0.3 ? `${fmt(earned / h)}/h` : 'before purchases'], ['Bank', fmt(sv.money), signed(delta), null, delta >= 0 ? null : '#e26d5a']],
      chips, proj: C.proj ? { head: C.proj.head, cards: C.proj.cards } : null, goals: C.projections, licence, company: companyRank(sv),
    };
  }
  function recordsData(sv) {
    const book = getJ(KEY_BOOK, []), b = bestOf(book), d = getJ(KEY_DAILY, []), cur = sample(sv);
    const day = (t) => new Date(t).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    const days = d.map((x, i) => { const nx = d[i + 1] || cur, v = Math.max(0, nx.earned - x.earned); return { t: x.t, v, flights: nx.flights - x.flights, label: new Date(x.t).toLocaleDateString([], { weekday: 'short' }), tip: `${day(x.t)}${i === d.length - 1 ? ' (so far)' : i === 0 ? ' (partial)' : ''}: $${Math.round(v).toLocaleString('en-US')}, ${nx.flights - x.flights} flights` }; }).slice(-14);
    const full = days.slice(0, -1), bd = full.reduce((m, x) => (x.v > (m ? m.v : -1) ? x : m), null), bf = full.reduce((m, x) => (x.flights > (m ? m.flights : -1) ? x : m), null);
    const bp = bestPhotoEver();
    return {
      flights: book.length, days,
      records: [
        ['Biggest job', b.job ? fmt(b.job.net) : 'n/a', b.job ? `${b.job.what || ''} to ${b.job.to}` : 'after a few flights'],
        ['Best rate', b.rate ? fmt((b.rate.net / b.rate.mins) * 60) + '/h' : 'n/a', b.rate ? `to ${b.rate.to}` : 'flights of 10+ min'],
        ['Longest flight', b.long ? hrs(b.long.mins / 60) : 'n/a', b.long ? `to ${b.long.to}` : ''],
        ['Best day', bd ? fmt(bd.v) : 'n/a', bd ? day(bd.t) : 'after a full day'],
        ['Most flights in a day', bf ? String(bf.flights) : 'n/a', bf ? day(bf.t) : 'after a full day'],
        ['Best photo', bp ? `${bp}/100` : 'n/a', bp ? 'sight photos' : 'none yet'],
      ],
      last: book.slice(-10).reverse().map((f) => [new Date(f.t1).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }), `${f.from}→${f.to}`, f.what || f.kind || '', hrs(f.mins / 60), fmt(f.net)]),
    };
  }
  function passportData(sv) {
    const vis = visitedList(sv), by = {};
    for (const v of vis) (by[v.c || '?'] = by[v.c || '?'] || []).push(v);
    const ctys = Object.keys(by).length, newest = vis.slice().sort((a, b) => (b.t || 0) - (a.t || 0));
    const lh = sv.licH || {}, hubsAfter = (id) => (lh[id] == null ? 0 : vis.filter((v) => v.h && (v.hh || 0) >= lh[id]).length);
    const goals = [];
    if (!sv.licenses.includes('atp')) goals.push({ label: 'ATP: countries landed in', v: ctys, need: 5, note: 'Passport run helps' }, { label: 'ATP: airports landed at', v: vis.length, need: 30, note: '' }, { label: 'ATP: hubs since Jet', v: hubsAfter('jet'), need: 5, note: sv.licenses.includes('jet') ? '' : 'after Jet' });
    else if (!sv.licenses.includes('heavy')) goals.push({ label: 'Heavy Jet: hubs since ATP', v: hubsAfter('atp'), need: 10, note: '' });
    return {
      cards: [['Airports', String(vis.length), 'landed at'], ['Countries', String(ctys), Object.keys(by).map((c) => COUNTRY[c] || c).join(', ')], ['Hubs', String(vis.filter((v) => v.h).length), 'big airports'], ['Newest', newest[0] ? newest[0].code : 'n/a', newest[0] ? String(newest[0].name || '') : '']],
      goals,
      countries: Object.entries(by).sort((a, b) => b[1].length - a[1].length).map(([c, list]) => ({ name: COUNTRY[c] || c, n: list.length, first: new Date(Math.min(...list.map((v) => v.t || Date.now()))).toLocaleDateString([], { month: 'short', day: 'numeric' }) })),
      newest: newest.slice(0, 10).map((v) => [v.code, String(v.name || ''), (COUNTRY[v.c] || v.c || '') + (v.h ? ' · hub' : ''), new Date(v.t || Date.now()).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric' })]),
    };
  }
  function companyData(sv) {
    const rows = companyRows(sv).map((r, i) => ({ ...r, pos: i + 1 })), me = rows.find((r) => r.me);
    return {
      rows,
      cards: me ? [['Company', String(sv.company.name || ''), `${rows.length} pilots`], ['Your rank', `#${me.pos} of ${rows.length}`, 'by contribution'], ['You put in', fmt(me.gave), `brought ${fmt(me.brought)}`], ['Leader', rows[0].cs, fmt(rows[0].total)]] : [],
    };
  }
  function setupData() {
    const url = localStorage.getItem(KEY_HC);
    return {
      topic: ntfyTopic(), alerts: CFG.alerts ? 'on' : 'off', mode: (mode === 'around' ? 'Around (all alerts)' : 'Asleep (only stuck alerts and the summary)') + (localStorage.getItem(KEY_AUTO) ? ', switched automatically' : ''),
      deadman: { on: !!url, every: CFG.heartbeatMin, last: lastBeat ? new Date(lastBeat).toLocaleTimeString() : 'not yet',
        howto: '1. Sign up free at healthchecks.io and add a check: period 10 min, grace 10 min.\n2. Integrations > add ntfy: server https://ntfy.sh, your topic above.\n3. Copy the check\'s ping URL, tap "Set dead-man URL" below and paste it.' },
      target: (() => { const sv = readSave(), T = sv && placeTarget(sv), here = sv && herePos(sv); return T ? `${T.name} (${T.code})${here ? ` · ${Math.round(distM(here.lat, here.lon, T.lat, T.lon) / NM)} nm away` : ''} · local = within ${CFG.localRadiusNm} nm · up to ${Math.round(CFG.placeMargin * 100)}% less pay` : ''; })(),
      lic: (() => {
        const sv = readSave(), N = sv && licenceNeeds(sv);
        if (strat().kind !== 'licence' || !N) return '';
        const lp = licenceProgress(sv).find((l) => l.id === N.id), reqs = lp ? lp.reqs.map(([l, v, n]) => `${l} ${Math.floor(v)}/${n}${v >= n ? ' ✓' : ''}`).join(' · ') : '';
        const chase = [N.countries && 'new countries', N.hubs && 'hubs', N.airports && 'new airports', N.hours && 'job hours (any job)'].filter(Boolean).join(', ') || 'nothing: checkride on the next landing card';
        return `${N.name}: ${reqs} · chasing ${chase} · ${waitingOnLicence(sv) ? 'any pay (you can afford the next plane)' : `up to ${Math.round(CFG.licenceMargin * 100)}% less pay`}`;
      })(),
      about: strat().about || '',
      event: (() => { const sv = readSave(); return sv ? eventLine(sv) : ''; })(),
      known: `${Object.keys(aptCache).length} learned, plus ${AIR.info.size} from the game's airport files`,
      strategy: strat().label + (strategy === 'cofield' ? (() => { const sv = readSave(), T = sv && placeTarget(sv); return T ? `: ${T.name} (${T.code})` : ''; })() : ''), co: `taken if within ${Math.round(strat().co * 100)}% of the best $/h`, nw: `taken if within ${Math.round(strat().nw * 100)}% (${Math.round(strat().nwNeeded * 100)}% when a licence needs airports)`,
      auto: CFG.autoSleep ? 'Asleep after an hour away between 11 PM and 8 AM' : 'off',
      version: VERSION, bg: heart && CFG.keepAliveInBackground ? `on (worker clock running)${awayGiven > 60 ? ` · ${Math.round(awayGiven / 60)} min of flight time caught up this session` : ''}` : 'off',
    };
  }

  function recordsText(sv) {
    const book = getJ(KEY_BOOK, []), b = bestOf(book), d = getJ(KEY_DAILY, []);
    const out = [`RECORDS (${book.length} flights in the logbook)`];
    if (b.job) out.push(`  Biggest job      ${fmt(b.job.net).padStart(10)}  ${b.job.what || ''} to ${b.job.to}`);
    if (b.long) out.push(`  Longest flight   ${hrs(b.long.mins / 60).padStart(10)}  to ${b.long.to}`);
    if (b.rate) out.push(`  Best rate        ${(fmt((b.rate.net / b.rate.mins) * 60) + '/h').padStart(10)}  to ${b.rate.to}`);
    const cur = sample(sv), day = (s) => new Date(s).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    // Day i runs from its first sample to the next day's first sample (or now, for today).
    const days = d.map((x, i) => { const nx = d[i + 1] || cur; return { d: day(x.t) + (i === d.length - 1 ? ' (so far)' : i === 0 && new Date(x.t).getHours() > 2 ? ' (from ' + new Date(x.t).toLocaleTimeString([], { hour: 'numeric' }) + ')' : ''), earned: nx.earned - x.earned, flights: nx.flights - x.flights }; });
    const bd = days.reduce((m, x) => (x.earned > (m ? m.earned : -1) ? x : m), null), bf = days.reduce((m, x) => (x.flights > (m ? m.flights : -1) ? x : m), null);
    if (bd) out.push(`  Best day         ${fmt(bd.earned).padStart(10)}  ${bd.d}`);
    if (bf) out.push(`  Most flights     ${String(bf.flights).padStart(10)}  ${bf.d}`);
    if (bestPhotoEver()) out.push(`  Best photo       ${(bestPhotoEver() + '/100').padStart(10)}`);
    if (!book.length) out.push('  (records start once the logbook has a few flights)');
    if (days.length) { out.push('', 'BY DAY'); for (const x of days.slice(-7).reverse()) out.push(`  ${x.d.padEnd(22)} ${fmt(x.earned).padStart(10)}  ${String(x.flights).padStart(3)} flights`); }
    out.push('', 'LAST 10 FLIGHTS');
    for (const f of book.slice(-10).reverse()) out.push(`  ${new Date(f.t1).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }).padEnd(14)} ${(f.from + '>' + f.to).padEnd(11)} ${(f.what || f.kind || '').slice(0, 16).padEnd(16)} ${hrs(f.mins / 60).padStart(8)} ${fmt(f.net).padStart(9)}`);
    return out.join('\n');
  }
  function passportText(sv) {
    const vis = visitedList(sv), by = {};
    for (const v of vis) (by[v.c || '?'] = by[v.c || '?'] || []).push(v);
    const out = [`PASSPORT: ${vis.length} airports in ${Object.keys(by).length} countr${Object.keys(by).length === 1 ? 'y' : 'ies'} · hubs ${vis.filter((v) => v.h).length}`];
    for (const [c, list] of Object.entries(by).sort((a, b) => b[1].length - a[1].length)) out.push(`  ${(COUNTRY[c] || c).padEnd(16)} ${String(list.length).padStart(4)} airports  first ${new Date(Math.min(...list.map((v) => v.t || Date.now()))).toLocaleDateString()}`);
    out.push('', 'NEWEST AIRPORTS');
    for (const v of vis.sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 8)) out.push(`  ${v.code.padEnd(5)} ${String(v.name || '').slice(0, 34).padEnd(34)} ${COUNTRY[v.c] || v.c || ''}${v.h ? '  hub' : ''}`);
    return out.join('\n');
  }
  function setupText() {
    const url = localStorage.getItem(KEY_HC);
    return ['PHONE ALERTS (free ntfy app)', `  Topic: ${ntfyTopic()}`, '',
      'DEAD-MAN ALARM (free healthchecks.io account)', url ? `  On: pinging every ${CFG.heartbeatMin} min (last ${lastBeat ? new Date(lastBeat).toLocaleTimeString() : 'not yet'})` : '  Off. To set up:',
      ...(url ? ['  If you turn the manager off or close the game on purpose, pause the check on healthchecks.io.'] : [
        '  1. Sign up at healthchecks.io and add a check: period 10 min, grace 10 min.',
        '  2. Integrations > add ntfy: server https://ntfy.sh, your topic above.',
        '  3. Copy the check\'s ping URL, tap "Set dead-man URL" and paste it.']), '',
      `MODE ${mode === 'around' ? 'Around' : 'Asleep'}${localStorage.getItem(KEY_AUTO) ? ' (auto, until the 8 AM summary)' : ''} · auto-asleep at night ${CFG.autoSleep ? 'on' : 'off'}`,
      `STRATEGY ${strat().label}: company jobs within ${Math.round(strat().co * 100)}%, new airports within ${Math.round(strat().nw * 100)}% of the best $/h`].join('\n');
  }

  // ===================== REPORT VIEWS (DOM + SVG) =====================
  // BEGIN-VIEWS
  // Shared look for every tab: cards, headings, progress rows, tables and charts.
  function viewKit() {
    const C = { text: '#e6e8eb', dim: '#8d96a0', track: '#2c323b', amber: '#ffbe28', green: '#4cc47f', red: '#e26d5a', sky: '#6cb4ee', grid: 'rgba(255,255,255,0.08)', card: 'rgba(255,255,255,0.055)' };
    const W = 560;
    const el = (tag, css, kids) => { const n = document.createElement(tag); if (css) n.style.cssText = css; for (const k of [].concat(kids == null ? [] : kids)) n.append(k instanceof Node ? k : document.createTextNode(String(k))); return n; };
    const sv = (tag, attrs, text) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v); if (text != null) n.textContent = text; return n; };
    const short = (n) => { const a = Math.abs(n), s = n < 0 ? '-$' : '$'; return a >= 1e6 ? s + (a / 1e6).toFixed(a >= 1e7 ? 0 : 2).replace(/\.?0+$/, '') + 'M' : a >= 1e3 ? s + (a / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'k' : s + Math.round(a); };
    // Axis labels: as many decimals as the gap between gridlines needs, so no two labels read the same.
    const axis = (v, step) => { const a = Math.abs(v), s = v < 0 ? '-$' : '$', unit = a >= 1e6 ? 1e6 : a >= 1e3 ? 1e3 : 1, d0 = unit === 1 ? 0 : Math.max(0, Math.min(3, Math.ceil(-Math.log10(Math.max(step, 1) / unit)))), dec = d0 === 0 && unit > 1 && step / unit < 10 ? 1 : d0; return s + (a / unit).toFixed(dec) + (unit === 1e6 ? 'M' : unit === 1e3 ? 'k' : ''); };
    const tip = (node, text) => { node.append(sv('title', {}, text)); return node; };
    const root = () => el('div', `color:${C.text};font:500 12px ui-monospace,Menlo,Consolas,monospace;line-height:1.4;width:${W}px;max-width:100%;text-align:left;`);
    const heading = (title, right, rightColor) => el('div', `display:flex;justify-content:space-between;gap:10px;margin:16px 0 6px;color:${C.dim};font-size:11px;letter-spacing:.08em;`, [el('span', '', title), right ? el('span', `color:${rightColor || C.dim};letter-spacing:0;text-align:right;`, right) : '']);
    const placeholder = (text) => el('div', `background:${C.card};border-radius:8px;padding:18px 10px;color:${C.dim};text-align:center;`, text);
    const line = (t, css) => el('div', `color:${C.dim};font-size:10px;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${css || ''}`, t || '\u00a0');
    // Stat cards: [label, value, sub, sub2?, colour?]
    const cards = (list, cols) => {
      const g = el('div', `display:grid;grid-template-columns:repeat(${cols || list.length},minmax(0,1fr));gap:6px;`);
      for (const [label, value, sub, sub2, color] of list) g.append(el('div', `background:${C.card};border-radius:8px;padding:7px 9px;min-width:0;`, [el('div', `color:${C.dim};font-size:10px;`, label), el('div', `font-size:14px;font-weight:700;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${color ? `color:${color};` : ''}`, value), line(sub), sub2 != null ? line(sub2) : '']));
      return g;
    };
    const barEl = (f, color, h) => el('div', `height:${h || 9}px;border-radius:5px;background:${C.track};overflow:hidden;`, el('div', `height:100%;width:${(Math.max(0, Math.min(1, f)) * 100).toFixed(1)}%;min-width:${f > 0 ? 3 : 0}px;border-radius:5px;background:${color || C.amber};`));
    // label | bar | value | note
    const row = (label, f, value, note, done, dimmed, color) => el('div', `display:grid;grid-template-columns:minmax(0,1.4fr) minmax(70px,1fr) 70px 96px;gap:10px;align-items:center;margin:4px 0;${dimmed ? 'opacity:.55;' : ''}`, [
      el('div', 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', label),
      barEl(f, color || (done ? C.green : C.amber)),
      el('div', `text-align:right;white-space:nowrap;${done ? `color:${C.green};` : ''}`, value + (done ? ' ✓' : '')),
      el('div', `color:${C.dim};font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`, note || ''),
    ]);
    // A goal card: title + value, full bar, note + percentage.
    const goal = (label, value, f, note) => {
      const ff = Math.max(0, Math.min(1, f)), done = ff >= 1;
      return el('div', `background:${C.card};border-radius:8px;padding:8px 10px;margin:6px 0;`, [
        el('div', 'display:flex;justify-content:space-between;gap:10px;', [el('span', 'font-weight:700;', label), el('span', '', value)]),
        el('div', 'margin:6px 0 4px;', barEl(ff, done ? C.green : C.amber)),
        el('div', `display:flex;justify-content:space-between;gap:10px;color:${C.dim};font-size:11px;`, [el('span', '', note || ''), el('span', '', `${Math.floor(ff * 100)}%`)]),
      ]);
    };
    // A table: cols = [{h, w, right}], rows = [[cells...], {cells, me}]
    const table = (cols, rows) => {
      const tpl = cols.map((c) => c.w || 'minmax(0,1fr)').join(' ');
      const t = el('div', `background:${C.card};border-radius:8px;padding:6px 10px;`);
      t.append(el('div', `display:grid;grid-template-columns:${tpl};gap:8px;color:${C.dim};font-size:10px;padding:2px 0 4px;border-bottom:1px solid ${C.grid};`, cols.map((c) => el('span', c.right ? 'text-align:right;' : '', c.h))));
      for (const r of rows) {
        const cells = Array.isArray(r) ? r : r.cells, me = !Array.isArray(r) && r.me;
        t.append(el('div', `display:grid;grid-template-columns:${tpl};gap:8px;padding:3px 0;${me ? `color:${C.amber};font-weight:700;` : ''}`, cells.map((v, i) => el('span', `white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${cols[i].right ? 'text-align:right;' : ''}`, v))));
      }
      if (!rows.length) t.append(el('div', `color:${C.dim};padding:6px 0;`, 'Nothing yet.'));
      return t;
    };
    // Chips: small labelled pills for events.
    const chips = (items) => el('div', 'display:flex;flex-wrap:wrap;gap:6px;', items.map(([icon, text, color]) => el('span', `background:${C.card};border-radius:12px;padding:3px 9px;${color ? `color:${color};` : ''}`, `${icon} ${text}`)));
    const kv = (pairs) => el('div', `background:${C.card};border-radius:8px;padding:6px 10px;`, pairs.map(([k, v, color]) => el('div', 'display:grid;grid-template-columns:150px minmax(0,1fr);gap:10px;padding:3px 0;', [el('span', `color:${C.dim};`, k), el('span', `overflow-wrap:anywhere;${color ? `color:${color};` : ''}`, v)])));

    function lineChart(pts, title, daily, marks, future) {
      const box = el('div');
      if (pts.length < 2) return box.append(heading(title), placeholder(daily ? 'Collecting: the first day of history. One point a day from here.' : 'Collecting: a point every 15 minutes.')), box;
      const H = 128, L = 50, R = 12, T = 12, B = 22, t0 = pts[0].t, t1 = pts[pts.length - 1].t, vs = pts.map((p) => p.v);
      let lo = Math.min(...vs), hi = Math.max(...vs);
      if (hi - lo < 1) { hi += 500; lo -= 500; }
      const pad = (hi - lo) * 0.12, floor0 = lo >= 0; lo -= pad; hi += pad;
      if (floor0 && lo < 0) lo = 0; // money that never goes negative shouldn't get a negative axis
      const x = (t) => L + (t1 > t0 ? (t - t0) / (t1 - t0) : 1) * (W - L - R), y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
      const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', style: `display:block;background:${C.card};border-radius:8px;font-family:inherit;` });
      for (let i = 0; i <= 3; i++) { const v = lo + ((hi - lo) * i) / 3, yy = y(v); svg.append(sv('line', { x1: L, x2: W - R, y1: yy, y2: yy, stroke: C.grid }), sv('text', { x: L - 7, y: yy + 3.5, 'text-anchor': 'end', fill: C.dim, 'font-size': 10 }, axis(v, (hi - lo) / 3))); }
      const ends = [-1e9, -1e9, -1e9]; // up to three lines of marker labels; where each line's last label ends
      for (const m of (marks || []).filter((m) => m.t >= t0 && m.t <= t1).sort((a, b) => a.t - b.t)) {
        const mx = x(m.t), w = m.label.length * 5.6 + 6, lane = ends.findIndex((e) => mx + 3 >= e + 4);
        svg.append(tip(sv('line', { x1: mx.toFixed(1), x2: mx.toFixed(1), y1: T, y2: H - B, stroke: C.dim, 'stroke-dasharray': '3 3', 'stroke-opacity': 0.7 }), m.label));
        if (lane >= 0 && mx + w < W - R) { ends[lane] = mx + 3 + w; svg.append(tip(sv('text', { x: (mx + 3).toFixed(1), y: T + 9 + lane * 11, fill: C.dim, 'font-size': 9 }, m.label), m.label)); }
      }
      const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
      svg.append(sv('path', { d: `${path} L${x(t1).toFixed(1)},${H - B} L${x(t0).toFixed(1)},${H - B} Z`, fill: C.amber, 'fill-opacity': 0.13 }));
      svg.append(sv('path', { d: path, fill: 'none', stroke: C.amber, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...(future ? { 'stroke-dasharray': '6 4' } : {}) }));
      const last = pts[pts.length - 1], dot = future ? pts[0] : last;
      svg.append(sv('circle', { cx: x(dot.t), cy: y(dot.v), r: 4, fill: C.amber, stroke: '#14171c', 'stroke-width': 1.5 }));
      const when = (t) => new Date(t).toLocaleString([], daily ? { month: 'short', day: 'numeric' } : { weekday: 'short', hour: 'numeric', minute: '2-digit' });
      for (const p of pts) svg.append(tip(sv('circle', { cx: x(p.t).toFixed(1), cy: y(p.v).toFixed(1), r: 6, fill: 'transparent' }), `${when(p.t)}: $${Math.round(p.v).toLocaleString('en-US')}`));
      svg.append(sv('text', { x: L, y: H - 7, fill: C.dim, 'font-size': 10 }, future ? 'now' : when(t0)), sv('text', { x: W - R, y: H - 7, 'text-anchor': 'end', fill: C.dim, 'font-size': 10 }, future ? when(t1) : 'now'));
      const ch = last.v - pts[0].v;
      box.append(heading(title, `${ch >= 0 ? '+' : ''}${short(ch)}`, ch >= 0 ? C.green : C.red), svg);
      return box;
    }

    // bars = [{t, v, label?, tip?}]; the last bar is drawn faded when it's still running ("so far").
    function barChart(bars, title, opts) {
      const o = opts || {}, box = el('div');
      if (bars.length < (o.min || 2)) return box.append(heading(title), placeholder(o.empty || 'Collecting: shows after the first couple of hours.')), box;
      const H = 110, L = 50, R = 12, T = 10, B = 22, hi = Math.max(1, ...bars.map((b) => b.v)) * 1.1, bw = (W - L - R) / bars.length;
      const y = (v) => T + (1 - v / hi) * (H - T - B);
      const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', style: `display:block;background:${C.card};border-radius:8px;font-family:inherit;` });
      for (let i = 0; i <= 2; i++) { const v = (hi * i) / 2, yy = y(v); svg.append(sv('line', { x1: L, x2: W - R, y1: yy, y2: yy, stroke: C.grid }), sv('text', { x: L - 7, y: yy + 3.5, 'text-anchor': 'end', fill: C.dim, 'font-size': 10 }, axis(v, hi / 2))); }
      const every = Math.ceil(bars.length / (o.labels || 6));
      bars.forEach((b, i) => {
        const h = Math.max(b.v > 0 ? 2 : 0, H - B - y(b.v)), last = i === bars.length - 1, faded = last && o.lastSoFar !== false;
        const label = b.tip || `${b.label || ''}: $${Math.round(b.v).toLocaleString('en-US')}`;
        svg.append(tip(sv('rect', { x: (L + i * bw + 1.5).toFixed(1), y: (H - B - h).toFixed(1), width: Math.max(1, bw - 3).toFixed(1), height: h.toFixed(1), rx: 2, fill: b.color || C.amber, 'fill-opacity': faded ? 0.45 : 0.9 }), label));
        svg.append(tip(sv('rect', { x: (L + i * bw).toFixed(1), y: T, width: bw.toFixed(1), height: H - T - B, fill: 'transparent' }), label));
        if (i % every === 0 || last) svg.append(sv('text', { x: (L + i * bw + bw / 2).toFixed(1), y: H - 7, 'text-anchor': 'middle', fill: C.dim, 'font-size': 10 }, last && o.lastLabel ? o.lastLabel : b.label || ''));
      });
      box.append(heading(title, o.right != null ? o.right : `${short(bars.reduce((a, b) => a + b.v, 0))} total`), svg);
      return box;
    }
    return { C, W, el, sv, short, axis, tip, root, heading, placeholder, line, cards, barEl, row, goal, table, chips, kv, lineChart, barChart };
  }

  function careerView(D) {
    const K = viewKit(), { C, el } = K, r = K.root();
    r.append(K.cards(D.cards), K.lineChart(D.nw48, 'NET WORTH · LAST 48 HOURS', false, D.marks), K.barChart(D.earnHourly, 'EARNED PER HOUR · LAST 24 HOURS', { lastLabel: 'now' }), K.lineChart(D.nw30, 'NET WORTH · LAST 30 DAYS', true));
    if (D.planeRates && D.planeRates.rows.length) {
      r.append(K.heading('EARNINGS PER FLIGHT HOUR BY PLANE', D.planeRates.head));
      const max = Math.max(...D.planeRates.rows.map((p) => p.rate));
      for (const p of D.planeRates.rows) r.append(K.row(p.name + (p.current ? ' (yours)' : ''), p.rate / max, K.short(p.rate) + '/h', p.note, false, !p.measured && !p.current, p.measured ? C.green : C.amber));
      r.append(K.line(D.planeRates.foot, 'white-space:normal;font-size:11px;margin-top:6px;line-height:1.45;'));
    }
    if (D.proj) {
      const P = D.proj;
      r.append(K.heading('PROJECTIONS', P.head), K.cards(P.cards, 4), K.lineChart(P.curve, 'NET WORTH · NEXT 60 DAYS (PROJECTED)', true, P.events, true));
      r.append(K.heading('WHAT HAPPENS WHEN'));
      for (const e of P.timeline) r.append(el('div', 'display:grid;grid-template-columns:18px minmax(0,1fr) auto;gap:8px;margin:3px 0;', [el('span', '', e.icon), el('span', 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;', e.text), el('span', `color:${C.dim};white-space:nowrap;`, e.eta)]));
      if (!P.timeline.length) r.append(el('div', `color:${C.dim};`, 'Nothing new within 60 days at this pace.'));
      r.append(K.heading('WHEN YOU COULD HAVE EACH PLANE'));
      for (const pl of P.planes) r.append(el('div', `display:grid;grid-template-columns:minmax(0,1fr) 84px 48px minmax(0,1.4fr);gap:8px;margin:3px 0;${pl.jet ? `color:${C.amber};` : ''}`, [
        el('span', `white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${pl.jet ? 'font-weight:700;' : ''}`, pl.name + (pl.jet ? ' · 1st jet' : '')), el('span', 'text-align:right;', pl.price), el('span', `color:${C.dim};`, pl.lic),
        el('span', 'text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;', pl.eta)]));
      r.append(K.line(P.note, 'white-space:normal;font-size:11px;margin-top:8px;line-height:1.45;'));
    } else r.append(K.heading('PROJECTIONS'), K.placeholder('Projections start after about an hour of history.'));
    r.append(K.heading('GOALS'));
    for (const p of D.projections) r.append(K.goal(p.label, p.value, p.f, p.note));
    r.append(K.heading('LICENCES TOWARD THE JETS'));
    for (const l of D.licences) {
      r.append(el('div', `margin:10px 0 2px;${l.blocked.length ? 'opacity:.55;' : ''}`, [el('span', 'font-weight:700;', l.name), el('span', `color:${C.dim};`, `  ${l.fee}`), l.blocked.length ? el('span', `color:${C.dim};`, `  · needs ${l.blocked.join(' + ')} first`) : '']));
      for (const q of l.reqs) r.append(K.row('  ' + q.label, q.v / q.need, q.text, q.note, q.v >= q.need, l.blocked.length > 0));
    }
    r.append(K.heading(`ACHIEVEMENTS ${D.achievements.done}/${D.achievements.total}`));
    for (const a of D.achievements.next) r.append(K.row(a.label, a.f, `${Math.round(a.f * 100)}%`, '', false, false));
    if (D.achievements.latest.length) r.append(el('div', `color:${C.dim};margin-top:6px;`, `Latest: ${D.achievements.latest.join(', ')}`));
    return r;
  }

  function todayView(D) {
    const K = viewKit(), { C } = K, r = K.root();
    r.append(K.heading(`TODAY · SINCE ${D.since}`, D.span), K.cards(D.cards));
    if (D.chips.length) r.append(K.heading('WHAT HAPPENED'), K.chips(D.chips));
    if (D.proj) r.append(K.heading('PROJECTED', D.proj.head), K.cards(D.proj.cards, 4));
    r.append(K.heading('NEXT UP'));
    for (const p of D.goals) r.append(K.goal(p.label, p.value, p.f, p.note));
    if (D.licence) r.append(K.goal(D.licence.label, D.licence.value, D.licence.f, D.licence.note));
    if (D.company) r.append(K.heading('COMPANY'), K.line(D.company, `font-size:12px;color:${C.text};white-space:normal;`));
    return r;
  }

  function recordsView(D) {
    const K = viewKit(), r = K.root();
    r.append(K.heading('RECORDS', `${D.flights} flights in the logbook`));
    r.append(K.cards(D.records.slice(0, 3), 3), K.el('div', 'height:6px;'), K.cards(D.records.slice(3, 6), 3));
    r.append(K.barChart(D.days, 'EARNED PER DAY', { min: 1, labels: 7, lastLabel: 'today', empty: 'Collecting: one bar per day.' }));
    r.append(K.heading('LAST 10 FLIGHTS'), K.table([{ h: 'Landed', w: '96px' }, { h: 'Route', w: '96px' }, { h: 'Job' }, { h: 'Time', w: '72px', right: true }, { h: 'Pay', w: '72px', right: true }], D.last));
    if (!D.flights) r.append(K.line('The logbook restarts with exact pay from your next take-off; records fill in after a few flights.', 'white-space:normal;font-size:11px;margin-top:6px;'));
    return r;
  }

  function passportView(D) {
    const K = viewKit(), { C } = K, r = K.root();
    r.append(K.cards(D.cards));
    r.append(K.heading('FOR YOUR LICENCES'));
    for (const g of D.goals) r.append(K.row(g.label, g.v / g.need, `${g.v}/${g.need}`, g.note, g.v >= g.need));
    r.append(K.heading('COUNTRIES'));
    const max = Math.max(1, ...D.countries.map((c) => c.n));
    for (const c of D.countries) r.append(K.row(c.name, c.n / max, `${c.n}`, `since ${c.first}`, false, false, C.sky));
    r.append(K.heading('NEWEST AIRPORTS'), K.table([{ h: 'Code', w: '56px' }, { h: 'Airport' }, { h: 'Country', w: '110px' }, { h: 'First landed', w: '96px', right: true }], D.newest));
    return r;
  }

  function companyView(D) {
    const K = viewKit(), { C } = K, r = K.root();
    if (!D.rows.length) return r.append(K.placeholder('You are not in a company.')), r;
    r.append(K.cards(D.cards));
    r.append(K.heading('CONTRIBUTION', 'money put in + what their flying brought'));
    const max = Math.max(1, ...D.rows.map((p) => p.total));
    for (const p of D.rows) r.append(K.row(`${p.pos}. ${p.cs}${p.me ? ' (you)' : ''}`, p.total / max, K.short(p.total), p.rank, false, false, p.me ? C.green : C.amber));
    r.append(K.heading('DETAILS'), K.table([{ h: 'Pilot' }, { h: 'Rank', w: '96px' }, { h: 'Put in', w: '78px', right: true }, { h: 'Brought', w: '72px', right: true }, { h: 'Co. jobs', w: '64px', right: true }],
      D.rows.map((p) => ({ me: p.me, cells: [p.cs, p.rank, K.short(p.gave), K.short(p.brought), String(p.jobs)] }))));
    return r;
  }

  function setupView(D) {
    const K = viewKit(), { C } = K, r = K.root();
    r.append(K.heading('PHONE ALERTS', 'free ntfy app'), K.kv([['Topic', D.topic], ['Alerts', D.alerts], ['Mode', D.mode], ['Asleep mode sends', 'only "stuck" alerts and the 8 AM summary']]));
    r.append(K.heading('DEAD-MAN ALARM', 'free healthchecks.io'), K.kv(D.deadman.on ? [['Status', 'on', C.green], ['Pinging', `every ${D.deadman.every} min`], ['Last ping', D.deadman.last]] : [['Status', 'off', C.red]]));
    if (!D.deadman.on) r.append(K.line(D.deadman.howto, 'white-space:pre-wrap;font-size:11px;margin-top:6px;line-height:1.5;'));
    r.append(K.heading('STRATEGY', 'tap the strategy button to change'), K.kv([['Now', D.strategy], ...(D.about ? [['What it does', D.about]] : []), ...(D.event ? [['World event', D.event]] : []), ...(D.target ? [['Target', D.target]] : []), ...(D.lic ? [['Licence', D.lic]] : []), ...(!D.target && !D.lic ? [['Company jobs', D.co], ['New airports', D.nw]] : []), ['Airports known', D.known], ['Auto-asleep', D.auto]]));
    r.append(K.heading('SCRIPT'), K.kv([['Version', D.version], ['Background play', D.bg]]));
    return r;
  }
  // END-VIEWS

  // ===================== CONTROL BAR + LOG =====================
  let status = '';
  function show(msg) {
    status = msg;
    if (!ui) return;
    ui.power.textContent = on ? 'MANAGER ON' : 'MANAGER OFF';
    ui.power.style.background = on ? 'rgba(255,190,40,0.95)' : 'rgba(20,24,30,0.9)';
    ui.power.style.color = on ? '#14110a' : '#ddd';
    ui.mode.textContent = mode === 'around' ? 'Around' : 'Asleep';
    ui.mode.style.background = mode === 'around' ? 'rgba(70,170,110,0.95)' : 'rgba(70,110,190,0.95)';
    ui.strat.textContent = strat().label + (strategy === 'cofield' ? (() => { const sv = readSave(), T = sv && placeTarget(sv); return T ? `: ${T.code}` : ''; })() : '');
    ui.status.textContent = `${on ? msg : 'OFF'} · ${flights} flown${on && heart && CFG.keepAliveInBackground ? ' · bg ok' : ''}`;
    ui.status.title = JSON.parse(localStorage.getItem(KEY_LOG) || '[]').slice(-20).join('\n') || 'Nothing logged yet';
  }
  function log(msg) {
    const line = `${new Date().toLocaleString()}  ${msg}`;
    console.log('[manager]', line);
    const lines = JSON.parse(localStorage.getItem(KEY_LOG) || '[]');
    lines.push(line);
    localStorage.setItem(KEY_LOG, JSON.stringify(lines.slice(-400)));
    show(msg);
  }
  function setOn(v, reason) {
    on = v; localStorage.setItem(KEY_ON, v ? '1' : '0');
    visit = ''; plan = [];
    if (!v && wake) { wake.release().catch(() => {}); wake = null; }
    log(v ? 'turned ON' : `turned OFF${reason ? ': ' + reason : ''}`);
    if (!v && reason) { alertPhone('stuck', 'Plane Manager stopped', reason, { key: 'stopped', tags: 'warning', priority: 4 }); heartbeat(reason); }
  }
  function setMode(m, how) {
    if (how !== 'auto') localStorage.removeItem(KEY_AUTO); // a manual switch cancels the automatic one
    mode = m; localStorage.setItem(KEY_MODE, m);
    if (m === 'asleep') { const sv = readSave(); if (sv) localStorage.setItem(KEY_SNAP, JSON.stringify(snapshot(sv))); } // the report starts when you go to bed
    log((how === 'auto' ? 'auto ' : '') + (m === 'around' ? 'mode: Around (all alerts on)' : 'mode: Asleep (alerts only if stuck)'));
  }
  function setStrategy(k) {
    strategy = k; localStorage.setItem(KEY_STRAT, k);
    visit = ''; plan = [];
    log(`strategy: ${strat().label} · ${strat().about || ''}`);
  }
  const TABS = { today: 'Today', career: 'Career', records: 'Records', passport: 'Passport', company: 'Company', setup: 'Setup' };
  // The report is live: it redraws every couple of seconds, but only when what it shows has changed,
  // keeps your scroll position, and waits while your mouse is over a chart so tooltips stay put.
  function renderPanel(force) {
    if (!ui) return;
    ui.panel.style.display = ui.open ? 'block' : 'none';
    ui.more.textContent = ui.open ? 'Close' : 'Report';
    if (!ui.open) return;
    for (const [k, b] of Object.entries(ui.tabs)) b.style.background = k === ui.tab ? 'rgba(255,190,40,0.95)' : 'rgba(220,224,230,0.95)';
    ui.setup.style.display = ui.tab === 'setup' ? 'flex' : 'none';
    ui.rendered = Date.now();
    const sv = readSave();
    if (!sv && ui.tab !== 'setup') { ui.text.textContent = 'Game not loaded yet.'; ui.key = ''; return; }
    if (sv) migrate56(sv);
    try {
      const views = { today: [todayData, todayView], career: [careerData, careerView], records: [recordsData, recordsView], passport: [passportData, passportView], company: [companyData, companyView], setup: [setupData, setupView] };
      const [data, view] = views[ui.tab], D = data(sv);
      // Redraw only when what the tab shows has changed (charts' "now" point aside), never under the mouse.
      const key = JSON.stringify(D.nw48 ? { ...D, nw48: D.nw48.slice(0, -1), nw30: D.nw30.slice(0, -1), last: Math.round(D.nw48[D.nw48.length - 1].v), min: Math.floor(Date.now() / 60000) } : D);
      if (!force && (key === ui.key || ui.text.matches(':hover'))) return;
      const y = ui.text.scrollTop;
      ui.text.style.whiteSpace = 'normal'; ui.text.replaceChildren(view(D)); ui.text.scrollTop = y; ui.key = key;
    } catch (e) { ui.text.textContent = 'Could not build this tab: ' + e.message; ui.key = ''; }
  }
  function mount() {
    const el = (tag, css) => { const n = document.createElement(tag); n.style.cssText = css; return n; };
    const root = el('div', 'position:fixed;left:8px;top:120px;z-index:99999;font:600 12px ui-monospace,Menlo,monospace;color:#ddd;user-select:none;max-width:min(620px,72vw);');
    for (const ev of ['pointerdown', 'pointerup', 'click', 'wheel']) root.addEventListener(ev, (e) => e.stopPropagation());
    const bar = el('div', 'display:flex;gap:4px;flex-wrap:wrap;');
    const button = (parent, label, fn) => {
      const b = el('button', 'font:inherit;border:0;border-radius:7px;padding:5px 9px;cursor:pointer;color:#14110a;background:rgba(220,224,230,0.95);box-shadow:0 2px 8px rgba(0,0,0,.5);');
      b.textContent = label; b.addEventListener('click', fn); parent.appendChild(b); return b;
    };
    ui = { root, open: false, tab: 'today', tabs: {} };
    ui.power = button(bar, '', () => setOn(!on));
    ui.mode = button(bar, '', () => setMode(mode === 'around' ? 'asleep' : 'around'));
    ui.strat = button(bar, '', () => { const k = Object.keys(STRATEGIES); setStrategy(k[(k.indexOf(strategy) + 1) % k.length]); });
    ui.more = button(bar, 'Report', () => { ui.open = !ui.open; renderPanel(true); });
    ui.status = el('div', 'margin-top:4px;padding:4px 8px;border-radius:6px;background:rgba(20,24,30,.82);white-space:pre-wrap;cursor:pointer;');
    ui.status.addEventListener('click', () => { if (Date.now() - lastUserInput < CFG.handsOffSec * 1000) { lastUserInput = 0; log('resumed by you'); } });
    ui.panel = el('div', 'display:none;margin-top:4px;padding:8px 10px;border-radius:8px;background:rgba(20,24,30,.94);font-weight:500;line-height:1.45;user-select:text;');
    const tabBar = el('div', 'display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;');
    for (const [k, label] of Object.entries(TABS)) ui.tabs[k] = button(tabBar, label, () => { ui.tab = k; ui.text.scrollTop = 0; renderPanel(true); });
    ui.text = el('div', 'white-space:pre;overflow:auto;max-height:60vh;');
    ui.setup = el('div', 'display:none;gap:6px;margin-top:8px;flex-wrap:wrap;');
    button(ui.setup, 'Send test alert', () => alertPhone('test', 'Plane Manager', 'Alerts are working.', { tags: 'white_check_mark' }));
    button(ui.setup, 'Copy topic', () => navigator.clipboard && navigator.clipboard.writeText(ntfyTopic()));
    button(ui.setup, 'Set dead-man URL', () => {
      const u = prompt('Paste your healthchecks.io ping URL (https://hc-ping.com/...)', localStorage.getItem(KEY_HC) || '');
      if (u === null) return;
      if (u.trim() && !/^https:\/\/\S+$/.test(u.trim())) return alert('That does not look like a URL.');
      if (u.trim()) { localStorage.setItem(KEY_HC, u.trim()); lastBeat = 0; heartbeat(); log('dead-man alarm set'); } else { localStorage.removeItem(KEY_HC); log('dead-man alarm removed'); }
      renderPanel(true);
    });
    ui.panel.append(tabBar, ui.text, ui.setup);
    root.append(bar, ui.status, ui.panel);
    document.body.appendChild(root);
    show(status || 'starting');
  }
  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.shiftKey && e.code === 'KeyA') { e.preventDefault(); e.stopPropagation(); setOn(!on); }
  }, true);
  window.__planeManager = { data: () => { const sv = readSave(); if (sv) migrate56(sv); return sv && { today: todayData(sv), career: careerData(sv), records: recordsData(sv), passport: passportData(sv), company: companyData(sv), setup: setupData() }; },
    careerData: () => { const sv = readSave(); if (sv) migrate56(sv); return sv && careerData(sv); }, report: () => { const sv = readSave(); if (sv) migrate56(sv); return sv && { today: buildReport(sv), career: careerText(sv), records: recordsText(sv), passport: passportText(sv), company: companyBoard(sv), setup: setupText() }; } };
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  if (!heart) { setInterval(tick, CFG.tickMs); setInterval(() => ui && ui.open && renderPanel(), 2000); }
})();
