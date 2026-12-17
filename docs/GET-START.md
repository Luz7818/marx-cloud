# 思想云 上手手册

> 用途:给要真的把它跑起来或改它的人。每一步给命令、给本机实测输出、给出错时怎么办。
> 阅读顺序:第 1 到第 4 节按顺序做即可;第 5 节是改内容,第 6 节是发布,第 7、8 节备查。
> 术语第一次出现都有一句"它在这里干什么",第 8 节汇总。规模数字以 [`AGENTS.md`](../AGENTS.md) 为准。

## 1. 你需要准备什么

| 项目 | 要求 | 怎么确认 |
|---|---|---|
| 操作系统 | Windows / Linux / macOS 均可(本机实测 Windows) | — |
| Node.js | 能跑 Vite 5 的任意版本;本机实测 v24.19.0,CI 用 20 | `node --version` |
| npm | 随 Node 分发;本机实测 11.17.0 | `npm --version` |
| 第三方依赖 | 运行时只要 `three`,构建期要 `vite`/`jpeg-js`/`pngjs` | `npm ls --depth=0` |
| 浏览器 | 必须有 WebGL(第 7 节说明没有它会怎样) | 桌面浏览器保持"使用硬件加速"开启;远程桌面与虚拟机里常被关掉 |
| 网络 | 只为 `npm install`;运行与构建都不联网 | — |
| 密钥 / 账号 | 无。没有后端、没有数据库、没有登录 | — |

不需要 GPU 独显也能起来,但软件渲染会被自动降到 14000 颗粒子,体验明显变差。
照片与党徽底图约 3.2 MiB 已经在仓库里,不跑 `tools/` 下的脚本就用不到它们。

## 2. 装好它

```bash
git clone https://github.com/Luz7818/marx-cloud.git
cd marx-cloud
npm install
```

依赖已就位时本机输出:

```
up to date in 416ms

3 packages are looking for funding
  run `npm fund` for details
```

npm 11 还会打一行 `allow-scripts` 警告(esbuild 的 postinstall),实测不影响构建,忽略即可。
CI 里用的是 `npm ci`(按 `package-lock.json` 精确装 61 个包),本地一般不需要。
国内网络慢:`npm install --registry=https://registry.npmmirror.com`。

## 3. 三条命令

都在仓库根目录执行。

### 3.1 `npm run dev` —— 改代码用这个

```bash
npm run dev
```

本机输出:

```
> marx-cloud@1.0.0 dev
> vite


  VITE v5.4.21  ready in 319 ms

  ➜  Local:   http://localhost:5173/
  ➜  Network: use --host to expose
```

打开 <http://localhost:5173/>。改 `src/` 下的文件刷新即生效。
端口被占用时 Vite 自己往后找,输出里会先有一行
`Port 5173 is in use, trying another one...`,然后给新端口(实测 5174)。
想让局域网里的手机也能访问,把脚本参数透传给 Vite:`npm run dev -- --host`
(注意:非 https 的局域网地址下"复制原文/分享"会失效,见第 7 节)。

### 3.2 `npm run build` —— 出静态产物

```bash
npm run build
```

本机输出(毫秒数与体积随数据变动):

```
> marx-cloud@1.0.0 build
> vite build

vite v5.4.21 building for production...
transforming...
✓ 27 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                     9.92 kB │ gzip:   3.48 kB
dist/assets/index-*.css            58.35 kB │ gzip:   9.83 kB
dist/assets/index-*.js          1,073.11 kB │ gzip: 485.45 kB
✓ built in 1.40s
```

体积行是构建器的字符数口径(中文注释与语录落盘成 UTF-8 后字节更多),磁盘与 gzip 实测见下:
JS 磁盘 1,565,612 字节 / `gzip -c` 484,168 字节,CSS 磁盘 58,356 / gzip 9,830,HTML 磁盘 10,976 /
gzip 3,425(构建输出 9.92 / 3.48 kB 同为字符口径)。复核命令见 `AGENTS.md`「当前状态」。

通过标准:退出码 0、`✓ built in`。单 chunk 超 900 kB 时会打印 `chunk size` 警告——当前 JS 构建打印
约 1,073.11 kB,警告必然出现,属已知设计(见 `AGENTS.md`),退出码 0 即通过。
产物在 `dist/`(已 gitignore,不要提交):一个 HTML、一个 CSS、一个 JS,外加 Vite 从
`public/` 原样拷过去的 4 张旗舰掩膜、87 张按需换装掩膜(83 真实 + 4 位离线字母图版占位)、91 张哈希命名侧栏头像
与两份说明文件。四张旗舰掩膜合计 1,056,817 字节,87 张按需掩膜 PNG 合计 7,433,429 字节(加
`CREDITS.md` 17,571 字节目录合计 7,451,000);91 张头像合计 606,556 字节;当前 `dist/` 全量
10,758,720 字节(约 10.26 MiB,`du -sb dist`;复核分项与命令统一见 `AGENTS.md`「当前状态」,文档改动后
`README.md` 与 `CREDITS.md` 字节会变)。JS/CSS 文件名里的 hash 由内容决定,内容不变则 hash 不变。

`dist/` 是 gitignore 的本地产物,提交前不需要清理它。构建本身不跑类型检查,
所以还要挨个过一遍语法(在仓库根执行,无输出即全部通过;当前 45 个文件:src 23 个 `.js` + tools 21 个 `.mjs` 含 lib 4 个 + vite.config.js):

```bash
files="$(find src tools -type f \( -name '*.js' -o -name '*.mjs' \) -print) vite.config.js"
printf '%s\n' $files | wc -l
for f in $files; do node --check "$f" || echo "FAIL $f"; done
```

### 3.3 `npm run preview` —— 验收产物

```bash
npm run preview
```

```
> marx-cloud@1.0.0 preview
> vite preview

  ➜  Local:   http://localhost:4173/
  ➜  Network: use --host to expose
```

它服务的是 `dist/` 而不是 `src/`,发布前用它确认一遍。改完代码只跑 `dev` 是不够的:
`dev` 不合并 chunk,也不拷 `public/`。

## 4. 怎么玩

### 4.1 开场

第一次打开是单页扉页(致敬《诗云》):中间是题签、三格刻线数据、一行引语,主按钮「进入星图」默认聚焦,
另有文本按钮「跳过」;按 `Esc` 等同跳过。点击进入或跳过后把 `introSeen: true` 写进本机偏好
(`marxcloud.prefs.v1`),之后刷新不再强制出现;观测台「关于」可随时重开(重开会先关闭观测台并暂停自动巡游,
退场定时器触发前立刻重开不会被旧定时器隐藏)。带 `#q=N` 深链进来不展示扉页且不标记已看;非法 hash 不跳过。
宽屏下左栏默认展开,窄屏(≤720)与触屏默认收起;开场打开时背景 inert 且其他全局快捷键被屏蔽。

### 4.2 输入一览(以代码实现为准)

| 输入 | 实现位置 | 效果 |
|---|---|---|
| 拖拽 / 单指滑动 | `src/core/scene.js` 的 `pointermove` | 转视角,每像素 0.005 弧度;俯仰被夹在 0.55–2.5 弧度之间 |
| 滚轮 | 同上 `wheel` | 以 `exp(deltaY × 0.0012)` 缩放,上下限是"刚好装下肖像"的 0.42–3.4 倍 |
| 双指捏合 | 同上,`pointers.size === 2` 分支 | 缩放,与滚轮同一套夹取范围 |
| `A` / `D` | `flyControls()` | 左右转向,1.5 弧度/秒 |
| `W` / `S` | `flyControls()` | 俯仰(升高 / 降低视角),1.1 弧度/秒 |
| `Q` / `E` | `flyControls()` | 拉近 / 推远,7 单位/秒 |
| `Shift` + 上面任一 | `state.shift` | 速度乘 2.2 |
| `P` | `src/core/scene.js` 的 `keydown` 分支 | 暂停 / 恢复自动巡游,相机停在原地;观测台底部 `[data-pause-state]` 同步显示「巡游:进行中/已暂停」 |
| `H` | `src/main.js` | 隐藏全部界面(逐元素记录并置 `[data-chrome]` inert,显示 1.6s `.chrome-peek`「按 H 显示界面」);再次按 H 或任一开层动作/画布点击先退出隐藏并恢复原 inert |
| `F` | 同上 | 全屏 / 退出全屏 |
| `Esc` | 同上单一分发器 | 按 overlay 栈逐层关闭最上层:帮助 / 开场(模态) → 观测台 → 语录卡 → 侧栏;每次只关一层;输入框内 Esc 先失焦 |
| `R` | 同上 | 每日一句(按日期确定性取一句);chrome-off 时先恢复界面 |
| `X` | 同上 | 随机漫游:随机飞往一位有肖像的思想家并读一句;徽章视图随机飞往分组并读一句 |
| `?`(Shift+/) | 同上 | 开 / 关观测指南;模态打开时只允许帮助自身 `?` 切换 |
| `←` / `→` | 同上 | 语录卡打开时,同人物上一条 / 下一条;空格/方向键在页签、分段控件内用于切换 |
| `/` | 同上 | 聚焦左栏当前页签搜索框(窄屏先升起抽屉,并关闭观测台);`Esc` 可退出输入框 |
| `Enter` | `src/ui/intro.js` / 搜索框等 | 只激活当前聚焦按钮或提交搜索;开场无全局 Enter 翻页;进入星图后无全局作用 |
| 悬停一颗星 | `main.js` 的 `pointermove` | 仅 `pointerType==='mouse'`:90ms 意图延迟后气泡显示人名 + 引文前 30 字 + 著作;已显示时换星即时更新、移出星点 80ms 宽限隐藏、指针离开画布/滚轮/按下立即隐藏;与点击同样本 `pickStar(x, y, 18, 2)` |
| 点一颗星 | `scene.onClick` → `pickStar(x,y,18,2)` | 展开该句的语录卡;与悬停同一参数、同一命中(只取 `drawRange` 可视粒子) |
| 点虚空 | 同上,拾取失败分支 | 若观测台「拾句」开,随机捞一句;点亮了某人物时只捞他/她的 |
| 左栏点人名 | `panel.js` | 点亮该人物;肖像视图下 91 位均有清单项与掩膜(4 位旗舰走固定槽,87 位按需掩膜含 4 位离线字母图版占位),按清单加载并替换最近槽后飞抵(请求期间行内显示「装入肖像…」与 `aria-busy`);失败行内「肖像加载失败」+ 一次性错误 Toast,15s 内不重复请求并保留单人星群;徽章视图按所属分组飞过去 |
| 左栏分组头 | `panel.js` | 四个分组默认收起(组头含组色徽点、组名、年代、人数·句数、一句话定位),点击展开用 `grid-template-rows` 过渡;rowIn 仅前 10 行 0/12…108ms(封顶 0.12s);搜索时 `.searching` 禁止重播;搜索命中或选中人物自动展开,清空搜索恢复搜索前展开集合 |
| 左栏「著作」页签 | `panel.js` | 全部出处按收录量降序,点一行展开该著作下的语录;底部 `.works-foot` 显示「显示前 120 / 共 1313 部」并有「加载更多」(每次 +120),筛选保留全局排名;空结果给统一 `.empty` 与清除按钮 |
| 左栏「寻句」页签 | `panel.js` | 全文检索正文/著作/人物名与别名;`.hunt-count` 显示「命中 N 句 · 显示前 M」(初始 100,可加载更多),命中词 `<mark>` 高亮,↑/↓ 选择、Enter 打开、Esc 清空;空结果给 `.empty` |
| 左栏 `▸` | 同上 | 展开该人全部语录,点一句即定位(点亮 + 展开卡片);目录高度用 grid 过渡;同一时间只保留一个打开目录 |
| 搜索框输完按 `Enter` | 同上 | 等同于点当前可见显示顺序里的第一个人(年代模式按生年排序) |
| 顶栏「思想家」 | 开关 `body.panel-open` | 开合左栏;桌面关闭后贴边书脊 `.panel-spine` 可重新展开,打开后焦点移入面板;移动端为底部抽屉带 44px 抓握行与 `.panel-close` |
| 顶栏「肖像 / 徽章」分段 | `main.js` | `role=radiogroup` 两段单选按钮(roving tabindex,←/→/Home/End 切换),在四向肖像与党徽两种星图间切换并写入 `prefs.view` |
| 顶栏「每日一句 / 随机漫游」 | `main.js` | 同 `R` / `X`;≤720 隐藏顶栏「随机漫游」,改由观测台 `.obs-random` 提供 |
| 顶栏「观测台」 | `openObservatory()` | 打开 body 直接子级非模态弹层:拾句 switch、画质三档(自动/高/低,radiogroup)、巡游速度滑杆 0.4–2.4、关于、观测指南(?),窄屏另有随机漫游;点击外部或 Esc 关闭,焦点回 `.obs-toggle` |
| 观测台「画质」 | `quality.js` | 自动按 22fps 阈值/2200ms 间隔逐级降粒子(只降不升);高=满粒子;低=只画前 40% 粒子并把光点放大 1.35 倍;`?lite` 锁低档且 radio 禁用;切换写入 `prefs.quality` |
| 观测台「速度」滑杆 | `scene.setSpeed()` | 自动巡游速度 0.4–2.4 倍,步长 0.2,`.sp-val` 显示当前值并写入 `prefs.speed`;≤1000 仍在观测台可达 |
| 观测台「拾句」switch | `#btn-void` | `role=switch aria-checked` 控制虚空拾句开关并写入 `prefs.voidFish` |
| 观测台「关于」 | 重开扉页 | 先关观测台再 `intro.reopen()` 并暂停自动巡游 |
| 观测台「观测指南(?)」/ `?` / 脚注 | `openHelp()` | 模态观测指南(两栏图例):背景 inert + 焦点陷阱 + 关闭归还;遮罩点击/关闭按钮/`?`/`Esc` 关闭;从观测台打开先关观测台 |
| 网址加 `#q=N` | `main.js` 解析 hash | 直达下标为 N 的那句(**从 0 起**,卡片编号为 `№ N+1`);打开/换句/关闭与地址栏双向同步,手动改 hash/前进后退切换且相同值去重;越界夹到最后一句并弹 `tone:'err'` Toast;非 `#q=` 忽略 |
| 网址加 `?lite` | `main.js` / `quality.js` | 粒子降到 9000 且锁定低画质档(visibleCount 3600),radio 禁用并提示 `?lite 已锁定低画质` |

**没有的键位**:切肖像、留影、收进拾遗都没有快捷键。切肖像是靠拖拽、自动巡游或左栏点人飞抵;
留影和收进拾遗是语录卡上的按钮。文档里不要凭印象补快捷键。快捷键忽略 `Ctrl/Meta/Alt` 与输入法组合;
输入框(左栏三种搜索、速度滑杆、可编辑节点)聚焦时,`WASDQE`/`P`/`H`/`F`/`R`/`X`/`/` 都不生效,不会挡住打字;
模态(帮助/开场)打开时屏蔽其他全局快捷键。


### 4.3 界面在做什么

- **每 90° 换人**:四块肖像平面互成直角。相机正对某块平面时权重才不为 0:视线与平面法线
  夹角小于 15.2° 时完全成形,超过 45.6° 就一点不剩,中间那段漫天星雾是有意的过渡
  (阈值 0.965 与 0.7 写在 `src/core/scene.js` 的 `smoothstep(0.7, 0.965, facing)`,复核:
  `grep -n "smoothstep(0.7" src/core/scene.js`)。
- **自动巡游**:进入星图后开始。每个像位停留 9 秒,再用 8 秒 easeInOutCubic 转到下一位,
  一整圈约 68 秒(速度 1 倍,可由观测台滑杆乘 0.4–2.4 倍)。任何拖拽或按键立即接管,停手 4 秒后恢复。
  系统开启 `prefers-reduced-motion: reduce` 时不自动巡游、不摇摄,飞抵默认 0.15s,换装瞬间到位。
- **底部字幕**:只有正对某位思想家时才出现,给出姓名、生卒与身份;徽章视图下给出组名与
  "X 位思想家 · Y 句经典"。桌面侧栏默认打开时字幕仍可见(仅 ≤720 抽屉升起或卡片打开时隐藏);
  `.cap-live` 读屏播报仅在字幕可见且无卡片/帮助/开场/chrome-off 时写入,其余时候清空。
- **两个视图**:肖像视图启动时四块平面对应马克思、恩格斯、列宁、卢森堡(按生卒年排序),
  点亮其他人物时按 `src/data/portraits.js` 的 87 张按需掩膜(含 4 位明确字母图版占位)替换最近槽,
  4 位旗舰掩膜字节不改;徽章视图把同一套权重交给四个分组 ——
  思想先驱 / 创始人 / 继承与发展 / 在中国,本组的星排成镰刀锤头加一颗五角星,
  其余三组被推到远处球壳上并压暗。
- **画质与速度**:画质三档在观测台:自动(22fps 阈值/2200ms 间隔逐级降到 20% 预算,只降不升)、
  高(满粒子)、低(40% 粒子并放大 1.35 倍);`?lite` 强制低档并锁定。粒子分档为桌面 34000 /
  触屏或窄屏 20000 / 软件渲染 14000 / `?lite` 9000。低档下隐藏粒子不参与拾取。
- **开场与偏好**:单页扉页的 `introSeen` 与画质/视图/拾句/速度/页签/排序共 7 项存本机
  `marxcloud.prefs.v1`;坏 JSON 或越界字段回默认,未知字段丢弃,隐私模式写失败静默降级;
  不持久化面板开合。清空 localStorage 后恢复首次访问体验。
- **留影**:语录卡上点「留影」,把当前画面连同这一句排成 1200×1500 的竖版 PNG 下载,
  文件名带人名与句号。
- **拾遗**:语录卡「收进拾遗」写入本机 localStorage(键 `marxcloud.favs.v1`,存整数下标),
  左栏顶部出现列表,可按人名排序导出、逐条移除、两步确认清空;启动读取时清洗越界/非整数/重复并回写。
  不跨设备、不上传。
- **失败与恢复**:启动拿不到 WebGL 或掩膜加载失败/超时,`#loading` 退场并在 body 直接子级显示
  `.boot-error` 图版(`role=alert`,含原因、「重试」「查看帮助」;错误页上帮助会提到错误页之上);
  启动 20s 看门狗兜底。图形上下文丢失时画面暂停并弹错误 Toast,恢复后重新 resize 并提示「画面已恢复」。
  空态/失败统一用 `.empty` 或错误 Toast(`#toast-alert`),不再静默失败。

## 5. 想改内容:五种常见改动

改完任何一项,都按第 9 节的命令验一遍。

### 5.1 加一句语录 / 改一句原文

编辑 [`src/data/quotes.js`](../src/data/quotes.js),它就是一个数组,一行一条:

```js
{ f: 'marx', w: '《资本论》第一卷', y: 1867, t: '劳动首先是人和自然之间的过程。' },
```

| 字段 | 含义 | 约束 |
|---|---|---|
| `f` | 人物 id | 必须是 `figures.js` 里已有的 `id`,写错不报错但侧栏找不到(见 `docs/ARCHITECTURE.md` 关键约定 1) |
| `w` | 出处 | 任意字符串,不限书名号。写 `题词`、`《平等报》` 都有先例 |
| `y` | 年份 | 整数;确实不详写 `null`(现有 491 条如此,复核:`grep -c "y: null" src/data/quotes.js`) |
| `t` | 原文 | 中文正文,逗号用半角 `,`;手工改 quotes.js 时库内历史文本允许半角 `"`,新批次经 merge 写入前严格校验且禁半角 `"` 与全角逗号 |

**只在数组末尾追加**。文件里的 `// ---------- 马克思 ----------` 与
`// ================= 第二辑:扩充 =================` 只是历史批次的注释,同一人散在多处不影响运行。
下标即编号:中间插入会让已分享的 `#q=N` 与别人本机的收藏整体错位。
加完核对下句数与最大下标:

```bash
node --input-type=module -e "const{quotes}=await import('./src/data/quotes.js');console.log(quotes.length,quotes.length-1)"
```

### 5.2 加一位思想家

编辑 [`src/data/figures.js`](../src/data/figures.js),在 `figures` 数组里加一项,九个字段都在被用:
`id`(英文小写,语录与掩膜文件名都靠它)、`name`、`en`、`years`(形如 `1818–1883`,连接号是 en dash)、
`region`、`role`、`group`、`color`(十六进制)、`blurb`(悬停时 title 里的那句话)。

- `group` 只能取 `pioneer` / `founders` / `inheritors` / `china` 四个 key 之一,写错会让启动失败进入错误页
  (原因见 `docs/ARCHITECTURE.md` 关键约定 1 与 `AGENTS.md` 已知坑)。
- 想让人名以外也能搜到,在文件末尾的 `ALIAS` 表里按 id 加别名数组(字号、原名、另一通译)。
- **要头像或换装掩膜,须在文件末尾的 `WIKI` 表里按 id 登记 enwiki 标题**,联网跑
  `node tools/fetch-portraits.mjs`(安全规则:原图宽高均 ≥400px、许可白名单
  `public-domain`/`cc0`/`cc-by`/`cc-by-sa`、身份元数据证据、记录 revisionId/原图 sha1/本地 SHA-256、
  临时文件原子写回、失败退出 1 不覆盖已有文件)→ `node tools/migrate-portrait-credits.mjs` →
  完整 `node tools/make-portraits.mjs` 生成并入库新资产。当前 91 位在 `portraits.js` 中全部有清单项
  (87 位真实来源 + 4 位离线字母图版占位);`verify-data.mjs` 要求肖像清单严格 91/91,新增人物若不补
  来源/占位会报缺项。本机已实测无外网,离线阶段不要运行 `fetch-portraits.mjs`,也不要伪造来源或放
  AI 生脸/错人照片/雕像;4 位离线人物(`winstanley`/`dezamy`/`jiangzhujun`/`liuhulan`)继续保留明确标注的离线字母图版占位,待有网替换。
- 至少要给他/她配一条语录,否则星点会指向数组第 0 句(见 `docs/ARCHITECTURE.md` 关键约定 1)。
- **不要给 `figures` 重排序**:粒子上存的是人物下标。

当前四组分布(复核:`node --input-type=module -e "const{quotes}=await import('./src/data/quotes.js');const{figures,groups}=await import('./src/data/figures.js');const c={};quotes.forEach(q=>c[q.f]=(c[q.f]||0)+1);for(const g of groups){const fs=figures.filter(f=>f.group===g.key);console.log(g.label,fs.length+'人',fs.reduce((a,f)=>a+(c[f.id]||0),0)+'句')}"`):
思想先驱 15 人 529 句、创始人 2 人 1137 句、继承与发展 39 人 1927 句、在中国 35 人 2304 句。

### 5.3 换一张肖像掩膜

掩膜是一张 500 px 宽的灰度图:越亮的地方聚的星越多,黑色即无星。四张在 `public/`,
尺寸分别是 500×434 / 500×629 / 500×611 / 500×594,复核:

```bash
node -e "for(const i of ['marx','engels','lenin','luxemburg']){const p=require('pngjs').PNG.sync.read(require('fs').readFileSync('public/'+i+'-mask.png'));console.log(i,p.width+'x'+p.height)}"
```

```bash
cp 新照片.jpg tools/marx-photo.jpg         # 替换输入素材(名字要与 CONFIGS 里的 photo 一致)
node tools/prepare-mask.mjs --only=marx --preview --debug
```

先带 `--preview` 跑:它只写 `tools/preview-marx.png`(掩膜上描红分割边界,gitignore 内),
**不动 `public/`**。核对轮廓与五官后,去掉 `--preview` 重跑才会覆盖 `public/marx-mask.png`。
裁剪框与几个标定旋钮写在 `tools/prepare-mask.mjs` 的 `CONFIGS` 里(`crop` 是归一化比例,
`face`/`faceR` 是保护面部不被当成背景的椭圆先验,`bgTol`/`gradTol` 控背景泛洪的松紧,
`detailGain` 提五官,`ped` 给剪影托底,`gamma` 控明暗反差)。

覆盖固定掩膜后必须同时改缓存串:`src/main.js` 的 `PORTRAIT_PLANES` 里把对应那条的 `v` 加 1,
否则浏览器与 Pages 的 CDN 会继续发旧图,看起来像"改了没生效"(当前旗舰 `v` 依次 8/4/4/4,
`portrait-qa.mjs` 会校验 4 张旗舰位图基线 SHA-256,本任务未改其字节)。87 张按需换装掩膜由
`tools/make-portraits.mjs` v2 管线生成(360×450 灰度,缓存版本当前统一 `v=5`),写在同时生成的
`src/data/portraits.js` 清单中;头像为 128×128 内容哈希命名 `avatars/<id>-<sha8>.jpg`,替换后
文件名随内容变化。正式生成必须不带 `--only` 完整跑;`--only=id,id` 只写
`.zcode/portrait-preview/<id>/`,不碰 `public/`、清单与 `CREDITS.md`;`--preview` 只写
`tools/preview-p-<id>.png`。改管线后连续完整生成两轮并比较 4 张旗舰掩膜、87 张按需掩膜、
91 张头像、清单与署名页的 SHA-256,两轮逐字节一致才算通过。随后跑
`node tools/test-image-pipeline.mjs`、`node tools/verify-data.mjs`、`node tools/portrait-qa.mjs`
(当前实测 `PASS high=0 medium=0 low=67`,`strict91=false`:A4/A5 failed=0/87;low 为离线源分辨率限制/来源证据与诊断提示,如实降级 low/informational 披露)
与 `node tools/portrait-browser-check.mjs`。

### 5.4 重算徽章点位

[`src/data/emblem.js`](../src/data/emblem.js) 是生成物,勿手改。它是 3400 个归一化坐标
(复核:`AGENTS.md`「数据规模」),着色时按分组顺序循环取用,粒子比点多时同一点位会被复用。

```bash
node tools/make-emblem.mjs            # 默认 3400 点
node tools/make-emblem.mjs --n=5000   # 改点数
```

它会写两个文件:`tools/preview-emblem.png`(gitignore 内的核对图)与
**`src/data/emblem.js`(入库文件,直接覆盖)**。底图是 `tools/emblem-ref.png`(1280×1280,CC0)。
脚本用了未播种的随机数,所以每次跑出来的点位都不一样 —— 没有换底图就别重跑,
否则 `git diff` 会出现一堆无意义的改动。粒子总数(34000,分档见 `AGENTS.md`「当前状态」)与这里无关,不用同步改。

### 5.5 重画 README 横幅

```bash
node tools/make-banner.mjs     # 读 public/marx-mask.png,覆盖 docs/banner.svg
```

同样带随机数,换掩膜之后才需要重跑。

## 6. 发布

### 6.1 GitHub Pages(当前在线入口)

[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) 在 **push 到 `main`**
或手动触发时做这些事:

1. `actions/checkout@v4` 取代码;
2. `actions/setup-node@v4` 装 node 20 并缓存 npm;
3. `npm ci` → `npm run verify` → `node tools/test-image-pipeline.mjs` → `node tools/test-logic.mjs` → `npm run build`;
4. `actions/configure-pages@v5` + `actions/upload-pages-artifact@v3` 上传 `dist`;
5. 另一个 job 调 `actions/deploy-pages@v4` 发布,权限是 `pages: write`。

`node tools/smoke-preview.mjs` 与 `node tools/portrait-browser-check.mjs` 需要 Node ≥22 与本机
Chrome/Edge,CI(node 20)不跑,只在本地或验收时执行;`node tools/portrait-qa.mjs` 也在本地验收运行
(CI 仍只跑 verify、test-image-pipeline、test-logic、build 四条)。

也就是说:**推 `main` 即上线,不需要手工步骤**,`dist/` 不入库也没关系(CI 自己构建)。
两个前提无法从本地复核,出问题先查它们:仓库的 Pages 来源必须设为 GitHub Actions
(GitHub 网页设置,不在仓库里);工作流是否跑绿要看 Actions 页面(本机没有 `gh`,
所以 `AGENTS.md` 里没写"CI 通过")。

改了 `public/` 下的掩膜却忘记 bump `?v=`,Pages 会继续发旧图 —— 这是最容易踩的一条。

### 6.2 `vercel.json`

仓库里还有一份 `vercel.json`(`npm ci` / `npm run build` / 输出 `dist`),它**不被 Pages 工作流读取**,
是给接入 Vercel 时用的参数。只要发布走 Pages,就不用动它。

## 7. 常见故障

| 现象 / 报错原文 | 原因 | 怎么办 |
|---|---|---|
| 显示「星图未能点亮」`.boot-error` 错误页,含「重试 / 查看帮助」 | WebGL 上下文拿不到(`THREE.WebGLRenderer` 抛错)或启动抛错;没有替代渲染兜底 | 读错误说明;换浏览器或开硬件加速;点「重试」重载;虚拟机/远程桌面里常被禁用。`detectSoftwareGL()` 只降粒子数,不解决"完全没有 GL" |
| `启动时发生错误:掩膜图加载失败(1/4): ./marx-mask.png?v=8` 或「掩膜图加载超时」 | 四张启动固定掩膜之一缺失、被拦截或超过 12s 超时;或 `PORTRAIT_PLANES` 的 id 与文件名不一致 | 文件名规律是 `<id>-mask.png`;改 id 要两处一起改。检查网络/DevTools 拦截;`loadImage` 默认 15s 超时,启动显式传 12s。错误页上点「查看帮助」可见且可 Esc/关闭返回;解除后「重试」或重载恢复 |
| `启动时发生错误:Cannot read properties of undefined (reading '0')` | 刚改过 `figures.js`,某人 `group` 写了 `groups` 里没有的值 | 改成四个 key 之一;机制见 `AGENTS.md` 已知坑与 `docs/ARCHITECTURE.md` 关键约定 1 |
| 启动超过 20 秒仍未出首帧,出现「启动超时」错误页 | 启动看门狗(20s)触发;或掩膜/首帧异常慢 | 查控制台与掩膜请求;看门狗是 `bootState` 幂等兜底,迟到成功不会覆盖错误页;修好后重载 |
| 图形上下文丢失:「图形上下文已丢失,画面已暂停;可刷新页面或稍候自动恢复」,随后「画面已恢复」 | GPU 驱动重置/切换导致 `webglcontextlost`;渲染暂停 | 等待 `webglcontextrestored` 自动恢复;若驱动不恢复则刷新页面。`__dbg.scene.isContextLost()` 可查 |
| 按需肖像失败:人物行内出现「肖像加载失败」+ 一次性错误 Toast「星尘肖像加载失败,已保留单人星群」 | 该人物换装掩膜请求失败/被拦截;15s 冷却内不会重复请求也不再弹 Toast | 检查 `public/portraits/` 与 `portraits.js` 的 `v`;15s 后再点或刷新重试。91 位均有掩膜(87 张按需含 4 位离线字母图版占位 + 4 张旗舰);缺头像或头像加载失败时 UI 仍回退姓氏徽记 |
| 页面停在加载页或启动崩溃(旧版坏 localStorage 症状) | 已修复:`marxcloud.favs.v1` / `marxcloud.prefs.v1` 读取都做容器/类型/范围校验与清洗回写 | 若仍复现,检查是否注入了畸形值或存储被禁用;启动应能回默认并继续;测试见 `node tools/test-logic.mjs` 与 smoke 场景 5 |
| 地址栏 `#q=999999` 提示「编号超出范围,已打开最后一句」 | `#q=N` 越界(N ≥ 5897 或负数)按设计夹到最后一句并弹 `tone:'err'` Toast(`#toast-alert`) | 正常反馈;用合法下标 `0..5896`。非 `#q=<数字>` 的 hash 被忽略,空 hash 关闭卡片 |
| 左栏搜不到某个人 | 他的语录 `f` 写错 id,或 `group` 拼错导致整条不渲染 | 跑 `npm run verify`;应输出 `0` 个错误 |
| 重画掩膜后肖像没变化 | `?v=` 没变,拿的是缓存 | 固定掩膜改 `src/main.js` 的 `PORTRAIT_PLANES[].v`;按需掩膜更新 `src/data/portraits.js` 清单里的 `v`,再构建 |
| 点星没反应 / 徽章视图下点不中 / 点中了隐藏粒子 | 改过着色器或 `pickStar()` 却没同步另一份实现;或绕过 `drawRange` 上限 | CPU 拾取是着色器公式的第二份实现,`pickStar` 只遍历 `drawRange.count` 可视上限并统一 `(18,2)`,见 `AGENTS.md` 已知坑 |
| 点「复制原文」「分享」毫无反应,控制台有 TypeError | `navigator.clipboard` 只在 https 或 localhost 下存在 | 用 `http://localhost:5173/` 或线上 https 地址;失败会弹错误 Toast;手动复制原文文本 |
| 转 90° 不散开 / 聚不成像 | 相机在过渡带外或画质档被锁在低档,粒子太少 | 在观测台切画质;`?lite` 会锁低档(visibleCount 3600)且 radio 禁用 |
| 越看越糊,掉到很低帧率回不来 | 帧率自适应只降不升(阈值 22 fps,2200ms 间隔,阶梯到 20%) | 在观测台手动切「高」或刷新 |
| 手机上没有左栏 | 触屏与窄屏默认收起,底部提示条也隐藏 | 点顶栏「思想家」,面板从底部升起(有抓握行与关闭按钮);`/` 也会先升起抽屉 |
| 手机上想随机漫游找不到按钮 | ≤720 顶栏隐藏 `#btn-random` | 打开观测台,用里面的「随机飞往一位思想家」 |
| `node tools/smoke-preview.mjs` 直接退出 2 | Node < 22 缺内置 fetch/WebSocket,或找不到本机 Chrome/Edge,或没先 `npm run build` | 升级 Node ≥22、安装 Chrome/Edge 或设 `CHROME_PATH`,先 `npm run build`;CI(node 20)不跑它 |
| `Port 5173 is in use, trying another one...` | 端口被占 | 正常提示,用输出里给的新端口 |
| `sh: vite: not found` 或 `npm run build` 报 ENOENT | 没装依赖 | `npm install`(或 `npm ci`) |
| 构建出现 `Some chunks are larger than 900 kB` | 数据涨了,超过 `vite.config.js` 里刻意抬到 900 的阈值 | 想消警告要么减数据,要么显式改 `build.rollupOptions`;别顺手把 900 调小 |
| `git status` 里出现 `dist/` 或 `tools/preview-*.png` | 不会发生:两者都在 `.gitignore` 里 | 若被强行 add 过,检查 `.gitignore` 是否被改 |

## 8. 术语小词典

| 词 | 在这份文档里指什么 |
|---|---|
| WebGL | 浏览器里直接驱动 GPU 画图形的接口。本项目所有画面都由它绘制,拿不到上下文就没有画面 |
| 软件渲染 | 没有 GPU 时用 CPU 假装 WebGL(如 SwiftShader、llvmpipe)。本项目检测到就少画一半粒子 |
| three.js / `THREE` | 封装 WebGL 的绘图库,本项目的运行时依赖只有它 |
| 点云 / 粒子 | 一堆各自有坐标和颜色的点,不加连线。这里每颗星就是一个粒子,数量 9000–34000(分档 9000/14000/20000/34000,见 `src/main.js` 的 `const COUNT`);`?lite` 9000 锁低档 visibleCount 3600 |
| 掩膜(mask) | 一张灰度图,亮度决定该处聚多少星。肖像不是模型,是从照片生成的掩膜采样出来的密度图;启动四张旗舰并行预加载后按固定顺序采样,单张加载有超时;87 张按需掩膜(360×450)含 4 位离线字母图版占位 |
| 离线字母图版占位 | 4 位离线占位人物 `winstanley`/`dezamy`/`jiangzhujun` 与 `liuhulan`(原站姿雕像来源违反禁止雕像规则已移除)由程序确定性生成的首字母徽章头像与掩膜(首字母 W/D/J/L),非历史肖像、不是 AI 生脸、不冒充他人;清单 credit、credits.json 与 CREDITS.md 均明确标注,待有网换可核实公版原图 |
| 画质状态机 | `src/core/quality.js` 的纯状态机:自动/高/低三档与 `?lite` 锁定,统一给出 `visibleCount` / `sizeMult` 驱动 `drawRange`、`uSize` 与拾取上限 |
| 偏好 / 拾遗键 | localStorage 的两个键:`marxcloud.prefs.v1`(7 项界面偏好)与 `marxcloud.favs.v1`(收藏语录下标);坏数据启动时自动清洗或回默认 |
| 浏览器冒烟 | `node tools/smoke-preview.mjs`:零依赖 CDP 驱动 headless Chrome,服务 `dist/` 跑 12 个场景并把截图写到 `.zcode/acceptance/`(gitignore);需 Node ≥22,CI 不跑 |
| 亮度 / 灰度 | 取掩膜的红色通道除以 255 当密度用(掩膜是灰度图,三个通道相同) |
| CDF 逆变换采样 | 先按亮度累加成"越亮占的区间越长"的表,再随机取一个落点。作用是亮处星密、暗处星疏 |
| 平面法线 | 一块肖像平面正 facing 的方向。四块平面法线互成 90°,相机朝向与它的夹角决定这平面成形多少 |
| 顶点着色器 / GLSL | 跑在 GPU 上、每颗粒子执行一次的程序。粒子的位置、大小、颜色都在里面算 |
| uniform / attribute | 传给着色器的两种变量:uniform 是每帧一个全局值(如相机权重),attribute 是每颗粒子各一份(如它的四块平面坐标) |
| 加色混合 | 两个光点重叠时亮度相加。好处是星有辉光,坏处是粒子太多会把肖像的暗部眼窝糊白,所以粒子数不能随便加 |
| 拾取(picking) | 把鼠标位置换算成"点中了哪颗粒子"。本项目在 CPU 上重算一遍着色器的位置公式再找最近邻 |
| 透视相机 | 近大远小的相机模型,本项目用的是 fov 50 的 `PerspectiveCamera`。肖像大小随距离变化就是它的效果 |
| 正交相机 | 无视距离、平行投影的相机,画出来像工程图。**本项目没有用它**,代码里只有透视相机 |
| `requestAnimationFrame`(rAF) | 浏览器逐帧回调。后台标签页或抓屏时会被节流,所以本项目另有一条 300 ms 的兜底驱动 |
| 深链 | 带 `#q=N` 的网址,别人打开就直接展开第 N+1 句。`N` 是 `quotes` 数组下标,从 0 起 |
| 缓存串 | URL 后面那段 `?v=8`。数字本身没含义,改它纯粹为了让浏览器与 CDN 重新拉图;4 张旗舰掩膜 `v` 为 8/4/4/4(从 `PORTRAIT_PLANES` 取值),87 张按需掩膜统一 `v=5`(从 `portraits.js` 取值),头像用内容哈希文件名绕过缓存 |
| localStorage | 浏览器自带的本机键值存储,收藏写在这里,不上传、不跨设备 |
| chunk | 构建后合并出的 JS 文件。本项目只有一个,包含 three.js 与全部数据 |
| gzip | 服务器传输时压缩后的体积,比磁盘上的文件大小更接近用户实际下载量 |

## 9. 改完之后跑什么

```bash
npm run verify
node tools/test-image-pipeline.mjs
node tools/test-logic.mjs
node tools/portrait-qa.mjs
files="$(find src tools -type f \( -name '*.js' -o -name '*.mjs' \) -print) vite.config.js"; printf '%s\n' $files | wc -l; for f in $files; do node --check "$f" || echo "FAIL $f"; done
npm run build
node tools/portrait-browser-check.mjs   # 可选本地肖像遍历验收:Node >= 22 + 本机 Chrome/Edge
node tools/selfcheck.mjs --all
node tools/coverage.mjs
node tools/merge.mjs --dry
node tools/smoke-preview.mjs   # 可选本地浏览器冒烟:Node >= 22 + 本机 Chrome/Edge,CI 不跑
```

通过标准:`verify`、图像管线回归(18 项)、逻辑回归(当前「逻辑回归测试通过: 46 项」)退出码 0;
`portrait-qa` 当前实测 `PASS high=0 medium=0 low=67`(退出码 0;`strict91=false`;A4/A5 failed=0/87;
`sourceBelowMin=30/83`),真实质量项已修复;67 条 low 为 36 条离线源分辨率限制(30 位掩膜+6 位头像,
离线源限制未换源,已降级 low/informational)、18 条 gate-report needsManualFrame、5 条掩膜高频 0.28-0.30、
2 条人工 low 头像、2 条人工 low 掩膜与 4 条占位说明;报告在 `.zcode/portrait-audit/final/qa-report.md`
并逐项披露相对方案的校准偏离(并明确门禁与方案不等价);语法检查 `45` 个文件一条 `FAIL` 都不打;`build` 退出码 0 且输出 `27 modules transformed`
(该数字跟源码模块数绑定,以实跑输出为准);`portrait-browser-check` 实测 `avatarsLoaded=91/91`、
`masksOk=91/91`、`failures=0`、`pass=true`(17 张截图在 `.zcode/acceptance/`);`selfcheck --all`
库内+批次问题 0 个;`coverage` 当前库 5897 与增量 0;`merge --dry` 可追加 0;`smoke-preview` 12 场景
全 PASS(无环境时退出 2 并说明)。
动效令牌哨兵、U+FF0C 全仓 grep、文档检查与改动后验证表见 [docs/TESTING.md](TESTING.md);
之后 `npm run preview`,把改过的东西在浏览器里实际操作一遍;自动回归不能替代视觉与人工验收。
每条命令各自拦什么、哪些文件是生成物,写在仓库根的 [`AGENTS.md`](../AGENTS.md)。
