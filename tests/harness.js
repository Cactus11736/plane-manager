// Minimal browser + game mock for pocket-pilots-manager.user.js (rebuilt Dec 16).
let now = new Date('2026-12-16T10:00:00Z').getTime(), perf = 1000;
const RealDate = Date;
class MockDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }
global.Date = MockDate;
global.performance = { now: () => perf };
global.window = global;
global.setTimeout = (fn) => { try { fn(); } catch (e) {} return 0; };
global.clearTimeout = () => {}; global.setInterval = () => 0; global.clearInterval = () => {};
const mkStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, _m: m }; };
global.localStorage = mkStore(); global.sessionStorage = mkStore();
const listeners = {};
global.addEventListener = (t, f) => (listeners[t] = listeners[t] || []).push(f);
global.removeEventListener = () => {};
let currentView = () => [];
global.dispatchEvent = (e) => { (listeners[e.type] || []).forEach((f) => { try { f(e); } catch (err) {} }); if (e.type === 'keyup' && e.code === 'F24') { global.__nudges = (global.__nudges || 0) + 1; redraw(); } if (e.type === 'keydown' && global.__onKey) global.__onKey(e.code); return true; };
class Ev { constructor(type, o = {}) { Object.assign(this, o); this.type = type; this.isTrusted = false; } stopImmediatePropagation() {} stopPropagation() {} preventDefault() {} }
global.Event = Ev; global.KeyboardEvent = class extends Ev {}; global.PointerEvent = class extends Ev {};
class Document {}
Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get() { return !!global.__hidden; } });
Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get() { return global.__hidden ? 'hidden' : 'visible'; } });
global.Document = Document;
function el(tag) {
  const n = { tagName: tag, style: {}, children: [], dataset: {}, textContent: '', title: '', value: '',
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    appendChild(c) { this.children.push(c); return c; }, append(...c) { this.children.push(...c); }, prepend() {}, insertBefore(c) { return c; }, replaceChildren(...c) { this.children = c; },
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, getAttribute() { return null; }, removeAttribute() {}, remove() {}, contains() { return false; },
    querySelector() { return null; }, querySelectorAll() { return []; }, getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 20, right: 100, bottom: 20 }; },
    focus() {}, blur() {}, click() {}, scrollTo() {}, closest() { return null; } };
  Object.defineProperty(n, 'innerHTML', { get() { return ''; }, set() {} });
  Object.defineProperty(n, 'firstChild', { get() { return this.children[0] || null; } });
  return n;
}
class Ctx { constructor(c) { this.canvas = c; this.font = '12px x'; this.textAlign = 'center'; this.textBaseline = 'middle'; } getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; } measureText(t) { return { width: String(t).length * 7 }; } fillText() {} drawImage() {} clearRect() {} }
global.CanvasRenderingContext2D = Ctx;
class HTMLCanvasElement { constructor() { this._w = 1920; this._h = 1080; this.id = 'game'; } getContext() { return this._ctx || (this._ctx = new Ctx(this)); } getBoundingClientRect() { return { left: 0, top: 0, width: 1920, height: 1080 }; } dispatchEvent(e) { if (e.type === 'pointerdown' && global.__onTap) global.__onTap(e.clientX, e.clientY); return true; } }
for (const k of ['width', 'height']) Object.defineProperty(HTMLCanvasElement.prototype, k, { configurable: true, enumerable: true, get() { return k === 'width' ? this._w : this._h; }, set(v) { if (k === 'width') this._w = v; else this._h = v; } });
global.HTMLCanvasElement = HTMLCanvasElement;
const game = new HTMLCanvasElement(), gctx = game.getContext('2d');
const document = new Document(); global.document = document;
document.getElementById = (id) => (id === 'game' ? game : id === 'pilots-photo' ? global.__photoEl || null : null);
document.createElement = el; document.createElementNS = (ns, t) => el(t);
document.body = el('body'); document.head = el('head'); document.documentElement = el('html');
document.addEventListener = () => {}; document.querySelectorAll = (q) => (q === 'body > div' ? global.__bodyDivs || [] : []); document.querySelector = () => null;
global.innerWidth = 1920; global.innerHeight = 1080;
global.requestAnimationFrame = () => 0; global.cancelAnimationFrame = () => {};
let worker = null; global.Worker = class { constructor() { worker = this; } postMessage() {} terminate() {} };
global.Blob = class {}; global.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
global.navigator = { onLine: true, wakeLock: null, clipboard: null, sendBeacon: () => true, userAgent: 'node' };
global.location = { reload: () => { global.__reloads = (global.__reloads || 0) + 1; }, href: 'https://pilots.nimblebit.com/', hostname: 'pilots.nimblebit.com' };
const alerts = [];
global.fetch = (u, o) => {
  if (String(u).includes('ntfy.sh')) alerts.push({ title: o && o.headers && (o.headers.Title || o.headers.title), body: String(o && o.body) });
  if (global.__fetch) { const r = global.__fetch(String(u), o); if (r) return r; }
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}), text: () => Promise.resolve('') });
};
const logs = [];
console.log = (...a) => { const s = a.join(' '); if (s.startsWith('[manager]')) logs.push(s); };
console.warn = () => {}; const errs = []; console.error = (...a) => errs.push(a.map(String).join(' '));
const st = { screen: 'airport', panel: 'jobs', job: null, dest: null, stops: [], scroll: 0, boardSort: 'rate', boardTo: null, sellArm: '', info: null };
global.__flashHot = { state: st };
const sv = { pid: 'me', callsign: 'TEST', money: 0, home: 'S43', at: { code: 'KSEA', lat: 47.45, lon: -122.31 }, plane: 'N1', fleet: [{ reg: 'N1', type: 'zephyr', at: { code: 'KSEA' } }],
  stats: { flights: 300, hours: 300, jobH: 300, earned: 1e7, earnedBy: {}, byType: {} }, licenses: ['student', 'ppl', 'cpl', 'multi', 'jet'], licH: {}, licJ: {}, visited: {}, co: '', company: null,
  checkin: { day: Math.floor(now / 864e5) }, route: null };
const writeSave = () => localStorage.setItem('flash.save.main', JSON.stringify({ t: now, data: sv }));
localStorage.setItem('ppManager:on', '1'); localStorage.setItem('ppManager:mode', process.env.MODE || 'asleep'); localStorage.setItem('ppManager:strategy', process.env.STRAT || 'money');
writeSave();
function redraw() { perf += 1; const v = currentView(); global.__screen = v; for (const [t, x, y] of v) gctx.fillText(t, x, y); }
global.__onTap = (x, y) => { const e = (global.__screen || []).find(([, ex, ey]) => Math.abs(ex - x) < 5 && Math.abs(ey - y) < 5); if (global.__tapLog) global.__tapLog(e ? e[0] : `(nothing at ${Math.round(x)},${Math.round(y)})`); if (e && e[3]) e[3](); };
require(process.env.PPM || require("path").join(__dirname, "..", "pocket-pilots-manager.user.js"));
async function tick(view, ms = 2500) { if (view) currentView = view; now += ms; perf += ms; writeSave(); redraw(); worker.onmessage(); for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r)); }
module.exports = { st, sv, writeSave, logs, alerts, errs, tick, get now() { return now; }, setNow: (v) => { now = v; } };
