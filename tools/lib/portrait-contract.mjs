/**
 * 肖像清单严格契约校验(共享纯函数: verify-data 与 test-logic 共用, 零新依赖)。
 * 检查 portraits 清单恰好覆盖 figures 全部人物且顺序一致, ava/mask 路径约定与文件非空,
 * 头像文件名内容哈希与文件 SHA-256 前缀一致, credit 非空, v 为整数。
 * io 可注入(默认 Node 文件系统), 便于逻辑测试构造 91 项夹具。
 */
import { existsSync, statSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export const FLAGSHIP_IDS = Object.freeze(['marx', 'engels', 'lenin', 'luxemburg']);

export function createNodeIO() {
  return {
    exists: (p) => existsSync(p),
    size: (p) => statSync(p).size,
    read: (p) => readFileSync(p),
    sha256: (buf) => createHash('sha256').update(buf).digest('hex')
  };
}

export function validatePortraitContract({ figures, portraits, root, io = createNodeIO(), flagshipIds = new Set(FLAGSHIP_IDS) }) {
  const errors = [];
  if (!portraits || typeof portraits !== 'object' || Array.isArray(portraits)) {
    errors.push('src/data/portraits.js 未导出 portraits 对象');
    return errors;
  }
  const figureIds = figures.map(f => f.id);
  const ids = new Set(figureIds);
  const keys = Object.keys(portraits);
  const keySet = new Set(keys);
  if (keys.length !== figures.length) {
    errors.push(`portraits 清单应为 ${figures.length} 项,实际 ${keys.length} 项`);
  }
  for (const f of figures) {
    if (!keySet.has(f.id)) errors.push(`人物 "${f.id}" 无 portraits 清单项`);
  }
  for (let i = 0; i < Math.max(keys.length, figureIds.length); i++) {
    if (keys[i] !== figureIds[i]) {
      errors.push(`portraits 清单顺序与 figures.js 不一致: 第 ${i + 1} 项应为 "${figureIds[i]}",实际 "${keys[i]}"`);
      break;
    }
  }
  for (const [id, p] of Object.entries(portraits)) {
    if (!ids.has(id)) errors.push(`portraits 清单引用了不存在的人物 "${id}"`);
    if (!p || typeof p !== 'object' || Array.isArray(p)) {
      errors.push(`portraits["${id}"] 必须是对象`);
      continue;
    }
    if (!Number.isInteger(p.v)) errors.push(`portraits["${id}"].v 应为整数,得到 ${p.v}`);
    if (typeof p.credit !== 'string' || !p.credit.trim()) errors.push(`portraits["${id}"].credit 不能为空`);
    if (typeof p.ava !== 'string' || !p.ava) {
      errors.push(`portraits["${id}"].ava 应为非空路径字符串`);
    } else {
      const prefix = `avatars/${id}-`, suffix = '.jpg';
      const hash = p.ava.startsWith(prefix) && p.ava.endsWith(suffix)
        ? p.ava.slice(prefix.length, p.ava.length - suffix.length) : '';
      if (!/^[0-9a-f]{8}$/.test(hash)) {
        errors.push(`portraits["${id}"].ava 应为 avatars/${id}-<sha8>.jpg,得到 ${p.ava}`);
      }
      const abs = join(root, 'public', p.ava);
      if (!io.exists(abs)) errors.push(`portraits["${id}"].ava 指向的 public/${p.ava} 不存在`);
      else if (io.size(abs) <= 0) errors.push(`portraits["${id}"].ava 指向的 public/${p.ava} 为空文件`);
      else if (/^[0-9a-f]{8}$/.test(hash)) {
        const sha = io.sha256(io.read(abs));
        if (!sha.startsWith(hash)) {
          errors.push(`portraits["${id}"].ava 文件名哈希 ${hash} 与文件 SHA-256 前缀 ${sha.slice(0, 8)} 不一致`);
        }
      }
    }
    const expectedMask = flagshipIds.has(id) ? `${id}-mask.png` : `portraits/${id}.png`;
    if (typeof p.mask !== 'string' || !p.mask) {
      errors.push(`portraits["${id}"].mask 应为非空路径字符串`);
    } else {
      if (p.mask !== expectedMask) errors.push(`portraits["${id}"].mask 应为 ${expectedMask},得到 ${p.mask}`);
      const abs = join(root, 'public', p.mask);
      if (!io.exists(abs)) errors.push(`portraits["${id}"].mask 指向的 public/${p.mask} 不存在`);
      else if (io.size(abs) <= 0) errors.push(`portraits["${id}"].mask 指向的 public/${p.mask} 为空文件`);
    }
  }
  return errors;
}
