/**
 * 开场扉页(单页,致敬《诗云》)。
 * 语义:role=dialog aria-modal=true aria-labelledby=intro-title;打开时记录触发元素、
 * 锁定背景(逐元素保存/恢复 inert)、聚焦主按钮并启用 Tab 焦点陷阱。
 * 用户进入 / 跳过 / 关闭走 onEnter({ user: true }) 并归还焦点与解锁;
 * immediate 走 finishInstant(不展示、不改 seen、仍调 onEnter({ user: false })).
 * Esc 由 main.js 单一分发器调用返回的 close();本模块不自带 window keydown。
 */
import { focusables, trapTab, lockBackground, unlockBackground } from './dialog.js';

const LEAVE_MS = 360; // 与 CSS --dur-drawer(.34s) 对齐 + 20ms 余量

function canFocus(el) {
  if (!el || !el.isConnected) return false;
  if (el === document.body || el === document.documentElement) return false;
  if (el.inert) return false;
  if (typeof el.closest === 'function' && el.closest('[inert]')) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  return el.getClientRects().length > 0;
}

export function initIntro(container, {
  onEnter = null,
  onOpen = null,
  immediate = false,
  stats = { figures: 0, quotes: 0, groups: 0 }
} = {}) {
  container.innerHTML = `
    <div class="intro-sheet">
      <span class="intro-seal" aria-hidden="true"></span>
      <div class="intro-kicker">MARX CLOUD · 图版 I</div>
      <h1 class="intro-title" id="intro-title">思想云</h1>
      <p class="intro-sub">一张可漫游的马克思主义经典星图</p>
      <div class="intro-stats" role="group" aria-label="星图规模">
        <span class="intro-stat"><b data-intro-stat="figures"></b> 位思想家</span>
        <span class="intro-stat"><b data-intro-stat="quotes"></b> 句经典</span>
        <span class="intro-stat"><b data-intro-stat="groups"></b> 个分组</span>
      </div>
      <p class="intro-quote">每一颗星,都是一句尚未读完的诗。</p>
      <button class="intro-enter" type="button">进入星图</button>
      <button class="intro-skip" type="button">跳过</button>
      <p class="intro-credit">灵感致敬 刘慈欣《诗云》</p>
    </div>
  `;

  // 数据行动态统计:人数 / 句数 / 分组数由 main.js 传入真实数据
  container.querySelectorAll('[data-intro-stat]').forEach((el) => {
    const key = el.dataset.introStat;
    if (key && stats && stats[key] != null) el.textContent = String(stats[key]);
  });

  container.setAttribute('role', 'dialog');
  container.setAttribute('aria-modal', 'true');
  container.setAttribute('aria-labelledby', 'intro-title');

  const enterBtn = container.querySelector('.intro-enter');
  const skipBtn = container.querySelector('.intro-skip');

  let openState = false;
  let leaving = false;
  let hideTimer = 0;
  let lockEntries = null;
  let opener = null;

  // 背景元素:全部 [data-chrome] + #observatory + #scene(排除扉页自身)
  function backgroundElements() {
    const els = [...document.querySelectorAll('[data-chrome], .boot-error')].filter(
      (el) => el !== container && !container.contains(el)
    );
    const sceneEl = document.querySelector('#scene');
    if (sceneEl && sceneEl !== container && !els.includes(sceneEl)) els.push(sceneEl);
    return els;
  }

  function releaseAndRestore() {
    const entries = lockEntries;
    lockEntries = null;
    unlockBackground(entries);
    const target = opener;
    opener = null;
    if (canFocus(target)) target.focus({ preventScroll: true });
    else if (container.contains(document.activeElement) && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
  }

  // 用户主动进入 / 跳过 / Esc 关闭:标记 seen 由 onEnter({user:true}) 的 main 回调写入
  function finish(user = true) {
    if (!openState || leaving) return;
    leaving = true;
    clearTimeout(hideTimer);
    hideTimer = 0;
    container.classList.add('leave');
    if (typeof onEnter === 'function') onEnter({ user: !!user });
    hideTimer = setTimeout(() => {
      hideTimer = 0;
      leaving = false;
      openState = false;
      container.classList.remove('show', 'leave');
      container.inert = true;
      releaseAndRestore();
    }, LEAVE_MS);
  }

  // 深链 / 已看过:不展示、不改 seen、不锁背景,只回调 onEnter({user:false})
  function finishInstant() {
    clearTimeout(hideTimer);
    hideTimer = 0;
    leaving = false;
    openState = false;
    container.classList.remove('show', 'leave');
    container.inert = true;
    if (typeof onEnter === 'function') onEnter({ user: false });
  }

  function open() {
    clearTimeout(hideTimer);
    hideTimer = 0;
    if (leaving) {
      // 退场定时器触发前立刻重开:取消旧定时,背景保持锁定,不重复 lock
      leaving = false;
      container.classList.remove('leave');
      container.inert = false;
      container.classList.remove('show');
      void container.offsetWidth;
      container.classList.add('show');
      openState = true;
      if (typeof onOpen === 'function') onOpen();
      if (enterBtn) enterBtn.focus({ preventScroll: true });
      return;
    }
    if (openState) return;
    const active = document.activeElement;
    opener = active && active !== document.body && active !== document.documentElement ? active : null;
    lockEntries = lockBackground(backgroundElements());
    container.inert = false;
    // 强制重排淡入(去硬闪):先清类再回流,再加 .show 触发 --dur-4 淡入
    container.classList.remove('show', 'leave');
    void container.offsetWidth;
    container.classList.add('show');
    openState = true;
    if (typeof onOpen === 'function') onOpen();
    if (enterBtn) enterBtn.focus({ preventScroll: true });
    else {
      const first = focusables(container)[0];
      if (first) first.focus({ preventScroll: true });
    }
  }

  enterBtn.addEventListener('click', () => finish(true));
  skipBtn.addEventListener('click', () => finish(true));
  container.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') trapTab(e, container);
  });

  container.inert = true;
  if (immediate) finishInstant();
  else open();

  return {
    reopen: open,
    close: () => finish(true),
    skip: () => finish(true),
    isOpen: () => openState
  };
}
