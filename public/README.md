# public/ —— 运行时拉取的肖像掩膜与头像

> 用途:说明这些图片是谁生成的、运行时怎么被取到、动它们要连带改什么。

本目录根下是四张**旗舰亮度掩膜**:马克思、恩格斯、列宁、卢森堡各一张,越亮的地方聚的星越多,
纯黑处没有星。肖像不是 3D 模型也不是贴图,而是从这些灰度图采样出来的点云密度图 —— 五官、胡须、
明暗全部来自本人照片,由 `tools/prepare-mask.mjs` 生成(本任务未改这 4 张的字节),跑法与风险见仓库根的
`tools/README.md`(本目录会被原样拷进 `dist/`,所以这里一律写成路径而不是链接:
链接在 `dist/` 与作为子页面的副本里都会断)。

另外两个子目录:`avatars/`(91 张侧栏小头像,内容哈希命名 `<id>-<sha8>.jpg`,由
`tools/make-portraits.mjs` 的 v2 管线生成,清单在 `src/data/portraits.js`)与 `portraits/`
(87 张按需人物星尘掩膜,360×450 灰度,点亮某位人物时运行时按清单里的 `portraits/<id>.png`
按需加载换装;同目录 `CREDITS.md` 记录来源与许可;固定四位走根下的 `*-mask.png`)。合计
91 张头像 + 91 张掩膜(87 张按需 + 4 张旗舰) + 91 条 credit(87 位真实来源 + 4 位离线字母图版占位)。

Vite 会把本目录整份原样拷进 `dist/` 根下:不打包、不改名、不加 hash(头像文件名里的哈希是生成器
写进名字的)。所以运行时请求的 URL 就是清单里记录的文件名,掩膜的缓存控制手段是查询串里的 `?v=`,
头像则靠内容哈希文件名绕过缓存。

## 子目录

- `avatars/` —— 91 张侧栏小头像(128×128 JPEG q88,按 `avatars/<id>-<sha8>.jpg` 哈希命名,
  `tools/make-portraits.mjs` 生成);清单在 `../src/data/portraits.js`,按 `figures[].id` 查找。
  当前 91 位全部有头像;UI 仍保留兜底:没有头像或 `<img>` 加载失败时回退姓氏徽记。
- `portraits/` —— 87 张按需人物星尘掩膜(PNG,360×450 灰度,4:5 归一化)+ `CREDITS.md` 来源署名。
  点亮某位人物时,运行时按清单里的 `portraits/<id>.png?v=5` 按需加载并换装;固定四位(马恩列卢)
  不用它,他们走根下的 `*-mask.png`。
- 4 位离线占位 `winstanley` / `dezamy` / `jiangzhujun` / `liuhulan` 的 `avatars/*.jpg` 与 `portraits/*.png`
  是确定性生成的**离线字母图版占位**(首字母 W / D / J / L,非历史肖像,不是 AI 生脸,不冒充他人;
  `liuhulan` 原来源为站姿雕像,违反禁止雕像硬规则,已移除雕像输出);
  清单 `credit`、`../assets/portrait-src/credits.json` 与 `portraits/CREDITS.md` 均明确标注
  「离线字母图版占位(非历史肖像;待有网络可替换为可核实公版原图)」。

## 文件清单

| 文件 | 对应人物 | 尺寸 | 字节数 |
|---|---|---|---|
| `marx-mask.png` | 卡尔·马克思 | 500×434 | 166,766 |
| `engels-mask.png` | 弗里德里希·恩格斯 | 500×629 | 288,717 |
| `lenin-mask.png` | 弗拉基米尔·列宁 | 500×611 | 319,971 |
| `luxemburg-mask.png` | 罗莎·卢森堡 | 500×594 | 281,363 |
| `avatars/` 91 张 | 91 位人物(87 真实来源 + 4 离线字母图版占位) | 128×128 | 合计 606,556 |
| `portraits/` 87 张 | 87 位按需换装人物(83 真实来源 + 4 离线占位) | 360×450 | 合计 7,433,429 |
| `portraits/CREDITS.md` | 肖像来源与许可署名 | — | 17,571 |
| `README.md` | 本文件 | — | — |

四张旗舰掩膜合计 1,056,817 字节(复核:`node -e "const fs=require('fs');let t=0;for(const f of fs.readdirSync('public'))if(f.endsWith('.png'))t+=fs.statSync('public/'+f).size;console.log(t)"`)。
宽统一是 500,高由各自照片的裁剪比例决定,所以四块肖像平面的**宽度不同**
(`main.js` 里按 `PORTRAIT_H × aspect` 换算,相机取景取四者的最大值)。
`avatars/` 与 `portraits/` 字节数包含 4 位离线占位产物;复核:
`node -e "const fs=require('fs');for(const d of ['public/avatars','public/portraits']){const f=fs.readdirSync(d).filter(n=>/\.(jpg|png)$/i.test(n));console.log(d,f.length,f.reduce((a,n)=>a+fs.statSync(d+'/'+n).size,0))}"`。

## 谁在用

- `src/core/mask.js`(说明见仓库根 `src/README.md`):`samplePortraits(urls, count)` 把每张图按亮度
  累加成 CDF,再随机反查像素取 `count` 个点。取的是红色通道 / 255 当密度(图是灰度,三通道相同)。
- `src/main.js`(说明见仓库根 `src/README.md`):四张固定平面拼
  `${import.meta.env.BASE_URL}${p.id}-mask.png?v=${p.v}`,构建期 `BASE_URL` 是 `./`,
  所以线上实际请求示例是 `./marx-mask.png?v=8`。87 张按需肖像则读取
  `src/data/portraits.js` 的 `ava`、`mask` 与 `v`:`ava` 直接使用哈希文件名,`mask` 拼接 `?v=5`。
- 四张启动固定掩膜中任一加载失败都会让 `boot()` 拒绝,整个页面停在错误页
  "启动时发生错误:掩膜图加载失败(1/4): …";按需掩膜失败由 `ensurePortrait()` 捕获并返回结构化状态
  (`failed-fresh` / `failed-cached` 等),页面继续运行并保留单人星群。
- `src/ui/avatar.js` 用清单里的 `ava` 显示头像;若清单缺项(当前 91 位无缺项)或加载失败,
  仍回退姓氏徽记,UI 兜底逻辑不变。

## 三条必须一起动的规矩

1. **路径必须与对应清单一致**。四张启动固定掩膜用 `<id>-mask.png`,且 `id` 出现在
   `src/main.js` 的 `PORTRAIT_PLANES` 中;87 张按需掩膜用 `portraits/<id>.png`,头像用
   `avatars/<id>-<sha8>.jpg` 且 `<sha8>` 必须等于文件内容 SHA-256 的前 8 位,全部登记在
   `src/data/portraits.js`。文件、人物 id 与清单任一不一致都会请求 404 或让 `verify-data` 报错。
2. **重画或替换掩膜后必须把对应的 `v` 加 1**。`?v=` 没有任何语义,只是缓存串:
   不加它,Pages 的 CDN 与浏览器会继续发旧图,现象是"改了掩膜但肖像没变"。
   当前四个固定平面 `v` 依次是 8 / 4 / 4 / 4(在仓库根复核:`grep -n "v: [0-9]" src/main.js`);
   87 张按需掩膜的 `v` 当前统一为 5(在 `src/data/portraits.js` 中,含 4 位离线占位);
   头像做了内容哈希命名,替换头像后文件名会随内容变化,无需手动改版本串。
3. **不要手改像素**。它们是脚本产物:换 `tools/<id>-photo.jpg` 或调 `prepare-mask.mjs` 的 `CONFIGS`
   重画旗舰掩膜;换 `assets/portrait-src/` 的来源或 `tools/portrait-overrides.mjs` 的几何覆盖后
   完整重跑 `tools/make-portraits.mjs`。手工在图像编辑器里涂抹能应急,但下一次重跑就被覆盖。
   4 张旗舰掩膜字节不在 `make-portraits.mjs` 的写范围内,改它们只能走 `prepare-mask.mjs`。

## 和谁打交道

- **上游**:四张固定掩膜来自 `tools/*-photo.jpg` + `tools/prepare-mask.mjs`;按需掩膜、91 张头像、
  署名与清单来自 `assets/portrait-src/`(87 张本地缓存原片 + credits.json 91 条记录 = 87 条真实来源 +
  4 条离线占位;旧 `liuhulan.jpg` 雕像原片已移至 rollback 备份;4 张旗舰生成改用 `tools/<id>-photo.jpg`)+
  `tools/make-portraits.mjs`(v2 管线 `tools/lib/portrait-v2.mjs` + `tools/portrait-overrides.mjs`),
  后者同时写 `src/data/portraits.js` 与 `.zcode/portrait-audit/build-report.json|gate-report.json`。
  4 位离线占位由 `buildLetterPlate` 确定性生成。
- **下游**:`npm run build` 把它们原样拷进 `dist/`,随 GitHub Pages 一起发布;
  运行时由 `src/core/mask.js` 通过 `<img>` 读取(需要浏览器把图解码到 canvas 里取像素)。
- **改了这里之后要跑**:改固定平面的 `../src/main.js` 缓存版本或按需掩膜清单的 `v` →
  `node tools/verify-data.mjs` → `node tools/test-image-pipeline.mjs` → `npm run build` →
  `node tools/portrait-qa.mjs` → `node tools/portrait-browser-check.mjs`,在四个固定方向与
  按需换装人物(含 4 位占位)中核对轮廓和五官;图像管线有自动行为回归与静态质检,
  最终视觉效果仍需浏览器验收。`portrait-qa.mjs` 已补齐 A4/A5 独立几何、gate-report、源像素下限与
  人工复检记录校验,当前实测 `PASS high=0 medium=0 low=67`(A4/A5 failed=0/87;`sourceBelowMin=30/83`;
  67 条 low 为离线源分辨率限制/来源证据与诊断提示,离线源限制未换源如实降级 low/informational;`strict91=false`),
  详见 `.zcode/portrait-audit/final/qa-report.md` 与 `tools/README.md`。

## 别动

- 不要往本目录随手放文件:这里的**任何东西都会被公开发布**,包括这份 `README.md`
  —— 它会出现在 `https://<站点>/README.md`。放隐私内容或大文件前先想清楚。
- 不要把固定掩膜改名成 `mask-marx.png` 之类:启动 URL 是按 `<id>-mask.png` 拼出来的;
  按需掩膜改名或头像改名则必须同步生成清单。不要手改 4 张旗舰掩膜字节。
- 不要删掉固定掩膜指望"少一位思想家":四向 90° 的结构写死在着色器里,启动缺图等于整页加载失败;
  按需掩膜缺图不会终止页面,但对应人物无法完成换装且 `verify-data`/`portrait-qa` 会报错。
- 不要把 4 位离线字母图版占位当成历史肖像传播,也不要换成 AI 生脸、雕像或错人照片;有网络后用
  `tools/fetch-portraits.mjs` 抓取可核实公版原图再重新生成。
