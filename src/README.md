# src/ —— 全部前端代码

> 用途:说明这块目录里每个文件管哪一段、对外导出什么、改它之前要连带注意什么。

这里放的是构建进产物的所有代码:23 个 `.js` 加 1 个 `style.css`(2810 行)。入口是仓库根的
`index.html`,它只引 `<script type="module" src="/src/main.js">` 这一条,其余都由
`main.js` 串起来。没有框架、没有路由、没有打包外的运行时。

数据规模、构建产物体积、复核命令与完整约定集中在仓库根的
[`../AGENTS.md`](../AGENTS.md);本文件只讲"每个文件负责什么、接口是什么"。

## 文件清单

| 文件 | 行数 | 干什么 | 对外的东西 |
|---|---|---|---|
| `main.js` | 1518 | 装配层:索引数据、按语录数加权分星、拼粒子属性、接线 UI 与场景、单一键盘分发与 overlay 栈、boot 状态机/错误页、画质状态机接线、按需换装竞态、上下文与减动 | 不导出任何东西;`window.__dbg` 见下方 |
| `style.css` | 2810 | 全部界面样式:Atlas Codex 令牌(墨色图版/纸白刻线/朱砂印记)、字体栈、z-index 令牌、`@media (max-width: 720px)` 抽屉、`(max-width: 1000px)` 图标化、`(pointer: coarse), (max-width: 720px)` 44px、`prefers-reduced-motion` 与 `prefers-reduced-transparency`;复核:`grep -n "@media" src/style.css` | 由 `main.js` 第一行 `import './style.css'` 引入;`:hover` 全部在 `(hover:hover) and (pointer:fine)` 内 |
| `core/mask.js` | 106 | 掩膜加载与反比例 CDF 采样 | `loadImage(url,{timeout})`、`sampleImage(img,count,{gamma,floor,rng})`、`samplePortrait(url,count,{rng,timeout})`、`samplePortraits(urls,count,opts)`(并行预加载、按 urls 顺序同步采样、失败聚合) |
| `core/rand.js` | 34 | 确定性随机工具:mulberry32 序列、FNV-1a 字符串种子、无状态 hash01 | `mulberry32(seed)`、`seedFromString(s)`、`hash01(i,salt)`;被 `main.js` / `cloud.js` 引用 |
| `core/easing.js` | 6 | 动效曲线单源:JS 逐帧动效统一引用 `easeInOutCubic` | `easeInOutCubic`;与 CSS `--ease-in-out` 同值同语义,被 `main.js`/`core/scene.js` 引用 |
| `core/quality.js` | 79 | 画质与粒子预算纯状态机(无 DOM/three) | `MODES / ADAPT_LEVELS / LOW_FACTOR / LOW_SIZE_MULT / FPS_THRESHOLD`、`createQuality({count,forceLite,initialMode})` → `{getState,setMode,adapt,isAdaptive}` |
| `core/cloud.js` | 306 | 建粒子几何与 GLSL 材质;另建远景静态星 | `createCloud(o)`、`createBackdrop(count)`;返回 `{points,uniforms,count,positions,planePositions,cloudPos,seeds,groupIdx,emblem,brights}`;`aSize` 用 `hash01` 不消耗 rng |
| `core/scene.js` | 489 | 渲染器、相机、指针与键盘、自动巡游、平面权重、CPU 拾取、上下文丢失/恢复、减动与暂停回调 | `createScene(canvas,cloud,backdrop,{planes})` → `{camera,renderer,onClick,onTick,pickStar,projectStar,onContextLost,onContextRestored,isContextLost,onPauseChange,isPaused,prefersReducedMotion,getAutoState,armAuto,disarmAuto,setSpeed,renderNow,flyTo,getTheta,refit,getOrientation,lastRafAt,isDragging}` |
| `ui/panel.js` | 1184 | 左栏:三页签(思想家/著作/寻句)、搜索/排序/统一空态、点亮卡、可折叠分组、语录目录、拾遗(两步清空/按人名导出)、著作索引、寻句、行内装入状态 | `buildPanel(container,{counts,quotes,favs,onFilter,onSelect,onPickQuote,openPanel,onClosePanel})` → `{select, renderFavs, openFigure, setTab, focusSearch, markQuote, setFigureStatus}` |
| `ui/quoteCard.js` | 257 | 语录卡骨架、方向过渡、按钮内反馈、焦点与 inert | `initQuoteCard(container,{onClose,setInert})` → `{show, hide}`;`show(data)` 收 `quote/figure/index/total/groupLabel/fished/dir/onNext/onPrev/onFigure/onCopy/onShare/onFav/onPostcard/isFav` |
| `ui/intro.js` | 167 | 单页开场扉页(致敬《诗云》),进入/跳过/重开,`immediate` 不展示不改 seen | `initIntro(container,{onEnter,onOpen,immediate,stats})` → `{reopen, close, skip, isOpen}`;`onEnter({user})` 由 main 写 `introSeen` |
| `ui/dialog.js` | 82 | 模态公共工具:可聚焦枚举、Tab 陷阱、背景 inert 逐元素保存/恢复 | `focusables(root)`、`trapTab(e,root)`、`lockBackground(elements)`、`unlockBackground(entries)` |
| `ui/prefs.js` | 104 | 本地偏好持久化(键 `marxcloud.prefs.v1`,7 项白名单) | `PREFS_KEY`、`sanitizePrefs(raw)`、`loadPrefs()`、`savePref(key,value)`、`createPrefs(initial)`、单例 `prefs` |
| `ui/search.js` | 103 | 纯函数检索与著作索引(不碰 DOM) | `figureHaystack(f)`、`matchFigure(f,q)`、`searchQuotes(quotes,figures,q,{limit})` → `{total,hits}`、`buildWorksIndex(quotes)`、`filterWorks(works,q,{offset,limit})` → `{total,shown}` |
| `ui/html.js` | 11 | HTML 转义单源 | `esc(s)`,转义 `& < > " '`,文本与属性复用 |
| `ui/avatar.js` | 63 | 侧栏/卡片小头像:按 `data/portraits.js` 出 `<img>`(duotone 染人物色,`--h` 供色相偏移),缺头像或加载失败回退姓氏徽记 | `avaHTML(id,name,color,size)`、`avaSrc(id)`、`hydrateAvas(container)`;属性经 `esc`,头像 `alt=""` 装饰 |
| `ui/favorites.js` | 65 | 拾遗读写 localStorage(键 `marxcloud.favs.v1`) | `initFavorites({total,onPersistError})` → `{has,list,toggle,clear}`;读取时过滤非整数/越界/重复并清洗回写,写失败只回调一次 |
| `ui/toast.js` | 88 | 操作反馈浮层:双宿主 `#toast`(polite)与 `#toast-alert`(assertive,`tone:'err'`),同文本 1.5s 去重,每宿主最多 3 条 | `toast(msg,{tone,dur})` |
| `ui/clipboard.js` | 37 | 复制文本:Clipboard API 优先,降级 `execCommand`,`try/finally` 清理 textarea | `copyText(text,{okMsg,silentOk})`;成功返回布尔,失败弹错误 Toast |
| `ui/postcard.js` | 78 | 「留影」:当前画面 + 该句排成 1200×1500 竖版图并下载 | `savePostcard({scene,quote,figure,index,total})` |
| `data/quotes.js` | 6036 | 语录数组(5897 句);零散增删直接编辑,批量新增走 `../tools/selfcheck.mjs` + `../tools/merge.mjs`(批次语料在 `../data/quotes-src/`) | `quotes` |
| `data/figures.js` | 557 | 人物元数据、4 个分组、搜索别名,手工维护 | `figures`、`figureMap`、`groups` |
| `data/portraits.js` | 553 | 头像/换装掩膜清单,**生成物** | `portraits`(91 项,顺序同 `figures.js`,含 4 位离线字母图版占位;按需 `v=5`,旗舰 `v` 为 8/4/4/4),由 `../tools/make-portraits.mjs` 写出,勿手改 |
| `data/emblem.js` | 3 | 徽章视图的采样点位,**生成物** | `emblemPoints`(3400),由 `../tools/make-emblem.mjs` 写出,勿手改 |

`main.js` 之外没有一个文件知道"整个应用"的样子:`core/*` 不认识语录,`ui/*` 不认识 WebGL,
`data/*` 不含逻辑。跨界的东西都集中在 `main.js`。

## 子目录

上表把 23 个 `.js` 平铺列了一遍,这里按三个二级目录说明各管哪一段。文件数与行数复核(在仓库根):
`for d in core ui data; do printf '%s %s files %s lines\n' "$d" "$(ls src/$d | wc -l)" "$(cat src/$d/*.js | wc -l)"; done`。

| 子目录 | 负责 | 关键文件 | 备注(哪些看着能改其实改不得) |
|---|---|---|---|
| `core/` | 渲染与拾取:`mask.js` 采样点位 → `cloud.js` 烘成几何与 GLSL 材质 → `scene.js` 出画面、吃输入、CPU 拾取;`quality.js` 画质状态机,`rand.js` 确定性随机,`easing.js` 缓动单源 | 6 个文件共 1020 行:`mask.js`(106)、`cloud.js`(306)、`scene.js`(489)、`quality.js`(79)、`rand.js`(34)、`easing.js`(6) | 只有 `cloud.js` 与 `scene.js` import `three`;`mask.js` 走 canvas;`quality/rand/easing` 是纯函数。位置公式两份(GLSL 与 JS)只改一边点击就静默失灵;`pickStar` 只看 `drawRange` 上限,`groupPos` 常量与常数别动 |
| `data/` | 语料与采样点位。四个文件都是纯 `export const`,不 import 任何东西 | 4 个文件共 7149 行:`quotes.js`(6036,5897 句)、`figures.js`(557,91 位人物 + 4 个分组 + 末尾 `ALIAS`/`WIKI`)、`portraits.js`(553,91 项,生成物)、`emblem.js`(3,3400 点) | 前两个手工维护,下标即对外编号(`#q=N`、收藏、留影),只在末尾追加;`portraits.js` 与 `emblem.js` 是生成物;历史文本含半角 `"`(21 条 `t`、11 条 `w`),别假设无引号;`make-emblem` 用未播种随机数,没换底图别重跑;`portraits.js` 按需掩膜 `v=5`,4 位旗舰 `v` 为 8/4/4/4 |
| `ui/` | 界面层:侧栏、语录卡、开场、模态工具、偏好、检索纯函数、转义、收藏、留影、头像、Toast、剪贴板 | 12 个文件共 2239 行:`panel.js`(1184)、`quoteCard.js`(257)、`intro.js`(167)、`prefs.js`(104)、`search.js`(103)、`toast.js`(88)、`dialog.js`(82)、`postcard.js`(78)、`favorites.js`(65)、`avatar.js`(63)、`clipboard.js`(37)、`html.js`(11) | 没有一个 import `three`(`postcard.js` 的 `scene` 由参数传入);`panel.js`/`avatar.js`/`main.js` import `../data/`;`panel.js` 造的 `.panel-row-wrap` 在 `style.css` 里查无规则,是 JS 钩子;`favorites.js` 与 `prefs.js` 两个键与数据顺序绑死;转义一律走 `html.js` |

三个目录之间的接线只有一处例外:`core/` 与 `ui/` 全部只被 `main.js` import,而 `data/figures.js`
除了 `main.js` 还被 `ui/panel.js` 直接 import(侧栏要按分组渲染),`data/portraits.js` 被 `ui/avatar.js` 与 `main.js` 使用。
复核:`grep -rn "^import" src/core src/ui src/data`。除此之外没有第二处跨目录引用。

## src/core —— 渲染与拾取

- `core/rand.js`:`mulberry32(seed)` 返回确定性 [0,1) 序列;`main.js` 固定种子 `0x20261029` 串起
  启动采样、人物分配与配句。`seedFromString(id)` 给按需换装人物派生独立种子。`hash01(i,salt)`
  是无状态哈希,云层厚度、换装深度、`aSize`、换装亮度随机项使用它;非播种的 `createBackdrop`
  每次加载随机无妨。
- `core/mask.js`:读灰度 PNG 取红通道 / 255 当密度,`floor=0.04` 截断、`gamma=1.35` 提对比后建 CDF
  反查像素。`samplePortrait` 单张采样;`samplePortraits(urls, count, opts)` 先 `Promise.allSettled`
  并行预加载全部图片,任一失败把失败 URL 聚合抛错;全部到齐后按 `urls` 原顺序、共用同一 `opts.rng`
  同步采样(保持 rng 消费顺序与配对);`loadImage` 带超时(默认 15s,启动传 12s),清理监听并置 `img.src=''`。
- `core/quality.js`:纯状态机。`forceLite` 时 `mode='low'`,`locked=true`,`setMode` 返回 false;
  `getState()` 含 `mode, locked, levelIndex, fraction, visibleCount, sizeMult, label, adaptive`;
  `adapt(now, fps)` 只在 `auto && !locked` 时按 2200ms 间隔与 22fps 阈值逐级下调且不回升,封顶末级。
- `core/cloud.js`:一次算好 13 个 attribute 与 uniform;`aSize` 改用无状态 `hash01(i,901/902)`;
  `groupPos()` 公式与常数不动;返回项增加 `brights` 供换装重算亮度。材质加色混合、不写/不测深度、
  `frustumCulled=false`。
- `core/scene.js`:`createScene()` 建 `WebGLRenderer`(不开抗锯齿)与 fov 50 的 `PerspectiveCamera`;
  输入:拖拽/单指、双指/滚轮、`WASDQE`(Shift 加速)、`P` 暂停,`keydown` 首行忽略修饰键与输入法,
  `isField` 覆盖 `contentEditable`。`pickStar(clientX, clientY, maxPx=18, step=2)` 只扫描
  `min(cloud.count, drawRange.count)` 的可视粒子并在屏幕空间找最近邻;`worldOf` 被 `pickStar` 与
  `projectStar` 共用(公式、常数、运算顺序逐字保持);`projectStar(i)` 返回屏幕坐标与可见性,仅调试/冒烟用。
  `onContextLost/onContextRestored/isContextLost` 管理 `webglcontextlost/restored` 并暂停/恢复 render;
  `prefersReducedMotion/getAutoState/armAuto/disarmAuto` 暴露减动与巡游状态;`flyTo(theta, dur)`
  默认 1.6s,减动下 0.15s;`onPauseChange/isPaused` 供 P 暂停文案。两处自愈别删:视口 0×0 跳过 resize
  并逐帧比对补一次;`setInterval` 300ms 在 rAF 被节流时顶一帧。

## src/ui —— 界面

十二个文件都只碰 DOM,不 import three.js;`postcard.js` 是唯一需要 `scene` 实例的,由参数传入。

- `panel.js`:三页签 `role=tablist/tab/tabpanel` + roving tabindex + ←/→/Home/End;人物搜索 120ms 防抖与
  IME 守卫,0 命中 `.empty`;排序切换后重新 `applyFilter()` 并保留 `scrollTop`;分卷 `.panel-group`
  用 grid 过渡展开,`rowIn` 仅前 10 行写 `--d`(0/12…108ms),`.searching` 下禁用;著作 120 部/页、
  保留全局 rank;寻句 100 条/页、真实总数与 `<mark>` 高亮;拾遗逐条移除、两步清空、按人名排序导出;
  `setFigureStatus(id, status)` 维护 `.row-status` 与 `aria-busy`;`markQuote(i)` 给 `.q-row/.hunt-row/.fav-row`
  加 `.current` 与 `aria-current`;`.panel-row-wrap` 的 `data-fig` 与 `.panel-row` 的 `parentElement.dataset.fig`
  契约保留。
- `quoteCard.js`:一次性建骨架,文本全 `textContent`;`show()` 首次记录 opener、撤 `inert`、加 `.show`、
  聚焦 `.card-quote`;已打开切换加 `.swap-prev/.swap-next` 方向过渡不重播整卡;`hide()` 摘 `.show`、
  立即 `inert=true`、归还焦点;`onCopy` 返回布尔、`onShare` 返回 `{status}`;收藏按钮切 `aria-pressed` 与
  `primary`/文案;`.card-live` 在切句时播报。
- `intro.js`:单页扉页 `role=dialog aria-modal=true`;打开锁背景、聚焦主按钮、Tab 陷阱;`finish(user)`
  调 `onEnter({user})` 后退场 360ms 清理;`immediate` 走 `finishInstant()` 不展示不改 seen;不自带 window keydown。
- `dialog.js`:`lockBackground` 返回 `[el, prevInert]` 记录,`unlockBackground` 只恢复记录值。
- `prefs.js`:`sanitizePrefs` 接受 JSON 字符串或原始值,白名单 7 项;`createPrefs` 懒加载单例;
  `prefs.set` 先 sanitize 再写并静默吞写失败。
- `search.js`:纯函数;`searchQuotes` 先遍历统计 `total` 再截取 `limit`;`buildWorksIndex` 按收录量降序、
  同量 `localeCompare('zh')`、`rank` 全局 1 起;`filterWorks` 返回 `{total, shown}` 保留原 rank。
- `html.js`:`esc` 单源。
- `favorites.js`:读取/解析包 try,`Array.isArray` 校验,过滤 `Number.isInteger(n) && n>=0 && n<total` 并去重,
  与原值不一致则回写;`toggle` 返回布尔;`save()` 失败只回调一次 `onPersistError`。
- `avatar.js`:拼 HTML 属性经 `esc`,`alt=""` 装饰性;`hydrateAvas` 给加载失败 `<img.ava>` 换徽记。
- `toast.js`:两个懒建宿主挂 body;同文本 1.5s 去重;每宿主最多 3 条活跃项,超出的先摘 `.show` 再移除;
  item 文本 `textContent`。
- `clipboard.js`:安全上下文走 Clipboard API,否则隐藏 textarea + `execCommand`;`try/finally` 清理;
  `silentOk` 成功不弹 Toast,失败一律错误 Toast。
- `postcard.js`:同任务先 `scene.renderNow()` 再 `drawImage`;1200×1500,逐字量宽折行,字号从 52px 往下试。

## src/data —— 语料与点位

| 文件 | 结构 | 谁在读 |
|---|---|---|
| `quotes.js` | `{f, w, y, t}` 数组,一行一条(5897 句;`t` 含半角 `"` 21 条、`w` 含半角 `"` 11 条,y 为 null 491 条) | `main.js` 建索引、`panel.js` 出目录、卡片与留影取文本 |
| `figures.js` | `groups` 4 项、`figures` 91 项、`figureMap` 由 `figures` 派生 | `main.js` 配色与加权、`panel.js` 分组渲染与搜索 |
| `portraits.js` | 91 项头像/大型掩膜路径与缓存版本清单(`ava` 为 `avatars/<id>-<sha8>.jpg` 内容哈希命名,`mask` 为 `portraits/<id>.png` 或旗舰 `<id>-mask.png`,`v` 按需为 5、旗舰为 8/4/4/4,`credit` 非空;`winstanley`/`dezamy`/`jiangzhujun`/`liuhulan` 4 项为明确标注的离线字母图版占位) | `main.js` 按需换装、`ui/avatar.js` 显示头像 |
| `emblem.js` | `[x, y]` 数组,归一化到 `[-1,1]`(3400 点) | 只有 `cloud.js` 把它写进 `aEmblem` |

- **`f` 必须是 `figures` 里某个 `id`**:`npm run verify` 逐条校验;运行期表现(侧栏永不出现但 `#q=N` 仍能打开)
  见 [`../AGENTS.md`](../AGENTS.md) 的「已知坑」与 `docs/ARCHITECTURE.md` 关键约定 1。
- **数组下标是对外编号**:`#q=N`、收藏、留影文件名都用它。所以只在末尾追加。
- `y` 允许 `null`(表示年份不详),界面遇到 `null` 就不显示年份。
- 历史 `t`/`w` 含半角 `"` 是合法数据;新批次 `validateBatchQuote` 拒绝半角 `"`、U+FF0C 与 `< >` 控制字符。
- `figures.js` 末尾的 `ALIAS` 表给每个人挂 `aka` 数组;`WIKI` 表决定抓取头像与掩膜的 enwiki 来源。
  当前 91 位在 `portraits.js` 中全部有清单项(87 位真实来源 + 4 位离线字母图版占位),其中 4 位占位
  不冒充历史肖像;运行时若某个头像缺失或加载失败,`ui/avatar.js` 仍回退姓氏徽记。新增人物须同时补
  `WIKI` 来源/素材或占位记录并完整重生成清单,否则 `verify-data.mjs` 的 91/91 严格契约会报缺项。
- `emblem.js` 是 `tools/make-emblem.mjs` 的产物;别手改,别在没换底图时重跑。
- 生成脚本清单:`../tools/make-emblem.mjs` → `emblem.js`;`../tools/make-portraits.mjs`
  (v2 管线 `../tools/lib/portrait-v2.mjs` + `../tools/portrait-overrides.mjs`)→ `portraits.js`、
  `../public/avatars/`、`../public/portraits/` 与 `CREDITS.md`;`../tools/prepare-mask.mjs` →
  `../public/<flagship>-mask.png`(4 张,字节不改);`../tools/merge.mjs` → 追加 `quotes.js`;
  `../tools/verify-data.mjs` 校验契约;`../tools/portrait-qa.mjs` 与
  `../tools/portrait-browser-check.mjs` 做静态质检与浏览器验收。

## 和谁打交道

- **上游**:`../public/*-mask.png`(4 张启动固定掩膜)与 `../public/portraits/*.png`(87 张按需掩膜,
  含 4 位离线字母图版占位)、`../public/avatars/*.jpg`(91 张哈希命名头像),按需掩膜与头像按
  `data/portraits.js` 的 `ava` / `mask` / `v` 拉取;`../tools/` 还生成 `data/emblem.js`。
- **下游**:`npm run build` → `../dist/`(合并成一个 JS 加一个 CSS,`public/` 原样拷过去);
  GitHub Pages 工作流发布 `dist/`。
- **改这里之后要跑**:`npm run verify`、`node tools/test-image-pipeline.mjs`、`node tools/test-logic.mjs`、
  全量 `node --check`、`npm run build`;涉及肖像时再跑 `node tools/portrait-qa.mjs` 与
  `node tools/portrait-browser-check.mjs`,再按改动范围用 `npm run preview` 与 `node tools/smoke-preview.mjs`
  做浏览器验收;图像管线有自动行为回归与静态质检,视觉与交互仍需人工验收。
  `portrait-qa.mjs` 当前实测 `PASS high=0 medium=0 low=67`(`strict91=false`;A4/A5 failed=0/87;`sourceBelowMin=30/83`;low 为离线源分辨率限制/来源证据与诊断提示,如实降级 low/informational 披露;校准偏离已在报告逐项披露,并明确门禁与方案不等价)。

## 别动

- `window.__dbg`(`main.js` 末尾):手工验证、截图复现与冒烟脚本的唯一入口;字段约定见 `docs/ARCHITECTURE.md` 关键约定 15。
- `PORTRAIT_PLANES` 的四个条目与 `v` 字段:前者定义四块平面读哪张掩膜、顺序即 90° 的次序,后者是缓存串。
- `core/cloud.js` 的 `groupPos()` 与 `core/scene.js` 的 `groupPos` 常量块(公式、常数、运算顺序),
  以及 `pickStar` 的 `worldOf` 坐标混合顺序:两份实现必须逐项一致。`pickStar` 的 `drawRange` 可视上限与
  `(18,2)` 统一参数不能回退成全量扫描。
- 掩膜采样顺序与种子:启动四张必须「并行预加载、按固定顺序同步采样」,`aSize`/云层厚度用 `hash01`
  而非 `Math.random`(只有 `createBackdrop` 与 `rng` 兜底例外)。
- `ui/dialog.js` 的逐元素 inert 记录与 `main.js` 的 `setChromeOff` 原值恢复语义:不要改成统一清空 inert;
  Esc 顺序由 `main.js` 单一 overlay 栈管理,不要给模块再加第二份 window keydown。
- `style.css` 里的 `.panel-row-wrap` / `.filtering`:`src/ui/panel.js` 靠它们定位 DOM。
- `vite.config.js` 的 `chunkSizeWarningLimit: 900`(在仓库根):单 chunk 打包是刻意的,别顺手「修」掉。
- 生成物与数据顺序:`src/data/portraits.js`、`src/data/emblem.js`、`public/`、`assets/`、`data/quotes-src/`
  以及 `quotes.js`/`figures.js` 的顺序,不要手改或重排。
