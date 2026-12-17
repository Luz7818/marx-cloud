# assets/ —— 入库素材

> 用途:说明离线生成脚本的原始输入素材放在哪、谁写入它们、为什么入库。

本目录存放生成脚本的原料,目前只有 `portrait-src/` 人物原图缓存:`tools/fetch-portraits.mjs`
按 `src/data/figures.js` 的 WIKI 字段从 Wikimedia 抓取后写进来,`tools/make-portraits.mjs`
读它加工成 `public/avatars/`、`public/portraits/` 与 `src/data/portraits.js`。素材不进构建
(`npm run build` 不读这里),但删掉它们,头像与换装掩膜就无法重算。

## 文件清单

本目录一级只有这份板块说明;实际文件都在 `portrait-src/` 子目录:

| 文件 | 干什么 | 备注 |
|---|---|---|
| `portrait-src/<id>.jpg` | 87 张本地缓存原片(83 位按需真实人物由 `make-portraits.mjs` 读取;4 位旗舰保留历史原图记录,当前生成改用 `tools/<id>-photo.jpg`;原 `liuhulan.jpg` 站姿雕像已移出本目录至 `.zcode/portrait-audit/rollback-v2/` 备份,不参与生成) | `fetch-portraits.mjs` 产物,按 `figures[].id` 命名;幂等,已存在的 id 跳过(`--force` 重抓) |
| `portrait-src/credits.json` | 91 条人物来源与许可记录(87 条真实来源 + 4 条离线字母图版占位) | 覆盖全部 91 位人物;对外署名页在 `public/portraits/CREDITS.md`;由 `fetch-portraits.mjs` 抓取更新、`migrate-portrait-credits.mjs` 离线规范为 schema v2 |

> 离线占位说明:3 位缺失人物 `winstanley` / `dezamy` / `jiangzhujun` 在当前无外网环境下
> 没有可核实的历史肖像原图,因此**没有**本地 `<id>.jpg`;`liuhulan` 原来源为站姿雕像(违反禁止雕像
> 硬规则),原片已移出 `assets/portrait-src/` 到 `.zcode/portrait-audit/rollback-v2/` 备份,离线也无可核实真实原像,一并按占位处理。4 位由 `tools/lib/portrait-v2.mjs`
> 的 `buildLetterPlate` 确定性生成明确标注的字母图版头像与掩膜(首字母 W/D/J/L;非历史肖像,不是 AI 生脸,
> 不冒充他人)。`credits.json` 为这 4 位写入 `placeholder: true` 的占位记录,待有网络后用
> `fetch-portraits.mjs` 抓取可核实公版/自由许可原图替换。

### credits.json schema v2 字段

每条记录对应一位人物 id,保留旧字段 `figure` / `file` / `url` / `license` / `artist`,
并补齐以下字段(87 条真实来源当前 `provenance` 为 `legacy-v1-offline-backfill`、
`status` 为 `existing-asset`,由离线迁移按本地源文件校验回填;身份核验字段显式标未核验而非伪造):

| 字段 | 说明 |
|---|---|
| `figure` | 人物中文名(与 `figures.js` 一致) |
| `file` / `url` / `revisionId` | Commons 文件名、文件页链接、文件页 revisionId(占位为 `null`) |
| `license` / `licenseClass` / `licenseWhitelistOk` | 许可原文、分类(`public-domain` / `cc0` / `cc-by` / `cc-by-sa`,占位为 `offline-placeholder`)、是否在白名单 |
| `artist` | 作者/来源说明(占位为「程序生成(离线字母图版)」) |
| `originalWidth` / `originalHeight` / `originalSha1` | 原图元数据(占位为 `null`;旧回填记录可为 `null`) |
| `localFile` / `localWidth` / `localHeight` / `localSha256` | 本地源文件与解码宽高、SHA-256(占位全部为 `null`) |
| `provenance` / `status` | `commons-fetch` + `verified`(联网抓取成功)、`legacy-v1-offline-backfill` + `existing-asset`(本次离线回填)、`offline-letter-plate` + `offline-placeholder`(4 位占位) |
| `identityEvidence` / `identityCheckedBy` / `identityCheckStatus` | 联网抓取时的身份元数据证据与核对人;离线回填为 `[]` / `null` / `pending-network-offline`(不伪造已核验),占位为 `[]` / `null` / `not-applicable-placeholder` |
| `notes` | 备注;占位含「离线字母图版占位」「非历史肖像」「待有网络」关键词 |
| `placeholder` / `initial` / `renderer` | 仅占位记录:`true`、首字母 `W`/`D`/`J`/`L`、`tools/lib/portrait-v2.mjs buildLetterPlate` |

## 子目录

| 子目录 | 负责 |
|---|---|
| `portrait-src/` | 人物原图素材缓存:87 张按人物 id 命名的本地原片(旧 `liuhulan.jpg` 雕像已移至 rollback 备份) + credits.json(91 条来源记录,87 真实 + 4 离线占位) |

## 和谁打交道

- **上游**:`tools/fetch-portraits.mjs`(联网抓取写入;数据源 Wikidata P18 与 Commons,安全校验:
  原图宽高均 ≥400px、许可白名单、身份证据、revisionId/原图 sha1/本地 SHA-256 记录、临时文件
  原子写回、失败退出 1 不覆盖已有文件)。
- **下游**:`tools/make-portraits.mjs`(v2 管线,读 83 张按需真实原图 + `tools/` 4 张旗舰照片 +
  credits.json + 4 位离线占位规则,生成 91 张侧栏头像、87 张按需换装掩膜、91 项运行时清单与 `CREDITS.md`,
  并写 `.zcode/portrait-audit/build-report.json`/`gate-report.json`)。
- **改这里之后要跑**:`node tools/migrate-portrait-credits.mjs --check`(或先运行迁移) →
  `node tools/make-portraits.mjs`(完整跑,重出头像/掩膜/清单/署名) → `node tools/verify-data.mjs` →
  `npm run build` → `node tools/portrait-qa.mjs` → `node tools/portrait-browser-check.mjs`。
  本机已实测无外网,离线阶段不要运行 `fetch-portraits.mjs`,也不要伪造来源字段。

## 别动

- 不要手工修图或替换原图:它们是脚本按 id 抓取的,手工改动会在下次 `--force` 重抓时被覆盖;
  要换某人的图,先改 `src/data/figures.js` 的 WIKI 字段,联网重抓并更新 `credits.json`,
  再重新生成肖像资产。
- 不要给 4 位离线占位人物(含 `liuhulan`)伪造 `file`/`url`/许可,或放入 AI 生脸、雕像、错人照片;有网络后替换为可核实公版原图。
- 不要删原图或 `credits.json` 给仓库瘦身:删掉后头像与掩膜无法重算,而它们不进构建产物,
  瘦身省不了用户下载的任何字节。
