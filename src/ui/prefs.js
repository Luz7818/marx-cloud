/**
 * 本地偏好持久化(键 marxcloud.prefs.v1)。
 * 全部读取经 sanitizePrefs 白名单与范围裁剪;坏 JSON / 非对象回默认;
 * 未知字段丢弃;localStorage 不可用或写入失败时静默降级为内存态。
 */
export const PREFS_KEY = 'marxcloud.prefs.v1';

const DEFAULT_PREFS = Object.freeze({
  quality: 'auto',
  view: 'portrait',
  voidFish: true,
  speed: 1,
  tab: 'figures',
  sort: 'group',
  introSeen: false
});

const QUALITY_MODES = ['auto', 'high', 'low'];
const VIEW_MODES = ['portrait', 'group'];
const TABS = ['figures', 'works', 'hunt'];
const SORTS = ['group', 'year'];
const SPEED_MIN = 0.4;
const SPEED_MAX = 2.4;
const SPEED_STEP = 0.2;

function pickEnum(value, allowed, fallback) {
  return typeof value === 'string' && allowed.includes(value) ? value : fallback;
}

function pickBool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

function sanitizeSpeed(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_PREFS.speed;
  const clamped = Math.min(SPEED_MAX, Math.max(SPEED_MIN, value));
  const steps = Math.round((clamped - SPEED_MIN) / SPEED_STEP);
  return Number((SPEED_MIN + steps * SPEED_STEP).toFixed(1));
}

/** 纯函数:接受 JSON 字符串或任意原始值,输出白名单内 7 项. */
export function sanitizePrefs(raw) {
  let src = raw;
  if (typeof raw === 'string') {
    try { src = JSON.parse(raw); } catch { src = null; }
  }
  if (!src || typeof src !== 'object' || Array.isArray(src)) src = {};
  return {
    quality: pickEnum(src.quality, QUALITY_MODES, DEFAULT_PREFS.quality),
    view: pickEnum(src.view, VIEW_MODES, DEFAULT_PREFS.view),
    voidFish: pickBool(src.voidFish, DEFAULT_PREFS.voidFish),
    speed: sanitizeSpeed(src.speed),
    tab: pickEnum(src.tab, TABS, DEFAULT_PREFS.tab),
    sort: pickEnum(src.sort, SORTS, DEFAULT_PREFS.sort),
    introSeen: pickBool(src.introSeen, DEFAULT_PREFS.introSeen)
  };
}

function writePrefs(p) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* 隐私模式静默降级 */ }
  return p;
}

/** 读取并清洗本地偏好;任何异常回默认且不抛出. */
export function loadPrefs() {
  let raw = null;
  try { raw = localStorage.getItem(PREFS_KEY); } catch { return sanitizePrefs(null); }
  return sanitizePrefs(raw);
}

/** 保存单项或整个偏好对象(均先经 sanitizePrefs);写入失败静默. */
export function savePref(key, value) {
  if (key && typeof key === 'object') return writePrefs(sanitizePrefs(key));
  const next = loadPrefs();
  if (typeof key === 'string') next[key] = value;
  return writePrefs(sanitizePrefs(next));
}

/** 创建单例访问器:prefs.get(key) / prefs.set(key, value);首次访问时加载. */
export function createPrefs(initial) {
  let cache = initial && typeof initial === 'object' ? sanitizePrefs(initial) : null;
  const current = () => {
    if (!cache) cache = loadPrefs();
    return cache;
  };
  return {
    get(key) {
      const p = current();
      return key === undefined ? { ...p } : p[key];
    },
    set(key, value) {
      if (key && typeof key === 'object') {
        cache = sanitizePrefs({ ...current(), ...key });
        writePrefs(cache);
        return { ...cache };
      }
      cache = sanitizePrefs({ ...current(), [key]: value });
      writePrefs(cache);
      return cache[key];
    }
  };
}

export const prefs = createPrefs();
