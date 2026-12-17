/**
 * 模态对话框公共工具:可聚焦元素枚举、Tab 焦点陷阱、背景 inert 逐元素锁定/解锁。
 * inert 约定:lockBackground 只记录并恢复自己改过的元素的原值,
 * 绝不统一清空 inert,避免把关闭态卡片 / 侧栏 / 观测台重新放回焦点序。
 */

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

/** 返回 root 内当前可见且可聚焦的元素(按 DOM 顺序). */
export function focusables(root) {
  if (!root) return [];
  return [...root.querySelectorAll(FOCUSABLE_SELECTOR)].filter((el) => {
    if (el.disabled || el.hidden) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    return el.getClientRects().length > 0;
  });
}

/**
 * 处理模态内 Tab 循环:只在首尾边界阻止默认行为并回绕.
 * 返回 true 表示已接管本次 Tab;非 Tab 键直接返回 false.
 */
export function trapTab(e, root) {
  if (!e || e.key !== 'Tab') return false;
  const list = focusables(root);
  if (!list.length) {
    e.preventDefault();
    if (root && typeof root.focus === 'function') root.focus({ preventScroll: true });
    return true;
  }
  const first = list[0];
  const last = list[list.length - 1];
  const active = document.activeElement;
  if (e.shiftKey) {
    if (active === first || !root.contains(active)) {
      e.preventDefault();
      last.focus({ preventScroll: true });
      return true;
    }
  } else if (active === last || !root.contains(active)) {
    e.preventDefault();
    first.focus({ preventScroll: true });
    return true;
  }
  return false;
}

/**
 * 锁定背景:逐元素保存 [el, prevInert] 并置 inert=true.
 * 重复元素只记录一次;返回记录数组,交给 unlockBackground 精确回滚.
 */
export function lockBackground(elements) {
  const entries = [];
  const seen = new Set();
  if (!elements) return entries;
  for (const el of elements) {
    if (!el || seen.has(el)) continue;
    seen.add(el);
    entries.push([el, el.inert]);
    el.inert = true;
  }
  return entries;
}

/** 解锁背景:只恢复 lockBackground 记录的每个元素原值,不做统一清空. */
export function unlockBackground(entries) {
  if (!Array.isArray(entries)) return;
  for (const entry of entries) {
    if (!entry) continue;
    const [el, prev] = entry;
    if (el) el.inert = !!prev;
  }
}
