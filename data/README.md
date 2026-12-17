# data/ —— 语录批次语料

> 用途:说明语录扩充流水线的批次 ndjson 放在哪、如何校验与合并、为什么合并后仍留仓。

`quotes-src/` 下的 `quotes-*.ndjson` 是语录扩充流水线的批次语料:人工整编,经
`tools/selfcheck.mjs` 严格校验、`tools/merge.mjs` 校验后以「人物+去空白正文」判重幂等追加进
`src/data/quotes.js` 末尾。校验规则与 `verify-data.mjs` 共用 `tools/lib/data-quality.mjs`。
合并完成后批次文件仍留仓供追溯;运行时只读 `src/data/quotes.js`,`npm run build` 不经过本目录。

## 文件清单

本目录一级只有这份板块说明;实际文件都在 `quotes-src/` 子目录:

| 文件 | 干什么 | 备注 |
|---|---|---|
| `quotes-src/quotes-<组名>-<人物id>-<序号>.ndjson` | 75 个语录批次,每行一条 JSON(`f` 人物 id / `w` 著作 / `y` 年份 / `t` 原文) | `tools/selfcheck.mjs` 校验、`tools/merge.mjs` 合并;已合并批次留仓,勿再改动 |

## 子目录

| 子目录 | 负责 |
|---|---|
| `quotes-src/` | 语录批次语料:按组名与人物 id 分文件的 ndjson,合并进 quotes.js 后留仓追溯 |

## 流水线命令与 `--all` 语义

```bash
node tools/selfcheck.mjs <批次名>   # 1) 合并前严格校验新批次:JSON/字段/长度/禁用字符/批内与批间重复/与现有库重复均报错
node tools/merge.mjs --dry          # 2) 预览:批次文件数、可追加条数、跳过重复条数、追加后总数(不写文件)
node tools/merge.mjs                # 3) 写入前再次逐行 validateBatchQuote;有错打印 file:line 后退出 2 不写文件
node tools/selfcheck.mjs --all      # 4) 合并后全量体检:库内 quotes.js + 全部批次 ndjson
node tools/coverage.mjs             # 5) 当前库每人物条数分布 + 未合并批次增量
npm run verify                      # 6) 深层数据契约(人物/分组/DOM/肖像清单等)
npm run build                       # 7) 构建验证
```

- **新批次严格口径**(`validateBatchQuote`):`f` 合法、`w` 以《》包裹、`y` 为年份或 null、`t` 6–130 字、
  禁全角逗号 U+FF0C、禁半角双引号 `"`、禁 `< >` 与控制字符;与现有库重复按错误计。
- **`--all` 全量口径**:库内条目按 `validateLibraryQuote` 校验(允许历史半角 `"`,禁 `< >`/控制字符,
  校验 `w`/`y` 类型);批次条目按 `validateBatchQuote` 校验;与库内重复计为「已入库」不报错,
  批内/批间重复报错;库内独有条目单独计数。当前干净仓库输出:
  「库内独有 1039 条(不在批次中)」与「库内 5897 条 + 批次 4858 条(已入库 4858,未入库 0),问题 0 个 ✓」,
  退出码 0;`--post` 仅保留兼容开关(单批次下跳过与现有库重复检查)。
- **`merge` 失败语义**:任一行解析或校验失败会收集全部 `file:line` 打印后退出 2,不写文件;
  `--dry` 与正式运行共用同一校验;输出行转义 `\\ ' \n \r \u2028 \u2029`。
- **`coverage` 口径**:只统计当前库,末尾打印 `合计(当前库): 5897` 与 `未合并批次增量: 0 条`(键差集),
  解析失败打印 `file:line` 并退出 1;不再把批次重复计入当前库。
- **`verify-data` 分工**:人物/分组/肖像清单/DOM/禁用字符等深层契约以 `npm run verify` 为权威;
  `selfcheck` 专注语录文本与批次逐行校验。两者共享 `tools/lib/data-quality.mjs`。

## 和谁打交道

- **上游**:人工整编的新批次文件(命名遵循 `quotes-<组名>-<人物id>-<序号>.ndjson`,
  t 必须是真实可查的经典原文,宁少勿滥)。
- **下游**:`tools/selfcheck.mjs`(校验)→ `tools/merge.mjs`(追加写 `../src/data/quotes.js`)→
  `tools/coverage.mjs`(当前库分布与未合并增量)。
- **改这里之后要跑**:`node tools/selfcheck.mjs <批次名>`(合并前问题 0 个)→ `node tools/merge.mjs --dry`
  预览 → 正式合并 → `node tools/selfcheck.mjs --all`(库内+批次问题 0 个)→ `npm run verify` + `npm run build`。

## 别动

- 不要改已合并进 quotes.js 的批次文件:merge 以此判重,改动会被当新语录重复追加,
  破坏「语录下标即对外编号」契约;纠错直接改 `src/data/quotes.js` 并评估编号影响。
- 不要把批次文件改名成其他扩展名或挪出 `quotes-src/`:`selfcheck / merge / coverage` 都按
  `data/quotes-src/*.ndjson` 扫描,挪走后 selfcheck 报「找不到批次文件」、merge 追加 0 条。
- 新批次先过 `node tools/selfcheck.mjs <批次名>`(问题 0 个)再合并;`t`/`w` 含全角逗号或
  `t` 含半角双引号会被判不合格(库内历史半角 `"` 保留,不得据此放宽批次校验)。
