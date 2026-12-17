<div align="center">

<img src="docs/banner.svg" alt="思想云 · Marx Cloud" width="100%">

# 思想云 · Marx Cloud

**一张可漫游的马克思主义经典星图**

万点星辰,随视角流转,汇成思想的肖像 —— 每颗星,都是一句经典。

[![在线演示](https://img.shields.io/badge/%F0%9F%8C%90%20%E5%9C%A8%E7%BA%BF%E6%BC%94%E7%A4%BA-GitHub%20Pages-8a2be2?style=flat-square)](https://luz7818.github.io/marx-cloud/)

[![License](https://img.shields.io/badge/License-MIT-green?style=flat-square)](LICENSE)

</div>

> 用途:第一次打开这个仓库的人。看完知道它是什么、怎么跑起来、怎么玩、哪里不行。

5897 句经典著作里的原文,每一句是天上的一颗星,分属 91 位思想家 —— 从莫尔、康帕内拉到
马克思、恩格斯、列宁、卢森堡,再到李大钊、方志敏、雷锋。拖着星云绕着竖轴转,每转过 90°
这些星就聚拢成一位思想家的肖像 —— 马克思、恩格斯、列宁、卢森堡,轮廓与明暗直接从本人照片
还原,不是描出来的剪影;点亮任何一位,星云还会换装成他/她的星尘肖像。视觉方向是「星图典籍 ·
Atlas Codex」:墨色图版、纸白刻线、少量朱砂印记,让色彩只属于星尘与肖像。
同一份构建产物也被收录进个人站 `luzzz.me` 的 `/marx-cloud/` 子页面(拷贝本仓库 `dist/`,改动仍在本仓库提交,见 `docs/ARCHITECTURE.md`)。

**规模**:5897 句语录 · 91 位思想家 · 4 组徽章 · 1313 部著作 · 桌面端 34000 颗粒子 · 91 条肖像清单/91 张哈希命名头像/91 张掩膜(87 按需 + 4 旗舰)/91 条 credit(87 真实 + 4 离线字母图版占位,非历史肖像,待有网替换)（复核:`AGENTS.md`「当前状态」表）
**体积**:JS 磁盘 1,565,612 字节 / `gzip -c` 484,168 字节(构建打印 `1,073.11 kB` / `gzip: 485.45 kB` 为字符数口径);`dist/` 全量 10,758,720 字节(约 10.26 MiB,`du -sb dist`),其中 87 张按需掩膜 PNG 共 7,433,429 字节(含 4 位占位;4 张旗舰 1,056,817 字节),91 张头像共 606,556 字节。

## 30 秒跑通

```bash
git clone https://github.com/Luz7818/marx-cloud.git
cd marx-cloud
npm install
npm run dev
```

看到 `VITE v5.4.21  ready in 319 ms`(毫秒数随机器变)与 `➜  Local:   http://localhost:5173/`
就说明起来了,浏览器打开它即可(需要 WebGL)。国内网络装依赖慢时改用
`npm install --registry=https://registry.npmmirror.com`。
完整步骤、故障表与改内容的做法见 [上手手册](docs/GET-START.md)。

## 怎么玩

| 输入 | 效果 |
| :--- | :--- |
| 首次打开 | 单页扉页(致敬《诗云》):「进入星图」或「跳过」进图;看过后记住 `introSeen`,观测台「关于」可重开并暂停巡游;带 `#q=N` 深链不展示扉页且不标记已看 |
| 拖拽(或单指滑动) | 绕竖轴转视角,每转过 90° 聚合出下一位思想家,底部字幕跟着换人 |
| 滚轮 / 双指捏合 | 推近拉远,可以转到平面内部 |
| `A` / `D` | 左右转向;`W` / `S` 升降俯仰;`Q` / `E` 拉近推远;按住 `Shift` 加速约 2.2 倍 |
| `P` | 暂停 / 恢复自动巡游(观测台底部显示「巡游:进行中/已暂停」) |
| 悬停一颗星 | 约 90ms 意图延迟后气泡给出思想家与引文前 30 字及著作(触屏不触发;已显示时换星即时更新,离开星点 80ms 宽限隐藏,指针离开画布/滚轮/按下立即隐藏) |
| 点一颗星 | 展开语录卡:原文、著作、年份、编号;可上一条/下一条、人物全集、收进拾遗、留影、复制原文、分享 |
| 点虚空 | 随机捞起一句(观测台「拾句」开关可关;点亮某人后只捞他/她的) |
| 左栏点人名 | 点亮并飞抵;91 位均有清单项与掩膜(4 位旗舰走固定槽,87 位按需装入最近四槽之一,含 4 位明确字母图版占位);徽章视图按所属分组飞过去 |
| 左栏分组头 | 四个分组默认收起;展开行错峰仅前 10 行(0/12…108ms 封顶 0.12s),高度平滑展开;搜索命中或选中人物自动展开 |
| 左栏「著作」/「寻句」 | 著作按收录量降序、显示「显示前 120 / 共 1313 部」并可加载更多;寻句显示真实总命中数与前 100 条并可加载更多;0 命中给统一 `.empty` 空态 |
| 左栏 `▸` | 展开该思想家的全部语录清单,点一句直接定位;拾遗支持逐条移除、两步清空确认、按人名排序导出 |
| 顶栏「思想家」 | 开合左侧星表目录;桌面关闭后可由贴边书脊 `.panel-spine` 重新展开 |
| 顶栏「肖像 / 徽章」分段 | 在四向肖像与党徽(镰刀锤头)两种星图之间切换(radiogroup,支持 ←/→) |
| 顶栏「观测台」 | 非模态弹层:拾句开关、画质三档(自动/高/低)、巡游速度 0.4–2.4 倍、关于、观测指南(?)与窄屏随机漫游;`?lite` 锁定低档 |
| 顶栏「每日一句 / 随机漫游」 | 按日期确定性取一句 / 随机飞往一位思想家并读一句(快捷键 `R` / `X`) |
| 观测指南 | 由观测台、顶栏「?」或脚注「快捷键 ?」打开;点遮罩/关闭按钮/`?`/`Esc` 关闭 |
| `H` / `F` | 隐藏全部界面(截图用,按 H 或任何开层动作恢复) / 全屏 |
| `Esc` | 逐层关闭最上层:帮助 / 开场 → 观测台 → 语录卡 → 侧栏;每次只关一层 |
| `/` | 聚焦左栏当前页签搜索框(窄屏先升起抽屉;输入框内 `Esc` 先失焦) |
| `←` / `→` | 语录卡打开时,同人物上一条 / 下一条;地址栏 hash 同步为 `#q=N` |
| 网址 `#q=N` | 直达第 N+1 句(下标从 0 起),打开/换句/关闭双向同步;越界夹到最后一句并弹错误 Toast |
| 网址 `?lite` | 9000 粒子并锁定低画质档(visibleCount 3600),用于弱机器 |

自动巡游在进入星图后开始:每个像位停留 9 秒,再用 8 秒转到下一位,观测台滑杆把它乘上
0.4–2.4 倍;任何拖拽或按键都会立即接管,停手 4 秒后恢复。画质/速度/拾句/视图/页签/排序/
见闻记忆等 7 项偏好存本机 `marxcloud.prefs.v1`,收藏存 `marxcloud.favs.v1`(坏数据自动清洗回默认)。
开启系统「减少动态」时关闭自动巡游与摇摄、缩短飞抵与换装过渡、CSS 过渡直切。

## 目录怎么分

不知道东西在哪个路径,先看 [目录说明.md](目录说明.md):整棵目录树、每个目录的入口都在里面,它只做导航。谁负责什么见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) 与各目录 README。

| 目录 | 负责 |
| :--- | :--- |
| [`src/`](src/README.md) | 全部前端代码:`core/` 渲染与拾取、`ui/` 界面、`data/` 语料与点位 |
| [`public/`](public/README.md) | 4 张启动旗舰掩膜、87 张按需换装掩膜(含 4 位离线字母图版占位)与 91 张哈希命名侧栏小头像,运行时按 URL 拉取,会被原样拷进产物 |
| [`tools/`](tools/README.md) | 离线脚本与零依赖测试:数据契约校验、v2 肖像管线/掩膜/徽章/横幅生成、肖像质检与浏览器遍历验收、语录批次校验与合并、逻辑回归与浏览器冒烟 |
| [`assets/`](assets/README.md) | 入库素材:fetch-portraits 抓取的 87 张本地缓存原片 + credits.json(91 条记录,含 4 条离线字母图版占位;旧 liuhulan 雕像原片已移至 rollback 备份) |
| [`data/`](data/README.md) | 入库语料:语录扩充流水线的批次 ndjson,合并后留仓追溯 |
| `docs/` | 上手手册、架构/测试/代码风格/Git 规范与 README 横幅 |
| `.github/workflows/` | 推 `main` 后校验、构建 `dist/` 并发布到 GitHub Pages |

## 改内容

内容集中在两个手工文件,改完刷新即生效,粒子分配与侧栏数字自动跟上:

- [`src/data/quotes.js`](src/data/quotes.js) —— 语录数组 `{ f: 人物 id, w: 著作, y: 年份, t: 原文 }`;批量新增走 `tools/selfcheck.mjs` + `tools/merge.mjs`(批次语料在 `data/quotes-src/`),零散增删直接编辑本文件
- [`src/data/figures.js`](src/data/figures.js) —— 人物元数据与搜索别名

肖像与徽章的图形由 `tools/` 下的脚本从照片和党徽标准图形重算(肖像走 `make-portraits.mjs` v2 管线,确定性、两轮 SHA 校验、`--only` 只写预览目录;4 位离线占位为 `winstanley`/`dezamy`/`jiangzhujun` 与 `liuhulan`,均为明确标注的离线字母图版占位),步骤与运行风险(哪些命令会覆盖已入库的文件)写在 [上手手册第 5 节](docs/GET-START.md)。

## 已知做不到什么

1. **必须有 WebGL**。没有 GPU 上下文时启动失败页给出原因与「重试 / 查看帮助」,但没有替代渲染;
   软件渲染只是自动降到 14000 粒子,不会变流畅。图形上下文丢失时画面暂停并弹错误 Toast,可刷新或
   等待恢复;恢复后会重新 resize 并提示「画面已恢复」。
2. **触屏只做 basics**。单指转向、双指缩放、点击拾星可用;悬停气泡用不上,窄屏下面板变成底部抽屉且
   默认收起,`#hint` 隐藏。手机真机的实际帧率与「留影」下载行为仍未实测;真实触屏 44px 清单也只做了
   模拟验收。
3. **没有测试框架与 lint**。数据契约靠 `npm run verify`,图像算法有 `node tools/test-image-pipeline.mjs`,逻辑回归有零依赖 `node tools/test-logic.mjs`,肖像静态质检有 `node tools/portrait-qa.mjs`,肖像浏览器遍历验收有 `node tools/portrait-browser-check.mjs`,浏览器回归有 `node tools/smoke-preview.mjs`(后两者只本地跑,CI 不跑);`package.json` 的 scripts 仍是 `dev` / `build` / `preview` / `verify`。
4. **偏好与收藏只在本机**。`marxcloud.prefs.v1` 只保存 7 项(画质/视图/拾句/速度/页签/排序/开场已看),
   不跨设备;收藏键 `marxcloud.favs.v1` 存语录下标,语录数组中间插入或删条目会让已分享的 `#q=N`
   与收藏整体错位,所以只在末尾追加。
5. **星↔句配对稳定,但不是视觉逐字节复现**。同一设备同一画质档下刷新,同一颗粒子永远读到同一句;
   换画质档或设备后粒子总数变化(34000/20000/14000/9000),只有前 min(COUNT) 颗粒子保持原配对。
6. **分享与复制**：移动端优先调起系统分享面板(`navigator.share`);否则复制走 Clipboard API,
   只在 https 或 localhost 下可用;不可用时自动降级隐藏 textarea + `execCommand`,失败会弹错误提示。
7. **肖像平面固定四块**。四向 90° 写死在着色器与相机权重里;可换装人物会替换最近槽,
   但加第五块同时可见的平面不是改配置能做到的。
8. **4 位人物是离线占位,不是历史肖像**。`winstanley`/`dezamy`/`jiangzhujun` 因无外网无法核实公版原图,`liuhulan` 原来源为站姿雕像(违反禁止雕像硬规则已移除),头像与掩膜为确定性字母图版(W/D/J/L),已明确标注,不是 AI 生脸也不冒充他人,待有网替换;`tools/portrait-qa.mjs` 当前实测 `PASS high=0 medium=0 low=67`(`strict91=false`;67 条 low 为离线源分辨率限制/来源证据与诊断提示,离线源限制未换源如实降级 low/informational 披露;A4/A5 failed=0/87,校准偏离已在报告逐项披露),详见 `docs/TESTING.md`。UI 在头像缺失或加载失败时仍回退姓氏徽记。

## 改完跑什么

完整门禁、测试分层与人工走查边界统一写在 [docs/TESTING.md](docs/TESTING.md)。日常命令:

```bash
npm run verify
node tools/test-image-pipeline.mjs
node tools/test-logic.mjs
node tools/portrait-qa.mjs
files="$(find src tools -type f \( -name '*.js' -o -name '*.mjs' \) -print) vite.config.js"; printf '%s\n' $files | wc -l; for f in $files; do node --check "$f" || echo "FAIL $f"; done
npm run build
node tools/portrait-browser-check.mjs   # 可选本地肖像遍历验收:需 Node ≥22 + 本机 Chrome/Edge,缺环境退出 2
node tools/selfcheck.mjs --all
node tools/coverage.mjs
node tools/merge.mjs --dry
node tools/smoke-preview.mjs   # 可选本地浏览器冒烟:需 Node ≥22 与本机 Chrome/Edge,缺环境退出 2;CI 不跑
```

肖像静态质检当前实测 `PASS high=0 medium=0 low=67`(`strict91=false`;A4/A5 failed=0/87;`sourceBelowMin=30/83`;low 为 36 条离线源分辨率限制[30 位掩膜+6 位头像,离线源限制未换源,已降级 low/informational]、18 条 gate-report needsManualFrame、5 条掩膜高频 0.28-0.30、2 条人工 low 头像、2 条人工 low 掩膜与 4 条占位说明),报告在 `.zcode/portrait-audit/final/qa-report.md` 并逐项披露相对方案的校准偏离;肖像浏览器遍历验收实测 `avatarsLoaded=91/91`、`masksOk=91/91`、`failures=0`、`pass=true`。

CI(`.github/workflows/deploy.yml`,node 20)跑其中四条:`npm run verify`、`node tools/test-image-pipeline.mjs`、
`node tools/test-logic.mjs`、`npm run build`。单 chunk 超过 `vite.config.js` 刻意保留的
`chunkSizeWarningLimit: 900` 会有 chunk size 提示,属预期,不算失败(对账口径见 `AGENTS.md`「当前状态」)。
之后 `npm run preview` 打开 `http://localhost:4173/` 按改动范围做浏览器实测;哪些文件是生成物、
哪些命令会覆盖已入库文件,写在 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 环境要求

Node 与 npm(本机 v24.19.0 / 11.17.0 实测,CI 用 node 20;复核:`node --version && npm --version`)、
一个支持 WebGL 的桌面浏览器。联网只为了 `npm install`,运行与构建都不需要网络,也没有密钥。
本地跑浏览器冒烟或肖像浏览器遍历验收还需 Node ≥22 与本机 Chrome 或 Edge(可用 `CHROME_PATH` 指定可执行路径)。

## 许可与致谢

代码以 [MIT](LICENSE) 许可发布。肖像照片来自 Wikimedia Commons 公有领域 / 自由许可藏品与本仓 `tools/*-photo.jpg`(87 位真实来源;完整署名见 `public/portraits/CREDITS.md`),4 位离线人物的字母图版占位为程序生成的明确标注占位(非历史肖像),徽章底图 `tools/emblem-ref.png` 为 Commons 上 CC0 的党徽标准图形;语录仅供学习交流,版权归原作者与译者。灵感致敬刘慈欣《诗云》。

---

准备改这个仓库的 AI 助手请先读 [AGENTS.md](AGENTS.md)。
