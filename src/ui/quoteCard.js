/**
 * 语录卡片:点击星尘或「从虚空捞起」时展示一条经典(摊开的典籍页)。
 * DOM 骨架一次性建好,后续换句只更新 textContent(头像经 esc 转义后重建并 hydrate)。
 * 焦点契约:打开记录触发元素并聚焦 .card-quote(tabindex=-1),关闭置 inert 并归还焦点;
 * 换句方向过渡 .swap-prev/.swap-next 不重建整卡;复制/分享采用结构化结果 + 按钮内反馈。
 */
import { avaHTML, hydrateAvas } from './avatar.js';

const TITLE_ID = 'quote-card-title';
const FLASH_MS = 1200;
const SWAP_MS = 300; // 略长于 --dur-3(.24s)

export function initQuoteCard(container, { onClose = null, setInert = (el, v) => { el.inert = !!v; } } = {}) {
  let state = {};
  let lastIndex = null;
  let lastOpenFocus = null;
  let lastAvaKey = '';
  let swapTimer = 0;
  let showSeq = 0;
  let copyBusy = false;
  let shareBusy = false;
  const flashes = new WeakMap();

  container.setAttribute('role', 'dialog');
  container.setAttribute('aria-modal', 'false');
  container.setAttribute('aria-labelledby', TITLE_ID);

  // 一次性建骨架;书眉 DOM 置后(绝对定位到卡片右上)让 Tab 从引文可一路到导航/动作/关闭
  container.innerHTML = `
    <div class="card-fished" hidden></div>
    <div class="card-who">
      <span class="card-ava"></span>
      <span class="card-head-main">
        <span class="card-name" id="${TITLE_ID}"></span>
        <span class="card-sub"></span>
      </span>
    </div>
    <blockquote class="card-quote" tabindex="-1"></blockquote>
    <footer class="card-meta">
      <span class="card-work"></span>
      <span class="card-num"></span>
      <span class="sr-only card-num-sr"></span>
    </footer>
    <div class="card-nav">
      <button class="card-next" data-nav="prev" type="button">‹ 上一条</button>
      <button class="card-next" data-nav="next" type="button">下一条 ›</button>
    </div>
    <div class="card-actions">
      <button class="card-act" data-act="figure" type="button" title="在侧栏打开该人物的语录目录">人物全集</button>
      <button class="card-act" data-act="fav" type="button" aria-pressed="false">收进拾遗</button>
      <button class="card-act" data-act="postcard" type="button" title="连星图一起导出成图片">留影</button>
      <button class="card-act" data-act="copy" type="button">复制原文</button>
      <button class="card-act" data-act="share" type="button">分享</button>
    </div>
    <header class="card-head">
      <span class="card-plate"></span>
      <button class="card-close" type="button" aria-label="关闭语录卡">×</button>
    </header>
    <span class="sr-only card-live" aria-live="polite" aria-atomic="true"></span>
  `;

  const fishedEl = container.querySelector('.card-fished');
  const avaSlot = container.querySelector('.card-ava');
  const nameEl = container.querySelector('.card-name');
  const subEl = container.querySelector('.card-sub');
  const quoteEl = container.querySelector('.card-quote');
  const workEl = container.querySelector('.card-work');
  const numEl = container.querySelector('.card-num');
  const numSrEl = container.querySelector('.card-num-sr');
  const navEl = container.querySelector('.card-nav');
  const prevBtn = container.querySelector('[data-nav="prev"]');
  const nextBtn = container.querySelector('[data-nav="next"]');
  const actionsEl = container.querySelector('.card-actions');
  const figBtn = container.querySelector('[data-act="figure"]');
  const favBtn = container.querySelector('[data-act="fav"]');
  const postBtn = container.querySelector('[data-act="postcard"]');
  const copyBtn = container.querySelector('[data-act="copy"]');
  const shareBtn = container.querySelector('[data-act="share"]');
  const closeBtn = container.querySelector('.card-close');
  const plateEl = container.querySelector('.card-plate');
  const liveEl = container.querySelector('.card-live');

  setInert(container, !container.classList.contains('show'));

  // ---------- 按钮内状态覆盖:固定最小宽度避免换字抖动,下次 show/hide 清理定时器 ----------
  function clearFlash(btn) {
    const st = flashes.get(btn);
    if (!st) return;
    clearTimeout(st.timer);
    btn.textContent = st.base;
    btn.style.minWidth = '';
    btn.classList.remove('flashing');
    flashes.delete(btn);
  }
  function clearFlashes() {
    clearFlash(copyBtn);
    clearFlash(shareBtn);
  }
  function flash(btn, text) {
    if (!btn) return;
    clearFlash(btn);
    const base = btn.textContent;
    const st = { base, timer: 0 };
    flashes.set(btn, st);
    const w = btn.getBoundingClientRect().width;
    if (w > 0) btn.style.minWidth = `${Math.ceil(w)}px`;
    btn.textContent = text;
    btn.classList.add('flashing');
    st.timer = setTimeout(() => clearFlash(btn), FLASH_MS);
  }

  function playSwap(dir) {
    clearTimeout(swapTimer);
    container.classList.remove('swap-next', 'swap-prev');
    if (!dir) return;
    void container.offsetWidth; // 重排以重播方向过渡
    container.classList.add(dir === 'prev' ? 'swap-prev' : 'swap-next');
    swapTimer = setTimeout(() => container.classList.remove('swap-next', 'swap-prev'), SWAP_MS);
  }

  function visible(el) {
    if (!el || !el.isConnected) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    return el.getClientRects().length > 0;
  }

  function hide() {
    const wasOpen = container.classList.contains('show');
    const hadFocus = container.contains(document.activeElement);
    const opener = lastOpenFocus;
    lastOpenFocus = null;
    lastIndex = null;
    showSeq++;
    copyBusy = false;
    shareBusy = false;
    clearTimeout(swapTimer);
    clearFlashes();
    container.classList.remove('show', 'swap-next', 'swap-prev');
    setInert(container, true);
    liveEl.textContent = '';
    if (!wasOpen) return;
    // 归还焦点:触发元素仍连接且可见时回它;否则把焦点从卡片内移出
    if (opener && opener !== document.body && opener !== document.documentElement
      && !opener.inert && visible(opener)) {
      opener.focus({ preventScroll: true });
    } else if (hadFocus) {
      const cur = document.activeElement;
      if (cur && cur !== document.body && typeof cur.blur === 'function') cur.blur();
    }
  }

  function show(data) {
    const {
      quote, figure, index, total, groupLabel = '', fished = false, dir = null,
      onNext = null, onPrev = null, onFigure = null, onCopy = null, onShare = null,
      onFav = null, isFav = false, onPostcard = null
    } = data;
    const wasOpen = container.classList.contains('show');
    showSeq++;
    clearFlashes();
    copyBusy = false;
    shareBusy = false;
    state = { onNext, onPrev, onFigure, onCopy, onShare, onFav, onPostcard };

    plateEl.textContent = groupLabel ? `星图语录 · ${groupLabel}` : '星图语录';
    fishedEl.hidden = !fished;
    const avaKey = figure.id;
    if (avaKey !== lastAvaKey) {
      lastAvaKey = avaKey;
      avaSlot.innerHTML = avaHTML(figure.id, figure.name, figure.color, 'ava-lg');
      hydrateAvas(avaSlot);
    }
    nameEl.textContent = figure.name;
    subEl.textContent = `${figure.years} · ${figure.region}`;
    quoteEl.textContent = `“${quote.t}”`;
    workEl.textContent = `${quote.w}${quote.y ? ` · ${quote.y}` : ''}`;
    numEl.textContent = `№ ${String(index + 1).padStart(4, '0')}`;
    numSrEl.textContent = `第 ${index + 1} 句,共 ${total} 句`;

    prevBtn.hidden = !onPrev;
    nextBtn.hidden = !onNext;
    navEl.hidden = !onPrev && !onNext;
    figBtn.hidden = !onFigure;
    favBtn.hidden = !onFav;
    postBtn.hidden = !onPostcard;
    copyBtn.hidden = !onCopy;
    shareBtn.hidden = !onShare;
    actionsEl.hidden = !onFigure && !onFav && !onPostcard && !onCopy && !onShare;

    favBtn.setAttribute('aria-pressed', String(!!isFav));
    favBtn.classList.toggle('primary', !!isFav);
    favBtn.textContent = isFav ? '已在拾遗 ✓' : '收进拾遗';

    liveEl.textContent = '';
    let swapDir = null;
    if (wasOpen && lastIndex != null && index !== lastIndex) {
      swapDir = dir || (index > lastIndex ? 'next' : 'prev');
      liveEl.textContent = `已切换到 ${figure.name},第 ${index + 1} 句`;
    }
    lastIndex = index;
    playSwap(swapDir);

    if (!wasOpen) {
      const active = document.activeElement;
      lastOpenFocus = active && active !== document.body ? active : null;
      setInert(container, false);
      container.classList.add('show');
      quoteEl.focus({ preventScroll: true });
    } else {
      container.classList.add('show');
    }
  }

  // ---------- 一次性绑定 ----------
  closeBtn.addEventListener('click', () => {
    if (typeof onClose === 'function') onClose();
    else hide();
  });
  prevBtn.addEventListener('click', () => { if (state.onPrev) state.onPrev(); });
  nextBtn.addEventListener('click', () => { if (state.onNext) state.onNext(); });
  figBtn.addEventListener('click', () => { if (state.onFigure) state.onFigure(); });
  postBtn.addEventListener('click', () => { if (state.onPostcard) state.onPostcard(); });
  favBtn.addEventListener('click', () => {
    if (typeof state.onFav !== 'function') return;
    const on = !!state.onFav();
    favBtn.setAttribute('aria-pressed', String(on));
    favBtn.classList.toggle('primary', on);
    favBtn.textContent = on ? '已在拾遗 ✓' : '收进拾遗';
  });
  copyBtn.addEventListener('click', async () => {
    if (typeof state.onCopy !== 'function' || copyBusy) return;
    copyBusy = true;
    const seq = showSeq;
    try {
      const ok = await state.onCopy();
      if (ok && seq === showSeq && container.classList.contains('show')) flash(copyBtn, '已复制');
    } catch { /* copyText 已负责错误 Toast */ }
    finally { copyBusy = false; }
  });
  shareBtn.addEventListener('click', async () => {
    if (typeof state.onShare !== 'function' || shareBusy) return;
    shareBusy = true;
    const seq = showSeq;
    try {
      const res = await state.onShare();
      const status = res && typeof res === 'object' ? res.status : (res === true ? 'shared' : '');
      if (seq !== showSeq || !container.classList.contains('show')) return;
      if (status === 'shared') flash(shareBtn, '已分享');
      else if (status === 'copied') flash(shareBtn, '已复制链接');
      // cancelled / failed 不闪;失败 Toast 由 copyText 负责
    } catch { /* 回调内已负责错误反馈 */ }
    finally { shareBusy = false; }
  });

  return { show, hide };
}
