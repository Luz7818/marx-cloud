# AGENTS.md —— 项目协作与代码开发规范（唯一权威入口）

> 用途:给 AI 编码助手与所有开发者。这里是规范入口与索引:目标、原则、流程、模块规则、
> 维护矩阵、阅读清单都在这份文件里。细则一律链接到对应文件,冲突时以细则文件为准并回改本文件。
> `README.md` 与 `docs/GET-START.md` 引用的规模数字以本文件的「当前状态」为准,它们只链接不复述。

## 项目目标

- 定位:Vite 5 + 原生 ES Module + three.js 的单页 WebGL 作品:5897 句语录渲染成星尘,相机每转过
  90° 聚合成一位思想家的肖像(91 位人物,点亮可换装)。视觉方向为「星图典籍 · Atlas Codex」:
  墨色图版 + 纸白刻线 + 少量朱砂印记。构建产物是纯静态文件,没有后端、没有运行时服务、没有数据库。
- 核心功能:星图漫游与拾星读句、四向肖像聚合、徽章视图、拾遗收藏、留影导出、观测台(画质/速度/拾句)、
  深链 `#q=N` 同步、语录扩充流水线。
- 技术栈:Vite 5 + three.js 0.169(唯一 runtime 依赖),CI 用 node 20(复核:`npm ls --depth=0`)。
- 详情:[README.md](README.md)、[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## 开发原则

1. 正确性优先。
2. 可维护性优先。
3. 代码简洁、项目简洁。
4. 小步迭代。
5. 单模块开发。
6. 每个改动必须有明确设计与验收标准。
7. 禁止一次生成整个项目。
8. 禁止跳步开发。

执行口径:先想后写(假设与歧义先挑明);最简优先(不加没要求的功能与抽象——本仓刻意不引入
测试框架/lint/TypeScript);外科手术式改动(不动无关代码,每行改动可追溯到需求);目标驱动
(先有可验证判据再动手,宣称完成前先跑通 [docs/TESTING.md](docs/TESTING.md) 的门禁与浏览器实测)。

## 开发流程

**分析 → 设计 → 实现 → 测试 → 文档更新 → Git提交 → 等待确认**。不得跳过任何阶段。

| 阶段 | 产出物 | 放行标准 |
|---|---|---|
| 分析 | 影响面清单(动哪一层:core/ui/data/tools,是否触及生成物) | 影响面说全 |
| 设计 | 方案说明(公式/数据格式变化、回退方式) | 验收标准已定义;与更简方案比较过 |
| 实现 | 代码 | 只含设计内改动,符合 [docs/CODE-STYLE.md](docs/CODE-STYLE.md) |
| 测试 | 门禁结果 | [docs/TESTING.md](docs/TESTING.md) 全部门禁 + 浏览器实测(快速回归可用 `node tools/smoke-preview.mjs`) |
| 文档更新 | 受影响文档 diff | 维护矩阵逐项过完 |
| Git提交 | 提交 | 符合 [docs/GIT.md](docs/GIT.md),一批一提交(生成物与源同批) |
| 等待确认 | —— | 等人确认后推送;推送后 luzzz.me 侧需重跑同步 |

## 模块开发规则

- 一个智能体一次只开发一个模块;模块完成后才能进入下一模块。
- 如需同时开发,使用多个子智能体,每个子智能体同样一次只开发一个模块。

模块完成标准(全部满足才算完成):

1. 功能完成:达到 [TODO.md](TODO.md) 中该任务的验收标准。
2. 测试通过:符合 [docs/TESTING.md](docs/TESTING.md)。
3. 最简原则:代码和项目架构都保持最简洁,无冗余抽象与重复实现。
4. [TODO.md](TODO.md) 更新:勾选完成项、明确下一项。
5. [HISTORY.md](HISTORY.md) 追加变更记录。
6. 受影响的 docs 更新(按需)。
7. [README.md](README.md) 更新(如有面向访客的变化)。
8. Commit message 符合 [docs/GIT.md](docs/GIT.md)。

## 文档维护规则

| 事件 | 需更新 |
|---|---|
| 模块完成 | `TODO.md`、`HISTORY.md`、受影响 docs |
| 架构决策(公式、数据格式、生成物约定、发布链路变化) | `docs/ARCHITECTURE.md` + `HISTORY.md` 记录缘由 |
| 命令/入口/交互变化 | `README.md` / `docs/GET-START.md` / 对应子目录 README |
| 增删一级或二级目录 | 仓根 `目录说明.md` + 本文件 |
| 规模数字(句数/人物数/体积)变化 | 本文件「当前状态」 |
| DOM 契约 / 源码模块数 / 粒子档位数字变动 | 下游所有复述处同批同改:`docs/ARCHITECTURE.md`、`docs/GET-START.md`、`docs/TESTING.md`、`docs/CODE-STYLE.md`、`src/README.md`;或按本文件开头的只链接规则把下游改成「只链接不复述」。此坑已两次复发(2026-10-06 与 2026-11-11,见 `HISTORY.md`),改这些数字时逐份过一遍 |
| 中文正文/注释/文档 | 只用半角逗号,禁止新增全角逗号 U+FF0C;`TODO.md` / `HISTORY.md` 旧条目里的既有 U+FF0C 是基线豁免,不得改写旧条目;门禁 grep 见 `docs/TESTING.md` |
| 新对话/新任务开始 | 按下方阅读清单阅读 |

## 开发前阅读清单

每个新对话/新任务,按顺序阅读:

1. 本文件(`AGENTS.md`)
2. [TODO.md](TODO.md)
3. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)(逐文件职责表、模块依赖、关键约定、数据流水线在这里)
4. [docs/GET-START.md](docs/GET-START.md)
5. [HISTORY.md](HISTORY.md)
6. 与任务相关的 [docs/CODE-STYLE.md](docs/CODE-STYLE.md)、[docs/TESTING.md](docs/TESTING.md)、[docs/GIT.md](docs/GIT.md)

阅读完成后**不要写代码**:先做架构评审,输出——项目理解 / 核心模块 / 模块依赖关系 / 潜在风险 /
建议优化项 / 推荐开发顺序 / 是否发现架构问题——然后等待确认。

- 工作区级纪律不在本清单里:新增/摆放文件与目录先读 `../文档标准/项目整体规范.md` §2.3(最小根判断顺序);跨仓耦合与 Git 纪律见其 §八。

## Git 索引

- Git 规范:[docs/GIT.md](docs/GIT.md)(dist 不入库、luzzz.me 跨仓同步义务、一批一提交)

## 当前状态

以下数字为 2026-12-17 肖像 QA 收口后实测(先 `npm run build` 再跑复核命令;体积口径见每行说明):

| 项 | 值 | 复核命令 |
|---|---|---|
| 构建 | 通过,`27 modules transformed`,本机实测约 1.4 秒(随机器变动);单 chunk 超 900 kB 警告是 `chunkSizeWarningLimit: 900` 刻意保留,不算失败 | `npm run build` |
| 产物 JS | 磁盘 `1,565,612` 字节 / `gzip -c` 实测 `484,168` 字节;`npm run build` 打印的 `1,073.11 kB` 与 `gzip: 485.45 kB` 是字符数口径(UTF-16 单元,中文语录按 1 计),落盘成 UTF-8 后中文按 3 字节展开,对账磁盘必须用 `wc -c` 与 `gzip -c` | `wc -c dist/assets/*.js`;`gzip -c dist/assets/*.js \| wc -c` |
| 产物 CSS | 磁盘 `58,356` 字节 / `gzip -c` `9,830` 字节;构建打印 `58.35 kB` / `gzip: 9.83 kB` | `wc -c dist/assets/*.css`;`gzip -c dist/assets/*.css \| wc -c` |
| 产物 HTML | 磁盘 `10,976` 字节 / `gzip -c` `3,425` 字节;构建打印 `9.92 kB` / `gzip: 3.48 kB`(构建输出按字符数计,中文落盘更宽) | `wc -c dist/index.html`;`gzip -c dist/index.html \| wc -c` |
| dist 全量 | `10,758,720` 字节(约 10.26 MiB)= `assets/` 1,623,968(JS 磁盘 1,565,612 + CSS 58,356)+ `index.html` 10,976 + 4 张旗舰掩膜 1,056,817 + `portraits/` 7,451,000(87 张 PNG 7,433,429 + `CREDITS.md` 17,571)+ `avatars/` 606,556(91 张)+ `README.md` 9,403;共 187 个文件 | `du -sb dist`;分项 `wc -c dist/assets/* dist/index.html public/*-mask.png public/portraits/* public/avatars/*` |
| 语法检查 | `45` 个源码文件(`src` 23 个 `.js` + `tools` 21 个 `.mjs` 含 `lib/` 4 个 + `vite.config.js`)全部通过 | `files="$(find src tools -type f \( -name '*.js' -o -name '*.mjs' \) -print) vite.config.js";printf '%s\n' $files \| wc -l;for f in $files;do node --check "$f" \|\| echo "FAIL $f";done` |
| 数据契约校验 | `npm run verify`(`tools/verify-data.mjs`,零依赖,共享 `tools/lib/data-quality.mjs`):语录↔人物 id、每人物至少 1 条、分组恰好 4 且非空、人物/分组必需字段与 hex 色、语录 `w` 非空字符串与 `y` 类型、禁全角逗号/< >/控制字符、无重复(f+t)、DOM id、`PORTRAIT_PLANES` 恰好 4 项且 `v` 整数、肖像清单严格 91 项且顺序同 `figures.js`、`ava`/`mask` 文件存在非空、`credit` 非空、`v` 整数、头像文件名内容哈希与文件 SHA-256 前缀一致、旗舰/按需掩膜路径约定;缺项或哈希不一致直接报错,不再有 3 位人物缺项提醒 | `npm run verify`;退出码 0,末行「数据契约校验通过:91 位人物 / 5897 条语录 / 4 个分组 / 肖像平面 4 块」 |
| lint / 类型检查 / 格式化 | 无配置也无依赖 | `git ls-files` 里没有 `eslint*`、`tsconfig*`、`prettier*` |
| 运行时依赖 | 只有 `three@0.169.0`(devDependencies 为 vite / jpeg-js / pngjs) | `npm ls --depth=0` |
| 安装期包数 | 61 个(lock 展开,含 devDependencies) | `node -e "console.log(Object.keys(require('./package-lock.json').packages).length-1)"` |
| 数据规模 | 5897 句语录 / 91 位人物 / 4 个分组 / 3400 个徽章点位 / 91 项肖像清单 / 1313 部著作;肖像资产实测:91 张头像(哈希命名)、91 张掩膜(87 张按需[83 真实 + 4 占位] + 4 张旗舰)、91 条 credit 记录(87 条真实来源 + 4 条离线字母图版占位;assets/portrait-src 本地原片 87 张 = 87 条真实记录引用 87 张;旧 `liuhulan.jpg` 雕像已移至 `.zcode/portrait-audit/rollback-v2/` 备份,不留在原片目录) | `node --input-type=module -e "const q=(await import('./src/data/quotes.js')).quotes,{figures:f,groups:g}=(await import('./src/data/figures.js')),e=(await import('./src/data/emblem.js')).emblemPoints,p=(await import('./src/data/portraits.js')).portraits;console.log(q.length,f.length,g.length,e.length,Object.keys(p).length,new Set(q.map(x=>x.w)).size)"`;资产计数见 `node tools/portrait-qa.mjs` 的 `counts:` 行 |
| 分组展示 | 4 组,组内按生卒年升序;组头 = 组色徽点 + 组名 + 年代区间 + 人数·句数 + 一句话定位;展开用 `grid-template-rows` 过渡,组内行 `rowIn` 仅前 10 行错峰 0/12…108ms(封顶 0.12s),第 11 行起 0s;`.searching` 下禁用重播 | `grep -n "staggerDelay\|rowIn" src/ui/panel.js src/style.css` |
| 代码规模 | `src/` 下 23 个 `.js` 共 11,926 行;`src/style.css` 2,810 行;`index.html` 172 行;`src/data/portraits.js` 553 行 | `find src -name '*.js' \| xargs wc -l \| tail -1`;`wc -l src/style.css index.html src/data/portraits.js` |
| DOM 契约 | `index.html` 24 个静态 id;`src/main.js` 19 个唯一 `getElementById` 引用;`#btn-view` 与 `#btn-quality` 为 `role=radiogroup` 容器(原按钮语义显式修订为 radio 容器,id 与引用不变);新增唯一静态 id `observatory` 为 body 直接子级;不被 `getElementById` 引用的 5 个静态 id 为 brand / observatory / speed-wrap / toolbar / vignette | `grep -o 'id="[a-z0-9-]*"' index.html \| sort -u \| wc -l`;`grep -o "getElementById('[^']*')" src/main.js \| sort -u \| wc -l` |
| 粒子数分档 | 桌面 34000 / 触屏或窄屏(pointer coarse 或宽度 ≤720)20000 / 软件渲染 14000 / 带 `?lite` 9000;`?lite` 锁定低画质档(visibleCount 3600);低档 0.4 预算与 1.35 尺寸倍率;自动档阶梯 `[1,0.65,0.45,0.3,0.2]` 只降不升 | `grep -n "const COUNT" src/main.js`;`grep -n "ADAPT_LEVELS\|LOW_FACTOR\|LOW_SIZE_MULT" src/core/quality.js` |
| 自动巡游节拍 | 停留 9 秒 + 转场 8 秒,空闲 4 秒后恢复;速度 0.4–2.4 倍、步长 0.2 | `grep -n "DWELL = 9\|TRAVEL = 8" src/core/scene.js` |
| 本地持久化键 | 两个 localStorage 键:`marxcloud.favs.v1`(语录整数下标数组,读取时容器类型/整数/范围/去重校验并清洗回写,写失败经回调提示一次)与 `marxcloud.prefs.v1`(白名单 7 项:quality / view / voidFish / speed / tab / sort / introSeen;坏 JSON/非对象回默认,未知字段丢弃,存储不可用静默降级;不持久化 panelOpen) | `grep -n "PREFS_KEY\|const KEY" src/ui/prefs.js src/ui/favorites.js` |
| 逻辑回归测试 | `node tools/test-logic.mjs` 输出「逻辑回归测试通过: 46 项」,退出码 0;零依赖 `node:assert/strict` | `node tools/test-logic.mjs` |
| 图像管线回归 | `node tools/test-image-pipeline.mjs` 18 项全过,输出「图像管线测试通过」,退出码 0;覆盖旧面部细节 + v2 管线(`boxBlurFull`、背景分割、合成夹具、字母图版、逐字节确定性),需已有 `pngjs` | `node tools/test-image-pipeline.mjs` |
| 肖像静态质检 | `node tools/portrait-qa.mjs` 核对 91/91 清单与文件、哈希命名、credits(87+4)与身份字段、旗舰基线 SHA、占位标注、独立重算 A4/A5 几何与脸窗、gate-report 切肩/门控校验、源像素下限与不上采样检查、结构化人工复检记录(`portrait-manual-review.mjs`);输出联系表/模拟图/报告到 `.zcode/portrait-audit/final/`(gitignore);high/medium 退出 1。当前实测 `Portrait QA: PASS high=0 medium=0 low=67`(退出码 0;`strict91=false`;A4/A5 failed=0/87;`sourceBelowMin=30/83`):真实质量项已全部修复;67 条 low 为 36 条离线源分辨率限制(30 位掩膜+6 位头像;离线源限制,未换源;已降级 low/informational)、18 条 gate-report needsManualFrame、5 条掩膜高频 0.28-0.30、2 条人工 low 头像、2 条人工 low 掩膜与 4 条占位说明;`strict91=false` 披露 4 位离线占位非历史肖像、87 位 legacy 来源待联网核验、30 位源像素低于 §1.3 下限;校准偏离已在 `qa-report.md` 逐项披露,并明确门禁与方案不等价 | `node tools/portrait-qa.mjs` |
| 肖像浏览器验收 | `node tools/portrait-browser-check.mjs` 需 Node ≥22 + 本机 Chrome/Edge + 先 `npm run build`;实测 `avatarsLoaded=91/91`、`masksOk=91/91`、`failures=0`、`pass=true`,17 张截图写 `.zcode/acceptance/portraits-*.png`;缺环境退出 2,CI 不跑 | `npm run build && node tools/portrait-browser-check.mjs` |
| 浏览器冒烟 | `node tools/smoke-preview.mjs` 需 Node ≥22(内置 fetch/WebSocket)与本机 Chrome/Edge,CI 不跑;12 个场景全 PASS,截图写 `.zcode/acceptance/`(gitignore);缺 Node/浏览器时打印说明并退出 2 | `node tools/smoke-preview.mjs` |
| CI | `.github/workflows/deploy.yml` 推 `main` 或手动触发,node 20;build job 依次 `npm ci` → `npm run verify` → `node tools/test-image-pipeline.mjs` → `node tools/test-logic.mjs` → `npm run build`,再上传 `dist` 由 deploy job 发布到 Pages;`smoke-preview`、`portrait-qa`、`portrait-browser-check` 只在本地跑 | 读 `.github/workflows/deploy.yml` |
| 线上版本 | 本次文档对账未联网复核线上资源 hash;推 `main` 后由 Pages 重新构建发布 | 推 `main` 后看 Actions 与 Pages |
| 本机环境 | node v24.19.0 / npm 11.17.0;CI 用 node 20 | `node --version && npm --version` |
| `dist/` | gitignore 的本地产物,不是交付物,不要提交 | `git check-ignore -v dist/index.html` |

## 已知坑(省下一次的调查时间)

- 星↔句配对全链路播种(`core/rand.js`,`main.js` 固定种子 `0x20261029`):启动四张掩膜**只并行预加载,
  按固定 URL 顺序共用同一 rng 同步采样**,launch 链(掩膜采样 → 人物分配 → 配句 → 云层布局)消费顺序固定;
  换装人物按人物 id 派生独立种子。`aSize` 改用无状态 `hash01`(不消耗 rng 流),因此云层位置与配对不变,
  但星点大小分布相对旧版有轻微视觉差异;`sampleDigest` 读取掩膜采样前 64 个 float 哈希。
  **配对确定性 ≠ 视觉逐字节复现**:同一设备同一画质档 reload 后同一颗粒子读到同一句,但换 COUNT/设备
  只保证前 min(COUNT) 颗前缀稳定;重排 `figures`/中间插入语录会整体错位(与 `#q=N`、收藏同一约束)。
  远景星幕 `createBackdrop` 未播种,每次加载随机——不承载语录,属有意为之。
- `pickStar(clientX, clientY, maxPx=18, step=2)`:CPU O(粒子数) 遍历,只扫描 `drawRange` 可视上限
  `visibleLimit()`(降画质/自适应后隐藏粒子不参与拾取);点击与悬停统一 `(18, 2)`;`projectStar(i)`
  仅调试/冒烟用,不参与拾取。别改成 `step=1` 密集拾取,高 DPI 屏会掉帧。
- 按需肖像换装:`ensurePortrait(id)` 返回结构化状态 `{status:'ok'|'stale'|'no-mask'|'failed-fresh'|'failed-cached'}`;
  `intentSeq` 意图代际在选人/取消/切视图/切组时递增,旧请求判 stale 不安装;`inflight` Map 去重;
  肖像缓存 LRU 12 项;失败缓存 15s(`FAIL_TTL=15000`),冷却内不重复请求也不重复弹错;`morphByAttr`
  按属性并行推进,减动直接到位;失败提示只在 `flyToFigure` 发一次,行内状态由 `panel.setFigureStatus` 驱动。
  当前 91 位全部有清单项与掩膜(4 张旗舰固定槽 + 87 张按需,含 4 位离线字母图版占位),
  不再有「3 位无肖像回退单人星群」;`no-mask` 分支与 `ui/avatar.js` 缺头像/加载失败回退姓氏徽记的 UI 兜底保留。
- 肖像 v2 管线(`tools/make-portraits.mjs` + `tools/lib/portrait-v2.mjs` + `tools/portrait-overrides.mjs`):
  确定性、无随机数/时间戳,全量经 `.zcode/portrait-stage/` 校验后原子提交并清理旧哈希头像/孤儿掩膜;
  `--only=id,id` 只写 `.zcode/portrait-preview/<id>/`,不碰 `public/`、清单与 `CREDITS.md`;
  `--preview` 只写 `tools/preview-p-<id>.png`。头像名 `<id>-<sha8>.jpg` 必须等于内容 SHA-256 前 8 位;
  按需掩膜 360×450、`v=5`;4 张旗舰掩膜字节不改(`v` 8/4/4/4,`portrait-qa.mjs` 校验基线 SHA-256)。
  困难样本覆盖表绑定源文件 SHA-256 与原始宽高,只允许 `crop`/`face`/`faceR`/`type`,源图变化会报错。
  离线无外网(本机实测 curl/WebFetch 超时):87 位真实来源沿用并升级清晰度;3 位缺失人物
  `winstanley`/`dezamy`/`jiangzhujun` 与 `liuhulan`(原站姿雕像来源违反禁止雕像硬规则已移除)共 4 位
  用确定性离线字母图版占位(首字母 W/D/J/L,非历史肖像、不是 AI 生脸、不冒充他人),清单 credit、
  `credits.json`(`placeholder:true`, `offline-placeholder`)与 `CREDITS.md`
  均明确标注,待有网换可核实公版原图。`fetch-portraits.mjs` 为将来联网安全版本(原图 ≥400px、
  许可白名单、身份证据、revisionId/原图 sha1/本地 SHA-256、临时文件原子写回、失败退出 1 不覆盖),
  离线阶段不要运行;不要削弱 `portrait-qa.mjs` 阈值或把占位换成伪造历史肖像。
- 掩膜加载:`loadImage` 默认 15s 超时并清理监听/`img.src`;启动四张掩膜 `samplePortraits` 并行预加载、
  全部到齐后按 URL 原顺序同步采样(保持旧视觉基线与 rng 顺序),启动超时传 12s,失败聚合错误经
  `boot().catch → failBoot`;任一张失败使启动进入错误页;按需掩膜失败只影响该人物并保留单人星群。
- 画质状态机(`src/core/quality.js`):`mode: auto|high|low`;`?lite` 转 `forceLite` 锁定 low,
  `setMode` 返回 false 且 radio disabled;`getState()` 返回 `{mode, locked, levelIndex, fraction, visibleCount, sizeMult, label, adaptive}`;
  `visibleCount = Math.max(1, Math.floor(count * fraction))`,low=0.4、sizeMult=1.35;`adapt` 只在 auto 且未锁定时生效,
  2200ms 间隔、22fps 阈值、阶梯 `[1,0.65,0.45,0.3,0.2]` 只降不升;切模式重置档位;`drawRange`、
  `uSize`、`pickStar` 上限与 `quality.getState()` 同源。
- 启动状态机与错误页:`bootState = 'pending'|'ok'|'error'`;`markBootOk` 只在 pending 生效,清 20s 看门狗,
  `#loading` 先加 `.done` 与 `aria-hidden=true`/`aria-busy=false`,约 320ms 后从 DOM 移除(因此启动完成后
  `document.getElementById('loading')` 为 null,静态契约以 `index.html` 为准);`failBoot` 幂等,清看门狗,
  `#loading` 设 `aria-hidden=true`/`aria-busy=false` 但保留节点,并在 body 直接子级追加 `.boot-error`
  (`role=alert`,z 72,含「重试」「查看帮助」);错误页上打开帮助给 body 加 `.help-over-error`,把 `#kbd-help`
  提到 z 80(`--z-help-over-error`);`boot()` 每个 await 后检查 error,迟到成功不覆盖错误页;`renderBootError`
  只用 DOM + `textContent`,不拼 innerHTML。没有 WebGL 时错误页有重试/帮助,但没有替代渲染兜底。
- 单一 overlay 栈与键盘分发:`src/main.js` 只有一个 window keydown 分发器,栈自底向上为
  侧栏 < 语录卡 < 观测台 < 帮助 < 开场,Esc 每次只关最上层一层;`ctrlKey/metaKey/altKey/isComposing` 一律忽略,
  `isField` 覆盖 `input/textarea/contentEditable`,输入框内 Esc 先 blur;模态(帮助/开场)打开时屏蔽其他全局快捷键,
  只允许帮助自身 `?` 切换;打开帮助/关于前先关观测台;帮助控制器定义在 `boot()` 之外,错误页也可用;
  指针实际用 `.kb-close`(方案旧稿的 `#btn-kb-close` 在实现中为类名,无静态 id)。
- 帮助/开场焦点与 inert:`ui/dialog.js` 的 `lockBackground` 逐元素记录 `[el, prevInert]`,
  `unlockBackground` 只恢复记录原值;禁止统一清空 inert。`#quote-card` / `#panel` / `#observatory` /
  `#kbd-help` / `#intro` 关闭态均 `inert` + 隐藏;卡片打开聚焦 `.card-quote` 并记录/归还触发元素;
  帮助/开场模态 Tab 陷阱且背景不可聚焦。观测台为 body 直接子级,才能高于卡片/Toast。
- chrome-off:`setChromeOff(on)` 进入时用 Map 逐元素记录全部 `[data-chrome]` 的 inert 原值再置 true,
  退出只恢复原值(关闭态层仍保持 inert);隐藏期间任何开层动作先 `setChromeOff(false)`;`.chrome-peek`
  1.6s 自动淡出。`.panel-spine` 桌面关闭态可见、≤720 隐藏;打开后焦点移入面板首个可聚焦控件。
- 转义:`src/ui/html.js` 导出 `esc`(转义 `& < > " '`);语录卡/气泡/侧栏行/头像属性/分享文本一律走
  `textContent` 或 `esc`。真实数据中 `t` 含半角双引号 21 条、`w` 含半角双引号 11 条(如《共产主义运动中的"左派"幼稚病》),
  **不能**用「数据里没有引号」省转义;verify 不禁止历史数据 `"`,但新批次 `validateBatchQuote` 禁半角 `"` 与 U+FF0C。
- `selfcheck --all` 语义:同时校验库内 `quotes.js`(validateLibraryQuote)与全部批次 ndjson(validateBatchQuote);
  与库内重复计为「已入库」不报错,批内/批间重复报错;当前输出含「库内 5897 条 + 批次 4858 条(已入库 4858,未入库 0),问题 0 个 ✓」
  与「库内独有 1039 条(不在批次中)」;单批次 `selfcheck <批次名>` 仍是合并前严格语义(与库重复即报错),
  `--post` 仅兼容旧开关。深层人物/分组契约仍以 `npm run verify` 为权威。
- `coverage.mjs` 只统计当前库(末尾 `合计(当前库): 5897`),另用键差集单列 `未合并批次增量: 0 条`;
  `merge.mjs` 写入前逐行 `validateBatchQuote`,错误打印 `file:line` 后退出 2 不写文件,`--dry` 只预览。
- `tools/prepare-mask.mjs` 注释说 p4..p96,实现取 **p10..p90**——照注释调自动曝光会调偏。
- 复制/分享首选 Clipboard API(仅安全上下文);不可用时降级隐藏 textarea + `execCommand`,
  两条路都失败会 Toast 明确报错;`copyText` 的 `silentOk` 供语录卡按钮内反馈(成功不弹 Toast),
  分享结果 `shared/copied/cancelled/failed`,失败 Toast 只由 `copyText` 负责一次。
- Toast 双宿主懒建:`#toast`(role=status polite)与 `#toast-alert`(role=alert assertive,`tone:'err'`),
  同文本 1.5s 去重,每宿主最多 3 条;越界 `#q` 用 `tone:'err'`。两者都在 body 动态创建,不占静态 id。
- 嵌入式 webview 冷启动视口可能 0×0,靠逐帧 clientWidth 比对与 300 ms 兜底驱动自愈——删掉会冻画面。
- WebGL 上下文丢失:`webglcontextlost` 阻止默认并暂停 render + Toast 提示;`webglcontextrestored` 重新 resize
  并恢复渲染 + 恢复 Toast;`scene.isContextLost()` 可查,恢复前需刷新或等待。
- `uSize` 桌面 0.195、触屏/窄屏与软件渲染 0.26、低画质档再乘 1.35,三处叠乘——调默认值前先
  确认设备走哪条分支;`?lite` COUNT 9000 锁低档 visibleCount 3600(9000×0.4)。
- 单 chunk 打包是刻意的,`chunkSizeWarningLimit: 900` 别顺手「修」掉;`npm run build` 的 JS gzip
  相对 v2 前基线(468,960 B)增加 15,208 B(超出方案 ≤+12 kB 预算约 3.2 kB,CSS gzip 增 3,618 B 在 +6 kB 内),
  来源为新增 5 个小模块与 S1-S6 的逻辑/文案改写;若必须压回预算,优先删减观测台/帮助冗余文案,不砍逻辑。
- `smoke-preview.mjs` 无第三方依赖但需 Node ≥22 与本机 Chrome/Edge(找不到或版本不足退出 2),CI(node 20)
  不跑;脚本每个场景用 CDP 清空/预置 localStorage、精确设置视口(`--window-size=390` 会被夹到 500px),
  通过 `about:blank` 中间导航保证完整重载;`#loading` 启动完成后移除,场景 1 的 19 id 断言改为静态
  `index.html` 契约 + 运行时其余 18 个存在;覆盖边界见 `docs/TESTING.md`。
- npm 11 打 `allow-scripts` 警告(esbuild postinstall),构建实测正常,不要为此改依赖。
- 不要为「补齐工程化」引入测试框架、lint、TypeScript 或打包优化插件;不要另写一套规模数字
  (以本文件「当前状态」为准);没有换素材不要重跑 make-emblem/make-banner(未播种随机,
  会产出无意义的字节 diff);不要把 `public/` 当纯静态目录(Vite 整目录拷进 `dist/` 公开);
  不要动 `PORTRAIT_PLANES` 数组长度与 `groupPos` 公式、不要重排 `figures`;不要提交 `dist/`。
- `portrait-qa.mjs` 当前实测 `PASS high=0 medium=0 low=67`(`strict91=false`;A4/A5 failed=0/87;
  `sourceBelowMin=30/83`),真实质量项已修复;low 为离线源分辨率/来源证据限制与诊断提示(离线源限制,未换源;
  如实降级 low/informational,不自动阻断),不得放宽真实质量阈值或把 strict91 伪装为 true。改肖像管线后要求连续两轮
  全量生成逐字节一致,不是要求 Git-clean;数字以「当前状态」表实测为准。
