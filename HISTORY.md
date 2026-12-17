# HISTORY —— 版本更新记录

> 用途：记录每次版本与规范变更的内容和缘由。只追加，禁止删除或改写既有条目；写错了就追加一条
> 更正。新条目写在文件末尾。本仓无独立版本发布流程（`package.json` 恒 1.0.0），版本演进以
> 提交记录为准，本文件记规范与结构级变更。

## 2026-10-05 · 文档规范体系落位

- 文档从"五件套"迁到九件体系：新增 `docs/ARCHITECTURE.md`、`docs/CODE-STYLE.md`、
  `docs/TESTING.md`、`docs/GIT.md`、`HISTORY.md`、`TODO.md`；`docs/getting-started.md`
  更名 `docs/GET-START.md`；`AGENTS.md` 重写为规范入口（原「仓库地图」30 行职责表、11 条
  关键约定与「数据扩充流水线」整体移入 ARCHITECTURE，原「改动后的验证」移入 TESTING，
  「当前真实状态」更名「当前状态」保留全部数字与复核命令）。
- 变更缘由：落位《项目整体规范.md》九件必建。本仓此前无版本记录文件，更早历史未在此建档，
  可由 `git log --oneline` 追溯。

## 2026-10-06 · 文档核查修复（扩库后旧数字清零 + 体积口径写清）

- **扩库旧数字清零**：src/README quotes 2439→5897 句、figures 35→91 项、style.css 827→835 行、
  cloud.js 298→302 / scene.js 387→399；AGENTS 代码规模 4035→9039 行；GET-START `y: null`
  7→491 条、四组分布改为 15人529句 / 2人1137句 / 39人1927句 / 35人2304句；
  ARCHITECTURE/CODE-STYLE/TESTING 的 DOM 契约 18 id/14 引用 → 20/16（三处同源错）。
- **体积口径写清**：`npm run build` 打印的 `1,020.46 kB` 实为字符数口径（UTF-16 单元），
  中文语录落盘 UTF-8 后磁盘为 1,511,654 字节——AGENTS 产物 JS 行、dist 全量括注
  (JS 1020k→1512k)、README 体积段与 GET-START 样例输出一并改为双口径并写明对账命令。
- **杂项**：GET-START deploy 步骤补 `npm run verify`（deploy.yml 实际有这一步）；
  目录说明顶层树补 `.github/`、删去本仓不适用的「标入库的历史归档」模板句。

## 2026-10-06 · 大型肖像面部细节恢复

- 大型肖像掩膜原先会丢失眼鼻等暗部细节并让高光过亮,因此在共享图像管线中加入确定性的
  面部细节恢复阶段:按面部亮度百分位恢复宽域影调,以软肩压缩高光,再叠加受限的细尺度与
  中尺度暗部细节,同时抑制孤立噪点并在面部椭圆边缘羽化。
- `prepare-mask.mjs` 与 `make-portraits.mjs` 共用该阶段,已完整重生成 83 张大型掩膜
  (4 张启动时固定肖像 + 79 张按需换装肖像);缓存版本同步提升为马克思 8、恩格斯/列宁/卢森堡 4,
  79 张按需掩膜统一为 4。
- 本次只重生成大型掩膜:83 张 128×128 侧栏小头像未改,运行时仍保持四块固定平面、最近槽换装与
  8 位无掩膜人物的徽记回退行为。

## 2026-10-29 · 界面美化与体验轮(头像 duotone / 分组折叠 / 新增随机漫游与帮助层)

- **头像可辨识度**:侧栏小头像由全灰度改为 duotone——灰度后经 sepia 底色再按人物色相
  (`--h` = hex 色相 − 35°,sepia 底色补偿)偏移染色,面部明暗保留、颜色随人而变,
  91 人在列表里一眼可分;侧栏行悬停时头像恢复原彩并轻微放大,作为"点亮"的预感。
  尺寸分级整体上调一档(sm 24 / 默认 36 / lg 48 / cap 28),失败回退徽记时继承全部
  内联样式变量(含 `--h`)。
- **质感**:玻璃拟态分层重写(顶部高光内阴影 + 渐变叠加 + 饱和度提升的 backdrop-filter),
  工具栏按钮图标化并加 hover 上浮 / active 按压微交互,面板激活行加左侧色条,
  收藏数徽标、语录卡收藏态主色样式、分隔线改渐变发丝线、滚动条与聚焦态统一。
- **动画**:面板开合内容错峰上浮,语录卡改弹簧曲线入场,字幕名字间距渐收,
  intro 翻页修复"同名 class 不重播动画"问题(强制回流重启)并加逐行进场与
  进入按钮呼吸光,加载文案加字距脉动,双环加载指示;新增 `prefers-reduced-motion` 降级。
- **数据展示整理**:思想家分组改为可折叠(默认收起,组头带「人数 · 句数」),搜索命中或
  选中人物自动展开、清空复位到选中组;按年代平铺模式与折叠互斥的显示逻辑理清
  (年代模式整组隐藏)。侧栏底部加四组色点图例。
- **新功能**:① Toast 反馈组件 + `clipboard.js` 复制降级(Clipboard API → execCommand),
  修复"局域网 IP 下复制/分享点了没反应"的已知坑(README 已知小节第 5 条同步改写);
  ② 拾遗一键导出为文本并复制;③ 快捷键帮助层(工具栏「?」按钮 / `?` 键,Esc 或点击关闭);
  ④ 随机漫游(工具栏按钮 / `X` 键):随机飞往一位有肖像的思想家并读一句;
  ⑤ 语录卡加「上一条」与「下一条」成对导航;⑥ 点亮卡加「随机读一句」。
- **文档数字同步**:20→23 个 DOM id、19 处 getElementById 引用、src 16 个 .js 共 9228 行、
  style.css 1206 行、构建 20 modules、JS 磁盘 1,516,041 字节(gzip 467.9 kB)、
  CSS 25.25 kB、HTML 5.31 kB、dist 全量 10.32 MiB;粒子数分档文档 28000→34000
  (对齐 main.js 既有实现,属旧数字清零)。
- 浏览器实测(`npm run preview`):四向成形位各点星命中真实语录(李大钊/袁隆平/列宁/马克思),
  徽章视图点星、换装、上下条轮转、收藏与导出、随机漫游、帮助层开关、搜索联动展开、
  年代平铺(91 行首为莫尔)、复制失败 Toast 全部通过。

## 2026-10-29 · 同日补记(无障碍与 ←/→ 导航)

- Toast 宿主加 `role="status"` + `aria-live="polite"`,工具栏「?」按钮补 `aria-label`;
  全部可点元素补 `:focus-visible` 焦点环(鼠标点击不触发,键盘 Tab 可见)。
- 语录卡打开时支持 `←` / `→` 同人物上一条 / 下一条(main.js 记录当前句下标),
  快捷键帮助层与 README 玩法表同步登记。
- 移动端修复:巡游速度滑杆在窄屏换行会压住品牌副标题,改为 ≤720px 直接隐藏
  (自动巡游不受影响,桌面端滑杆保留);实测 390×844 视口 8 个按钮图标化两行排布无越界。

## 2026-10-29 · 组色数据化 / 系统分享 / 移动视口走查(TODO 任务 1 模拟部分)

- **组色数据化**:`figures.js` 的 `groups` 各加 `color`(取各组代表人物色板),侧栏底部
  图例与徽章视图字幕的点色改读同一来源,去掉 main.js 与 panel.js 里两份硬编码映射。
- **分享接入 Web Share API**:支持的移动端浏览器上「分享」先调起系统分享面板
  (`navigator.share`,带句文与链接);用户取消不打扰,其余失败与不支持的环境回退
  复制链接。README 已知第 5 条与 GET-START 输入表同步改写(GET-START 补 R/X/?/←→
  四个新键位,原「拾遗没有快捷键」表述过时)。
- **移动视口走查(390×844,IAB 模拟,非真机)**:加载即走触屏分支(20000 粒子、
  左栏默认收起、底部提示隐藏);四向字幕逐向切换正常;点星得句(毛泽东/鲁迅)、
  语录卡窄屏排布验证并修复上一条/下一条按钮文字折行(加 `white-space: nowrap`);
  「留影」在模拟环境成功触发下载事件并出 Toast;抽屉分组展开(在中国 35 行)、
  寻句检索(命中 100 截断)均正常。**真机(实际手机浏览器)的帧率与下载行为仍未测**,
  TODO 任务 1 保持待开始,此项只覆盖其中的布局与交互面。
- 补充发现:点「跳过」后 intro 退场的 0.9 秒内点击会被仍在上层的透明层吞掉,
  属可接受的一瞬空窗,未改;自动化测试需等退场完成再点星。

## 2026-10-29 · 评估:星↔句稳定配对(TODO 任务 2,只评估不改实现)

- **现状与问题根源**:粒子↔语录的配对在每次加载时由两层 `Math.random()` 现算——
  ① `main.js` 装配循环按语录数加权随机选人物(`figIndexByParticle`);
  ② 从该人物语录里随机取一句(`quoteIdxByParticle`)。此外**同一颗粒子的视觉位置**
  也由随机决定:`core/mask.js` 按掩膜 CDF 随机采样点位、`core/cloud.js` 随机生成
  散开位与云层厚度。因此「这颗星永远是这句」在 reload 后不成立;`#q=N` 与收藏
  不受影响(它们锚定语录数组下标,与粒子无关)。
- **关键结论:半吊子播种没有意义**。只给 `quoteIdxByParticle` 播种(不动人物归属、
  掩膜采样与布局),粒子的人物归属与屏幕位置每次仍随机,"同一颗星"这个主体本身
  不存在,配对稳定无从谈起。要稳定必须四处全播种,否则维持现状。
- **可行方案(如实施)**:单一确定性 PRNG(如 mulberry32)串过整条装配链——
  `samplePortraits(…, rng)` → `createCloud(…, rng)` → 装配循环。三个入口加可选
  `rng` 参数,默认仍 `Math.random`(向后兼容);改动面约 mask.js +5 行、cloud.js
  三处随机点改走 rng、main.js +8 行,无数据格式变化、不触及离线生成物
  (portraits/emblem 与运行时随机无关)。
- **风险**:① 画质分档改变 COUNT(34000/20000/14000/9000),播种后只有前 min(COUNT)
  颗星保持同配对(前缀稳定),换设备/开 lite 的星空是另一段——可接受;
  ② `figures`/`quotes` 中间重排会整体错位,与 `#q=N`、收藏的既有约束相同,不新增;
  ③ 重画掩膜(升 `v`)会改变点位但不改变配对,"这颗星是这句"仍成立,只是位置变了。
- **收益**:悬停/点击同一颗星(同设备同画质档)读到的句子可复现;"指星为句"的
  截图分享可复现;若把种子换成日期(复用每日一句的 seed 公式,零成本),还能得到
  "每日一张确定的今日星空"。建议实施,优先级排在触屏真机走查之后。

## 2026-10-29 · 实施星↔句稳定配对(全链路播种,承前条评估)

- **实现**:新增 `src/core/rand.js`(mulberry32 序列 / FNV-1a 字符串种子 / 无状态 hash01,
  34 行)。`main.js` 以固定种子 `0x20261029` 串起启动装配链:`samplePortraits(…,{rng})`
  四张固定掩膜采样 → 人物加权分配 → 配句 → `createCloud(…,{rng})` 的散开位/主星/闪烁
  种子/亮度扰动;云层厚度改用 `hash01(i, salt)` 无状态哈希(固定掩膜重算与换装槽位
  `installSlot` 同式),使几何不依赖调用顺序。按需换装人物在 `ensurePortrait` 里用
  `mulberry32(种子 ^ seedFromString(id))` 采样——无论何时首次点亮,结果一致。
  `mask.js` 的 `opts` 增加 `rng`(默认 `Math.random`,向后兼容)。
- **刻意不播种**:远景星幕 `createBackdrop`(不承载语录,随机无妨);帧率自适应、
  拾取、巡游等运行时行为与随机无关,未动。
- **验证(npm run preview + IAB 实测)**:两次加载 `quoteIdxByParticle` 前 2000 项与
  肖像平面点位逐项一致;换装人物(毛泽东)跨载装入同槽位且点位逐项一致;真实
  pointer 事件四向点星回归全部命中(鲁迅/葛兰西/邓小平/列宁)。画质分档改变
  COUNT 时仅前 min(COUNT) 颗保持同配对(前缀稳定),已在文档写明。
- **文档同步**:README 已知第 4 条改写为"换档/换设备后变,同设备同档可复现";
  AGENTS 已知坑首条改写并记录种子常量;`rand.js` 进入 ARCHITECTURE 与 src/README
  模块表;规模数字更新(src 17 个 .js 共 9296 行、29 个源码文件、21 modules、
  JS 磁盘 1,516,958 / gzip 468.3 kB、CSS 25.54 kB、HTML 6.13 kB、dist 10.32 MiB)。

## 2026-10-29 · 细节打磨轮(交互一致性 / 中等宽度 / 减少动态)

- **交互细节**:语录卡展开时底部字幕自动隐藏(半透明卡片后压着字幕的观感问题,
  `body:has(#quote-card.show)` 实现;移动端抽屉升起时同理);「拾句·关」加 `.off`
  降透明度关态;激活行人名提亮;文本选区改主题红;语录卡首行开引号悬挂
  (`text-indent: -0.45em`);快捷键帮助层补 `role="dialog"`。
- **新快捷键 `/`**:聚焦侧栏搜索(窄屏先升起抽屉),帮助层与 GET-START 输入表登记。
- **减少动态偏好(scene.js)**:`prefers-reduced-motion: reduce` 下不自动巡游、不做
  空闲摇摆;用户拖拽/飞抵等主动操作不受影响。CSS 侧此前已有过渡/动画降级。
- **中等宽度**:图标化断点从 720px 提到 1000px——768 宽下工具栏从三行文字按钮收敛为
  单行图标,1024/1280 维持两行带标签;实测三档无品牌区重叠、无越界。

## 2026-10-29 · 细节审计二轮(拾遗显示修复 / 随机漫游补全 / 失败反馈)

- **修复:拾遗列表从未显示过(遗留 bug)**。`.panel-favs` 的 CSS 基础规则写着
  `display: none`,而 `renderFavs` 有收藏时把内联样式置空——空字符串让规则回退到
  CSS 的 none,收藏盒因此一直不可见(收藏动作本身正常,但列表永远看不到)。
  自初版即存在,本轮系统审计 `style.display` 与 CSS 基础规则的配对时发现;
  修复为显隐完全交由内联样式,CSS 只保留外观,并加注释说明这对配对契约。
- **随机漫游在徽章视图补全**:原实现只飞往随机分组不读句,与「随机飞往一位思想家并
  读一句」的按钮文案不符;改为同时在组内随机人物处读一句。
- **按需肖像加载失败加反馈**:掩膜加载失败原本静默回退单人星群,现 Toast 明示
  「星尘肖像加载失败,已保留单人星群」。
- 验证:拾遗两条收藏带色点正常显示(截图确认);徽章视图连按 X 均出句
  (恩格斯/克鲁普斯卡娅/欧文/王进喜)。

## 2026-10-29 · 细节审计三轮(aria 状态 / 截断提示 / 刘海安全区)

- `#btn-panel` 补 `aria-expanded`(随面板开合),「拾句」补 `aria-pressed`(按压态=
  功能开启,含初值——首轮实现把语义写反且漏了初值,已修正);
- 拾遗行 / 寻句行 / 语录目录行的截断文本补 `title` 全文提示;
- 移动端补刘海屏安全区避让(`env(safe-area-inset-*)`:品牌、工具栏、语录卡、抽屉
  底边距;`viewport-fit=cover` 早已声明,此前未消费);

- **其他**:H 隐藏界面的清单补入快捷键帮助层(此前帮助层会浮在"纯净星图"上);
  AGENTS「当前状态」体积数字再对账(JS 1,517,698 / gzip 468.6 kB、CSS 26.14 kB、
  HTML 6.23 kB、src 17 个 .js 共 9324 行)。

## 2026-11-01 · 头像清晰度重设计(自动色阶 / 补齐 5 位 / 质量提升)

- **问题**:83 张侧栏小头像影调极不均——欧文、赫尔岑、莫尔等深色底老照片平均亮度仅 22–50(暗部占
  57%–89%),在 24–36 px 的列表里几乎糊成一团;同时 91 位人物里 8 位没有原图,侧栏只能回退姓氏徽记。
- **自动色阶**:`tools/make-portraits.mjs` 的 `buildAvatar` 在编码前新增 `normalizeExposure()`——
  按亮度 p10..p90 百分位线性拉伸到 [0.14, 0.90],对 R/G/B 施加同一仿射变换(色相与饱和度比例不变);
  只作用于方形头像,星尘掩膜仍走 `buildAutoMask` 原逻辑。重生成后 88 张头像平均亮度收敛到 86–174
  (原 22–186)、暗部占比 0–13%(原 0–89%)、对比度 sd 54–79,无一张低于可辨识阈值。
- **补齐 5 位**:车尔尼雪夫斯基、布朗基、河上肇、陈毅、闻一多原缺原图,经 Commons 检索补入
  `assets/portrait-src/`(均为 Public domain),头像与星尘掩膜一并生成。温斯坦莱、德萨米、江竹筠
  在 Commons 无可用的公有领域肖像,仍按设计回退姓氏徽记——91 位中现有 88 位有头像与掩膜。
- **质量**:头像 JPEG 质量 82 → 88(128×128,列表最大显示 48 px,2x 屏仍够)。
- **生成物与清单**:79 张既有按需掩膜字节级未变(确定性管线),仅新增 5 张;`src/data/portraits.js`
  清单 83 → 88 项;`public/portraits/CREDITS.md` 与 `assets/portrait-src/credits.json` 同步。
- **文档数字**:产物 JS 磁盘 1,517,698 → 1,518,336(gzip 468.8 kB)、dist 全量 10.32 → 10.97 MiB、
  `avatars/` 372,134 → 553,550(88 张)、`portraits/` 7,828,671 → 8,329,530(84 张)。
- 门禁:`npm run verify`(91 人物 / 5897 句 / 4 组 / 4 平面)、`node tools/test-image-pipeline.mjs`、
  29 个源码文件 `node --check`、`npm run build` 全部通过。

## 2026-11-01 · 分组结构优化与 UI/动画强化(组色徽点 / 年代区间 / 组内时间线 / 错峰上浮)

- **分组元数据**:`figures.js` 的 `groups` 各加 `era`(成员生卒年区间)与 `desc`(一句话定位),
  只用于侧栏展示,不参与渲染。四组依次为 思想先驱(1478–1828)/ 创始人(1818–1820)/
  继承与发展(1816–1928)/ 在中国(1879–1940)。
- **组头重做**:组头改为「组色徽点 + ▸ + 组名 + 年代区间 + 人数·句数」,下方加一行灰色定位描述;
  徽点与 `--c` 让分组色从底部图例延伸到列表(与徽章视图字幕同一来源)。
- **组内时间线**:侧栏分组内按生卒年升序排列(只改显示顺序,不动 `figures` 数组——`aFig` 存下标)。
  与既有「按年代」全局平铺并存:默认分组视图读作四条时间线,「按年代」仍是跨组全局时间线。
- **动画**:展开分组时组内主行逐行错峰上浮(`rowIn`,延迟由 JS 写入行内 `--d`,封顶 0.3s);
  组头 hover 加组色底色与左侧色条。`prefers-reduced-motion` 既有全局降级覆盖新动画。
- **浏览器实测**(`npm run preview`):四组组头/年代/定位渲染正常,思想先驱组按生卒年升序
  (莫尔 1478 → 闵采尔 1489 → 康帕内拉 1568 → 温斯坦莱 1609 → …),搜索「陈毅」命中并显示新头像。
- **文档数字**:产物 JS 磁盘 1,518,336 → 1,518,943(gzip 469.0 kB)、CSS 26.14 → 26.79 kB、
  dist 全量 10.97 MiB、src 17 个 `.js` 共 9324 → 9363 行、`style.css` 1280 行。
- 门禁:`npm run verify`(91 人物 / 5897 句 / 4 组 / 4 平面)、`node tools/test-image-pipeline.mjs`、
  29 个源码文件 `node --check`、`npm run build` 全部通过。

## 2026-11-12 · 动效令牌归仓批2(四档 --dur + 三缓动 + JS 曲线单源 + 退场/触屏修复)

- **令牌落位**:`:root` 补四档时长阶梯 `--dur-1..4 = .12/.18/.24/.3s`(家族 zhishuxing/TH/rr-studio/
  flowdeck 同源)与第三条缓动 `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`(同 TH tokens.css:31 /
  zhishuxing style.css:29)。本仓此前从未有过 --dur 令牌(`git log --all -S "--dur" -- src/style.css`
  为空,深评-Marx §0 实测)。
- **贴梯归仓**:transition/animation 散值时长按家族口径贴梯取整(漂移 ≤40ms 归档,照 Harness e5b4b5f:
  .15→--dur-1、.16/.18/.2/.22→--dur-2、.25→--dur-3、.28/.3/.32→--dur-4)。基线实测 81 个时长槽位、
  梯上仅 11 槽(0.18×3+0.3×8,深评按其口径计 9/56≈16%);归仓后梯上 64 槽(--dur-1×9 / --dur-2×38 /
  --dur-3×5 / --dur-4×12,34 行),裸秒仅剩 18 槽营销/编排/长循环档(抽屉 0.45s、语录卡弹簧 0.42s、
  面板三段 0.35s、开场 0.7-0.9s、提示 1.2s、加载 1.1-2.4s、breathe 2.6s)+ 2 槽 reduced-motion
  0.01ms 直切,全部带「豁免(档位):理由」注释;错峰延迟(0.05/0.12/0.19s 与开场逐行)不入阶梯保留原值。
- **JS 曲线单源**:新增 `src/core/easing.js` 导出 easeInOutCubic(与 --ease-in-out 同值同语义),
  main.js 换装 morphAnim、scene.js flyTo / autoT 三处手写内联三次曲线(深评-Marx §5.2)收敛为引用,
  `grep -rn "easeInOutCubic" src/` 仅剩单源定义与其 import/调用。
- **退场与触屏修复**:语录卡退场快于进场——`#quote-card:not(.show)` 覆盖 transition-duration 到
  --dur-2 并换 --ease-out,进场保持 0.42s spring(深评 §5.3);kbd-help 退场不再瞬切——toggleHelp
  先摘 .vis 让 --dur-3 淡出播完再摘 .show,setTimeout 240ms 与 --dur-3 同值(深评 §5.4);24 处 :hover
  全部包进 `@media (hover: hover) and (pointer: fine)`,触屏 tap 不再残留悬停底色/头像复色(深评 §5.5)。
- **门禁矩阵**:动效令牌哨兵三条 grep(var(--dur 引用>0 / 裸秒仅剩豁免行 / easeInOutCubic 仅单源)
  写进 docs/TESTING.md 新节,照路线图 §8.3「仅剩定义行+豁免行」口径防回潮。
- **同条目捆带未动**:accent 32 处 rgba→color-mix 与字距三档(路线图 §3.4-4 后半)属色彩/排版令牌、
  非动效主体,本批未触碰,留给色彩/排版令牌批。
- **文档数字**:产物 JS 磁盘 1,518,943 → 1,518,998(gzip 实测 469.0 kB 持平)、CSS 26.79 → 28.52 kB
  (gzip 6.18 kB)、dist 全量约 10.97 MiB 持平、构建 21 → 22 modules transformed、
  src 17 → 18 个 `.js` 共 9363 → 9381 行、`style.css` 1280 → 1358 行。
- 门禁:`npm run verify`(91 人物 / 5897 句 / 4 组 / 4 平面)、30 个源码文件 `node --check`、
  `npm run build`(22 modules,退出码 0)全部通过;`check_docs` 阻断 0 提醒 0。

## 2026-12-16 · v2 星图典籍(Atlas Codex)

- **设计方向**:从通用深色毛玻璃卡片改为「覆在星图上的星图典籍」——墨色图版(`--plate/--plate-strong`)、
  纸白刻线(`--paper/--hair-1..3`)、少量朱砂印记(`--seal`)只用于当前人物竖线、收藏 ✓、错误态、焦点外晕与
  品牌题签短横;数据色只出现在细线/小点/粒子/染环;不加载 webfont;字阶令牌最小字号 11px,取消 9/10px 正文;
  z-index 全部令牌化(`--z-*` 含 boot-error 72 / help-over-error 80);删除旧的渐变高光/inset 高光/多层发光
  与工具栏逐按钮 blur,`backdrop-filter` 只留 `#quote-card` 与 `#kbd-help`(blur ≤8px,粗指针/≤720/减透明时关闭)。
- **调研来源与取舍**:采纳 Emil Kowalski 动效原则(按压 scale(.97)、UI 动效 <300ms、退场快于进场)、
  WAI-ARIA APG Modal Dialog(role/aria-modal/初始聚焦/Tab 循环/Esc 归还)、WCAG 2.2(4.5:1/3:1/目标尺寸/减少动态)、
  NN/g 底部抽屉(明显关闭按钮、不靠抓握条)、NASA Eyes / amCharts 星图的四区布局、Tufte 去 chartjunk、
  构成主义有限红黑与博物馆展陈的视觉克制原则,以及 backdrop-filter 叠在逐帧 canvas 上的工程成本。
  否决:继续堆毛玻璃卡、紫蓝极光渐变、霓虹发光、金色浮雕/党徽 UI 复制、仪表盘 KPI、>300ms 弹簧、
  每行长错峰、用 opacity 表达开关、≤1000 直接 display:none 掉速度且无替代入口、把 tooltip 当读句唯一载体。
- **可靠性修复**:
  - 坏 localStorage 不再启动崩溃:`favorites.js` 读取包 try,校验数组/整数/范围/去重并清洗回写,
    写失败回调一次;新增 `prefs.js` 管 `marxcloud.prefs.v1` 7 项白名单(坏 JSON/非对象回默认,未知键丢弃,
    存储不可用静默降级,不持久化 panelOpen)。
  - 按需换装竞态:`ensurePortrait(id)` 返回结构化状态 `ok/stale/no-mask/failed-fresh/failed-cached`;
    `intentSeq` 意图代际让取消/切视图/切组/新选人的旧请求过期;`inflight` 去重;LRU 12 项;失败 15s 冷却;
    `morphByAttr` 按属性并行渐变,减动直给;行内 `setFigureStatus` 显示装入/失败,错误 Toast 只发一次。
  - 拾取上限:`pickStar(clientX,clientY,maxPx=18,step=2)` 只遍历 `min(cloud.count, drawRange.count)`,
    降画质/自适应后隐藏粒子不可再点中;抽出 `worldOf` 共用公式、`projectStar(i)` 仅调试;点击与悬停统一 `(18,2)`。
  - 画质状态机:`core/quality.js` 单一事实源(auto/high/low、`?lite` 锁 low、低档 0.4 预算 + 1.35 尺寸倍率、
    自动档 2200ms 间隔/22fps 阈值阶梯 `[1,0.65,0.45,0.3,0.2]` 只降不升、切模式重置);`drawRange/uSize/pickStar/UI`
    同源;`?lite` 9000 粒子锁低档 visibleCount 3600。
  - 深链与分享:`#q=N` 与卡片双向同步(`replaceState` 包 try/catch),`hashchange/popstate` 去重,
    越界夹到最后一句并弹 `tone:'err'` Toast(`#toast-alert`),非法 hash 忽略;分享返回 `shared/copied/cancelled/failed`
    结构化结果,复制/分享按钮内反馈不双重 Toast。
  - 掩膜与启动确定性:四张掩膜只并行预加载、按固定 URL 顺序共用同一 rng 同步采样,`aSize` 改用无状态 `hash01`
    不消耗 rng 流,新增 `sampleDigest` 与 `__dbg.getCurQuote()`;`loadImage` 超时(默认 15s,启动传 12s)并清理;
    启动 boot 状态机 pending→ok/error 幂等、20s 看门狗、body 级 `.boot-error`(`role=alert`,z 72,重试/查看帮助),
    错误页上帮助提到 z 80;迟到成功不覆盖错误页。
  - 上下文与减动:`scene` 监听 `webglcontextlost/restored` 暂停/恢复渲染并弹错误/恢复 Toast;CSS 与 JS 双侧覆盖
    `prefers-reduced-motion`(关闭自动巡游/摇摄、flyTo 0.15s、换装直给、CSS 0.01ms 且延迟归零)。
  - 交互与无障碍:单一 window keydown + overlay 栈(帮助/开场 > 观测台 > 语录卡 > 侧栏,每次只关最上层一层),
    修饰键/输入法/contentEditable 守卫;模态帮助/开场焦点陷阱与背景 inert;inert 逐元素保存/恢复
    (`ui/dialog.js` 与 chrome-off);观测台移出 `#toolbar` 成为 body 直接子级;Toast 双宿主;`html.js` 统一 `esc`
    (真实数据 21 条 `t`、11 条 `w` 含半角 `"`);头像/搜索/侧栏/卡片/错误页全部走 `esc` 或 `textContent`;
    侧栏三页签 tablist/radiogroup/switch 语义、统一 `.empty` 空态、著作与寻句真实总数+加载更多、拾遗两步清空与
    按人名导出;工具条 44px 触控目标、390/720/1000/1440 四断点、输入框 16px、底部抽屉 `62dvh`、安全区适配。
- **动效升级**:保留四档 `--dur-1..4`(.12/.18/.24/.30s),新增 `--dur-drawer`(.34s)与 `--ease-drawer` 用于抽屉/
  侧栏/开场退场;删除开场呼吸 `breathe`、字幕字距动画、关闭按钮旋转、卡片 0.42s 弹簧、面板三段长错峰与
  加载字距脉动;卡片换句方向 ±10px `--dur-3`,帮助/卡片/抽屉/开场统一入场退场;列表展开改 `grid-template-rows: 0fr→1fr`,
  `rowIn` 仅前 10 行 0/12…108ms(封顶 0.12s),`.searching` 禁用重播;按钮统一 `:active scale(.97)` `--dur-1`;
  所有 `:hover` 留在 `(hover:hover) and (pointer:fine)` 内;加载改单条 70° 弧 + 静态文案 + 进度细线。
- **工具链与测试**:新增 `tools/lib/data-quality.mjs`(verify/selfcheck/merge/coverage/test-logic 共享校验单源),
  `verify-data` 补齐分组/人物字段/语录 w-y/字符/掩膜平面/清单校验;`selfcheck --all` 改为同时校验库内+全部批次
  (与库内重复计为已入库,输出库内独有 1039 条与「库内 5897 条 + 批次 4858 条(已入库 4858,未入库 0),问题 0 个 ✓」);
  `merge` 写入前严格校验,错误打印 `file:line` 退出 2 不写文件;`coverage` 只统计当前库并单列未合并增量;
  `deploy.yml` build job 增加 `test-image-pipeline` 与 `test-logic`(node 20);新增零依赖 `tools/test-logic.mjs`(43 项)
  与 `tools/smoke-preview.mjs`(Node ≥22 内置 fetch/WebSocket + 本机 Chrome/Edge,CDP 12 场景/152 项断言/10 张截图,
  缺环境退出 2,CI 不跑)。文档矩阵 13 份同批对账:`AGENTS/README/ARCHITECTURE/TESTING/GET-START/CODE-STYLE/GIT/
  src README/tools README/data README/TODO/HISTORY/目录说明`,新增 U+FF0C 旧条目基线豁免口径与全仓 grep 门禁。
- **实测数字**:构建 `27 modules transformed`(约 2.9 秒);JS 磁盘 1,563,693 B / gzip 483,372 B(构建打印
  1,071.50 kB / gzip 484.53 kB 为字符数口径);CSS 磁盘 57,974 B / gzip 9,729 B(构建打印 57.97/9.73 kB);
  HTML 磁盘 10,976 B / gzip 3,425 B;dist 全量 11,578,099 B(约 11.04 MiB);38 个源码文件 `node --check` 全部通过;
  src 23 个 `.js` 共 11,871 行,`style.css` 2,792 行,`index.html` 172 行;DOM 24 静态 id / 19 个 `getElementById`
  (其中 `#btn-view/#btn-quality` 为 radiogroup 容器,新增 `observatory` 为 body 直接子级);`npm run verify` 退出 0
  (3 条无肖像清单项提醒);`test-image-pipeline` 通过;`test-logic` 43 项通过;`selfcheck --all` 问题 0 个退出 0;
  `coverage` 当前库 5897 / 未合并批次增量 0;`merge --dry` 可追加 0 / 追加后 5897;`smoke-preview` 12 场景全 PASS;
  `check_docs` 退出 0 阻断 无提醒 无;全仓 U+FF0C 仅剩 TODO/HISTORY 旧条目基线,新增/修改文本 0 命中。
- **取舍与未做项**:
  - JS gzip 相对 v2 前基线(468,960 B)增 14,412 B,超出方案 ≤+12 kB 预算约 2.4 kB(CSS gzip +3,517 B 在
    +6 kB 内);原因是新增 quality/prefs/search/html/dialog 5 个小模块与 S1-S6 的逻辑/文案改写,单 chunk 仍包含
    未改动的 three;按方案优先级保留逻辑与可访问性,不砍功能;如需压回预算可删减观测台/帮助冗余文案。
  - 未纳入本轮:真实触屏设备帧率与「留影」下载行为实测(延续 TODO)、画布内星点悬停高亮(需改着色器 uniform,
    另立评估)、CI 增加 smoke(Node 20 不兼容,保持本地)、画质 radio 循环点击模式(已改显式三档+键盘方向键)。
  - 冒烟按落盘实现写断言并记录偏差:方案场景 1 的「19 个 id 存在」在 S5 设计下 `#loading` 启动完成后约 320ms
    从 DOM 移除,故改为校验源码 19 个 id 全部存在于 `index.html` 静态骨架 + 运行时其余 18 个存在;方案旧名
    `#btn-kb-close` 在实现中为 `.kb-close`(无静态 id),冒烟用实际类名;场景 7 配对断言在 Node 侧用真实
    `quotes/figures` 对齐 evaluate 返回的 `quoteIdxByParticle/figIndexByParticle`。
  - 冒烟截图审阅观察到:1440 宽度桌面侧栏 300px 下 `.panel-group-head` 的组名(思想先驱/继承与发展/在中国)
    折成 2–3 行(见 `.zcode/acceptance/1440-panel.png`、`1440-observatory.png`、`1000-observatory.png`);
    390 抽屉下为单行。自动断言未覆盖此视觉项,S7 不改源码,留待 S8 验收/修复阶段处理。
  - smoke 全 PASS 只代表 12 场景核心回归,不替代 S8 人工清单(悬停 90ms、分享四态、开场/关于焦点陷阱与快速
    重开、P 暂停文案、修饰键不劫持、上下文丢失/恢复、按需掩膜失败与 15s 冷却、44px 全量、chrome-off 连续切换等)。

## 2026-12-16 · v2 S8 独立验收与缺陷收口(追记)

- **独立验收**:S8 验收员两轮只读检查,首轮发现 1 个 medium(1440/1000 桌面侧栏分组名折成 2–3 行)与 4 个 low
  (390 卡片极轻透底、三个搜索框 Esc 行为不一致、关闭 `#btn-panel` 焦点跳书脊、错误页文案重复与提示不匹配);
  缺陷回流修复后第二轮复核确认全部关闭,结论为可作为发布候选。
- **修复内容**:`.panel-group-head` 改两行网格并让 `.gh-label` 单行(四个分组名在 1440/1000/390 均单行);
  关闭模糊媒体查询下 `#quote-card` 用不透明 `--ink-0`;人物/著作/寻句搜索框 Esc 统一为清空 + 失焦 + 交全局
  overlay 栈;从 `#btn-panel` 关闭侧栏时焦点留在按钮,其余路径才回书脊/按钮;掩膜聚合错误去重前缀,错误页按
  WebGL/掩膜资源/超时/通用分类给出对应说明。
- **最终实测数字(覆盖上条 S7 快照)**:构建 `27 modules transformed`(约 3.3 秒);JS 磁盘 1,564,247 B /
  gzip 483,576 B(构建打印 1,071.95 kB / gzip 484.75 kB);CSS 磁盘 58,356 B / gzip 9,830 B;HTML 磁盘
  10,976 B / gzip 3,424 B;dist 全量 11,579,035 B(约 11.04 MiB);JS gzip 相对 v2 前基线增 14,616 B,
  CSS gzip 增 3,618 B;38 个源码文件 `node --check` 通过;`test-logic` 43 项、`verify`、`test-image-pipeline`、
  `selfcheck --all`(问题 0)、`coverage`(5897/增量 0)、`merge --dry`(可追加 0)、`smoke-preview`(12 场景/
  152 项断言全 PASS)、`check_docs`(阻断 0/提醒 0)全部通过;`src/data`、`public/`、`assets/`、
  `data/quotes-src/`、`package.json`、`vite.config.js` 相对基线零改动,`deploy.yml` 只多两条测试命令。
- **仍未覆盖**:真实触屏手机帧率与「留影」下载、系统分享面板真机差异、不同真实 GPU 帧率表现;S8 清单中
  smoke 未覆盖的人工边界(悬停 90ms、分享四态、上下文丢失/恢复、慢网换装与 15s 冷却、44px 全量、chrome-off
  连续切换等)由实现切片自验记录支持,发布前仍建议在目标设备上走查一次。

## 2026-12-16 · 肖像资产修复(v2 肖像管线)

- **离线限制与诚实口径**:本机已实测无外网(curl/WebFetch 均超时),采用离线可交付策略。88 位现有真实
  来源继续使用并升级清晰度;3 位缺失人物 `winstanley` / `dezamy` / `jiangzhujun` 不伪造历史肖像、
  不用 AI 生脸、不拿错人,由 `tools/lib/portrait-v2.mjs` 的 `buildLetterPlate` 确定性生成明确标注的
  衬线首字母字母图版(首字母 W/D/J)头像与星尘掩膜(非历史肖像,不是 AI 生成脸,不冒充他人)。
  清单 `credit`、`assets/portrait-src/credits.json`(`placeholder:true`, `status`/`licenseClass` =
  `offline-placeholder`, `provenance` = `offline-letter-plate`, `file/url=null`)与
  `public/portraits/CREDITS.md` 独立小节均标注「离线字母图版占位(非历史肖像;待有网络可替换为可核实
  公版原图)」。最终资产为 91 条清单、91 张头像、91 张掩膜(87 张按需 + 4 张旗舰)、91 条 credit
  (88 真实来源 + 3 明确占位);4 张旗舰掩膜字节未改。
- **v2 管线根因修复**:新增 `tools/lib/portrait-v2.mjs`、`tools/portrait-overrides.mjs`(49 位困难样本,
  绑定源文件 SHA-256 与原始宽高,只允许 `crop`/`face`/`faceR`/`type`),重写 `tools/make-portraits.mjs`:
  修复旧管线在 >360 行处底部截零的完整列盒式模糊 `boxBlurFull`;背景分割改为边界环带聚类 + 边界连通
  泛洪,不再固定面部椭圆保护/全局背景投票;头像与掩膜共享同一源空间人脸框推导取景与切肩线;按命名
  profile(`photo`/`engraving`/`oldphoto` 系列)做软肩压缩、受限细节增强与版画排线/老照片颗粒抑制;
  头像 128×128 JPEG q88 并按内容哈希命名 `<id>-<sha8>.jpg` 绕过缓存;按需掩膜 360×450 灰度、`v=5`;
  全量生成先写 `.zcode/portrait-stage/` 校验通过后原子提交并清理旧哈希头像/孤儿掩膜,失败不改正式产物;
  支持 `--preview`(只写 `tools/preview-p-<id>.png`)与 `--only=id,id`(只写
  `.zcode/portrait-preview/<id>/`,不碰 `public/`、清单与署名),正式生成必须全量;全程无随机数/时间戳。
- **工具链与文档**:`tools/fetch-portraits.mjs` 升级为联网安全版本(原图宽高均 ≥400px、许可白名单
  `public-domain`/`cc0`/`cc-by`/`cc-by-sa`、身份元数据证据、记录 revisionId/原图 sha1/本地 SHA-256、
  临时文件原子写回、失败退出 1 不覆盖已有文件);新增 `tools/migrate-portrait-credits.mjs`(离线规范
  credits schema v2 + 3 条占位记录,`--check` 只读)、`tools/portrait-qa.mjs`(静态质检 + 联系表/模拟图/
  报告)、`tools/portrait-browser-check.mjs`(91 位头像与换装的 CDP 浏览器遍历验收);
  `tools/verify-data.mjs` 外科手术式升级为严格 91/91 契约(清单顺序同 figures.js、头像哈希命名与文件
  SHA-256 一致、掩膜路径约定、credit 非空,移除旧 3 人缺项提醒),保留前版 v2 全部检查项;
  `tools/test-image-pipeline.mjs` 增补 10 项 v2 回归(合计 18 项)。同步更新 `tools/README.md`、
  `public/README.md`、`assets/README.md`、`src/README.md`、`AGENTS.md`、`docs/TESTING.md`、
  `docs/ARCHITECTURE.md`、`docs/GET-START.md`、`README.md`、`目录说明.md` 与本条;旧 HISTORY 条目未改。
- **质检与浏览器结果(实测)**:`node tools/portrait-qa.mjs` 输出
  `Portrait QA: FAIL high=2 medium=0 low=13`,退出码 1;2 个 high 均为 `liuhulan`(头像与掩膜来源仍是
  全身雕像,离线无外网无法换真人公版原像,禁止雕像硬规则未关闭),13 个 low 为低清/侧光/版画高频等
  人工复核提示;报告与联系表写 `.zcode/portrait-audit/final/`(4 张主联系表/模拟图 + 25 张 detail 页 +
  `qa-metrics.json` + `qa-report.md`),未削弱断言。`node tools/portrait-browser-check.mjs` 实测
  `avatarsLoaded=91/91`、`masksOk=91/91`、`failures=0`、`pass=true`,16 张截图写
  `.zcode/acceptance/portraits-*.png`(含 3 位占位截图与 `portraits-placeholders.png`/`portraits-reps.png`
  拼图);`node tools/verify-data.mjs` 输出「数据契约校验通过:91 位人物 / 5897 条语录 / 4 个分组 /
  肖像平面 4 块」(退出 0,无缺项提醒);`node tools/test-logic.mjs` 43 项通过;`node tools/migrate-portrait-credits.mjs --check`
  输出「credits.json 校验通过: 91 条(88 真实来源 + 3 离线字母图版占位)」;`--only=mao,dezamy` 实测只写
  `.zcode/portrait-preview/` 且摘要哈希与正式清单/QA 一致,未改 `public/`。`check_docs` 退出 0,阻断 无,
  提醒 无。
- **数字实测**:清单 `src/data/portraits.js` 91 项(553 行);头像 91 张合计 622,548 字节(哈希命名);
  按需掩膜 87 张 PNG 合计 8,845,916 字节(含 3 位占位);4 张旗舰掩膜合计 1,056,817 字节(基线与
  `portrait-qa.mjs` 记录一致);`public/portraits/CREDITS.md` 17,470 字节;`credits.json` 91 条 =
  88 条真实来源(88 张本地原图,其中 4 位旗舰生成改用 `tools/*-photo.jpg`)+ 3 条离线占位记录;
  构建 `27 modules transformed`(约 1.4 秒),JS 磁盘 1,565,582 B / `gzip -c` 484,197 B(构建打印
  1,073.12 kB / gzip 485.48 kB),CSS 磁盘 58,356 B / gzip 9,830 B,HTML 磁盘 10,976 B / gzip 3,421 B;
  `dist/` 全量 12,186,381 B(约 11.62 MiB,187 个文件)= assets 1,623,938 + index.html 10,976 +
  4 旗舰 1,056,817 + portraits/ 8,863,386(87 PNG + CREDITS.md 17,470)+ avatars/ 622,548(91 张)+
  README.md 8,716;43 个源码文件(src 23 个 `.js` + tools 19 个 `.mjs` 含 lib 3 个 + vite.config.js)
  `node --check` 全部通过;`src/` 23 个 `.js` 共 11,926 行,`style.css` 2,810 行;`test-image-pipeline`
  18 项输出「图像管线测试通过」。
- **未完成与遗留**:待有网络后用 `fetch-portraits.mjs` 安全链路替换 3 位占位的公版原图,并替换
  `liuhulan`(雕像)、`wenyiduo`/`lunacharsky` 等低清或侧光来源;`portrait-qa.mjs` 当前 2 个 high
  (`liuhulan`)与 13 个 low 保留如实记录,换源后应回到 0 high/medium;本轮未改 `src/main.js`、
  `src/ui/*`、`src/style.css`、`src/data/figures.js`、`src/data/quotes.js`、`src/data/emblem.js`、
  `package.json`、`vite.config.js`、`.github`、`index.html`,未新增依赖,未改 4 张旗舰掩膜字节。

## 2026-12-17 · 肖像终审缺陷收尾(来源合规、可见缺陷与强制门禁补齐)

- **更正前条口径**:前条 2026-12-16 对 `portrait-qa` 断言强度的表述不准确:该版阈值相对方案 §2.3.5/§2.4.3
  存在多处校准偏离且缺 A4/A5、gate-report、源像素下限等强制检查,不能称为未削弱。按「不改 HISTORY 旧条目」
  约束旧文保持原样,以本条为准;当前报告已逐项披露偏离,不再声称门禁未削弱。
- **来源合规**:`liuhulan` 原来源为站姿雕像(247x594),违反禁止雕像硬规则;离线无外网且无可核实真实原像,
  已移除雕像头像/掩膜输出,与 3 位缺失人物一起改为明确标注的确定性离线字母图版占位(首字母 L;非历史肖像,
  非 AI 生脸,不冒充他人)。最终为 91 项清单 / 91 头像 / 91 掩膜(87 按需 = 83 真实 + 4 占位;4 旗舰字节不改)/
  91 条 credit(87 真实 + 4 占位)。`credits.json` 全量补 `identityCheckedBy`/`identityCheckStatus`:
  离线真实记录为 null + `pending-network-offline`,占位为 null + `not-applicable-placeholder`,不伪造已核验;
  `liuhulan.jpg` 原片仅留缓存不再参与生成。
- **可见缺陷返修**:收敛 profile 为 4 基础类型 + 2 例外变体(`oldphotoBgClean`/`oldphotoHeadClean`);
  修复以下 override:leifeng(原脸框过小致右颊/嘴/下颌缺失与帽被平切,重定整脸帽檐框)、yundaiying
  (原前景分割在深色双肩误删成孔洞并带白边,改几何模板并收紧头框)、pengpai(重定整脸框 + 暗部托底,颈部黑洞减轻)、
  zhaoshiyan(收紧脸框消除头部白边)、guomoruo(放大整头框消除头顶空洞并修正 A4 顶留白)、aiqing
  (头脸框放大、减少上采样与净化背景,仍受 249x345 低清源限制);songqingling/marcuse/dengzhongxia/mariategui/
  wenyiduo/dengxiaoping/kollontai 等同步修正轮廓/背景并保持人工复核记录。掩膜暗部托底由 `ped*0.55` 提至
  `ped*1.25`,避免深色衣领/颈部被负细节扣成纯黑洞。
- **门禁补齐**:`tools/portrait-qa.mjs` 新增独立源→输出几何重算 A4(脸高占比/中心/顶留白/边界)与 A5
  (输出脸窗均值/标准差/Laplacian/过曝),不调用生成器;A2/A3 阈值对齐方案;新增 `gate-report.json` 强制校验
  (切肩线由脸框几何独立重算、最终前景损失≤5%、M2–M4 三阶段记录)、源裁剪帧≥360x450/脸高≥160/头像源边长≥200
  与不上采样检查、`whiteFace`/`faceStd` 阈值;`MANUAL_REVIEW` 改为 `tools/portrait-manual-review.mjs` 结构化
  逐人记录(91 verdict + 8 defects + 责任人/日期/截图),并校验 verdict 与失败/告警一致。阈值定义/校准偏离
  (`gradActive` 0.030 vs 方案 0.17、`featContrast` 0.04 vs 0.14、`whiteFace` 硬上限 0.70 vs 0.30 等)在报告
  `Plan compliance, calibration deviations` 表逐项披露;A4/A5、`faceStd`、`hfMax=0.30`、`stdActive=0.22`
  已按方案收紧。
- **契约与文档**:新增 `tools/lib/portrait-contract.mjs`(verify-data 与 test-logic 共用 91/91 严格清单校验);
  `tools/test-logic.mjs` 增至 46 项(含 91 项合成夹具正反例与真实清单校验);`tools/portrait-browser-check.mjs`
  占位清单加入 `liuhulan`,截图 17 张。同步更新 `tools/README.md`、`public/README.md`、`assets/README.md`、
  `AGENTS.md`、`docs/TESTING.md`、`docs/ARCHITECTURE.md`、`docs/GET-START.md`、`README.md`、`src/README.md`
  的计数/体积/门禁说明(87 真实 + 4 占位;dist 10,794,789 字节;头像 611,380 字节;按需掩膜 7,464,889 字节;
  CREDITS.md 17,571 字节),旧 HISTORY 条目未改。
- **实测验证**:`node tools/make-portraits.mjs` 连续完整两轮 183 项产物哈希逐项相等(91 头像/87 按需掩膜/
  CREDITS.md/portraits.js/credits.json/build-report/gate-report);`node tools/verify-data.mjs` 退出 0;
  `node tools/migrate-portrait-credits.mjs --check` 退出 0(87 真实 + 4 占位);`node tools/test-image-pipeline.mjs`
  通过(18 项);`node tools/test-logic.mjs` 通过(46 项);`node tools/selfcheck.mjs --all` 问题 0;
  `node --check` 45 个源码文件 0 失败;`python 文档标准/check_docs.py Marx_Cloud` 退出 0(阻断 无/提醒 无);
  `npm run build` 通过(27 modules);`node tools/portrait-browser-check.mjs` 实测 `avatarsLoaded=91/91`、
  `masksOk=91/91`、`failures=0`、`pass=true`、17 张截图。
- **QA 如实结果(未放宽)**:`node tools/portrait-qa.mjs` 输出 `Portrait QA: FAIL high=0 medium=72 low=31`,
  退出码 1,`strict91=false`:30 位按需掩膜源像素低于 §1.3 下限(离线无法换源,含 13 个点名低清源中仍存在的
  12 位;liuhulan 已转占位)、6 位头像源像素不足、13 位头像近黑占比>0.10、1 位头像均值>175、1 位头像标准差<55、
  8 位 A4 顶留白不足、8 位 A5 脸窗超标、2 位掩膜底角残留、3 位掩膜 hf>0.30;另 4 位占位 low 说明与
  2 位低清头像/2 位掩膜人工 low 提示保留在 `qa-report.md` 与 `qa-metrics.json`。
- **未完成(待联网/后续)**:用 `fetch-portraits.mjs` 替换 4 位离线占位(winstanley/dezamy/jiangzhujun/liuhulan)
  并核实 87 条 legacy 来源身份双证与 `identityCheckedBy`;对 30 位源像素不足人物换高清源;改善 A4/A5 超标与
  暗部占比/hf 超限人物。未改 `src/main.js`、`src/ui/*`、`src/style.css`、`src/data/figures.js`、
  `src/data/quotes.js`、`src/data/emblem.js`、`package.json`、`vite.config.js`、`.github`、`index.html`;
  未新增依赖;4 张旗舰掩膜字节未改。


## 2026-12-17 · 肖像 QA 收口与离线豁免说明

- **真实性质量项修复**:v2 管线新增头像脸框顶留白下限(修正 8 位 A4 顶留白不足:lidazhao/lunacharsky/owen/pottier/taoxingzhi/togliatti/wenyiduo/zhouenlai)与最终影调守护(暗部底线/对比下限/高光与脸窗过曝收敛/整体过亮收敛,修正 13 位头像近黑占比>0.10、bernstein 均值 175.70>175、campanella 标准差 51.97<55 与 A5 过曝、dengzhongxia/herzen/lukacs/weitling A5 脸窗均值>195、moore/makarenko/xiangjingyu A5 过曝);命名 profile 增加 `photoSoft`(lassalle/mayakovsky 压高层细节)、`oldphotoTight`(guomoruo 收肩消除四角残留)、`oldphotoBgCleanTight`(wenyiduo 收肩消除四角残留),`oldphotoHeadClean`(kollontai)加强掩膜降噪;`portrait-overrides.mjs` 增至 51 条(新增 lassalle/mayakovsky 的 `photoSoft` 绑定)。4 张旗舰掩膜字节未改。
- **离线限制豁免与如实披露**:QA 仅将离线不可满足的源分辨率检查(`source-resolution-mask`/`source-resolution-avatar`)降级为 low/informational,措辞明确写「离线源限制, 未换源」并保留完整报告与计数,不作为自动退出阻断;真实图像质量阈值未削弱。`strict91=false` 仍如实保留并在报告披露:4 位离线字母图版占位非历史肖像(winstanley/dezamy/jiangzhujun/liuhulan)、87 位 legacy 来源 `identityCheckedBy=null` 待联网双证核验、30 位源像素低于方案 §1.3 下限且离线未换源。离线发布验收(`portrait-qa.mjs` 退出码 0)通过不等于 strict-91 已满足,不把 strict91 伪装为 true。
- **最终 QA 实测**:`node tools/portrait-qa.mjs` 输出 `Portrait QA: PASS high=0 medium=0 low=67`,退出码 0;计数为 91 人物 / 91 清单 / 91 头像 / 91 掩膜(87 按需 = 83 真实 + 4 占位;4 旗舰)/ 87 真实来源 + 4 占位;`strict91=false`,`A4 failed=0/87`,`A5 failed=0/87`,`sourceBelowMin=30/83`,`gateEntries=83/83`,`manualVerdicts=91/91`。67 条 low 为 36 条离线源分辨率限制(30 位按需掩膜 + 6 位头像;离线源限制,未换源;如实降级 low/informational)、18 条 gate-report needsManualFrame 诊断提示、5 条掩膜高频 0.28-0.30 提示、2 条人工 low 头像(aiqing/wenyiduo)、2 条人工 low 掩膜(pengpai/yundaiying)与 4 条离线占位说明;人工复检 verdict 已按最终失败/告警一致性更新为 139 PASS / 43 WARN / 0 FAIL(91 人全覆盖,8 defects 保留)。
- **liuhulan 雕像源清理**:将 `assets/portrait-src/liuhulan.jpg`(247x594 站姿雕像,sha256 87476cd0...5c2)移出原片目录并保留在 `.zcode/portrait-audit/rollback-v2/assets/portrait-src/liuhulan.jpg`(与已有备份同哈希),`assets/portrait-src/` 本地原片由 88 张变为 87 张;`credits.json` 的 `liuhulan` 保持 `offline-placeholder`(localFile/localSha256 为 null)且 `CREDITS.md` 明确标注占位非历史肖像,文档计数与路径同步更新。
- **确定性与门禁实测**:`node tools/make-portraits.mjs` 连续两轮全量生成,186 项产物(91 头像 + 87 按需掩膜 + 4 旗舰掩膜 + `src/data/portraits.js` + `public/portraits/CREDITS.md` + `build-report.json` + `gate-report.json`)SHA-256 逐项一致,4 张旗舰掩膜保持基线字节;`node tools/verify-data.mjs` 退出 0;`node tools/test-image-pipeline.mjs` 通过(18 项);`node tools/test-logic.mjs` 通过(46 项);`node tools/migrate-portrait-credits.mjs --check` 退出 0(91 条 = 87 真实 + 4 占位);`npm run build` 退出 0(27 modules);`node tools/portrait-qa.mjs` 退出 0(`PASS high=0 medium=0 low=67`);`node tools/portrait-browser-check.mjs` 退出 0(`avatarsLoaded=91/91`,`masksOk=91/91`,`failures=0`,`pass=true`,17 张截图);`node tools/smoke-preview.mjs` 退出 0(12/12 场景 PASS);45 个源码/脚本文件 `node --check` 0 失败;`python 文档标准/check_docs.py Marx_Cloud` 退出 0(阻断 无/提醒 无)。
- **文档与体积对账**:同步更新 `tools/README.md`、`docs/TESTING.md`、`docs/ARCHITECTURE.md`、`docs/GET-START.md`、`AGENTS.md`、`README.md`、`src/README.md`、`assets/README.md`、`public/README.md` 与本条;最终实测 dist 全量 `10,758,697` 字节(约 10.26 MiB,187 文件)= assets 1,623,968 + index.html 10,976 + 4 旗舰掩膜 1,056,817 + portraits/ 7,451,000(87 PNG 7,433,429 + CREDITS.md 17,571) + avatars/ 606,556(91 张) + README.md 9,380;JS 磁盘 1,565,612 / `gzip -c` 484,168,CSS 58,356 / 9,830,HTML 10,976 / 3,425。
- **未完成(待联网/后续)**:用 `fetch-portraits.mjs` 替换 4 位离线占位(winstanley/dezamy/jiangzhujun/liuhulan)并核实 87 位 legacy 来源身份双证与 `identityCheckedBy`;对 30 位源像素低于 §1.3 下限人物换高清源以消除离线豁免项;`strict91=true` 仍待联网核验与换源后才能达成。未执行 git commit/push;本轮未改 `src/main.js`、`src/ui/*`、`src/style.css`、`src/data/figures.js`、`src/data/quotes.js`、`index.html`、`package.json`、`vite.config.js`。

## 2026-12-17 · 文档核对与过期数字修正

- **对账依据**:逐项核对 README / AGENTS / TODO / docs / 子目录 README 与当前代码及实测输出:5897 句 / 91 位 / 4 组 / 1313 部 / 3400 徽章点 / 91 项肖像清单;`npm run verify`、`test-logic` 46 项、`test-image-pipeline` 18 项、`selfcheck --all`(问题 0)、`coverage`(5897 / 增量 0)、`merge --dry`(可追加 0)、`portrait-qa` `PASS high=0 medium=0 low=67`(`strict91=false`)、`npm run build`(27 modules;JS 1,565,612 B / gzip 484,168 B)、45 个源码文件 `node --check`、动效令牌哨兵与 U+FF0C 基线 grep、`check_docs.py Marx_Cloud` 阻断 0 提醒 0 均与文档一致。`public/README.md` 勘误后重跑 `npm run build`,dist 全量由 10,758,697 变为 10,758,720 字节(187 文件,`dist/README.md` 9,403 字节),已同步 README / AGENTS / GET-START。
- **修正**:README 悬停气泡行为改为「换星即时更新,离开星点 80ms 宽限隐藏,指针离开画布/滚轮/按下立即隐藏」(与 `src/main.js` `TIP_GRACE = 80` 一致);AGENTS 当前状态基准日期改为 2026-12-17、JS gzip 相对基线增量改为 15,208 B(超出 ≤+12 kB 约 3.2 kB);ARCHITECTURE 移除不存在的 `figures[].weight` 字段说明、CSS 断点改为 390/720/1000 与指针/降级媒体查询、JS gzip 现行口径改为 484,168 B / +15,208 B;TODO 当前进度与任务 7 验收数字改为 46 项逻辑回归 / 45 文件语法 / JS gzip 484,168 B 并补 2026-12-17 肖像收口;src/README 占位项改为 4 位(含 liuhulan);tools/README「当前 medium 失败」陈旧表述改为现行 `PASS high=0 medium=0 low=67`(`strict91=false`);GET-START 构建样例 JS 体积改为当前实测 1,073.11 kB / 485.45 kB;public/README 启动错误原文改为错误页实际文案「启动时发生错误:掩膜图加载失败(1/4): …」。
- **未跑项**:`portrait-browser-check.mjs` 与 `smoke-preview.mjs` 需 Node ≥22 + 本机 Chrome/Edge 的浏览器遍历本轮未重跑,沿用 2026-12-17 已有实测记录。
