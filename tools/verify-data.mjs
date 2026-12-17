/**
 * 数据契约校验(零依赖,退出码 0=通过 / 1=违反)。
 * 把 AGENTS.md「关键约定 1/2/6」与 portraits 清单变成可跑断言:
 *   [1] quotes[].f 必须是 figures[].id,且每位人物至少 1 条语录;
 *   [2] figures[].group 必须落在 groups 的 4 个 key 内,id 不重复;
 *   [3] index.html 中 getElementById 依赖的 id 必须存在;
 *   [4] PORTRAIT_PLANES 恰好 4 项、v 为整数且引用的人物存在;
 *   [5] quotes 文本无全角逗号 U+FF0C、无 < > 与控制字符、无批内重复(f+t);
 *   [6] src/data/portraits.js 严格 91 项(顺序同 figures.js): ava/mask 文件存在非空,
 *       credit 非空, v 为整数, 头像文件名内容哈希与文件一致; 缺项直接报 error。
 * 运行:npm run verify(即 node tools/verify-data.mjs)
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { quoteKey, validateLibraryQuote, figureIssues, groupIssues } from './lib/data-quality.mjs';
import { validatePortraitContract, createNodeIO, FLAGSHIP_IDS } from './lib/portrait-contract.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warn = [];

const { quotes } = await import('file://' + join(root, 'src/data/quotes.js').replace(/\\/g, '/'));
const { figures, figureMap, groups } = await import('file://' + join(root, 'src/data/figures.js').replace(/\\/g, '/'));
const ids = new Set(figures.map(f => f.id));

// [2] 人物与分组深层契约
for (const e of groupIssues(groups, figures)) errors.push(e);
for (const e of figureIssues(figures, groups)) errors.push(e);

// [1] 语录 → 人物与语录字段契约
const counts = {};
const groupQuoteCounts = {};
const seen = new Set();
let dup = 0;
for (let i = 0; i < quotes.length; i++) {
  const q = quotes[i];
  for (const m of validateLibraryQuote(q, ids)) errors.push(`quotes[${i}] ${m}`);
  if (q && typeof q.f === 'string') {
    const f = figureMap[q.f];
    if (f) {
      counts[q.f] = (counts[q.f] || 0) + 1;
      groupQuoteCounts[f.group] = (groupQuoteCounts[f.group] || 0) + 1;
    }
  }
  const key = quoteKey(q);
  if (seen.has(key)) dup++;
  seen.add(key);
}
for (const f of figures) {
  if (!counts[f.id]) errors.push(`人物 "${f.id}" 没有任何语录(会按权重 1 分到星点并兜底第 1 句)`);
}
for (const g of groups) {
  if (g && typeof g.key === 'string' && !groupQuoteCounts[g.key]) {
    errors.push(`分组 "${g.key}" 至少需要 1 条语录`);
  }
}
if (dup) errors.push(`发现 ${dup} 条重复语录(同人物同文本)`);

// [3] index.html 的 DOM id(main.js getElementById 依赖)
const html = readFileSync(join(root, 'index.html'), 'utf8');
const htmlIds = new Set([...html.matchAll(/id="([a-z0-9-]+)"/g)].map(m => m[1]));
const mainSrc = readFileSync(join(root, 'src/main.js'), 'utf8');
const needed = [...mainSrc.matchAll(/getElementById\('([a-z0-9-]+)'\)/g)].map(m => m[1]);
for (const id of needed) {
  if (!htmlIds.has(id)) errors.push(`index.html 缺少 main.js 依赖的 id "${id}"`);
}

// [4] 肖像平面:恰好 4 项,v 为整数,人物存在
const planes = [];
const planeBlock = mainSrc.match(/const\s+PORTRAIT_PLANES\s*=\s*\[([\s\S]*?)\];/);
if (!planeBlock) {
  errors.push('src/main.js 未找到 PORTRAIT_PLANES 定义');
} else {
  for (const m of planeBlock[1].matchAll(/\{([\s\S]*?)\}/g)) {
    const body = m[1];
    const idM = body.match(/id:\s*'([a-z0-9-]+)'/);
    const vM = body.match(/v:\s*([^,}\s]+)/);
    planes.push({ id: idM ? idM[1] : null, vRaw: vM ? vM[1] : null });
  }
}
if (planes.length !== 4) errors.push(`PORTRAIT_PLANES 应恰好 4 项,实际 ${planes.length} 项`);
for (const p of planes) {
  if (!p.id || !ids.has(p.id)) errors.push(`PORTRAIT_PLANES 引用了不存在的人物 "${p.id}"`);
  if (!p.vRaw || !/^-?\d+$/.test(p.vRaw)) errors.push(`PORTRAIT_PLANES("${p.id}").v 应为整数,得到 ${p.vRaw}`);
}
const planeIds = planes.map(p => p.id).filter(Boolean);

// [6] portraits 清单与文件一致性(严格 91/91 契约; 共享纯函数见 lib/portrait-contract.mjs)
const pFile = join(root, 'src/data/portraits.js');
if (existsSync(pFile)) {
  const { portraits } = await import('file://' + pFile.replace(/\\/g, '/'));
  for (const e of validatePortraitContract({ figures, portraits, root, io: createNodeIO(), flagshipIds: new Set(FLAGSHIP_IDS) })) errors.push(e);
} else {
  errors.push('src/data/portraits.js 不存在(肖像清单缺失)');
}

if (warn.length) console.log('提醒:');
for (const w of warn) console.log('  - ' + w);
if (errors.length) {
  console.error(`\n数据契约校验失败,共 ${errors.length} 个问题:`);
  for (const e of errors) console.error('  × ' + e);
  process.exit(1);
} else {
  console.log(`数据契约校验通过:${figures.length} 位人物 / ${quotes.length} 条语录 / ${groups.length} 个分组 / 肖像平面 ${planeIds.length} 块`);
}
