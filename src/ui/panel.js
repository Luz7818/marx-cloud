import { figures, figureMap, groups } from '../data/figures.js';
import { avaHTML, hydrateAvas } from './avatar.js';
import { copyText } from './clipboard.js';
import { toast } from './toast.js';
import { esc } from './html.js';
import { matchFigure, searchQuotes, buildWorksIndex, filterWorks } from './search.js';
import { prefs } from './prefs.js';

const TAB_NAMES = ['figures', 'works', 'hunt'];
const cut = (s, n = 26) => {
  const str = String(s ?? '');
  return str.length > n ? str.slice(0, n) + '……' : str;
};
const birthYear = (f) => parseInt(f && f.years, 10) || 9999;
const reducedMotion = () => {
  try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
/** 命中词高亮:先按原文切分,每段 text 与 mark 均走 esc */
function highlightText(text, needle) {
  const src = String(text ?? '');
  const n = String(needle ?? '').trim();
  if (!n) return esc(src);
  let re;
  try { re = new RegExp(escapeRegExp(n), 'gi'); } catch { return esc(src); }
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(src))) {
    if (m[0].length === 0) { re.lastIndex++; continue; }
    out += esc(src.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>';
    last = m.index + m[0].length;
  }
  out += esc(src.slice(last));
  return out;
}
function staggerDelay(idx) {
  return idx < 10 ? `${(idx * 0.012).toFixed(3)}s` : '0s';
}

/**
 * 构建人物筛选侧栏:三个标签(思想家 / 著作 / 寻句)。
 * 思想家:分组可折叠(默认收起,搜索/选中自动展开)、点亮(头像 + 画像换装)、
 *          飞抵、语录目录、拾遗(可导出)、按年代排序。
 * 著作:全部出处按收录量排列(保留全局排名),展开看该著作下的语录。
 * 寻句:全文检索语录正文,真实总数 + 分页加载 + 键盘上下选择。
 * 保留旧类名钩子与 .panel-row.parentElement.dataset.fig 契约。
 * @param {HTMLElement} container
 * @param {{counts:Record<string,number>, quotes:Array, favs:Object,
 *          onFilter:Function, onSelect:Function, onPickQuote:Function,
 *          openPanel?:Function, onClosePanel?:Function}} opts
 */
export function buildPanel(container, {
  counts, quotes, favs, onFilter, onSelect, onPickQuote, openPanel, onClosePanel
}) {
  const total = quotes.length;
  const byFigure = {};
  quotes.forEach((q, i) => { (byFigure[q.f] ||= []).push(i); });
  const callFilter = (id) => { if (typeof onFilter === 'function') onFilter(id); };
  const callSelect = (id) => { if (typeof onSelect === 'function') onSelect(id); };

  // ---------- 头部:页眉 / 标签 / 人物搜索 / 排序 ----------
  const head = document.createElement('div');
  head.className = 'panel-head';
  head.innerHTML = `
    <div class="panel-grab">
      <span class="grab-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <button class="panel-close" type="button" aria-label="收起思想家列表">×</button>
    </div>
    <div class="panel-heading">
      <h2 class="panel-title">星表目录</h2>
      <span class="panel-latin">CATALOGUE · ${figures.length}</span>
    </div>
    <div class="panel-tabs" role="tablist" aria-label="目录页签">
      <button class="ptab active" id="tab-figures" data-tab="figures" type="button" role="tab" aria-selected="true" aria-controls="pane-figures" tabindex="0">思想家</button>
      <button class="ptab" id="tab-works" data-tab="works" type="button" role="tab" aria-selected="false" aria-controls="pane-works" tabindex="-1">著作</button>
      <button class="ptab" id="tab-hunt" data-tab="hunt" type="button" role="tab" aria-selected="false" aria-controls="pane-hunt" tabindex="-1">寻句</button>
    </div>
    <input class="panel-search" type="search" aria-label="搜索思想家" placeholder="搜索姓名 / 字号 / 国别…(回车飞抵)" autocomplete="off" />
    <div class="panel-title-row">
      <div class="panel-order" role="group" aria-label="思想家排序">
        <button type="button" data-sort="group" aria-pressed="true" tabindex="0">按分组</button>
        <button type="button" data-sort="year" aria-pressed="false" tabindex="-1">按年代</button>
      </div>
      <button class="panel-all" type="button">全部思想星</button>
    </div>
  `;
  container.appendChild(head);
  const search = head.querySelector('.panel-search');
  const titleRow = head.querySelector('.panel-title-row');
  const tabs = [...head.querySelectorAll('.ptab')];
  const tablist = head.querySelector('.panel-tabs');
  const sortBtns = [...head.querySelectorAll('.panel-order button')];
  const orderWrap = head.querySelector('.panel-order');
  const panelClose = head.querySelector('.panel-close');
  if (panelClose) panelClose.addEventListener('click', () => {
    if (typeof onClosePanel === 'function') onClosePanel();
  });

  const panes = {};
  for (const name of TAB_NAMES) {
    const p = document.createElement('div');
    p.className = 'tab-pane' + (name === 'figures' ? ' active' : '');
    p.dataset.pane = name;
    p.id = `pane-${name}`;
    p.setAttribute('role', 'tabpanel');
    p.setAttribute('aria-labelledby', `tab-${name}`);
    p.hidden = name !== 'figures';
    container.appendChild(p);
    panes[name] = p;
  }

  let currentTab = 'figures';
  function setTab(name, { persist = true } = {}) {
    if (!TAB_NAMES.includes(name)) name = 'figures';
    currentTab = name;
    tabs.forEach(b => {
      const on = b.dataset.tab === name;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    for (const [key, p] of Object.entries(panes)) {
      const on = key === name;
      p.classList.toggle('active', on);
      p.hidden = !on;
    }
    const isFig = name === 'figures';
    search.hidden = !isFig;
    titleRow.hidden = !isFig;
    if (persist) prefs.set('tab', name);
  }
  tabs.forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  tablist.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const cur = tabs.findIndex(b => b.dataset.tab === currentTab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (cur + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (cur - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    e.stopPropagation();
    const name = tabs[next].dataset.tab;
    setTab(name);
    tabs[next].focus();
  });

  // ---------- 点亮卡(当前选中人物的画像与简介) ----------
  const focusCard = document.createElement('div');
  focusCard.className = 'panel-focus';
  panes.figures.appendChild(focusCard);
  let focusToken = 0;
  let focusFigureId = null;

  function renderFocus(id) {
    const token = ++focusToken;
    if (!id || !figureMap[id]) {
      focusFigureId = null;
      focusCard.classList.remove('show');
      focusCard.innerHTML = '';
      return;
    }
    const f = figureMap[id];
    const list = byFigure[id] || [];
    const works = new Set(list.map(i => quotes[i] && quotes[i].w)).size;
    focusFigureId = id;
    focusCard.style.setProperty('--c', f.color);
    focusCard.innerHTML = `
      ${avaHTML(id, f.name, f.color, 'ava-lg')}
      <div class="pf-main">
        <b>${esc(f.name)}</b>
        <span class="pf-sub">${esc(f.years)} · ${esc(f.region)} · ${esc(f.role)}</span>
        <p class="pf-blurb">${esc(f.blurb)}</p>
        <span class="pf-meta">${counts[id] || 0} 句 · ${works} 部著作</span>
        <div class="pf-actions">
          ${list.length ? '<button class="pf-random" type="button" title="从这位思想家的语录里随机读一句">随机读一句</button>' : ''}
          <button class="pf-cancel" type="button" title="取消点亮,回到全部思想家">取消点亮</button>
        </div>
      </div>`;
    const rnd = focusCard.querySelector('.pf-random');
    if (rnd) rnd.addEventListener('click', () => {
      if (list.length && typeof onPickQuote === 'function') onPickQuote(list[(Math.random() * list.length) | 0]);
    });
    const cancel = focusCard.querySelector('.pf-cancel');
    if (cancel) cancel.addEventListener('click', () => {
      setActive(null);
      callFilter(null);
    });
    hydrateAvas(focusCard);
    // 切换已选人物时先摘 .show 再 rAF 加回以重播入场
    focusCard.classList.remove('show');
    requestAnimationFrame(() => {
      if (token !== focusToken || focusFigureId !== id) return;
      focusCard.classList.add('show');
    });
  }

  // ---------- 拾遗(本机收藏的句子) ----------
  const favBox = document.createElement('div');
  favBox.className = 'panel-favs';
  favBox.hidden = true;
  panes.figures.appendChild(favBox);
  let favClearTimer = 0;

  function validFavItems() {
    const ids = favs ? favs.list() : [];
    const items = [];
    for (const i of ids) {
      // 失效下标仅做防御性跳过;真正的清洗与回写在 initFavorites 读取时完成
      const q = quotes[i];
      if (!q) continue;
      const f = figureMap[q.f];
      if (!f) continue;
      items.push({ i, q, f });
    }
    return items;
  }

  function renderFavs() {
    clearTimeout(favClearTimer);
    favClearTimer = 0;
    const items = validFavItems();
    if (!items.length) {
      favBox.hidden = true;
      favBox.innerHTML = '';
      return;
    }
    favBox.hidden = false;
    favBox.innerHTML = `
      <div class="panel-group-label fav-head">
        <span class="fav-title">拾遗 <span class="fav-n">${items.length}</span></span>
        <span class="fav-actions">
          <button class="fav-export" type="button" title="把拾遗按人名排序导出为文本,复制到剪贴板" aria-label="导出拾遗中 ${items.length} 句到剪贴板">导出</button>
          <button class="fav-clear" type="button" aria-label="清空拾遗中 ${items.length} 句">清空</button>
        </span>
      </div>
      ${items.map(({ i, q, f }) => `
        <div class="fav-row" data-q="${i}">
          <button class="fav-main" type="button" title="${esc(q.t)} —— ${esc(f.name)}">
            <span class="dot" style="--c:${esc(f.color)}"></span>
            <span class="fav-text">${esc(cut(q.t, 22))}</span>
            <span class="fav-who">${esc(f.name.split('·').pop())}</span>
          </button>
          <button class="fav-del" type="button" aria-label="移除收藏:${esc(cut(q.t, 14))}" title="移除收藏">×</button>
        </div>`).join('')}
    `;
    favBox.querySelectorAll('.fav-row').forEach(row => {
      const idx = +row.dataset.q;
      const main = row.querySelector('.fav-main');
      if (main) main.addEventListener('click', () => {
        if (typeof onPickQuote === 'function') onPickQuote(idx);
      });
      const del = row.querySelector('.fav-del');
      if (del) del.addEventListener('click', (e) => {
        e.stopPropagation();
        if (favs) favs.toggle(idx);
        renderFavs();
      });
    });
    const clearBtn = favBox.querySelector('.fav-clear');
    if (clearBtn) clearBtn.addEventListener('click', () => {
      if (!clearBtn.dataset.armed) {
        clearBtn.dataset.armed = '1';
        clearBtn.textContent = '再点一次清空';
        clearBtn.classList.add('confirm');
        clearTimeout(favClearTimer);
        favClearTimer = setTimeout(() => {
          favClearTimer = 0;
          if (!clearBtn.isConnected) return;
          delete clearBtn.dataset.armed;
          clearBtn.textContent = '清空';
          clearBtn.classList.remove('confirm');
        }, 3000);
        return;
      }
      clearTimeout(favClearTimer);
      favClearTimer = 0;
      if (favs) favs.clear();
      renderFavs();
      toast('拾遗已清空');
    });
    const exportBtn = favBox.querySelector('.fav-export');
    if (exportBtn) exportBtn.addEventListener('click', async () => {
      const sorted = [...items].sort((a, b) =>
        a.f.name.localeCompare(b.f.name, 'zh') || a.i - b.i);
      const lines = sorted.map(({ q, f }, k) =>
        `${k + 1}. 「${q.t}」—— ${f.name}《${q.w}》${q.y ? `(${q.y})` : ''}`);
      await copyText(`【思想云 · 拾遗】\n${lines.join('\n')}`, { okMsg: `已复制 ${lines.length} 句拾遗` });
    });
    paintCurrent();
  }

  // ---------- 语录目录行(人物与著作共用) ----------
  function quotesListHTML(idxs) {
    return idxs.map(i => {
      const q = quotes[i];
      if (!q) return '';
      return `<button class="q-row" type="button" data-q="${i}" title="${esc(q.t)}${q.w ? ` —— ${esc(q.w)}` : ''}">
        <span class="q-num">${String(i + 1).padStart(3, '0')}</span>
        <span class="q-text">${esc(cut(q.t, 20))}</span>
        <span class="q-work">${esc(q.w || '')}</span>
      </button>`;
    }).join('');
  }
  function wireQuotes(box) {
    box.querySelectorAll('.q-row').forEach(r => {
      r.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (typeof onPickQuote === 'function') onPickQuote(+r.dataset.q);
      });
    });
  }
  function setCaretState(box, open) {
    const wrap = box.closest('.panel-row-wrap');
    if (wrap) {
      wrap.classList.toggle('open', open);
      const caret = wrap.querySelector('.row-caret');
      if (caret) {
        const fig = figureMap[wrap.dataset.fig];
        caret.setAttribute('aria-expanded', String(open));
        caret.setAttribute('aria-label', `${open ? '收起' : '展开'} ${fig ? fig.name : ''} 的语录目录`);
      }
    }
    const workWrap = box.closest('.work-row-wrap');
    if (workWrap) {
      workWrap.classList.toggle('open', open);
      const wbtn = workWrap.querySelector('.work-row');
      if (wbtn) wbtn.setAttribute('aria-expanded', String(open));
    }
  }
  function closeAllLists(except = null) {
    container.querySelectorAll('.row-quotes').forEach(box => {
      if (box === except) return;
      box.classList.remove('open');
      delete box.dataset.open;
      box.inert = true;
      box.setAttribute('aria-hidden', 'true');
      setCaretState(box, false);
    });
  }
  /**
   * 展开/收起语录目录。
   * force 为真时:目标已展开也保持展开并重渲染(其他目录关闭),修复「人物全集」反向收起。
   */
  function expandQuotes(box, idxs, { force = false } = {}) {
    if (!box) return;
    const isOpen = box.classList.contains('open');
    if (isOpen && !force) { closeAllLists(); return; }
    closeAllLists(box);
    box.classList.add('open');
    box.dataset.open = '1';
    box.inert = false;
    box.removeAttribute('aria-hidden');
    const inner = box.querySelector('.row-quotes-in') || box;
    inner.innerHTML = quotesListHTML(idxs);
    wireQuotes(inner);
    setCaretState(box, true);
    paintCurrent();
  }

  // ---------- 人物分组(可折叠:默认收起,搜索/选中自动展开) ----------
  // 语录不足 MERGE_BELOW 的人物并入各组末尾的「其他思想家」折叠行,不再单独列出
  const MERGE_BELOW = 6;
  const wraps = [];
  const minorWraps = [];
  const groupSections = [];
  const wrapHome = new Map();
  let groupNo = 0;

  // 展开瞬间给 rowIn 一个短窗口:错峰只播一次,筛选 / 清空时不重播整组动画
  const animTimers = new WeakMap();
  function flashRowsOpen(node) {
    if (!node) return;
    node.classList.add('just-open');
    const prev = animTimers.get(node);
    if (prev) clearTimeout(prev);
    animTimers.set(node, setTimeout(() => {
      node.classList.remove('just-open');
      animTimers.delete(node);
    }, 380)); // --dur-3(.24s) + 最大延迟 .108s + 余量
  }
  function setGroupOpen(sec, open) {
    if (!sec) return;
    const was = sec.classList.contains('open');
    open = !!open;
    sec.classList.toggle('open', open);
    if (open && !was) flashRowsOpen(sec);
    else if (!open) sec.classList.remove('just-open');
    const headBtn = sec.querySelector('.panel-group-head');
    if (headBtn) headBtn.setAttribute('aria-expanded', String(open));
    const body = sec.querySelector('.panel-group-body');
    if (body) body.inert = !open;
  }
  function setMinorOpen(mw, open) {
    if (!mw) return;
    const was = mw.classList.contains('open');
    open = !!open;
    mw.classList.toggle('open', open);
    if (open && !was) flashRowsOpen(mw);
    else if (!open) mw.classList.remove('just-open');
    const btn = mw.querySelector('.minor-toggle');
    if (btn) btn.setAttribute('aria-expanded', String(open));
    const box = mw.querySelector('.minor-box');
    if (box) box.inert = !open;
  }

  for (const g of groups) {
    // 组内按生卒年升序:让每个分组读起来是一条时间线(只改显示顺序,不动 figures 数组)
    const figs = figures.filter(f => f.group === g.key).sort((a, b) => birthYear(a) - birthYear(b));
    if (!figs.length) continue;
    groupNo++;
    const sec = document.createElement('div');
    sec.className = 'panel-group';
    sec.dataset.group = g.key;
    sec.style.setProperty('--c', g.color);
    const gQuotes = figs.reduce((a, f) => a + (counts[f.id] || 0), 0);
    const bodyId = `grp-${g.key}`;
    sec.innerHTML = `
      <button class="panel-group-head" type="button" aria-expanded="false" aria-controls="${esc(bodyId)}" title="${esc(g.label)} · ${esc(g.era)} — ${esc(g.desc)}(展开 / 收起)">
        <span class="gh-num" aria-hidden="true">${String(groupNo).padStart(2, '0')}</span>
        <span class="gh-chip" aria-hidden="true"></span>
        <span class="gh-dot" aria-hidden="true"></span>
        <span class="gh-caret" aria-hidden="true">▸</span>
        <span class="gh-label">${esc(g.label)}</span>
        <span class="gh-era">${esc(g.era)}</span>
        <span class="gh-count">${figs.length} 位 · ${gQuotes} 句</span>
      </button>
      <div class="gh-desc">${esc(g.desc)}</div>
      <div class="panel-group-body" id="${esc(bodyId)}" inert><div class="panel-group-inner"></div></div>
    `;
    const bodyInner = sec.querySelector('.panel-group-inner');
    sec.querySelector('.panel-group-head').addEventListener('click', () => {
      setGroupOpen(sec, !sec.classList.contains('open'));
    });
    let rowIdx = 0;
    const buildRow = (f, parent, minor) => {
      const list = byFigure[f.id] || [];
      const row = document.createElement('div');
      row.className = 'panel-row-wrap' + (minor ? ' minor-row' : '');
      row.dataset.fig = f.id;
      // 行错峰仅前 10 行写 --d(0/12…108ms),第 11 行起 0s;分组高度由 grid 过渡
      row.style.setProperty('--d', staggerDelay(rowIdx++));
      const listId = `qlist-${f.id}`;
      row.innerHTML = `
        <button class="panel-row" type="button" title="${esc(f.name)}(${esc(f.en)}) · ${esc(f.blurb)}">
          ${avaHTML(f.id, f.name, f.color, 'ava-sm')}
          <span class="row-main">
            <span class="row-name">${esc(f.name)}</span>
            <span class="row-years">${esc(f.years)} · ${esc(f.region)}</span>
            <span class="row-status" hidden></span>
          </span>
          <span class="row-count">${counts[f.id] || 0}</span>
        </button>
        ${list.length ? `<button class="row-caret" type="button" aria-expanded="false" aria-controls="${esc(listId)}" aria-label="展开 ${esc(f.name)} 的语录目录">▸</button>` : ''}
        <div class="row-quotes" id="${esc(listId)}" inert aria-hidden="true"><div class="row-quotes-in"></div></div>
      `;
      const btn = row.querySelector('.panel-row');
      btn.addEventListener('click', () => {
        const active = btn.classList.contains('active');
        setActive(null);
        closeAllLists();
        openWorks.clear();
        if (!active) {
          setActive(f.id);
          callFilter(f.id);
          callSelect(f.id);
        } else {
          callFilter(null);
        }
      });
      const caret = row.querySelector('.row-caret');
      if (caret && list.length) {
        caret.addEventListener('click', (e) => {
          e.stopPropagation();
          openWorks.clear();
          expandQuotes(row.querySelector('.row-quotes'), list);
        });
      }
      parent.appendChild(row);
      wraps.push(row);
      wrapHome.set(row, parent);
    };

    const minorFigs = figs.filter(f => (counts[f.id] || 0) < MERGE_BELOW);
    for (const f of figs) {
      if ((counts[f.id] || 0) >= MERGE_BELOW) buildRow(f, bodyInner, false);
    }
    if (minorFigs.length) {
      const minorQuotes = minorFigs.reduce((a, f) => a + (counts[f.id] || 0), 0);
      const minYear = Math.min(...minorFigs.map(f => birthYear(f)));
      const mw = document.createElement('div');
      mw.className = 'panel-minor-wrap';
      mw.dataset.minyear = String(minYear);
      const boxId = `minor-${g.key}`;
      mw.innerHTML = `
        <button class="panel-row minor-toggle" type="button" aria-expanded="false" aria-controls="${esc(boxId)}">
          <span class="row-main">
            <span class="row-name">其他思想家 · ${minorFigs.length} 位</span>
            <span class="row-years">${minorQuotes} 句 · 展开查看</span>
          </span>
          <span class="row-caret" aria-hidden="true">▸</span>
        </button>
        <div class="minor-box" id="${esc(boxId)}" inert><div class="minor-inner"></div></div>
      `;
      const boxInner = mw.querySelector('.minor-inner');
      for (const f of minorFigs) buildRow(f, boxInner, true);
      mw.querySelector('.minor-toggle').addEventListener('click', () => {
        setMinorOpen(mw, !mw.classList.contains('open'));
      });
      bodyInner.appendChild(mw);
      mw._home = bodyInner;
      minorWraps.push(mw);
    }
    panes.figures.appendChild(sec);
    groupSections.push(sec);
  }

  // ---------- 排序:按分组 / 按年代(世纪小标 + 平铺容器,不改数据数组) ----------
  let yearMode = false;
  const flat = document.createElement('div');
  flat.className = 'panel-flat';
  flat.hidden = true;

  function flatNodeYear(node) {
    if (node.dataset.fig) return birthYear(figureMap[node.dataset.fig]);
    if (node.dataset.minyear) return +node.dataset.minyear;
    return 9999;
  }
  function applyFlatStagger() {
    let n = 0;
    flat.querySelectorAll('.panel-row-wrap').forEach(w => {
      w.style.setProperty('--d', staggerDelay(n++));
    });
  }
  function syncSortUI() {
    const current = yearMode ? 'year' : 'group';
    sortBtns.forEach(btn => {
      const on = btn.dataset.sort === current;
      btn.setAttribute('aria-pressed', String(on));
      btn.classList.toggle('active', on);
      btn.tabIndex = on ? 0 : -1;
    });
  }
  function enterYearMode() {
    const items = [
      ...wraps.filter(w => !w.classList.contains('minor-row')).map(w => ({ node: w, year: flatNodeYear(w) })),
      ...minorWraps.map(mw => ({ node: mw, year: flatNodeYear(mw) }))
    ].sort((a, b) => a.year - b.year);
    flat.innerHTML = '';
    let lastCentury = null;
    for (const { node, year } of items) {
      const century = year < 9000 ? Math.floor(year / 100) + 1 : null;
      if (century != null && century !== lastCentury) {
        const h = document.createElement('div');
        h.className = 'flat-era';
        h.textContent = `${century} 世纪`;
        flat.appendChild(h);
        lastCentury = century;
      }
      flat.appendChild(node);
    }
    const firstGroup = panes.figures.querySelector('.panel-group');
    if (firstGroup) panes.figures.insertBefore(flat, firstGroup);
    else panes.figures.appendChild(flat);
    flat.hidden = false;
    container.classList.add('yearmode');
    applyFlatStagger();
    flashRowsOpen(flat);
  }
  function exitYearMode() {
    wraps.forEach(w => wrapHome.get(w).appendChild(w));
    minorWraps.forEach(mw => {
      if (mw._home) mw._home.appendChild(mw);
      setMinorOpen(mw, mw.classList.contains('open'));
    });
    flat.querySelectorAll('.flat-era').forEach(h => h.remove());
    flat.hidden = true;
    flat.remove();
    container.classList.remove('yearmode');
  }
  function setYearMode(on, { persist = true, saveScroll = true, refilter = true } = {}) {
    on = !!on;
    if (on === yearMode) { syncSortUI(); return; }
    const savedScroll = saveScroll ? container.scrollTop : 0;
    yearMode = on;
    if (on) enterYearMode();
    else exitYearMode();
    syncSortUI();
    if (refilter) {
      applyFilter();
      container.scrollTop = savedScroll;
    }
    if (persist) prefs.set('sort', on ? 'year' : 'group');
  }
  sortBtns.forEach(btn => btn.addEventListener('click', () => {
    setYearMode(btn.dataset.sort === 'year');
  }));
  orderWrap.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const cur = sortBtns.findIndex(b => b.dataset.sort === (yearMode ? 'year' : 'group'));
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (cur + 1) % sortBtns.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (cur - 1 + sortBtns.length) % sortBtns.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = sortBtns.length - 1;
    if (next < 0) return;
    e.preventDefault();
    e.stopPropagation();
    const mode = sortBtns[next].dataset.sort;
    setYearMode(mode === 'year');
    sortBtns[next].focus();
  });

  const foot = document.createElement('div');
  foot.className = 'panel-foot';
  foot.innerHTML = `
    <span>${figures.length} 位思想家 · ${total} 句</span>
    <span class="foot-dots">${groups.map(g => `<span class="dot" style="--c:${esc(g.color)}" title="${esc(g.label)}"></span>`).join('')}</span>
  `;
  container.appendChild(foot);

  // ---------- 选中 / 点亮 ----------
  function setActive(id) {
    container.querySelectorAll('.panel-row').forEach(r => {
      const on = r.parentElement && r.parentElement.dataset.fig === id;
      r.classList.toggle('active', on);
      if (on) r.setAttribute('aria-current', 'true');
      else r.removeAttribute('aria-current');
    });
    container.classList.toggle('filtering', !!id);
    renderFocus(id);
    // 选中即展开所在分组 / 折叠行;清选时不强行收起(保持用户的浏览状态)
    if (id) {
      const wrap = wraps.find(w => w.dataset.fig === id);
      if (wrap) {
        const mw = wrap.closest('.panel-minor-wrap');
        if (mw) setMinorOpen(mw, true);
        const sec = wrap.closest('.panel-group');
        if (sec) setGroupOpen(sec, true);
      }
    }
  }

  function select(id) {
    setActive(id);
    callFilter(id);
    callSelect(id);
  }

  /** 卡片「人物全集」入口:切回思想家页、清搜索、强制展开目标目录并滚动 */
  function openFigure(id) {
    if (!id || !figureMap[id]) return;
    setTab('figures');
    if (typeof openPanel === 'function') openPanel();
    if (search.value.trim()) {
      clearTimeout(searchTimer);
      searchTimer = 0;
      search.value = '';
      applyFilter();
    }
    const wrap = wraps.find(w => w.dataset.fig === id);
    let needsExpand = false;
    if (wrap) {
      const mw = wrap.closest('.panel-minor-wrap');
      if (mw) {
        if (!mw.classList.contains('open')) needsExpand = true;
        setMinorOpen(mw, true);
      }
      const sec = wrap.closest('.panel-group');
      if (sec) {
        if (!sec.classList.contains('open')) needsExpand = true;
        setGroupOpen(sec, true);
      }
    }
    setActive(id);
    callFilter(id);
    callSelect(id);
    if (wrap) {
      const list = byFigure[id] || [];
      const box = wrap.querySelector('.row-quotes');
      if (box && list.length) {
        openWorks.clear();
        expandQuotes(box, list, { force: true });
      }
      // 分组 / 折叠行正在用 grid 展开时等过渡结束再滚动,避免按半展开布局定位到错误位置
      const reduced = reducedMotion();
      const delay = reduced ? 0 : (needsExpand ? 300 : 30);
      setTimeout(() => {
        if (!wrap.isConnected) return;
        wrap.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
      }, delay);
    }
  }

  // ---------- 人物搜索(姓名/英文/国别/身份/别名,防抖 + IME 守卫) ----------
  const emptyBox = document.createElement('div');
  emptyBox.className = 'fig-empty';
  emptyBox.hidden = true;
  panes.figures.appendChild(emptyBox);
  let savedGroupOpen = null;
  let savedMinorOpen = null;
  let searchTimer = 0;
  let searchingTimer = 0;
  let composing = false;

  function setFigureEmpty(q) {
    if (!q) {
      emptyBox.hidden = true;
      emptyBox.innerHTML = '';
      return;
    }
    emptyBox.hidden = false;
    emptyBox.innerHTML = `
      <div class="empty" role="status">
        <div class="empty-title">没有找到「${esc(q)}」</div>
        <div class="empty-desc">试试人物姓名、国别或著作关键词</div>
        <button class="empty-act" type="button">清除搜索</button>
      </div>`;
    const act = emptyBox.querySelector('.empty-act');
    if (act) act.addEventListener('click', clearFigureSearch);
  }
  function clearFigureSearch() {
    clearTimeout(searchTimer);
    searchTimer = 0;
    search.value = '';
    applyFilter();
    search.focus();
  }
  function applyFilter() {
    const raw = search.value;
    const q = raw.trim();
    const hasQ = !!q;
    // q 变化时给容器加 .searching(CSS 禁用 rowIn,180ms 后移除)
    container.classList.add('searching');
    clearTimeout(searchingTimer);
    searchingTimer = setTimeout(() => {
      searchingTimer = 0;
      container.classList.remove('searching');
    }, 180);
    container.classList.toggle('filtered', hasQ);

    if (hasQ && savedGroupOpen === null) {
      savedGroupOpen = new Set(groupSections.filter(sec => sec.classList.contains('open')));
      savedMinorOpen = new Map(minorWraps.map(mw => [mw, mw.classList.contains('open')]));
    }
    if (!hasQ && savedGroupOpen !== null) {
      const openSet = savedGroupOpen;
      const minorMap = savedMinorOpen || new Map();
      savedGroupOpen = null;
      savedMinorOpen = null;
      groupSections.forEach(sec => setGroupOpen(sec, openSet.has(sec)));
      minorWraps.forEach(mw => setMinorOpen(mw, minorMap.get(mw) === true));
    }

    for (const wrap of wraps) {
      const f = figureMap[wrap.dataset.fig];
      const hit = !hasQ || matchFigure(f, q);
      if (wrap.hidden !== !hit) wrap.hidden = !hit;
    }
    minorWraps.forEach(mw => {
      const hit = !hasQ || [...mw.querySelectorAll('.panel-row-wrap')].some(r => !r.hidden);
      mw.hidden = !hit;
      if (hasQ && hit) setMinorOpen(mw, true);
    });
    groupSections.forEach(sec => {
      const hit = !hasQ || [...sec.querySelectorAll('.panel-row-wrap')].some(r => !r.hidden);
      sec.hidden = !hit;
      if (hasQ && hit) setGroupOpen(sec, true);
    });

    const anyHit = !hasQ || wraps.some(w => !w.hidden) || minorWraps.some(mw => !mw.hidden);

    if (yearMode) {
      flat.hidden = hasQ && !anyHit;
      const headings = [...flat.querySelectorAll('.flat-era')];
      headings.forEach(h => {
        if (!hasQ) { h.hidden = false; return; }
        let has = false;
        let n = h.nextElementSibling;
        while (n && !n.classList.contains('flat-era')) {
          if (!n.hidden) { has = true; break; }
          n = n.nextElementSibling;
        }
        h.hidden = !has;
      });
    } else {
      flat.hidden = true;
    }
    setFigureEmpty(hasQ && !anyHit ? q : '');
  }
  search.addEventListener('compositionstart', () => { composing = true; });
  search.addEventListener('compositionend', () => {
    composing = false;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { searchTimer = 0; applyFilter(); }, 120);
  });
  search.addEventListener('input', () => {
    if (composing) return;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { searchTimer = 0; applyFilter(); }, 120);
  });
  search.addEventListener('keydown', (e) => {
    if (e.isComposing || composing) return;
    if (e.key === 'Escape') {
      // 三个搜索框统一:Esc 清空 + 失焦,然后冒泡给全局分发器按 overlay 栈关层
      clearTimeout(searchTimer);
      searchTimer = 0;
      if (search.value) {
        search.value = '';
        applyFilter();
      }
      search.blur();
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    clearTimeout(searchTimer);
    searchTimer = 0;
    applyFilter();
    const first = firstVisibleRow();
    if (first) select(first.dataset.fig);
  });

  function rowDisplayVisible(row) {
    if (!row || row.hidden) return false;
    if (row.closest('[hidden]')) return false;
    if (yearMode) {
      if (!flat.contains(row)) return false;
    } else {
      const grp = row.closest('.panel-group');
      if (grp && (!grp.classList.contains('open') || grp.hidden)) return false;
    }
    const mw = row.closest('.panel-minor-wrap');
    if (mw && (!mw.classList.contains('open') || mw.hidden)) return false;
    return true;
  }
  function firstVisibleRow() {
    const rows = yearMode
      ? [...flat.querySelectorAll('.panel-row-wrap')]
      : groupSections.flatMap(sec => [...sec.querySelectorAll('.panel-row-wrap')]);
    return rows.find(rowDisplayVisible) || null;
  }

  head.querySelector('.panel-all').addEventListener('click', () => {
    setActive(null);
    callFilter(null);
  });

  // ---------- 著作(全局 rank / 分页 120 / 展开状态恢复) ----------
  const works = buildWorksIndex(quotes);
  panes.works.innerHTML = `
    <input class="panel-wsearch" type="search" aria-label="筛选著作" placeholder="在 ${works.length} 部著作中筛选…" autocomplete="off" />
    <div class="panel-group-label">著作 · 按收录量</div>
    <div class="works-list"></div>
    <div class="works-foot" hidden></div>
  `;
  const worksInput = panes.works.querySelector('.panel-wsearch');
  const worksList = panes.works.querySelector('.works-list');
  const worksFoot = panes.works.querySelector('.works-foot');
  const openWorks = new Set();
  let worksLimit = 120;
  let worksComposing = false;

  function renderWorks() {
    const raw = worksInput.value;
    const q = raw.trim();
    const { total: totalWorks, shown } = filterWorks(works, q, { limit: worksLimit });
    if (!shown.length) {
      worksList.innerHTML = '';
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.setAttribute('role', 'status');
      empty.innerHTML = `
        <div class="empty-title">没有匹配的著作</div>
        <div class="empty-desc">试试书名中的其他关键词</div>
        <button class="empty-act" type="button">清除筛选</button>`;
      const act = empty.querySelector('.empty-act');
      if (act) act.addEventListener('click', () => {
        worksInput.value = '';
        worksLimit = 120;
        renderWorks();
        worksInput.focus();
      });
      worksList.appendChild(empty);
      worksFoot.hidden = true;
      worksFoot.innerHTML = '';
      return;
    }
    worksList.innerHTML = '';
    const workWraps = [];
    for (const w of shown) {
      const wrap = document.createElement('div');
      wrap.className = 'work-row-wrap';
      wrap.dataset.work = w.w;
      wrap.innerHTML = `
        <button class="work-row" type="button" title="${esc(w.w)}" aria-expanded="false" aria-controls="wq-${w.rank}">
          <span class="work-rank">${String(w.rank).padStart(2, '0')}</span>
          <span class="work-name">${esc(w.w)}</span>
          <span class="work-meta">${w.idxs.length} 句 · ${w.figs.length} 人</span>
          <span class="row-caret" aria-hidden="true">▸</span>
        </button>
        <div class="row-quotes" id="wq-${w.rank}" inert aria-hidden="true"><div class="row-quotes-in"></div></div>`;
      const rowBtn = wrap.querySelector('.work-row');
      rowBtn.addEventListener('click', () => {
        const box = wrap.querySelector('.row-quotes');
        if (box.classList.contains('open')) {
          openWorks.delete(w.w);
          closeAllLists();
        } else {
          openWorks.clear();
          openWorks.add(w.w);
          expandQuotes(box, w.idxs, { force: true });
        }
      });
      worksList.appendChild(wrap);
      workWraps.push({ wrap, w });
    }
    // 筛选变化后按 openWorks Set 恢复已展开著作目录
    if (openWorks.size) {
      for (const { wrap, w } of workWraps) {
        if (openWorks.has(w.w)) expandQuotes(wrap.querySelector('.row-quotes'), w.idxs, { force: true });
      }
    }
    worksFoot.hidden = false;
    worksFoot.innerHTML = `
      <span class="works-count">显示前 ${shown.length} / 共 ${totalWorks} 部</span>
      <button class="works-more" type="button" ${shown.length < totalWorks ? '' : 'hidden'} aria-label="加载更多著作">加载更多</button>`;
    const more = worksFoot.querySelector('.works-more');
    if (more) more.addEventListener('click', () => {
      worksLimit += 120;
      renderWorks();
      const nextMore = worksFoot.querySelector('.works-more');
      if (nextMore && !nextMore.hidden) nextMore.focus();
    });
    paintCurrent();
  }
  worksInput.addEventListener('compositionstart', () => { worksComposing = true; });
  worksInput.addEventListener('compositionend', () => {
    worksComposing = false;
    worksLimit = 120;
    renderWorks();
  });
  worksInput.addEventListener('input', () => {
    if (worksComposing) return;
    worksLimit = 120;
    renderWorks();
  });
  worksInput.addEventListener('keydown', (e) => {
    if (e.isComposing || worksComposing || e.key !== 'Escape') return;
    if (worksInput.value) {
      worksInput.value = '';
      worksLimit = 120;
      renderWorks();
    }
    worksInput.blur();
  });

  // ---------- 寻句(真实总数 / mark 高亮 / 分页 100 / 键盘上下选择) ----------
  panes.hunt.innerHTML = `
    <input class="panel-hsearch" type="search" aria-label="搜索语录" placeholder="在 ${total} 句经典中寻找…" autocomplete="off" />
    <div class="hunt-tip">输入关键词,如「改变世界」「人民」「钢铁」——回车或停顿即查</div>
    <div class="hunt-list"></div>
  `;
  const huntInput = panes.hunt.querySelector('.panel-hsearch');
  const huntTip = panes.hunt.querySelector('.hunt-tip');
  const huntList = panes.hunt.querySelector('.hunt-list');
  let huntTimer = 0;
  let huntComposing = false;
  let huntLimit = 100;
  let huntActive = -1;
  let lastHuntQuery = '';

  function clearHuntSearch() {
    clearTimeout(huntTimer);
    huntTimer = 0;
    huntInput.value = '';
    huntActive = -1;
    lastHuntQuery = '';
    huntLimit = 100;
    renderHunt();
    huntInput.focus();
  }
  function renderHunt() {
    const raw = huntInput.value;
    const q = raw.trim();
    if (!q) {
      lastHuntQuery = '';
      huntActive = -1;
      huntLimit = 100;
      if (huntTip) huntTip.hidden = false;
      huntList.innerHTML = '';
      return;
    }
    if (q !== lastHuntQuery) {
      lastHuntQuery = q;
      huntLimit = 100;
      huntActive = -1;
    }
    if (huntTip) huntTip.hidden = true;
    const { total: totalHits, hits } = searchQuotes(quotes, figures, q, { limit: huntLimit });
    if (!totalHits) {
      huntList.innerHTML = `
        <div class="empty" role="status">
          <div class="empty-title">没有找到含「${esc(q)}」的语录</div>
          <div class="empty-desc">试试更短的关键词,或搜索人物姓名与著作名</div>
          <button class="empty-act" type="button">清除搜索</button>
        </div>`;
      const act = huntList.querySelector('.empty-act');
      if (act) act.addEventListener('click', clearHuntSearch);
      return;
    }
    const rowsHtml = hits.map((i, k) => {
      const qq = quotes[i];
      const f = figureMap[qq.f];
      return `<button class="hunt-row${k === huntActive ? ' active' : ''}" type="button" data-q="${i}" title="${esc(qq.t)}">
        <span class="dot" style="--c:${esc(f ? f.color : '#8b93a6')}"></span>
        <span class="q-text">${highlightText(qq.t, q)}</span>
        <span class="fav-who">${esc(f ? f.name.split('·').pop() : '')}</span>
      </button>`;
    }).join('');
    huntList.innerHTML = `
      <div class="hunt-count">命中 ${totalHits} 句 · 显示前 ${hits.length}</div>
      ${rowsHtml}
      <div class="works-foot hunt-foot">
        <span class="works-count">显示前 ${hits.length} / 共 ${totalHits} 句</span>
        <button class="works-more" type="button" ${hits.length < totalHits ? '' : 'hidden'} aria-label="加载更多语录">加载更多</button>
      </div>`;
    huntList.querySelectorAll('.hunt-row').forEach(r => {
      r.addEventListener('click', () => {
        if (typeof onPickQuote === 'function') onPickQuote(+r.dataset.q);
      });
    });
    const more = huntList.querySelector('.works-more');
    if (more) more.addEventListener('click', () => {
      huntLimit += 100;
      renderHunt();
      const nextMore = huntList.querySelector('.works-more');
      if (nextMore && !nextMore.hidden) nextMore.focus();
    });
    paintCurrent();
  }
  function moveHuntActive(delta) {
    const rows = [...huntList.querySelectorAll('.hunt-row')];
    if (!rows.length) return;
    if (huntActive < 0) huntActive = delta > 0 ? 0 : rows.length - 1;
    else huntActive = Math.max(0, Math.min(rows.length - 1, huntActive + delta));
    rows.forEach((r, k) => r.classList.toggle('active', k === huntActive));
    rows[huntActive].scrollIntoView({ block: 'nearest' });
  }
  huntInput.addEventListener('compositionstart', () => { huntComposing = true; });
  huntInput.addEventListener('compositionend', () => {
    huntComposing = false;
    clearTimeout(huntTimer);
    huntTimer = setTimeout(() => { huntTimer = 0; renderHunt(); }, 180);
  });
  huntInput.addEventListener('input', () => {
    if (huntComposing) return;
    clearTimeout(huntTimer);
    huntTimer = setTimeout(() => { huntTimer = 0; renderHunt(); }, 180);
  });
  huntInput.addEventListener('keydown', (e) => {
    if (e.isComposing || huntComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!huntInput.value.trim()) return;
      e.preventDefault();
      clearTimeout(huntTimer);
      huntTimer = 0;
      if (!huntList.querySelector('.hunt-row')) renderHunt();
      moveHuntActive(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(huntTimer);
      huntTimer = 0;
      renderHunt();
      const rows = [...huntList.querySelectorAll('.hunt-row')];
      if (!rows.length) return;
      const pick = rows[huntActive >= 0 && huntActive < rows.length ? huntActive : 0];
      if (pick && typeof onPickQuote === 'function') onPickQuote(+pick.dataset.q);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      // 不拦截冒泡:清空并失焦后与另外两个搜索框一样交由全局分发器关最上层
      clearHuntSearch();
      huntInput.blur();
    }
  });

  // ---------- 当前语录标记(语录目录 / 寻句 / 拾遗) ----------
  let currentQuote = -1;
  function inOpenRegion(el) {
    if (!el || !el.isConnected) return false;
    if (el.closest('[hidden]')) return false;
    const rq = el.closest('.row-quotes');
    if (rq && !rq.classList.contains('open')) return false;
    const mw = el.closest('.panel-minor-wrap');
    if (mw && (!mw.classList.contains('open') || mw.hidden)) return false;
    const grp = el.closest('.panel-group');
    if (grp && (!grp.classList.contains('open') || grp.hidden)) return false;
    if (yearMode && grp) return false;
    return el.getClientRects().length > 0;
  }
  function applyCurrentMark(scroll) {
    container.querySelectorAll('.q-row.current, .hunt-row.current, .fav-row.current').forEach(el => {
      el.classList.remove('current');
      el.removeAttribute('aria-current');
    });
    if (!Number.isInteger(currentQuote) || currentQuote < 0) return;
    const sel = `.q-row[data-q="${currentQuote}"], .hunt-row[data-q="${currentQuote}"], .fav-row[data-q="${currentQuote}"]`;
    const els = [...container.querySelectorAll(sel)];
    els.forEach(el => {
      el.classList.add('current');
      el.setAttribute('aria-current', 'true');
    });
    if (scroll && document.body.classList.contains('panel-open')) {
      const target = els.find(inOpenRegion);
      if (target) target.scrollIntoView({ block: 'nearest' });
    }
  }
  function paintCurrent() { applyCurrentMark(false); }
  function markQuote(i) {
    currentQuote = Number.isInteger(i) ? i : -1;
    applyCurrentMark(true);
  }

  // ---------- 按需肖像装入状态(单一活动 loading 行) ----------
  let loadingFigureId = null;
  function applyRowStatus(id, status) {
    const wrap = wraps.find(w => w.dataset.fig === id);
    if (!wrap) return;
    const st = wrap.querySelector('.row-status');
    if (st) {
      if (status === 'loading') {
        st.textContent = '装入肖像…';
        st.hidden = false;
        st.classList.remove('err');
      } else if (status === 'error') {
        st.textContent = '肖像加载失败';
        st.hidden = false;
        st.classList.add('err');
      } else {
        st.textContent = '';
        st.hidden = true;
        st.classList.remove('err');
      }
    }
    wrap.setAttribute('aria-busy', String(status === 'loading'));
  }
  function setFigureStatus(id, status) {
    status = status === 'loading' || status === 'error' ? status : '';
    if (status === 'loading' && loadingFigureId && loadingFigureId !== id) {
      applyRowStatus(loadingFigureId, '');
    }
    if (status === 'loading') loadingFigureId = id;
    else if (loadingFigureId === id) loadingFigureId = null;
    applyRowStatus(id, status);
  }

  // ---------- 聚焦当前页签搜索框 ----------
  function focusSearch() {
    let input = search;
    if (currentTab === 'works') input = worksInput;
    else if (currentTab === 'hunt') input = huntInput;
    if (!input) return;
    input.focus();
    if (typeof input.select === 'function') input.select();
  }

  // ---------- 初始化:读取偏好 / 渲染收藏与著作 ----------
  hydrateAvas(container);
  const initialTab = prefs.get('tab');
  setTab(TAB_NAMES.includes(initialTab) ? initialTab : 'figures', { persist: false });
  renderFavs();
  renderWorks();
  if (prefs.get('sort') === 'year') {
    setYearMode(true, { persist: false, saveScroll: false, refilter: false });
  } else {
    syncSortUI();
  }

  return { select, renderFavs, openFigure, setTab, focusSearch, markQuote, setFigureStatus };
}
