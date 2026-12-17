# 思想云 · Marx Cloud 测试规范

> 用途：给改完代码要验证的人。本仓没有通用测试框架（有意,见 `docs/ARCHITECTURE.md`）,
> 但有只依赖 Node 内置或已有 devDependencies 的逻辑回归、图像管线回归、肖像静态质检、
> 肖像浏览器遍历验收与浏览器冒烟脚本;
> 门禁是数据契约 + 图像回归 + 逻辑回归 + 肖像质检 + 肖像浏览器验收 + 语法检查 + 构建 +
> 工具链门禁 + 浏览器实测。

## 测试分层

| 层 | 管什么 | 怎么做 |
|---|---|---|
| 语法检查 | 全部源码可解析 | `node --check` 逐文件,无输出即过;当前 `45` 个文件(`src` 23 个 `.js` + `tools` 21 个 `.mjs` 含 `lib/` 4 个 + `vite.config.js`) |
| 数据契约 | 语录↔人物、分组、DOM id、无全角逗号、无重复、必需字段/hex 色、`PORTRAIT_PLANES`、肖像清单严格 91 项/顺序/哈希命名/掩膜路径/credit | `npm run verify`（`tools/verify-data.mjs` 与 `tools/lib/data-quality.mjs`,零依赖） |
| 图像管线回归 | 旧面部影调/细节/高光/边界/确定性 + v2 `boxBlurFull`、背景分割、合成夹具、切肩线、覆盖表指纹、字母图版规格与逐字节确定性(18 项) | `node tools/test-image-pipeline.mjs`（使用 Node 内置断言与已有 `pngjs`,输出「图像管线测试通过」） |
| 逻辑回归 | 数据校验、esc 转义与含引号数据、收藏/偏好清洗、画质状态机、检索/著作索引与总数口径、coverage 差集、真实数据全量校验 | `node tools/test-logic.mjs`（零依赖 `node:assert/strict`,当前 46 项,输出「逻辑回归测试通过: 46 项」） |
| 肖像静态质检 | 91 项清单 / 91 头像 / 91 掩膜(87 按需[83 真实 + 4 占位] + 4 旗舰) / 91 条 credits(87+4)、哈希命名与内容一致、旗舰基线 SHA 不改、占位与身份字段明确标注、独立重算 A4/A5、gate-report 切肩/门控校验、源像素下限/不上采样(离线限制如实降级 low/informational)、`whiteFace`/`faceStd`、结构化人工复检记录(`portrait-manual-review.mjs`)、联系表/模拟图/报告 | `node tools/portrait-qa.mjs`（已有 `jpeg-js`/`pngjs`,确定性;输出到 `.zcode/portrait-audit/final/`;high/medium 退出 1,仅 low 退出 0;当前实测 `PASS high=0 medium=0 low=67`,`strict91=false`,A4/A5 failed=0/87;校准偏离在报告逐项披露,详见 `qa-report.md`） |
| 肖像浏览器验收（本地） | 启动四旗舰掩膜、侧栏 91 头像加载、91 位换装请求 200 与星尘肖像安装、无失败 Toast/行内错误、4 位占位截图、1440/390 布局与横向溢出 | `node tools/portrait-browser-check.mjs`（Node ≥22 + 本机 Chrome/Edge + 先 `npm run build`;零新依赖;缺环境退出 2;实测 91/91 头像、91/91 掩膜、`failures=0`、17 张截图） |
| 构建 | 产物可生成、体积口径、模块数 | `npm run build`,退出码 0（当前 `27 modules transformed`;单 chunk 超 900 kB 会打印 `chunk size` 警告,属已知设计,见 `AGENTS.md`） |
| 浏览器冒烟（本地可选） | 核心回归 12 场景:启动基线、观测台、侧栏与空态、语录卡/收藏/hash/focus、坏数据自愈与越界 Toast、快速换装竞态、拾取上限与配对、390/1000/720 布局、减动、错误页与帮助层叠、持久化/著作/寻句/含引号语录 | `node tools/smoke-preview.mjs`（零依赖 CDP,需 Node ≥22 与本机 Chrome/Edge;找不齐环境打印说明并退出 2;CI node 20 不跑） |
| 浏览器实测 | 交互、视觉与未纳入冒烟的人工项 | `npm run preview` 开 `http://localhost:4173/`,按改动范围与 S8 人工清单逐项走查 |

## 运行命令

```bash
npm run verify
node tools/test-image-pipeline.mjs
node tools/test-logic.mjs
node tools/portrait-qa.mjs
files="$(find src tools -type f \( -name '*.js' -o -name '*.mjs' \) -print) vite.config.js"; printf '%s\n' $files | wc -l; for f in $files; do node --check "$f" || echo "FAIL $f"; done
npm run build
node tools/portrait-browser-check.mjs   # 需 Node >= 22 + 本机 Chrome/Edge + 已构建 dist
node tools/selfcheck.mjs --all
node tools/coverage.mjs
node tools/merge.mjs --dry
node tools/smoke-preview.mjs   # 本地浏览器冒烟(Node >= 22 + 本机 Chrome/Edge);CI 不跑
```

`dev` 起在 5173、`preview` 起在 4173。CI(`.github/workflows/deploy.yml`,node 20)实际跑四条:
`npm run verify`、`node tools/test-image-pipeline.mjs`、`node tools/test-logic.mjs`、`npm run build`
(前置 `npm ci`);`portrait-qa`、`portrait-browser-check`、`smoke-preview` 与
`selfcheck/coverage/merge` 门禁留在本地或验收阶段运行。

## 全量门禁清单(每轮提交前)

```bash
npm run verify
node tools/test-image-pipeline.mjs
node tools/test-logic.mjs
node tools/portrait-qa.mjs
files="$(find src tools -type f \( -name '*.js' -o -name '*.mjs' \) -print) vite.config.js"; printf '%s\n' $files | wc -l; for f in $files; do node --check "$f" || echo "FAIL $f"; done
npm run build
node tools/portrait-browser-check.mjs
node tools/selfcheck.mjs --all
node tools/coverage.mjs
node tools/merge.mjs --dry
grep -c "var(--dur" src/style.css
grep -nE "transition[^;]*[0-9.]+m?s" src/style.css | grep -v "var(--dur"
grep -rn "easeInOutCubic" src/
grep -n "backdrop-filter" src/style.css
grep -nE "font-size:\s*(9|10)px" src/style.css
grep -nE "rgba\(152,\s*160,\s*179" src/style.css
grep -rl "$(printf '\xef\xbc\x8c')" --include='*.md' --include='*.js' --include='*.mjs' --include='*.html' --include='*.css' --include='*.yml' --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=.git --exclude-dir=.zcode .
(cd .. && python 文档标准/check_docs.py Marx_Cloud)
node tools/smoke-preview.mjs   # 需 Node >= 22 与本机 Chrome/Edge,CI 不跑
```

预期要点:

- `grep -c "var(--dur" src/style.css` >0(当前 161);裸秒 transition 仅剩带豁免注释的行(首次打开三段错峰
  0.05/0.12/0.19s 与 reduced-motion 0.01ms 直切档);`easeInOutCubic` 只出现在 `src/core/easing.js`
  与 `main.js`/`scene.js` 引用;`grep -nE "font-size:\s*(9|10)px"` 与旧 muted 字面量
  `rgba(152, 160, 179` 均为 0 输出;`backdrop-filter` 只允许出现在 `#quote-card`、`#kbd-help`
  (各含 `-webkit-` 配对行)与 `(pointer: coarse)/(max-width: 720px)/(prefers-reduced-transparency: reduce)`
  的禁用覆盖规则;所有 `:hover` 规则都在 `@media (hover: hover) and (pointer: fine)` 门控内。
- `selfcheck --all` 当前输出含「库内独有 1039 条(不在批次中)」与「库内 5897 条 + 批次 4858 条(已入库 4858,未入库 0),
  问题 0 个 ✓」,退出码 0;`coverage` 末两行为 `合计(当前库): 5897` 与 `未合并批次增量: 0 条`;
  `merge --dry` 为「批次文件 75 个,可追加 0 条,跳过重复 4858 条;追加后总数 5897」。
- U+FF0C 口径:除 `TODO.md` / `HISTORY.md` 旧条目里的既有全角逗号基线外,全仓受控文本必须 0 输出。
  上面全仓 grep 只应列出 `TODO.md` 与 `HISTORY.md`(仅旧条目基线);不得出现 `目录说明.md`、
  各子目录 README、`docs/`、`src/`、`tools/`、`index.html`、`.github/`。新增/修改文本一律半角逗号;
  不得改写旧条目来消基线。可用 `git diff -- TODO.md HISTORY.md` 核对只有新增条目/当前进度段
  且新增行无 U+FF0C。
- `check_docs` 退出码 0,阻断 无,提醒 无。
- `portrait-qa.mjs` 当前输出 `Portrait QA: PASS high=0 medium=0 low=67`,退出码 0(`strict91=false`;
  A4/A5 failed=0/87;`sourceBelowMin=30/83`):真实质量项(13 位头像近黑占比>0.10、1 位均值>175、
  1 位标准差<55、8 位 A4 顶留白、8 位 A5 脸窗、2 位掩膜底角残留、3 位掩膜 hf>0.30)已修复;
  67 条 low 为 36 条离线源分辨率限制(30 位掩膜+6 位头像;离线源限制,未换源;已降级 low/informational)、
  18 条 gate-report needsManualFrame 提示、5 条掩膜高频 0.28-0.30 提示、2 条人工 low 头像、2 条人工 low 掩膜与
  4 条占位说明;完整结论与校准偏离(`gradActive`/`featContrast`/`whiteFace`)在
  `.zcode/portrait-audit/final/qa-report.md` 逐项披露。`strict91=false` 披露 4 位离线占位非历史肖像、
  87 位 legacy 来源待联网核验、30 位源像素低于 §1.3 下限;离线发布验收 PASS 不等于 strict-91 已满足,
  不得通过放宽真实质量阈值或伪造来源/占位变绿。
- `portrait-browser-check.mjs` 当前输出 `avatarsLoaded=91/91`、`masksOk=91/91`、`failures=0`、`pass=true`,
  17 张截图写入 `.zcode/acceptance/portraits-*.png`(含 `portraits-placeholders.png` 与 `portraits-reps.png`)。

## 动效令牌哨兵（2026-11-11 批2 起进矩阵,2026-12-16 v2 扩展）

```bash
grep -c "var(--dur" src/style.css    # >0:四档阶梯有真实消费
grep -nE "transition[^;]*[0-9.]+m?s" src/style.css | grep -v "var(--dur"   # 仅剩带豁免注释的行(首次打开错峰延迟、reduced-motion 直切档)
grep -rn "easeInOutCubic" src/       # 仅剩 src/core/easing.js 单源定义与其 import/调用
grep -n "backdrop-filter" src/style.css   # 仅 #quote-card / #kbd-help 两处 + 禁用覆盖
grep -nE "font-size:\s*(9|10)px" src/style.css   # 必须 0 输出(最小字号 11px)
grep -nE "rgba\(152,\s*160,\s*179" src/style.css   # 必须 0 输出(旧 muted 淘汰)
```

时长一律从 `:root` 四档 `--dur-1..4` 取(.12/.18/.24/.30s),抽屉/侧栏/开场退场用 `--dur-drawer`(.34s)
与 `--ease-drawer`;曲线三缓动 `--ease-out/--ease-in-out/--ease-spring` 单源,JS 逐帧曲线统一
`src/core/easing.js`。新增过渡不许写裸秒数或手写 cubic-bezier;确需跳出阶梯必须带
「豁免(档位):理由」注释。`backdrop-filter` 只允许 `#quote-card` 与 `#kbd-help`(blur ≤8px),
并在 `(pointer: coarse)`、`(max-width: 720px)`、`(prefers-reduced-transparency: reduce)` 下设为 none。
`:hover` 规则全部写在 `@media (hover: hover) and (pointer: fine)` 内(触屏无 hover 残留)。
`prefers-reduced-motion: reduce` 下 CSS 全局 0.01ms 且延迟归零,JS 关闭自动巡游/摇摄、缩短 flyTo 与换装。

## selfcheck 语义与输出

- `node tools/selfcheck.mjs <批次名>`:合并前严格校验该批次(JSON 解析、对象形态、`f` 合法、`w` 以《》包裹、
  `y` 合法、`t` 长度与禁用字符、批内/批间重复、与现有库重复即报错);退出码 0(问题 0)/1。
- `node tools/selfcheck.mjs --all`:合并后全量体检,同时校验库内 `quotes.js`(validateLibraryQuote)与
  `data/quotes-src/` 全部批次 ndjson(validateBatchQuote);与库内重复计为「已入库」不报错,
  批内/批间重复报错;输出「库内独有 N 条(不在批次中)」与
  「库内 5897 条 + 批次 4858 条(已入库 4858,未入库 0),问题 0 个 ✓」;当前退出码 0。
- `--post`:保留兼容开关;`--all` 下已入库重复只计数不报错,单批次 `--post` 跳过与现有库重复检查。
- 人物/分组/肖像清单等深层契约仍以 `node tools/verify-data.mjs`(`npm run verify`)为权威;
  `coverage.mjs` 解析失败打印 `file:line` 并退出 1;`merge.mjs` 校验失败退出 2 且不写文件。

## 浏览器冒烟:环境、场景与覆盖边界

### 环境与运行

- 依赖:Node ≥ 22(内置 `fetch` 与 `WebSocket`)+ 本机 Chrome 或 Edge(`CHROME_PATH` 可指定路径,
  否则探测常见安装路径);不引入 npm 依赖,CI(node 20)不跑。
- 缺少 Node ≥22 或浏览器时打印说明并退出 2;`dist/index.html` 不存在时提示先 `npm run build` 并退出 2。
- 脚本用 `node:http` 起临时静态服务服务 `dist/`(正确 MIME、`/` → `index.html`、随机空闲端口),
  spawn headless Chrome(`--headless=new --disable-gpu --use-gl=angle --use-angle=swiftshader
  --enable-unsafe-swiftshader --remote-debugging-port=<free> --user-data-dir=<tmp>`),经 CDP 驱动;
  finally 清理浏览器、服务器与临时 profile。
- 每个场景独立:CDP `Storage.clearDataForOrigin` 清空源存储,`DOMStorage.setDOMStorageItem` 预置
  `marxcloud.prefs.v1` / `marxcloud.favs.v1`,视口用 `Emulation.setDeviceMetricsOverride` 精确设置
  (headless `--window-size=390,844` 会被夹到 500px 左右),并通过 `about:blank` 中间导航保证完整重载。
  等待一律条件轮询,失败时报告最后值;截图写入 `.zcode/acceptance/`(gitignore)。
- 场景 1-12:① 1440×900 `/?lite#q=118` 深链与启动基线(无异常/console error、loading 移除、
  `.card-quote` 含「梨子」、19 个 id 静态契约与运行时 18 个存在、`?lite` 画质 `{low,locked,true,3600}`、
  `sampleDigest` 非空)② 观测台开合/Esc 焦点归还/子元素与 body 父级 ③ 侧栏初始开合、inert、
  书脊聚焦、页签 ArrowRight、搜索 `zzzz` 空态与清除 ④ 按 R 打开卡片聚焦 `.card-quote`、ArrowRight
  换句与 hash 同步、收藏 localStorage、Esc 清 hash 与焦点归还、hashchange 切换与同值去重 ⑤ 坏
  favs `{}`/prefs `"abc"` 自愈、越界 favs 清洗、`#q=999999` 最后一句与 `#toast-alert .toast-item.err`
  ⑥ 快速换装 A→B(<50ms)后正对槽位与字幕为 B ⑦ 单次同步 evaluate 内拾取网格扫描、下标 <
  drawRange.count、Node 侧配对核对、归零返回 -1、恢复一致、低档 visibleCount 上限 ⑧ 390×844 无横向
  滚动、品牌/工具栏不相交、顶栏与抽屉/关闭按钮 44px、搜索框 16px、卡片在视口与 62dvh 内、观测台层叠
  ⑨ 1000×700 隐藏 `.btn-t`、观测台 `#speed` 可见、720 截图 ⑩ 减动下 `prefersReducedMotion()`、
  armAuto 1.5s 后 `autoT===0`/`traveling===false`/theta 不变、transitionDuration 数值 ≤0.001s;
  无减动对照 `autoT>0` ⑪ 拦截 `*marx-mask.png*` 出现 body 级 `.boot-error`(`role=alert`、重试/查看帮助、
  `#loading` aria 状态)、查看帮助可见且 `elementFromPoint` 命中 `.kb-card`、Esc 与 `.kb-close` 关闭后
  错误页仍在、解除拦截恢复 ⑫ 画质 high/拾句/速度经 prefs 重载保持、著作 `共 1313 部`、寻句「人民」
  真实总数大于显示条数、含半角双引号语录 `#q` 深链文本精确匹配。
- 当前实测:`12` 个场景全 PASS,152 项断言全部通过,截图 10 张(`1440-starmap-card.png`、`1440-observatory.png`、
  `1440-help.png`、`1440-panel.png`、`1000-observatory.png`、`720-starmap.png`、`390-drawer.png`、
  `390-card.png`、`intro.png`、`boot-error.png`)。

### 冒烟覆盖边界(不得用「smoke 全 PASS」替代切片验收)

smoke 只覆盖上述核心可回归项;以下边界列在 S8 人工走查步骤,不用「smoke 全 PASS」替代切片验收:
悬停 90ms 意图延迟与 80ms 宽限、分享状态机(shared/copied/cancelled/failed)、开场/关于焦点陷阱与快速重开、
P 暂停文案、修饰键与输入法不劫持、图形上下文丢失与恢复、按需掩膜失败 Toast/行内状态与 15s 冷却、
画质高/低/自适应切换全联动、44px 全量清单(含侧栏/卡片/观测台控件)、chrome-off 连续切换与逐元素 inert
恢复、真实触屏真机帧率与留影下载、星点悬停高亮等待评估项。`?lite` 只验证锁定 low 与 visibleCount 3600,
不替代 `--disable-webgl` 等环境矩阵。

## 用例编写规范

本仓不引入测试框架（有意）。数据扩充走 `tools/selfcheck.mjs` 批校验
（批次语料在 `data/quotes-src/`,跑 `node tools/selfcheck.mjs --all`）,新增数据必须先过它再合并；
图像算法走 `node tools/test-image-pipeline.mjs`,逻辑基座走 `node tools/test-logic.mjs`,
浏览器核心回归走 `node tools/smoke-preview.mjs`,肖像静态质检走 `node tools/portrait-qa.mjs`,
肖像浏览器遍历验收走 `node tools/portrait-browser-check.mjs`。它们都是直接执行的脚本文件,
只使用 Node 内置能力与已有 devDependencies,不要为「工程化」引入测试框架/lint/TypeScript 或新依赖。

## 肖像 v2 管线:确定性、质检与浏览器验收

改动 `tools/lib/image-pipeline.mjs`、`tools/lib/portrait-v2.mjs`、`tools/portrait-overrides.mjs`、
`prepare-mask.mjs` 或 `make-portraits.mjs` 后,先跑 `node tools/test-image-pipeline.mjs`(18 项),
再完整运行生成器。`make-portraits.mjs` 正式生成必须不带 `--only`,确保 91 项运行时清单与全部
头像/掩膜齐全;`--only=id,id` 只写 `.zcode/portrait-preview/<id>/` 与 `summary.json`,不碰
`public/`、`src/data/portraits.js`、`CREDITS.md`;`--preview` 只写 `tools/preview-p-<id>.png`。

**确定性两轮口径**:第一轮完整运行 `node tools/make-portraits.mjs` 后,记录 4 张旗舰掩膜
(`public/*-mask.png`,字节应保持不变)、87 张按需掩膜(`public/portraits/*.png`)、91 张头像
(`public/avatars/*.jpg`)、`src/data/portraits.js` 与 `public/portraits/CREDITS.md` 的 SHA-256;
立即以同样命令完整生成第二轮并再次计算,两轮摘要必须逐项相同。算法有意变化时生成物相对 Git
出现差异是预期结果,确定性判据是第二轮与第一轮相同,不是要求生成物恢复为 Git-clean。全量生成
先写 `.zcode/portrait-stage/` 暂存并在全部校验通过后原子提交,失败时旧产物保持不变。

**静态质检**:`node tools/portrait-qa.mjs` 只读校验 91 位人物 / 91 项清单 / 91 张头像 /
91 张掩膜(87 张按需 360×450 + 4 张旗舰 500×H 基线 SHA 不变) / 91 条 credits(87 真实 + 4 占位),
核对哈希命名、通道/体积、`v` 版本、credits 与 `CREDITS.md` 一致性、身份核验状态字段、占位标注
(首字母 W/D/J/L,非历史肖像,不冒充公版许可)、独立重算 A4/A5 几何与脸窗、gate-report 切肩几何与
最终前景损失、源像素下限/不上采样检查、`whiteFace`/`faceStd` 以及结构化人工复检记录
`tools/portrait-manual-review.mjs`(逐人 verdict 与自动/人工失败告警一致性)。联系表与报告固定写到
`.zcode/portrait-audit/final/`(gitignore):`avatars-contact-sheet.png`、`masks-contact-sheet.png`、
`starmap-simulation.png`、`masks-sim-all.png`、`detail/avatars-detail-p1..p6.png`、
`detail/masks-detail-p1..p8.png`、`detail/deep-review-p1..p5.png`、`detail/suspects-zoom-p1..p6.png`、
`qa-metrics.json`、`qa-report.md`;生成器同时写 `.zcode/portrait-audit/build-report.json` 与
`gate-report.json`。退出码规则:存在 high/medium 退出 1,仅 low 退出 0。当前实测为
`Portrait QA: PASS high=0 medium=0 low=67`(退出码 0;`strict91=false`;A4/A5 failed=0/87;
`sourceBelowMin=30/83`;明细见 `qa-report.md`,校准偏离逐项披露)。`strict91=false` 的离线限制
(4 位占位非历史肖像、87 位 legacy 来源待联网双证、30 位源像素低于 §1.3 下限)与离线源分辨率项
如实保留为 low/informational 披露,不作为自动退出阻断;真实图像质量阈值未放宽。

**4 位离线占位说明**:`winstanley` / `dezamy` / `jiangzhujun` 与 `liuhulan`(原来源为站姿雕像,
违反禁止雕像硬规则已移除)在当前无外网环境(本机实测 curl/WebFetch 超时)下没有可核实公版原图,
采用确定性离线字母图版占位(头像与掩膜均为衬线首字母徽章 W/D/J/L),不是历史肖像、不是 AI 生脸、
不冒充他人;清单 `credit`、`credits.json` 与 `CREDITS.md` 均明确标注
「离线字母图版占位(非历史肖像;待有网络可替换为可核实公版原图)」。待有网络后走
`fetch-portraits.mjs` 安全校验链路替换,不得手工伪造来源。

**浏览器遍历验收**:`npm run build` 后运行 `node tools/portrait-browser-check.mjs`(Node ≥22 +
本机 Chrome/Edge,缺环境退出 2),核对启动四旗舰掩膜请求、91 个头像加载(不回退 `.ava-mono`)、
91 位人物换装请求 200 与星尘肖像安装、无失败 Toast/行内错误/图片错误、4 位占位人物截图与
1440/390 布局无横向溢出,共 17 张截图写入 `.zcode/acceptance/portraits-*.png`。当前实测
`avatarsLoaded=91/91`、`masksOk=91/91`、`failures=0`、`pass=true`。

随后用 `npm run preview` 做人工浏览器验收:四个固定方向逐一确认眼鼻、嘴部和须发可辨且高光不过曝;
再点亮明暗、纹理不同的按需肖像(含 4 位占位字母图版),确认最近槽换装、五官层次和切换行为;
抽查缺头像/加载失败时 UI 仍回退姓氏徽记。自动回归与静态质检通过不能替代这一步人工视觉验收。

## 改动后的验证

| 动了什么 | 必须跑 | 通过判据 |
|---|---|---|
| 任意 `.js` / `.mjs` | `node --check` 全量循环 | 无输出;`45` 个文件计数一致 |
| 任意代码 | `npm run build` | 退出码 0（chunk 警告为已知设计,非失败）;`27 modules transformed` 与体积对账 |
| `src/data/quotes.js`、`figures.js` | `npm run verify` + 「数据规模」复核命令 | verify 退出码 0;句数/人物数/分组/肖像/著作数与预期一致 |
| `src/data/portraits.js`、`public/avatars/`、`public/portraits/` 或肖像管线 | `node tools/make-portraits.mjs` 连续两轮 + SHA-256 对比 → `node tools/verify-data.mjs` → `node tools/test-image-pipeline.mjs` → `npm run build` → `node tools/portrait-qa.mjs` → `node tools/portrait-browser-check.mjs` | 清单 91 项、91 头像、91 掩膜(87 按需[83 真实 + 4 占位] + 4 旗舰字节不变)、91 条 credit(87+4);两轮逐字节一致;verify 退出 0 无缺项提醒;QA 离线发布验收 PASS(当前 PASS high=0 medium=0 low=67,strict91=false;low 为离线源分辨率/来源与非阻断提示;不准把 strict91 伪装为 true 或放宽真实质量阈值);浏览器 91/91 头像与掩膜、failures=0 |
| `assets/portrait-src/`、`fetch-portraits.mjs`、`migrate-portrait-credits.mjs` | `node tools/migrate-portrait-credits.mjs --check` → 完整 `make-portraits.mjs` → `verify` + `portrait-qa.mjs` + `build` + `portrait-browser-check.mjs` | credits 91 条(87 真实 + 4 占位)校验通过;不得离线伪造来源;联网抓取失败退出 1 不覆盖已有文件 |
| `data/quotes-src/` 批次文件 | `node tools/selfcheck.mjs --all` → `node tools/merge.mjs --dry` → 正式合并 → `npm run verify` + `npm run build` | selfcheck 库内+批次问题 0 个;merge 可追加数符合预期 |
| 新增/修改逻辑模块(prefs/search/html/dialog/quality/favorites) | `node tools/test-logic.mjs` | 输出通过项数,退出码 0;新增断言写进同一零依赖脚本 |
| 图像管线或大型肖像掩膜 | 图像回归 → 连续两次完整生成并比 SHA-256 → `verify-data` → `portrait-qa` → build → preview | 回归 18 项通过;两轮逐字节一致;QA 如实报告全部高/中/低结果(不得放宽真实质量阈值变绿;当前 PASS high=0 medium=0 low=67,strict91=false;low 为离线源分辨率/来源证据与 needsManualFrame/高频非阻断提示);固定与按需肖像通过视觉验收 |
| `tools/emblem-ref.png` 或 make-emblem | `node tools/make-emblem.mjs` | 点位仍 3400,徽章能认出镰刀锤头 |
| `cloud.js` / `scene.js` 位置公式或拾取 | `node tools/smoke-preview.mjs` 场景 7/10 + `npm run dev` 逐姿态点星 | 全量/低档拾取上限、配对、归零与恢复断言通过;成形/散开/徽章都能点中 |
| `core/mask.js` 掩膜加载/采样 | `node tools/smoke-preview.mjs`(正常启动与拦截掩膜错误页)+ 确定性摘要对比 | 启动成功且 `sampleDigest` 稳定;拦截掩膜出现 `.boot-error` 与可重试;两次 reload 摘要一致 |
| `ui/favorites.js` / `ui/prefs.js` 持久化 | `node tools/test-logic.mjs` + `node tools/smoke-preview.mjs` 场景 5/12 | 坏数据清洗、越界/默认回退、重载后 7 项偏好保持 |
| `index.html` 的 DOM | `npm run verify` + `node tools/smoke-preview.mjs` 场景 1 | 24 个静态 id / 19 个 `getElementById` 引用一致;`#btn-view`/`#btn-quality` 为 radiogroup 容器;`#observatory` 父级为 body;无 `null` 报错 |
| `src/style.css` 或 `src/core/easing.js` 的动效 | 「动效令牌哨兵」全部 grep(见上节)+ `node tools/smoke-preview.mjs` 场景 8/9/10 | `var(--dur` >0;裸秒仅豁免行;`backdrop-filter` / 9-10px / 旧 muted 限制满足;减动与 390/1000 断言通过 |
| `.github/workflows/deploy.yml` | 目视/文本核对 + 本地依次跑 CI 四条 | `npm run verify`、`test-image-pipeline`、`test-logic`、`npm run build` 全过;node 20 兼容 |
| 提交前 | `(cd .. && python 文档标准/check_docs.py Marx_Cloud)` + 全仓 U+FF0C grep | 退出码 0,阻断 无,提醒 无;旧条目基线外 U+FF0C 无输出 |
