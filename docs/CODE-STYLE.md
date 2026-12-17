# 思想云 · Marx Cloud 代码风格

> 用途:给改本仓代码的人与 AI。约定来自既有实践;无 lint/TypeScript/格式化工具(有意),
> 门禁是 `node --check` + 数据契约 + 图像管线回归 + 逻辑回归 + 构建 + 浏览器实测/冒烟。

## 代码风格

- 原生 ES Module + three.js,不引入框架、不引 TypeScript、不加格式化配置（有意保持零工程化）。
- 分层固定：`main.js` 装配（唯一入口,不导出）、`core/` 渲染与拾取、`ui/` 界面、`data/` 数据。
  新代码先想清楚放哪层,不许 ui 反向 import core（`postcard.js` 的 `scene` 由参数传入）。
  - `core/` 放可独立测试的纯逻辑:`quality.js`（画质/粒子预算状态机,无 DOM/three）、`rand.js`（mulberry32/FNV/hash01）、`easing.js`（缓动单源）;`scene/cloud/mask` 负责渲染与采样。
  - `ui/` 放界面模块,其中 `search.js` 是纯函数(不碰 DOM),`prefs.js` 管本地偏好,`html.js` 提供唯一转义 `esc`,`dialog.js` 管模态焦点陷阱与 inert 记录,`toast.js` 双宿主反馈。
  - `data/` 只有纯导出;`tools/` 一脚本一件事,共用原语放 `tools/lib/`（`image-pipeline.mjs` 图像管线、`data-quality.mjs` 数据校验）。

## 命名与结构约定

- 离线脚本 `tools/*.mjs` 一脚本一件事；共用图像管线原语与数据校验原语放 `tools/lib/`（重复先抽库）。
- 语录批次 `data/quotes-src/quotes-<组名>-<人物id>-<序号>.ndjson`；批次合并后仍留仓供追溯。
- 中文正文（源码注释、`index.html`、文档）一律半角逗号,全仓禁新增全角逗号 U+FF0C;
  `TODO.md` / `HISTORY.md` 旧条目既有 U+FF0C 是基线豁免,不得改写旧条目（核对命令见 `docs/TESTING.md`）。
- 新测试用零依赖 Node 脚本直接跑(`node tools/test-logic.mjs`、`node tools/smoke-preview.mjs`),
  不新增 npm script、不引入测试框架;CI 保持 node 20,浏览器冒烟只本地跑。

## DOM 契约

- `index.html` 静态 `id` 共 24 个：原 23 个全部保留,新增唯一静态 id `observatory`（body 直接子级,
  不能放进 `#toolbar` 的 stacking context）。`src/main.js` 仍用 19 个唯一 `getElementById` 引用;
  新控件一律用 `querySelector` / class / `data-*` 获取,不要新增 `getElementById`。
- `#btn-view` 与 `#btn-quality` 已由 `<button>` 改为 `role=radiogroup` 容器(内含 `role=radio` 子按钮):
  id 与引用不变,语义显式修订为 radiogroup;实现 roving `tabindex` 与 ←/→/Home/End 切换。
- `#quote-card` / `#panel` / `#observatory` / `#kbd-help` / `#intro` 关闭态必须 `inert` + 隐藏;
  打开/关闭焦点由控制器记录并归还,不靠 `opacity: 0` 留焦点。
- 动态 Toast 宿主 `#toast` / `#toast-alert` 由 `ui/toast.js` 懒建,不占静态 id。
- `style.css` 里的 `.panel-row-wrap` / `.filtering` 是 `panel.js` 的 DOM 钩子而非样式类,别当笔误删除;
  `.panel-group` 同时是 JS 整组显隐单位与折叠样式载体。

## 错误处理与已知陷阱

- `cloud.js` 的 GLSL `groupPos()` 与 `scene.js` 的 JS 版是同一公式的两份实现,逐项一致
  （含种子系数 `13.7/11.3/3.7/9.13/7.31` 与 `0.18/0.82` 等常数）；改一侧必须同步另一侧,否则点击拾取静默失灵。
- `pickStar()` 是 O(粒子数) CPU 遍历（悬停限流 40 ms、隔点采样 `step=2`）,统一参数 `(18, 2)`,
  只遍历 `drawRange` 可视上限（降画质/自适应后隐藏粒子不可拾取）;`projectStar(i)` 仅调试/冒烟用。
  不要改成 `step=1` 密集拾取,高 DPI 屏会掉帧。
- 异步与状态机:`quality.js` 是画质单一事实源,`drawRange` / `uSize` / `pickStar` 上限 / radio UI 都从
  `getState()` 派生;启动 `bootState` pending→ok/error 幂等(20s 看门狗);按需换装用 `intentSeq`
  意图代际 + `inflight` 去重 + LRU 12 + 失败冷却 15s,返回结构化状态而非布尔。
- 数据与转义:`quotes[].f` 必须是 `figures[].id`,`group` 只能取 4 个 key;历史语录含半角 `"`,
  所有拼 HTML 文本/属性一律走 `esc` 或 `textContent`,错误页 `renderBootError` 纯 DOM 创建不拼 innerHTML;
  `localStorage` 两键读取包 try + 容器/类型/范围校验,坏数据回默认/清洗回写,写失败降级内存态。
- inert 必须逐元素保存/恢复:`ui/dialog.js` 的 `lockBackground` / `unlockBackground` 与 main 的
  `setChromeOff` 只回滚自己记录过的元素原值,禁止统一清空 inert;模态、帮助、chrome-off 同时存在时不互相覆盖。
- 全局只有一个 window keydown 分发器,overlay 栈按「帮助/开场 > 观测台 > 语录卡 > 侧栏」逐层关闭;
  快捷键一律忽略 `ctrlKey/metaKey/altKey/isComposing`,输入框内不劫持打字;模态打开时屏蔽其他快捷键。
- 动效统一走 CSS 令牌(`--dur-1..4`、`--dur-drawer`)与 `core/easing.js`;所有 `:hover` 必须写在
  `@media (hover: hover) and (pointer: fine)` 内;`prefers-reduced-motion` 在 CSS 与 JS 两侧都要覆盖
  （关闭自动巡游/摇摄、缩短 flyTo、换装直给、过渡 0.01ms）。
- 装配链禁止新增 `Math.random()`:启动采样/分配/配句/云层共用固定种子 rng,`aSize` 与云层厚度用
  `hash01` 无状态哈希;只有 `createBackdrop` 远景星幕与 `rng = o.rng || Math.random` 兜底例外。
- 掩膜加载只并行预加载、按固定 URL 顺序用同一 rng 同步采样;`loadImage` 超时清理监听与 `img.src`;
  启动四张掩膜超时 12s,失败经 `boot().catch → failBoot` 进错误页;按需失败走行内状态 + 一次性 Toast。
- 嵌入式 webview 的 0×0 视口自愈逻辑（逐帧比对 + 300 ms 兜底）不是冗余代码,删掉画面会冻住。
- 浏览器冒烟 `tools/smoke-preview.mjs` 依赖 Node ≥22 + 本机 Chrome/Edge,CI(node 20)不跑;
  缺环境退出 2 并在 `docs/TESTING.md` 说明边界;项目和脚本都不引入第三方依赖。
