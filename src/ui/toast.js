/**
 * 轻量 Toast:操作反馈条,替代「按钮点了没反应」的静默失败,也是错误反馈的可见出口。
 * 两个懒建宿主,共用 .toast-host 定位样式:
 *   #toast       role=status aria-live=polite   普通态
 *   #toast-alert role=alert  aria-live=assertive 错误态(tone='err')
 * 同文本 1.5s 内去重(同 tone);每宿主最多 3 条活跃项,超出的最旧项先退场再移除。
 */
const DEDUPE_MS = 1500;
const LEAVE_MS = 200; // CSS --dur-2(.18s) + 20ms 余量
const MAX_PER_HOST = 3;
const recent = new Map(); // `${tone}|${msg}` → 上次展示时间
let okHost = null;
let alertHost = null;

function ensureHost(tone) {
  const err = tone === 'err';
  let host = err ? alertHost : okHost;
  if (host && host.isConnected) return host;
  host = document.createElement('div');
  host.id = err ? 'toast-alert' : 'toast';
  host.className = 'toast-host';
  if (err) {
    host.setAttribute('role', 'alert');
    host.setAttribute('aria-live', 'assertive');
    host.setAttribute('aria-atomic', 'true');
  } else {
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    host.setAttribute('aria-atomic', 'false');
  }
  document.body.appendChild(host);
  if (err) alertHost = host;
  else okHost = host;
  return host;
}

/** 两宿主同锚点时,错误宿主让开普通宿主已占的高度(桌面向上,移动端向下,由 CSS 处理方向) */
function syncHostOffset() {
  if (!alertHost) return;
  const okActive = okHost && okHost.isConnected ? okHost.querySelectorAll('.toast-item:not(.leaving)').length : 0;
  const alertActive = alertHost.querySelectorAll('.toast-item:not(.leaving)').length;
  if (!okActive || !alertActive) {
    alertHost.style.setProperty('--toast-shift', '0px');
    return;
  }
  const h = okHost.getBoundingClientRect().height + 8;
  alertHost.style.setProperty('--toast-shift', `${Math.ceil(h)}px`);
}

function dismiss(item) {
  if (!item || item.classList.contains('leaving')) return;
  item.classList.add('leaving');
  item.classList.remove('show');
  setTimeout(() => {
    item.remove();
    syncHostOffset();
  }, LEAVE_MS);
}

export function toast(msg, { tone = 'ok', dur = 2400 } = {}) {
  const text = String(msg ?? '');
  if (!text) return;
  const now = performance.now();
  for (const [k, t] of recent) {
    if (now - t > DEDUPE_MS) recent.delete(k);
  }
  const key = `${tone}|${text}`;
  if (recent.has(key)) return;
  recent.set(key, now);

  const host = ensureHost(tone);
  const item = document.createElement('div');
  item.className = `toast-item ${tone}`;
  item.textContent = text;
  host.appendChild(item);

  // 每宿主最多 3 条活跃项:超出的最旧项先摘 .show,200ms 后移除
  const active = [...host.querySelectorAll('.toast-item:not(.leaving)')];
  if (active.length > MAX_PER_HOST) {
    for (let i = 0; i < active.length - MAX_PER_HOST; i++) dismiss(active[i]);
  }

  requestAnimationFrame(() => {
    if (item.isConnected) item.classList.add('show');
    syncHostOffset();
  });
  setTimeout(() => dismiss(item), dur);
}
