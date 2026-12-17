# tools/ —— 离线脚本与输入素材

> 用途:说明各脚本产出什么、能不能重复跑、**哪些会覆盖已入库的文件**。
> 这里的东西不参与构建:`npm run build` 不会读 `tools/`,产物 `dist/` 里也没有它的任何文件。

几条流水线把照片、党徽底图和语录批次变成运行时用得上的东西:
`prepare-mask.mjs` 出 4 张旗舰掩膜图(给 `src/core/mask.js` 采样用)、`make-emblem.mjs` 出徽章点位
(写进 `src/data/emblem.js`)、`make-banner.mjs` 出 README 横幅、`fetch-portraits.mjs` +
`make-portraits.mjs` 出 91 张头像/87 张按需掩膜/91 项清单(写 `public/avatars/`、`public/portraits/`
与 `src/data/portraits.js`,原料在 `../assets/portrait-src/`)、`portrait-qa.mjs` 做肖像静态质检与
联系表输出、`portrait-browser-check.mjs` 做 91 位肖像的浏览器遍历验收、`verify-data.mjs` 做数据
契约校验(即 `npm run verify`),`test-image-pipeline.mjs` 对共享图像管线与 v2 肖像管线做行为回归,
`test-logic.mjs` 做逻辑回归,`smoke-preview.mjs` 做本地浏览器冒烟,
`selfcheck.mjs` + `merge.mjs` + `coverage.mjs` 是语录扩充流水线的三步
(批次 ndjson 在 `../data/quotes-src/`,校验 → 合并进 quotes.js → 分布统计,
流程见 [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) 的「数据组织方式」)。
共享校验原语在 `lib/data-quality.mjs`,旧图像管线原语在 `lib/image-pipeline.mjs`,
v2 肖像管线在 `lib/portrait-v2.mjs`(困难样本几何覆盖表在 `portrait-overrides.mjs`)。
已入库的产物在没有本目录的情况下也能正常构建运行 —— 本目录只在需要重算或回归时上场。

各脚本都用 `import.meta.url` 反推仓库根,所以**在任何目录下运行都行**,命令写成
`node tools/<脚本名>` 即可,不需要先 `cd`。图像生成器、`test-image-pipeline.mjs`、
`portrait-qa.mjs`、`portrait-browser-check.mjs` 依赖已有的 `jpeg-js` 与 `pngjs`(都在
`devDependencies` 里,没有新增依赖),所以运行前必须先 `npm install`;`verify-data.mjs`、
`test-logic.mjs`、`selfcheck/merge/coverage`、`smoke-preview.mjs` 只用 Node 内置能力,无需第三方
依赖(`smoke-preview.mjs` 与 `portrait-browser-check.mjs` 额外需要 Node ≥22 与本机 Chrome/Edge)。

## 子目录

- `lib/` —— 共用原语(确定性、纯函数优先):
  - `image-pipeline.mjs`:旧图像管线原语与面部细节恢复阶段,`prepare-mask.mjs` 继续使用;行为保持,不和 v2 混用参数。
  - `portrait-v2.mjs`:v2 肖像管线,零新依赖、确定性(无随机数、无时间戳)。含完整列盒式模糊 `boxBlurFull`(修复旧口径在 >360 行处底部截零)、边界环带聚类 + 边界连通泛洪的背景分割、头像与掩膜共享同一源空间人脸框的几何推导、命名 profile(`photo` / `engraving` / `oldphoto` 系列与 `photoSoft` / `oldphotoTight` / `oldphotoBgCleanTight` 等变体)、头像脸框顶留白下限、最终影调守护(暗部底线/对比下限/高光与脸窗过曝收敛)、`buildMaskV2` / `buildAvatarV2`、`processRealPortrait` / `processAvatarOnly`、`validateOverride`、`buildLetterPlate`、`maskQuality`。只从 `image-pipeline.mjs` 复用 `clamp` / `smooth`。
  - `data-quality.mjs`:数据校验单源,导出 `quoteKey(q)`、`validateBatchQuote(o, ids)`、`validateLibraryQuote(q, ids)`、`figureIssues(figures, groups)`、`groupIssues(groups, figures)`、`readBatchLines(dir)`;被 `verify-data.mjs`、`selfcheck.mjs`、`merge.mjs`、`coverage.mjs` 与 `test-logic.mjs` 共用。

## 文件清单

| 文件 | 干什么 | 是否可重复运行 | 会不会覆盖已入库文件 |
|---|---|---|---|
| `prepare-mask.mjs` | 照片 → 亮度掩膜 | 可以,无随机数,同输入逐字节一致 | **会覆盖 `public/<id>-mask.png`**(4 张,已入库)。带 `--preview` 时只写 gitignore 的核对图,不动 `public/` |
| `make-emblem.mjs` | 党徽底图 → 采样点位 | 可以,但用了未播种的 `Math.random()`,每次点位都不同 | **会覆盖 `src/data/emblem.js`**(已入库,且被 `src/main.js` import)。另写 `tools/preview-emblem.png`(gitignore) |
| `make-banner.mjs` | 掩膜 → README 横幅 | 可以,同样带未播种随机数 | **会覆盖 `docs/banner.svg`**(已入库,README 顶部在用) |
| `marx-photo.jpg` 等 4 张 | `prepare-mask.mjs` 的输入照片 | — | 输入。4 张合计 3.19 MiB(复核:`node -e "const fs=require('fs');let t=0;for(const f of fs.readdirSync('tools'))if(/-photo\.jpg$/.test(f))t+=fs.statSync('tools/'+f).size;console.log(t)"`) |
| `emblem-ref.png` | `make-emblem.mjs` 的底图,1280×1280,CC0 党徽标准图形 | — | 输入 |
| `verify-data.mjs` | 数据契约校验(即 `npm run verify`):语录↔人物 id、每人物至少 1 条、分组恰好 4 且非空、人物/分组必需字段与 hex 色、语录 `w`/`y` 类型、禁全角逗号/`< >`/控制字符、无重复(f+t)、DOM id、`PORTRAIT_PLANES` 4 项且 `v` 整数、肖像清单严格 91 项且顺序同 `figures.js`、`ava`/`mask` 文件存在非空、`credit` 非空、`v` 整数、头像内容哈希与文件名一致、旗舰/按需掩膜路径约定 | 可以,只读 | 只读不写;退出码 0=通过 / 1=违反;不再有 3 位人物缺项提醒,任何缺项/哈希不一致直接报错 |
| `test-image-pipeline.mjs` | 旧共享面部细节恢复 + v2 肖像管线的行为回归(18 项,需已有 `pngjs`):影调/高光/两级暗部/边界/噪点/确定性、`boxBlurFull` 完整列写入、v2 合成夹具(去背景/暗脸提亮/版画排线/多主体诊断/切肩线/几何指纹)、离线字母图版规格与重复调用逐字节确定 | 可以,只读 | 只读不写,打印「图像管线测试通过」即通过 |
| `test-logic.mjs` | 逻辑回归(零依赖 `node:assert/strict`,46 项):数据校验、esc 转义与含引号真实数据、收藏/prefs 清洗、画质状态机、检索与著作索引/总数口径、coverage 差集、真实数据全量校验、肖像清单严格 91/91 契约(共享 `lib/portrait-contract.mjs` 的正反例) | 可以,只读(内存假 localStorage,临时目录仅测试 coverage 子进程用) | 只读不写,打印「逻辑回归测试通过: N 项」;失败退出 1 |
| `smoke-preview.mjs` | 零依赖 CDP 浏览器冒烟:静态服务 `dist/`、起 headless Chrome/Edge、按 CDP 清 storage/设视口/条件轮询跑 12 场景,截图写 `.zcode/acceptance/`(gitignore) | 可以,需先 `npm run build`;需 Node ≥22 与本机 Chrome/Edge,CI(node 20)不跑 | 只读 `dist/`,不写源码/数据;缺环境打印说明并退出 2 |
| `selfcheck.mjs` | 语录批次校验:`<批次名>` 合并前严格校验(与库内重复即报错);`--all` 同时校验库内 `quotes.js` 与全部批次(与库内重复计为已入库不报错);`--post` 兼容 | 可以,只读 | 只读不写;退出码 0=问题 0 个 / 1=有问题 / 2=找不到批次 |
| `merge.mjs` | 把 `../data/quotes-src/` 全部批次追加进 `src/data/quotes.js` 末尾(`--dry` 预览) | 可以,幂等(以「人物+去空白正文」判重,重复跳过) | 写入前逐行 `validateBatchQuote` 严格校验,任一错误打印 `file:line` 后退出 2 且不写文件;**成功时会追加写 `src/data/quotes.js`**(已入库,且被 `src/main.js` import) |
| `coverage.mjs` | 打印每人物在**当前库**中的条数分布(最少的排前面),另用键差集单列批次中未入库的增量 | 可以,只读 | 只读不写;末两行 `合计(当前库): 5897` 与 `未合并批次增量: 0 条`;解析失败打印 `file:line` 并退出 1 |
| `fetch-portraits.mjs` | 按 `src/data/figures.js` 的 WIKI 字段抓取 Wikimedia 原图到 `../assets/portrait-src/`,写入 1024 宽缩略图并补齐 credits.json schema v2 | 可以,需联网(本机无外网时不要跑) | 写 `../assets/portrait-src/<id>.jpg` 与 `credits.json`(素材缓存,入库);校验失败退出 1 且不覆盖已有文件 |
| `make-portraits.mjs` | v2 肖像生成器:91 张内容哈希命名头像 `<id>-<sha8>.jpg`(128×128 JPEG q88)、87 张按需掩膜 `portraits/<id>.png`(360×450 灰度;含 4 位占位)、4 张旗舰沿用既有 `public/<id>-mask.png`(字节不改)、`src/data/portraits.js`(91 项,顺序同 figures.js)与 `public/portraits/CREDITS.md`;全量提交后写确定性 `.zcode/portrait-audit/build-report.json` 与 `gate-report.json` | 可以,确定性;正式生成必须不带 `--only` 全量运行 | **全量会覆盖 `public/avatars/`、`public/portraits/`、`src/data/portraits.js` 与 `CREDITS.md`**(已入库),先写暂存目录 `.zcode/portrait-stage/` 全部校验通过后原子提交并清理旧头像/孤儿掩膜;`--preview` 只写 `tools/preview-p-<id>.png`;`--only=id,id` 只写 `.zcode/portrait-preview/<id>/` |
| `portrait-overrides.mjs` | 51 位困难样本的几何/类型覆盖表,每条绑定源文件 SHA-256 与原始宽高,仅允许 `crop`/`face`/`faceR`/`type`;命名 profile 为 4 个基础类型 + 5 个命名变体(`oldphotoBgClean`/`oldphotoHeadClean`/`photoSoft`/`oldphotoTight`/`oldphotoBgCleanTight`,均写明理由) | 可以,只读数据 | 源图变化后指纹不匹配会直接报错;不逐人暴露影调/分割魔法参数 |
| `migrate-portrait-credits.mjs` | 离线把 `assets/portrait-src/credits.json` 规范为 schema v2:87 条真实来源补齐本地宽高/SHA-256/许可分类/状态/`identityCheckedBy`(离线 null 且标 `pending-network-offline`,不伪造已核验),4 条离线占位(缺失 3 人 + 原雕像来源 `liuhulan`)写 `offline-placeholder` 记录;`--check` 只校验不写 | 可以,只读或原子写 credits.json | 写 `../assets/portrait-src/credits.json`(入库);保留旧字段 `figure`/`file`/`url`/`license`/`artist` |
| `portrait-qa.mjs` | 肖像资产静态质检(零新依赖,确定性):91 项规格/数量/路径/哈希命名/通道/体积/旗舰基线 SHA、credits/CREDITS.md 与身份字段一致性、87 真实 + 4 占位标注;新增独立重算源→输出 A4/A5 几何与脸窗指标(不调用生成器)、gate-report 切肩几何/门控损失校验、源裁剪帧最小像素与不上采样检查、`whiteFace`/`faceStd` 阈值、结构化人工复检记录(`portrait-manual-review.mjs`);输出联系表、14k 星尘模拟图、指标 JSON 与报告 | 可以,只读资产并写 `.zcode/portrait-audit/final/`(gitignore) | 不修改 `public/`、`src/`、`assets/`;存在 high/medium 退出 1,仅 low 退出 0;当前实测见下文与 `qa-report.md` |
| `portrait-browser-check.mjs` | 零新依赖 CDP 遍历验收(仅已有 `pngjs`):服务 `dist/`,核对启动四旗舰掩膜、91 个头像加载与 91 次换装、占位截图与 1440/390 布局,输出 17 张截图 | 可以,需 Node ≥22 + 本机 Chrome/Edge + 先 `npm run build` | 只读 `src/` 与 `dist/`,截图写 `.zcode/acceptance/`(gitignore);缺环境退出 2,失败退出 1 |
| `portrait-manual-review.mjs` | 结构化人工复检记录:逐人 verdict(avatar/mask)、截图依据、责任人、复核日期与 defects;`portrait-qa.mjs` 强制校验 91 人全覆盖且 verdict 与自动/人工失败告警一致(FAIL 不得写 PASS) | 可以,只读数据 | 资产重生成或人工复检后必须更新;不得写死数组或口头 PASS |
| `lib/` | 共用原语:`image-pipeline.mjs`(旧图像管线/面部细节恢复)、`portrait-v2.mjs`(v2 肖像管线与字母图版)、`data-quality.mjs`(数据校验共享函数)、`portrait-contract.mjs`(肖像清单严格 91/91 契约,verify-data 与 test-logic 共用) | 可以 | 算法/校验规则有意变化后允许产物 diff;图像管线必须连续完整生成两次并确认第二轮与第一轮逐字节一致 |

一句话记法:**会写 `src/data/` 的有三个**——`make-emblem.mjs`(覆盖 emblem.js)、
`make-portraits.mjs`(覆盖 portraits.js)、`merge.mjs`(追加 quotes.js),覆盖的都是应用真正
import 的文件。没有换照片、没有换底图就别重跑 make-banner,那只会产出一堆与上一版无关的 diff。

## 主要脚本的用法

### `prepare-mask.mjs` —— 重算肖像掩膜

```bash
node tools/prepare-mask.mjs --only=marx --preview --debug   # 先看核对图,不动 public/
node tools/prepare-mask.mjs --only=marx                     # 确认后再真正写 public/marx-mask.png
node tools/prepare-mask.mjs                                # 四张全部重算
```

| 参数 | 作用 |
|---|---|
| `--only=<id>` | 只做一位(`marx` / `engels` / `lenin` / `luxemburg`) |
| `--preview` | 只写 `tools/preview-<id>.png`(掩膜上把分割边界描红),**不写 `public/`** |
| `--debug` | 打印背景占比与主体占比,用来判断泛洪分割有没有吃进脸 |

管线:按 `crop` 裁剪并区域平均下采样到宽 500 → 从图像边界做梯度感知的背景泛洪
(面部椭圆内永不为背景)→ 取含面部的连通块当主体 → 主体亮度 p10..p90 拉伸做自动曝光、
减掉大尺度低频得高频细节、按 `ped` 给剪影托底 → 边缘羽化与轻模糊 → 共享面部细节恢复 →
写灰度 PNG。共享阶段仅在面部椭圆内工作,用 p8..p92 恢复宽域影调、软肩压缩高光、受限的
细/中尺度负残差恢复眼鼻等暗部,并抑制孤立暗噪点;边缘权重羽化,全程无随机数。

旋钮都在文件顶部的 `CONFIGS` 里:`crop` 归一化裁剪框、`face`/`faceR` 面部椭圆先验、
`bgTol`/`gradTol` 背景泛洪松紧、`cutY` 下沿切断、`detailGain` 五官加强、`gamma` 明暗反差、
`ped` 剪影托底。改完要跑,输出一行 `平均亮度 / 有效覆盖` 供比对
(当前四张分别是 91.6/52.0%、108.3/61.1%、105.3/65.4%、79.2/61.5%)。

**覆盖之后必须同步缓存串**:`src/main.js` 的 `PORTRAIT_PLANES` 里把对应那条的 `v` 加 1,
否则浏览器与 Pages 的 CDN 会继续发旧掩膜。这一步漏掉的现象是"改了掩膜但肖像没变"。

> 注意脚本开头的注释写着"p4..p96",与实现不符:代码取的是 10% 与 90% 百分位
> (复核:`grep -n "0.10\|0.90" tools/prepare-mask.mjs`)。以代码为准,别照注释调参。

### `test-image-pipeline.mjs` —— 面部细节行为回归

```bash
node tools/test-image-pipeline.mjs
```

测试直接使用 Node 内置 `assert`,覆盖面部外像素不变、百分位影调与高光软肩、细/中尺度暗部恢复、
空样本与平坦面部 no-op、孤立噪点抑制及历史模糊口径的确定性。无需测试框架或图片夹具。

### `test-logic.mjs` —— 逻辑回归(零依赖)

```bash
node tools/test-logic.mjs
```

使用 `node:assert/strict` 与真实 `quotes / figures` 数据 + 假 `globalThis.localStorage`,覆盖:
数据契约、收藏畸形输入(`{}`/`"abc"`/`null`/`[999999,-1,1.5,3]`)与写失败回调、prefs 坏 JSON/越界/未知键、
画质状态机三模式与 `?lite` 锁定/自适应重置、search 总数与著作全局 rank、`esc` 转义与含引号真实语录、
`validateLibraryQuote` 真实 5897 条全过且 `validateBatchQuote` 拒绝含 `"` 的批次行、groups=4 非空、
coverage 键差集口径。当前输出「逻辑回归测试通过: 46 项」,失败退出 1。

### `smoke-preview.mjs` —— 本地浏览器冒烟(零依赖 CDP)

```bash
npm run build
node tools/smoke-preview.mjs      # 可选 SMOKE_ONLY=1,2 只跑指定场景编号(调试用)
```

- 环境:Node ≥22(内置 `fetch` 与 `WebSocket`)+ 本机 Chrome/Edge,可用 `CHROME_PATH` 指定路径;
  缺环境或 Node 过低时打印说明并退出 2;CI(node 20)不跑。
- 工作方式:`node:http` 起临时静态服务服务 `dist/`(随机空闲端口);headless Chrome(swiftshader)
  经 CDP 连接;每场景先 `Storage.clearDataForOrigin` + `DOMStorage.setDOMStorageItem` 预置 storage、
  `Emulation.setDeviceMetricsOverride` 精确设视口(390/1000/1440 等)、`about:blank` 中间导航保证完整重载;
  条件轮询、无裸 sleep 作为唯一等待;finally 清理浏览器/服务器/临时 profile。
- 12 场景与覆盖边界、截图清单写在 [docs/TESTING.md](../docs/TESTING.md) 的「浏览器冒烟」节;
  截图写入 `.zcode/acceptance/`(已 gitignore),不在构建产物里。

### `selfcheck.mjs` + `merge.mjs` + `coverage.mjs` —— 语录批次校验、合并与分布

```bash
node tools/selfcheck.mjs <批次名>   # 合并前严格校验该批次(与库重复即报错)
node tools/selfcheck.mjs --all      # 库内 quotes.js + 全部批次全量体检(当前库内 5897 + 批次 4858,问题 0 个)
node tools/selfcheck.mjs --all --post   # 兼容旧开关;--all 下已入库重复只计数不报错
node tools/merge.mjs --dry          # 预览可追加条数,不写文件
node tools/merge.mjs                # 校验通过后追加进 src/data/quotes.js 末尾
node tools/coverage.mjs             # 当前库每人物条数分布 + 未合并批次增量
```

批次文件在 `../data/quotes-src/`,命名 `quotes-<组名>-<人物id>-<序号>.ndjson`。
`--all` 输出「库内独有 N 条(不在批次中)」与「库内 5897 条 + 批次 4858 条(已入库 4858,未入库 0),问题 0 个 ✓」,
退出码 0/1;解析错误或字段畸形打印 `file:line` 不崩溃。单批次模式仍是合并前的严格口径,
`--post` 保留兼容。merge 以「人物+去空白正文」判重,重复运行安全;写入前走同一
`validateBatchQuote`,任何错误打印全部 `file:line` 后退出 2 且不写文件;输出行转义
`\\ ' \n \r \u2028 \u2029`。coverage 只统计当前库(合计 5897),用键集合差集单列批次未入库增量(当前 0 条)。

### `verify-data.mjs` —— 数据契约校验

```bash
npm run verify     # 等价 node tools/verify-data.mjs
```

使用 `lib/data-quality.mjs` 的 `validateLibraryQuote` / `figureIssues` / `groupIssues`,检查:
语录↔人物 id、每人物至少 1 条、语录 `w` 非空字符串与 `y` 类型、禁用字符与 U+FF0C、重复(f+t)、
分组恰好 4 且非空与字段、`figureIssues` 必需字段与 hex 色、DOM id、`PORTRAIT_PLANES` 4 项且 `v` 整数、
`portraits.js` 严格 91 项(顺序与 `figures.js` 一致)、`ava` 为 `avatars/<id>-<sha8>.jpg` 且文件名哈希
与文件 SHA-256 前缀一致、`mask` 符合旗舰 `public/<id>-mask.png` 或按需 `portraits/<id>.png` 且文件存在非空、
`credit` 非空、`v` 为整数。退出码 0/1;任意人物缺项或哈希不一致直接报错,不再有「3 位无肖像清单项人物」
提醒(当前 91/91 齐全,87 真实来源 + 4 离线字母图版占位)。深层人物/分组契约以它为准,`selfcheck`
专注语录文本与批次。

### `make-portraits.mjs` —— 重算头像、按需掩膜、清单与署名(v2 管线)

```bash
node tools/make-portraits.mjs                # 全量事务生成 91 项清单与全部产物
node tools/make-portraits.mjs --preview      # 只写 tools/preview-p-<id>.png 核对图,不写正式产物
node tools/make-portraits.mjs --only=mao,dezamy  # 只写 .zcode/portrait-preview/<id>/ 与 summary.json
```

- **模式隔离**:`--only` 不再生成不完整清单,它只把所选人物的 `avatar.jpg`/`mask.png`/`summary.json`
  写到 `.zcode/portrait-preview/<id>/`,不读也不写 `public/`、`src/data/portraits.js` 与 `CREDITS.md`,
  可用于单人调试与哈希对照;正式生成必须不带 `--only` 全量运行。`--preview` 只写
  `tools/preview-p-<id>.png`(gitignore)。
- **全量事务**:先在 `.zcode/portrait-stage/` 构建并校验 91 个人物(头像 128×128 灰度/体积/哈希、
  掩膜 360×450 灰度/体积/覆盖率、清单顺序、credits 齐全),全部通过后才用临时文件 + rename 原子替换
  `public/avatars/`、`public/portraits/`、`src/data/portraits.js` 与 `public/portraits/CREDITS.md`,
  然后清理旧哈希头像与孤儿掩膜;提交后写出确定性的 `.zcode/portrait-audit/build-report.json` 与
  `gate-report.json`(按需真实 83 张掩膜的门控前后/最终 M2–M4、切肩线几何、源像素诊断);任一步失败退出 1 且不改正式产物。
- **产物口径**:91 张头像命名为 `avatars/<id>-<sha8>.jpg`(内容哈希前 8 位,用于绕过缓存);
  87 张按需掩膜为 `portraits/<id>.png`(360×450 灰度,`v=5`;83 真实 + 4 占位);4 张旗舰掩膜沿用既有
  `public/<id>-mask.png`(字节不改,`v` 依次 8/4/4/4);清单严格 91 项、顺序同 `figures.js`;
  `CREDITS.md` 分「公开来源肖像(87 位)」与「离线字母图版占位(4 位)」两节。
- **4 位离线占位**:`winstanley`(W)/ `dezamy`(D)/ `jiangzhujun`(J) 在当前无外网环境下没有
  可核实的公版原图;`liuhulan` 原来源为站姿雕像(违反禁止雕像硬规则,已移除雕像输出)且离线无可核实真实原像。
  四位均由 `buildLetterPlate` 确定性生成衬线首字母徽章头像与掩膜(W/D/J/L),不是历史肖像、
  不是 AI 生成脸、也不冒充他人;清单 `credit`、`credits.json`(`placeholder:true`, `status` /
  `licenseClass` = `offline-placeholder`, `provenance` = `offline-letter-plate`, `file/url=null`)
  与 `CREDITS.md` 均明确标注「离线字母图版占位(非历史肖像;待有网络可替换为可核实公版原图)」。
- **确定性两轮**:改动管线后,先完整跑 `node tools/make-portraits.mjs`,记录 4 张旗舰掩膜、
  87 张按需掩膜、91 张头像、`src/data/portraits.js` 与 `CREDITS.md` 的 SHA-256;再以同样命令
  完整生成第二轮并逐项比较。算法有意变化时相对 Git 出现资产 diff 是正常的,验收要求是第二轮
  与第一轮逐字节一致,不是要求 Git-clean。生成器无随机数、无时间戳。

### `fetch-portraits.mjs` —— 联网抓取肖像原料(安全规则)

```bash
node tools/fetch-portraits.mjs                      # 已存在源文件的 id 跳过
node tools/fetch-portraits.mjs --force              # 重抓全部(覆盖已有)
node tools/fetch-portraits.mjs --only=liuhulan      # 只处理指定 id
```

本机已实测无外网(curl/WebFetch 超时),离线阶段不要运行此脚本。将来联网替换占位或低清人物时必须走
它的校验链路:数据源为 Wikidata P18 → Commons `imageinfo`(原图宽高/许可/哈希/文件页 revisionId)
→ 1024 宽缩略图;规则如下:
- 原图宽与高均须 ≥400px,缩略图须可解码且解码尺寸落在预期范围(不得用放大缩略图冒充原图);
- 许可必须在白名单内(`public-domain` / `cc0` / `cc-by` / `cc-by-sa`),否则拒绝;
- 身份证据须同时命中人物英文名/标题词元与描述/分类等元数据,并保留 `description`/`credit`/`categories` 证据;
- 记录文件页 `revisionId`、原图 `sha1`、本地 SHA-256 与解码宽高;
- 下载先写同目录临时文件,全部校验通过才 rename 并原子写回 `credits.json`;任何失败汇总后退出码 1,
  已有文件保持原样,不使用半成品。
脚本保留 credits 旧字段 `figure`/`file`/`url`/`license`/`artist`,补齐 schema v2 字段;抓完运行
`node tools/migrate-portrait-credits.mjs && node tools/make-portraits.mjs`。无网络时不要手工伪造
`file`/`url`/许可来填占位,4 位离线占位继续保留明确标注;抓取成功后 `identityCheckedBy`/`identityEvidence`
须由核对人补全为 `status:'verified'` 才可作为 strict-91 来源。

### `portrait-qa.mjs` —— 肖像静态质检与联系表

```bash
node tools/portrait-qa.mjs
```

只读检查 91 位人物 / 91 项清单 / 91 张头像 / 91 张掩膜(87 按需[83 真实 + 4 占位] + 4 旗舰)/ 91 条 credits(87+4)、
内容哈希命名、通道/尺寸/体积、旗舰掩膜基线 SHA-256(防止误改字节)、清单 `v` 与 `PORTRAIT_PLANES`
一致、占位在清单/credits/`CREDITS.md` 中明确标注且不冒充历史肖像、credits 的 `identityCheckedBy`/`identityCheckStatus`
字段与离线未核验状态;独立重算源→输出 A4/A5 几何与脸窗指标(不信任生成器自报)、校验 `gate-report.json`
切肩几何与最终前景损失、检查源裁剪帧最小像素/不上采样、`whiteFace`/`faceStd` 门限、以及结构化人工复检记录
`portrait-manual-review.mjs`(91 人 verdict 与失败/告警一致性);量化头像(亮度均值/标准差/过曝/欠曝/
Laplacian/Tenengrad/中心可读性/饱和度)与掩膜(覆盖率/动态范围/连通性/碎点/边缘与背景残留/结构对比/
脸窗/白脸/高频)。输出固定写到 `.zcode/portrait-audit/final/`(gitignore):
`avatars-contact-sheet.png`、`masks-contact-sheet.png`、`starmap-simulation.png`、`masks-sim-all.png`、
`detail/avatars-detail-p1..p6.png`、`detail/masks-detail-p1..p8.png`、`detail/deep-review-p1..p5.png`、
`detail/suspects-zoom-p1..p6.png`、`qa-metrics.json` 与 `qa-report.md`。退出码:存在 high 或 medium
失败退出 1,仅 low 退出 0。**校准口径**:A2/A3 与 A4/A5 已对齐方案阈值;掩膜 `gradActive`(实现均值梯度
0.030 vs 方案 0.17)、`featContrast`(0.04 vs 0.14)、`whiteFace`(硬上限 0.70 vs 方案 0.30,含冻结旗舰基线)
存在定义/校准偏离,均在报告 `Plan compliance, calibration deviations` 表逐项披露违规计数,
并明确门禁与方案不等价。离线源分辨率/来源证据限制(`source-resolution-mask`/`source-resolution-avatar` 与 `strict91=false`)保留报告并如实降级为 low/informational 披露(离线源限制,未换源),不作为自动退出阻断;真实质量阈值不削弱。当前离线实测 `Portrait QA: PASS high=0 medium=0 low=67`(退出码 0;`strict91=false`;A4/A5 failed=0/87;`sourceBelowMin=30/83`):87 位真实来源 + 4 位占位与 91 项资产齐全,真实质量项(A4 顶留白 8 位、A5 脸窗 8 位、13 位头像近黑占比>0.10、1 位均值>175、1 位标准差<55、2 位掩膜底角残留、3 位掩膜 hf>0.30)已全部修复;67 条 low 均为非阻断披露(36 条离线源分辨率限制[30 位按需掩膜 + 6 位头像;离线源限制,未换源],18 条 gate-report needsManualFrame 诊断提示,5 条掩膜高频 0.28-0.30 提示,2 条人工 low 头像,2 条人工 low 掩膜,4 条离线占位说明);`strict91=false` 如实披露 4 位离线占位非历史肖像、87 位 legacy 来源 identityCheckedBy=null 待联网核验、30 位源像素低于 §1.3 下限;报告内校准偏离见 `.zcode/portrait-audit/final/qa-report.md`。

### `portrait-browser-check.mjs` —— 肖像浏览器遍历验收

```bash
npm run build
node tools/portrait-browser-check.mjs
```

零新依赖(仅已有 `pngjs`)CDP 验收,需 Node ≥22、本机 Chrome/Edge(可用 `CHROME_PATH`)与已构建的
`dist/`;缺环境或未构建打印说明退出 2。流程:静态服务 `dist/` → 清理并预置 `introSeen=true` →
核对启动四旗舰掩膜请求 200 与 `sampleDigest` → 展开侧栏并滚动扫描 91 个头像(`img.ava` 加载成功且
未回退 `.ava-mono`)→ 逐一触发 91 位人物换装(掩膜请求 200、星尘肖像安装、无失败 Toast/行内错误/
图片错误)→ 截取 1440 与 390 布局、4 位占位人物与 8 位代表人物。截图写到
`.zcode/acceptance/portraits-*.png`(含 `portraits-placeholders.png`、`portraits-reps.png` 拼图)。
退出码 0 = 全部通过,1 = 有失败项,2 = 缺环境。当前实测:`avatarsLoaded=91/91`、`masksOk=91/91`、
`failures=0`、`pass=true`、17 张截图。

### `make-emblem.mjs` —— 重算徽章点位

```bash
node tools/make-emblem.mjs              # 默认 3400 点,覆盖 src/data/emblem.js
node tools/make-emblem.mjs --n=5000     # 换点数
```

它把 `emblem-ref.png` 重采样成 460×460 二值掩膜,再按抖动网格取点,其中约 72% 落在轮廓上
(参数 `EDGE_RATIO`)、顶端另加 10% 当五角星(`STAR_SHARE`)。为什么偏重轮廓:粒子是加色发光的点,
让人认出镰刀锤头靠的是描边而不是填充。输出的坐标归一化到 `[-1,1]` 并按长边铺满。

跑完先看 `tools/preview-emblem.png` 认不认得出徽记,再 `git diff src/data/emblem.js`。
点数与运行时粒子数无关:着色器按分组各自循环取点,粒子比点多时同一点位会被复用,
所以调 `--n` 只是改变密度分布,不需要跟着改 `src/main.js` 的 `COUNT`。

### `make-banner.mjs` —— 重画 README 横幅

```bash
node tools/make-banner.mjs     # 读 public/marx-mask.png,覆盖 docs/banner.svg
```

1500 个星点按掩膜亮度加权采样,铺在 1200×500 的深底上,标题与四位思想家名字写死在脚本里。
只有换了马克思那张掩膜之后才需要重跑。

## 加第五位肖像:这个目录不够用

`CONFIGS` 里加一项就能生成第五张掩膜,但应用侧的四向结构是写死的
(`uW0..uW3`、`N = [0,1,2,3]`、着色器里的 `k·90°`),徽章视图也要求恰好四个分组。
所以"只跑脚本"加不出第五块肖像平面,原因与要动的文件见 [`../AGENTS.md`](../AGENTS.md) 的「已知坑」与
`docs/ARCHITECTURE.md` 关键约定 4。

## 和谁打交道

- **上游**:照片与底图(人工挑选,来自 Wikimedia Commons 公有领域 / CC0 藏品)、语录批次
  (人工整编,在 `../data/quotes-src/`)。
- **下游**:`../public/*-mask.png`、`../public/avatars/`、`../public/portraits/`、
  `../src/data/emblem.js`、`../src/data/portraits.js`、`../src/data/quotes.js`(merge 追加)、
  `../docs/banner.svg`,以及 `../assets/portrait-src/`(fetch-portraits 的素材缓存);
  `portrait-qa.mjs` 与 `portrait-browser-check.mjs` 写 `.zcode/` 下的审计/验收产物(不在构建里)。
- **改这里之后要跑**:`node tools/test-image-pipeline.mjs`、`node tools/test-logic.mjs`、
  `npm run verify`、`npm run build`,确认还能构建后再按上表去改对应的 `v` 与刷新文档数字;
  涉及肖像资产时再跑 `node tools/portrait-qa.mjs` 与 `node tools/portrait-browser-check.mjs`,
  涉及界面时跑 `node tools/smoke-preview.mjs`。生成脚本本身没有输出退出码约定,跑完 `node` 退出码 0 即成功
  (fetch-portraits 有失败项退出 1,portrait-qa 有 high/medium 退出 1,portrait-browser-check 失败退出 1/缺环境退出 2)。

## 别动

- 不要提交 `tools/preview-*.png`:它在 `.gitignore` 里,是核对用的中间图。
- 不要「顺手」给 `make-emblem.mjs` 或 `make-banner.mjs` 加时间戳或版本号 —— 它们本来就不产生
  逐字节稳定的输出,加了只会让 diff 更难读。真要稳定就给脚本补一个固定播种的随机数。
- 不要删 `emblem-ref.png` 或四张照片来给仓库瘦身:删掉之后掩膜与徽章就再也无法重算,
  而它们已经不在产物里,瘦身省不了用户下载的字节。
- 不要给 `smoke-preview.mjs`、`portrait-qa.mjs`、`portrait-browser-check.mjs` 引入新依赖(如
  puppeteer/playwright)或改成 npm script;它们的零依赖/仅已有 jpeg-js/pngjs 实现与 Node ≥22 退出码 2
  约定是刻意保留的。不要改 `lib/data-quality.mjs` 的批内/库内校验差异(历史库内允许半角 `"`,新批次严格禁止)。
- 不要改 `public/<flagship>-mask.png` 的字节或让 `make-portraits.mjs` 覆盖它们:旗舰掩膜由
  `prepare-mask.mjs` 管,`portrait-qa.mjs` 会校验四个基线 SHA-256;需要重画时同步 `PORTRAIT_PLANES` 的 `v`。
- 不要把 4 位离线占位人物(winstanley / dezamy / jiangzhujun / liuhulan)替换成 AI 生脸、错人照片、雕像或来源不明的图;
  有网络后用 `fetch-portraits.mjs` 抓取并核实公版/自由许可原图,再重新生成并更新标注。
- 不要删掉 `portrait-qa.mjs` 的 high/medium 判定或用放宽阈值来让门禁变绿;当前实测 `PASS high=0 medium=0 low=67`
  (`strict91=false`),离线源分辨率限制已如实降级为 low/informational 披露,真实质量阈值未放宽,`strict91=true`
  仍待有网换源与身份核验。不要运行 `make-portraits.mjs` 时把 `--only` 结果当成正式清单;正式生成必须全量。
