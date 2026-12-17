/**
 * 数据契约校验共享原语(零依赖,纯函数)。
 * verify-data / selfcheck / merge / coverage 共用同一套判重与校验口径:
 *   - 新批次严格:禁全角逗号 U+FF0C、禁半角双引号、禁 < > 与控制字符;
 *   - 库内允许历史半角双引号(已有 21 条 t 与 11 条 w 命中),但仍禁全角逗号、
 *     < > 与控制字符。
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const CONTROL_RE = /[\u0000-\u001F\u007F]/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const REQUIRED_FIGURE_FIELDS = ['id', 'name', 'en', 'years', 'region', 'role', 'group', 'color', 'blurb'];
const REQUIRED_GROUP_FIELDS = ['key', 'label', 'color', 'era', 'desc'];

function hasId(ids, id) {
  if (ids == null) return true;
  if (ids instanceof Set) return ids.has(id);
  if (Array.isArray(ids)) return ids.includes(id);
  if (typeof ids === 'object') return Object.prototype.hasOwnProperty.call(ids, id);
  return false;
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** 语录判重键:人物 id + 去空白正文(与旧脚本口径一致)。 */
export function quoteKey(q) {
  const o = isPlainObject(q) ? q : {};
  const f = o.f == null ? '' : String(o.f);
  const t = o.t == null ? '' : String(o.t);
  return f + '|' + t.replace(/\s+/g, '');
}

function commonCharIssues(value, field, out, { allowAsciiQuote }) {
  if (value.includes('\uFF0C')) out.push(`${field} 含全角逗号 U+FF0C,必须改为半角 ,`);
  if (value.includes('"') && !allowAsciiQuote) out.push(`${field} 含半角双引号,必须改为全角引号“”`);
  if (value.includes('<') || value.includes('>')) out.push(`${field} 含禁用字符 < 或 >`);
  if (CONTROL_RE.test(value)) out.push(`${field} 含控制字符`);
}

function yearIssue(y) {
  if (y === null) return null;
  if (!Number.isInteger(y) || !(y > 1400 && y < 2100)) {
    return `y 应为年份整数或 null,得到 ${String(y)}`;
  }
  return null;
}

/** 新批次严格校验:返回问题数组(空数组 = 通过)。 */
export function validateBatchQuote(o, ids) {
  const out = [];
  if (!isPlainObject(o)) {
    out.push('语录必须是对象');
    return out;
  }
  if (typeof o.f !== 'string' || !o.f || !hasId(ids, o.f)) {
    out.push(`非法人物id "${String(o.f)}"(必须是 figures.js 中的 id)`);
  }
  if (typeof o.w !== 'string') {
    out.push(`w 应为字符串,得到 ${typeof o.w}`);
  } else {
    if (!o.w.startsWith('《') || !o.w.endsWith('》')) out.push(`w 字段应以《》包裹,得到 "${o.w}"`);
    commonCharIssues(o.w, 'w', out, { allowAsciiQuote: false });
  }
  const yErr = yearIssue(o.y);
  if (yErr) out.push(yErr);
  if (typeof o.t !== 'string') {
    out.push(`t 应为字符串,得到 ${typeof o.t}`);
  } else {
    if (o.t.length < 6 || o.t.length > 130) out.push(`t 长度 ${o.t.length} 超出 6~130`);
    commonCharIssues(o.t, 't', out, { allowAsciiQuote: false });
  }
  return out;
}

/** 库内语录校验:允许历史半角双引号;返回问题数组(空数组 = 通过)。 */
export function validateLibraryQuote(q, ids) {
  const out = [];
  if (!isPlainObject(q)) {
    out.push('语录必须是对象');
    return out;
  }
  if (typeof q.f !== 'string' || !q.f || !hasId(ids, q.f)) {
    out.push(`非法人物id "${String(q.f)}"`);
  }
  if (typeof q.w !== 'string' || !q.w.trim()) {
    out.push('w 必须是非空字符串');
  } else {
    commonCharIssues(q.w, 'w', out, { allowAsciiQuote: true });
  }
  const yErr = yearIssue(q.y);
  if (yErr) out.push(yErr);
  if (typeof q.t !== 'string' || !q.t.trim()) {
    out.push('t 必须是非空字符串');
  } else {
    commonCharIssues(q.t, 't', out, { allowAsciiQuote: true });
  }
  return out;
}

/** 人物元数据与分组归属校验(返回问题数组)。 */
export function figureIssues(figures, groups) {
  const out = [];
  if (!Array.isArray(figures)) {
    out.push('figures 必须是数组');
    return out;
  }
  const groupKeys = new Set(Array.isArray(groups) ? groups.map(g => g && g.key).filter(k => typeof k === 'string') : []);
  const seen = new Set();
  figures.forEach((f, i) => {
    if (!isPlainObject(f)) {
      out.push(`figures[${i}] 必须是对象`);
      return;
    }
    const id = typeof f.id === 'string' && f.id ? f.id : `#${i}`;
    for (const key of REQUIRED_FIGURE_FIELDS) {
      if (typeof f[key] !== 'string' || !f[key].trim()) out.push(`figures[${id}].${key} 必须是非空字符串`);
    }
    if (typeof f.color === 'string' && f.color.trim() && !HEX_COLOR_RE.test(f.color)) {
      out.push(`figures[${id}].color 应为 hex 色(#rrggbb),得到 "${f.color}"`);
    }
    if (typeof f.id === 'string' && f.id) {
      if (seen.has(f.id)) out.push(`figures 中 id 重复: "${f.id}"`);
      seen.add(f.id);
    }
    if (Array.isArray(groups) && typeof f.group === 'string' && f.group && !groupKeys.has(f.group)) {
      out.push(`figures[${id}].group "${f.group}" 不在分组 key 内`);
    }
  });
  return out;
}

/** 分组元数据与非空校验(返回问题数组)。 */
export function groupIssues(groups, figures) {
  const out = [];
  if (!Array.isArray(groups)) {
    out.push('groups 必须是数组');
    return out;
  }
  if (groups.length !== 4) out.push(`groups 必须恰好 4 个,实际 ${groups.length} 个`);
  const keys = new Set();
  groups.forEach((g, i) => {
    if (!isPlainObject(g)) {
      out.push(`groups[${i}] 必须是对象`);
      return;
    }
    const id = typeof g.key === 'string' && g.key ? g.key : `#${i}`;
    for (const key of REQUIRED_GROUP_FIELDS) {
      if (typeof g[key] !== 'string' || !g[key].trim()) out.push(`groups[${id}].${key} 必须是非空字符串`);
    }
    if (typeof g.color === 'string' && g.color.trim() && !HEX_COLOR_RE.test(g.color)) {
      out.push(`groups[${id}].color 应为 hex 色(#rrggbb),得到 "${g.color}"`);
    }
    if (typeof g.key === 'string' && g.key) {
      if (keys.has(g.key)) out.push(`groups 中 key 重复: "${g.key}"`);
      keys.add(g.key);
    }
  });
  if (Array.isArray(figures)) {
    for (const g of groups) {
      if (!isPlainObject(g) || typeof g.key !== 'string') continue;
      if (!figures.some(f => f && f.group === g.key)) out.push(`分组 "${g.key}" 至少需要 1 位人物`);
    }
  }
  return out;
}

/**
 * 按文件名排序读取目录下全部 *.ndjson 的非空行。
 * 返回数组元素:{ file, line, at: 'file:line', raw, value, error }。
 * JSON 解析失败或文件读取失败只写入 error 字段,不抛错。
 */
export function readBatchLines(dir) {
  let files;
  try {
    files = readdirSync(dir).filter(f => f.endsWith('.ndjson')).sort();
  } catch (err) {
    return [{ file: null, line: 0, at: `${dir}:0`, raw: '', value: null, error: `读取目录失败: ${err.message}` }];
  }
  const out = [];
  for (const file of files) {
    let text;
    try {
      text = readFileSync(join(dir, file), 'utf8');
    } catch (err) {
      out.push({ file, line: 0, at: `${file}:0`, raw: '', value: null, error: `读取文件失败: ${err.message}` });
      continue;
    }
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i].trim();
      if (!raw) continue;
      const at = `${file}:${i + 1}`;
      try {
        const value = JSON.parse(raw);
        out.push({ file, line: i + 1, at, raw, value, error: null });
      } catch (err) {
        out.push({ file, line: i + 1, at, raw, value: null, error: err.message });
      }
    }
  }
  return out;
}
