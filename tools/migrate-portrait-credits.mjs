/**
 * 肖像来源元数据离线迁移(工具链维护脚本,零新依赖)。
 * 在无外网环境下把既有 assets/portrait-src/credits.json 的 87 条真实来源记录补齐为
 * 可校验的规范字段:本地宽高/SHA-256、许可分类与白名单标记、来源状态、身份核对状态字段
 * (identityCheckedBy 离线为 null 并标记 pending-network-offline,不伪造已核验),并保留原字段;
 * 为 4 位离线占位人物(3 位缺失人物 + 原来源为雕塑的 liuhulan)写入明确 offline-placeholder 记录(非历史肖像)。
 *
 * 用法:node tools/migrate-portrait-credits.mjs [--check]
 *   --check 只校验当前文件是否已规范且与本地源文件一致,不写文件。
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeImage, sha256Hex } from './lib/portrait-v2.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'assets', 'portrait-src');
const CREDITS = join(SRC, 'credits.json');

export const LICENSE_CLASS = {
  'public domain': 'public-domain',
  'cc0': 'cc0',
  'cc by 3.0': 'cc-by',
  'cc by 4.0': 'cc-by',
  'cc by-sa 3.0': 'cc-by-sa',
  'cc by-sa 3.0 de': 'cc-by-sa',
  'cc by-sa 4.0': 'cc-by-sa'
};

export const PLACEHOLDER_META = {
  winstanley: { initial: 'W', note: '离线字母图版占位(非历史肖像;待有网络可替换为可核实公版原图)' },
  dezamy: { initial: 'D', note: '离线字母图版占位(非历史肖像;待有网络可替换为可核实公版原图)' },
  jiangzhujun: { initial: 'J', note: '离线字母图版占位(非历史肖像;待有网络可替换为可核实公版原图)' },
  liuhulan: { initial: 'L', note: '离线字母图版占位(非历史肖像;待有网络可替换为可核实公版原图);原站姿雕像来源违反禁止雕像规则已移除' }
};

export function classifyLicense(license) {
  if (typeof license !== 'string') return { licenseClass: 'unknown', licenseWhitelistOk: false };
  const key = license.trim().toLowerCase().replace(/\s+/g, ' ');
  let cls = LICENSE_CLASS[key];
  if (!cls) {
    if (/^(public domain|pd\b|pd-)/.test(key)) cls = 'public-domain';
    else if (/^cc0\b/.test(key)) cls = 'cc0';
    else if (/^cc[- ]by[- ]sa\b/.test(key)) cls = 'cc-by-sa';
    else if (/^cc[- ]by\b/.test(key)) cls = 'cc-by';
  }
  return { licenseClass: cls || 'unknown', licenseWhitelistOk: !!cls };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { figures } = await import('file://' + join(root, 'src/data/figures.js').replace(/\\/g, '/'));
  const raw = existsSync(CREDITS) ? JSON.parse(readFileSync(CREDITS, 'utf8')) : {};
  const out = {};
  for (const f of figures) {
    if (PLACEHOLDER_META[f.id]) {
      const meta = PLACEHOLDER_META[f.id];
      out[f.id] = {
        figure: f.name,
        file: null,
        url: null,
        revisionId: null,
        artist: '程序生成(离线字母图版)',
        license: 'Offline letter-plate placeholder (not a historical portrait)',
        licenseClass: 'offline-placeholder',
        licenseWhitelistOk: false,
        placeholder: true,
        initial: meta.initial,
        renderer: 'tools/lib/portrait-v2.mjs buildLetterPlate',
        originalWidth: null,
        originalHeight: null,
        localFile: null,
        localWidth: null,
        localHeight: null,
        localSha256: null,
        provenance: 'offline-letter-plate',
        status: 'offline-placeholder',
        identityCheckedBy: null,
        identityCheckStatus: 'not-applicable-placeholder',
        identityEvidence: [],
        notes: meta.note
      };
      continue;
    }
    const prev = raw[f.id];
    if (!prev || typeof prev !== 'object') throw new Error(`credits.json 缺少真实人物 "${f.id}" 的既有条目`);
    let local = join(SRC, `${f.id}.jpg`);
    if (!existsSync(local)) local = join(SRC, `${f.id}.png`);
    if (!existsSync(local)) throw new Error(`credits 迁移: 缺少本地源文件 ${f.id}`);
    const buf = readFileSync(local);
    const img = decodeImage(buf);
    const { licenseClass, licenseWhitelistOk } = classifyLicense(prev.license);
    if (!licenseWhitelistOk) throw new Error(`credits 迁移: "${f.id}" 许可 "${prev.license}" 不在白名单`);
    out[f.id] = {
      ...prev,
      figure: f.name,
      file: prev.file || `${f.id}.jpg`,
      url: prev.url || '',
      revisionId: prev.revisionId ?? null,
      artist: prev.artist || 'Unknown author',
      license: prev.license,
      licenseClass,
      licenseWhitelistOk: true,
      originalWidth: prev.originalWidth ?? null,
      originalHeight: prev.originalHeight ?? null,
      localFile: `${f.id}${local.endsWith('.png') ? '.png' : '.jpg'}`,
      localWidth: img.w,
      localHeight: img.h,
      localSha256: sha256Hex(buf),
      provenance: 'legacy-v1-offline-backfill',
      status: 'existing-asset',
      identityCheckedBy: prev.identityCheckedBy ?? null,
      identityCheckStatus: prev.identityCheckedBy ? 'checked' : 'pending-network-offline',
      identityEvidence: prev.identityEvidence || [],
      notes: '离线回填:本地源文件尺寸与 SHA-256 已校验;许可分类按既有 credits 字段归类;未联网复核文件页与身份(identityCheckedBy=null,待有网络双证核对)'
    };
  }
  const text = JSON.stringify(out, null, 2) + '\n';
  if (process.argv.includes('--check')) {
    const cur = readFileSync(CREDITS, 'utf8');
    if (cur !== text) {
      console.error('credits.json 与本地源文件/规范 schema 不一致,请运行 node tools/migrate-portrait-credits.mjs');
      process.exit(1);
    }
    console.log(`credits.json 校验通过: ${Object.keys(out).length} 条(87 真实来源 + 4 离线字母图版占位)`);
  } else {
    writeFileSync(CREDITS, text);
    console.log(`credits.json 已更新: ${Object.keys(out).length} 条(87 真实来源 + 4 离线字母图版占位)`);
  }
}
