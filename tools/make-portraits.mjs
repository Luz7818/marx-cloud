/**
 * 肖像资产生成器 v2(确定性,事务化,零新依赖)。
 *
 * 产物:
 *   1. 头像 public/avatars/<id>-<sha8>.jpg (128x128 JPEG q88,内容哈希文件名绕过缓存);
 *   2. 星尘掩膜 public/portraits/<id>.png (360x450 灰度,仅按需换装人物与离线占位;
 *      4 位旗舰沿用既有 public/<id>-mask.png 不改字节);
 *   3. 运行时清单 src/data/portraits.js (严格 91 项,顺序同 figures.js);
 *   4. 署名页 public/portraits/CREDITS.md (87 真实来源 + 4 离线字母图版占位说明)。
 *
 * 模式:
 *   node tools/make-portraits.mjs                  全量:暂存目录构建 -> 全部校验通过后原子提交 -> 清理旧头像孤儿
 *   node tools/make-portraits.mjs --preview        只输出 tools/preview-p-<id>.png 核对图,不写任何正式产物
 *   node tools/make-portraits.mjs --only=id,id     只写 .zcode/portrait-preview/<id>/ 与摘要,不读写 public/清单/CREDITS
 *
 * 真源:87 位真实来源角色(83 位 assets/portrait-src 源 + 4 位 tools 手工标定旗舰照片);
 * 4 位离线字母图版占位(非历史肖像):缺失人物 winstanley/dezamy/jiangzhujun 与 liuhulan
 * (原来源为站姿雕像,违反禁止雕像硬规则已移除,待有网络替换为可核实公版原像)。
 */
import { writeFileSync, readFileSync, existsSync, mkdirSync, rmSync, readdirSync, unlinkSync, renameSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import {
  MASK_W, MASK_H, MASK_VERSION, AVA_SIZE,
  decodeImage, sha256Hex, validateOverride, processRealPortrait,
  processAvatarOnly, buildLetterPlate, maskQuality
} from './lib/portrait-v2.mjs';
import { overrides } from './portrait-overrides.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'assets', 'portrait-src');
const STAGE = join(root, '.zcode', 'portrait-stage');
const PREVIEW_ROOT = join(root, '.zcode', 'portrait-preview');
const AUDIT_ROOT = join(root, '.zcode', 'portrait-audit');

const PREVIEW = process.argv.includes('--preview');
const onlyArg = process.argv.find(a => a.startsWith('--only='));
const ONLY = onlyArg ? onlyArg.split('=')[1].split(',').map(s => s.trim()).filter(Boolean) : null;

/** 4 位旗舰:头像由 tools/<id>-photo.jpg 重新生成,掩膜沿用既有 public/<id>-mask.png(字节不改) */
const FLAGSHIP = {
  marx: {
    photo: 'marx-photo.jpg', v: 8, type: 'photo',
    face: [0.532, 0.29], faceR: [0.165, 0.140]
  },
  engels: {
    photo: 'engels-photo.jpg', v: 4, type: 'oldphoto',
    face: [0.5915, 0.2935], faceR: [0.2085, 0.1565]
  },
  lenin: {
    photo: 'lenin-photo.jpg', v: 4, type: 'photo',
    face: [0.52, 0.212], faceR: [0.224, 0.148]
  },
  luxemburg: {
    photo: 'luxemburg-photo.jpg', v: 4, type: 'photo',
    face: [0.4405, 0.3595], faceR: [0.1785, 0.1185]
  }
};

const PLACEHOLDER = { winstanley: 'W', dezamy: 'D', jiangzhujun: 'J', liuhulan: 'L' };
const PLACEHOLDER_CREDIT = '离线字母图版占位(非历史肖像;待有网络可替换为可核实公版原图)';
const PLACEHOLDER_NOTES = {
  winstanley: '离线字母图版占位(非历史肖像;待有网络可替换为可核实公版原图)',
  dezamy: '离线字母图版占位(非历史肖像;待有网络可替换为可核实公版原图)',
  jiangzhujun: '离线字母图版占位(非历史肖像;待有网络可替换为可核实公版原图)',
  liuhulan: '离线字母图版占位(非历史肖像;待有网络可替换为可核实公版原图);原站姿雕像来源违反禁止雕像规则已移除'
};

const { figures } = await import('file://' + join(root, 'src/data/figures.js').replace(/\\/g, '/'));
const credits = existsSync(join(SRC, 'credits.json')) ? JSON.parse(readFileSync(join(SRC, 'credits.json'), 'utf8')) : {};

function sourceFor(id) {
  for (const ext of ['.jpg', '.jpeg', '.png']) {
    const p = join(SRC, `${id}${ext}`);
    if (existsSync(p)) return p;
  }
  return null;
}

function checkAvatarJpeg(id, jpeg, kind) {
  if (!Buffer.isBuffer(jpeg) || jpeg.length < 1024 || jpeg.length > 24576) {
    throw new Error(`${id}: 头像体积异常 ${jpeg ? jpeg.length : 0}B (期望约 4-24KB)`);
  }
  const img = decodeImage(jpeg);
  if (img.w !== AVA_SIZE || img.h !== AVA_SIZE) throw new Error(`${id}: 头像尺寸 ${img.w}x${img.h} 非 128x128`);
}

function checkMaskPng(id, png, mask) {
  const dec = PNG.sync.read(png);
  if (dec.width !== MASK_W || dec.height !== MASK_H) throw new Error(`${id}: 掩膜尺寸 ${dec.width}x${dec.height} 非 360x450`);
  if (png.length > 400 * 1024) throw new Error(`${id}: 掩膜体积 ${png.length}B 超 400KB`);
  for (let i = 0; i < MASK_W * MASK_H; i++) {
    const o = i * 4;
    if (dec.data[o] !== dec.data[o + 1] || dec.data[o] !== dec.data[o + 2] || dec.data[o + 3] !== 255) {
      throw new Error(`${id}: 掩膜像素 ${i} 非灰度 R=G=B 或 alpha!=255`);
    }
  }
  const q = maskQuality(mask, MASK_W, MASK_H);
  if (q.coverage < 0.12) throw new Error(`${id}: 掩膜覆盖率 ${q.coverage.toFixed(3)} 过低`);
  return q;
}

/** 源像素几何与上采样诊断(供构建报告/QA 独立复算交叉核对) */
function geomReport(geom) {
  const mf = geom.mask.frame, af = geom.avatar.frame;
  const mw = geom.mask.frameW, mh = geom.mask.frameH, aw = geom.avatar.frameW, ah = geom.avatar.frameH;
  const faceH = 2 * geom.facePx.ry;
  const aSide = Math.min(aw, ah);
  return {
    type: geom.type,
    faceSource: geom.faceSource,
    sourceFaceBox: { fx: geom.facePx.fx, fy: geom.facePx.fy, rx: geom.facePx.rx, ry: geom.facePx.ry },
    faceH,
    maskFrame: { x0: mf.x0, y0: mf.y0, x1: mf.x1, y1: mf.y1, w: mw, h: mh },
    avatarFrame: { x0: af.x0, y0: af.y0, x1: af.x1, y1: af.y1, w: aw, h: ah },
    maskFace: geom.mask.face,
    avatarFace: geom.avatar.face,
    upscale: { maskW: 360 / mw, maskH: 450 / mh, avatar: 128 / Math.max(1e-4, aSide) },
    belowPlanMin: {
      maskFrame: mw < 360 || mh < 450,
      faceHMask: faceH < 160,
      avatarFrame: aSide < 200,
      faceHAvatar: faceH < 92,
      avatarUpscale: aSide < 128
    }
  };
}

/** 生成一位人物的全部产物(纯内存;失败抛错) */
function buildOne(f) {
  const id = f.id;
  if (PLACEHOLDER[id]) {
    const plate = buildLetterPlate(id, PLACEHOLDER[id]);
    checkAvatarJpeg(id, plate.avatarJpeg, 'placeholder');
    const q = checkMaskPng(id, plate.maskPng, plate.mask);
    const sha = sha256Hex(plate.avatarJpeg);
    return {
      id, name: f.name, kind: 'placeholder',
      avatarJpeg: plate.avatarJpeg,
      maskPng: plate.maskPng,
      hasOwnMask: true,
      avaRel: `avatars/${id}-${sha.slice(0, 8)}.jpg`,
      maskRel: `portraits/${id}.png`,
      credit: PLACEHOLDER_CREDIT,
      v: MASK_VERSION,
      summary: { kind: 'placeholder', initial: PLACEHOLDER[id], maskQuality: q, maskDiag: null, faceSource: 'letter-plate', note: PLACEHOLDER_NOTES[id] }
    };
  }
  if (FLAGSHIP[id]) {
    const cfg = FLAGSHIP[id];
    const srcPath = join(root, 'tools', cfg.photo);
    if (!existsSync(srcPath)) throw new Error(`${id}: 缺少旗舰照片 tools/${cfg.photo}`);
    const srcBuf = readFileSync(srcPath);
    const override = { face: cfg.face, faceR: cfg.faceR, type: cfg.type };
    const r = processAvatarOnly({ srcBuf, override });
    checkAvatarJpeg(id, r.avatarJpeg, 'flagship');
    const sha = sha256Hex(r.avatarJpeg);
    const maskFile = join(root, 'public', `${id}-mask.png`);
    if (!ONLY && !existsSync(maskFile)) throw new Error(`${id}: 缺少既有旗舰掩膜 public/${id}-mask.png`);
    return {
      id, name: f.name, kind: 'flagship',
      avatarJpeg: r.avatarJpeg,
      maskPng: null,
      hasOwnMask: false,
      avaRel: `avatars/${id}-${sha.slice(0, 8)}.jpg`,
      maskRel: `${id}-mask.png`,
      credit: `本仓素材 tools/${cfg.photo}`,
      v: cfg.v,
      summary: {
        kind: 'flagship', photo: cfg.photo, v: cfg.v, maskQuality: null, maskDiag: null,
        faceSource: 'flagship', sourceFile: cfg.photo, sourceWidth: r.imgW, sourceHeight: r.imgH,
        geometry: { maskFace: r.geom.mask.face, avatarFace: r.geom.avatar.face },
        frame: geomReport(r.geom)
      }
    };
  }
  const srcPath = sourceFor(id);
  if (!srcPath) throw new Error(`${id}: 缺少肖像原料 assets/portrait-src/${id}.jpg`);
  const srcBuf = readFileSync(srcPath);
  const img = decodeImage(srcBuf);
  const ov = overrides[id] || null;
  if (ov) {
    validateOverride(id, ov, srcBuf, { w: img.w, h: img.h });
    if (ov.sourceFile && ov.sourceFile !== basename(srcPath)) {
      throw new Error(`${id}: 覆盖表 sourceFile "${ov.sourceFile}" 与实际源文件 "${basename(srcPath)}" 不一致`);
    }
  }
  const r = processRealPortrait({ srcBuf, override: ov });
  checkAvatarJpeg(id, r.avatarJpeg, 'real');
  const q = checkMaskPng(id, r.maskPng, r.mask);
  const c = credits[id];
  if (!c || !c.file || !c.license) throw new Error(`${id}: credits.json 缺少来源或许可记录`);
  const sha = sha256Hex(r.avatarJpeg);
  return {
    id, name: f.name, kind: 'real',
    avatarJpeg: r.avatarJpeg,
    maskPng: r.maskPng,
    hasOwnMask: true,
    avaRel: `avatars/${id}-${sha.slice(0, 8)}.jpg`,
    maskRel: `portraits/${id}.png`,
    credit: `Commons:${c.file}(${c.license})`,
    v: MASK_VERSION,
    summary: {
      kind: 'real', source: `${r.imgW}x${r.imgH}`, sourceFile: basename(srcPath), sourceSha256: sha256Hex(srcBuf),
      sourceWidth: r.imgW, sourceHeight: r.imgH, type: r.geom.type,
      faceSource: r.geom.faceSource, maskQuality: q, maskDiag: r.maskDiag,
      needsManualFrame: !!r.maskDiag.needsManualFrame,
      geometry: { face: r.geom.facePx, maskFrame: r.geom.mask.frame, avatarFrame: r.geom.avatar.frame },
      frame: geomReport(r.geom)
    }
  };
}

function buildManifest(builds, explicitIds, useFiguresOrder) {
  const manifest = {};
  for (const f of figures) {
    if (explicitIds && !explicitIds.includes(f.id)) continue;
    const b = builds[f.id];
    if (!b) throw new Error(`内部错误: 未生成 ${f.id}`);
    manifest[f.id] = { ava: b.avaRel, mask: b.maskRel, credit: b.credit, v: b.v };
  }
  return manifest;
}

function buildCreditsMd(builds) {
  const lines = [];
  const builtList = figures.map(f => builds[f.id]).filter(Boolean);
  const realCount = builtList.filter(b => b.kind !== 'placeholder').length;
  const phCount = builtList.filter(b => b.kind === 'placeholder').length;
  const flagshipCount = builtList.filter(b => b.kind === 'flagship').length;
  lines.push('# 人物肖像来源与许可');
  lines.push('');
  lines.push('> 本目录与 `avatars/` 的素材用于教育演示。Commons 文件许可以链接页为准。');
  lines.push(`> 肖像来源分两类: ${realCount} 位公开来源历史人物素材(含 ${flagshipCount} 位旗舰沿用本仓 \`tools/\` 手工标定照片)与 ${phCount} 位离线字母图版占位。`);
  lines.push('');
  lines.push(`## 公开来源肖像(${realCount} 位)`);
  lines.push('');
  for (const f of figures) {
    const b = builds[f.id];
    if (!b) continue;
    if (b.kind === 'flagship') {
      lines.push(`- **${f.name}**(\`${f.id}\`): 本仓素材 \`tools/${FLAGSHIP[f.id].photo}\` 手工标定照片; 掩膜 \`public/${f.id}-mask.png\``);
      continue;
    }
    if (b.kind === 'placeholder') continue;
    const c = credits[f.id] || {};
    if (c.file && c.url) {
      lines.push(`- **${f.name}**(\`${f.id}\`): [${c.file}](${c.url}) · ${c.license}${c.artist ? ' · ' + c.artist : ''}`);
    } else if (c.file) {
      lines.push(`- **${f.name}**(\`${f.id}\`): ${c.file} · ${c.license}${c.artist ? ' · ' + c.artist : ''}`);
    } else {
      lines.push(`- **${f.name}**(\`${f.id}\`): ${b.credit}`);
    }
  }
  lines.push('');
  lines.push(`## 离线字母图版占位(${phCount} 位)`);
  lines.push('');
  lines.push(`以下 ${phCount} 位人物在当前无外网环境下无法获取并核实可用的公有领域/自由许可历史肖像(其中 \`liuhulan\` 原来源为站姿雕像,违反禁止雕像硬规则,已移除原雕像素材输出);为保证 91 位人物资产齐全,由 \`tools/make-portraits.mjs\` 调用确定性程序生成衬线首字母图版头像与星尘掩膜。这些产物是**离线字母图版占位(非历史肖像;待有网络可替换为可核实公版原图)**,不代表人物真实相貌,不是 AI 生成肖像,也不冒充历史照片。`);
  lines.push('');
  for (const f of figures) {
    const b = builds[f.id];
    if (!b || b.kind !== 'placeholder') continue;
    const extra = f.id === 'liuhulan' ? ';原站姿雕像来源违反禁止雕像规则已移除' : '';
    lines.push(`- **${f.name}**(\`${f.id}\`): 离线字母图版占位(首字母 ${PLACEHOLDER[f.id]};非历史肖像;待有网络可替换为可核实公版原图${extra});掩膜 \`public/portraits/${f.id}.png\``);
  }
  return lines.join('\n') + '\n';
}

function manifestSource(manifest) {
  return [
    '/**',
    ' * 生成文件(tools/make-portraits.mjs 产出),勿手改。',
    ' * ava/mask 路径相对 public/;头像为内容哈希文件名 <id>-<sha8>.jpg 以绕过缓存;',
    ' * mask 为按需换装掩膜路径;v 是掩膜缓存串(重画掩膜后递增;旗舰沿用 src/data 对应的 8/4/4/4)。',
    ' */',
    'export const portraits = ' + JSON.stringify(manifest, null, 2) + ';\n'
  ].join('\n');
}

function writePreviewPng(build, outPath) {
  const W = 360 + 128 + 8, H = 450;
  const png = new PNG({ width: W, height: H });
  for (let i = 0; i < W * H; i++) {
    const o = i * 4;
    png.data[o] = 12; png.data[o + 1] = 13; png.data[o + 2] = 16; png.data[o + 3] = 255;
  }
  if (build.mask) {
    for (let y = 0; y < 450; y++) for (let x = 0; x < 360; x++) {
      const v = Math.round(Math.min(1, Math.max(0, build.mask[y * 360 + x])) * 255);
      const o = (y * W + x) * 4;
      png.data[o] = v; png.data[o + 1] = v; png.data[o + 2] = v;
    }
  } else if (build.maskPng) {
    const dec = PNG.sync.read(build.maskPng);
    for (let y = 0; y < 450; y++) for (let x = 0; x < 360; x++) {
      const so = (y * 360 + x) * 4, o = (y * W + x) * 4;
      png.data[o] = dec.data[so]; png.data[o + 1] = dec.data[so + 1]; png.data[o + 2] = dec.data[so + 2];
    }
  }
  const av = decodeImage(build.avatarJpeg);
  const ax = 368;
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const so = (y * 128 + x) * 4, o = (y * W + ax + x) * 4;
    png.data[o] = av.data[so]; png.data[o + 1] = av.data[so + 1]; png.data[o + 2] = av.data[so + 2];
  }
  writeFileSync(outPath, PNG.sync.write(png));
}

/** 写出确定性构建报告与门控报告(供 portrait-qa 复核;无时间戳/随机数) */
function writeAuditReports(builds, manifest) {
  mkdirSync(AUDIT_ROOT, { recursive: true });
  const items = {};
  const gates = {};
  let autoReal = 0, placeholderCount = 0, flagshipCount = 0;
  for (const f of figures) {
    const b = builds[f.id];
    if (!b) continue;
    const item = {
      id: f.id, name: f.name, kind: b.kind, ava: b.avaRel, mask: b.maskRel, v: b.v, credit: b.credit,
      avatarSha256: sha256Hex(b.avatarJpeg),
      maskSha256: b.maskPng ? sha256Hex(b.maskPng) : null,
      ...b.summary
    };
    items[f.id] = item;
    if (b.kind === 'placeholder') placeholderCount++;
    else if (b.kind === 'flagship') flagshipCount++;
    else if (b.kind === 'real') {
      autoReal++;
      const d = b.summary.maskDiag;
      gates[f.id] = {
        type: b.summary.type,
        silhouette: d.silhouette,
        gateAppliesToFinal: d.gateAppliesToFinal,
        finalForegroundLostFrac: d.finalForegroundLostFrac,
        gateRemovedFrac: d.gateRemovedFrac,
        gateRemovedFracPost: d.gateRemovedFracPost,
        initialSubjCount: d.initialSubjCount,
        postGateSubjCount: d.postGateSubjCount,
        gateRemovedCount: d.gateRemovedCount,
        m2m4: d.m2m4,
        shoulderCut: d.shoulderCut,
        needsManualFrame: d.needsManualFrame,
        coverage: d.coverage,
        frame: b.summary.frame,
        sourceFile: b.summary.sourceFile,
        sourceSha256: b.summary.sourceSha256
      };
    }
  }
  const counts = {
    figures: figures.length, real: flagshipCount + autoReal, flagship: flagshipCount,
    placeholders: placeholderCount, autoRealMasks: autoReal, autoMasks: autoReal + placeholderCount,
    manifest: Object.keys(manifest).length
  };
  const buildReport = {
    generatedBy: 'tools/make-portraits.mjs', deterministic: true,
    schema: 2, counts, items
  };
  const gateReport = {
    generatedBy: 'tools/make-portraits.mjs', deterministic: true, maskVersion: MASK_VERSION,
    counts: { autoRealMasks: autoReal, autoMasks: autoReal + placeholderCount, placeholders: placeholderCount, flagship: flagshipCount },
    thresholds: { maxFinalForegroundLost: 0.05, minCoreCoverage: 0.12, maxCoreCoverage: 0.86, maxGateRemovedPost: 0.12 },
    masks: gates
  };
  writeFileSync(join(AUDIT_ROOT, 'build-report.json'), JSON.stringify(buildReport, null, 1) + '\n');
  writeFileSync(join(AUDIT_ROOT, 'gate-report.json'), JSON.stringify(gateReport, null, 1) + '\n');
}

// ---------- 主流程 ----------
const allIds = figures.map(f => f.id);
if (ONLY) {
  // --only: 只写 .zcode/portrait-preview/<id>/ 与摘要,不读写 public/、src/data/portraits.js、CREDITS
  for (const id of ONLY) {
    const f = figures.find(x => x.id === id);
    if (!f) {
      console.error(`× 未知人物 id: ${id}`);
      process.exitCode = 1;
      continue;
    }
    const b = buildOne(f);
    const dir = join(PREVIEW_ROOT, id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'avatar.jpg'), b.avatarJpeg);
    if (b.maskPng) writeFileSync(join(dir, 'mask.png'), b.maskPng);
    if (PREVIEW) writePreviewPng({ ...b, mask: null }, join(dir, 'preview.png'));
    const summary = {
      id, name: b.name, kind: b.kind, ava: b.avaRel, mask: b.maskRel, credit: b.credit, v: b.v,
      avatarBytes: b.avatarJpeg.length, avatarSha256: sha256Hex(b.avatarJpeg),
      maskBytes: b.maskPng ? b.maskPng.length : null,
      maskSha256: b.maskPng ? sha256Hex(b.maskPng) : null,
      ...b.summary
    };
    writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
    console.log(`✓ ${id} -> .zcode/portrait-preview/${id}/ (${b.kind})`);
  }
} else if (PREVIEW) {
  // --preview: 只写 tools/preview-p-<id>.png 核对图,不写任何正式产物
  const models = {};
  for (const f of figures) {
    const b = buildOne(f);
    let mask = null;
    if (b.hasOwnMask) {
      // 保存原始掩膜灰度用于核对图(重新计算成本低,直接从 maskPng 解码)
      const dec = PNG.sync.read(b.maskPng);
      mask = new Float32Array(360 * 450);
      for (let i = 0; i < 360 * 450; i++) mask[i] = dec.data[i * 4] / 255;
    }
    models[f.id] = { ...b, mask };
    writePreviewPng(models[f.id], join(root, 'tools', `preview-p-${f.id}.png`));
  }
  console.log(`预览核对图已生成: tools/preview-p-<id>.png (${figures.length} 张,未写正式产物)`);
} else {
  // 全量事务模式
  let built;
  try {
    mkdirSync(join(root, '.zcode'), { recursive: true });
    if (existsSync(STAGE)) rmSync(STAGE, { recursive: true, force: true });
    mkdirSync(join(STAGE, 'avatars'), { recursive: true });
    mkdirSync(join(STAGE, 'portraits'), { recursive: true });
    built = {};
    for (const f of figures) {
      const b = buildOne(f);
      built[f.id] = b;
      writeFileSync(join(STAGE, 'avatars', basename(b.avaRel)), b.avatarJpeg);
      if (b.maskPng) writeFileSync(join(STAGE, 'portraits', basename(b.maskRel)), b.maskPng);
      console.log(`✓ ${f.id} 头像${b.maskPng ? ' + 掩膜' : '(旗舰沿用既有掩膜)'}${b.kind === 'placeholder' ? ' [离线字母图版占位]' : ''}`);
    }
    const missing = allIds.filter(id => !built[id]);
    if (missing.length) throw new Error(`缺少人物产物: ${missing.join(', ')}`);
    if (Object.keys(built).length !== figures.length) throw new Error(`产物数量 ${Object.keys(built).length} != ${figures.length}`);
    const manifest = buildManifest(built, null, true);
    const manifestKeys = Object.keys(manifest);
    if (manifestKeys.length !== figures.length || manifestKeys.join(',') !== allIds.join(',')) {
      throw new Error('清单顺序或数量与 figures.js 不一致');
    }
    const creditsMd = buildCreditsMd(built);
    writeFileSync(join(STAGE, 'portraits.js'), manifestSource(manifest));
    writeFileSync(join(STAGE, 'CREDITS.md'), creditsMd);

    // 提交阶段:先写临时文件再 rename,失败时不破坏已有正式产物
    const pubAva = join(root, 'public', 'avatars');
    const pubPor = join(root, 'public', 'portraits');
    mkdirSync(pubAva, { recursive: true });
    mkdirSync(pubPor, { recursive: true });
    const wantedAva = new Set(Object.values(manifest).map(p => basename(p.ava)));
    const wantedPor = new Set(Object.values(manifest).filter(p => p.mask && p.mask.startsWith('portraits/')).map(p => basename(p.mask)));
    const tmpTag = `.tmp-${process.pid}`;
    const replaceFile = (srcBuf, dest) => {
      const tmp = dest + tmpTag;
      writeFileSync(tmp, srcBuf);
      renameSync(tmp, dest);
    };
    for (const f of figures) {
      const b = built[f.id];
      replaceFile(b.avatarJpeg, join(pubAva, basename(b.avaRel)));
      if (b.maskPng) replaceFile(b.maskPng, join(pubPor, basename(b.maskRel)));
    }
    replaceFile(readFileSync(join(STAGE, 'portraits.js')), join(root, 'src/data/portraits.js'));
    replaceFile(readFileSync(join(STAGE, 'CREDITS.md')), join(pubPor, 'CREDITS.md'));

    // 清理旧头像/旧哈希/孤儿掩膜(只删图像文件,不删非头像文件)
    let cleanedAva = 0, cleanedPor = 0;
    for (const name of readdirSync(pubAva)) {
      if (wantedAva.has(name)) continue;
      if (/\.(jpe?g|png)$/i.test(name) && !name.startsWith('.')) {
        unlinkSync(join(pubAva, name)); cleanedAva++;
      }
    }
    for (const name of readdirSync(pubPor)) {
      if (wantedPor.has(name)) continue;
      if (/\.png$/i.test(name) && !name.startsWith('.')) {
        unlinkSync(join(pubPor, name)); cleanedPor++;
      }
    }
    rmSync(STAGE, { recursive: true, force: true });
    writeAuditReports(built, manifest);
    console.log(`\n清单 src/data/portraits.js: ${manifestKeys.length} 项;署名 public/portraits/CREDITS.md;审计报告 .zcode/portrait-audit/build-report.json|gate-report.json`);
    console.log(`头像 ${figures.length} 张(87 真实来源 + 4 离线字母图版占位),按需掩膜 ${wantedPor.size} 张,旗舰掩膜 4 张沿用;清理旧头像 ${cleanedAva} 个/旧掩膜孤儿 ${cleanedPor} 个`);
  } catch (e) {
    try { if (existsSync(STAGE)) rmSync(STAGE, { recursive: true, force: true }); } catch { /* ignore */ }
    console.error(`× 肖像生成失败,未提交正式产物: ${e.message}`);
    process.exitCode = 1;
  }
}
