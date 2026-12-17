import './style.css';
import { samplePortrait, samplePortraits } from './core/mask.js';
import { createCloud, createBackdrop } from './core/cloud.js';
import { createScene } from './core/scene.js';
import { easeInOutCubic } from './core/easing.js';
import { mulberry32, seedFromString, hash01 } from './core/rand.js';
import { figures, figureMap, groups } from './data/figures.js';
import { quotes } from './data/quotes.js';
import { portraits } from './data/portraits.js';
import { emblemPoints } from './data/emblem.js';
import { buildPanel } from './ui/panel.js';
import { initQuoteCard } from './ui/quoteCard.js';
import { initIntro } from './ui/intro.js';
import { initFavorites } from './ui/favorites.js';
import { savePostcard } from './ui/postcard.js';
import { avaHTML, hydrateAvas } from './ui/avatar.js';
import { toast } from './ui/toast.js';
import { copyText } from './ui/clipboard.js';
import { prefs } from './ui/prefs.js';
import { createQuality } from './core/quality.js';
import { focusables, trapTab, lockBackground, unlockBackground } from './ui/dialog.js';

// ---------- DOM ----------
const canvas = document.getElementById('scene');
const tooltip = document.getElementById('tooltip');
const loading = document.getElementById('loading');
const hint = document.getElementById('hint');
const panelEl = document.getElementById('panel');
const captionEl = document.getElementById('figure-caption');
const capAvaSlot = document.getElementById('cap-ava');
const body = document.body;

// 外壳引用:保留既有 19 个 getElementById,新控件一律走 querySelector / class / data-*
const btnPanel = document.getElementById('btn-panel');
const quoteCardEl = document.getElementById('quote-card');
const kbdHelp = document.getElementById('kbd-help');
const introEl = document.getElementById('intro');
const btnHelp = document.getElementById('btn-help');
const btnAbout = document.getElementById('btn-about');
const spineBtn = document.querySelector('.panel-spine');
const obsToggle = document.querySelector('.obs-toggle');
const observatoryEl = document.querySelector('#observatory');
const narrowMQ = matchMedia('(max-width: 720px)');
const isMobileBoot = matchMedia('(pointer: coarse)').matches || innerWidth <= 720;

let intro = null;
let voidFishOn = prefs.get('voidFish') !== false;
let bootState = 'pending'; // 'pending' | 'ok' | 'error'
let bootWatchdog = 0;
let bootLoadingTimer = 0;
// boot 内建立的控制器经此暴露给顶层单一 keydown 分发器与 overlay 栈
const bootApi = {
  showDaily: null,
  randomRoam: null,
  focusSearch: null,
  navQuote: null,
  closeCard: null,
  hasScenePauseHook: false,
  scenePauseMirror: false
};

// ---------- 外壳:overlay 栈 / chrome-off / 侧栏开合 / 观测台 ----------
// 单一 overlay 栈(自底向上:侧栏 < 语录卡 < 观测台 < 帮助 < 开场);
// S3/S5 用完整控制器替换 card/help/intro 的临时条目,窗口 keydown 分发器只保留这一份。
const overlays = [];
function registerOverlay(entry) { overlays.push(entry); }
function topOpenOverlay() {
  for (let i = overlays.length - 1; i >= 0; i--) if (overlays[i].isOpen()) return overlays[i];
  return null;
}
function topModalOverlay() {
  for (let i = overlays.length - 1; i >= 0; i--) {
    if (overlays[i].modal && overlays[i].isOpen()) return overlays[i];
  }
  return null;
}
function isFieldTarget(el) {
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}
function isVisible(el) {
  if (!el) return false;
  const cs = getComputedStyle(el);
  return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
}

// 字幕读屏播报:视觉隐藏的 .cap-live 仅在字幕可见且无卡片/帮助/开场/chrome-off 时写入
const capLiveEl = captionEl.querySelector('.cap-live');
function clearCapLive() {
  if (capLiveEl && capLiveEl.textContent) capLiveEl.textContent = '';
}
function capLiveBlocked() {
  return body.classList.contains('card-open')
    || body.classList.contains('chrome-off')
    || kbdHelp.classList.contains('show')
    || introEl.classList.contains('show');
}

// chrome-off:进入时逐元素记录 [data-chrome] 的 inert 原值,退出时只恢复原值;
// 隐藏期间若有层关闭,setManagedInert 同步更新记录,避免恢复出过期的 false。
const chromeInert = new Map();
let chromePeekTimer = 0;
function setManagedInert(el, value) {
  if (!el) return;
  const next = !!value;
  // 帮助模态锁定背景期间:记录目标状态但不提前解除 inert,解锁时恢复为最新目标值
  if (helpLock) {
    for (const entry of helpLock) {
      if (entry && entry[0] === el) {
        entry[1] = next;
        el.inert = true;
        return;
      }
    }
  }
  el.inert = next;
  if (body.classList.contains('chrome-off') && chromeInert.has(el)) chromeInert.set(el, next);
}
function chromePeekEl() {
  let el = document.querySelector('.chrome-peek');
  if (!el) {
    el = document.createElement('div');
    el.className = 'chrome-peek';
    el.setAttribute('aria-hidden', 'true');
    el.textContent = '按 H 显示界面';
    body.appendChild(el);
  }
  return el;
}
function setChromeOff(on) {
  on = !!on;
  if (on === body.classList.contains('chrome-off')) return;
  const peek = chromePeekEl();
  if (on) {
    body.classList.add('chrome-off');
    clearCapLive();
    chromeInert.clear();
    body.querySelectorAll('[data-chrome]').forEach((el) => {
      chromeInert.set(el, el.inert);
      el.inert = true;
    });
    clearTimeout(chromePeekTimer);
    peek.classList.add('show');
    chromePeekTimer = setTimeout(() => peek.classList.remove('show'), 1600);
  } else {
    body.classList.remove('chrome-off');
    for (const [el, prev] of chromeInert) el.inert = prev;
    chromeInert.clear();
    clearTimeout(chromePeekTimer);
    peek.classList.remove('show');
  }
}
function chromeOnIfNeeded() {
  if (body.classList.contains('chrome-off')) setChromeOff(false);
}

// 侧栏开合:统一写 body.panel-open / aria-expanded / inert / 焦点转移与归还
let panelIntroUsed = false;
let panelIntroTimer = 0;
function panelFocusTarget() {
  const sels = ['.panel-grab .panel-close', '.panel-close', '.panel-search', '.ptab.active', '.ptab', 'button', 'input', 'a[href]', '[tabindex]:not([tabindex="-1"])'];
  for (const sel of sels) {
    for (const el of panelEl.querySelectorAll(sel)) {
      if (!el.disabled && el.tabIndex >= 0 && isVisible(el)) return el;
    }
  }
  return null;
}
function setPanelOpen(open, { source = 'user', initial = false } = {}) {
  open = !!open;
  const was = body.classList.contains('panel-open');
  if (open) chromeOnIfNeeded();
  if (open === was && !initial) {
    setManagedInert(panelEl, !open);
    btnPanel.setAttribute('aria-expanded', String(open));
    btnPanel.setAttribute('aria-label', open ? '收起思想家列表' : '打开思想家列表');
    if (spineBtn) spineBtn.setAttribute('aria-expanded', String(open));
    return;
  }
  if (open) {
    body.classList.add('panel-open');
    setManagedInert(panelEl, false);
    btnPanel.setAttribute('aria-expanded', 'true');
    btnPanel.setAttribute('aria-label', '收起思想家列表');
    if (spineBtn) spineBtn.setAttribute('aria-expanded', 'true');
    if (!panelIntroUsed) {
      panelIntroUsed = true;
      body.classList.add('panel-intro');
      clearTimeout(panelIntroTimer);
      panelIntroTimer = setTimeout(() => body.classList.remove('panel-intro'), 600);
    }
    if (!initial && (source === 'btn-panel' || source === 'spine')) {
      const target = panelFocusTarget();
      if (target) target.focus({ preventScroll: true });
    }
  } else {
    body.classList.remove('panel-open');
    setManagedInert(panelEl, true);
    btnPanel.setAttribute('aria-expanded', 'false');
    btnPanel.setAttribute('aria-label', '打开思想家列表');
    if (spineBtn) spineBtn.setAttribute('aria-expanded', 'false');
    const active = document.activeElement;
    if (!initial && (panelEl.contains(active) || active === btnPanel || active === spineBtn || active === body || !active)) {
      // 用顶栏按钮关闭时焦点留在该按钮;其余关闭路径优先归还桌面可见的书脊,移动端回到 #btn-panel
      const fromBtn = source === 'btn-panel' || active === btnPanel;
      const target = fromBtn ? btnPanel : (spineBtn && isVisible(spineBtn) ? spineBtn : btnPanel);
      if (target && isVisible(target)) target.focus({ preventScroll: true });
    }
  }
}
btnPanel.addEventListener('click', () => {
  setPanelOpen(!body.classList.contains('panel-open'), { source: 'btn-panel' });
});
if (spineBtn) spineBtn.addEventListener('click', () => setPanelOpen(true, { source: 'spine' }));

// 观测台:非模态弹层,body 直接子级;外部点击与 Esc 均关闭
function observatoryFocusables() {
  return [...observatoryEl.querySelectorAll('button, input, [tabindex]')]
    .filter((el) => !el.disabled && el.tabIndex >= 0 && isVisible(el));
}
function openObservatory() {
  chromeOnIfNeeded();
  if (observatoryEl.classList.contains('open')) return;
  observatoryEl.classList.add('open');
  setManagedInert(observatoryEl, false);
  observatoryEl.setAttribute('aria-hidden', 'false');
  obsToggle.setAttribute('aria-expanded', 'true');
  const first = observatoryFocusables()[0];
  if (first) first.focus({ preventScroll: true });
}
function closeObservatory({ restoreFocus = true } = {}) {
  if (!observatoryEl.classList.contains('open')) return;
  const hadFocus = observatoryEl.contains(document.activeElement);
  observatoryEl.classList.remove('open');
  setManagedInert(observatoryEl, true);
  observatoryEl.setAttribute('aria-hidden', 'true');
  obsToggle.setAttribute('aria-expanded', 'false');
  if (restoreFocus && (hadFocus || document.activeElement === obsToggle || document.activeElement === body || !document.activeElement)) {
    obsToggle.focus({ preventScroll: true });
  }
}
obsToggle.addEventListener('click', () => {
  if (observatoryEl.classList.contains('open')) closeObservatory();
  else openObservatory();
});
document.addEventListener('pointerdown', (e) => {
  if (!observatoryEl.classList.contains('open')) return;
  const t = e.target;
  if (!(t instanceof Node)) return;
  if (observatoryEl.contains(t) || obsToggle.contains(t)) return;
  closeObservatory({ restoreFocus: false });
}, true);

// ---------- 关于:先关观测台再重开扉页(打开时由 onOpen 暂停自动巡游) ----------
btnAbout.addEventListener('click', () => {
  chromeOnIfNeeded();
  closeObservatory();
  if (intro) intro.reopen();
});

// ---------- 观测指南:模态控制器(提升到 boot 外,错误页可先于启动完成打开) ----------
let helpOpen = false;
let helpClosing = false;
let helpHideTimer = 0;
let helpLock = null;
let helpOpener = null;

function helpBackgroundElements() {
  const els = [...document.querySelectorAll('[data-chrome], .boot-error')].filter(
    (el) => el !== kbdHelp && !kbdHelp.contains(el)
  );
  const sceneEl = document.querySelector('#scene');
  if (sceneEl && !els.includes(sceneEl)) els.push(sceneEl);
  return els;
}

function canReceiveFocus(el) {
  if (!el || !el.isConnected) return false;
  if (el === body || el === document.documentElement) return false;
  if (el.inert) return false;
  if (typeof el.closest === 'function' && el.closest('[inert]')) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  return el.getClientRects().length > 0;
}

function restoreHelpFocus() {
  let target = helpOpener;
  helpOpener = null;
  // 从观测台内按钮打开时,该观测台已关闭并保持 inert,焦点回到可见的观测台开关
  if (!canReceiveFocus(target) && target && typeof target.closest === 'function' && target.closest('#observatory')) {
    target = obsToggle;
  }
  if (canReceiveFocus(target)) {
    target.focus({ preventScroll: true });
    return;
  }
  if (kbdHelp.contains(document.activeElement) && document.activeElement !== body
    && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
}

function openHelp() {
  if (helpOpen) {
    // 退场定时器触发前又被请求打开:取消关闭并重新淡入
    if (helpClosing) {
      clearTimeout(helpHideTimer);
      helpHideTimer = 0;
      helpClosing = false;
      kbdHelp.classList.add('vis');
      const btn = kbdHelp.querySelector('.kb-close');
      if (btn) btn.focus({ preventScroll: true });
    }
    return;
  }
  chromeOnIfNeeded();
  closeObservatory(); // 打开前先关观测台;焦点先回到 .obs-toggle
  clearCapLive();
  const active = document.activeElement;
  helpOpener = active && active !== body && active !== document.documentElement ? active : null;
  clearTimeout(helpHideTimer);
  helpHideTimer = 0;
  helpClosing = false;
  helpOpen = true;
  helpLock = lockBackground(helpBackgroundElements());
  if (bootState === 'error') body.classList.add('help-over-error');
  kbdHelp.inert = false;
  kbdHelp.classList.add('show');
  void kbdHelp.offsetWidth; // 强制重排,让卡片淡入从 0 起
  requestAnimationFrame(() => {
    if (helpOpen && !helpClosing) kbdHelp.classList.add('vis');
  });
  const closeBtn = kbdHelp.querySelector('.kb-close');
  if (closeBtn) closeBtn.focus({ preventScroll: true });
  else {
    const first = focusables(kbdHelp)[0];
    if (first) first.focus({ preventScroll: true });
  }
}

function closeHelp() {
  if (!helpOpen || helpClosing) return;
  helpClosing = true;
  clearTimeout(helpHideTimer);
  kbdHelp.classList.remove('vis');
  helpHideTimer = setTimeout(() => {
    helpHideTimer = 0;
    const hadFocus = kbdHelp.contains(document.activeElement);
    kbdHelp.classList.remove('show');
    kbdHelp.inert = true;
    body.classList.remove('help-over-error');
    const entries = helpLock;
    helpLock = null;
    unlockBackground(entries);
    helpOpen = false;
    helpClosing = false;
    if (hadFocus) restoreHelpFocus();
    else helpOpener = null;
    clearCapLive();
  }, 200); // 与 CSS --dur-2(.18s) 对齐 + 20ms 余量
}

function toggleHelp(force) {
  if (force === true) { openHelp(); return; }
  if (force === false) { closeHelp(); return; }
  if (helpOpen) {
    if (!helpClosing) closeHelp();
  } else {
    openHelp();
  }
}
function isHelpOpen() { return helpOpen; }

// 帮助控制器对外契约(boot 外可用:错误页 / 启动中均可先打开或关闭)
const help = { openHelp, closeHelp, toggleHelp, isOpen: isHelpOpen };

const kbCloseBtn = kbdHelp.querySelector('.kb-close');
if (kbCloseBtn) kbCloseBtn.addEventListener('click', (e) => { e.stopPropagation(); closeHelp(); });
kbdHelp.addEventListener('click', (e) => { if (e.target === kbdHelp) closeHelp(); });
kbdHelp.addEventListener('keydown', (e) => { if (e.key === 'Tab') trapTab(e, kbdHelp); });
btnHelp.addEventListener('click', () => openHelp());
{
  const hintHelp = hint.querySelector('.hint-help');
  if (hintHelp) hintHelp.addEventListener('click', () => openHelp());
}

// ---------- 启动状态机与错误页(pending → ok / error 幂等) ----------
function webglUsable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

// 错误页提示按故障类别给出:只有 WebGL 不可用或创建上下文失败才提示开硬件加速
function bootErrorHint(noGL, msg) {
  if (noGL || /WebGL/i.test(msg)) return '可在系统设置中开启硬件加速后重试';
  if (/掩膜图/.test(msg)) return '请检查网络连接或资源拦截后重试';
  if (/超时/.test(msg)) return '请检查网络连接后重试';
  return '可点「重试」重新加载,或查看帮助';
}

// 纯 DOM 创建,绝不拼 innerHTML;错误消息一律经 textContent 写入
function renderBootError(err) {
  const msg = err && err.message ? String(err.message) : String(err || '未知错误');
  const noGL = !webglUsable();
  try {
    const old = body.querySelector('.boot-error');
    if (old) old.remove();
    const box = document.createElement('div');
    box.className = 'boot-error';
    box.setAttribute('role', 'alert');
    const card = document.createElement('div');
    card.className = 'boot-error-card';
    const star = document.createElement('span');
    star.className = 'boot-error-star';
    star.setAttribute('aria-hidden', 'true');
    const title = document.createElement('h2');
    title.className = 'boot-error-title';
    title.textContent = '星图未能点亮';
    const desc = document.createElement('p');
    desc.className = 'boot-error-desc';
    desc.textContent = noGL
      ? '当前浏览器无法启用 WebGL,星图需要 WebGL 才能绘制。'
      : `启动时发生错误:${msg}`;
    const hintEl = document.createElement('p');
    hintEl.className = 'boot-error-hint';
    hintEl.textContent = bootErrorHint(noGL, msg);
    const actions = document.createElement('div');
    actions.className = 'boot-error-actions';
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'boot-error-btn primary';
    retryBtn.textContent = '重试';
    retryBtn.addEventListener('click', () => location.reload());
    const helpBtn = document.createElement('button');
    helpBtn.type = 'button';
    helpBtn.className = 'boot-error-btn';
    helpBtn.textContent = '查看帮助';
    helpBtn.addEventListener('click', () => help.openHelp());
    actions.append(retryBtn, helpBtn);
    card.append(star, title, desc, hintEl, actions);
    box.append(card);
    body.appendChild(box);
  } catch (renderErr) {
    // 图版渲染自身异常时回退纯文本,仍保留 role=alert
    try {
      const old = body.querySelector('.boot-error');
      if (old) old.remove();
      const fallback = document.createElement('div');
      fallback.className = 'boot-error';
      fallback.setAttribute('role', 'alert');
      fallback.textContent = `星图未能点亮:${msg}`;
      body.appendChild(fallback);
    } catch { /* 忽略 */ }
  }
}

function failBoot(err) {
  if (bootState !== 'pending') return;
  bootState = 'error';
  clearTimeout(bootWatchdog);
  bootWatchdog = 0;
  console.error(err);
  loading.classList.add('done');
  loading.setAttribute('aria-hidden', 'true');
  loading.setAttribute('aria-busy', 'false');
  renderBootError(err);
  if (helpOpen) body.classList.add('help-over-error');
}

function markBootOk() {
  if (bootState !== 'pending') return;
  bootState = 'ok';
  clearTimeout(bootWatchdog);
  bootWatchdog = 0;
  loading.classList.add('done');
  loading.setAttribute('aria-hidden', 'true');
  loading.setAttribute('aria-busy', 'false');
  clearTimeout(bootLoadingTimer);
  bootLoadingTimer = setTimeout(() => {
    bootLoadingTimer = 0;
    loading.remove();
  }, 320); // 与 CSS --dur-4(.3s) 对齐 + 20ms 余量
}

// ---------- P 暂停状态文案(观测台底部;S6 接入 scene.onPauseChange 后改由回调驱动) ----------
const pauseStateEl = observatoryEl ? observatoryEl.querySelector('[data-pause-state]') : null;
function renderPauseState(paused) {
  if (pauseStateEl) pauseStateEl.textContent = paused ? '巡游:已暂停' : '巡游:进行中';
}

// ---------- 单一 overlay 栈与全局 keydown 分发器 ----------
// 自底向上:侧栏 < 语录卡 < 观测台 < 帮助 < 开场;Esc 每次只关最上层一层。
// 提升到 boot 外,保证启动失败的错误页上观测指南仍可用 Esc / ? 关闭。
overlays.length = 0;
registerOverlay({
  name: 'panel',
  isOpen: () => body.classList.contains('panel-open'),
  close: () => setPanelOpen(false, { source: 'esc' })
});
registerOverlay({
  name: 'card',
  isOpen: () => quoteCardEl.classList.contains('show'),
  close: () => { if (bootApi.closeCard) bootApi.closeCard(); }
});
registerOverlay({
  name: 'observatory',
  isOpen: () => observatoryEl.classList.contains('open'),
  close: () => closeObservatory()
});
registerOverlay({
  name: 'help',
  modal: true,
  isOpen: () => help.isOpen(),
  close: () => help.closeHelp()
});
registerOverlay({
  name: 'intro',
  modal: true,
  isOpen: () => introEl.classList.contains('show'),
  close: () => { if (intro && typeof intro.skip === 'function') intro.skip(); }
});

window.addEventListener('keydown', (e) => {
  // 修饰键与输入法组合一律不触发全局快捷键
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if (e.key === 'Escape') {
    // 输入框内 Esc 先 blur,再交叠层链;每次只关最上层一层
    if (isFieldTarget(e.target)) e.target.blur();
    const top = topOpenOverlay();
    if (top) {
      e.preventDefault();
      top.close();
    }
    return;
  }
  if (isFieldTarget(e.target)) return;
  const modal = topModalOverlay();
  if (modal) {
    // 模态(帮助 / 开场)打开时屏蔽其他全局快捷键(含 scene 的 WASD / P),只允许帮助自身的 ? 切换
    if (e.key === '?' && modal.name === 'help') {
      e.preventDefault();
      toggleHelp();
    }
    e.stopImmediatePropagation();
    return;
  }
  const k = e.key.toLowerCase();
  if (k === 'h') {
    setChromeOff(!body.classList.contains('chrome-off'));
  } else if (k === 'f') {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.();
  } else if (k === 'r') {
    if (bootApi.showDaily) {
      chromeOnIfNeeded();
      bootApi.showDaily();
    }
  } else if (k === 'x') {
    if (bootApi.randomRoam) {
      chromeOnIfNeeded();
      bootApi.randomRoam();
    }
  } else if (k === 'p') {
    // S6 前 scene 无 onPauseChange 回调:用本地镜像驱动 [data-pause-state] 文案
    if (!bootApi.hasScenePauseHook) {
      bootApi.scenePauseMirror = !bootApi.scenePauseMirror;
      renderPauseState(bootApi.scenePauseMirror);
    }
  } else if (e.key === '?') {
    toggleHelp();
  } else if (e.key === '/') {
    // 快捷聚焦侧栏当前页签搜索:开层动作先退出 chrome-off;窄屏由 setPanelOpen 升起抽屉
    if (!bootApi.focusSearch) return;
    e.preventDefault();
    chromeOnIfNeeded();
    closeObservatory({ restoreFocus: false });
    setPanelOpen(true);
    bootApi.focusSearch();
  } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight')
    && quoteCardEl.classList.contains('show')) {
    if (bootApi.navQuote) {
      e.preventDefault();
      bootApi.navQuote(e.key === 'ArrowRight' ? 1 : -1);
    }
  }
});

// 回链只在作为子页面挂到别处时有意义:开发服务器或静态托管跑在站点根时, ../ 就是本页自己
{
  const back = document.querySelector('#brand .back');
  if (back) {
    const strip = (p) => p.replace(/index\.html$/, '');
    if (strip(new URL('../', location.href).pathname) === strip(location.pathname)) back.remove();
  }
}

// ---------- 语录索引 ----------
const figureIndex = Object.fromEntries(figures.map((f, i) => [f.id, i]));
const quotesByFigure = {};
quotes.forEach((q, i) => {
  (quotesByFigure[q.f] ||= []).push(i);
});
const counts = Object.fromEntries(figures.map(f => [f.id, (quotesByFigure[f.id] || []).length]));
const TOTAL = quotes.length;

// 拾遗在 TOTAL 之后初始化:读取时按总数清洗越界 / 非整数下标并回写;写失败经 toast 提示一次
const favs = initFavorites({
  total: TOTAL,
  onPersistError: () => toast('拾遗无法写入本机存储,本次收藏仅在当前页面有效', { tone: 'err' })
});

// 界面数字动态取值:静态占位由 [data-stat] 覆盖
document.querySelectorAll('[data-stat]').forEach((el) => {
  const key = el.dataset.stat;
  if (key === 'figures') el.textContent = String(figures.length);
  else if (key === 'quotes') el.textContent = String(TOTAL);
  else if (key === 'groups') el.textContent = String(groups.length);
});

const groupKeys = groups.map(g => g.key);
const groupLabelByKey = Object.fromEntries(groups.map(g => [g.key, g.label]));
const groupStats = groupKeys.map(k => {
  const fs = figures.filter(f => f.group === k);
  return { figs: fs.length, quotes: fs.reduce((a, f) => a + (counts[f.id] || 0), 0) };
});

// ---------- 星尘数据装配 ----------
// 软件渲染检测(SwiftShader/llvmpipe 等)——降粒子数,硬件 GPU 不受影响
function detectSoftwareGL() {
  let gl = null;
  try {
    const c = document.createElement('canvas');
    gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return /swiftshader|llvmpipe|software|basic render/i.test(String(r));
  } catch { return false; }
  finally {
    // 释放探测用 WebGL 上下文与画布引用,避免占用浏览器有限的上下文名额
    try { gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* 忽略 */ }
    gl = null;
  }
}

// 启动确定性摘要:四块掩膜 pts / bright 各取前 64 个 float 做 32 位 FNV 哈希,拼成十六进制字符串
function digestFloatBlock(values) {
  const f32 = new Float32Array(1);
  const u32 = new Uint32Array(f32.buffer);
  let h = 0x811c9dc5;
  const n = Math.min(64, values.length);
  for (let i = 0; i < n; i++) {
    f32[0] = values[i];
    let word = u32[0];
    for (let b = 0; b < 4; b++) {
      h ^= word & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      word >>>= 8;
    }
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
function computeSampleDigest(planes) {
  const parts = [];
  for (const p of planes) {
    parts.push(digestFloatBlock(p.pts), digestFloatBlock(p.bright));
  }
  return parts.join('-');
}

const FORCE_LITE = new URLSearchParams(location.search).has('lite');
const SOFT_GL = detectSoftwareGL();
const COUNT = FORCE_LITE ? 9000 : SOFT_GL ? 14000 : isMobileBoot ? 20000 : 34000;
const PORTRAIT_H = 6.4;
const HALF = Math.PI / 2;

// 四块肖像平面:每 90° 一位,初始为四位旗舰;其余人物被选中时换装到最近的槽(见 ensurePortrait)
const PORTRAIT_PLANES = [
  { id: 'marx', v: 8 },
  { id: 'engels', v: 4 },
  { id: 'lenin', v: 4 },
  { id: 'luxemburg', v: 4 }
];
const planeFigs = PORTRAIT_PLANES.map(p => figureMap[p.id]);

// 按语录数量加权,给每颗粒子分配人物与语录
const figCum = [];
let acc = 0;
for (const f of figures) {
  acc += Math.max(1, counts[f.id]);
  figCum.push(acc);
}
const figIndexByParticle = new Array(COUNT);
const quoteIdxByParticle = new Array(COUNT);
const groupIdxByParticle = new Array(COUNT);
const colors = new Array(COUNT);

const boot = async () => {
  // 星↔句稳定配对:整条装配链(固定四掩膜采样 → 人物分配 → 配句 → 云层布局)
  // 共用同一颗种子,reload 后同一颗粒子读到同一句;换装人物各自派生独立种子(见 ensurePortrait)
  const rng = mulberry32(0x20261029);
  const planes = await samplePortraits(
    PORTRAIT_PLANES.map(p => `${import.meta.env.BASE_URL}${p.id}-mask.png?v=${p.v}`),
    COUNT,
    { rng, timeout: 12000 }
  );
  // 等待期间看门狗 / 掩膜超时可能已把 bootState 置为 error:迟到成功不得继续覆盖错误页
  if (bootState === 'error') return;
  const sampleDigest = computeSampleDigest(planes);
  const planeBrights = planes.map(p => p.bright);

  for (let i = 0; i < COUNT; i++) {
    const r = rng() * acc;
    let lo = 0, hi = figures.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (figCum[mid] < r) lo = mid + 1; else hi = mid;
    }
    const f = figures[lo];
    figIndexByParticle[i] = lo;
    groupIdxByParticle[i] = groupKeys.indexOf(f.group);
    const list = quotesByFigure[f.id] || [0];
    quoteIdxByParticle[i] = list[(rng() * list.length) | 0] || 0;
    colors[i] = f.color;
  }

  const cloud = createCloud({
    planes,
    figIndex: figIndexByParticle,
    groupIdx: groupIdxByParticle,
    emblem: emblemPoints,
    colors,
    height: PORTRAIT_H,
    rng
  });
  if (isMobileBoot || SOFT_GL) cloud.uniforms.uSize.value = 0.26; // 小屏/软渲染下加大光点
  const backdrop = createBackdrop(isMobileBoot ? 900 : 1500);
  const scenePlanes = planes.map(p => ({ w: PORTRAIT_H * p.aspect, h: PORTRAIT_H }));
  const scene = createScene(canvas, cloud, backdrop, { planes: scenePlanes });
  // P 暂停状态:优先接 scene 回调(S6 提供);当前 scene 无该回调时由 main 的镜像驱动文案
  if (typeof scene.onPauseChange === 'function') {
    bootApi.hasScenePauseHook = true;
    scene.onPauseChange(renderPauseState);
    if (typeof scene.isPaused === 'function') renderPauseState(scene.isPaused());
  } else {
    bootApi.hasScenePauseHook = false;
  }
  // 上下文丢失/恢复:提示用户(画面暂停由 scene frame 自身处理)
  if (typeof scene.onContextLost === 'function') {
    scene.onContextLost(() => {
      toast('图形上下文已丢失,画面已暂停;可刷新页面或稍候自动恢复', { tone: 'err', dur: 6000 });
    });
  }
  if (typeof scene.onContextRestored === 'function') {
    scene.onContextRestored(() => {
      toast('画面已恢复');
    });
  }
  const reducedNow = () => (typeof scene.prefersReducedMotion === 'function' ? scene.prefersReducedMotion() : false);

  const attrFor = (slot) => cloud.points.geometry.attributes[slot === 0 ? 'position' : 'aP' + slot];

  // ---------- 肖像换装:意图代际 + LRU 缓存 + 失败冷却 + 在途去重 ----------
  const PORTRAIT_CACHE_MAX = 12;
  const FAIL_TTL = 15000;
  const portraitCache = new Map(); // id → 采样结果(LRU)
  const failCache = new Map();     // id → 最近失败时间戳(15s 冷却)
  const inflight = new Map();      // id → 在途采样 Promise(并发共用)
  let intentSeq = 0;               // 意图代际:新意图递增,旧请求据此判 stale
  function invalidatePortraitIntent() { intentSeq++; }
  const morphByAttr = new Map();   // attr → { from, to, t0, dur },按属性并行推进
  let viewMode = prefs.get('view') === 'group' ? 'group' : 'portrait'; // 'portrait' | 'group'

  function nearestSlot() {
    return ((Math.round(scene.getTheta() / HALF) % 4) + 4) % 4;
  }

  function installSlot(slot, smp, fig) {
    const H = PORTRAIT_H, W = H * smp.aspect;
    const attr = attrFor(slot);
    const to = new Float32Array(COUNT * 3);
    const th = slot * HALF, cos = Math.cos(th), sin = Math.sin(th);
    for (let i = 0; i < COUNT; i++) {
      const lx = smp.pts[i * 2] * W, ly = smp.pts[i * 2 + 1] * H;
      // 云层厚度用无状态哈希,与 createCloud 同式:同一粒子在同一槽位永远同一深度
      const lz = (hash01(i, 101 + slot) + hash01(i, 211 + slot) + hash01(i, 307 + slot) - 1.5) * 0.24;
      to[i * 3] = lx * cos + lz * sin;
      to[i * 3 + 1] = ly;
      to[i * 3 + 2] = -lx * sin + lz * cos;
    }
    // 每个属性独立渐变:同槽被覆盖不影响其他槽,减动直接到位
    if (reducedNow()) {
      attr.array.set(to);
      attr.needsUpdate = true;
      morphByAttr.delete(attr);
    } else {
      const from = attr.array.slice();
      morphByAttr.set(attr, { from, to, t0: performance.now(), dur: 950 });
    }

    // 亮度均值重算(换上来的掩膜参与四块均值,保持星点闪烁与新肖像一致)
    planeBrights[slot] = smp.bright;
    const brights = cloud.brights;
    for (let i = 0; i < COUNT; i++) {
      brights[i] = (planeBrights[0][i] + planeBrights[1][i] + planeBrights[2][i] + planeBrights[3][i]) / 4 * 0.7 + hash01(i, 419) * 0.3;
    }
    cloud.points.geometry.attributes.aBright.needsUpdate = true;

    planeFigs[slot] = fig;
    scenePlanes[slot] = { w: W, h: H };
    scene.refit();
  }

  function putPortraitCache(id, smp) {
    if (portraitCache.has(id)) portraitCache.delete(id);
    portraitCache.set(id, smp);
    while (portraitCache.size > PORTRAIT_CACHE_MAX) {
      const oldest = portraitCache.keys().next().value;
      portraitCache.delete(oldest);
    }
  }

  async function ensurePortrait(id) {
    const gen = ++intentSeq;
    if (viewMode !== 'portrait') return { status: 'stale' };
    const p = portraits[id];
    if (!p || !p.mask) return { status: 'no-mask' };
    const already = planeFigs.findIndex(pf => pf && pf.id === id);
    if (already >= 0) { scene.flyTo(already * HALF); return { status: 'ok' }; }
    const failedAt = failCache.get(id);
    if (failedAt !== undefined) {
      if (performance.now() - failedAt < FAIL_TTL) return { status: 'failed-cached' };
      failCache.delete(id);
    }
    let smp = portraitCache.get(id);
    if (smp) {
      putPortraitCache(id, smp); // 命中即刷新 LRU
      if (gen !== intentSeq || viewMode !== 'portrait') return { status: 'stale' };
      const slot = nearestSlot();
      installSlot(slot, smp, figureMap[id]);
      scene.flyTo(slot * HALF);
      return { status: 'ok' };
    }
    let pending = inflight.get(id);
    if (!pending) {
      const url = `${import.meta.env.BASE_URL}${p.mask}${p.v ? `?v=${p.v}` : ''}`;
      // 每位按需人物派生独立种子:无论何时首次点亮,采样结果都一致
      pending = (async () => {
        try {
          return await samplePortrait(url, COUNT, { rng: mulberry32(0x20261029 ^ seedFromString(id)) });
        } catch (err) {
          throw err;
        } finally {
          // 仅当 Promise 仍是当前条目时删除,避免误删后续请求
          if (inflight.get(id) === pending) inflight.delete(id);
        }
      })();
      inflight.set(id, pending);
    }
    let result;
    try {
      result = await pending;
    } catch (error) {
      if (gen !== intentSeq || viewMode !== 'portrait') return { status: 'stale' };
      failCache.set(id, performance.now());
      return { status: 'failed-fresh', error };
    }
    // 成功结果进 LRU(采样有效,即便本次意图已被新意图取代也可复用)
    putPortraitCache(id, result);
    if (gen !== intentSeq || viewMode !== 'portrait') return { status: 'stale' };
    smp = result;
    const slot = nearestSlot();
    installSlot(slot, smp, figureMap[id]);
    scene.flyTo(slot * HALF);
    return { status: 'ok' };
  }

  // ---------- UI ----------
  // ---------- 搜索/点选 → 点亮星群并飞抵 ----------
  let capShown = '';           // 当前字幕 key(updateCaption 去重用)
  async function flyToFigure(id) {
    if (viewMode === 'group') {
      scene.flyTo(groupKeys.indexOf(figureMap[id].group) * HALF);
      return;
    }
    if (portraits[id] && portraits[id].mask) panel?.setFigureStatus?.(id, 'loading');
    let r;
    try {
      r = await ensurePortrait(id);
    } catch (error) {
      r = { status: 'failed-fresh', error };
    }
    if (!r || typeof r.status !== 'string') r = { status: 'no-mask' };
    switch (r.status) {
      case 'ok':
        panel?.setFigureStatus?.(id, '');
        return;
      case 'stale':
        // 旧意图已作废:清掉本 id 留下的 loading,不影响接管的新意图
        panel?.setFigureStatus?.(id, '');
        return;
      case 'no-mask':
        panel?.setFigureStatus?.(id, '');
        scene.flyTo(nearestSlot() * HALF);
        return;
      case 'failed-fresh':
        panel?.setFigureStatus?.(id, 'error');
        scene.flyTo(nearestSlot() * HALF);
        toast('星尘肖像加载失败,已保留单人星群', { tone: 'err' });
        return;
      case 'failed-cached':
        panel?.setFigureStatus?.(id, 'error');
        scene.flyTo(nearestSlot() * HALF);
        return;
      default:
        panel?.setFigureStatus?.(id, '');
    }
  }

  // 点亮语义:有肖像可换装的人物 → 保留全员星尘只强调其色(uFocusDim=0);
  // 无肖像的人物 → 其余人的星完全隐去(uFocusDim=1,原行为)
  function applyFocus(id) {
    if (id == null || viewMode === 'group') invalidatePortraitIntent();
    cloud.uniforms.uFocus.value = id == null ? -1 : figureIndex[id];
    cloud.uniforms.uFocusDim.value = id != null && !(portraits[id] && portraits[id].mask) ? 1 : 0;
    if (id == null) scene.armAuto(); else scene.disarmAuto();
  }

  const card = initQuoteCard(quoteCardEl, {
    setInert: (el, v) => setManagedInert(el, v),
    onClose: () => closeCard()
  });
  const panel = buildPanel(panelEl, {
    counts,
    quotes,
    favs,
    onFilter: applyFocus,
    onSelect: flyToFigure,
    onPickQuote: (i) => { panel.select(quotes[i].f); showQuote(i); },
    openPanel: () => setPanelOpen(true),
    onClosePanel: () => setPanelOpen(false, { source: 'panel' })
  });
  bootApi.focusSearch = () => {
    if (panel && typeof panel.focusSearch === 'function') panel.focusSearch();
  };

  // ---------- 外壳控件:视图分段 / 画质分段 / 拾句开关 / 巡游速度 ----------
  const baseUSize = cloud.uniforms.uSize.value;
  const qGroup = document.getElementById('btn-quality');
  const qRadios = [...qGroup.querySelectorAll('[data-quality]')];
  const QUALITY = ['auto', 'high', 'low'];
  const qTitles = new Map(qRadios.map((btn) => [btn, btn.title]));
  const quality = createQuality({ count: COUNT, forceLite: FORCE_LITE, initialMode: prefs.get('quality') });

  function syncQualityUI(state = quality.getState()) {
    qRadios.forEach((btn) => {
      const on = btn.dataset.quality === state.mode;
      btn.setAttribute('aria-checked', String(on));
      btn.tabIndex = on ? 0 : -1;
      btn.disabled = state.locked;
      if (state.locked) {
        btn.setAttribute('aria-disabled', 'true');
        btn.title = '?lite 已锁定低画质';
      } else {
        btn.removeAttribute('aria-disabled');
        btn.title = qTitles.get(btn) || '';
      }
    });
  }
  // 画质预算单一来源:drawRange.count 同时决定渲染与拾取上限(scene.pickStar 读取同一值)
  function applyQuality(state = quality.getState()) {
    cloud.points.geometry.setDrawRange(0, state.visibleCount);
    cloud.uniforms.uSize.value = baseUSize * state.sizeMult;
    syncQualityUI(state);
  }
  function onQualityPick(mode) {
    if (!quality.setMode(mode)) return;
    const state = quality.getState();
    applyQuality(state);
    if (!state.locked) prefs.set('quality', state.mode);
  }
  qRadios.forEach((btn) => btn.addEventListener('click', () => onQualityPick(btn.dataset.quality)));
  qGroup.addEventListener('keydown', (e) => {
    if (quality.getState().locked) return;
    const idx = QUALITY.indexOf(quality.getState().mode);
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (idx + 1) % qRadios.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (idx - 1 + qRadios.length) % qRadios.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = qRadios.length - 1;
    if (next < 0) return;
    e.preventDefault();
    e.stopPropagation();
    const mode = QUALITY[next];
    onQualityPick(mode);
    const target = qRadios.find((b) => b.dataset.quality === mode);
    if (target) target.focus();
  });
  applyQuality();

  const speedInput = document.getElementById('speed');
  const spVal = observatoryEl.querySelector('.obs-row-speed .sp-val');
  function syncSpeedUI() {
    const v = parseFloat(speedInput.value);
    if (spVal) spVal.textContent = v.toFixed(1) + '×';
    speedInput.setAttribute('aria-valuetext', v.toFixed(1) + ' 倍');
  }
  speedInput.value = String(prefs.get('speed'));
  scene.setSpeed(parseFloat(speedInput.value));
  speedInput.addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    scene.setSpeed(v);
    syncSpeedUI();
    prefs.set('speed', v);
  });
  syncSpeedUI();

  const vBtn = document.getElementById('btn-void');
  const vState = vBtn.querySelector('.void-state');
  function syncVoidUI() {
    vBtn.setAttribute('aria-checked', String(voidFishOn));
    vBtn.classList.toggle('off', !voidFishOn);
    if (vState) vState.textContent = voidFishOn ? '开' : '关';
  }
  vBtn.addEventListener('click', () => {
    voidFishOn = !voidFishOn;
    syncVoidUI();
    prefs.set('voidFish', voidFishOn);
  });
  syncVoidUI();

  const viewGroup = document.getElementById('btn-view');
  const viewRadios = [...viewGroup.querySelectorAll('[data-view]')];
  let viewTarget = viewMode === 'group' ? 1 : 0;
  function setView(mode, { persist = true } = {}) {
    if (mode !== 'portrait' && mode !== 'group') return;
    viewMode = mode;
    invalidatePortraitIntent();
    viewTarget = mode === 'group' ? 1 : 0;
    viewRadios.forEach((btn) => {
      const on = btn.dataset.view === mode;
      btn.setAttribute('aria-checked', String(on));
      btn.tabIndex = on ? 0 : -1;
    });
    capShown = -2;
    if (persist) prefs.set('view', mode);
  }
  viewRadios.forEach((btn) => btn.addEventListener('click', () => setView(btn.dataset.view)));
  viewGroup.addEventListener('keydown', (e) => {
    const idx = viewRadios.findIndex((b) => b.dataset.view === viewMode);
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (idx + 1) % viewRadios.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (idx - 1 + viewRadios.length) % viewRadios.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = viewRadios.length - 1;
    if (next < 0) return;
    e.preventDefault();
    e.stopPropagation();
    const mode = viewRadios[next].dataset.view;
    setView(mode);
    viewRadios[next].focus();
  });
  setView(viewMode, { persist: false });

  // ---------- 阅读接线:语录卡焦点/hash 深链/复制分享结构化反馈 ----------
  let curQ = -1; // 当前展示的语录下标(←/→ 键导航与 hash 去重用)

  function replaceHash(hash) {
    try {
      history.replaceState(null, '', location.pathname + location.search + (hash || ''));
    } catch { /* 沙箱或禁用 history 时忽略 URL 同步 */ }
  }
  function syncHash(idx) {
    if (idx == null || idx < 0) {
      if (location.hash) replaceHash('');
    } else if (location.hash !== `#q=${idx}`) {
      replaceHash(`#q=${idx}`);
    }
  }
  // 解析 #q=N:空/非法 (invalid=true)/越界 (idx 夹到末句,outOfRange=true)
  function parseQuoteHash(hash, total) {
    const raw = String(hash || '');
    if (!raw || raw === '#') return { idx: -1, outOfRange: false, invalid: false };
    const m = /^#q=(\d+)$/.exec(raw);
    if (!m) return { idx: -1, outOfRange: false, invalid: true };
    const n = Number(m[1]);
    if (!Number.isFinite(n) || n >= total) return { idx: total - 1, outOfRange: true, invalid: false };
    return { idx: Math.floor(n), outOfRange: false, invalid: false };
  }

  function showQuote(globalIdx, { fished = false, dir = null } = {}) {
    if (!Number.isInteger(globalIdx) || globalIdx < 0 || globalIdx >= TOTAL) return;
    const q = quotes[globalIdx];
    const f = q && figureMap[q.f];
    if (!q || !f) return;
    chromeOnIfNeeded(); // 隐藏界面的状态下读句先退出 chrome-off
    const list = quotesByFigure[q.f] || [];
    card.show({
      quote: q, figure: f,
      index: globalIdx, total: TOTAL,
      groupLabel: groupLabelByKey[f.group] || '',
      fished, dir,
      onNext: list.length > 1 ? () => showQuote(nextSameFigure(q.f, globalIdx), { dir: 'next' }) : null,
      onPrev: list.length > 1 ? () => showQuote(prevSameFigure(q.f, globalIdx), { dir: 'prev' }) : null,
      onFigure: () => panel.openFigure(q.f),
      onCopy: () => copyText(
        `“${q.t}” —— ${f.name},${q.w}${q.y ? `(${q.y})` : ''}`,
        { silentOk: true }
      ),
      onShare: async () => {
        syncHash(globalIdx);
        const url = location.href;
        // 移动端优先调起系统分享面板;取消(AbortError)不打扰,其余失败回退复制链接
        if (navigator.share && window.isSecureContext) {
          try {
            await navigator.share({ title: '思想云 · Marx Cloud', text: `“${q.t}” —— ${f.name}`, url });
            return { status: 'shared' };
          } catch (err) {
            if (err && err.name === 'AbortError') return { status: 'cancelled' };
            const ok = await copyText(url, { silentOk: true });
            return { status: ok ? 'copied' : 'failed' };
          }
        }
        const ok = await copyText(url, { silentOk: true });
        return { status: ok ? 'copied' : 'failed' };
      },
      isFav: favs.has(globalIdx),
      onFav: () => {
        const on = favs.toggle(globalIdx);
        panel.renderFavs?.();
        return on;
      },
      onPostcard: () => {
        try {
          savePostcard({ scene, quote: q, figure: f, index: globalIdx, total: TOTAL });
          toast('留影已开始下载');
        } catch (err) {
          toast('留影导出失败:' + err.message, { tone: 'err' });
        }
      }
    });
    syncHash(globalIdx);
    panel.markQuote?.(globalIdx);
    curQ = globalIdx;
    body.classList.add('card-open');
    clearCapLive();
  }

  function closeCard() {
    const wasOpen = quoteCardEl.classList.contains('show');
    card.hide();
    if (wasOpen) syncHash(null);
    curQ = -1;
    body.classList.remove('card-open');
    clearCapLive();
  }
  bootApi.closeCard = closeCard;
  // 卡片打开时 ←/→ 同人物上下一条(由顶层单一分发器调用)
  bootApi.navQuote = (dir) => {
    if (curQ < 0 || !quoteCardEl.classList.contains('show')) return;
    const list = quotesByFigure[quotes[curQ].f] || [];
    if (list.length <= 1) return;
    const pos = list.indexOf(curQ);
    const next = dir > 0
      ? list[(pos + 1) % list.length]
      : list[(pos - 1 + list.length) % list.length];
    showQuote(next, { dir: dir > 0 ? 'next' : 'prev' });
  };

  function handleHashChange() {
    const parsed = parseQuoteHash(location.hash, TOTAL);
    if (parsed.invalid) return; // 非 #q=N 的 hash 一律忽略
    if (parsed.idx < 0) {
      if (quoteCardEl.classList.contains('show')) closeCard();
      return;
    }
    if (parsed.outOfRange) toast('编号超出范围,已打开最后一句', { tone: 'err' });
    if (quoteCardEl.classList.contains('show') && curQ === parsed.idx) {
      if (parsed.outOfRange) syncHash(parsed.idx);
      return; // 与当前语录相同:去重,不重播
    }
    showQuote(parsed.idx);
  }
  window.addEventListener('hashchange', handleHashChange);
  window.addEventListener('popstate', handleHashChange);
  function nextSameFigure(figureId, curIdx) {
    const list = quotesByFigure[figureId];
    const pos = list.indexOf(curIdx);
    return list[(pos + 1) % list.length];
  }
  function prevSameFigure(figureId, curIdx) {
    const list = quotesByFigure[figureId];
    const pos = list.indexOf(curIdx);
    return list[(pos - 1 + list.length) % list.length];
  }
  function fishFromVoid() {
    // 点亮了某位思想家时,虚空里也只捞他/她的句子
    const focusId = cloud.uniforms.uFocus.value;
    const pool = focusId >= 0 ? quotesByFigure[figures[focusId].id] : null;
    if (pool && pool.length) showQuote(pool[(Math.random() * pool.length) | 0], { fished: true });
    else showQuote((Math.random() * TOTAL) | 0, { fished: true });
  }

  // ---------- 每日一句:按日期确定性取一句 ----------
  function dailyIdx() {
    const d = new Date();
    const seed = d.getFullYear() * 372 + (d.getMonth() + 1) * 31 + d.getDate();
    const r = (seed * 2654435761 % 4294967296 + 4294967296) % 4294967296;
    return Math.floor(r / 4294967296 * TOTAL) % TOTAL;
  }
  document.getElementById('btn-daily').addEventListener('click', () => showQuote(dailyIdx()));
  bootApi.showDaily = () => showQuote(dailyIdx());

  // ---------- 随机漫游:随机一位有肖像的思想家,飞抵并读一句(X 键 / 工具栏) ----------
  const portraitIds = Object.keys(portraits).filter(id => portraits[id].mask);
  function randomRoam() {
    chromeOnIfNeeded();
    if (viewMode === 'group') {
      // 徽章视图:飞往随机分组,并从该组人物里读一句(与按钮文案"飞往并读一句"一致)
      const k = (Math.random() * groupKeys.length) | 0;
      const figs = figures.filter(f => f.group === groupKeys[k]);
      const f = figs[(Math.random() * figs.length) | 0];
      scene.flyTo(k * HALF);
      const pool = quotesByFigure[f.id] || [];
      if (pool.length) showQuote(pool[(Math.random() * pool.length) | 0]);
      return;
    }
    const id = portraitIds[(Math.random() * portraitIds.length) | 0];
    if (!id) return;
    flyToFigure(id).catch(() => {});
    const pool = quotesByFigure[id] || [];
    if (pool.length) showQuote(pool[(Math.random() * pool.length) | 0]);
  }
  document.getElementById('btn-random').addEventListener('click', randomRoam);
  bootApi.randomRoam = randomRoam;
  const obsRandom = observatoryEl.querySelector('.obs-random');
  if (obsRandom) obsRandom.addEventListener('click', () => {
    closeObservatory();
    randomRoam();
  });

  // ---------- 点击:星尘 → 该星语录;真空 → 捞起 ----------  // 点亮的两种形态:uFocusDim=0 只做着色强调(全员星仍在,谁都可选);
  // uFocusDim=1 其余星完全隐去,此时只拾取被点亮者的星
  function pickAllowed(idx) {
    const f = cloud.uniforms.uFocus.value;
    if (f < 0) return true;
    if (cloud.uniforms.uFocusDim.value < 0.5) return true;
    return figIndexByParticle[idx] === f;
  }
  scene.onClick((x, y) => {
    chromeOnIfNeeded(); // 隐藏界面时点击画布先恢复界面
    const idx = scene.pickStar(x, y, 18, 2); // 与悬停同参数同命中
    if (idx >= 0 && pickAllowed(idx)) showQuote(quoteIdxByParticle[idx]);
    else if (voidFishOn) fishFromVoid();
  });

  // ---------- 悬停气泡:90ms 意图延迟,已显示即时换星,80ms 宽限隐藏 ----------
  const tip = (() => {
    tooltip.textContent = '';
    const inner = document.createElement('div');
    inner.className = 'tip-in';
    const bar = document.createElement('span');
    bar.className = 'tip-bar';
    const bodyBox = document.createElement('div');
    bodyBox.className = 'tip-body';
    const nameEl = document.createElement('b');
    const textEl = document.createElement('span');
    textEl.className = 'tip-text';
    const workEl = document.createElement('span');
    workEl.className = 'tip-work';
    bodyBox.append(nameEl, textEl, workEl);
    inner.append(bar, bodyBox);
    tooltip.append(inner);
    return { nameEl, textEl, workEl };
  })();

  const TIP_DELAY = 90, TIP_GRACE = 80, TIP_THROTTLE = 40, TIP_GAP = 14, TIP_PAD = 12;
  let hoverX = 0, hoverY = 0, hoverRaf = 0, hoverCooldown = 0, lastPickAt = 0;
  let tipIdx = -1, tipShowTimer = 0, tipHideTimer = 0, tipPending = null;

  function hideTip() {
    if (hoverRaf) { cancelAnimationFrame(hoverRaf); hoverRaf = 0; }
    clearTimeout(hoverCooldown); hoverCooldown = 0;
    clearTimeout(tipShowTimer); tipShowTimer = 0;
    clearTimeout(tipHideTimer); tipHideTimer = 0;
    tipPending = null;
    tipIdx = -1;
    tooltip.classList.remove('show');
    canvas.classList.remove('hover-ok');
  }

  function placeTip(x, y) {
    const w = tooltip.offsetWidth, h = tooltip.offsetHeight;
    let left = x + TIP_GAP;
    let top = y + TIP_GAP;
    // 四边夹取,避免气泡从窗口任意边缘溢出
    left = Math.max(TIP_PAD, Math.min(left, innerWidth - w - TIP_PAD));
    top = Math.max(TIP_PAD, Math.min(top, innerHeight - h - TIP_PAD));
    tooltip.style.left = `${Math.max(0, left)}px`;
    tooltip.style.top = `${Math.max(0, top)}px`;
  }

  function fillTip(idx) {
    const q = quotes[quoteIdxByParticle[idx]];
    const f = figureMap[q.f];
    tooltip.style.setProperty('--c', f.color);
    tip.nameEl.textContent = f.name;
    tip.textEl.textContent = q.t.length > 30 ? q.t.slice(0, 30) + '……' : q.t;
    tip.workEl.textContent = `${q.w}${q.y ? ` · ${q.y}` : ''}`;
  }

  function showTipNow() {
    tipShowTimer = 0;
    const p = tipPending;
    tipPending = null;
    if (!p || scene.isDragging()) return;
    const idx = scene.pickStar(p.x, p.y, 18, 2);
    if (idx < 0 || !pickAllowed(idx)) return;
    tipIdx = idx;
    fillTip(idx);
    placeTip(p.x, p.y);
    tooltip.classList.add('show');
  }

  function pickHover() {
    if (scene.isDragging()) { hideTip(); return; }
    const x = hoverX, y = hoverY;
    const idx = scene.pickStar(x, y, 18, 2);
    const hit = idx >= 0 && pickAllowed(idx);
    canvas.classList.toggle('hover-ok', hit);
    if (!hit) {
      tipPending = null;
      clearTimeout(tipShowTimer); tipShowTimer = 0;
      if (tooltip.classList.contains('show') && !tipHideTimer) {
        tipHideTimer = setTimeout(() => {
          tipHideTimer = 0;
          tooltip.classList.remove('show');
          tipIdx = -1;
        }, TIP_GRACE);
      }
      return;
    }
    if (tipHideTimer) { clearTimeout(tipHideTimer); tipHideTimer = 0; }
    if (tooltip.classList.contains('show')) {
      if (tipIdx !== idx) { tipIdx = idx; fillTip(idx); }
      placeTip(x, y);
      return;
    }
    tipPending = { x, y };
    if (!tipShowTimer) tipShowTimer = setTimeout(showTipNow, TIP_DELAY);
  }

  function queueHover() {
    if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0;
      const now = performance.now();
      const wait = TIP_THROTTLE - (now - lastPickAt);
      if (wait > 0) {
        if (!hoverCooldown) hoverCooldown = setTimeout(() => { hoverCooldown = 0; queueHover(); }, wait);
        return;
      }
      lastPickAt = now;
      pickHover();
    });
  }

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return; // 触屏不触发悬停气泡
    hoverX = e.clientX; hoverY = e.clientY;
    if (scene.isDragging()) { hideTip(); return; }
    queueHover();
  });
  canvas.addEventListener('pointerleave', hideTip);
  canvas.addEventListener('pointercancel', hideTip);
  canvas.addEventListener('wheel', hideTip, { passive: true });
  canvas.addEventListener('pointerdown', () => {
    hideTip();
    canvas.classList.add('dragging');
  });
  window.addEventListener('pointerup', () => canvas.classList.remove('dragging'));
  window.addEventListener('pointercancel', () => canvas.classList.remove('dragging'));

  // ---------- 当前人物字幕(肖像成形时浮现) ----------
  function updateCaption(orient) {
    const show = orient.maxW > 0.55 ? orient.active : -1;
    const capKey = show < 0
      ? '-1'
      : viewMode === 'group'
        ? `group:${show}`
        : `figure:${show}:${planeFigs[show]?.id || ''}`;
    if (capKey === capShown) {
      // 卡片/帮助/开场/chrome-off 或字幕不可见时保持 .cap-live 为空
      if (show < 0 || capLiveBlocked()) clearCapLive();
      return;
    }
    capShown = capKey;
    if (show < 0) {
      captionEl.classList.remove('show');
      clearCapLive();
      return;
    }
    let liveText;
    if (viewMode === 'group') {
      const g = groups[show];
      capAvaSlot.innerHTML = '';
      captionEl.querySelector('.cap-name').textContent = g.label;
      captionEl.querySelector('.cap-sub').textContent =
        `${groupStats[show].figs} 位思想家 · ${groupStats[show].quotes} 句经典`;
      captionEl.style.setProperty('--c', g.color);
      liveText = `正对:${g.label},${groupStats[show].figs} 位思想家,${groupStats[show].quotes} 句经典`;
    } else {
      const f = planeFigs[show];
      capAvaSlot.innerHTML = avaHTML(f.id, f.name, f.color, 'ava-cap');
      hydrateAvas(capAvaSlot);
      captionEl.querySelector('.cap-name').textContent = f.name;
      captionEl.querySelector('.cap-sub').textContent = `${f.years} · ${f.role}`;
      captionEl.style.setProperty('--c', f.color);
      liveText = `正对:${f.name},${f.years} · ${f.role}`;
    }
    captionEl.classList.add('show');
    if (capLiveEl) capLiveEl.textContent = capLiveBlocked() ? '' : liveText;
  }

  // ---------- 开场与加载 ----------
  // 先落侧栏初始开合再初始化扉页:扉页锁背景时才能记录到正确的面板 inert 原值
  setPanelOpen(!isMobileBoot, { initial: true });
  // 启动深链:数值越界夹取并同样跳过开场;非法 hash 忽略且不跳过开场
  const deep = parseQuoteHash(location.hash, TOTAL);
  const deepOpen = deep.idx >= 0;
  const introSeen = prefs.get('introSeen') === true;
  intro = initIntro(introEl, {
    onEnter: ({ user } = {}) => {
      if (user) prefs.set('introSeen', true);
      scene.armAuto();
    },
    onOpen: () => scene.disarmAuto(),
    immediate: deepOpen || introSeen || helpOpen,
    stats: { figures: figures.length, quotes: TOTAL, groups: groups.length }
  });
  if (deepOpen) {
    if (deep.outOfRange) toast('编号超出范围,已打开最后一句', { tone: 'err' });
    showQuote(deep.idx);
  }

  let started = false;
  let fadeNow = performance.now();
  // 帧率自适应:交由画质状态机(quality.adapt)逐级下调绘制粒子数,drawRange 与拾取上限同源
  let fpsN = 0, fpsAcc = 0, lastNow = performance.now(), lastAdapt = performance.now();
  scene.onTick((dt, t, now) => {
    if (!started) {
      started = true;
      markBootOk(); // 首帧到达:loading 退场并清 20s 看门狗(pending 才生效)
      setTimeout(() => hint.classList.add('fade'), 10000);
    }
    // 淡入按真实时间推进,不随帧率变化;减动直接到位
    const realFadeDt = Math.min(2, (now - fadeNow) / 1000);
    fadeNow = now;
    const u = cloud.uniforms.uOpacity;
    u.value = reducedNow() ? 1 : Math.min(1, u.value + realFadeDt * 0.55);

    // 换装渐变:按属性分别推进,槽位粒子从旧肖像流向新肖像(减动时 installSlot 直接到位)
    for (const [attr, a] of morphByAttr) {
      if (a.dur <= 0) {
        attr.array.set(a.to);
        attr.needsUpdate = true;
        morphByAttr.delete(attr);
        continue;
      }
      const mu = Math.min(1, (now - a.t0) / a.dur);
      const me = easeInOutCubic(mu);
      const arr = attr.array;
      for (let i = 0; i < arr.length; i++) arr[i] = a.from[i] + (a.to[i] - a.from[i]) * me;
      attr.needsUpdate = true;
      if (mu >= 1) {
        arr.set(a.to);
        attr.needsUpdate = true;
        morphByAttr.delete(attr);
      }
    }

    updateCaption(scene.getOrientation());
    const uV = cloud.uniforms.uView;
    if (reducedNow()) uV.value = viewTarget;
    else uV.value += (viewTarget - uV.value) * Math.min(1, dt * 3);

    if (quality.isAdaptive() && now - scene.lastRafAt < 1200) {
      const realDt = (now - lastNow) / 1000;
      lastNow = now;
      fpsAcc += realDt; fpsN++;
      if (now - lastAdapt > 2200 && fpsN >= 6) {
        const fps = fpsN / Math.max(1e-6, fpsAcc);
        const before = quality.getState().visibleCount;
        quality.adapt(now, fps);
        if (quality.getState().visibleCount !== before) applyQuality();
        fpsAcc = 0; fpsN = 0; lastAdapt = now;
      }
    } else {
      lastNow = now;
    }
  });

  // 调试句柄(生产无副作用)
  window.__dbg = {
    scene, cloud, camera: scene.camera,
    quoteIdxByParticle, planeFigs,
    quality, figIndexByParticle, sampleDigest,
    getCurQuote: () => curQ
  };
};

// 启动看门狗:20s 内未到首帧按启动失败处理;boot() 内部 await 后检查 bootState,迟到成功不覆盖错误页
bootWatchdog = setTimeout(() => {
  if (bootState === 'pending') failBoot(new Error('启动超时'));
}, 20000);
boot().catch(failBoot);
