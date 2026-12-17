/**
 * 语录批次自检(数据扩充流水线专用,不进构建)。
 * 用法:
 *   node tools/selfcheck.mjs <批次名>   # 合并前严格校验 data/quotes-src/quotes-<批次名>*.ndjson
 *   node tools/selfcheck.mjs --all      # 合并后全量体检:库内 quotes.js + 全部批次 ndjson
 *   node tools/selfcheck.mjs --post     # 兼容旧开关;--all 下已入库重复只计数不报错
 * 校验:JSON 解析 / 对象形态 / f 合法 / w 以《》包裹 / y 合法 / t 长度与禁用字符(全角逗号、
 *       半角双引号、< >、控制字符) / 批内批间重复 / 与现有库重复(合并前严格模式)。
 */
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBatchLines, validateBatchQuote, validateLibraryQuote, quoteKey } from './lib/data-quality.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const quotesSrc = join(root, 'data', 'quotes-src');
const { quotes } = await import('file://' + join(root, 'src/data/quotes.js').replace(/\\/g, '/'));
const { figures } = await import('file://' + join(root, 'src/data/figures.js').replace(/\\/g, '/'));
const validIds = new Set(figures.map(f => f.id));

const args = process.argv.slice(2);
const post = args.includes('--post');
const batchArg = args.find(a => !a.startsWith('--'));
const allMode = args.includes('--all') || !batchArg;

let allFiles;
try {
  allFiles = readdirSync(quotesSrc).filter(f => f.endsWith('.ndjson')).sort();
} catch (err) {
  console.error(`无法读取批次目录 ${quotesSrc}: ${err.message}`);
  process.exit(2);
}
const files = allMode ? allFiles : allFiles.filter(f => f.startsWith(`quotes-${batchArg}`));
if (!files.length) {
  console.error(allMode ? '找不到批次文件:*.ndjson' : `找不到批次文件:quotes-${batchArg}*.ndjson`);
  process.exit(2);
}
const fileSet = new Set(files);
const entries = readBatchLines(quotesSrc).filter(e => fileSet.has(e.file));

function printPerFigure(perFig) {
  console.log('---- 每人物条数 ----');
  for (const [f, n] of Object.entries(perFig).sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(`  ${f.padEnd(16)} ${n}`);
  }
}

if (allMode) {
  let bad = 0;
  let total = 0;
  let inLib = 0;
  let notInLib = 0;
  const libKeys = new Set();
  const seen = new Set();
  const batchKeys = new Set();
  const perFig = {};

  for (let i = 0; i < quotes.length; i++) {
    for (const m of validateLibraryQuote(quotes[i], validIds)) {
      console.log(`quotes.js[${i}] ${m}`);
      bad++;
    }
    libKeys.add(quoteKey(quotes[i]));
  }

  for (const entry of entries) {
    total++;
    if (entry.error) {
      console.log(`${entry.at} JSON解析失败: ${entry.error}`);
      bad++;
      continue;
    }
    const o = entry.value;
    for (const m of validateBatchQuote(o, validIds)) {
      console.log(`${entry.at} ${m}`);
      bad++;
    }
    const isObj = !!o && typeof o === 'object' && !Array.isArray(o);
    if (isObj && typeof o.f === 'string') perFig[o.f] = (perFig[o.f] || 0) + 1;
    if (isObj && typeof o.f === 'string' && typeof o.t === 'string') {
      const key = quoteKey(o);
      batchKeys.add(key);
      if (libKeys.has(key)) inLib++; else notInLib++;
      if (seen.has(key)) {
        console.log(`${entry.at} 批内或批间重复`);
        bad++;
      }
      seen.add(key);
    }
  }

  const libOnly = [...libKeys].filter(k => !batchKeys.has(k)).length;
  printPerFigure(perFig);
  console.log(`库内独有 ${libOnly} 条(不在批次中)`);
  console.log(`库内 ${quotes.length} 条 + 批次 ${total} 条(已入库 ${inLib},未入库 ${notInLib}),问题 ${bad} 个${bad ? '(需修复到 0)' : ' ✓'}`);
  process.exit(bad ? 1 : 0);
}

// 合并前严格模式:批次自身 + 与现有库重复均报错(--post 兼容:跳过与现有库重复检查)
const existing = new Set(post ? [] : quotes.map(quoteKey));
const seen = new Set();
let bad = 0;
let total = 0;
const perFig = {};

for (const entry of entries) {
  total++;
  if (entry.error) {
    console.log(`${entry.at} JSON解析失败: ${entry.error}`);
    bad++;
    continue;
  }
  const o = entry.value;
  const fail = (m) => { console.log(`${entry.at} ${m}`); bad++; };
  for (const m of validateBatchQuote(o, validIds)) fail(m);
  const isObj = !!o && typeof o === 'object' && !Array.isArray(o);
  if (isObj && typeof o.f === 'string') perFig[o.f] = (perFig[o.f] || 0) + 1;
  if (isObj && typeof o.f === 'string' && typeof o.t === 'string') {
    const key = quoteKey(o);
    if (seen.has(key)) fail('批内重复');
    if (!post && existing.has(key)) fail('与现有语录库重复(请换一条)');
    seen.add(key);
  }
}

printPerFigure(perFig);
console.log(`共 ${total} 条,问题 ${bad} 个${bad ? '(需修复到 0)' : ' ✓'}`);
process.exit(bad ? 1 : 0);
