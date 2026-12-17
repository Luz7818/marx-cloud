# 思想云 · Marx Cloud Git 规范

> 用途：给提交本仓代码的人。分支、发布链路、入库边界与跨仓义务都在这里。

## 分支与提交策略

- 单 `main` 分支,推 `main` 触发 Pages 发布(`deploy.yml`:`npm ci` → `npm run verify` →
  `node tools/test-image-pipeline.mjs` → `node tools/test-logic.mjs` → `npm run build` →
  deploy-pages;CI 用 node 20,本机 24 实测兼容)。
- **一批一提交**：数据（quotes/figures）与由它重算的生成物（掩膜/徽章/横幅）必须同批提交；
  生成物单独变化而无源变化 = 反了。
- 提交前门禁:不再固定为「四条命令」,以 [TESTING.md](TESTING.md) 的「全量门禁清单」为准
  (数据契约 + 图像回归 + 逻辑回归 + 语法 + 构建 + selfcheck/coverage/merge + 动效令牌哨兵 +
  U+FF0C 全仓 grep + `check_docs` + 可选的本地 `node tools/smoke-preview.mjs`)。
  CI 实际执行四条:`npm run verify`、`node tools/test-image-pipeline.mjs`、
  `node tools/test-logic.mjs`、`npm run build`;`smoke-preview.mjs` 需 Node ≥22 与本机浏览器,
  CI(node 20)不跑,只作本地/验收回归。

## 必须入库 / 禁止上传

| 判定 | 规则 |
|---|---|
| 必须入库 | `src/`、`tools/`（脚本与照片素材）、`assets/`（人物原图素材）、`data/`（语录批次文件）、`public/`（掩膜与头像是**入库的产物**,字节稳定）、`docs/`、全部文档与构建配置 |
| 禁止上传 | `dist/`（本地产物,交付走 Pages）、`node_modules/`、`tools/preview-*.png`、`.zcode/`（含冒烟截图 `.zcode/acceptance/`）、`.vercel`、`.env*`、`*.log`（`.gitignore` 已挡） |

## CI 与发布

- `.github/workflows/deploy.yml` 推 `main` 或手动触发;徽章/Actions 接口对公开仓免认证,
  URL 用仓库名 `marx-cloud` 不是目录名 `Marx_Cloud`。
- **跨仓义务**：`dist/` 产物被 `luzzz.me` 的 `/marx-cloud/` 子页面拷贝收录——本仓改动合入
  后,需到 luzzz.me 重跑 `pnpm sync:showcases && pnpm build` 并核对子页面（跨仓冻结路径）。
- tag：未打 tag（无版本发布流程,`package.json` 版本 `1.0.0` 未随发版推进）。

## commit message

- 风格沿用既有历史：`<type>(<scope>): 中文一句话` 或 `<type>: 中文一句话`,
  type 取 `feat / fix / docs / chore / refactor / polish`——`polish` 是白名单外已实际在用的
  既有例外（`8074d35`、`8527d27` 均用 `polish(ui)`）,本轮正式收编；另有规范落位前的
  个别无 type 前缀提交（如 `9e41535`）,属历史存量不再追溯（复核：`git log --oneline -10`）。
