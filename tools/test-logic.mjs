/**
 * 逻辑回归测试(零依赖,仅 Node 内置 node:assert/strict / fs / path / child_process)。
 * 使用真实 quotes / figures 数据与假 localStorage,覆盖:
 * 数据契约、收藏清洗、偏好清洗、画质状态机、检索与著作索引、esc 转义、coverage 差集口径。
 * 运行:node tools/test-logic.mjs
 */
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

import { quotes } from '../src/data/quotes.js';
import { figures, figureMap, groups } from '../src/data/figures.js';
import { initFavorites } from '../src/ui/favorites.js';
import { sanitizePrefs, loadPrefs, savePref, createPrefs } from '../src/ui/prefs.js';
import { figureHaystack, matchFigure, searchQuotes, buildWorksIndex, filterWorks } from '../src/ui/search.js';
import { esc } from '../src/ui/html.js';
import { MODES, ADAPT_LEVELS, LOW_FACTOR, LOW_SIZE_MULT, FPS_THRESHOLD, createQuality } from '../src/core/quality.js';
import {
  quoteKey,
  validateBatchQuote,
  validateLibraryQuote,
  figureIssues,
  groupIssues,
  readBatchLines
} from './lib/data-quality.mjs';
import { validatePortraitContract } from './lib/portrait-contract.mjs';
import { portraits } from '../src/data/portraits.js';

const toolsDir = dirname(fileURLToPath(import.meta.url));
const root = join(toolsDir, '..');
const ids = new Set(figures.map(f => f.id));
const PREFS_KEY = 'marxcloud.prefs.v1';
const FAVS_KEY = 'marxcloud.favs.v1';
const DEFAULT_PREFS = {
  quality: 'auto',
  view: 'portrait',
  voidFish: true,
  speed: 1,
  tab: 'figures',
  sort: 'group',
  introSeen: false
};

const tests = [];
const test = (name, run) => tests.push({ name, run });

// ---------- 假 localStorage(可注入初始值、读异常、写异常) ----------
function withStorage(initial = {}, { setThrows = false, getThrows = false } = {}) {
  const data = new Map(Object.entries(initial));
  const calls = { get: 0, set: 0 };
  const storage = {
    getItem(key) {
      calls.get++;
      if (getThrows) throw new Error('storage get blocked');
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      calls.set++;
      if (setThrows) throw new Error('storage set blocked');
      data.set(key, String(value));
    },
    removeItem(key) { data.delete(key); },
    clear() { data.clear(); }
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
  return { data, calls };
}
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

// 真实数据预读
const batchDir = join(root, 'data', 'quotes-src');
const batchEntries = readBatchLines(batchDir);
const firstBatch = batchEntries.find(e => !e.error && e.value && typeof e.value === 'object').value;
const batchClone = () => ({ ...firstBatch });
const validSample = { f: 'marx', w: '《共产党宣言》', y: 1848, t: '无产者在这个革命中失去的只是锁链。' };

test('受控源码文本不含全角逗号 U+FF0C(文档旧条目基线豁免由 S7 收口)', () => {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|mjs|css|html|yml)$/.test(entry.name)) files.push(full);
    }
  };
  walk(join(root, 'src'));
  walk(join(root, 'tools'));
  walk(join(root, '.github'));
  files.push(join(root, 'index.html'), join(root, 'vite.config.js'));
  const bad = [];
  for (const file of files) {
    if (!existsSync(file)) continue;
    if (readFileSync(file, 'utf8').includes('\uFF0C')) bad.push(file.slice(root.length + 1));
  }
  assert.deepEqual(bad, []);
});

// ---------- 数据契约 ----------
test('quoteKey 忽略空白且与旧判重口径一致', () => {
  assert.equal(quoteKey({ f: 'marx', t: 'a b\t c' }), 'marx|abc');
  assert.equal(quoteKey({ f: 'marx', t: 'a b' }), quoteKey({ f: 'marx', t: 'ab' }));
  assert.notEqual(quoteKey({ f: 'marx', t: 'x' }), quoteKey({ f: 'engels', t: 'x' }));
});

test('validateLibraryQuote 对真实 5897 条全部通过', () => {
  assert.equal(quotes.length, 5897);
  let issueCount = 0;
  let firstError = '';
  for (let i = 0; i < quotes.length; i++) {
    const issues = validateLibraryQuote(quotes[i], ids);
    if (issues.length) {
      issueCount += issues.length;
      if (!firstError) firstError = `quotes[${i}] ${issues[0]}`;
    }
  }
  assert.equal(issueCount, 0, firstError);
});

test('validateLibraryQuote 允许历史半角双引号(21 条 t 与 11 条 w)', () => {
  const tQuotes = quotes.filter(q => typeof q.t === 'string' && q.t.includes('"'));
  const wQuotes = quotes.filter(q => typeof q.w === 'string' && q.w.includes('"'));
  assert.equal(tQuotes.length, 21);
  assert.equal(wQuotes.length, 11);
  for (const q of [...tQuotes, ...wQuotes]) assert.deepEqual(validateLibraryQuote(q, ids), []);
});

test('validateLibraryQuote 拒绝尖括号、控制字符、空字段与非法年份/id', () => {
  assert.deepEqual(validateLibraryQuote(validSample, ids), []);
  assert.ok(validateLibraryQuote({ ...validSample, t: '含<尖括号的文本' }, ids).length > 0);
  assert.ok(validateLibraryQuote({ ...validSample, w: '《含>书名》' }, ids).length > 0);
  assert.ok(validateLibraryQuote({ ...validSample, t: '含\u0007控制字符的文本' }, ids).length > 0);
  assert.ok(validateLibraryQuote({ ...validSample, w: '   ' }, ids).length > 0);
  assert.ok(validateLibraryQuote({ ...validSample, t: 42 }, ids).length > 0);
  assert.ok(validateLibraryQuote({ ...validSample, y: '1848' }, ids).length > 0);
  assert.ok(validateLibraryQuote({ ...validSample, y: 3000 }, ids).length > 0);
  assert.ok(validateLibraryQuote({ ...validSample, f: 'nobody' }, ids).length > 0);
  assert.ok(validateLibraryQuote({ ...validSample, t: '含全角\uFF0C逗号的文本' }, ids).length > 0);
  assert.deepEqual(validateLibraryQuote({ ...validSample, t: '历史半角"引号"仍允许' }, ids), []);
});

test('validateBatchQuote 接受真实批次样例', () => {
  assert.deepEqual(validateBatchQuote(batchClone(), ids), []);
  assert.deepEqual(validateBatchQuote(validSample, ids), []);
  assert.deepEqual(validateBatchQuote({ ...validSample, y: null }, ids), []);
});

test('validateBatchQuote 拒绝半角双引号批次行(t 与 w)', () => {
  const sample = batchClone();
  const tQuote = { ...sample, t: sample.t.slice(0, 4) + '"' + sample.t.slice(4) };
  assert.ok(validateBatchQuote(tQuote, ids).some(m => m.includes('半角双引号')));
  const wQuote = { ...sample, w: '《"左派"幼稚病》' };
  assert.ok(validateBatchQuote(wQuote, ids).some(m => m.includes('半角双引号')));
});

test('validateBatchQuote 对非对象畸形输入不抛错', () => {
  for (const bad of [null, undefined, 0, 'abc', [], true]) {
    const issues = validateBatchQuote(bad, ids);
    assert.ok(Array.isArray(issues) && issues.length > 0);
  }
});

test('validateBatchQuote 拒绝非法 f/w/y/t 与禁用字符', () => {
  assert.ok(validateBatchQuote({ ...validSample, f: 'nobody' }, ids).length > 0);
  assert.ok(validateBatchQuote({ ...validSample, w: '共产党宣言' }, ids).length > 0);
  assert.ok(validateBatchQuote({ ...validSample, y: 1848.5 }, ids).length > 0);
  assert.ok(validateBatchQuote({ ...validSample, y: 9999 }, ids).length > 0);
  assert.ok(validateBatchQuote({ ...validSample, t: '短句' }, ids).length > 0);
  assert.ok(validateBatchQuote({ ...validSample, t: '长'.repeat(131) }, ids).length > 0);
  assert.ok(validateBatchQuote({ ...validSample, t: 123456 }, ids).length > 0);
  assert.ok(validateBatchQuote({ ...validSample, t: '含全角\uFF0C逗号的文本' }, ids).length > 0);
  assert.ok(validateBatchQuote({ ...validSample, w: '《含全角\uFF0C书名》' }, ids).length > 0);
  assert.ok(validateBatchQuote({ ...validSample, t: '含<尖括号的文本' }, ids).length > 0);
  assert.ok(validateBatchQuote({ ...validSample, t: '含\u0000控制字符的文本' }, ids).length > 0);
  assert.ok(validateBatchQuote({ ...validSample, w: '《含>书名》' }, ids).length > 0);
});

test('真实 4858 条批次全部可解析且通过 validateBatchQuote', () => {
  assert.equal(batchEntries.length, 4858);
  let issueCount = 0;
  let firstError = '';
  for (const entry of batchEntries) {
    if (entry.error) {
      issueCount++;
      if (!firstError) firstError = `${entry.at} ${entry.error}`;
      continue;
    }
    const issues = validateBatchQuote(entry.value, ids);
    if (issues.length) {
      issueCount += issues.length;
      if (!firstError) firstError = `${entry.at} ${issues[0]}`;
    }
  }
  assert.equal(issueCount, 0, firstError);
});

test('figureIssues 对真实 91 位人物通过并拒绝缺字段/坏色/重复 id/未知组', () => {
  assert.deepEqual(figureIssues(figures, groups), []);
  assert.equal(figures.length, 91);
  const missing = figures.map((f, i) => (i === 0 ? { ...f, name: '' } : f));
  assert.ok(figureIssues(missing, groups).length > 0);
  const badColor = figures.map((f, i) => (i === 0 ? { ...f, color: 'red' } : f));
  assert.ok(figureIssues(badColor, groups).length > 0);
  const duplicate = [{ ...figures[0] }, { ...figures[0] }];
  assert.ok(figureIssues(duplicate, groups).some(m => m.includes('id 重复')));
  const unknownGroup = figures.map((f, i) => (i === 0 ? { ...f, group: 'nope' } : f));
  assert.ok(figureIssues(unknownGroup, groups).some(m => m.includes('不在分组')));
  assert.ok(figureIssues(null, groups).length > 0);
});

test('groupIssues 对真实 4 组通过并拒绝数量/坏色/空组/重复 key', () => {
  assert.equal(groups.length, 4);
  assert.deepEqual(groupIssues(groups, figures), []);
  const three = groups.slice(0, 3);
  assert.ok(groupIssues(three, figures).some(m => m.includes('恰好 4 个')));
  const badColor = groups.map((g, i) => (i === 0 ? { ...g, color: '#xyz' } : g));
  assert.ok(groupIssues(badColor, figures).length > 0);
  const duplicate = groups.map((g, i) => (i === 1 ? { ...g, key: groups[0].key } : { ...g }));
  assert.ok(groupIssues(duplicate, figures).some(m => m.includes('key 重复')));
  const usedGroups = new Set(figures.map(f => f.group));
  const empty = groups.map((g, i) => (i === 0 ? { ...g, key: 'empty-group' } : g));
  assert.ok(groupIssues(empty, figures).some(m => m.includes('至少需要 1 位人物')));
  assert.ok([...usedGroups].every(k => groups.some(g => g.key === k)));
});

test('真实数据 4 个分组均包含至少 1 位人物与 1 条语录', () => {
  const groupQuotes = {};
  for (const q of quotes) {
    const f = figureMap[q.f];
    groupQuotes[f.group] = (groupQuotes[f.group] || 0) + 1;
  }
  for (const g of groups) {
    assert.ok(figures.some(f => f.group === g.key), `${g.key} 无人物`);
    assert.ok((groupQuotes[g.key] || 0) > 0, `${g.key} 无语录`);
  }
});

test('readBatchLines 排序读取并报告 file:line 解析错误,不抛错', () => {
  const dir = mkdtempSync(join(tmpdir(), 'marx-cloud-lines-'));
  try {
    writeFileSync(join(dir, 'quotes-a.ndjson'), '{"f":"marx"}\n', 'utf8');
    writeFileSync(join(dir, 'quotes-b.ndjson'), '{"f":"marx"}\n\nnot-json\n', 'utf8');
    writeFileSync(join(dir, 'ignore.txt'), 'not a batch\n', 'utf8');
    const lines = readBatchLines(dir);
    assert.equal(lines.length, 3);
    assert.equal(lines[0].at, 'quotes-a.ndjson:1');
    assert.equal(lines[0].error, null);
    assert.equal(lines[1].at, 'quotes-b.ndjson:1');
    assert.equal(lines[1].value.f, 'marx');
    assert.equal(lines[2].at, 'quotes-b.ndjson:3');
    assert.equal(lines[2].value, null);
    assert.equal(typeof lines[2].error, 'string');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('coverage 键差集口径:真实增量 0,虚构未入库键计 1', () => {
  const libKeys = new Set(quotes.map(quoteKey));
  const batchKeys = new Set(batchEntries
    .filter(e => !e.error && e.value && typeof e.value === 'object')
    .map(e => quoteKey(e.value)));
  assert.equal(libKeys.size, 5897);
  assert.equal(batchKeys.size, 4858);
  assert.equal([...batchKeys].filter(k => !libKeys.has(k)).length, 0);
  assert.equal([...new Set([...batchKeys, 'nobody|未入库虚构语录'])].filter(k => !libKeys.has(k)).length, 1);
  const out = execFileSync(process.execPath, [join(toolsDir, 'coverage.mjs')], { cwd: root, encoding: 'utf8' });
  assert.ok(out.includes('合计(当前库): 5897'));
  assert.ok(out.includes('未合并批次增量: 0 条'));
});

// ---------- 收藏 ----------
test('initFavorites 对坏存储 {} / 非数组 / null / 坏 JSON 不抛错并清洗回写', () => {
  for (const raw of ['{}', '"abc"', 'null', '{bad', '123']) {
    const env = withStorage({ [FAVS_KEY]: raw });
    const favs = initFavorites();
    assert.deepEqual(favs.list(), []);
    assert.equal(env.data.get(FAVS_KEY), '[]');
  }
});

test('initFavorites 过滤越界/非整数/重复并回写清洗结果', () => {
  const env = withStorage({
    [FAVS_KEY]: JSON.stringify([3, 1, 3, -1, 1.5, 999999, 2, '4', null])
  });
  const favs = initFavorites({ total: 10 });
  assert.deepEqual(favs.list(), [3, 1, 2]);
  assert.equal(env.data.get(FAVS_KEY), '[3,1,2]');
  assert.equal(favs.has(3), true);
  assert.equal(favs.has(0), false);
});

test('initFavorites 严格按 n >= 0 && n < total 过滤边界', () => {
  withStorage({ [FAVS_KEY]: JSON.stringify([0, 4, 5, -1]) });
  const favs = initFavorites({ total: 5 });
  assert.deepEqual(favs.list(), [0, 4]);
  assert.equal(favs.has(5), false);
});

test('initFavorites toggle 返回布尔状态并持久化,clear 清空', () => {
  const env = withStorage({});
  const favs = initFavorites({ total: 10 });
  assert.equal(favs.toggle(3), true);
  assert.equal(favs.has(3), true);
  assert.deepEqual(favs.list(), [3]);
  assert.equal(env.data.get(FAVS_KEY), '[3]');
  assert.equal(favs.toggle(3), false);
  assert.equal(favs.has(3), false);
  assert.equal(favs.toggle(4), true);
  favs.clear();
  assert.deepEqual(favs.list(), []);
  assert.equal(env.data.get(FAVS_KEY), '[]');
});

test('initFavorites 写失败只回调一次 onPersistError 且内存态仍更新', () => {
  withStorage({}, { setThrows: true });
  const errors = [];
  const favs = initFavorites({ total: 10, onPersistError: (err) => errors.push(err) });
  assert.equal(favs.toggle(2), true);
  assert.equal(favs.has(2), true);
  assert.deepEqual(favs.list(), [2]);
  assert.equal(errors.length, 1);
  assert.equal(favs.toggle(3), true);
  assert.equal(favs.list().length, 2);
  assert.equal(errors.length, 1);
  favs.clear();
  assert.equal(favs.list().length, 0);
  assert.equal(errors.length, 1);
});

test('initFavorites 清洗回写失败也只提示一次且不抛错', () => {
  withStorage({ [FAVS_KEY]: '{}' }, { setThrows: true });
  const errors = [];
  assert.doesNotThrow(() => {
    const favs = initFavorites({ total: 10, onPersistError: (err) => errors.push(err) });
    assert.deepEqual(favs.list(), []);
  });
  assert.equal(errors.length, 1);
});

test('initFavorites 在 localStorage 读取异常(隐私模式)下静默降级', () => {
  withStorage({}, { getThrows: true, setThrows: true });
  const errors = [];
  const favs = initFavorites({ total: 5, onPersistError: (err) => errors.push(err) });
  assert.deepEqual(favs.list(), []);
  assert.equal(favs.toggle(1), true);
  assert.equal(favs.has(1), true);
  assert.equal(errors.length, 1);
});

// ---------- 偏好 ----------
test('sanitizePrefs 对坏 JSON / 非对象 / 数组回默认且仅含 7 键', () => {
  for (const raw of [null, undefined, 42, 'abc', '{bad', '[]', 'null', []]) {
    const p = sanitizePrefs(raw);
    assert.deepEqual(p, DEFAULT_PREFS);
    assert.equal(Object.keys(p).length, 7);
  }
});

test('sanitizePrefs 保留合法 7 项并丢弃未知键', () => {
  const p = sanitizePrefs({
    quality: 'low',
    view: 'group',
    voidFish: false,
    speed: 1.6,
    tab: 'hunt',
    sort: 'year',
    introSeen: true,
    panelOpen: true,
    extra: 'x'
  });
  assert.deepEqual(p, {
    quality: 'low',
    view: 'group',
    voidFish: false,
    speed: 1.6,
    tab: 'hunt',
    sort: 'year',
    introSeen: true
  });
  assert.equal('panelOpen' in p, false);
  assert.equal('extra' in p, false);
});

test('sanitizePrefs 非法枚举/布尔回默认,speed 裁剪到 0.4~2.4 步长 0.2', () => {
  const bad = sanitizePrefs({
    quality: 'ultra',
    view: 'other',
    voidFish: 'true',
    speed: '1.2',
    tab: 'unknown',
    sort: 'random',
    introSeen: 1
  });
  assert.deepEqual(bad, DEFAULT_PREFS);
  assert.equal(sanitizePrefs({ speed: 99 }).speed, 2.4);
  assert.equal(sanitizePrefs({ speed: -5 }).speed, 0.4);
  assert.equal(sanitizePrefs({ speed: 0.4 }).speed, 0.4);
  assert.equal(sanitizePrefs({ speed: 2.4 }).speed, 2.4);
  assert.equal(sanitizePrefs({ speed: 1.3 }).speed, 1.4);
  assert.equal(sanitizePrefs({ speed: 1.2 }).speed, 1.2);
});

test('loadPrefs 读取坏 JSON 回默认,合法对象经 sanitizePrefs 清洗', () => {
  withStorage({ [PREFS_KEY]: '{bad' });
  assert.deepEqual(loadPrefs(), DEFAULT_PREFS);
  withStorage({
    [PREFS_KEY]: JSON.stringify({ quality: 'low', view: 'bad', speed: 3, extra: 1, tab: 'works' })
  });
  const p = loadPrefs();
  assert.equal(p.quality, 'low');
  assert.equal(p.view, 'portrait');
  assert.equal(p.speed, 2.4);
  assert.equal(p.tab, 'works');
  assert.equal('extra' in p, false);
  assert.deepEqual(loadPrefs(), sanitizePrefs({
    quality: 'low', view: 'bad', speed: 3, extra: 1, tab: 'works'
  }));
});

test('loadPrefs 在 localStorage 不可用时静默返回默认', () => {
  withStorage({}, { getThrows: true });
  assert.deepEqual(loadPrefs(), DEFAULT_PREFS);
});

test('savePref 写入前清洗并按当前存储合并', () => {
  const env = withStorage({});
  const saved = savePref('quality', 'high');
  assert.equal(saved.quality, 'high');
  assert.equal(saved.view, 'portrait');
  assert.equal(JSON.parse(env.data.get(PREFS_KEY)).quality, 'high');
  const saved2 = savePref('speed', 99);
  assert.equal(saved2.quality, 'high');
  assert.equal(saved2.speed, 2.4);
  assert.equal(JSON.parse(env.data.get(PREFS_KEY)).speed, 2.4);
});

test('createPrefs get/set 单例读写持久化,坏值按白名单清洗', () => {
  const env = withStorage({});
  const p = createPrefs();
  assert.equal(p.get('quality'), 'auto');
  assert.equal(p.set('quality', 'high'), 'high');
  assert.equal(p.get('quality'), 'high');
  assert.equal(JSON.parse(env.data.get(PREFS_KEY)).quality, 'high');
  assert.equal(p.set('speed', 99), 2.4);
  assert.equal(p.get('speed'), 2.4);
  assert.equal(p.set('sort', 'nope'), 'group');
  assert.equal(p.get('sort'), 'group');
  assert.equal(p.set('panelOpen', true), undefined);
  assert.equal('panelOpen' in p.get(), false);
  assert.deepEqual(Object.keys(p.get()).sort(),
    ['introSeen', 'quality', 'sort', 'speed', 'tab', 'view', 'voidFish']);
});

test('prefs 写入失败时静默降级且内存态仍更新', () => {
  withStorage({}, { setThrows: true });
  const p = createPrefs();
  assert.doesNotThrow(() => p.set('quality', 'low'));
  assert.equal(p.get('quality'), 'low');
  assert.doesNotThrow(() => savePref('view', 'group'));
});

// ---------- 转义 ----------
test('esc 转义 & < > " \'', () => {
  assert.equal(esc(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
  assert.equal(esc(42), '42');
  assert.equal(esc(null), 'null');
  assert.equal(esc(''), '');
});

test('esc 可安全处理真实含半角双引号的语录与书名', () => {
  const tQuotes = quotes.filter(q => q.t.includes('"'));
  const wQuotes = quotes.filter(q => q.w.includes('"'));
  assert.equal(tQuotes.length, 21);
  assert.equal(wQuotes.length, 11);
  const tEsc = esc(tQuotes[0].t);
  assert.ok(tEsc.includes('&quot;'));
  assert.ok(!tEsc.includes('"'));
  const attr = `<button title="${tEsc}">`;
  assert.equal((attr.match(/"/g) || []).length, 2);
  const wEsc = esc(wQuotes[0].w);
  assert.ok(wEsc.includes('&quot;'));
  assert.ok(!wEsc.includes('"'));
});

// ---------- 画质状态机 ----------
test('quality 导出常量与规划一致', () => {
  assert.deepEqual(MODES, ['auto', 'high', 'low']);
  assert.deepEqual(ADAPT_LEVELS, [1, 0.65, 0.45, 0.3, 0.2]);
  assert.equal(LOW_FACTOR, 0.4);
  assert.equal(LOW_SIZE_MULT, 1.35);
  assert.equal(FPS_THRESHOLD, 22);
});

test('quality 三模式状态:auto/high/low 的 fraction、visibleCount、sizeMult、label、adaptive', () => {
  const q = createQuality({ count: 34000 });
  assert.deepEqual(q.getState(), {
    mode: 'auto',
    locked: false,
    levelIndex: 0,
    fraction: 1,
    visibleCount: 34000,
    sizeMult: 1,
    label: '画质·自动',
    adaptive: true
  });
  assert.equal(q.isAdaptive(), true);
  assert.equal(q.setMode('high'), true);
  assert.deepEqual(q.getState(), {
    mode: 'high',
    locked: false,
    levelIndex: 0,
    fraction: 1,
    visibleCount: 34000,
    sizeMult: 1,
    label: '画质·高',
    adaptive: false
  });
  assert.equal(q.setMode('low'), true);
  assert.deepEqual(q.getState(), {
    mode: 'low',
    locked: false,
    levelIndex: 0,
    fraction: 0.4,
    visibleCount: 13600,
    sizeMult: 1.35,
    label: '画质·低',
    adaptive: false
  });
  assert.equal(q.setMode('invalid'), false);
  assert.equal(q.getState().mode, 'low');
  assert.equal(q.setMode('auto'), true);
  assert.equal(q.getState().mode, 'auto');
  assert.equal(q.getState().fraction, 1);
});

test('quality 初始 low 未锁定可切走;forceLite 锁定 low 且 setMode/adapt 无效', () => {
  const low = createQuality({ count: 1000, initialMode: 'low' });
  assert.equal(low.getState().mode, 'low');
  assert.equal(low.getState().locked, false);
  assert.equal(low.getState().adaptive, false);
  assert.equal(low.setMode('auto'), true);
  assert.equal(low.getState().mode, 'auto');

  const lite = createQuality({ count: 34000, forceLite: true, initialMode: 'high' });
  assert.deepEqual(lite.getState(), {
    mode: 'low',
    locked: true,
    levelIndex: 0,
    fraction: 0.4,
    visibleCount: 13600,
    sizeMult: 1.35,
    label: '画质·低',
    adaptive: false
  });
  assert.equal(lite.isAdaptive(), false);
  assert.equal(lite.setMode('high'), false);
  assert.equal(lite.setMode('auto'), false);
  assert.equal(lite.adapt(1000, 60), false);
  assert.equal(lite.adapt(10000, 5), false);
  assert.equal(lite.getState().mode, 'low');
  assert.equal(lite.getState().fraction, 0.4);
});

test('quality 自适应按 2200ms 间隔与 22fps 阈值逐级下调、不回升、封顶末级', () => {
  const q = createQuality({ count: 34000 });
  assert.equal(q.adapt(1000, 60), false);
  assert.equal(q.getState().levelIndex, 0);
  assert.equal(q.adapt(3200, 60), false);
  assert.equal(q.getState().levelIndex, 0);
  assert.equal(q.adapt(5400, FPS_THRESHOLD - 0.1), true);
  assert.equal(q.getState().levelIndex, 1);
  assert.equal(q.getState().fraction, ADAPT_LEVELS[1]);
  assert.equal(q.getState().visibleCount, Math.floor(34000 * ADAPT_LEVELS[1]));
  assert.equal(q.adapt(5401, 10), false);
  assert.equal(q.getState().levelIndex, 1);
  assert.equal(q.adapt(7600, 10), true);
  assert.equal(q.getState().levelIndex, 2);
  assert.equal(q.adapt(9800, 10), true);
  assert.equal(q.getState().levelIndex, 3);
  assert.equal(q.adapt(12000, 10), true);
  assert.equal(q.getState().levelIndex, ADAPT_LEVELS.length - 1);
  assert.equal(q.getState().fraction, ADAPT_LEVELS[ADAPT_LEVELS.length - 1]);
  assert.equal(q.getState().sizeMult, 1);
  assert.equal(q.adapt(14200, 10), false);
  assert.equal(q.adapt(20000, 5), false);
  assert.equal(q.getState().levelIndex, ADAPT_LEVELS.length - 1);
});

test('quality 切模式重置自适应档位;高/低档 adapt 无效;visibleCount 至少 1', () => {
  const q = createQuality({ count: 34000 });
  q.adapt(1000, 60);
  q.adapt(3200, 10);
  q.adapt(5400, 10);
  assert.equal(q.getState().levelIndex, 2);
  assert.equal(q.setMode('high'), true);
  assert.equal(q.setMode('auto'), true);
  assert.equal(q.getState().levelIndex, 0);
  assert.equal(q.getState().fraction, 1);
  assert.equal(q.adapt(1000, 60), false);
  assert.equal(q.adapt(3200, 10), true);
  assert.equal(q.getState().levelIndex, 1);

  const high = createQuality({ count: 34000, initialMode: 'high' });
  assert.equal(high.adapt(0, 5), false);
  assert.equal(high.adapt(10000, 5), false);
  assert.equal(high.getState().levelIndex, 0);
  assert.equal(high.getState().fraction, 1);

  const tiny = createQuality({ count: 1 });
  tiny.setMode('low');
  assert.equal(tiny.getState().visibleCount, 1);
});

// ---------- 检索与著作 ----------
test('figureHaystack/matchFigure 覆盖姓名/英文/国别/身份/别名,大小写不敏感', () => {
  const marx = figureMap.marx;
  const fourier = figureMap.fourier;
  const hay = figureHaystack(marx);
  assert.ok(hay.includes(marx.name.toLowerCase()));
  assert.ok(hay.includes(marx.en.toLowerCase()));
  assert.ok(hay.includes(marx.region.toLowerCase()));
  assert.ok(hay.includes(marx.role.toLowerCase()));
  assert.equal(matchFigure(marx, '卡尔·马克思'), true);
  assert.equal(matchFigure(marx, 'KARL'), true);
  assert.equal(matchFigure(marx, '德国'), true);
  assert.equal(matchFigure(marx, '科学社会主义'), true);
  assert.equal(matchFigure(fourier, '傅里叶'), true);
  assert.equal(matchFigure(fourier, '傅立叶'), true);
  assert.equal(matchFigure(marx, ''), true);
  assert.equal(matchFigure(marx, '不存在的检索词'), false);
  assert.equal(figureHaystack(null), '');
});

test('searchQuotes 真实总数超出 limit 时仍返回完整 total 且 hits 只取前 limit 条', () => {
  const needle = '革命';
  const expected = [];
  for (let i = 0; i < quotes.length; i++) {
    const q = quotes[i];
    const f = figureMap[q.f];
    const hay = [q.t, q.w, f.name, f.en, ...(f.aka || [])].join(' ').toLowerCase();
    if (hay.includes(needle)) expected.push(i);
  }
  assert.ok(expected.length > 100);
  const full = searchQuotes(quotes, figures, needle);
  assert.equal(full.total, expected.length);
  assert.equal(full.hits.length, 100);
  assert.deepEqual(full.hits, expected.slice(0, 100));
  const small = searchQuotes(quotes, figures, needle, { limit: 7 });
  assert.equal(small.total, expected.length);
  assert.deepEqual(small.hits, expected.slice(0, 7));
  assert.equal(searchQuotes(quotes, figures, '').total, 0);
  assert.deepEqual(searchQuotes(quotes, figures, '   '), { total: 0, hits: [] });
});

test('searchQuotes 人物名/英文/别名命中(含大小写差异)', () => {
  const marxCount = quotes.filter(q => q.f === 'marx').length;
  const byEn = searchQuotes(quotes, figures, 'KARL MARX', { limit: 1000 });
  assert.equal(byEn.total, marxCount);
  assert.equal(byEn.hits.length, marxCount);
  assert.ok(byEn.hits.every(i => quotes[i].f === 'marx'));

  const byName = searchQuotes(quotes, figures, '马克思', { limit: 5 });
  assert.ok(byName.total > byName.hits.length);
  assert.equal(byName.hits.length, 5);
  assert.ok(byName.hits.some(i => quotes[i].f === 'marx'));

  const fourierCount = quotes.filter(q => q.f === 'fourier').length;
  const byAka = searchQuotes(quotes, figures, '傅里叶', { limit: 1000 });
  assert.equal(byAka.total, fourierCount);
  assert.ok(byAka.hits.every(i => quotes[i].f === 'fourier'));
});

test('searchQuotes 命中正文与出处', () => {
  const workNeedle = '反杜林论';
  const expected = [];
  for (let i = 0; i < quotes.length; i++) {
    const q = quotes[i];
    const f = figureMap[q.f];
    if ([q.t, q.w, f.name, f.en, ...(f.aka || [])].join(' ').toLowerCase().includes(workNeedle)) expected.push(i);
  }
  const res = searchQuotes(quotes, figures, workNeedle, { limit: 500 });
  assert.equal(res.total, expected.length);
  assert.deepEqual(res.hits, expected);
  assert.ok(res.total > 0);
  assert.ok(res.hits.every(i => {
    const q = quotes[i];
    const f = figureMap[q.f];
    return [q.t, q.w, f.name, f.en, ...(f.aka || [])].join(' ').toLowerCase().includes(workNeedle);
  }));
});

test('buildWorksIndex 按收录量降序、同量 localeCompare 排序并保留全局 rank', () => {
  const works = buildWorksIndex(quotes);
  assert.equal(works.length, 1313);
  assert.equal(works.reduce((sum, w) => sum + w.idxs.length, 0), quotes.length);
  works.forEach((w, i) => {
    assert.equal(w.rank, i + 1);
    assert.ok(Array.isArray(w.figs) && new Set(w.figs).size === w.figs.length);
    assert.ok(w.figs.every(id => ids.has(id)));
    assert.ok(w.idxs.every(idx => quotes[idx].w === w.w));
    if (i > 0) {
      const prev = works[i - 1];
      assert.ok(prev.idxs.length >= w.idxs.length);
      if (prev.idxs.length === w.idxs.length) {
        assert.ok(prev.w.localeCompare(w.w, 'zh') <= 0);
      }
    }
  });
  assert.equal(works[0].w, '《反杜林论》');
  assert.equal(works[0].idxs.length, 115);
  assert.equal(works[0].rank, 1);
  const manifesto = works.find(w => w.w === '《共产党宣言》');
  assert.equal(manifesto.year, 1848);
  assert.equal(manifesto.figs.length, 2);
  assert.ok(manifesto.rank > 1);
});

test('filterWorks 保留全局 rank 并返回真实 total(offset/limit 分页)', () => {
  const works = buildWorksIndex(quotes);
  const all = filterWorks(works, '');
  assert.equal(all.total, 1313);
  assert.equal(all.shown.length, 120);
  assert.equal(all.shown[0].rank, 1);
  assert.equal(all.shown[119].rank, 120);

  const nextPage = filterWorks(works, '', { offset: 120, limit: 5 });
  assert.equal(nextPage.total, 1313);
  assert.deepEqual(nextPage.shown.map(w => w.rank), [121, 122, 123, 124, 125]);

  const offsetPage = filterWorks(works, '', { offset: 10, limit: 5 });
  assert.equal(offsetPage.total, 1313);
  assert.deepEqual(offsetPage.shown.map(w => w.rank), [11, 12, 13, 14, 15]);

  const bookWorks = works.filter(w => w.w.includes('《'));
  const broad = filterWorks(works, '《', { offset: 10, limit: 5 });
  assert.equal(broad.total, bookWorks.length);
  assert.ok(broad.total > 120);
  assert.deepEqual(broad.shown.map(w => w.rank), bookWorks.slice(10, 15).map(w => w.rank));

  const target = works.find(w => w.w.includes('反杜林论'));
  const filtered = filterWorks(works, '反杜林论', { limit: 10 });
  assert.equal(filtered.total, works.filter(w => w.w.toLowerCase().includes('反杜林论')).length);
  assert.ok(filtered.shown.length >= 1);
  assert.equal(filtered.shown[0].rank, target.rank);
  assert.equal(filtered.shown[0].w, target.w);
  assert.deepEqual(filterWorks(works, '不存在的著作名'), { total: 0, shown: [] });
});

// ---------- 肖像清单严格 91/91 契约(S4; verify-data 共享纯函数) ----------
test('portrait-contract: 真实清单 91 项严格契约通过', () => {
  assert.equal(figures.length, 91);
  assert.equal(Object.keys(portraits).length, 91);
  const errors = validatePortraitContract({ figures, portraits, root });
  assert.deepEqual(errors, []);
});

test('portrait-contract: 91 项合成夹具通过且缺项/乱序/哈希命名/空 credit 被拒', () => {
  const sfigs = Array.from({ length: 91 }, (_, i) => ({ id: 'fig' + i }));
  const hash8 = '0123abcd';
  const fakeIO = {
    exists: () => true,
    size: () => 10,
    read: () => Buffer.alloc(10),
    sha256: () => hash8 + 'f'.repeat(56)
  };
  const base = {};
  for (const f of sfigs) {
    base[f.id] = { ava: `avatars/${f.id}-${hash8}.jpg`, mask: `portraits/${f.id}.png`, credit: 'Commons:x.jpg(Public domain)', v: 5 };
  }
  assert.deepEqual(validatePortraitContract({ figures: sfigs, portraits: base, root: '/v', io: fakeIO }), []);
  const missing = { ...base };
  delete missing.fig0;
  assert.ok(validatePortraitContract({ figures: sfigs, portraits: missing, root: '/v', io: fakeIO }).some(e => e.includes('人物 "fig0" 无 portraits 清单项')));
  const reordered = {};
  reordered.fig1 = base.fig1; reordered.fig0 = base.fig0;
  for (let i = 2; i < 91; i++) reordered['fig' + i] = base['fig' + i];
  assert.ok(validatePortraitContract({ figures: sfigs, portraits: reordered, root: '/v', io: fakeIO }).some(e => e.includes('清单顺序与 figures.js 不一致')));
  const badName = { ...base, fig0: { ...base.fig0, ava: 'avatars/fig0-deadbeef.jpg' } };
  assert.ok(validatePortraitContract({ figures: sfigs, portraits: badName, root: '/v', io: fakeIO }).some(e => e.includes('文件名哈希')));
  const empty = { ...base, fig0: { ...base.fig0, credit: '  ' } };
  assert.ok(validatePortraitContract({ figures: sfigs, portraits: empty, root: '/v', io: fakeIO }).some(e => e.includes('credit 不能为空')));
  const badMask = { ...base, fig0: { ...base.fig0, mask: 'avatars/x.png' } };
  assert.ok(validatePortraitContract({ figures: sfigs, portraits: badMask, root: '/v', io: fakeIO }).some(e => e.includes('mask 应为 portraits/fig0.png')));
  const badV = { ...base, fig0: { ...base.fig0, v: '5' } };
  assert.ok(validatePortraitContract({ figures: sfigs, portraits: badV, root: '/v', io: fakeIO }).some(e => e.includes('v 应为整数')));
});

test('portrait-contract: 文件缺失/为空与非对象清单被拒', () => {
  const sfigs = Array.from({ length: 91 }, (_, i) => ({ id: 'fig' + i }));
  const hash8 = '0123abcd';
  const base = {};
  for (const f of sfigs) {
    base[f.id] = { ava: `avatars/${f.id}-${hash8}.jpg`, mask: `portraits/${f.id}.png`, credit: 'c', v: 5 };
  }
  const missingFileIO = {
    exists: (p) => !p.endsWith('fig0-' + hash8 + '.jpg'),
    size: () => 10,
    read: () => Buffer.alloc(10),
    sha256: () => hash8 + 'f'.repeat(56)
  };
  assert.ok(validatePortraitContract({ figures: sfigs, portraits: base, root: '/v', io: missingFileIO }).some(e => e.includes('public/avatars/fig0-' + hash8 + '.jpg 不存在')));
  const emptyFileIO = { exists: () => true, size: () => 0, read: () => Buffer.alloc(0), sha256: () => '' };
  assert.ok(validatePortraitContract({ figures: sfigs, portraits: base, root: '/v', io: emptyFileIO }).some(e => e.includes('为空文件')));
  assert.ok(validatePortraitContract({ figures: sfigs, portraits: null, root: '/v', io: missingFileIO }).includes('src/data/portraits.js 未导出 portraits 对象'));
});

// 运行
const failures = [];
let runStorageRestored = false;
try {
  for (const { name, run } of tests) {
    try {
      run();
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
    }
  }
} finally {
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else delete globalThis.localStorage;
  runStorageRestored = true;
}
if (!runStorageRestored) throw new Error('unreachable');
if (failures.length) {
  console.error(`逻辑回归测试失败 ${failures.length} 项:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
assert.ok(tests.length >= 30, `逻辑回归项数不足: ${tests.length}`);
console.log(`逻辑回归测试通过: ${tests.length} 项`);
