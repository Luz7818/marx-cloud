/** 每人物在 quotes.js 当前库中的语录条数(最少的排前面),另列批次中尚未入库的键差集增量。 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { quoteKey, readBatchLines } from './lib/data-quality.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const quotesSrc = join(root, 'data', 'quotes-src');
const { quotes } = await import('file://' + join(root, 'src/data/quotes.js').replace(/\\/g, '/'));
const { figures } = await import('file://' + join(root, 'src/data/figures.js').replace(/\\/g, '/'));

const libKeys = new Set();
const cnt = {};
for (const q of quotes) {
  libKeys.add(quoteKey(q));
  cnt[q.f] = (cnt[q.f] || 0) + 1;
}

const batchKeys = new Set();
let failed = false;
for (const entry of readBatchLines(quotesSrc)) {
  if (entry.error) {
    console.error(`${entry.at} JSON解析失败: ${entry.error}`);
    failed = true;
    continue;
  }
  const o = entry.value;
  if (!o || typeof o !== 'object' || Array.isArray(o)) {
    console.error(`${entry.at} 批次行不是 JSON 对象`);
    failed = true;
    continue;
  }
  batchKeys.add(quoteKey(o));
}

const unmerged = [...batchKeys].filter(k => !libKeys.has(k)).length;
const rows = figures.map(f => [cnt[f.id] || 0, f.id, f.name]).sort((a, b) => a[0] - b[0]);
for (const [n, id, name] of rows) console.log(String(n).padStart(4), id.padEnd(16), name);
console.log(`合计(当前库): ${quotes.length}`);
console.log(`未合并批次增量: ${unmerged} 条`);
if (failed) process.exit(1);
