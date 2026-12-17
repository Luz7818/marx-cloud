# 思想云 · Marx Cloud 架构

> 用途：给要理解或改动本仓结构的人。架构总览、目录结构与各文件职责、数据组织方式、模块依赖、
> 发布链路与关键约定都在这里。操作步骤在 `docs/GET-START.md`；数字口径在根目录 `AGENTS.md` 的「当前状态」。

## 架构总览

Vite 5 + 原生 ES Module + three.js 的单页 WebGL 作品：5897 句语录渲染成星尘,相机每转过 90°
聚合成一位思想家的肖像（91 位人物,点亮可换装）。构建产物是纯静态文件,没有后端、没有运行时
服务、没有数据库。视觉方向为「星图典籍 · Atlas Codex」:墨色图版 + 纸白刻线 + 少量朱砂印记,
色彩只属于星尘与肖像。装配层 `src/main.js` 把 `src/data/` 的语录/人物/点位灌进 `src/core/` 的
渲染与拾取,并把 `src/ui/` 的各界面模块接线到同一份状态;着色器里的位置公式与 CPU 拾取是同一套
公式的两份实现。

## 目录结构与各文件职责

```
Marx_Cloud/
├── assets/                   入库素材:87 张本地缓存原片 + credits.json(91 条来源记录,含 4 条离线占位;旧 liuhulan 雕像已移至 rollback 备份)
├── data/                     入库语料:语录扩充流水线的批次 ndjson(quotes-src/)
├── docs/                     文档目录（手册与专项规范 + README 横幅 banner.svg）
├── public/                   入库：4 张旗舰掩膜 + 91 张侧栏头像(哈希命名) + 87 张按需掩膜（含署名）
├── src/                      全部前端代码：core/ 渲染与拾取、ui/ 界面、data/ 语料与点位
├── tools/                    离线脚本 + lib/ 共用原语(v2 肖像管线/旧图像管线/数据校验) + 照片素材
├── dist/                     Vite 构建产物（gitignore,不入库）
└── index.html / vite.config.js / vercel.json / package*.json
```

| 路径 | 职责 | 关键点 |
|---|---|---|
| `index.html` | 唯一页面骨架与 DOM 契约 | 24 个静态 `id`;19 个被 `src/main.js` 用 `getElementById` 取走,改名即 `null`;`#btn-view` / `#btn-quality` 为 `role=radiogroup` 容器;`#observatory` 是 body 直接子级 |
| `vite.config.js` | 只有 `base: './'` 与 `chunkSizeWarningLimit: 900` | 相对 base 决定运行时请求掩膜的前缀,见关键约定 16 |
| `vercel.json` | Vercel 侧构建参数 | 不被 GitHub Pages 工作流读取；实测在线入口是 Pages |
| `.github/workflows/deploy.yml` | 推 main / 手动 → `npm ci` → `verify` → `test-image-pipeline` → `test-logic` → `build` → 发布 `dist` | node 20;两个 job:`build` 上传产物,`deploy` 调 `deploy-pages@v4`;`smoke-preview` 只在本地跑 |
| `src/main.js` | 装配层:索引数据、生成粒子属性、接线 UI 与场景、单一键盘分发与 overlay 栈、boot 状态机与错误页、画质/换装/减动、`window.__dbg` | 不导出任何东西;`window.__dbg` 见关键约定 15 |
| `src/core/mask.js` | 掩膜加载与反比例 CDF 采样 | 导出 `loadImage` / `sampleImage` / `samplePortrait` / `samplePortraits`;并行预加载、按 URL 顺序同步采样;`loadImage` 默认 15s 超时,启动传 12s |
| `src/core/cloud.js` | GLSL 粒子几何与材质:四块平面 + 徽章位 + 星云位 | 导出 `createCloud` / `createBackdrop`;`aSize` 用无状态 `hash01`;`groupPos` 公式与常量不动 |
| `src/core/scene.js` | 渲染器、相机、指针/键盘、自动巡游、平面权重、CPU 拾取、上下文丢失/恢复、减动与暂停回调 | 导出 `createScene`;`pickStar(x,y,18,2)` 读 `drawRange` 可视上限;`projectStar(i)` 仅调试用 |
| `src/core/quality.js` | 画质与粒子预算纯状态机(无 DOM/three) | `createQuality({count,forceLite,initialMode})` → `{getState,setMode,adapt,isAdaptive}`;常量 `MODES/ADAPT_LEVELS/LOW_FACTOR/LOW_SIZE_MULT/FPS_THRESHOLD` |
| `src/core/rand.js` | 确定性随机工具:mulberry32 / FNV-1a 字符串种子 / 无状态 hash01 | 星↔句稳定配对的种子源;main.js 固定种子 `0x20261029`;换装按人物 id 派生种子 |
| `src/core/easing.js` | 缓动曲线单源:JS 逐帧动效统一引用 `easeInOutCubic` | 与 CSS `--ease-in-out` 同值同语义,改值需同批同改 |
| `src/ui/panel.js` | 左栏:三页签(思想家/著作/寻句)、搜索/排序/统一空态、点亮、折叠分组、语录目录、拾遗、著作索引、寻句、行内装入状态 | `buildPanel(container, opts)` → `{select, renderFavs, openFigure, setTab, focusSearch, markQuote, setFigureStatus}`;DOM 钩子 `.panel-row-wrap` / `.panel-group` 被 CSS 与自身查询双重依赖 |
| `src/ui/quoteCard.js` | 语录卡骨架与换句/方向过渡/按钮反馈,容器 `role=dialog aria-modal=false` | `initQuoteCard(container,{onClose,setInert})` → `{show, hide}`;文本全走 `textContent`,头像经 `esc` |
| `src/ui/intro.js` | 单页扉页(致敬《诗云》),可进入/跳过/重开,`immediate` 不展示且不改 seen | `initIntro(container,{onEnter,onOpen,immediate,stats})` → `{reopen, close, skip, isOpen}`;模态焦点陷阱与背景 inert |
| `src/ui/dialog.js` | 模态公共工具:可聚焦枚举、Tab 陷阱、背景 inert 逐元素保存/恢复 | 导出 `focusables / trapTab / lockBackground / unlockBackground`;禁止统一清空 inert |
| `src/ui/prefs.js` | 本地偏好持久化(键 `marxcloud.prefs.v1`,白名单 7 项) | 导出 `PREFS_KEY / sanitizePrefs / loadPrefs / savePref / createPrefs / prefs`;坏数据回默认、写失败静默降级 |
| `src/ui/search.js` | 纯函数检索与著作索引(不碰 DOM) | 导出 `figureHaystack / matchFigure / searchQuotes / buildWorksIndex / filterWorks`;先统计真实总数再截取 |
| `src/ui/html.js` | HTML 转义单源 | 导出 `esc(s)`;同时转义 `& < > " '`,文本与属性复用 |
| `src/ui/favorites.js` | 拾遗读写 localStorage(键 `marxcloud.favs.v1`) | `initFavorites({total,onPersistError})` → `{has, list, toggle, clear}`;读取时清洗越界/非整数/重复并回写 |
| `src/ui/toast.js` | 操作反馈双宿主:`#toast`(polite)与 `#toast-alert`(assertive,`tone:'err'`) | `toast(msg,{tone,dur})`;同文本 1.5s 去重,每宿主最多 3 条;动态创建不占静态 id |
| `src/ui/clipboard.js` | 复制文本:Clipboard API 优先,降级 `execCommand`,结果统一 Toast | `copyText(text,{okMsg,silentOk})`;`try/finally` 保证 textarea 移除 |
| `src/ui/avatar.js` | 侧栏/卡片小头像:duotone 染人物色,缺头像或加载失败回退姓氏徽记 | 导出 `avaSrc / avaHTML / hydrateAvas`,属性经 `esc` |
| `src/ui/postcard.js` | 「留影」:当前画面 + 该句排成 1200×1500 竖版 PNG 下载 | `savePostcard({scene,quote,figure,index,total})` |
| `src/data/figures.js` | 91 位人物元数据 + 4 个分组 + 搜索别名 | 手工维护,字段 `id/name/en/years/region/role/group/color/blurb/aka/wiki`;`main.js` 按语录数加权分配星点 |
| `src/data/quotes.js` | 5897 条语录数组 | 末尾由 `tools/merge.mjs` 从 `data/quotes-src/` 批次生成,顺序即编号,只在末尾追加 |
| `src/data/emblem.js` | 3400 个徽章点位 | `tools/make-emblem.mjs` 生成,勿手改 |
| `src/data/portraits.js` | 运行时肖像清单(人物 id → 头像/掩膜路径与缓存版本),91 项,顺序同 `figures.js` | `make-portraits.mjs` v2 生成;`ava` 为内容哈希命名 `avatars/<id>-<sha8>.jpg`,`mask` 为 `portraits/<id>.png`(按需,`v=5`)或 `<id>-mask.png`(旗舰,`v` 8/4/4/4);4 位离线字母图版占位明确标注;缺失头像/加载失败仍回退姓氏徽记 |
| `src/style.css` | 全部界面样式(2810 行),Atlas Codex 令牌、z-index 令牌、响应式断点(390/720/1000 与 hover/coarse 指针)与减动/减透明/强制色降级 | `:hover` 只在 `(hover:hover) and (pointer:fine)` 内;令牌哨兵见 `docs/TESTING.md`;复核:`grep -n "@media" src/style.css` |
| `public/*-mask.png` | 4 张启动时加载的固定旗舰肖像掩膜(字节不变),按 `./<id>-mask.png?v=<n>` 拉取 | `prepare-mask.mjs` 生成；Vite 原样拷进 `dist/`;`portrait-qa.mjs` 校验基线 SHA-256 |
| `public/avatars/`、`public/portraits/` | 91 张哈希命名小头像 + 87 张按需换装掩膜(83 真实 + 4 位离线字母图版占位);合计 91 张掩膜(87+4 旗舰) | `make-portraits.mjs` v2 生成；`public/portraits/CREDITS.md` 记录 87 位公开来源与 4 位占位说明与授权 |
| `tools/lib/data-quality.mjs` | 数据校验共享原语(纯函数,零依赖) | `quoteKey / validateBatchQuote / validateLibraryQuote / figureIssues / groupIssues / readBatchLines`;被 verify / selfcheck / merge / coverage / test-logic 共用 |
| `tools/lib/image-pipeline.mjs` | 旧图像管线原语与面部细节恢复阶段 | `prepare-mask.mjs` 继续使用;行为保持,测试见 `test-image-pipeline.mjs` |
| `tools/lib/portrait-v2.mjs` | v2 肖像管线:完整列盒式模糊 `boxBlurFull`、边界环带聚类+泛洪背景分割、头像/掩膜共享人脸框几何(含脸框顶留白下限)、命名 profile 与最终影调守护、字母图版、`maskQuality`、覆盖校验 | 零新依赖、确定性;被 `make-portraits.mjs`、`fetch-portraits.mjs`、`migrate-portrait-credits.mjs`、`test-image-pipeline.mjs` 使用 |
| `tools/portrait-overrides.mjs` | 51 位困难样本的 `crop`/`face`/`faceR`/`type` 几何覆盖表 | 每条绑定源文件 SHA-256 与原始宽高,源图变化直接报错;`make-portraits.mjs` 校验 |
| `tools/verify-data.mjs` | 数据契约校验(即 `npm run verify`) | 共享 data-quality;退出 0/1;肖像清单严格 91 项且顺序同 figures.js,校验头像哈希命名/文件哈希/掩膜路径/credit,缺项直接报错(不再有 3 人缺项提醒) |
| `tools/portrait-qa.mjs` | 肖像静态质检:数量/规格/哈希/旗舰基线/credits 与身份字段/占位标注/独立重算 A4/A5/gate-report 切肩与门控/源像素下限与不上采样(离线限制如实降级 low/informational)/`whiteFace`/`faceStd`/结构化人工复检记录,输出联系表与报告到 `.zcode/portrait-audit/final/` | 已有 jpeg-js/pngjs,确定性;high/medium 退出 1;当前离线实测 `PASS high=0 medium=0 low=67`(退出码 0;`strict91=false`;A4/A5 failed=0/87;`sourceBelowMin=30/83`;校准偏离在报告逐项披露,详见 `qa-report.md`) |
| `tools/portrait-browser-check.mjs` | 肖像浏览器遍历验收:服务 `dist/`,检查 91 头像与 91 次换装、占位截图、1440/390 布局 | 需 Node ≥22 + Chrome/Edge + 先 build;17 张截图到 `.zcode/acceptance/`;缺环境退出 2;实测 91/91、failures=0 |
| `tools/migrate-portrait-credits.mjs` | 离线规范 `credits.json` 为 schema v2 并为 3 位缺失人物 + 原雕像来源 `liuhulan` 共 4 位写 `offline-placeholder` 记录,真实来源补 `identityCheckedBy`(离线 null + `pending-network-offline`);`--check` 只校验 | 保留旧字段;写 `assets/portrait-src/credits.json` |
| `tools/selfcheck.mjs` | 语录批次自检:`<批次名>` 合并前严格校验;`--all` 库内 + 全批次全量体检;`--post` 兼容 | 退出 0/1;`<批次名>` 与库内重复即报错,`--all` 把已入库重复计为「已入库」不报错 |
| `tools/merge.mjs` | 把 `data/quotes-src/` 全部批次追加进 `quotes.js`(`--dry` 预览) | 写入前逐行 `validateBatchQuote`;错误打印 `file:line` 退出 2 不写文件;`sq()` 完整转义 |
| `tools/coverage.mjs` | 打印每人物在当前库中的条数分布,另列批次未入库键差集增量 | 末两行 `合计(当前库): 5897` 与 `未合并批次增量: 0 条`;解析错误打印 `file:line` 并退出 1 |
| `tools/test-image-pipeline.mjs` | 旧图像管线与 v2 肖像管线行为回归(18 项,需已有 `pngjs`) | 打印「图像管线测试通过」即通过 |
| `tools/test-logic.mjs` | 逻辑回归(零依赖 `node:assert/strict`,46 项) | 覆盖数据契约、收藏/prefs 清洗、quality、search、esc、真实数据与 coverage 差集、肖像清单严格 91/91 契约(正反例) |
| `tools/smoke-preview.mjs` | 零依赖 CDP 浏览器冒烟(Node ≥22 + 本机 Chrome/Edge) | 静态服务 `dist/`、12 场景 PASS/FAIL、截图写 `.zcode/acceptance/`;CI 不跑 |
| `fetch-portraits.mjs` / `make-portraits.mjs` / `prepare-mask.mjs` / `make-emblem.mjs` / `make-banner.mjs` | 生成器脚本与素材 | `make-portraits` 为 v2 确定性事务生成;`fetch-portraits` 有安全校验(原图 ≥400px、许可白名单、身份证据、原子写回、失败退出 1),离线不跑;make-emblem / make-banner 带未播种随机数;详见 `tools/README.md` |
| `assets/portrait-src/` | 人物原图素材:87 张本地缓存原片(83 位按需真实人物由生成器读取;4 位旗舰保留历史原图、生成改用 `tools/<id>-photo.jpg`;旧 `liuhulan.jpg` 雕像已移至 `.zcode/portrait-audit/rollback-v2/` 备份) + credits.json(91 条,87 真实 + 4 离线占位) | `fetch-portraits.mjs` 产物、`migrate-portrait-credits.mjs` 离线规范、`make-portraits.mjs` 输入(按需 83 张 + 旗舰 4 张);4 位占位不生成产物读取;不进构建 |
| `data/quotes-src/` | 语录批次 ndjson(75 个 `quotes-<组名>-<人物id>-<序号>.ndjson`) | `selfcheck.mjs` 校验、`merge.mjs` 合并;合并后仍留仓供追溯 |
| `tools/*-photo.jpg`、`emblem-ref.png` | 生成脚本的输入素材(约 3.2 MiB) | 不进构建、不被 `src/` 引用 |
| `docs/banner.svg` | README 横幅 | `tools/make-banner.mjs` 生成 |
| `package.json` / `package-lock.json` | 四条 scripts;runtime 依赖只有 `three@0.169.0` | CI 用 `npm ci` 按锁精确装 61 包 |
| `.gitignore` | 挡 `node_modules/`、`dist/`、`tools/preview-*.png`、`.vercel`、`.env*`、`.zcode/`、`*.log`、`.DS_Store`、`.zcodeignore`、`.workbuddy/` | 掩膜与徽章点位不在其中——它们是入库产物 |

## 数据组织方式

- **语录数组 `src/data/quotes.js` 的下标就是对外编号**：`#q=N`、拾遗收藏、留影文件名都用
  0 起下标；只在末尾追加（删除仅限纠错且接受旧链接失效）。`#q=N` 是 0 起,卡片编号 `№ 0001` 是 1 起。
- **人物/分组**：`figures.js` 手工维护（91 位、4 组、搜索别名）；`group` 字段只能取
  `groups` 里 4 个 key 之一（写错会让 `groupKeys.indexOf()` 返回 -1,`ep[NaN]` 读 `p[0]` 抛
  TypeError 使 `boot()` 失败进入错误页,该人物同时从侧栏消失,见关键约定 1）；不要重排
  `figures`——`aFig` 存的是下标,重排会打乱已分享的 `#q=N` 与收藏。
- **生成物清单**：`src/data/emblem.js`（make-emblem.mjs）、`public/*-mask.png`（4 张旗舰,
  prepare-mask.mjs）、`public/avatars/`（91 张哈希命名）、`public/portraits/`（87 张按需掩膜 + CREDITS.md）、
  `src/data/portraits.js`（91 项,make-portraits.mjs v2）、`docs/banner.svg`（make-banner.mjs）。
  `prepare-mask.mjs` 仍走 `tools/lib/image-pipeline.mjs` 的旧口径；`make-portraits.mjs` 改走
  `tools/lib/portrait-v2.mjs`(修复 `boxBlurFull` 底部截零、边界环带+泛洪背景分割、统一人脸框几何、
  命名 profile 压排线/提亮、确定性字母图版),不再与旧 `image-pipeline.mjs` 共用 make-portraits 参数;
  make-emblem 与 make-banner 仍使用未播种的 `Math.random()`——没有真换素材就别重跑。
- **本地持久化**：双键设计,均做白名单/类型/范围校验与坏数据降级。
  - `marxcloud.favs.v1`:语录整数下标数组;读取时过滤非整数/负数/越界/重复,若与存储不一致立即回写;
    写失败调用 `onPersistError`(main 里提示一次错误 Toast),内存态仍生效。
  - `marxcloud.prefs.v1`:固定 7 项 `quality / view / voidFish / speed / tab / sort / introSeen`;
    `sanitizePrefs` 逐项白名单与范围裁剪,坏 JSON/非对象回默认,未知字段丢弃,存储不可用静默降级;
    不持久化 `panelOpen` 等易造成设备间困惑的状态。
- **URL 状态**:`#q=N` 与语录卡双向同步——打开/换句用 `history.replaceState`(包 try/catch)写入,
  关闭清除;`hashchange` 与 `popstate` 共用处理器,与当前 `curQ` 相同则去重;越界数值夹到最后一句并弹
  `tone:'err'` Toast,非 `#q=<数字>` 的 hash 忽略;启动深链数值越界也跳过开场。`?lite` 锁定低画质档。
- **语录扩充流水线**：批次 ndjson 存 `data/quotes-src/`（`quotes-<组名>-<人物id>-<序号>.ndjson`,
  t 必须是真实可查的经典原文,宁少勿滥）→ `node tools/selfcheck.mjs <批次名>`（合并前严格校验,与库内
  重复即报错）→ `node tools/merge.mjs --dry` 预览 → `node tools/merge.mjs` 追加到 quotes.js 末尾 →
  `node tools/selfcheck.mjs --all` 全量体检（同时校验库内 `quotes.js` 与全部批次;与库内重复计为
  「已入库」不报错;输出「库内 5897 条 + 批次 4858 条(已入库 4858,未入库 0),问题 0 个 ✓」与
  「库内独有 1039 条」）→ `npm run verify` + `npm run build`。`--post` 仅保留兼容。
  merge 以「人物+去空白正文」判重并跳过重复,批内/批间重复会静默跳过——先跑 `selfcheck --all` 清零再合并。
  `tools/coverage.mjs` 只统计当前库,另单列未入库批次增量;`tools/verify-data.mjs` 是人物/分组深层契约的权威。

## 模块依赖关系

```
index.html（DOM 契约）
   └── src/main.js（装配：数据索引 → 粒子属性 → UI 接线 → 键盘/overlay → boot/错误页）
         ├── src/core/scene.js（渲染器/相机/巡游/CPU 拾取/上下文）
         │      └── src/core/cloud.js（GLSL 几何与材质）← 同一套位置公式的两份实现,必须同步改
         ├── src/core/mask.js（掩膜加载/采样）＋ src/core/quality.js（画质状态机）＋ src/core/rand.js / easing.js
         ├── src/data/*（语料、人物、肖像清单与点位；纯数据）
         └── src/ui/*
               ├── panel.js → search.js / prefs.js / html.js / avatar.js / toast.js / clipboard.js / data
               ├── quoteCard.js → avatar.js
               ├── intro.js / dialog.js → dialog.js
               ├── favorites.js / prefs.js / toast.js / clipboard.js / html.js
               └── postcard.js（scene 由参数传入）
tools/*.mjs（离线）→ 写 src/data/emblem.js、src/data/portraits.js、src/data/quotes.js（merge 追加）、public/ 掩膜与头像、docs/banner.svg
tools/lib/data-quality.mjs ← verify-data / selfcheck / merge / coverage / test-logic 共用
tools/lib/portrait-v2.mjs ← make-portraits / fetch-portraits / migrate-portrait-credits / test-image-pipeline 共用
tools/portrait-qa.mjs 与 tools/portrait-browser-check.mjs 只读资产/清单/dist,产物写 .zcode/(不入库)
```

- `ui/*` 依赖 main.js 注入的回调,不反向 import core;`postcard.js` 只通过参数接收 `scene`。
- `pickStar()` 直接读 `createCloud()` 返回的 `positions / planePositions / cloudPos / seeds /
  groupIdx / emblem`,并读 `points.geometry.drawRange` 的可视上限——改字段名不会报错,只会让点击静默失灵。
- 但 `panel.js`、`avatar.js` 与 `main.js` 会 import `data/figures.js` / `data/portraits.js`（侧栏与头像需要）;
  `test-logic.mjs` 与 `smoke-preview.mjs` 直接 Node import `src/` 模块与真实数据做预期计算。

## 发布与收录

- GitHub Pages：`.github/workflows/deploy.yml` 推 main 触发 `npm ci → verify → test-image-pipeline →
  test-logic → build → deploy`(node 20)。
- **luzzz.me 子页面收录**：其 `/marx-cloud/` 是本仓 `dist/` 的拷贝（由
  `luzzz.me/tools/sync-showcases.mjs` 生成）,本仓改动不被反向覆盖。全站相对路径
  （`base: './'`）+ 访问 URL 以 `/` 结尾是两条硬约束；双击 `dist/index.html` 打不开
  （`type="module"` 在 `file://` 被 CORS 拦）,只能 HTTP 起服务看。本仓 `dist/` 产物变化后,
  luzzz.me 侧需重跑同步（跨仓冻结路径,见其 AGENTS）。

## 子目录说明索引

| 子目录 | 说明 |
|---|---|
| `src/` | [src/README.md](../src/README.md)（core/data/ui 逐文件说明） |
| `public/` | [public/README.md](../public/README.md)（掩膜/头像/署名） |
| `assets/` | [assets/README.md](../assets/README.md)（人物原图素材） |
| `data/` | [data/README.md](../data/README.md)（语录批次语料） |
| `tools/` | [tools/README.md](../tools/README.md)（脚本与素材） |
| `docs/` | 无（文档目录本身） |

## 关键约定（违反会出问题的）

1. **`quotes[].f` 必须是 `figures[].id`,`figures[].group` 必须是 4 个 group key 之一**：
   verify 逐条核对。`f` 写错的后果——该句在侧栏目录与"同人物下一条"里永不出现,但 `#q=N`
   仍能打开；某人物零语录时仍按权重分到星点,`quoteIdx` 兜底成 0,那颗星涂新人物的颜色、
   点开却是第 1 句马克思。`group` 写错的后果——`groupKeys.indexOf()` 返回 -1 → `ep[NaN]`
   读 `p[0]` 抛 TypeError → `boot()` 失败,页面进入可重试的 `.boot-error` 错误页,该人物同时
   从侧栏消失。
2. **语录下标即对外编号**——见「数据组织方式」,只在末尾追加；新批次文本禁止半角双引号与全角逗号,
   库内历史数据允许半角双引号(当前 21 条 `t`、11 条 `w`),所以转义不可省。
3. **运行时固定四块肖像平面,掩膜来源分两级**：启动时先把马克思、恩格斯、列宁、卢森堡的
   `public/<id>-mask.png?v=<n>` 载入四个固定槽；点亮其他人物时,运行时经生成的
   `src/data/portraits.js` 清单按需加载 87 张 `public/portraits/*.png?v=5`,并替换离当前视角
   最近的槽。91 位人物在清单中全部有条目(87 位真实来源 + 4 位离线字母图版占位),不再有
   「3 位无清单项回退单人星群」；4 位占位(`winstanley`/`dezamy`/`jiangzhujun`/`liuhulan`)也有明确标注的
   确定性字母图版头像与掩膜(非历史肖像,不是 AI 生脸),待有网络换可核实公版原图。UI 仍保留
   没有头像或加载失败时回退姓氏徽记的兜底。4 张旗舰掩膜由 `prepare-mask.mjs` 写入且字节不变,
   按需掩膜、91 张哈希命名头像、署名与清单由完整运行的 `make-portraits.mjs` 写入；
   重画任一掩膜而不递增清单或固定平面的 `v` 会让 CDN/浏览器继续发旧图,头像文件名随内容哈希变化。
4. **四向是写死的,不是配置**：`uW0..uW3`、`N=[0,1,2,3]`、着色器 `k*1.5707963`、
   `groupPos(0..3)`。加第五块肖像要同时动 `cloud.js` 与 `scene.js`；徽章视图要求分组恰好 4 个。
5. **着色器与 CPU 拾取是同一套公式的两份实现**：GLSL `groupPos()` 与 JS 版必须逐项一致
   （含 `13.7/11.3/3.7/9.13/7.31` 种子系数与 `0.18/0.82` 常数）。`pickStar(clientX, clientY,
   maxPx=18, step=2)` 只在外层加 `drawRange` 可视上限并复用 `worldOf`,点击/悬停统一 `(18,2)`;
   `projectStar(i)` 仅调试与冒烟用,不参与拾取。降画质/自适应后隐藏粒子不得再被点中。
6. **启动确定性与掩膜加载**:四张掩膜 `samplePortraits` 先并行预加载、全部到齐后按固定 URL 顺序
   共用同一 rng 同步采样;采样链(掩膜 → 人物分配 → 配句 → 云层布局)消费顺序固定;`aSize` 用
   `hash01` 不消耗 rng 流;`sampleDigest` 暴露调试摘要。配对确定性不等于视觉逐字节复现(字体、
   浏览器 canvas 采样与 GPU 差异不在保证内);换 COUNT/设备只保证前缀稳定。
7. **画质状态机是单一事实源**:`src/core/quality.js` 的 `getState()` 给出 `mode/locked/levelIndex/
   fraction/visibleCount/sizeMult/label/adaptive`;`?lite` 锁定 low;低档 0.4 预算与 1.35 尺寸倍率;
   自动档 2200ms 间隔、22fps 阈值、阶梯 `[1,0.65,0.45,0.3,0.2]` 只降不升;切模式重置档位。
   `drawRange`、`uSize`、`pickStar` 上限、radio UI 同步都从同一状态派生。
8. **按需换装异步边界**:`ensurePortrait(id)` 返回结构化状态 `{status:'ok'|'stale'|'no-mask'|
   'failed-fresh'|'failed-cached'}`;`intentSeq` 意图代际让取消/切视图/切组/新选人后的旧请求过期;
   `inflight` 去重;LRU 缓存 12 项;失败冷却 15s;`morphByAttr` 逐属性并行推进,减动直给。
   `flyToFigure` 负责行内状态与一次性错误 Toast,`ensurePortrait` 自身不提示。
9. **转义规则**:`src/ui/html.js` 的 `esc` 是唯一转义入口;拼接 HTML 属性必须经 `esc`,纯文本用
   `textContent`;`renderBootError` 纯 DOM 创建,绝不拼 `innerHTML`。真实历史语录含半角 `"`,
   不能以「数据里没有引号」省转义,verify 也不得禁止库内历史 `"`。
10. **启动状态机与错误页层级**:`bootState = 'pending'|'ok'|'error'` 幂等;20s 看门狗只在 pending
    生效;`markBootOk` 首帧后 loading `.done` + `aria-hidden=true`/`aria-busy=false`,约 320ms 后
    从 DOM 移除;`failBoot` 清看门狗、保留 `#loading` 节点并追加 body 直接子级 `.boot-error`
    (`role=alert`,z 72,重试/查看帮助);错误页上打开帮助给 body 加 `.help-over-error`,把
    `#kbd-help` 提到 z 80;`boot()` 每个 await 后检查 error,迟到成功不得覆盖错误页。
11. **overlay 栈与键盘单一入口**:`src/main.js` 唯一的 window keydown 分发器;栈自底向上
    「侧栏 < 语录卡 < 观测台 < 帮助 < 开场」,Esc 每次只关最上层一层;`ctrl/meta/alt/isComposing`
    忽略,输入框内 Esc 先 blur;模态打开时屏蔽其他全局快捷键;打开帮助/关于前先关观测台;
    帮助控制器定义在 `boot()` 外。当前关闭按钮实际为 `.kb-close`(无静态 id)。
12. **inert 逐元素保存/恢复与 chrome-off**:`ui/dialog.js` 的 `lockBackground` 记录每个元素的
    `[el, prevInert]`,`unlockBackground` 只恢复记录原值;禁止统一清空 inert。`setChromeOff(on)`
    用 Map 记录全部 `[data-chrome]` 原值,退出只恢复原值;隐藏期间任何开层动作先退出 chrome-off。
    关闭态的 card/panel/observatory/help/intro 都保持 `inert` + `visibility:hidden`/`display:none`。
13. **DOM 契约**:`index.html` 24 个静态 id 全部保留;`src/main.js` 仍用 19 个唯一 `getElementById`
    引用(新控件一律 `querySelector`/class/`data-*`,不新增 `getElementById`);`#btn-view` 与
    `#btn-quality` 由 `<button>` 改为 `role=radiogroup` 容器并采用 roving tabindex 与方向键切换;
    `#observatory` 是唯一新增静态 id,且必须是 body 直接子级(不能困在 `#toolbar` stacking context)。
    `style.css` 里没有 `.panel-row-wrap` / `.filtering` 规则:那是给 panel.js 定位 DOM 的钩子,别删。
14. **本地存储容错**:两个键(`marxcloud.favs.v1` / `marxcloud.prefs.v1`)的读取都必须在 try 内并
    做容器/类型/范围校验;写失败降级为内存态,不得让页面停在加载页或抛未捕获异常;不引入第三个键,
    不持久化 `panelOpen`。
15. **`window.__dbg` 是刻意保留的调试句柄**（main.js 末尾）：字段含 `scene / cloud / camera /
    quoteIdxByParticle / planeFigs / quality / figIndexByParticle / sampleDigest / getCurQuote()`。
    手工验证、截图复现与冒烟脚本都依赖它,别以「生产不该挂全局变量」为由删掉。
16. **本页被 luzzz.me 当子页面收录**：相对路径（`base: './'`、`../` 回链）+ URL 以 `/` 结尾
    两条硬约束,见「发布与收录」；回链只在确实有上一级时保留（main.js 自动判断）。
17. **中文正文用半角逗号**:全仓受控文本不新增全角逗号 U+FF0C;`TODO.md` / `HISTORY.md` 旧条目里
    既有 U+FF0C 是基线豁免,不得改写旧条目;核对命令见 `docs/TESTING.md`。
18. **工具链单一校验源**:`tools/lib/data-quality.mjs` 被 verify / selfcheck / merge / coverage /
    test-logic 共用;`selfcheck --all` 同时覆盖库内与批次(与库内重复计为已入库),单批次仍是合并前
    严格模式;深层人物/分组契约仍以 `verify-data` 为权威。

## 子目录说明之外的已知架构问题

- 没有 WebGL 就没有替代渲染:启动失败页有「重试 / 查看帮助」与原因说明,但 `THREE.WebGLRenderer`
  失败后不会切到图片或 CSS 版本;`detectSoftwareGL()` 只降粒子数(14000)不解决"完全没有 GL"。
- 帧率自适应只在 `auto` 档生效且**只降不升**（阈值 22 fps,阶梯 `[1, 0.65, 0.45, 0.3, 0.2]`）。
- 图形上下文丢失(`webglcontextlost`)时暂停 `render` 并弹错误 Toast,恢复(`webglcontextrestored`)后
  resize 并提示「画面已恢复」;若驱动无法恢复只能刷新页面。
- 单 chunk 打包(three + 数据)是刻意设计,`chunkSizeWarningLimit: 900` 别顺手改;体积双口径见
  `AGENTS.md`「当前状态」,当前 JS gzip 484,168 B 相对 v2 前基线(468,960 B)+15,208 B,超出方案
  ≤+12 kB 预算约 3.2 kB,取舍记录见 `HISTORY.md` 2026-12-16 条目(肖像清单从 88 项增至 91 项、
  头像内容哈希命名与占位 credit 使 JS 磁盘增加 1,335 B)。
- 离线交付限制:本机无外网(curl/WebFetch 超时),`liuhulan` 原雕像原片已移出 `assets/portrait-src/`
  至 `.zcode/portrait-audit/rollback-v2/` 备份并纳入离线字母图版占位,其余低清/暗部/侧光来源仍按实保留;
  `portrait-qa.mjs` 当前如实报 `PASS high=0 medium=0 low=67`(退出码 0;`strict91=false`;A4/A5 failed=0/87;
  `sourceBelowMin=30/83`;67 条 low 为 36 条离线源分辨率限制[离线源限制,未换源;降级 low/informational]、
  18 条 gate-report needsManualFrame、5 条掩膜高频 0.28-0.30、2 条人工 low 头像、2 条人工 low 掩膜与
  4 条占位说明),校准偏离在报告逐项披露;`strict91=false` 披露占位/legacy 身份待联网核验/源像素下限。
  待有网络后需用 `fetch-portraits.mjs` 换可核实公版原图、补全身份核验并重跑生成链,不得伪造历史肖像。
- 浏览器冒烟依赖 Node ≥22 + 本机 Chrome/Edge(CI node 20 不跑)且只覆盖核心回归边界;悬停 90ms 时序、
  分享四态、开场/关于焦点陷阱与快速重开、chrome-off 连续切换等留给 S8 人工走查(边界清单见 `docs/TESTING.md`)。
  `portrait-browser-check.mjs` 与 `portrait-qa.mjs` 同样只在本地跑,CI(node 20)不跑。
