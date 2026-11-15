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
这些星就聚拢成一位思想家的肖像 —— 马克思、恩格斯、列宁、卢森堡,轮廓与明暗直接从
本人照片还原,不是描出来的剪影;点亮任何一位,星云还会换装成他/她的星尘肖像。再转 90°
又散作星雾,肖像只在你的视角正对时存在。

同一份构建产物也被收录进个人站 `luzzz.me` 的 `/marx-cloud/` 子页面
（那边只是拷贝本仓库的 `dist/`, 改动仍在本仓库提交, 见 `docs/ARCHITECTURE.md` 关键约定 10）。

**规模**:5897 句语录 · 91 位思想家 · 4 组徽章 · 桌面端 34000 颗粒子
（复核:`AGENTS.md` 的「当前状态」表,里面有可直接粘贴的统计命令）
**体积**:`npm run build` 产出的 JS 磁盘 1,518,998 字节(构建输出打印的 1,027.37 kB 是字符数
口径,中文落盘成 UTF-8 会变宽,对账用 `wc -c`);`dist/` 全量约 10.97 MiB,
其中 84 张按需加载的人物换装掩膜共 8,329,530 字节(首屏只拉 4 张固定掩膜,共 1,056,817 字节)
(复核:`AGENTS.md` 的「当前状态」表)。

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
| 拖拽(或单指滑动) | 绕竖轴转视角,每转过 90° 聚合出下一位思想家,底部字幕跟着换人 |
| 滚轮 / 双指捏合 | 推近拉远,可以转到平面内部 |
| `A` / `D` | 左右转向;`W` / `S` 升降俯仰;`Q` / `E` 拉近推远;按住 `Shift` 加速约 2.2 倍 |
| `P` | 暂停 / 恢复自动巡游(相机停在原地,不再自己换人像) |
| 悬停一颗星 | 气泡给出思想家与该句前 30 字(触屏设备没有悬停) |
| 点一颗星 | 展开语录卡:原文、著作、年份、编号,可复制 / 分享 / 收进拾遗 / 留影;同一人物语录多于一条时有「上一条 / 下一条」 |
| 点虚空 | 随机捞起一句(顶栏「拾句」可关;点亮某人后只捞他/她的) |
| 左栏点人名 | 点亮这个人的星并显示侧栏小头像(duotone 染上人物色,悬停恢复原彩;缺头像回退姓氏徽记);肖像视图下 88 位有大型掩膜的人物会装入最近的四槽之一并飞抵,其余 3 位保持单人星群;徽章视图按所属分组飞过去 |
| 左栏分组头 | 四个分组默认收起,只显示「人数 · 句数」;点击展开,搜索命中或选中人物时自动展开 |
| 左栏「著作」页签 | 全部出处按收录量降序排列;未筛选时只显示收录量前 120 部(全库 1313 部,数字随语录增删而变),列表截断无提示,输关键词可筛选出 120 名以外的著作 |
| 左栏 `▸` | 展开该思想家的全部语录清单,点一句直接定位 |
| 顶栏「视图·肖像 / 徽章」 | 在四向肖像与党徽(镰刀锤头)两种星图之间切换 |
| 顶栏「随机漫游」 | 随机飞往一位思想家并读一句(快捷键 `X`) |
| 顶栏「每日一句」 | 按日期确定性取一句并展开语录卡(快捷键 `R`) |
| 顶栏「?」 | 快捷键帮助层(快捷键 `?`),点任意处或 `Esc` 关闭 |
| `H` / `F` / `Esc` | 隐藏全部界面(截图用) / 全屏 / 关掉语录卡与帮助层 |
| `/` | 聚焦左栏搜索框(窄屏先升起抽屉,`Esc` 退出输入框) |
| `←` / `→` | 语录卡打开时,同人物上一条 / 下一条 |
| 网址 `#q=N` | 直达第 N+1 句(下标从 0 起),例:`/marx-cloud/#q=118` 是《实践论》那句"梨子的滋味" |
| 网址 `?lite` | 9000 粒子并锁在低画质档,用于弱机器 |

自动巡游在进入星图后开始:每个像位停留 9 秒,再用 8 秒转到下一位,顶栏「速度」滑杆
把它乘上 0.4–2.4 倍;任何拖拽或按键都会立即接管,停手 4 秒后恢复。

## 目录怎么分

不知道东西在哪个路径,先看 [目录说明.md](目录说明.md):整棵目录树、每个目录的入口都在里面,它只做导航。谁负责什么见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) 与各目录 README。

| 目录 | 负责 |
| :--- | :--- |
| [`src/`](src/README.md) | 全部前端代码:`core/` 渲染与拾取、`ui/` 界面、`data/` 语料与点位 |
| [`public/`](public/README.md) | 4 张启动固定掩膜、84 张按需换装掩膜与 88 张侧栏小头像,运行时按 URL 拉取,会被原样拷进产物 |
| [`tools/`](tools/README.md) | 离线脚本:数据契约校验、掩膜/徽章/横幅生成、头像管线、语录批次校验与合并,以及照片素材 |
| [`assets/`](assets/README.md) | 入库素材:fetch-portraits 抓取的人物原图缓存(头像与掩膜的原料) |
| [`data/`](data/README.md) | 入库语料:语录扩充流水线的批次 ndjson,合并后留仓追溯 |
| `docs/` | 上手手册与 README 横幅 |
| `.github/workflows/` | 推 `main` 后构建 `dist/` 并发布到 GitHub Pages |

## 改内容

内容集中在两个手工文件,改完刷新即生效,粒子分配与侧栏数字自动跟上:

- [`src/data/quotes.js`](src/data/quotes.js) —— 语录数组 `{ f: 人物 id, w: 著作, y: 年份, t: 原文 }`;批量新增走 `tools/selfcheck.mjs` + `tools/merge.mjs`(批次语料在 `data/quotes-src/`),零散增删直接编辑本文件
- [`src/data/figures.js`](src/data/figures.js) —— 人物元数据与搜索别名

肖像与徽章的图形由 `tools/` 下的脚本从照片和党徽标准图形重算,步骤与运行风险
(哪些命令会覆盖已入库的文件)写在 [上手手册第 5 节](docs/GET-START.md)。

## 已知做不到什么

1. **必须有 WebGL**。没有 GPU 上下文时 `THREE.WebGLRenderer` 直接抛错,页面停在
   "加载失败:……",没有图片或 CSS 兜底版本。软件渲染只是自动降到 14000 粒子,不会变流畅。
2. **触屏只做 basics**。单指转向、双指缩放、点击拾星可用;悬停气泡用不上,窄屏下面板
   变成底部抽屉且默认收起,`#hint` 直接隐藏。手机浏览器的实际帧率与「留影」下载行为未测过。
3. **没有测试框架**。没有通用单元测试框架、lint 或类型检查;数据契约靠 `npm run verify`
   (`tools/verify-data.mjs`)把关,图像算法另有零依赖的 `node tools/test-image-pipeline.mjs` 行为回归,
   其余改动仍靠 `node --check` 与浏览器实测。`package.json` 的 scripts 是
   `dev` / `build` / `preview` / `verify`。
4. **换画质档或设备后,同一颗星对应的句子会变**。星↔句配对已用固定种子整链播种
   (`src/core/rand.js`):同一设备同一画质档下刷新页面,同一颗粒子永远读到同一句;
   但粒子总数随画质档变化(34000/20000/14000/9000),换档或换设备是另一段星图,
   只有前一段数量的星保持原配对。稳定的编号依旧属于 `#q=N` 与侧栏目录。
5. **分享与复制**：移动端优先调起系统分享面板(`navigator.share`);否则复制走 Clipboard API,
   只在 https 或 localhost 下可用;不可用时自动降级隐藏 textarea + `execCommand`,
   两条路都不通会弹出明确的错误提示(不再静默失败)。
6. **收藏存在本机 localStorage**(键 `marxcloud.favs.v1`),不跨设备;
   语录数组中间插入或删条目会让已分享的 `#q=N` 与收藏整体错位,所以只在末尾追加。
7. **肖像平面固定四块**。四向 90° 写死在着色器与相机权重里;可换装人物会替换最近槽,
   但加第五块同时可见的平面不是改配置能做到的。

## 改完跑什么

这个仓库没有测试框架,门禁是这四条加一次浏览器实测:

```bash
npm run verify
node tools/test-image-pipeline.mjs
for f in $(git ls-files 'src/*.js' 'tools/*.mjs' vite.config.js); do node --check "$f" || echo "FAIL $f"; done
npm run build
```

第一条核对数据契约(语录↔人物、每人物至少 1 条、无全角逗号、无重复),第二条回归图像管线,
第三条在全部已入库源码文件上逐个查语法,第四条要求退出码 0;单 chunk 超过
`vite.config.js` 刻意保留的 `chunkSizeWarningLimit: 900` 会有 chunk size 提示,属预期,不算失败
(对账口径见 `AGENTS.md`「当前状态」)。
之后 `npm run preview` 打开 `http://localhost:4173/`,把改动在四个方向与按需换装人物上实际验一遍。
哪些文件是生成物、哪些命令会覆盖已入库文件,写在 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 环境要求

Node 与 npm(本机 v24.19.0 / 11.17.0 实测,CI 用 node 20;复核:`node --version && npm --version`)、
一个支持 WebGL 的桌面浏览器。联网只为了 `npm install`,运行与构建都不需要网络,也没有密钥。

## 许可与致谢

代码以 [MIT](LICENSE) 许可发布。肖像照片来自 Wikimedia Commons 公有领域藏品,徽章底图
`tools/emblem-ref.png` 为 Commons 上 CC0 的党徽标准图形;语录仅供学习交流,版权归原作者与译者。
灵感致敬刘慈欣《诗云》。

---

准备改这个仓库的 AI 助手请先读 [AGENTS.md](AGENTS.md)。
