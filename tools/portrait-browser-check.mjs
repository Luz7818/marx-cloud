#!/usr/bin/env node
/**
 * 肖像浏览器遍历验收脚本(零依赖):Node >= 22 内置 fetch / WebSocket + 本机 Chrome / Edge + CDP。
 * 服务 dist/ 静态产物,在 headless Chrome(SwiftShader)里:
 *   1. 清理并预置 localStorage(introSeen=true)后打开页面,核对启动完成与四块旗舰掩膜初始请求。
 *   2. 遍历侧栏思想家页签 91 位人物,逐一滚动触发懒加载并核对 img.ava 加载成功且未回退 .ava-mono。
 *   3. 逐一触发 91 位人物点亮/换装,核对掩膜请求 200、星尘肖像采样成功(planeFigs 安装)、无失败 Toast / 行内错误。
 *   4. 截图 1440 / 390 / 占位人物 / 代表人物到 .zcode/acceptance/,检查横向溢出与头像可见性。
 * 只读 src/ 与 dist/,不修改业务源码。运行:node tools/portrait-browser-check.mjs
 * 缺环境(Node < 22 / 未构建 / 找不到浏览器)时打印说明并退出 2。
 */
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';
import { figures, figureMap } from '../src/data/figures.js';
import { portraits } from '../src/data/portraits.js';

const { PNG } = pngjs;

const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor < 22 || typeof fetch !== 'function' || typeof WebSocket !== 'function') {
  console.error(`portrait-browser-check 需要 Node >= 22(内置 fetch 与 WebSocket),当前为 ${process.version};请升级 Node 后重试。`);
  process.exit(2);
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SHOT_DIR = join(ROOT, '.zcode', 'acceptance');
const FLAGSHIPS = ['marx', 'engels', 'lenin', 'luxemburg'];
const PLACEHOLDER_IDS = ['winstanley', 'dezamy', 'jiangzhujun', 'liuhulan'];
const REPS = ['marx', 'engels', 'lenin', 'luxemburg', 'moore', 'mao', 'zhouenlai', 'dengxiaoping'];
const EXPECTED_TOTAL = 91;

let origin = '';
let base = '';
let cdp = null;
let currentPhase = 'init';

const events = { exceptions: [], consoleErrors: [], logErrors: [] };
const network = { requests: new Map(), responses: [], failures: [] };

const failures = [];
const screenshots = [];
let avatarsLoaded = 0;
let masksOk = 0;

function addFailure(id, kind, severity, problem, evidence) {
  failures.push({
    id: String(id || 'all'),
    kind: String(kind || '浏览器'),
    severity,
    problem: String(problem || ''),
    evidence: String(evidence === undefined ? '' : (typeof evidence === 'string' ? evidence : JSON.stringify(evidence))).slice(0, 900)
  });
  console.log(`  FAIL  [${kind}] ${id}: ${problem}${evidence === undefined ? '' : ' | ' + (typeof evidence === 'string' ? evidence : JSON.stringify(evidence)).slice(0, 300)}`);
}

function relShot(file) {
  return relative(ROOT, file).split(sep).join('/');
}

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
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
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
        try { fn(msg.params || {}); } catch { /* 事件回调异常不影响主流程 */ }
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
    await sleep(80);
  }
  throw new Error(`等待超时(${timeout}ms):${label};最后值=${JSON.stringify(last)}`);
}

async function navigate(url) {
  await cdp.send('Page.navigate', { url: 'about:blank' });
  await waitFor(`document.readyState === 'complete' && location.href === 'about:blank'`, '导航到 about:blank', 8000);
  await cdp.send('Page.navigate', { url });
  const target = new URL(url);
  const checkUrl = `location.origin + location.pathname + location.search === ${JSON.stringify(target.origin + target.pathname + target.search)}`;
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

async function prepareStorage(prefs, favs) {
  try {
    await cdp.send('Storage.clearDataForOrigin', { origin, storageTypes: 'local_storage' });
  } catch {
    await navigate(`${origin}/__blank`);
    await evalJs('localStorage.clear()');
  }
  const entries = [];
  if (prefs !== undefined) entries.push(['marxcloud.prefs.v1', typeof prefs === 'string' ? prefs : JSON.stringify(prefs)]);
  if (favs !== undefined) entries.push(['marxcloud.favs.v1', typeof favs === 'string' ? favs : JSON.stringify(favs)]);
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

async function waitAppReady(timeout = 35000) {
  await waitFor(
    `document.readyState === 'complete' && !!window.__dbg && !document.getElementById('loading')`,
    '应用启动完成(#loading 已移除且 __dbg 存在)',
    timeout
  );
}

async function waitPortraitFade(timeout = 8000) {
  try {
    await waitFor(`!!window.__dbg && window.__dbg.cloud && window.__dbg.cloud.uniforms.uOpacity.value > 0.99`, '星尘淡入完成', timeout);
  } catch { /* 截图不因淡入未满而中断 */ }
}

async function capture(name) {
  mkdirSync(SHOT_DIR, { recursive: true });
  await sleep(140);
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

function pathWithQuery(u) {
  try {
    const x = new URL(u);
    return x.pathname + x.search;
  } catch {
    return String(u || '');
  }
}

function responsesFor(phase, pwq) {
  return network.responses.filter((r) => r.phase === phase && pathWithQuery(r.url) === pwq);
}

function lastResponseFor(phase, pwq) {
  const list = responsesFor(phase, pwq);
  return list.length ? list[list.length - 1] : null;
}

function failuresFor(phase, pwq) {
  return network.failures.filter((f) => f.phase === phase && pathWithQuery(f.url) === pwq);
}

function expectedMaskPwq(id) {
  const p = portraits[id];
  if (!p || !p.mask) return null;
  return `/${p.mask}${p.v ? `?v=${p.v}` : ''}`;
}

function expectedAvaPath(id) {
  const p = portraits[id];
  if (!p || !p.ava) return null;
  return `/${p.ava}`;
}

// ---------- 清单与构建产物核对(Node 侧只读) ----------
function runManifestChecks() {
  const ids = figures.map((f) => f.id);
  const idSet = new Set(ids);
  const pKeys = Object.keys(portraits);
  console.log(`清单核对: figures=${figures.length}, portraits=${pKeys.length}`);
  if (figures.length !== EXPECTED_TOTAL) addFailure('all', '清单', 'high', `人物数应为 ${EXPECTED_TOTAL}`, `figures.length=${figures.length}`);
  if (pKeys.length !== EXPECTED_TOTAL) addFailure('all', '清单', 'high', `肖像清单数应为 ${EXPECTED_TOTAL}`, `portraits keys=${pKeys.length}`);
  if (idSet.size !== ids.length) addFailure('all', '清单', 'high', 'figures 存在重复 id', `unique=${idSet.size}`);
  const missingInManifest = ids.filter((id) => !portraits[id]);
  const extraInManifest = pKeys.filter((id) => !idSet.has(id));
  if (missingInManifest.length) addFailure(missingInManifest[0] || 'all', '清单', 'high', '有头像/掩膜清单缺失项', missingInManifest.join(','));
  if (extraInManifest.length) addFailure(extraInManifest[0] || 'all', '清单', 'high', '肖像清单存在多余 id', extraInManifest.join(','));

  for (const id of ids) {
    const p = portraits[id];
    if (!p) continue;
    if (!p.ava) addFailure(id, '清单', 'high', '清单缺少 ava 路径', JSON.stringify(p));
    else if (!existsSync(join(DIST, p.ava))) addFailure(id, '清单', 'high', 'dist 中缺少头像文件(请先执行 npm run build)', `dist/${p.ava}`);
    if (!p.mask) addFailure(id, '清单', 'high', '清单缺少 mask 路径', JSON.stringify(p));
    else if (!existsSync(join(DIST, p.mask))) addFailure(id, '清单', 'high', 'dist 中缺少掩膜文件(请先执行 npm run build)', `dist/${p.mask}`);
    if (typeof p.credit !== 'string' || !p.credit.trim()) addFailure(id, '清单', 'medium', '清单缺少 credit', JSON.stringify(p.credit));
  }

  for (const id of FLAGSHIPS) {
    const p = portraits[id];
    if (!p) { addFailure(id, '掩膜', 'high', '旗舰人物不在肖像清单中', id); continue; }
    if (p.mask !== `${id}-mask.png`) addFailure(id, '掩膜', 'high', '旗舰掩膜路径不符合预期', `actual=${p.mask}`);
  }
  let planeDefs = [];
  try {
    const mainSrc = readFileSync(join(ROOT, 'src/main.js'), 'utf8');
    const block = mainSrc.match(/const PORTRAIT_PLANES = \[([\s\S]*?)\];/);
    if (block) {
      planeDefs = [...block[1].matchAll(/\{\s*id:\s*'([^']+)',\s*v:\s*(\d+)\s*\}/g)].map((m) => ({ id: m[1], v: Number(m[2]) }));
    }
  } catch { /* 读不到时由下方失败项报告 */ }
  const expectPlaneIds = FLAGSHIPS.join(',');
  const actualPlaneIds = planeDefs.map((d) => d.id).join(',');
  if (planeDefs.length !== FLAGSHIPS.length || actualPlaneIds !== expectPlaneIds) {
    addFailure('all', '掩膜', 'high', 'PORTRAIT_PLANES 与四旗舰不一致', `actual=${JSON.stringify(planeDefs)}`);
  } else {
    for (const d of planeDefs) {
      const p = portraits[d.id];
      if (!p || p.v !== d.v) addFailure(d.id, '掩膜', 'high', '旗舰掩膜清单版本与 PORTRAIT_PLANES 不一致', `manifest.v=${p && p.v}; planes.v=${d.v}`);
    }
  }
  const flagshipSet = new Set(FLAGSHIPS);
  for (const id of ids) {
    if (flagshipSet.has(id)) continue;
    const p = portraits[id];
    if (!p) continue;
    if (p.mask !== `portraits/${id}.png` || p.v !== 5) {
      addFailure(id, '掩膜', 'high', '按需掩膜清单应为 portraits/<id>.png 且 v=5', `mask=${p.mask};v=${p.v}`);
    }
  }
  let placeholderCreditsOk = 0;
  for (const id of PLACEHOLDER_IDS) {
    const p = portraits[id];
    const credit = p && typeof p.credit === 'string' ? p.credit : '';
    if (/离线字母图版占位/.test(credit) && /非历史肖像/.test(credit)) placeholderCreditsOk++;
    else addFailure(id, '清单', 'medium', '占位人物 credit 未明确标注离线字母图版占位', credit);
  }
  console.log(`占位 credit 标注核对: ${placeholderCreditsOk}/${PLACEHOLDER_IDS.length}`);
  return { ids, idSet, placeholderCreditsOk };
}

// ---------- 页面监视器与前端状态读取 ----------
async function installMonitor() {
  const expr = `(() => {
    if (window.__portraitMon) return true;
    const mon = { toastErrors: [], rowErrors: [], imgErrors: [], installedAt: performance.now() };
    window.__portraitMon = mon;
    window.addEventListener('error', (e) => {
      const t = e && e.target;
      if (t && t.tagName === 'IMG') {
        mon.imgErrors.push({ src: t.getAttribute('src') || t.src || '', cls: t.className || '', at: performance.now() });
      }
    }, true);
    const noteToast = (el) => {
      if (!el || el.nodeType !== 1) return;
      const items = [];
      if (el.matches && el.matches('.toast-item.err')) items.push(el);
      if (el.querySelectorAll) items.push(...el.querySelectorAll('.toast-item.err'));
      for (const it of items) {
        if (/星尘肖像加载失败|肖像加载失败/.test(it.textContent || '')) {
          mon.toastErrors.push({ text: it.textContent || '', at: performance.now() });
        }
      }
    };
    const noteRowErr = (el) => {
      if (!el || el.nodeType !== 1) return;
      const list = [];
      if (el.matches && el.matches('.row-status.err')) list.push(el);
      if (el.querySelectorAll) list.push(...el.querySelectorAll('.row-status.err'));
      for (const r of list) mon.rowErrors.push({ text: r.textContent || '', at: performance.now() });
    };
    noteToast(document);
    noteRowErr(document);
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === 'childList') {
          for (const n of m.addedNodes) {
            if (n.nodeType !== 1) continue;
            noteToast(n);
            noteRowErr(n);
          }
        } else if (m.type === 'attributes') {
          const el = m.target;
          if (el && el.nodeType === 1 && el.classList && el.classList.contains('row-status') && el.classList.contains('err')) {
            mon.rowErrors.push({ text: el.textContent || '', at: performance.now() });
          }
        }
      }
    });
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    return true;
  })()`;
  await evalJs(expr);
}

async function getMon() {
  return await evalJs(`(() => { const m = window.__portraitMon || { toastErrors: [], rowErrors: [], imgErrors: [] }; return { toasts: m.toastErrors.length, rows: m.rowErrors.length, imgs: m.imgErrors.length }; })()`);
}

function traversalStateExpr(id) {
  return `(() => {
    const id = ${JSON.stringify(id)};
    const row = document.querySelector('.panel-row-wrap[data-fig="' + id + '"]');
    const btn = row ? row.querySelector('.panel-row') : null;
    const st = row ? row.querySelector('.row-status') : null;
    const stText = st ? (st.textContent || '') : '';
    const stErr = !!(st && (st.classList.contains('err') || /失败/.test(stText)));
    const stLoading = !!(st && !st.hidden && /装入/.test(stText));
    const busy = !!(row && (row.getAttribute('aria-busy') === 'true' || stLoading));
    const active = !!(btn && btn.classList.contains('active'));
    const slot = window.__dbg.planeFigs.findIndex((f) => f && f.id === id);
    const mon = window.__portraitMon || { toastErrors: [], rowErrors: [], imgErrors: [] };
    const errRows = [...document.querySelectorAll('.panel-row-wrap .row-status.err')].map((e) => e.textContent || '');
    const alertEl = document.querySelector('#toast-alert .toast-item.err');
    const activeEl = document.querySelector('.panel-row-wrap .panel-row.active');
    return {
      active, installed: slot >= 0, slot, busy, stErr, stText, stHidden: st ? !!st.hidden : true,
      toastCount: mon.toastErrors.length, rowErrCount: mon.rowErrors.length, imgErrCount: mon.imgErrors.length,
      errRows, alertText: alertEl ? (alertEl.textContent || '') : '',
      activeId: activeEl && activeEl.parentElement ? activeEl.parentElement.dataset.fig : null,
      planeIds: window.__dbg.planeFigs.map((f) => f && f.id)
    };
  })()`;
}

function frontStateExpr(id) {
  return `(() => {
    const id = ${JSON.stringify(id)};
    const d = window.__dbg;
    const orient = d.scene.getOrientation();
    const slot = orient.active;
    const facing = d.planeFigs[slot] ? d.planeFigs[slot].id : null;
    const cap = document.getElementById('figure-caption');
    const capNameEl = cap ? cap.querySelector('.cap-name') : null;
    const row = document.querySelector('.panel-row-wrap[data-fig="' + id + '"]');
    const st = row ? row.querySelector('.row-status') : null;
    const stText = st ? (st.textContent || '') : '';
    const err = !!(st && (st.classList.contains('err') || /失败/.test(stText)));
    const busy = !!(row && (row.getAttribute('aria-busy') === 'true' || (st && !st.hidden)));
    const mon = window.__portraitMon || { toastErrors: [], rowErrors: [], imgErrors: [] };
    const alertEl = document.querySelector('#toast-alert .toast-item.err');
    return {
      facing, maxW: orient.maxW, activeSlot: slot,
      capName: capNameEl ? capNameEl.textContent : '',
      capShow: !!(cap && cap.classList.contains('show')),
      opacity: d.cloud.uniforms.uOpacity.value,
      installed: d.planeFigs.some((f) => f && f.id === id),
      err, stText, busy, theta: d.scene.getTheta(),
      toastCount: mon.toastErrors.length, rowErrCount: mon.rowErrors.length, imgErrCount: mon.imgErrors.length,
      alertText: alertEl ? (alertEl.textContent || '') : ''
    };
  })()`;
}

async function clickFigureRow(id) {
  return await evalJs(`(() => {
    const id = ${JSON.stringify(id)};
    const row = document.querySelector('.panel-row-wrap[data-fig="' + id + '"]');
    if (!row) return { ok: false, reason: 'row-missing' };
    const btn = row.querySelector('.panel-row');
    if (!btn) return { ok: false, reason: 'button-missing' };
    if (btn.classList.contains('active')) {
      const all = document.querySelector('.panel-all');
      if (all) all.click();
    }
    const wasInert = !!row.closest('[inert]');
    const hiddenAncestor = !!row.closest('[hidden]');
    btn.click();
    return { ok: btn.classList.contains('active'), wasInert, hiddenAncestor, rowHidden: row.hidden };
  })()`);
}

async function waitFigureFront(id, name, { timeout = 16000, needCaption = true, baseMon = null } = {}) {
  const start = Date.now();
  let last = null;
  const base = baseMon || await getMon();
  while (Date.now() - start < timeout) {
    const st = await evalJs(frontStateExpr(id));
    last = st;
    if (st.err) throw new Error(`行内失败状态: ${st.stText}`);
    if (st.alertText && /星尘肖像加载失败/.test(st.alertText)) throw new Error(`失败 Toast: ${st.alertText}`);
    if (st.toastCount > base.toasts || st.rowErrCount > base.rows || st.imgErrCount > base.imgs) {
      throw new Error(`监视器捕获新增错误: ${JSON.stringify({ toasts: st.toastCount - base.toasts, rows: st.rowErrCount - base.rows, imgs: st.imgErrCount - base.imgs })}`);
    }
    const captionOk = !needCaption || (st.capShow && st.capName === name);
    if (st.installed && st.facing === id && st.maxW > 0.88 && captionOk && st.opacity > 0.99 && !st.busy) {
      await sleep(1150);
      const re = await evalJs(frontStateExpr(id));
      if (re.err) throw new Error(`行内失败状态: ${re.stText}`);
      if (re.alertText && /星尘肖像加载失败/.test(re.alertText)) throw new Error(`失败 Toast: ${re.alertText}`);
      if (re.toastCount > base.toasts || re.rowErrCount > base.rows || re.imgErrCount > base.imgs) {
        throw new Error('监视器捕获新增错误(点亮后)');
      }
      if (re.facing !== id || re.maxW <= 0.88) throw new Error(`正对状态未保持: facing=${re.facing}, maxW=${re.maxW}`);
      return re;
    }
    await sleep(60);
  }
  throw new Error(`等待 ${id} 正对与肖像成形超时; last=${JSON.stringify(last)}`);
}

async function setFigureSearch(text) {
  const ok = await evalJs(`(() => {
    const s = document.querySelector('.panel-search');
    if (!s) return false;
    s.value = ${JSON.stringify(text)};
    s.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  if (!ok) throw new Error('找不到 .panel-search');
  await sleep(280);
}

async function ensurePanelFigures() {
  await evalJs(`(() => {
    if (!document.body.classList.contains('panel-open')) {
      const b = document.getElementById('btn-panel');
      if (b) b.click();
    }
    const tab = document.getElementById('tab-figures');
    if (tab && tab.getAttribute('aria-selected') !== 'true') tab.click();
    return true;
  })()`);
  await waitFor(
    `document.body.classList.contains('panel-open') && document.getElementById('tab-figures').getAttribute('aria-selected') === 'true' && !document.getElementById('pane-figures').hidden`,
    '侧栏思想家页签打开',
    5000
  );
}

// ---------- PNG 合成(复用现有 pngjs 依赖) ----------
function readPng(file) {
  return PNG.sync.read(readFileSync(file));
}

function makePngCanvas(width, height, rgb = [7, 8, 15]) {
  const png = new PNG({ width, height });
  for (let i = 0; i < width * height; i++) {
    png.data[i * 4] = rgb[0];
    png.data[i * 4 + 1] = rgb[1];
    png.data[i * 4 + 2] = rgb[2];
    png.data[i * 4 + 3] = 255;
  }
  return png;
}

function fillRect(png, x, y, w, h, rgb) {
  for (let yy = Math.max(0, y); yy < Math.min(png.height, y + h); yy++) {
    for (let xx = Math.max(0, x); xx < Math.min(png.width, x + w); xx++) {
      const i = (yy * png.width + xx) * 4;
      png.data[i] = rgb[0];
      png.data[i + 1] = rgb[1];
      png.data[i + 2] = rgb[2];
      png.data[i + 3] = 255;
    }
  }
}

function blitRegion(dst, src, sx, sy, w, h, dx, dy) {
  const x0 = Math.max(0, Math.min(src.width - w, Math.round(sx)));
  const y0 = Math.max(0, Math.min(src.height - h, Math.round(sy)));
  const dx0 = Math.max(0, Math.min(dst.width - w, Math.round(dx)));
  const dy0 = Math.max(0, Math.min(dst.height - h, Math.round(dy)));
  for (let row = 0; row < h; row++) {
    const from = ((y0 + row) * src.width + x0) * 4;
    const to = ((dy0 + row) * dst.width + dx0) * 4;
    src.data.copy(dst.data, to, from, from + w * 4);
  }
}

function composePlaceholderSheet(records) {
  const PW = 300;
  const QW = 600;
  const CH = 760;
  const GAP = 2;
  const width = PW + GAP + QW;
  const height = records.length * CH + (records.length - 1) * GAP;
  const out = makePngCanvas(width, height);
  records.forEach((rec, idx) => {
    const png = readPng(rec.file);
    const yBase = idx * (CH + GAP);
    blitRegion(out, png, 0, 0, PW, CH, 0, yBase);
    const px = Math.max(0, Math.min(png.width - QW, Math.floor((png.width - QW) / 2)));
    const py = Math.max(0, Math.min(png.height - CH, Math.round(rec.cropY)));
    blitRegion(out, png, px, py, QW, CH, PW + GAP, yBase);
    fillRect(out, 0, yBase + CH, width, GAP, [22, 27, 42]);
    fillRect(out, PW, yBase, GAP, CH, [22, 27, 42]);
  });
  const file = join(SHOT_DIR, 'portraits-placeholders.png');
  writeFileSync(file, PNG.sync.write(out));
  console.log(`    SHEET portraits-placeholders.png (${width}x${height})`);
  return file;
}

function composeRepsSheet(records) {
  const CW = 600;
  const CH = 760;
  const GAP = 2;
  const COLS = 4;
  const rows = Math.ceil(REPS.length / COLS);
  const width = COLS * CW + (COLS - 1) * GAP;
  const height = rows * CH + (rows - 1) * GAP;
  const out = makePngCanvas(width, height);
  records.forEach((rec, idx) => {
    const col = idx % COLS;
    const row = Math.floor(idx / COLS);
    const png = readPng(rec.file);
    const px = Math.max(0, Math.min(png.width - CW, Math.floor((png.width - CW) / 2)));
    const py = Math.max(0, Math.min(png.height - CH, Math.round(rec.cropY)));
    const dx = col * (CW + GAP);
    const dy = row * (CH + GAP);
    blitRegion(out, png, px, py, CW, CH, dx, dy);
    fillRect(out, dx, dy + CH, CW, GAP, [22, 27, 42]);
    fillRect(out, dx + CW, dy, GAP, CH, [22, 27, 42]);
  });
  const file = join(SHOT_DIR, 'portraits-reps.png');
  writeFileSync(file, PNG.sync.write(out));
  console.log(`    SHEET portraits-reps.png (${width}x${height})`);
  return file;
}

// ---------- 输出辅助 ----------
function extractVisibleAvatarsExpr(allAvatars = false) {
  const root = allAvatars ? 'document' : 'document';
  return `(() => {
    const vis = [...${root}.querySelectorAll('.ava')].filter((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.1;
    }).map((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        tag: el.tagName, cls: String(el.className || ''), nw: el.naturalWidth || 0, nh: el.naturalHeight || 0,
        complete: !!el.complete, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10,
        left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom),
        src: el.getAttribute('src') || '', inPanel: !!el.closest('#panel')
      };
    });
    return vis;
  })()`;
}

function validateVisibleAvatars(vis, context, { minCount, minSize = 20 }) {
  const monos = vis.filter((v) => v.tag !== 'IMG' || /ava-mono/.test(v.cls));
  const bad = vis.filter((v) => v.tag === 'IMG' && (!v.complete || v.nw <= 0 || v.nh <= 0 || v.w < minSize || v.h < minSize));
  if (monos.length) addFailure('all', '头像', 'high', `${context} 可见头像回退为徽记 .ava-mono`, JSON.stringify(monos).slice(0, 500));
  if (bad.length) addFailure('all', '头像', 'high', `${context} 可见头像未完整加载或尺寸过小`, JSON.stringify(bad).slice(0, 500));
  if (vis.length < minCount) addFailure('all', '头像', 'medium', `${context} 可见头像数量不足`, `visible=${vis.length}; min=${minCount}`);
  return { monos: monos.length, bad: bad.length, count: vis.length };
}

function phaseErrors(phase) {
  return {
    exceptions: events.exceptions.filter((e) => e.phase === phase).map((e) => e.text),
    consoleErrors: events.consoleErrors.filter((e) => e.phase === phase).map((e) => e.text),
    logErrors: events.logErrors.filter((e) => e.phase === phase).map((e) => e.text),
    imageNetFailures: network.failures.filter((f) => f.phase === phase && /(\/portraits\/|\/avatars\/|-mask\.png)/.test(f.url)).map((f) => ({ url: f.url, errorText: f.errorText, canceled: f.canceled }))
  };
}

function checkPhaseClean(phase, label) {
  const e = phaseErrors(phase);
  if (e.exceptions.length) addFailure('all', '浏览器', 'high', `${label} 存在 Runtime.exceptionThrown`, e.exceptions.slice(0, 4).join(' | '));
  if (e.consoleErrors.length) addFailure('all', '浏览器', 'high', `${label} 存在 console error`, e.consoleErrors.slice(0, 4).join(' | '));
  if (e.logErrors.length) addFailure('all', '浏览器', 'medium', `${label} 存在 Log error`, e.logErrors.slice(0, 4).join(' | '));
  if (e.imageNetFailures.length) addFailure('all', '浏览器', 'high', `${label} 存在肖像/头像图片网络失败`, JSON.stringify(e.imageNetFailures.slice(0, 4)));
  return e;
}

// ---------- 主流程各阶段 ----------
async function openPhase(phase, width, height, prefs) {
  currentPhase = phase;
  await setViewport(width, height);
  await setReducedMotion(false);
  await prepareStorage(prefs, []);
  await navigate(`${base}/`);
  await waitAppReady(35000);
  await installMonitor();
  await sleep(200);
}

function cleanPrefs() {
  return { quality: 'auto', view: 'portrait', voidFish: true, speed: 1, tab: 'figures', sort: 'group', introSeen: true };
}

async function runDesktopPhase(manifestIds) {
  const phase = 'desktop';
  await openPhase(phase, 1440, 900, cleanPrefs());
  await waitPortraitFade(8000);

  const boot = await evalJs(`(() => {
    let prefsObj = null;
    try { prefsObj = JSON.parse(localStorage.getItem('marxcloud.prefs.v1') || 'null'); } catch { prefsObj = null; }
    const d = window.__dbg;
    const cap = document.getElementById('figure-caption');
    const tab = document.getElementById('tab-figures');
    const pane = document.getElementById('pane-figures');
    const panel = document.getElementById('panel');
    const viewBtn = document.querySelector('#btn-view [data-view="portrait"]');
    return {
      innerWidth, innerHeight, href: location.href,
      prefsIntroSeen: prefsObj ? prefsObj.introSeen : null,
      favsRaw: localStorage.getItem('marxcloud.favs.v1'),
      introShow: !!document.querySelector('#intro.show'),
      loadingGone: !document.getElementById('loading'),
      bootError: document.querySelector('.boot-error') ? document.querySelector('.boot-error').textContent.slice(0, 300) : null,
      planeIds: d ? d.planeFigs.map((f) => f && f.id) : [],
      sampleDigest: d ? d.sampleDigest : null,
      count: d && d.cloud ? d.cloud.count : null,
      quality: d && d.quality ? d.quality.getState() : null,
      tabFigures: tab ? tab.getAttribute('aria-selected') : null,
      paneFiguresHidden: pane ? pane.hidden : null,
      panelOpen: document.body.classList.contains('panel-open'),
      panelInert: panel ? panel.inert : null,
      viewChecked: viewBtn ? viewBtn.getAttribute('aria-checked') : null
    };
  })()`);
  console.log(`启动状态: innerWidth=${boot.innerWidth}, introSeen=${boot.prefsIntroSeen}, planeIds=${JSON.stringify(boot.planeIds)}, count=${boot.count}, digest=${boot.sampleDigest}`);

  if (boot.innerWidth !== 1440 || boot.innerHeight !== 900) addFailure('all', '浏览器', 'medium', '桌面视口非 1440x900', `${boot.innerWidth}x${boot.innerHeight}`);
  if (boot.prefsIntroSeen !== true) addFailure('all', '浏览器', 'high', 'localStorage 未正确写入 introSeen=true', JSON.stringify({ prefsIntroSeen: boot.prefsIntroSeen }));
  if (boot.favsRaw !== '[]') addFailure('all', '浏览器', 'low', 'localStorage 收藏未清理为 []', String(boot.favsRaw));
  if (boot.introShow) addFailure('all', '浏览器', 'medium', 'introSeen=true 仍显示开场 #intro.show', 'introShow=true');
  if (boot.bootError) addFailure('all', '浏览器', 'high', '页面进入启动失败页 .boot-error', boot.bootError);
  if (!boot.loadingGone) addFailure('all', '浏览器', 'medium', '#loading 未移除', 'loadingGone=false');
  if (boot.paneFiguresHidden !== false || boot.tabFigures !== 'true') addFailure('all', '浏览器', 'medium', '思想家页签未处于激活状态', JSON.stringify({ tabFigures: boot.tabFigures, paneFiguresHidden: boot.paneFiguresHidden }));

  const expectPlaneIds = FLAGSHIPS.join(',');
  if ((boot.planeIds || []).join(',') !== expectPlaneIds) addFailure('all', '掩膜', 'high', '初始四块肖像平面不是四旗舰顺序', JSON.stringify(boot.planeIds));
  if (typeof boot.sampleDigest !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{8}){7}$/.test(boot.sampleDigest)) {
    addFailure('all', '掩膜', 'high', '启动 sampleDigest 非法或缺失', String(boot.sampleDigest));
  }

  // 四旗舰初始方向:请求 200 证据
  let flagshipBootResps = 0;
  for (const id of FLAGSHIPS) {
    const pwq = expectedMaskPwq(id);
    const resp = lastResponseFor(phase, pwq);
    if (resp && resp.status === 200 && /^image\//.test(resp.mimeType)) {
      flagshipBootResps++;
    } else {
      addFailure(id, '掩膜', 'high', '旗舰初始掩膜请求未获得 200 图片响应', JSON.stringify({ url: pwq, resp: resp && { status: resp.status, mimeType: resp.mimeType }, failures: failuresFor(phase, pwq) }));
    }
  }
  console.log(`旗舰初始掩膜响应 200: ${flagshipBootResps}/4`);

  await ensurePanelFigures();
  await waitFor(`document.getElementById('panel').inert === false`, '桌面侧栏可交互', 4000);

  // 展开全部分组与折叠行,使 91 位人物行全部可加载
  const expandInfo = await evalJs(`(() => {
    const groups = [...document.querySelectorAll('.panel-group')];
    const minors = [...document.querySelectorAll('.panel-minor-wrap')];
    let gClicks = 0, mClicks = 0;
    for (const g of groups) {
      if (!g.classList.contains('open')) { const h = g.querySelector('.panel-group-head'); if (h) { h.click(); gClicks++; } }
    }
    for (const mw of minors) {
      if (!mw.classList.contains('open')) { const b = mw.querySelector('.minor-toggle'); if (b) { b.click(); mClicks++; } }
    }
    return { groups: groups.length, minors: minors.length, gClicks, mClicks };
  })()`);
  await waitFor(
    `document.querySelectorAll('.panel-group.open').length === ${expandInfo.groups} && document.querySelectorAll('.panel-minor-wrap.open').length === ${expandInfo.minors}`,
    '全部人物分组与折叠行展开',
    4000
  );
  await sleep(420);
  console.log(`侧栏展开: groups=${expandInfo.groups}, minors=${expandInfo.minors}`);

  const rowInfo = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('.panel-row-wrap[data-fig]')];
    const ids = rows.map((r) => r.dataset.fig);
    return { count: rows.length, ids, unique: new Set(ids).size };
  })()`);
  const domIdSet = new Set(rowInfo.ids);
  const missingRows = manifestIds.filter((id) => !domIdSet.has(id));
  const extraRows = rowInfo.ids.filter((id) => !new Set(manifestIds).has(id));
  if (rowInfo.count !== EXPECTED_TOTAL || rowInfo.unique !== EXPECTED_TOTAL || missingRows.length || extraRows.length) {
    addFailure('all', '清单', 'high', '侧栏人物行与 91 位清单不一致', JSON.stringify({ count: rowInfo.count, unique: rowInfo.unique, missingRows, extraRows }));
  }

  // ---------- 步骤 2:遍历 91 位人物头像 ----------
  const avatarScanStart = Date.now();
  const avatarScan = await evalJs(`(async () => {
    const raf = () => new Promise((r) => requestAnimationFrame(() => r()));
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const rows = [...document.querySelectorAll('.panel-row-wrap[data-fig]')];
    const out = [];
    for (const row of rows) {
      const id = row.dataset.fig;
      row.scrollIntoView({ block: 'center', behavior: 'instant' });
      await raf(); await raf();
      let waited = 0;
      while (waited < 4500) {
        const img = row.querySelector('img.ava');
        const mono = row.querySelector('.ava-mono');
        if (!img && mono) break;
        if (img && img.complete) break;
        await sleep(45); waited += 45;
      }
      const img = row.querySelector('img.ava');
      const mono = row.querySelector('.ava-mono');
      const rect = img ? img.getBoundingClientRect() : null;
      const cs = img ? getComputedStyle(img) : null;
      out.push({
        id,
        hasImg: !!img,
        hasMono: !!mono,
        complete: img ? !!img.complete : false,
        naturalWidth: img ? img.naturalWidth : 0,
        naturalHeight: img ? img.naturalHeight : 0,
        srcAttr: img ? (img.getAttribute('src') || '') : '',
        currentSrc: img ? (img.currentSrc || '') : '',
        rect: rect ? { w: rect.width, h: rect.height } : null,
        visible: !!(rect && rect.width > 0 && rect.height > 0 && cs && cs.display !== 'none' && cs.visibility !== 'hidden'),
        monoText: mono ? mono.textContent : ''
      });
    }
    window.scrollTo(0, 0);
    return out;
  })()`);
  console.log(`头像扫描耗时 ${Date.now() - avatarScanStart}ms, 返回 ${Array.isArray(avatarScan) ? avatarScan.length : 0} 条`);
  const scanById = new Map((avatarScan || []).map((r) => [r.id, r]));
  for (const id of manifestIds) {
    const a = scanById.get(id);
    const avaPath = expectedAvaPath(id);
    const p = portraits[id];
    if (!a) {
      addFailure(id, '头像', 'high', '侧栏缺少该人物头像记录', `expected src=./${p && p.ava}`);
      continue;
    }
    let ok = true;
    const problems = [];
    if (a.hasMono) { ok = false; problems.push('出现 .ava-mono 回退'); }
    if (!a.hasImg) { ok = false; problems.push('缺少 img.ava'); }
    if (!a.complete) { ok = false; problems.push('img 未 complete'); }
    if (!(a.naturalWidth > 0) || !(a.naturalHeight > 0)) { ok = false; problems.push('naturalWidth/Height 非正'); }
    if (!a.visible) { ok = false; problems.push('头像不可见或尺寸为 0'); }
    if (avaPath) {
      if (!a.srcAttr.endsWith(p.ava)) { ok = false; problems.push(`src 属性不符: ${a.srcAttr}`); }
      let curPath = '';
      try { curPath = new URL(a.currentSrc).pathname; } catch { curPath = a.currentSrc; }
      if (curPath !== avaPath) { ok = false; problems.push(`currentSrc 不符: ${curPath}`); }
      const resp = lastResponseFor(phase, avaPath);
      if (!resp || resp.status !== 200 || !/^image\//.test(resp.mimeType)) {
        ok = false;
        problems.push(`网络响应异常: ${resp ? resp.status + ' ' + resp.mimeType : 'missing'}`);
      }
    }
    if (ok) avatarsLoaded++;
    else addFailure(id, '头像', 'high', '侧栏头像加载失败或回退徽记', JSON.stringify({ problems, scan: a, url: avaPath, resp: avaPath ? lastResponseFor(phase, avaPath) : null }).slice(0, 850));
  }
  console.log(`头像加载统计: ${avatarsLoaded}/${EXPECTED_TOTAL}`);
  await evalJs(`document.getElementById('panel').scrollTop = 0; true`);

  // ---------- 步骤 3:遍历 91 位人物点亮/换装 ----------
  const traversalStart = Date.now();
  const maskSuccessIds = [];
  const expectedMaskList = manifestIds.map((id) => ({ id, pwq: expectedMaskPwq(id) })).filter((x) => x.pwq);
  for (const id of manifestIds) {
    const pwq = expectedMaskPwq(id);
    if (!pwq) { addFailure(id, '掩膜', 'high', '清单无可用掩膜路径', JSON.stringify(portraits[id])); continue; }
    const baseMon = await getMon();
    const click = await clickFigureRow(id);
    if (!click.ok) {
      addFailure(id, '掩膜', 'high', '点亮人物行点击未生效', JSON.stringify({ click, url: pwq }));
      continue;
    }
    let state = null;
    let ok = false;
    let failEarly = null;
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      state = await evalJs(traversalStateExpr(id));
      if (state.stErr) { failEarly = 'inline-error'; break; }
      if (state.alertText && /星尘肖像加载失败/.test(state.alertText)) { failEarly = 'toast-error'; break; }
      if (state.toastCount > baseMon.toasts || state.rowErrCount > baseMon.rows || state.imgErrCount > baseMon.imgs) { failEarly = 'monitor-error'; break; }
      if (state.active && state.installed && !state.busy) { ok = true; break; }
      await sleep(35);
    }
    if (!ok) {
      const monAfter = await getMon();
      const m = await evalJs(`(() => { const m = window.__portraitMon || {}; return { toastErrors: m.toastErrors || [], rowErrors: m.rowErrors || [], imgErrors: m.imgErrors || [] }; })()`);
      addFailure(id, '掩膜', 'high', failEarly ? `点亮/换装失败(${failEarly})` : '点亮/换装超时或采样未完成', JSON.stringify({
        url: pwq, click, failEarly, state,
        responses: responsesFor(phase, pwq).map((r) => ({ status: r.status, mime: r.mimeType })),
        netFailures: failuresFor(phase, pwq),
        mon: { base: baseMon, after: monAfter, errors: m }
      }).slice(0, 850));
      continue;
    }
    // 等网络响应落入日志(正常已在安装前到达)
    let resp = lastResponseFor(phase, pwq);
    if (!resp) { await sleep(160); resp = lastResponseFor(phase, pwq); }
    const netFails = failuresFor(phase, pwq);
    const monAfter = await getMon();
    let monClean = true;
    if (monAfter.toasts > baseMon.toasts || monAfter.rows > baseMon.rows || monAfter.imgs > baseMon.imgs) {
      monClean = false;
      addFailure(id, '掩膜', 'high', '点亮过程中监视器捕获新增错误', JSON.stringify({ base: baseMon, after: monAfter }));
    }
    const respOk = !!(resp && resp.status === 200 && /^image\//.test(resp.mimeType));
    if (!respOk) {
      addFailure(id, '掩膜', 'high', '按需掩膜请求未获得 200 图片响应', JSON.stringify({ url: pwq, resp: resp && { status: resp.status, mimeType: resp.mimeType }, netFailures: netFails }).slice(0, 850));
    }
    const finalCheck = await evalJs(traversalStateExpr(id));
    const stuckBusy = !!(finalCheck.busy || !finalCheck.active || !finalCheck.installed || finalCheck.stErr);
    if (stuckBusy) addFailure(id, '掩膜', 'high', '点亮成功后行状态异常', JSON.stringify(finalCheck).slice(0, 850));
    if (respOk && monClean && !stuckBusy) maskSuccessIds.push(id);
  }
  masksOk = maskSuccessIds.length;
  console.log(`掩膜换装耗时 ${Date.now() - traversalStart}ms, 成功 ${masksOk}/${EXPECTED_TOTAL}`);

  // 91 个预期掩膜 URL 覆盖核对
  const missingMaskResp = [];
  const non200MaskResp = [];
  for (const { id, pwq } of expectedMaskList) {
    const list = responsesFor(phase, pwq);
    if (!list.length) missingMaskResp.push({ id, pwq });
    else if (!list.some((r) => r.status === 200)) non200MaskResp.push({ id, pwq, statuses: list.map((r) => r.status) });
  }
  const uniqueMask200 = expectedMaskList.filter(({ pwq }) => responsesFor(phase, pwq).some((r) => r.status === 200)).length;
  console.log(`掩膜 URL 覆盖: unique200=${uniqueMask200}/${expectedMaskList.length}, missingResp=${missingMaskResp.length}, non200=${non200MaskResp.length}`);
  if (missingMaskResp.length) addFailure(missingMaskResp[0].id, '掩膜', 'high', '存在未记录网络响应的掩膜 URL', JSON.stringify(missingMaskResp.slice(0, 5)));
  if (non200MaskResp.length) addFailure(non200MaskResp[0].id, '掩膜', 'high', '存在非 200 掩膜响应', JSON.stringify(non200MaskResp.slice(0, 5)));

  const finalDom = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('.panel-row-wrap[data-fig]')];
    const mon = window.__portraitMon || { toastErrors: [], rowErrors: [], imgErrors: [] };
    return {
      errStatuses: [...document.querySelectorAll('.row-status.err')].map((e) => ({ text: e.textContent, hidden: e.hidden })),
      visibleFailureIds: rows.filter((r) => { const st = r.querySelector('.row-status'); return st && !st.hidden && /失败/.test(st.textContent || ''); }).map((r) => r.dataset.fig),
      busyIds: rows.filter((r) => r.getAttribute('aria-busy') === 'true').map((r) => r.dataset.fig),
      loadingIds: rows.filter((r) => { const st = r.querySelector('.row-status'); return st && !st.hidden && /装入/.test(st.textContent || ''); }).map((r) => r.dataset.fig),
      alertToasts: [...document.querySelectorAll('#toast-alert .toast-item.err, .toast-item.err')].map((t) => t.textContent),
      mon: { toastErrors: mon.toastErrors || [], rowErrors: mon.rowErrors || [], imgErrors: mon.imgErrors || [] }
    };
  })()`);
  if (finalDom.errStatuses.length || finalDom.visibleFailureIds.length) {
    addFailure('all', '掩膜', 'high', '侧栏存在行内肖像加载失败状态', JSON.stringify(finalDom).slice(0, 850));
  }
  if (finalDom.busyIds.length || finalDom.loadingIds.length) {
    addFailure('all', '掩膜', 'medium', '遍历结束后仍有行停留在装入肖像状态', JSON.stringify({ busyIds: finalDom.busyIds, loadingIds: finalDom.loadingIds }));
  }
  if (finalDom.mon.toastErrors.length) addFailure('all', '掩膜', 'high', '出现过「星尘肖像加载失败」Toast', JSON.stringify(finalDom.mon.toastErrors.slice(0, 4)));
  if (finalDom.mon.rowErrors.length) addFailure('all', '掩膜', 'high', '出现过行内失败状态变化', JSON.stringify(finalDom.mon.rowErrors.slice(0, 4)));
  if (finalDom.mon.imgErrors.length) addFailure('all', '头像', 'medium', '页面捕获到 img error 事件', JSON.stringify(finalDom.mon.imgErrors.slice(0, 4)));
  if (finalDom.alertToasts.length) addFailure('all', '掩膜', 'medium', '页面仍存在错误 Toast', JSON.stringify(finalDom.alertToasts.slice(0, 4)));

  // ---------- 步骤 4:截图 ----------
  await captureDesktopMain();
  await capturePlaceholders();
  await captureReps();

  // 桌面阶段事件与网络清洁检查(在移动阶段前汇总)
  checkPhaseClean(phase, '桌面阶段');
  const desktopMon = await evalJs(`(() => { const m = window.__portraitMon || { toastErrors: [], rowErrors: [], imgErrors: [] }; return { toasts: m.toastErrors.length, rows: m.rowErrors.length, imgs: m.imgErrors.length }; })()`);
  console.log(`桌面阶段监视器累计: toasts=${desktopMon.toasts}, rowErrors=${desktopMon.rows}, imgErrors=${desktopMon.imgs}`);
}

async function captureDesktopMain() {
  const id = 'moore';
  const name = figureMap[id].name;
  await ensurePanelFigures();
  await setFigureSearch('');
  const base = await getMon();
  const click = await clickFigureRow(id);
  if (!click.ok) { addFailure(id, '掩膜', 'high', '1440 主截图选定人物点击失败', JSON.stringify(click)); return; }
  try {
    await waitFigureFront(id, name, { baseMon: base });
  } catch (err) {
    addFailure(id, '掩膜', 'high', '1440 主截图等待肖像成形失败', String(err && err.message ? err.message : err));
    return;
  }
  await evalJs(`(() => { const p = document.getElementById('panel'); p.scrollTop = 0; return true; })()`);
  try {
    await waitFor(`(() => { const fi = document.querySelector('.panel-focus.show img.ava.ava-lg'); const row = document.querySelector('.panel-row-wrap[data-fig="${id}"]'); const ri = row && row.querySelector('img.ava'); return !!fi && fi.complete && fi.naturalWidth > 0 && !!ri && ri.complete && ri.naturalWidth > 0; })()`, '1440 主截图焦点/行头像加载', 6000);
  } catch (err) {
    addFailure(id, '头像', 'high', '1440 主截图头像等待加载失败', String(err && err.message ? err.message : err));
  }
  await sleep(360);
  const info = await evalJs(`(() => {
    const panel = document.getElementById('panel');
    const focus = document.querySelector('.panel-focus.show');
    const fi = focus ? focus.querySelector('img.ava.ava-lg') : null;
    const fr = fi ? fi.getBoundingClientRect() : null;
    const cap = document.getElementById('figure-caption');
    const capNameEl = cap.querySelector('.cap-name');
    const capAva = document.querySelector('#cap-ava img.ava');
    const vis = ${extractVisibleAvatarsExpr(false)};
    return {
      innerWidth, innerHeight,
      docScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      panelScrollWidth: panel.scrollWidth,
      panelClientWidth: panel.clientWidth,
      panelOpen: document.body.classList.contains('panel-open'),
      vis,
      focus: fi ? { nw: fi.naturalWidth, nh: fi.naturalHeight, complete: !!fi.complete, w: fr.width, h: fr.height, src: fi.getAttribute('src') || '', visible: fr.width > 0 && fr.height > 0 && fr.top < innerHeight && fr.bottom > 0 && fr.left < innerWidth && fr.right > 0 } : null,
      capName: capNameEl ? capNameEl.textContent : '',
      capShow: cap.classList.contains('show'),
      capAva: capAva ? { nw: capAva.naturalWidth, complete: !!capAva.complete, src: capAva.getAttribute('src') || '' } : null,
      facing: (() => { const d = window.__dbg; const o = d.scene.getOrientation(); return d.planeFigs[o.active] ? d.planeFigs[o.active].id : null; })(),
      mon: window.__portraitMon ? { toasts: window.__portraitMon.toastErrors.length, rows: window.__portraitMon.rowErrors.length, imgs: window.__portraitMon.imgErrors.length } : null
    };
  })()`);
  console.log(`1440 布局: scrollWidth=${info.docScrollWidth}/${info.innerWidth}, bodyScrollWidth=${info.bodyScrollWidth}, panel=${info.panelScrollWidth}/${info.panelClientWidth}, visibleAvatars=${info.vis.length}`);
  if (info.innerWidth !== 1440 || info.docScrollWidth > info.innerWidth + 1 || info.bodyScrollWidth > info.innerWidth + 1) {
    addFailure('all', '浏览器', 'high', '1440 页面存在横向溢出或视口异常', JSON.stringify({ innerWidth: info.innerWidth, docScrollWidth: info.docScrollWidth, bodyScrollWidth: info.bodyScrollWidth }));
  }
  if (!info.panelOpen) addFailure('all', '浏览器', 'medium', '1440 截图时侧栏未打开', 'panelOpen=false');
  validateVisibleAvatars(info.vis, '1440 截图', { minCount: 5, minSize: 20 });
  if (!info.focus || !info.focus.complete || info.focus.nw <= 0 || !info.focus.visible || info.focus.w < 40) {
    addFailure('all', '头像', 'high', '1440 截图焦点大头像未清晰可见', JSON.stringify(info.focus));
  }
  if (!info.capShow || info.capName !== name || info.facing !== id) {
    addFailure(id, '掩膜', 'high', '1440 截图正对人物与字幕不符', JSON.stringify({ capShow: info.capShow, capName: info.capName, facing: info.facing, expectName: name }));
  }
  if (!info.capAva || !info.capAva.complete || info.capAva.nw <= 0) {
    addFailure(id, '头像', 'medium', '1440 字幕头像未加载', JSON.stringify(info.capAva));
  }
  const file = await capture('portraits-1440.png');
  screenshots.push(relShot(file));
}

async function capturePlaceholders() {
  const records = [];
  for (const id of PLACEHOLDER_IDS) {
    const name = figureMap[id].name;
    const p = portraits[id];
    await ensurePanelFigures();
    await setFigureSearch(name);
    try {
      await waitFor(`(() => { const row = document.querySelector('.panel-row-wrap[data-fig="${id}"]'); return !!row && !row.hidden && !row.closest('[hidden]') && row.getBoundingClientRect().height > 0; })()`, `搜索过滤后占位人物行可见:${id}`, 4000);
    } catch (err) {
      addFailure(id, '清单', 'medium', '搜索姓名未筛出占位人物行', String(err && err.message ? err.message : err));
      continue;
    }
    const base = await getMon();
    const click = await clickFigureRow(id);
    if (!click.ok) { addFailure(id, '掩膜', 'high', '占位人物点击失败', JSON.stringify(click)); continue; }
    try {
      await waitFigureFront(id, name, { baseMon: base });
    } catch (err) {
      addFailure(id, '掩膜', 'high', '占位人物点亮/肖像成形失败', String(err && err.message ? err.message : err));
      continue;
    }
    await evalJs(`(() => { const p = document.getElementById('panel'); p.scrollTop = 0; return true; })()`);
    try {
      await waitFor(`(() => { const fi = document.querySelector('.panel-focus.show img.ava.ava-lg'); const ri = document.querySelector('.panel-row-wrap[data-fig="${id}"] img.ava'); return !!fi && fi.complete && fi.naturalWidth > 0 && !!ri && ri.complete && ri.naturalWidth > 0; })()`, `占位人物焦点与行头像加载:${id}`, 6000);
    } catch (err) {
      addFailure(id, '头像', 'high', '占位人物侧栏/焦点头像等待加载失败', String(err && err.message ? err.message : err));
    }
    await sleep(320);
    const info = await evalJs(`(() => {
      const id = ${JSON.stringify(id)};
      const row = document.querySelector('.panel-row-wrap[data-fig="' + id + '"]');
      const rimg = row ? row.querySelector('img.ava') : null;
      const rmono = row ? row.querySelector('.ava-mono') : null;
      const rr = rimg ? rimg.getBoundingClientRect() : null;
      const fi = document.querySelector('.panel-focus.show img.ava.ava-lg');
      const fr = fi ? fi.getBoundingClientRect() : null;
      const cap = document.getElementById('figure-caption');
      const cr = cap.getBoundingClientRect();
      const capNameEl = cap.querySelector('.cap-name');
      const capAva = document.querySelector('#cap-ava img.ava');
      const panel = document.getElementById('panel');
      const pr = panel.getBoundingClientRect();
      const searchEl = document.querySelector('.panel-search');
      const mon = window.__portraitMon || { toastErrors: [], rowErrors: [], imgErrors: [] };
      const d = window.__dbg;
      const o = d.scene.getOrientation();
      return {
        rowImg: rimg ? { nw: rimg.naturalWidth, nh: rimg.naturalHeight, complete: !!rimg.complete, src: rimg.getAttribute('src') || '', w: rr.width, h: rr.height, visible: rr.width > 0 && rr.height > 0 && rr.top < innerHeight && rr.bottom > 0 && rr.left < innerWidth && rr.right > 0 } : null,
        rowMono: rmono ? rmono.textContent : null,
        focusImg: fi ? { nw: fi.naturalWidth, nh: fi.naturalHeight, complete: !!fi.complete, src: fi.getAttribute('src') || '', w: fr.width, h: fr.height, visible: fr.width > 0 && fr.height > 0 && fr.top < innerHeight && fr.bottom > 0 && fr.left < innerWidth && fr.right > 0 } : null,
        focusShown: !!document.querySelector('.panel-focus.show'),
        searchValue: searchEl ? searchEl.value : '',
        capName: capNameEl ? capNameEl.textContent : '',
        capShow: cap.classList.contains('show'),
        capAva: capAva ? { nw: capAva.naturalWidth, complete: !!capAva.complete } : null,
        captionRect: { top: cr.top, bottom: cr.bottom, left: cr.left, right: cr.right },
        panelRect: { left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom },
        panelScrollTop: panel.scrollTop,
        facing: d.planeFigs[o.active] ? d.planeFigs[o.active].id : null,
        maxW: o.maxW,
        installed: d.planeFigs.some((f) => f && f.id === id),
        mon: { toasts: mon.toastErrors.length, rows: mon.rowErrors.length, imgs: mon.imgErrors.length }
      };
    })()`);
    let ok = true;
    const problems = [];
    if (!info.rowImg || !info.rowImg.complete || info.rowImg.nw <= 0 || !info.rowImg.visible) { ok = false; problems.push('侧栏行头像不可见或未加载'); }
    if (info.rowMono) { ok = false; problems.push('行头像回退 ava-mono'); }
    if (info.rowImg && p && !info.rowImg.src.endsWith(p.ava)) { ok = false; problems.push(`行头像 src 不符:${info.rowImg.src}`); }
    if (!info.focusShown || !info.focusImg || !info.focusImg.complete || info.focusImg.nw <= 0 || !info.focusImg.visible || info.focusImg.w < 40) { ok = false; problems.push('焦点大头像未清晰加载'); }
    if (info.focusImg && p && !info.focusImg.src.endsWith(p.ava)) { ok = false; problems.push(`焦点头像 src 不符:${info.focusImg.src}`); }
    if (!info.capShow || info.capName !== name || info.facing !== id || !info.installed) { ok = false; problems.push('正对/字幕/安装状态不符'); }
    if (info.mon.toasts > base.toasts || info.mon.rows > base.rows || info.mon.imgs > base.imgs) { ok = false; problems.push('点亮时新增错误'); }
    if (!ok) addFailure(id, '头像', 'high', '占位人物侧栏头像/点亮效果异常', JSON.stringify({ problems, info }).slice(0, 850));
    console.log(`占位截图 ${id}: search="${info.searchValue}", rowImg.nw=${info.rowImg && info.rowImg.nw}, focusImg.nw=${info.focusImg && info.focusImg.nw}, capName=${info.capName}`);
    const file = await capture(`portraits-placeholder-${id}.png`);
    screenshots.push(relShot(file));
    const png = readPng(file);
    const cropY = Math.max(0, Math.min(png.height - 760, Math.round(info.captionRect.bottom + 14 - 760)));
    records.push({ id, file, cropY });
  }
  await setFigureSearch('');
  if (records.length === PLACEHOLDER_IDS.length) {
    const sheet = composePlaceholderSheet(records);
    screenshots.push(relShot(sheet));
  } else {
    addFailure('all', '浏览器', 'high', `占位人物截图不足 ${PLACEHOLDER_IDS.length} 张,未生成合成图`, `records=${records.length}`);
  }
}

async function captureReps() {
  const records = [];
  await ensurePanelFigures();
  await setFigureSearch('');
  for (const id of REPS) {
    const name = figureMap[id].name;
    const p = portraits[id];
    const base = await getMon();
    const click = await clickFigureRow(id);
    if (!click.ok) { addFailure(id, '掩膜', 'high', '代表人物点击失败', JSON.stringify(click)); continue; }
    try {
      await waitFigureFront(id, name, { baseMon: base });
    } catch (err) {
      addFailure(id, '掩膜', 'high', '代表人物点亮/肖像成形失败', String(err && err.message ? err.message : err));
      continue;
    }
    await sleep(120);
    const info = await evalJs(`(() => {
      const id = ${JSON.stringify(id)};
      const cap = document.getElementById('figure-caption');
      const cr = cap.getBoundingClientRect();
      const capNameEl = cap.querySelector('.cap-name');
      const capAva = document.querySelector('#cap-ava img.ava');
      const mon = window.__portraitMon || { toastErrors: [], rowErrors: [], imgErrors: [] };
      const d = window.__dbg;
      const o = d.scene.getOrientation();
      return {
        capName: capNameEl ? capNameEl.textContent : '',
        capShow: cap.classList.contains('show'),
        captionRect: { top: cr.top, bottom: cr.bottom, left: cr.left, right: cr.right },
        capAva: capAva ? { nw: capAva.naturalWidth, complete: !!capAva.complete, src: capAva.getAttribute('src') || '' } : null,
        facing: d.planeFigs[o.active] ? d.planeFigs[o.active].id : null,
        maxW: o.maxW,
        installed: d.planeFigs.some((f) => f && f.id === id),
        mon: { toasts: mon.toastErrors.length, rows: mon.rowErrors.length, imgs: mon.imgErrors.length }
      };
    })()`);
    let ok = true;
    const problems = [];
    if (!info.capShow || info.capName !== name || info.facing !== id || !info.installed) { ok = false; problems.push('正对/字幕/安装状态不符'); }
    if (!info.capAva || !info.capAva.complete || info.capAva.nw <= 0) { ok = false; problems.push('字幕头像未加载'); }
    else if (p && !info.capAva.src.endsWith(p.ava)) { ok = false; problems.push('字幕头像 src 不符'); }
    if (info.mon.toasts > base.toasts || info.mon.rows > base.rows || info.mon.imgs > base.imgs) { ok = false; problems.push('点亮时新增错误'); }
    if (!ok) addFailure(id, '掩膜', 'medium', '代表人物截图状态异常', JSON.stringify({ problems, info }).slice(0, 850));
    const file = await capture(`portraits-rep-${id}.png`);
    screenshots.push(relShot(file));
    const png = readPng(file);
    const cropY = Math.max(0, Math.min(png.height - 760, Math.round(info.captionRect.bottom + 14 - 760)));
    records.push({ id, file, cropY });
  }
  if (records.length === REPS.length) {
    const sheet = composeRepsSheet(records);
    screenshots.push(relShot(sheet));
  } else {
    addFailure('all', '浏览器', 'high', '代表人物截图数量不足,未生成合成图', `records=${records.length}/${REPS.length}`);
  }
}

async function runMobilePhase() {
  const phase = 'mobile390';
  await openPhase(phase, 390, 844, cleanPrefs());
  await waitPortraitFade(8000);
  const boot = await evalJs(`(() => {
    let prefsObj = null;
    try { prefsObj = JSON.parse(localStorage.getItem('marxcloud.prefs.v1') || 'null'); } catch { prefsObj = null; }
    return {
      innerWidth, innerHeight,
      docScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      prefsIntroSeen: prefsObj ? prefsObj.introSeen : null,
      panelOpen: document.body.classList.contains('panel-open'),
      bootError: document.querySelector('.boot-error') ? document.querySelector('.boot-error').textContent.slice(0, 200) : null
    };
  })()`);
  console.log(`390 启动: ${boot.innerWidth}x${boot.innerHeight}, docScrollWidth=${boot.docScrollWidth}, panelOpen=${boot.panelOpen}`);
  if (boot.innerWidth !== 390 || boot.innerHeight !== 844) addFailure('all', '浏览器', 'medium', '390 视口非 390x844', `${boot.innerWidth}x${boot.innerHeight}`);
  if (boot.bootError) addFailure('all', '浏览器', 'high', '390 页面启动失败', boot.bootError);
  if (boot.docScrollWidth > boot.innerWidth + 1 || boot.bodyScrollWidth > boot.innerWidth + 1) {
    addFailure('all', '浏览器', 'high', '390 初始页面横向溢出', JSON.stringify({ innerWidth: boot.innerWidth, docScrollWidth: boot.docScrollWidth, bodyScrollWidth: boot.bodyScrollWidth }));
  }
  if (boot.panelOpen) addFailure('all', '浏览器', 'low', '390 初始抽屉不应自动打开', 'panelOpen=true');

  await clickSelector('#btn-panel');
  await waitFor(`document.body.classList.contains('panel-open') && getComputedStyle(document.getElementById('panel')).visibility === 'visible'`, '390 侧栏抽屉打开', 5000);
  await sleep(480);
  await evalJs(`(() => { const head = document.querySelector('.panel-group .panel-group-head'); if (!head) return false; const g = head.closest('.panel-group'); if (!g.classList.contains('open')) head.click(); return true; })()`);
  await waitFor(`!!document.querySelector('.panel-group.open .panel-row-wrap[data-fig]')`, '390 首组展开', 4000);
  await sleep(380);
  await evalJs(`(() => { const p = document.getElementById('panel'); p.scrollTop = 0; const row = document.querySelector('.panel-group.open .panel-row-wrap[data-fig]'); if (row) row.scrollIntoView({ block: 'center', behavior: 'instant' }); return true; })()`);
  await waitFor(`(() => { const row = document.querySelector('.panel-group.open .panel-row-wrap[data-fig]'); const img = row && row.querySelector('img.ava'); return !!img && img.complete && img.naturalWidth > 0; })()`, '390 首行头像加载', 6000);
  const firstId = await evalJs(`(() => { const row = document.querySelector('.panel-group.open .panel-row-wrap[data-fig]'); return row ? row.dataset.fig : null; })()`);
  if (!firstId) { addFailure('all', '头像', 'high', '390 抽屉展开后找不到人物行', 'firstId=null'); }
  else {
    const base = await getMon();
    const click = await clickFigureRow(firstId);
    if (!click.ok) addFailure(firstId, '掩膜', 'high', '390 抽屉首行点击失败', JSON.stringify(click));
    else {
      try {
        await waitFigureFront(firstId, figureMap[firstId].name, { baseMon: base, needCaption: false });
      } catch (err) {
        addFailure(firstId, '掩膜', 'high', '390 首行点亮/肖像成形失败', String(err && err.message ? err.message : err));
      }
    }
  }
  await evalJs(`(() => { const p = document.getElementById('panel'); p.scrollTop = 0; return true; })()`);
  try {
    await waitFor(`(() => { const fi = document.querySelector('.panel-focus.show img.ava.ava-lg'); return !!fi && fi.complete && fi.naturalWidth > 0; })()`, '390 焦点头像加载', 5000);
  } catch (err) {
    addFailure('all', '头像', 'medium', '390 抽屉焦点头像等待加载失败', String(err && err.message ? err.message : err));
  }
  await sleep(360);
  const metrics = await evalJs(`(() => {
    const panel = document.getElementById('panel');
    const pr = panel.getBoundingClientRect();
    const cs = getComputedStyle(panel);
    const fi = document.querySelector('.panel-focus.show img.ava.ava-lg');
    const fr = fi ? fi.getBoundingClientRect() : null;
    const vis = ${extractVisibleAvatarsExpr(false)};
    const activeEl = document.querySelector('.panel-row-wrap .panel-row.active');
    const mon = window.__portraitMon || { toastErrors: [], rowErrors: [], imgErrors: [] };
    return {
      innerWidth, innerHeight,
      docScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      panelRect: { left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom, width: pr.width, height: pr.height },
      panelVisibility: cs.visibility,
      panelScrollWidth: panel.scrollWidth,
      panelClientWidth: panel.clientWidth,
      vis,
      focusImg: fi ? { nw: fi.naturalWidth, complete: !!fi.complete, w: fr.width, h: fr.height, src: fi.getAttribute('src') || '', visible: fr.width > 0 && fr.height > 0 && fr.top < innerHeight && fr.bottom > 0 && fr.left < innerWidth && fr.right > 0 } : null,
      activeId: activeEl && activeEl.parentElement ? activeEl.parentElement.dataset.fig : null,
      mon: { toasts: mon.toastErrors.length, rows: mon.rowErrors.length, imgs: mon.imgErrors.length },
      alerts: [...document.querySelectorAll('#toast-alert .toast-item.err')].map((t) => t.textContent || '')
    };
  })()`);
  console.log(`390 抽屉布局: scrollWidth=${metrics.docScrollWidth}/${metrics.innerWidth}, bodyScrollWidth=${metrics.bodyScrollWidth}, panel=${JSON.stringify(metrics.panelRect)}, panelScroll=${metrics.panelScrollWidth}/${metrics.panelClientWidth}, visibleAvatars=${metrics.vis.length}`);
  if (metrics.docScrollWidth > metrics.innerWidth + 1 || metrics.bodyScrollWidth > metrics.innerWidth + 1) {
    addFailure('all', '浏览器', 'high', '390 抽屉打开后页面横向溢出', JSON.stringify({ innerWidth: metrics.innerWidth, docScrollWidth: metrics.docScrollWidth, bodyScrollWidth: metrics.bodyScrollWidth }));
  }
  if (metrics.panelVisibility !== 'visible' || metrics.panelRect.left < -1 || metrics.panelRect.right > metrics.innerWidth + 1 || metrics.panelRect.top < -1 || metrics.panelRect.bottom > metrics.innerHeight + 1) {
    addFailure('all', '浏览器', 'high', '390 抽屉超出视口或不可见', JSON.stringify({ visibility: metrics.panelVisibility, rect: metrics.panelRect, innerWidth: metrics.innerWidth, innerHeight: metrics.innerHeight }));
  }
  validateVisibleAvatars(metrics.vis, '390 截图', { minCount: 2, minSize: 20 });
  if (!metrics.focusImg || !metrics.focusImg.complete || metrics.focusImg.nw <= 0 || !metrics.focusImg.visible || metrics.focusImg.w < 40) {
    addFailure('all', '头像', 'high', '390 抽屉焦点大头像未清晰可见', JSON.stringify(metrics.focusImg));
  }
  if (firstId && metrics.activeId !== firstId) addFailure('all', '浏览器', 'medium', '390 首行未处于点亮状态', JSON.stringify({ activeId: metrics.activeId, firstId }));
  if (metrics.mon.toasts > 0 || metrics.mon.rows > 0 || metrics.mon.imgs > 0 || metrics.alerts.length) {
    addFailure('all', '掩膜', 'high', '390 阶段出现肖像/头像错误', JSON.stringify({ mon: metrics.mon, alerts: metrics.alerts }));
  }
  const focusFile = await capture('portraits-390-focus.png');
  screenshots.push(relShot(focusFile));

  // 再滚到人物行列表,让 390 截图同时展示多行侧栏头像与点亮态
  await evalJs(`(() => {
    const panel = document.getElementById('panel');
    const row = document.querySelector('.panel-row-wrap .panel-row.active');
    if (!row) return false;
    const wrap = row.parentElement;
    const pr = panel.getBoundingClientRect();
    const rr = wrap.getBoundingClientRect();
    panel.scrollTop += rr.top - pr.top;
    return true;
  })()`);
  try {
    await waitFor(`(() => {
      const panel = document.getElementById('panel');
      const pr = panel.getBoundingClientRect();
      const imgs = [...panel.querySelectorAll('.ava')].filter((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && r.bottom > pr.top && r.top < pr.bottom && r.right > 0 && r.left < innerWidth && cs.display !== 'none' && cs.visibility !== 'hidden';
      });
      return imgs.length >= 6 && imgs.every((el) => el.tagName === 'IMG' && el.complete && el.naturalWidth > 0);
    })()`, '390 列表可见头像加载', 6000);
  } catch (err) {
    addFailure('all', '头像', 'high', '390 列表可见头像等待加载失败', String(err && err.message ? err.message : err));
  }
  await sleep(260);
  const listMetrics = await evalJs(`(() => {
    const panel = document.getElementById('panel');
    const pr = panel.getBoundingClientRect();
    const vis = ${extractVisibleAvatarsExpr(false)};
    const activeEl = document.querySelector('.panel-row-wrap .panel-row.active');
    const mon = window.__portraitMon || { toastErrors: [], rowErrors: [], imgErrors: [] };
    return {
      innerWidth, innerHeight,
      docScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      panelRect: { left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom },
      vis,
      activeId: activeEl && activeEl.parentElement ? activeEl.parentElement.dataset.fig : null,
      scrollTop: panel.scrollTop,
      mon: { toasts: mon.toastErrors.length, rows: mon.rowErrors.length, imgs: mon.imgErrors.length }
    };
  })()`);
  console.log(`390 列表视图: scrollWidth=${listMetrics.docScrollWidth}/${listMetrics.innerWidth}, visibleAvatars=${listMetrics.vis.length}, scrollTop=${Math.round(listMetrics.scrollTop)}`);
  if (listMetrics.docScrollWidth > listMetrics.innerWidth + 1 || listMetrics.bodyScrollWidth > listMetrics.innerWidth + 1) {
    addFailure('all', '浏览器', 'high', '390 列表滚动后页面横向溢出', JSON.stringify({ innerWidth: listMetrics.innerWidth, docScrollWidth: listMetrics.docScrollWidth, bodyScrollWidth: listMetrics.bodyScrollWidth }));
  }
  if (listMetrics.panelRect.left < -1 || listMetrics.panelRect.right > listMetrics.innerWidth + 1 || listMetrics.panelRect.top < -1 || listMetrics.panelRect.bottom > listMetrics.innerHeight + 1) {
    addFailure('all', '浏览器', 'high', '390 列表视图抽屉超出视口', JSON.stringify(listMetrics.panelRect));
  }
  validateVisibleAvatars(listMetrics.vis, '390 列表截图', { minCount: 6, minSize: 20 });
  if (firstId && listMetrics.activeId !== firstId) addFailure('all', '浏览器', 'medium', '390 列表视图首行点亮态丢失', JSON.stringify({ activeId: listMetrics.activeId, firstId }));
  const file = await capture('portraits-390.png');
  screenshots.push(relShot(file));

  checkPhaseClean(phase, '390 阶段');
}

// ---------- 清理与主入口 ----------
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
    await sleep(250);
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
    console.error('未找到本机 Chrome / Edge;请安装 Chrome 或 Edge 或用 CHROME_PATH 指定浏览器可执行文件路径。');
    return 2;
  }
  console.log(`portrait-browser-check: Node ${process.version}, 浏览器 ${browserPath}`);
  const manifest = runManifestChecks();
  server = await startStaticServer();
  const httpPort = server.address().port;
  origin = `http://127.0.0.1:${httpPort}`;
  base = origin;

  const debugPort = await getFreePort();
  profileDir = mkdtempSync(join(tmpdir(), 'marx-portrait-check-'));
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
        if (page && page.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
      }
    } catch { /* 轮询重试 */ }
    await sleep(150);
  }
  if (!wsUrl) throw new Error('等待 DevTools 页面目标超时');

  cdp = await CDP.connect(wsUrl);
  cdp.on('Runtime.exceptionThrown', (p) => {
    const d = p.exceptionDetails || {};
    events.exceptions.push({ phase: currentPhase, text: (d.exception && d.exception.description) || d.text || 'exception' });
  });
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type !== 'error') return;
    const text = (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || a.type))).join(' ');
    events.consoleErrors.push({ phase: currentPhase, text });
  });
  cdp.on('Log.entryAdded', (p) => {
    const e = p.entry || {};
    if (e.level === 'error') {
      events.logErrors.push({ phase: currentPhase, text: `${e.source || ''}:${e.text || ''}${e.url ? ' ' + e.url : ''}`.trim() });
    }
  });
  cdp.on('Network.requestWillBeSent', (p) => {
    const url = p.request && p.request.url ? p.request.url : '';
    network.requests.set(p.requestId, { url, phase: currentPhase });
  });
  cdp.on('Network.responseReceived', (p) => {
    const r = p.response || {};
    network.responses.push({
      phase: currentPhase,
      requestId: p.requestId,
      url: r.url || '',
      status: r.status,
      mimeType: r.mimeType || '',
      fromDiskCache: !!r.fromDiskCache
    });
  });
  cdp.on('Network.loadingFailed', (p) => {
    const req = network.requests.get(p.requestId);
    network.failures.push({
      phase: currentPhase,
      requestId: p.requestId,
      url: req ? req.url : '',
      errorText: p.errorText || '',
      canceled: !!p.canceled,
      type: p.type || ''
    });
  });
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('DOMStorage.enable');

  try {
    await runDesktopPhase(manifest.ids);
    await runMobilePhase();
  } catch (err) {
    addFailure('all', '浏览器', 'high', '验收流程异常中断', String(err && err.stack ? err.stack : err).slice(0, 850));
  }

  // 汇总结果(避免重复条目影响计数)
  const pass = failures.length === 0 && avatarsLoaded === EXPECTED_TOTAL && masksOk === EXPECTED_TOTAL;
  console.log('\n========== 肖像浏览器验收汇总 ==========');
  console.log(`avatarsLoaded=${avatarsLoaded}/${EXPECTED_TOTAL}`);
  console.log(`masksOk=${masksOk}/${EXPECTED_TOTAL}`);
  console.log(`screenshots=${screenshots.length}: ${screenshots.join(', ')}`);
  console.log(`failures=${failures.length}`);
  failures.slice(0, 20).forEach((f) => console.log(`  - [${f.severity}] ${f.kind} ${f.id}: ${f.problem} | ${f.evidence.slice(0, 240)}`));
  console.log(`pass=${pass}`);
  console.log(`截图目录: ${SHOT_DIR}`);
  return pass ? 0 : 1;
}

let code = 1;
try {
  code = await main();
} catch (err) {
  console.error('portrait-browser-check 运行失败:', err && err.stack ? err.stack : err);
  code = 1;
} finally {
  await cleanup();
}
process.exit(code);
