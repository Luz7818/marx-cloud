/**
 * 纯函数检索与著作索引(不碰 DOM)。
 * 人物检索:姓名 / 英文 / 国别 / 身份 / 别名;
 * 语录检索:正文 t / 出处 w / 人物 name / en / aka,先完整统计总数再按 limit 截取;
 * 著作索引:按收录量降序、同量按 localeCompare('zh') 稳定排序,保留全局 1 起 rank。
 */

function lowerText(v) {
  return typeof v === 'string' ? v.toLowerCase() : '';
}

export function figureHaystack(f) {
  if (!f || typeof f !== 'object') return '';
  const aka = Array.isArray(f.aka) ? f.aka : [];
  return [f.name, f.en, f.region, f.role, ...aka]
    .map(lowerText)
    .filter(Boolean)
    .join(' ');
}

export function matchFigure(f, q) {
  const needle = lowerText(String(q ?? '')).trim();
  if (!needle) return true;
  return figureHaystack(f).includes(needle);
}

/**
 * @param {Array} quotes
 * @param {Array|Map} figures
 * @param {string} q
 * @param {{limit?:number}} [opts]
 * @returns {{total:number, hits:number[]}}
 */
export function searchQuotes(quotes, figures, q, { limit = 100 } = {}) {
  const needle = String(q ?? '').trim().toLowerCase();
  if (!needle || !Array.isArray(quotes)) return { total: 0, hits: [] };
  const figHay = new Map();
  const figList = figures instanceof Map ? [...figures.values()] : (Array.isArray(figures) ? figures : []);
  for (const f of figList) {
    if (f && typeof f === 'object') {
      const parts = [f.name, f.en, ...(Array.isArray(f.aka) ? f.aka : [])];
      figHay.set(f.id, parts.map(lowerText).filter(Boolean).join(' '));
    }
  }
  const cap = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 100;
  let total = 0;
  const hits = [];
  for (let i = 0; i < quotes.length; i++) {
    const item = quotes[i] || {};
    const hay = [lowerText(item.t), lowerText(item.w), figHay.get(item.f) || ''].join(' ');
    if (hay.includes(needle)) {
      total++;
      if (hits.length < cap) hits.push(i);
    }
  }
  return { total, hits };
}

/**
 * @param {Array} quotes
 * @returns {Array<{w:string, idxs:number[], figs:string[], year:number|null, rank:number}>}
 */
export function buildWorksIndex(quotes) {
  const list = Array.isArray(quotes) ? quotes : [];
  const map = new Map();
  for (let i = 0; i < list.length; i++) {
    const q = list[i] || {};
    const w = typeof q.w === 'string' ? q.w : String(q.w ?? '');
    let entry = map.get(w);
    if (!entry) {
      entry = { w, idxs: [], figs: [], _figSet: new Set(), year: q.y ?? null };
      map.set(w, entry);
    }
    entry.idxs.push(i);
    if (typeof q.f === 'string' && !entry._figSet.has(q.f)) {
      entry._figSet.add(q.f);
      entry.figs.push(q.f);
    }
    if (entry.year == null && q.y != null) entry.year = q.y;
  }
  const works = [...map.values()].map(({ _figSet, ...rest }) => rest);
  works.sort((a, b) => b.idxs.length - a.idxs.length || a.w.localeCompare(b.w, 'zh'));
  works.forEach((w, i) => { w.rank = i + 1; });
  return works;
}

/**
 * 过滤著作并返回真实总数;shown 保留 buildWorksIndex 的全局 rank。
 * @param {Array} works
 * @param {string} q
 * @param {{offset?:number, limit?:number}} [opts]
 * @returns {{total:number, shown:Array}}
 */
export function filterWorks(works, q, { offset = 0, limit = 120 } = {}) {
  const list = Array.isArray(works) ? works : [];
  const needle = String(q ?? '').trim().toLowerCase();
  const matched = needle
    ? list.filter(w => typeof w?.w === 'string' && w.w.toLowerCase().includes(needle))
    : list.slice();
  const start = Number.isFinite(offset) ? Math.max(0, Math.floor(offset)) : 0;
  const cap = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : list.length;
  return { total: matched.length, shown: matched.slice(start, start + cap) };
}
