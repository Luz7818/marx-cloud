/**
 * 本地收藏(拾遗)持久化:对可被外部篡改的 localStorage 做容器类型、整数、范围校验与清洗回写。
 * 写失败时内存态仍生效,onPersistError 只回调一次。
 */
const KEY = 'marxcloud.favs.v1';

/**
 * @param {{total?:number, onPersistError?:(err:unknown)=>void}} [opts]
 */
export function initFavorites({ total = Infinity, onPersistError = null } = {}) {
  let stored = null;
  let parsed = null;
  try {
    stored = localStorage.getItem(KEY);
    if (stored != null) parsed = JSON.parse(stored);
  } catch {
    parsed = null;
  }

  const source = Array.isArray(parsed) ? parsed : [];
  const cleaned = [];
  const set = new Set();
  for (const n of source) {
    if (Number.isInteger(n) && n >= 0 && n < total && !set.has(n)) {
      set.add(n);
      cleaned.push(n);
    }
  }

  let notified = false;
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify([...set]));
      return true;
    } catch (err) {
      if (!notified) {
        notified = true;
        if (typeof onPersistError === 'function') {
          try { onPersistError(err); } catch { /* 回调异常不影响内存态 */ }
        }
      }
      return false;
    }
  }

  // 存储中已有值(哪怕坏 JSON / 非数组 / 含越界或重复整数)时清洗后回写
  const sameAsStored = stored != null && Array.isArray(parsed)
    && parsed.length === cleaned.length
    && cleaned.every((n, i) => parsed[i] === n);
  if (stored != null && !sameAsStored) save();

  return {
    has: (i) => set.has(i),
    list: () => [...set],
    toggle(i) {
      if (set.has(i)) set.delete(i); else set.add(i);
      save();
      return set.has(i);
    },
    clear() {
      set.clear();
      save();
    }
  };
}
