#!/usr/bin/env node
/**
 * 浏览器冒烟脚本(零依赖):Node >= 22 内置 fetch / WebSocket + 本机 Chrome / Edge + CDP。
 * 服务 dist/ 静态产物,按场景隔离 localStorage / 视口 / 媒体偏好,逐项输出 PASS/FAIL,
 * 截图写入 .zcode/acceptance/。本脚本只读 src/ 与 dist/,不修改任何源码或数据。
 * 运行:node tools/smoke-preview.mjs(可选 SMOKE_ONLY=1,2 只跑指定场景编号,调试用)
 * 环境不足(Node < 22 或找不到浏览器)时打印说明并退出 2。
 */
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { figures, figureMap } from '../src/data/figures.js';
import { quotes } from '../src/data/quotes.js';
import { searchQuotes } from '../src/ui/search.js';

const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor < 22 || typeof fetch !== 'function' || typeof WebSocket !== 'function') {
  console.error(`smoke-preview 需要 Node >= 22(内置 fetch 与 WebSocket),当前为 ${process.version};请升级 Node 后重试。`);
  process.exit(2);
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SHOT_DIR = join(ROOT, '.zcode', 'acceptance');
const ORIGIN_PLACEHOLDER = '__ORIGIN__';
let origin = '';
let base = '';

function findBrowser() {
  const envPath = process.env.CHROME_PATH;
  if (envPath && existsSync(envPath)) return envPath;
  const candidates = [];
  if (process.platform === 'win32') {
    const bases = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
    for (const b of bases) {
      candidates.push(join(b, 'Google/Chrome/Application/chrome.exe'));
      candidates.push(join(b, 'Microsoft/Edge/Application/msedge.exe'));
      candidates.push(join(b, 'Chromium/Application/chrome.exe'));
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium',
      '/usr/bin/chromium-browser', '/snap/bin/chromium', '/usr/bin/microsoft-edge',
      '/usr/bin/microsoft-edge-stable'
    );
  }
  return candidates.find((p) => existsSync(p)) || null;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolvePort(port));
    });
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon'
};

function startStaticServer() {
  const server = http.createServer((req, res) => {
    try {
      const u = new URL(req.url, 'http://127.0.0.1');
      let pathname = decodeURIComponent(u.pathname);
      if (pathname === '/favicon.ico') {
        res.writeHead(204, { 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      if (pathname === '/__blank') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('<!doctype html><html><head><meta charset="utf-8"><title>blank</title></head><body></body></html>');
        return;
      }
      if (pathname.endsWith('/')) pathname += 'index.html';
      const filePath = resolve(DIST, '.' + pathname);
      if (filePath !== DIST && !filePath.startsWith(DIST + sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('forbidden');
        return;
      }
      if (!existsSync(filePath) || !statSync(filePath).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('not found');
        return;
      }
      const type = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': statSync(filePath).size,
        'Cache-Control': 'no-store'
      });
      createReadStream(filePath).pipe(res);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('server error: ' + (err && err.message));
    }
  });
  return new Promise((resolveServer, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolveServer(server));
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.handlers = new Map();
    this.closed = false;
    ws.addEventListener('message', (ev) => { this._handle(ev); });
    ws.addEventListener('close', () => {
      this.closed = true;
      for (const p of this.pending.values()) p.reject(new Error('CDP WebSocket 已关闭'));
      this.pending.clear();
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolveOpen, reject) => {
      const timer = setTimeout(() => reject(new Error('连接 CDP WebSocket 超时')), 10000);
      ws.addEventListener('open', () => { clearTimeout(timer); resolveOpen(); }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('连接 CDP WebSocket 失败')); }, { once: true });
    });
    return new CDP(ws);
  }
  async _handle(ev) {
    let text;
    if (typeof ev.data === 'string') text = ev.data;
    else if (ev.data && typeof ev.data.text === 'function') text = await ev.data.text();
    else if (ev.data) text = Buffer.from(ev.data).toString('utf8');
    else return;
    let msg;
    try { msg = JSON.parse(text); } catch { return; }
    if (msg.id != null) {
      const pending = this.pending.get(msg.id);
      if (!pending) return;
      this.pending.delete(msg.id);
      if (msg.error) pending.reject(new Error(`${pending.method}: ${msg.error.message || JSON.stringify(msg.error)}`));
      else pending.resolve(msg.result || {});
      return;
    }
    const set = this.handlers.get(msg.method);
    if (set) {
      for (const fn of [...set]) {
        try { fn(msg.params || {}); } catch { /* 事件回调不影响主流程 */ }
      }
    }
  }
  send(method, params = {}) {
    if (this.closed) return Promise.reject(new Error('CDP 已关闭'));
    const id = ++this.seq;
    return new Promise((resolveSend, reject) => {
      this.pending.set(id, { resolve: resolveSend, reject, method });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        this.pending.delete(id);
        reject(err);
      }
    });
  }
  on(method, fn) {
    let set = this.handlers.get(method);
    if (!set) { set = new Set(); this.handlers.set(method, set); }
    set.add(fn);
    return () => set.delete(fn);
  }
  close() {
    try { this.ws.close(); } catch { /* ignore */ }
  }
}

const events = { exceptions: [], consoleErrors: [], logErrors: [] };
function resetEvents() {
  events.exceptions.length = 0;
  events.consoleErrors.length = 0;
  events.logErrors.length = 0;
}

let cdp = null;
let mainTargetId = null;

function evalJs(expression, { awaitPromise = true } = {}) {
  return cdp.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, userGesture: true })
    .then((res) => {
      if (res.exceptionDetails) {
        const d = res.exceptionDetails;
        const desc = (d.exception && d.exception.description) || d.text || 'Runtime.evaluate 异常';
        throw new Error(desc);
      }
      return res.result ? res.result.value : undefined;
    });
}

async function waitFor(expression, label, timeout = 12000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try { last = await evalJs(expression); } catch (err) { last = 'ERR:' + err.message; }
    if (last) return last;
    await sleep(100);
  }
  throw new Error(`等待超时(${timeout}ms):${label};最后值=${JSON.stringify(last)}`);
}

async function navigate(url) {
  // 先回到 about:blank:保证即使目标与当前仅 hash 不同也触发完整文档重载,不沿用上一场景的运行态
  await cdp.send('Page.navigate', { url: 'about:blank' });
  await waitFor(`document.readyState === 'complete' && location.href === 'about:blank'`, '导航到 about:blank', 8000);
  await cdp.send('Page.navigate', { url });
  const target = new URL(url);
  const checkUrl = target.protocol.startsWith('http')
    ? `location.origin + location.pathname + location.search === ${JSON.stringify(target.origin + target.pathname + target.search)}`
    : `location.href === ${JSON.stringify(url)}`;
  await waitFor(`document.readyState === 'complete' && ${checkUrl}`, `导航到 ${url}`, 20000);
}

async function setViewport(width, height) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
}

async function setReducedMotion(on) {
  await cdp.send('Emulation.setEmulatedMedia', {
    features: on ? [{ name: 'prefers-reduced-motion', value: 'reduce' }] : []
  });
}

async function setBlocked(urls) {
  await cdp.send('Network.setBlockedURLs', { urls });
}

async function prepareStorage(prefs, favs) {
  try {
    await cdp.send('Storage.clearDataForOrigin', { origin, storageTypes: 'local_storage' });
  } catch {
    await navigate(`${origin}/__blank`);
    await evalJs('localStorage.clear()');
  }
  const entries = [];
  const toRaw = (v) => (v === undefined ? undefined : (typeof v === 'string' ? v : JSON.stringify(v)));
  const p = toRaw(prefs);
  const f = toRaw(favs);
  if (p !== undefined) entries.push(['marxcloud.prefs.v1', p]);
  if (f !== undefined) entries.push(['marxcloud.favs.v1', f]);
  if (!entries.length) return;
  try {
    for (const [key, value] of entries) {
      await cdp.send('DOMStorage.setDOMStorageItem', {
        storageId: { securityOrigin: origin, isLocalStorage: true },
        key,
        value
      });
    }
  } catch {
    await navigate(`${origin}/__blank`);
    for (const [key, value] of entries) {
      await evalJs(`localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)})`);
    }
  }
}

/**
 * 打开一个场景:精确设置视口/媒体偏好/拦截 URL,清空并预置 localStorage,导航到目标 URL。
 * 每个场景独立调用,不依赖上一场景残留。
 */
async function openScenario({ url, prefs, favs, viewport = { width: 1440, height: 900 }, reduce = false, blocked = [] } = {}) {
  await setViewport(viewport.width, viewport.height);
  await setReducedMotion(reduce);
  await setBlocked(blocked);
  await prepareStorage(prefs, favs);
  resetEvents();
  await navigate(url);
}

async function waitAppReady({ timeout = 25000 } = {}) {
  await waitFor(
    `document.readyState === 'complete' && !!window.__dbg && !document.getElementById('loading')`,
    '应用启动完成(#loading 已移除且 __dbg 存在)',
    timeout
  );
}

async function waitCardVisible() {
  await waitFor(
    `(() => { const c = document.querySelector('#quote-card'); if (!c || !c.classList.contains('show')) return false; const cs = getComputedStyle(c); return cs.visibility === 'visible' && parseFloat(cs.opacity) > 0.9 && c.getBoundingClientRect().width > 0; })()`,
    '语录卡可见',
    8000
  );
}

async function waitHelpVisible() {
  await waitFor(
    `(() => { const h = document.querySelector('#kbd-help'); if (!h || !h.classList.contains('show') || !h.classList.contains('vis')) return false; return getComputedStyle(h).visibility === 'visible' && parseFloat(getComputedStyle(h).opacity) > 0.9; })()`,
    '观测指南可见',
    5000
  );
}

async function waitHelpClosed() {
  await waitFor(
    `(() => { const h = document.querySelector('#kbd-help'); if (!h) return true; if (h.classList.contains('show')) return false; const cs = getComputedStyle(h); return cs.display === 'none' || cs.visibility === 'hidden'; })()`,
    '观测指南关闭',
    5000
  );
}

async function waitObservatoryOpen() {
  await waitFor(
    `(() => { const o = document.querySelector('#observatory'); return !!o && o.classList.contains('open') && getComputedStyle(o).visibility === 'visible' && parseFloat(getComputedStyle(o).opacity) > 0.9; })()`,
    '观测台打开',
    5000
  );
}

async function waitObservatoryClosed() {
  await waitFor(
    `(() => { const o = document.querySelector('#observatory'); return !!o && !o.classList.contains('open') && o.getAttribute('aria-hidden') === 'true'; })()`,
    '观测台关闭',
    5000
  );
}

async function waitPortraitFade() {
  try {
    await waitFor(`!!window.__dbg && window.__dbg.cloud && window.__dbg.cloud.uniforms.uOpacity.value > 0.99`, '星尘淡入完成', 6000);
  } catch { /* 截图不因淡入未满而失败 */ }
}

async function screenshot(name) {
  mkdirSync(SHOT_DIR, { recursive: true });
  await sleep(150);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const file = join(SHOT_DIR, name);
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(`    SHOT  ${name}`);
  return file;
}

async function clickSelector(selector) {
  const ok = await evalJs(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
  if (!ok) throw new Error(`找不到可点击元素 ${selector}`);
}

const KEY_DEFS = {
  r: { key: 'r', code: 'KeyR', vk: 82, text: 'r' },
  Escape: { key: 'Escape', code: 'Escape', vk: 27 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  Tab: { key: 'Tab', code: 'Tab', vk: 9 }
};

async function pressKey(name) {
  const d = KEY_DEFS[name];
  if (!d) throw new Error(`未定义的按键 ${name}`);
  const base = { key: d.key, code: d.code, windowsVirtualKeyCode: d.vk, nativeVirtualKeyCode: d.vk };
  await cdp.send('Input.dispatchKeyEvent', { type: d.text ? 'keyDown' : 'rawKeyDown', ...base, ...(d.text ? { text: d.text } : {}) });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

// ---------- 数据预期(Node 侧由真实数据计算) ----------
const TOTAL = quotes.length;
const LAST_Q = TOTAL - 1;
const WORKS_COUNT = new Set(quotes.map((q) => q.w)).size;
const DOUBLE_QUOTE_IDX = quotes.findIndex((q) => q.t.includes('"'));
const HUNT_EXPECTED = searchQuotes(quotes, figures, '人民', { limit: 100 });
const MAIN_SRC = readFileSync(join(ROOT, 'src/main.js'), 'utf8');
const HTML_SRC = readFileSync(join(ROOT, 'index.html'), 'utf8');
const NEEDED_IDS = [...new Set([...MAIN_SRC.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]))];

// ---------- 断言与场景运行 ----------
let scenarioPasses = 0;
let scenarioFails = 0;
const results = [];

function check(cond, label, detail) {
  if (cond) {
    scenarioPasses++;
    console.log(`    PASS  ${label}`);
  } else {
    scenarioFails++;
    const extra = detail === undefined ? '' : `;实际=${JSON.stringify(detail)}`;
    console.log(`    FAIL  ${label}${extra}`);
  }
}

function checkClean({ includeLog = true } = {}) {
  check(events.exceptions.length === 0, '无 Runtime.exceptionThrown', events.exceptions);
  check(events.consoleErrors.length === 0, '无 console error', events.consoleErrors);
  if (includeLog) check(events.logErrors.length === 0, '无 Log error', events.logErrors);
}

async function runScenario(num, title, fn) {
  if (ONLY.size && !ONLY.has(num)) return;
  console.log(`\n=== 场景 ${num}:${title} ===`);
  scenarioPasses = 0;
  scenarioFails = 0;
  try {
    await fn();
  } catch (err) {
    scenarioFails++;
    console.log(`    FAIL  场景执行异常:${err && err.message ? err.message : err}`);
  }
  const ok = scenarioFails === 0;
  results.push({ num, title, ok, passes: scenarioPasses, fails: scenarioFails });
  console.log(`  -> 场景 ${num}:${ok ? 'PASS' : 'FAIL'}(${scenarioPasses} 通过,${scenarioFails} 失败)`);
}

const ONLY = new Set(
  (process.env.SMOKE_ONLY || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
);

// ---------- 场景定义 ----------
async function scenario1() {
  await openScenario({
    url: `${base}/?lite#q=118`,
    prefs: { introSeen: true }
  });
  await waitAppReady();
  check(await evalJs(`!document.getElementById('loading')`), '#loading 已移除');
  await waitCardVisible();
  check(await evalJs(`document.querySelector('#quote-card').classList.contains('show')`), '#quote-card.show 存在');
  check(await evalJs(`document.querySelector('.card-quote').textContent.includes('梨子')`), '.card-quote 含「梨子」');
  const idReport = await evalJs(`(() => {
    const ids = ${JSON.stringify(NEEDED_IDS)};
    // #loading 按 S5 设计在启动完成后 320ms 从 DOM 移除,静态 id 契约以 index.html 为准
    return { count: ids.length, missing: ids.filter((id) => id !== 'loading' && !document.getElementById(id)) };
  })()`);
  const htmlIds = new Set([...HTML_SRC.matchAll(/id="([a-z0-9-]+)"/g)].map((m) => m[1]));
  const missingStatic = NEEDED_IDS.filter((id) => !htmlIds.has(id));
  check(idReport.count === 19, 'main.js 引用 19 个 getElementById 目标', idReport.count);
  check(missingStatic.length === 0, '19 个 getElementById 目标均存在于 index.html 静态骨架', missingStatic);
  check(idReport.missing.length === 0, '运行时除已按设计移除的 #loading 外 18 个目标全部存在', idReport.missing);
  const q = await evalJs(`(() => { const s = window.__dbg.quality.getState(); return { mode: s.mode, locked: s.locked, visibleCount: s.visibleCount }; })()`);
  check(q.mode === 'low' && q.locked === true && q.visibleCount === 3600, '?lite 画质状态 {mode:low,locked:true,visibleCount:3600}', q);
  const digest = await evalJs(`typeof window.__dbg.sampleDigest === 'string' ? window.__dbg.sampleDigest : null`);
  check(typeof digest === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{8}){7}$/.test(digest), 'sampleDigest 为非空十六进制摘要', digest);
  await waitPortraitFade();
  await screenshot('1440-starmap-card.png');
  checkClean();
}

async function scenario2() {
  await openScenario({ url: `${base}/?lite`, prefs: { introSeen: true } });
  await waitAppReady();
  await clickSelector('.obs-toggle');
  await waitObservatoryOpen();
  const obs = await evalJs(`(() => {
    const o = document.querySelector('#observatory');
    return {
      open: o.classList.contains('open'),
      parentIsBody: o.parentElement === document.body,
      controls: ['#speed', '#btn-quality', '#btn-void', '#btn-about', '#btn-help'].every((s) => !!o.querySelector(s))
    };
  })()`);
  check(obs.open, '点击 .obs-toggle 后 #observatory 打开');
  check(obs.controls, '#observatory 含 #speed/#btn-quality/#btn-void/#btn-about/#btn-help');
  check(obs.parentIsBody, '#observatory 的 parentElement 是 document.body');
  await waitPortraitFade();
  await screenshot('1440-observatory.png');
  await pressKey('Escape');
  await waitObservatoryClosed();
  const afterEsc = await evalJs(`({
    open: document.querySelector('#observatory').classList.contains('open'),
    focusOnToggle: document.activeElement === document.querySelector('.obs-toggle')
  })`);
  check(!afterEsc.open, 'Esc 关闭观测台');
  check(afterEsc.focusOnToggle, 'Esc 关闭后焦点回到 .obs-toggle');
  // 从观测台打开帮助:先关观测台并展示帮助,截图后 Esc 关闭
  await clickSelector('.obs-toggle');
  await waitObservatoryOpen();
  await clickSelector('#btn-help');
  await waitHelpVisible();
  const helpInfo = await evalJs(`({
    obsClosed: !document.querySelector('#observatory').classList.contains('open'),
    visible: getComputedStyle(document.querySelector('#kbd-help')).visibility === 'visible'
  })`);
  check(helpInfo.obsClosed, '从观测台打开帮助前先关闭观测台');
  check(helpInfo.visible, '观测指南打开后可见');
  await screenshot('1440-help.png');
  await pressKey('Escape');
  await waitHelpClosed();
  check(await evalJs(`!document.querySelector('#kbd-help').classList.contains('show')`), 'Esc 关闭观测指南');
  checkClean();
}

async function scenario3() {
  await openScenario({ url: `${base}/?lite`, prefs: { introSeen: true } });
  await waitAppReady();
  const initial = await evalJs(`({
    open: document.body.classList.contains('panel-open'),
    inert: document.querySelector('#panel').inert,
    expanded: document.querySelector('#btn-panel').getAttribute('aria-expanded')
  })`);
  check(initial.open, '初始 body.panel-open 为真');
  check(initial.inert === false, '初始 #panel.inert === false');
  // 展开第一个分组供截图,再继续交互断言
  await clickSelector('.panel-group-head');
  await waitFor(`!!document.querySelector('.panel-group.open')`, '分组展开', 3000);
  await sleep(400);
  await waitPortraitFade();
  await screenshot('1440-panel.png');
  await clickSelector('#btn-panel');
  await waitFor(`!document.body.classList.contains('panel-open')`, '侧栏关闭', 3000);
  const closed = await evalJs(`({
    expanded: document.querySelector('#btn-panel').getAttribute('aria-expanded'),
    inert: document.querySelector('#panel').inert
  })`);
  check(closed.expanded === 'false', '点 #btn-panel 关闭后 aria-expanded="false"', closed.expanded);
  check(closed.inert === true, '关闭后 #panel.inert === true', closed.inert);
  await sleep(250);
  await clickSelector('.panel-spine');
  await waitFor(`document.body.classList.contains('panel-open') && document.querySelector('#panel').inert === false`, '书脊打开侧栏', 3000);
  const opened = await evalJs(`({
    inert: document.querySelector('#panel').inert,
    focusInside: document.querySelector('#panel').contains(document.activeElement),
    active: document.activeElement && (document.activeElement.className || document.activeElement.tagName)
  })`);
  check(opened.inert === false, '点 .panel-spine 打开后 #panel.inert === false');
  check(opened.focusInside, '书脊打开后焦点位于 #panel 内', opened.active);
  // 页签 ArrowRight
  await evalJs(`document.querySelector('.ptab.active').focus()`);
  await pressKey('ArrowRight');
  await waitFor(`document.querySelector('.ptab[data-tab="works"]').getAttribute('aria-selected') === 'true'`, '页签切到著作', 3000);
  const tabState = await evalJs(`({
    works: document.querySelector('.ptab[data-tab="works"]').getAttribute('aria-selected'),
    figures: document.querySelector('.ptab[data-tab="figures"]').getAttribute('aria-selected'),
    focusTab: document.activeElement === document.querySelector('.ptab[data-tab="works"]'),
    pane: !document.querySelector('#pane-works').hidden && document.querySelector('#pane-figures').hidden
  })`);
  check(tabState.works === 'true' && tabState.figures === 'false', '页签 ArrowRight 后 aria-selected 正确', tabState);
  check(tabState.focusTab, '页签切换后焦点留在新页签');
  check(tabState.pane, '页签切换后对应 tabpanel 显隐正确');
  // 回思想家页签并搜 zzzz
  await clickSelector('.ptab[data-tab="figures"]');
  await waitFor(`!document.querySelector('#pane-figures').hidden && !document.querySelector('.panel-search').hidden`, '回到思想家页签', 3000);
  await evalJs(`(() => { const el = document.querySelector('.panel-search'); el.focus(); el.select(); })()`);
  await cdp.send('Input.insertText', { text: 'zzzz' });
  await waitFor(`(() => { const e = document.querySelector('.fig-empty .empty'); return !!e && !e.closest('[hidden]') && getComputedStyle(e).display !== 'none'; })()`, '人物搜索空态出现', 4000);
  const emptyState = await evalJs(`({
    value: document.querySelector('.panel-search').value,
    title: document.querySelector('.fig-empty .empty-title')?.textContent || '',
    act: document.querySelector('.fig-empty .empty-act')?.textContent || ''
  })`);
  check(emptyState.value === 'zzzz' && emptyState.title.includes('没有找到'), '搜索 zzzz 出现 .empty', emptyState);
  check(emptyState.act.includes('清除搜索'), '空态按钮为「清除搜索」', emptyState.act);
  await clickSelector('.fig-empty .empty-act');
  await waitFor(`document.querySelector('.panel-search').value === '' && !document.querySelector('.fig-empty .empty')`, '清除搜索后 .empty 消失', 4000);
  const clearState = await evalJs(`({
    value: document.querySelector('.panel-search').value,
    emptyCount: document.querySelectorAll('.fig-empty .empty').length,
    hidden: document.querySelector('.fig-empty').hidden
  })`);
  check(clearState.emptyCount === 0 && clearState.hidden === true && clearState.value === '', '清除搜索后 .empty 消失且输入清空', clearState);
  checkClean();
}

async function scenario4() {
  await openScenario({ url: `${base}/?lite`, prefs: { introSeen: true } });
  await waitAppReady();
  check(await evalJs(`!document.querySelector('#quote-card').classList.contains('show')`), '初始语录卡未打开');
  await pressKey('r');
  await waitCardVisible();
  const opened = await evalJs(`({
    idx: window.__dbg.getCurQuote(),
    focusQuote: document.activeElement === document.querySelector('.card-quote'),
    hash: location.hash
  })`);
  check(Number.isInteger(opened.idx) && opened.idx >= 0, '按 R 打开卡片并记录 curQ', opened.idx);
  check(opened.focusQuote, '打开后 document.activeElement === .card-quote');
  check(opened.hash === `#q=${opened.idx}`, '打开后 hash 同步为 #q=curQ', opened.hash);
  const q1 = opened.idx;
  await pressKey('ArrowRight');
  await waitFor(`window.__dbg.getCurQuote() !== ${q1}`, 'ArrowRight 换句', 4000);
  const q2 = await evalJs(`window.__dbg.getCurQuote()`);
  const switched = await evalJs(`({ hash: location.hash, live: document.querySelector('.card-live').textContent, quote: document.querySelector('.card-quote').textContent })`);
  check(q2 !== q1 && switched.hash === `#q=${q2}`, 'ArrowRight 换句且 hash === #q=' + q2, { q1, q2, hash: switched.hash });
  check(quotes[q2] && quotes[q1] && quotes[q2].f === quotes[q1].f, 'ArrowRight 切到同人物下一条', { f1: quotes[q1]?.f, f2: quotes[q2]?.f });
  check(switched.quote === `“${quotes[q2].t}”`, '.card-quote 显示当前句原文');
  // 收藏
  await clickSelector('[data-act="fav"]');
  await waitFor(`document.querySelector('[data-act="fav"]').getAttribute('aria-pressed') === 'true'`, '收藏按钮 aria-pressed=true', 3000);
  const favState = await evalJs(`(() => {
    const btn = document.querySelector('[data-act="fav"]');
    let parsed = null;
    try { parsed = JSON.parse(localStorage.getItem('marxcloud.favs.v1')); } catch { parsed = null; }
    return { pressed: btn.getAttribute('aria-pressed'), parsed };
  })()`);
  check(favState.pressed === 'true', '点收藏后 aria-pressed="true"');
  check(Array.isArray(favState.parsed) && favState.parsed.includes(q2), 'localStorage favs 含当前下标', favState.parsed);
  // Esc 关闭
  await pressKey('Escape');
  await waitFor(`!document.querySelector('#quote-card').classList.contains('show')`, 'Esc 关闭卡片', 4000);
  const closed = await evalJs(`({
    hash: location.hash,
    activeIsBody: document.activeElement === document.body,
    insideCard: document.querySelector('#quote-card').contains(document.activeElement),
    inert: document.querySelector('#quote-card').inert
  })`);
  check(closed.hash === '', 'Esc 关闭后 location.hash === ""', closed.hash);
  check(closed.activeIsBody && !closed.insideCard, '关闭后焦点回到 document.body', closed);
  check(closed.inert === true, '关闭后 #quote-card.inert === true');
  // 手动 hash 切换
  const target = (q2 + 1) % TOTAL;
  await evalJs(`location.hash = '#q=${target}'`);
  await waitFor(`window.__dbg.getCurQuote() === ${target} && document.querySelector('#quote-card').classList.contains('show')`, 'hashchange 切到目标句', 5000);
  await waitCardVisible();
  const hashState = await evalJs(`({
    idx: window.__dbg.getCurQuote(),
    hash: location.hash,
    quote: document.querySelector('.card-quote').textContent,
    live: document.querySelector('.card-live').textContent
  })`);
  check(hashState.idx === target && hashState.hash === `#q=${target}`, 'hashchange 后卡片切换到该句且 hash 一致', hashState);
  check(hashState.quote === `“${quotes[target].t}”`, 'hash 切换后 .card-quote 内容与 quotes[target] 一致');
  // 重复相同 #q:不重复触发 show/播报
  const liveBefore = hashState.live;
  await evalJs(`window.dispatchEvent(new HashChangeEvent('hashchange'))`);
  await sleep(200);
  const dup = await evalJs(`({ idx: window.__dbg.getCurQuote(), live: document.querySelector('.card-live').textContent })`);
  check(dup.idx === target && dup.live === liveBefore, '相同 #q 的 hashchange 不重复触发(播报文本不变)', { before: liveBefore, after: dup.live });
  checkClean();
}

async function scenario5() {
  // 第一段:坏 favs / 坏 prefs 自愈,允许开场出现
  await openScenario({ url: `${base}/?lite`, prefs: '"abc"', favs: '{}' });
  await waitFor(`document.readyState === 'complete' && !!window.__dbg`, '坏数据下应用仍启动', 20000);
  await waitFor(`!document.getElementById('loading')`, '坏数据下 #loading 最终移除', 8000);
  const badState = await evalJs(`(() => {
    const intro = document.querySelector('#intro');
    let favsRaw = null;
    try { favsRaw = localStorage.getItem('marxcloud.favs.v1'); } catch { /* ignore */ }
    return { introShow: !!intro && intro.classList.contains('show'), favsRaw, loadingGone: !document.getElementById('loading') };
  })()`);
  check(badState.loadingGone, '坏 localStorage 下无异常正常启动(#loading 已移除)');
  check(badState.introShow, '坏 prefs 回默认后允许出现开场 #intro.show', badState.introShow);
  check(badState.favsRaw === '[]', '坏 favs="{}" 被清洗回写为 []', badState.favsRaw);
  await sleep(400);
  await screenshot('intro.png');
  checkClean();
  // 第二段:越界收藏下标清洗
  await openScenario({ url: `${base}/?lite`, prefs: { introSeen: true }, favs: '[999999,-1,3]' });
  await waitAppReady();
  const cleaned = await evalJs(`(() => {
    let parsed = null;
    try { parsed = JSON.parse(localStorage.getItem('marxcloud.favs.v1')); } catch { parsed = null; }
    return parsed;
  })()`);
  check(Array.isArray(cleaned) && cleaned.length === 1 && cleaned[0] === 3, 'favs [999999,-1,3] 启动后被清洗为 [3]', cleaned);
  check(await evalJs(`!JSON.stringify(localStorage.getItem('marxcloud.favs.v1')).includes('999999') && !JSON.stringify(localStorage.getItem('marxcloud.favs.v1')).includes('-1')`), '清洗后 localStorage 不含 999999/-1');
  checkClean();
  // 第三段:#q=999999 越界,夹到最后一句并 err Toast
  await openScenario({ url: `${base}/?lite#q=999999`, prefs: { introSeen: true } });
  await waitFor(`!!document.querySelector('#toast-alert .toast-item.err')`, '越界 err Toast 出现', 15000);
  await waitFor(`!!document.querySelector('#quote-card.show')`, '越界深链打开卡片', 8000);
  await waitCardVisible();
  const oob = await evalJs(`(() => {
    const toast = document.querySelector('#toast-alert .toast-item.err');
    return {
      idx: window.__dbg.getCurQuote(),
      hash: location.hash,
      toastText: toast ? toast.textContent : '',
      toastHostRole: document.querySelector('#toast-alert')?.getAttribute('role') || '',
      quote: document.querySelector('.card-quote').textContent
    };
  })()`);
  check(oob.idx === LAST_Q, '#q=999999 夹取到最后一句', { idx: oob.idx, last: LAST_Q });
  check(oob.hash === `#q=${LAST_Q}`, '越界后 hash 同步到最后一句', oob.hash);
  check(oob.toastHostRole === 'alert' && oob.toastText.includes('超出范围'), '#toast-alert .toast-item.err 存在且 role=alert', oob);
  check(oob.quote === `“${quotes[LAST_Q].t}”`, '越界打开最后一句原文');
  await waitAppReady();
  checkClean();
}

async function scenario6() {
  await openScenario({ url: `${base}/?lite`, prefs: { introSeen: true } });
  await waitAppReady();
  const clicked = await evalJs(`(() => {
    const a = document.querySelector('.panel-row-wrap[data-fig="mao"] .panel-row');
    const b = document.querySelector('.panel-row-wrap[data-fig="zhouenlai"] .panel-row');
    if (!a || !b) return { ok: false, a: !!a, b: !!b };
    const t0 = performance.now();
    a.click();
    b.click();
    return { ok: true, dt: performance.now() - t0 };
  })()`);
  check(clicked.ok, '找到并点选 mao 与 zhouenlai 行', clicked);
  check(clicked.dt < 50, '两次点选间隔 <50ms', clicked.dt);
  // 等采样与 1.6s 飞抵结束(条件轮询,上限 6s)
  await waitFor(
    `(() => {
      const d = window.__dbg;
      const theta = d.scene.getTheta();
      const slot = ((Math.round(theta / (Math.PI / 2)) % 4) + 4) % 4;
      const cap = document.querySelector('#figure-caption .cap-name');
      return d.planeFigs[slot] && d.planeFigs[slot].id === 'zhouenlai' && cap && cap.textContent === ${JSON.stringify(figureMap.zhouenlai.name)};
    })()`,
    '快速换装竞态后正对槽位与字幕为 zhouenlai',
    8000
  );
  const race = await evalJs(`(() => {
    const d = window.__dbg;
    const theta = d.scene.getTheta();
    const slot = ((Math.round(theta / (Math.PI / 2)) % 4) + 4) % 4;
    return {
      theta,
      slot,
      id: d.planeFigs[slot] && d.planeFigs[slot].id,
      ids: d.planeFigs.map((f) => f && f.id),
      cap: document.querySelector('#figure-caption .cap-name').textContent,
      capVisible: document.querySelector('#figure-caption').classList.contains('show')
    };
  })()`);
  check(race.id === 'zhouenlai', `正对槽位(${race.slot}) planeFigs.id === zhouenlai`, race.ids);
  check(race.cap === figureMap.zhouenlai.name, '字幕 .cap-name 为周恩来', race.cap);
  checkClean();
}

async function scenario7() {
  await openScenario({ url: `${base}/`, prefs: { introSeen: true } });
  await waitAppReady();
  const result = await evalJs(`(() => {
    const dbg = window.__dbg;
    const scene = dbg.scene;
    const geom = dbg.cloud.points.geometry;
    const canvas = document.getElementById('scene');
    const totalCount = dbg.cloud.count;
    function scanHits(maxHits) {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const step = 18;
      const maxR = 28;
      const hits = [];
      const seen = new Set();
      for (let r = 0; r <= maxR && hits.length < maxHits; r++) {
        for (let j = -r; j <= r && hits.length < maxHits; j++) {
          for (let i = -r; i <= r && hits.length < maxHits; i++) {
            if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
            const x = cx + i * step;
            const y = cy + j * step;
            if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) continue;
            const idx = scene.pickStar(x, y, 18, 2);
            if (idx >= 0 && !seen.has(idx)) {
              seen.add(idx);
              hits.push({ x, y, idx });
            }
          }
        }
      }
      return hits;
    }
    const t0 = performance.now();
    geom.setDrawRange(0, totalCount);
    const fullRange = geom.drawRange.count;
    const hits = scanHits(5);
    const tFull = performance.now() - t0;
    const hitsUnderRange = hits.every((h) => h.idx >= 0 && h.idx < fullRange);
    const pairs = hits.map((h) => ({
      idx: h.idx,
      qIdx: dbg.quoteIdxByParticle[h.idx],
      figIdx: dbg.figIndexByParticle[h.idx]
    }));
    // drawRange 归零:先前 5 个点全部返回 -1
    geom.setDrawRange(0, 0);
    const zeroResults = hits.map((h) => scene.pickStar(h.x, h.y, 18, 2));
    // 恢复全量:返回下标与最初完全一致
    geom.setDrawRange(0, totalCount);
    const restored = hits.map((h) => scene.pickStar(h.x, h.y, 18, 2));
    // 低档 visibleCount:扫描到的下标全部 < visibleCount
    const beforeMode = dbg.quality.getState().mode;
    const switched = dbg.quality.setMode('low');
    const lowState = dbg.quality.getState();
    const lowCount = lowState.visibleCount;
    geom.setDrawRange(0, lowCount);
    const t1 = performance.now();
    const lowHits = scanHits(5);
    const tLow = performance.now() - t1;
    const lowAllUnder = lowHits.every((h) => h.idx >= 0 && h.idx < lowCount);
    // 恢复状态
    if (!lowState.locked) dbg.quality.setMode(beforeMode);
    geom.setDrawRange(0, dbg.quality.getState().visibleCount);
    return {
      totalCount, fullRange, hitCount: hits.length, hitsUnderRange, pairs,
      zeroResults, restored, restoredSame: restored.length === hits.length && restored.every((v, k) => v === hits[k].idx),
      switched, lowCount, lowHitCount: lowHits.length, lowAllUnder, beforeMode, tFull, tLow
    };
  })()`);
  check(result.hitCount >= 5, '全量网格扫描收集到 5 个命中点', result);
  check(result.fullRange === result.totalCount, '全量 drawRange 等于粒子总数', { fullRange: result.fullRange, count: result.totalCount });
  check(result.hitsUnderRange, '每个返回下标 < drawRange.count', result.pairs);
  const pairOk = result.pairs.length >= 5 && result.pairs.every((p) =>
    Number.isInteger(p.qIdx) && p.qIdx >= 0 && p.qIdx < quotes.length
    && Number.isInteger(p.figIdx) && p.figIdx >= 0 && p.figIdx < figures.length
    && quotes[p.qIdx].f === figures[p.figIdx].id
  );
  check(pairOk, '粒子下标配对成立:quotes[quoteIdxByParticle[idx]].f === figures[figIndexByParticle[idx]].id', result.pairs.map((p) => ({ ...p, qf: quotes[p.qIdx]?.f, fid: figures[p.figIdx]?.id })));
  check(result.zeroResults.length === 5 && result.zeroResults.every((v) => v === -1), 'drawRange 归零后 5 个点全部返回 -1', result.zeroResults);
  check(result.restoredSame, '恢复全量后 5 个点返回下标与最初一致', result.restored);
  check(result.switched && result.lowCount < result.totalCount, '低档 visibleCount 小于粒子总数', { lowCount: result.lowCount, total: result.totalCount });
  check(result.lowHitCount >= 5 && result.lowAllUnder, '低档网格扫描到的下标全部 < visibleCount', { lowHitCount: result.lowHitCount, lowCount: result.lowCount });
  console.log(`    INFO  场景 7 扫描耗时:全量 ${result.tFull.toFixed(1)}ms,低档 ${result.tLow.toFixed(1)}ms,粒子 ${result.totalCount},低档 ${result.lowCount}`);
  checkClean();
}

async function scenario8() {
  await openScenario({ url: `${base}/?lite`, prefs: { introSeen: true }, viewport: { width: 390, height: 844 } });
  await waitAppReady();
  const layout = await evalJs(`(() => {
    const brand = document.querySelector('#brand').getBoundingClientRect();
    const toolbar = document.querySelector('#toolbar').getBoundingClientRect();
    const intersects = !(brand.right <= toolbar.left || toolbar.right <= brand.left || brand.bottom <= toolbar.top || toolbar.bottom <= brand.top);
    const controls = [...document.querySelectorAll('#toolbar button')].filter((b) => {
      const cs = getComputedStyle(b);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }).map((b) => {
      const r = b.getBoundingClientRect();
      return { id: b.id || b.className, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
    });
    return {
      innerWidth, innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      intersects,
      brand: { l: brand.left, r: brand.right, t: brand.top, b: brand.bottom },
      toolbar: { l: toolbar.left, r: toolbar.right, t: toolbar.top, b: toolbar.bottom },
      controls
    };
  })()`);
  check(layout.innerWidth === 390 && layout.innerHeight === 844, '视口精确为 390×844', { w: layout.innerWidth, h: layout.innerHeight });
  check(layout.scrollWidth <= layout.innerWidth + 1, '无横向滚动(scrollWidth <= innerWidth+1)', { scrollWidth: layout.scrollWidth, innerWidth: layout.innerWidth });
  check(!layout.intersects, '#brand 与 #toolbar 矩形不相交', { brand: layout.brand, toolbar: layout.toolbar });
  check(layout.controls.length >= 4 && layout.controls.every((c) => c.w >= 43.5 && c.h >= 43.5), '顶栏可见控件 rect 均 ≥44×44', layout.controls);
  // 打开侧栏抽屉
  await clickSelector('#btn-panel');
  await waitFor(`document.body.classList.contains('panel-open') && getComputedStyle(document.querySelector('#panel')).visibility === 'visible'`, '390 抽屉打开', 4000);
  await sleep(450);
  const drawer = await evalJs(`(() => {
    const panel = document.querySelector('#panel');
    const pr = panel.getBoundingClientRect();
    const close = panel.querySelector('.panel-close');
    const cr = close ? close.getBoundingClientRect() : null;
    const searchFont = getComputedStyle(panel.querySelector('.panel-search')).fontSize;
    return {
      height: pr.height, bottom: pr.bottom, innerHeight,
      maxAllowed: innerHeight * 0.62 + 2,
      closeRect: cr ? { w: cr.width, h: cr.height, visible: close.getClientRects().length > 0 } : null,
      searchFont
    };
  })()`);
  check(drawer.height <= drawer.maxAllowed, '#panel 为底部抽屉(高度 ≤ 62dvh+2)', drawer);
  check(drawer.closeRect && drawer.closeRect.visible && drawer.closeRect.w >= 43.5 && drawer.closeRect.h >= 43.5, '.panel-close 可见且 rect ≥44×44', drawer.closeRect);
  check(drawer.searchFont === '16px', '搜索框 computed fontSize === 16px', drawer.searchFont);
  await waitPortraitFade();
  await screenshot('390-drawer.png');
  // 按 R 打开卡片
  await pressKey('r');
  await waitCardVisible();
  await sleep(350);
  const card = await evalJs(`(() => {
    const c = document.querySelector('#quote-card');
    const r = c.getBoundingClientRect();
    return {
      left: r.left, right: r.right, top: r.top, bottom: r.bottom,
      width: r.width, height: r.height, innerWidth, innerHeight,
      maxAllowed: innerHeight * 0.62 + 2,
      scrollWidth: document.documentElement.scrollWidth
    };
  })()`);
  check(card.left >= -1 && card.right <= card.innerWidth + 1 && card.top >= -1 && card.bottom <= card.innerHeight + 1, '390 语录卡 rect 在视口内', card);
  check(card.height <= card.maxAllowed, '390 语录卡高度 ≤ 62dvh+2', card);
  check(card.scrollWidth <= card.innerWidth + 1, '390 打开卡片后仍无横向滚动', card);
  await screenshot('390-card.png');
  // 同时打开观测台:elementFromPoint 落在 #observatory 内
  await clickSelector('.obs-toggle');
  await waitObservatoryOpen();
  await sleep(300);
  const stacking = await evalJs(`(() => {
    const o = document.querySelector('#observatory');
    const r = o.getBoundingClientRect();
    const x = r.left + r.width * 0.5;
    const y = r.top + r.height * 0.5;
    const hit = document.elementFromPoint(x, y);
    return {
      rect: { l: r.left, t: r.top, w: r.width, h: r.height },
      inside: !!hit && (hit === o || o.contains(hit)),
      hit: hit ? (hit.id || hit.className || hit.tagName) : null,
      z: getComputedStyle(o).zIndex
    };
  })()`);
  check(stacking.inside, '同时打开观测台后 elementFromPoint 落在 #observatory 内', stacking);
  checkClean();
}

async function scenario9() {
  await openScenario({ url: `${base}/?lite`, prefs: { introSeen: true }, viewport: { width: 1000, height: 700 } });
  // 1000×700 窄桌面:工具栏图标化,观测台内速度/画质仍可达
  await waitAppReady();
  const btnText = await evalJs(`(() => {
    const els = [...document.querySelectorAll('#toolbar .btn-t')];
    return els.map((el) => ({ text: el.textContent, display: getComputedStyle(el).display, width: el.getBoundingClientRect().width }));
  })()`);
  check(btnText.length > 0 && btnText.every((b) => b.display === 'none' || b.width === 0), '1000×700 工具栏 .btn-t 不可见', btnText);
  await clickSelector('.obs-toggle');
  await waitObservatoryOpen();
  const speed = await evalJs(`(() => {
    const el = document.querySelector('#speed');
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return { display: cs.display, visibility: cs.visibility, width: r.width, height: r.height };
  })()`);
  check(speed.display !== 'none' && speed.visibility === 'visible' && speed.width > 0, '1000×700 观测台内 #speed 可见且 rect.width > 0', speed);
  await waitPortraitFade();
  await screenshot('1000-observatory.png');
  // 720 截图补充
  await openScenario({ url: `${base}/?lite`, prefs: { introSeen: true }, viewport: { width: 720, height: 600 } });
  await waitAppReady();
  await waitPortraitFade();
  await screenshot('720-starmap.png');
  checkClean();
}

async function scenario10() {
  await openScenario({ url: `${base}/?lite`, prefs: { introSeen: true }, reduce: true });
  await waitAppReady();
  const reduced = await evalJs(`window.__dbg.scene.prefersReducedMotion()`);
  check(reduced === true, 'prefers-reduced-motion 下 prefersReducedMotion() === true', reduced);
  const before = await evalJs(`(() => {
    const s = window.__dbg.scene;
    const theta = s.getTheta();
    s.armAuto();
    const r = s.renderer;
    return { theta };
  })()`);
  await sleep(1500);
  const afterReduce = await evalJs(`(() => {
    const s = window.__dbg.scene;
    const st = s.getAutoState();
    const theta = s.getTheta();
    const firstBtn = document.querySelector('#toolbar button');
    const raw = getComputedStyle(firstBtn).transitionDuration;
    const first = raw.split(',')[0].trim();
    const val = first.endsWith('ms') ? parseFloat(first) / 1000 : parseFloat(first);
    return { st, theta, raw, val };
  })()`);
  check(afterReduce.st.autoT === 0 && afterReduce.st.traveling === false, '减动下 armAuto 1.5s 后 autoT===0 且 traveling===false', afterReduce.st);
  check(Math.abs(afterReduce.theta - before.theta) < 1e-9, '减动下 armAuto 1.5s 前后 theta 不变', { before: before.theta, after: afterReduce.theta });
  check(Number.isFinite(afterReduce.val) && afterReduce.val <= 0.001, '减动下 #toolbar button transitionDuration 数值 ≤ 0.001s', afterReduce.raw);
  checkClean();
  // 对照:无减动
  await openScenario({ url: `${base}/?lite`, prefs: { introSeen: true }, reduce: false });
  await waitAppReady();
  const normal = await evalJs(`(() => {
    const s = window.__dbg.scene;
    s.armAuto();
    return { reduced: s.prefersReducedMotion() };
  })()`);
  check(normal.reduced === false, '对照场景 prefersReducedMotion() === false');
  await sleep(1500);
  const afterNormal = await evalJs(`window.__dbg.scene.getAutoState()`);
  check(afterNormal.autoT > 0, '对照场景 armAuto 1.5s 后 autoT > 0', afterNormal);
  checkClean();
}

async function scenario11() {
  await openScenario({
    url: `${base}/?lite`,
    prefs: { introSeen: true },
    blocked: ['*marx-mask.png*']
  });
  await waitFor(`!!document.querySelector('.boot-error')`, '启动失败页 .boot-error 出现', 15000);
  const err = await evalJs(`(() => {
    const box = document.querySelector('.boot-error');
    const loading = document.getElementById('loading');
    return {
      parentIsBody: box.parentElement === document.body,
      role: box.getAttribute('role'),
      text: box.textContent,
      btnCount: box.querySelectorAll('.boot-error-btn').length,
      loadingAriaHidden: loading ? loading.getAttribute('aria-hidden') : null,
      loadingAriaBusy: loading ? loading.getAttribute('aria-busy') : null,
      loadingDone: loading ? loading.classList.contains('done') : null
    };
  })()`);
  check(err.parentIsBody, '.boot-error 的 parentElement === document.body');
  check(err.role === 'alert', '.boot-error role === alert', err.role);
  check(err.text.includes('重试') && err.text.includes('查看帮助'), '.boot-error 含「重试」「查看帮助」', err.text.slice(0, 120));
  check(err.loadingAriaHidden === 'true' && err.loadingAriaBusy === 'false', '#loading aria-hidden=true 且 aria-busy=false', { h: err.loadingAriaHidden, b: err.loadingAriaBusy });
  await sleep(250);
  await screenshot('boot-error.png');
  // 点查看帮助
  await evalJs(`(() => { const b = [...document.querySelectorAll('.boot-error-btn')].find((x) => x.textContent.includes('查看帮助')); b.click(); })()`);
  await waitHelpVisible();
  await sleep(300);
  const helpOver = await evalJs(`(() => {
    const h = document.querySelector('#kbd-help');
    const card = h.querySelector('.kb-card');
    const r = card.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const cs = getComputedStyle(h);
    return {
      show: h.classList.contains('show'), vis: h.classList.contains('vis'),
      visibility: cs.visibility, z: cs.zIndex,
      bodyClass: document.body.classList.contains('help-over-error'),
      cardHit: !!hit && (hit === card || card.contains(hit)),
      hit: hit ? (hit.className || hit.tagName) : null
    };
  })()`);
  check(helpOver.show && helpOver.vis && helpOver.visibility === 'visible', '查看帮助后 #kbd-help .show/.vis 且 visibility === visible', helpOver);
  check(helpOver.bodyClass, '错误页上打开帮助时 body.help-over-error 存在');
  check(helpOver.cardHit, 'elementFromPoint(帮助卡片中心) 位于 .kb-card 内(z 80 高于错误页 72)', helpOver);
  // Esc 关闭帮助
  await pressKey('Escape');
  await waitHelpClosed();
  const afterEsc = await evalJs(`({
    errorStill: !!document.querySelector('.boot-error'),
    helpShow: document.querySelector('#kbd-help').classList.contains('show'),
    helpDisplay: getComputedStyle(document.querySelector('#kbd-help')).display,
    bodyClass: document.body.classList.contains('help-over-error')
  })`);
  check(afterEsc.errorStill, 'Esc 关闭帮助后错误页仍在');
  check(!afterEsc.helpShow && afterEsc.helpDisplay === 'none', 'Esc 关闭后帮助不可见', afterEsc);
  check(!afterEsc.bodyClass, '关闭帮助后 body.help-over-error 移除');
  // 再打开帮助并用 .kb-close 关闭(实际实现为 .kb-close,方案旧名 #btn-kb-close)
  await evalJs(`(() => { const b = [...document.querySelectorAll('.boot-error-btn')].find((x) => x.textContent.includes('查看帮助')); b.click(); })()`);
  await waitHelpVisible();
  await clickSelector('#kbd-help .kb-close');
  await waitHelpClosed();
  check(await evalJs(`!!document.querySelector('.boot-error') && !document.querySelector('#kbd-help').classList.contains('show')`), '点击 .kb-close 关闭帮助且错误页仍在');
  // 解除拦截后恢复正常
  await setBlocked([]);
  resetEvents();
  await navigate(`${base}/?lite`);
  await waitAppReady();
  const recovered = await evalJs(`({
    error: !!document.querySelector('.boot-error'),
    loading: !!document.getElementById('loading'),
    dbg: !!window.__dbg
  })`);
  check(!recovered.error && !recovered.loading && recovered.dbg, '解除拦截重载后恢复正常(.boot-error 不存在)', recovered);
  checkClean();
}

async function scenario12() {
  await openScenario({ url: `${base}/`, prefs: { introSeen: true } });
  await waitAppReady();
  await clickSelector('.obs-toggle');
  await waitObservatoryOpen();
  await clickSelector('#btn-quality [data-quality="high"]');
  await waitFor(`window.__dbg.quality.getState().mode === 'high'`, '画质切到 high', 3000);
  await clickSelector('#btn-void');
  await evalJs(`(() => { const el = document.querySelector('#speed'); el.value = '1.8'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await waitFor(`document.querySelector('.sp-val') && document.querySelector('.sp-val').textContent === '1.8×'`, '速度滑杆更新 1.8×', 3000);
  const beforeReload = await evalJs(`(() => {
    let p = null;
    try { p = JSON.parse(localStorage.getItem('marxcloud.prefs.v1')); } catch { p = null; }
    return {
      mode: window.__dbg.quality.getState().mode,
      voidChecked: document.querySelector('#btn-void').getAttribute('aria-checked'),
      speed: document.querySelector('#speed').value,
      prefs: p
    };
  })()`);
  check(beforeReload.mode === 'high', '切换后画质 mode === high', beforeReload.mode);
  check(beforeReload.voidChecked === 'false', '拾句 switch 切为 aria-checked="false"', beforeReload.voidChecked);
  check(beforeReload.speed === '1.8', '速度滑杆值为 1.8', beforeReload.speed);
  await waitFor(`!!window.__dbg.cloud.uniforms`, '云 uniform 就绪', 4000);
  // 重载同一 URL(保留 storage)
  resetEvents();
  await cdp.send('Page.reload', { ignoreCache: true });
  await waitFor(`document.readyState === 'complete' && !!window.__dbg && !document.getElementById('loading')`, '重载后启动完成', 25000);
  const afterReload = await evalJs(`(() => {
    let p = null;
    try { p = JSON.parse(localStorage.getItem('marxcloud.prefs.v1')); } catch { p = null; }
    return {
      mode: window.__dbg.quality.getState().mode,
      visibleCount: window.__dbg.quality.getState().visibleCount,
      count: window.__dbg.cloud.count,
      voidChecked: document.querySelector('#btn-void').getAttribute('aria-checked'),
      voidText: document.querySelector('#btn-void .void-state').textContent,
      speed: document.querySelector('#speed').value,
      spVal: document.querySelector('.sp-val').textContent,
      prefs: p
    };
  })()`);
  check(afterReload.mode === 'high', '重载后画质保持 high', afterReload.mode);
  check(afterReload.visibleCount === afterReload.count, '重载后 high 档 visibleCount === 粒子总数', afterReload);
  check(afterReload.voidChecked === 'false' && afterReload.voidText === '关', '重载后拾句开关保持关', afterReload);
  check(afterReload.speed === '1.8' && afterReload.spVal === '1.8×', '重载后速度保持 1.8×', { value: afterReload.speed, text: afterReload.spVal });
  // 著作页签
  await clickSelector('.ptab[data-tab="works"]');
  await waitFor(`!document.querySelector('#pane-works').hidden && !document.querySelector('.works-foot').hidden && document.querySelector('.works-foot').textContent.includes('部')`, '著作页签渲染', 4000);
  const works = await evalJs(`document.querySelector('.works-foot').textContent`);
  check(works.includes(`共 ${WORKS_COUNT} 部`), `著作页签 .works-foot 含「共 ${WORKS_COUNT} 部」`, works);
  // 寻句页签
  await clickSelector('.ptab[data-tab="hunt"]');
  await waitFor(`!document.querySelector('#pane-hunt').hidden`, '寻句页签显示', 3000);
  await evalJs(`(() => { const el = document.querySelector('.panel-hsearch'); el.value = '人民'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await waitFor(`!!document.querySelector('.hunt-list .hunt-count')`, '寻句结果出现', 4000);
  const hunt = await evalJs(`(() => {
    const countEl = document.querySelector('.hunt-count');
    const rows = document.querySelectorAll('.hunt-list .hunt-row').length;
    const text = countEl ? countEl.textContent : '';
    const m = /命中\\s*(\\d+)\\s*句.*显示前\\s*(\\d+)/.exec(text);
    return { text, rows, total: m ? Number(m[1]) : -1, shown: m ? Number(m[2]) : -1 };
  })()`);
  check(hunt.text.includes('命中') && hunt.total === HUNT_EXPECTED.total && hunt.total > hunt.shown, '寻句搜「人民」.hunt-count 含「命中」且总数大于显示条数', { text: hunt.text, expected: HUNT_EXPECTED.total });
  check(hunt.shown === hunt.rows && hunt.rows > 0, '.hunt-count 显示条数与实际行数一致', { shown: hunt.shown, rows: hunt.rows });
  // 含半角双引号语录的 #q 深链
  await evalJs(`location.hash = '#q=${DOUBLE_QUOTE_IDX}'`);
  await waitFor(`window.__dbg.getCurQuote() === ${DOUBLE_QUOTE_IDX} && !!document.querySelector('#quote-card.show')`, '深链打开含半角双引号语录', 5000);
  await waitCardVisible();
  const quoted = await evalJs(`document.querySelector('.card-quote').textContent`);
  const expectedQuote = `“${quotes[DOUBLE_QUOTE_IDX].t}”`;
  check(quoted === expectedQuote, `.card-quote 等于“${quotes[DOUBLE_QUOTE_IDX].t.slice(0, 12)}…”含半角双引号完整原文`, { actual: quoted.slice(0, 80), expected: expectedQuote.slice(0, 80) });
  check(quotes[DOUBLE_QUOTE_IDX].t.includes('"') && quoted.includes('"'), '含半角双引号语录文本含 ASCII 双引号');
  checkClean();
}

// ---------- 主流程 ----------
let server = null;
let child = null;
let profileDir = null;
let stderrTail = '';

async function cleanup() {
  if (cdp) {
    try { await Promise.race([cdp.send('Browser.close'), sleep(800)]); } catch { /* ignore */ }
    cdp.close();
    cdp = null;
  }
  if (child) {
    try { child.kill(); } catch { /* ignore */ }
    await sleep(300);
    try { if (child.exitCode === null) child.kill('SIGKILL'); } catch { /* ignore */ }
    child = null;
  }
  if (server) {
    try { server.closeAllConnections?.(); } catch { /* ignore */ }
    try { server.close(); } catch { /* ignore */ }
    server = null;
  }
  if (profileDir) {
    try { rmSync(profileDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 }); } catch { /* ignore */ }
    profileDir = null;
  }
}

async function main() {
  if (!existsSync(join(DIST, 'index.html'))) {
    console.error('未找到 dist/index.html;请先运行 npm run build 生成构建产物。');
    return 2;
  }
  const browserPath = findBrowser();
  if (!browserPath) {
    console.error('未找到本机 Chrome / Edge;请安装 Chrome 或 Edge,或用 CHROME_PATH 指定浏览器可执行文件路径。');
    return 2;
  }
  console.log(`smoke-preview: Node ${process.version}, 浏览器 ${browserPath}`);
  server = await startStaticServer();
  const httpPort = server.address().port;
  origin = `http://127.0.0.1:${httpPort}`;
  base = origin;
  const debugPort = await getFreePort();
  profileDir = mkdtempSync(join(tmpdir(), 'marx-smoke-'));
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    `--remote-debugging-port=${debugPort}`,
    '--remote-allow-origins=*',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--mute-audio',
    '--window-size=1440,900',
    'about:blank'
  ];
  child = spawn(browserPath, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  child.stderr.on('data', (chunk) => {
    stderrTail = (stderrTail + chunk.toString()).slice(-4000);
  });
  let wsUrl = null;
  const start = Date.now();
  while (Date.now() - start < 20000) {
    if (child.exitCode !== null) throw new Error('浏览器提前退出:' + stderrTail.slice(-800));
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page') || list[0];
        if (page && page.webSocketDebuggerUrl) {
          wsUrl = page.webSocketDebuggerUrl;
          mainTargetId = page.id;
          break;
        }
      }
    } catch { /* 轮询重试 */ }
    await sleep(150);
  }
  if (!wsUrl) throw new Error('等待 DevTools 页面目标超时');
  cdp = await CDP.connect(wsUrl);
  cdp.on('Runtime.exceptionThrown', (p) => {
    const d = p.exceptionDetails || {};
    events.exceptions.push((d.exception && d.exception.description) || d.text || 'exception');
  });
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type !== 'error') return;
    const text = (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || a.type))).join(' ');
    events.consoleErrors.push(text);
  });
  cdp.on('Log.entryAdded', (p) => {
    const e = p.entry || {};
    if (e.level === 'error') events.logErrors.push(`${e.source || ''}:${e.text || ''}${e.url ? ' ' + e.url : ''}`.trim());
  });
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('DOMStorage.enable');

  const scenarios = [
    [1, '1440 深链与启动基线', scenario1],
    [2, '观测台', scenario2],
    [3, '侧栏与空态', scenario3],
    [4, '语录卡 / 收藏 / hash / focus', scenario4],
    [5, '坏 localStorage 自愈与越界 Toast', scenario5],
    [6, '快速换装竞态', scenario6],
    [7, '拾取上限与配对', scenario7],
    [8, '390×844 移动布局', scenario8],
    [9, '1000×700 与 720 响应式', scenario9],
    [10, '减少动态偏好', scenario10],
    [11, '启动失败页与帮助层叠', scenario11],
    [12, '持久化 / 著作总数 / 寻句总数 / 含引号语录', scenario12]
  ];
  for (const [num, title, fn] of scenarios) {
    await runScenario(num, title, fn);
  }

  const failed = results.filter((r) => !r.ok);
  const passCount = results.filter((r) => r.ok).length;
  console.log('\n========== 冒烟汇总 ==========');
  for (const r of results) {
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  场景 ${r.num} ${r.title} (${r.passes}/${r.passes + r.fails})`);
  }
  console.log(`共 ${results.length} 个场景:${passCount} PASS,${failed.length} FAIL`);
  console.log(`截图目录:${SHOT_DIR}`);
  return failed.length ? 1 : 0;
}

let code = 1;
try {
  code = await main();
} catch (err) {
  console.error('smoke-preview 运行失败:', err && err.stack ? err.stack : err);
  code = 1;
} finally {
  await cleanup();
}
process.exit(code);
