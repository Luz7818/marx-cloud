/**
 * 语录批次合并工具(数据扩充流水线专用,不进构建)。
 * 把 data/quotes-src/ 下全部 quotes-*.ndjson 追加到 src/data/quotes.js 末尾(在结尾的 ]; 之前插入)。
 * 用法:node tools/merge.mjs [--dry]
 *   --dry  只预览将追加的条数,不写文件。
 * 写入前逐行用 validateBatchQuote 严格校验,任一错误收集打印 file:line 后退出 2 且不写文件;
 * 幂等性:以「人物+去空白正文」判重,已入库或批内重复的行跳过。
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBatchLines, validateBatchQuote, quoteKey } from './lib/data-quality.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const quotesSrc = join(root, 'data', 'quotes-src');
const dry = process.argv.includes('--dry');

const { quotes } = await import('file://' + join(root, 'src/data/quotes.js').replace(/\\/g, '/'));
const { figures } = await import('file://' + join(root, 'src/data/figures.js').replace(/\\/g, '/'));
const validIds = new Set(figures.map(f => f.id));

let files;
try {
  files = readdirSync(quotesSrc).filter(f => f.endsWith('.ndjson')).sort();
} catch (err) {
  console.error(`无法读取批次目录 ${quotesSrc}: ${err.message}`);
  process.exit(2);
}
const entries = readBatchLines(quotesSrc);
const errors = [];
for (const entry of entries) {
  if (entry.error) {
    errors.push(`${entry.at} JSON解析失败: ${entry.error}`);
    continue;
  }
  for (const m of validateBatchQuote(entry.value, validIds)) errors.push(`${entry.at} ${m}`);
}
if (errors.length) {
  console.error(`批次校验失败,共 ${errors.length} 个问题,未写入:`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(2);
}

const existing = new Set(quotes.map(quoteKey));
const seen = new Set();
const out = [];
let skipped = 0;

for (const entry of entries) {
  const o = entry.value;
  const key = quoteKey(o);
  if (seen.has(key) || existing.has(key)) { skipped++; continue; }
  seen.add(key);
  out.push(o);
}

const sq = (s) => `'${String(s)
  .replace(/\\/g, '\\\\')
  .replace(/'/g, "\\'")
  .replace(/\n/g, '\\n')
  .replace(/\r/g, '\\r')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029')}'`;
const rendered = out.map(o => `  { f: ${sq(o.f)}, w: ${sq(o.w)}, y: ${o.y === null ? 'null' : o.y}, t: ${sq(o.t)} },`);

console.log(`批次文件 ${files.length} 个,可追加 ${out.length} 条,跳过重复 ${skipped} 条;追加后总数 ${quotes.length + out.length}`);

if (!out.length) { console.log('没有可追加的语录,结束。'); process.exit(0); }
if (dry) { console.log('(--dry 预览,未写入)'); process.exit(0); }

const qp = join(root, 'src', 'data', 'quotes.js');
const src = readFileSync(qp, 'utf8');
const idx = src.lastIndexOf('];');
if (idx === -1) { console.error('quotes.js 结尾未找到 ];'); process.exit(2); }
let head = src.slice(0, idx).replace(/\s*$/, '');
if (!head.endsWith(',')) head += ',';
head += '\n';
const body = rendered.join('\n') + '\n';
writeFileSync(qp, head + body + '];\n');
console.log(`已写入 ${qp}(+${out.length} 条)`);
