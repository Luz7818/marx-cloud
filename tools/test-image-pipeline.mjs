import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import * as pipeline from './lib/image-pipeline.mjs';
import * as v2 from './lib/portrait-v2.mjs';

assert.equal(typeof pipeline.enhanceFaceDetail, 'function', '面部细节增强函数尚未实现');

const tests = [];
const test = (name, run) => tests.push({ name, run });
const centeredFace = (w, h, rx, ry = rx) => ({
  face: [Math.floor(w / 2) / w, Math.floor(h / 2) / h],
  faceR: [rx / w, ry / h]
});
const gradient = (w, h) => {
  const lum = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) lum[y * w + x] = 0.38 + 0.5 * x / (w - 1);
  return lum;
};
const assertBounded = (mask) => {
  for (const value of mask) assert.ok(value >= 0 && value <= 1, '输出亮度必须保持在 0..1');
};

test('面部椭圆外及羽化边界的每个像素保持不变', () => {
  const w = 25, h = 25;
  const cfg = centeredFace(w, h, 8);
  const lum = gradient(w, h);
  const mask = Float32Array.from(lum, (value, i) => 0.2 + value * 0.5 + i / (w * h) * 0.01);
  const before = mask.slice();
  pipeline.enhanceFaceDetail(mask, lum, w, h, cfg);

  const fx = cfg.face[0] * w, fy = cfg.face[1] * h;
  const rx = cfg.faceR[0] * w, ry = cfg.faceR[1] * h;
  let boundaryPixels = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d2 = ((x - fx) / rx) ** 2 + ((y - fy) / ry) ** 2;
      if (d2 >= 1) {
        assert.equal(mask[y * w + x], before[y * w + x], `椭圆外像素(${x},${y})被修改`);
        if (d2 === 1) boundaryPixels++;
      }
    }
  assert.ok(boundaryPixels > 0, '测试夹具必须覆盖羽化边界像素');
});

test('百分位映射单独恢复宽域影调并压缩高光', () => {
  const w = 25, h = 25;
  const lum = gradient(w, h);
  const mask = new Float32Array(w * h).fill(0.94);
  pipeline.enhanceFaceDetail(mask, lum, w, h, {
    ...centeredFace(w, h, 10),
    fineGain: 0,
    mediumGain: 0
  });
  const faceTones = [];
  for (let y = 8; y <= 16; y++)
    for (let x = 8; x <= 16; x++) faceTones.push(mask[y * w + x]);
  assert.ok(Math.max(...faceTones) - Math.min(...faceTones) > 0.25,
    '百分位映射应恢复原照片中的明暗层次');
  assert.ok(mask[12 * w + 16] < 0.94, '面部高光应使用软肩压缩');
});

test('细尺度暗部恢复独立于百分位映射', () => {
  const w = 41, h = 41, center = 20 * w + 20;
  const lum = gradient(w, h);
  for (let x = 17; x <= 23; x++) lum[20 * w + x] -= 0.12;
  const cfg = { ...centeredFace(w, h, 16), mediumGain: 0 };
  const baseline = new Float32Array(w * h).fill(0.9);
  const detailed = baseline.slice();
  pipeline.enhanceFaceDetail(baseline, lum, w, h, { ...cfg, fineGain: 0 });
  pipeline.enhanceFaceDetail(detailed, lum, w, h, { ...cfg, fineGain: 0.9 });
  assert.ok(detailed[center] < baseline[center] - 0.02,
    '启用细尺度增益应比相同百分位映射基线恢复更多暗部');
});

test('中尺度暗部恢复独立于百分位映射', () => {
  const w = 41, h = 41, center = 20 * w + 20;
  const lum = gradient(w, h);
  for (let y = 17; y <= 23; y++)
    for (let x = 17; x <= 23; x++) lum[y * w + x] -= 0.12;
  const cfg = { ...centeredFace(w, h, 16), fineGain: 0 };
  const baseline = new Float32Array(w * h).fill(0.9);
  const detailed = baseline.slice();
  pipeline.enhanceFaceDetail(baseline, lum, w, h, { ...cfg, mediumGain: 0 });
  pipeline.enhanceFaceDetail(detailed, lum, w, h, { ...cfg, mediumGain: 0.4 });
  assert.ok(detailed[center] < baseline[center] - 0.015,
    '启用中尺度增益应比相同百分位映射基线恢复更多暗部');
});

test('空面部样本是确定性 no-op', () => {
  const w = 25, h = 25;
  const lum = gradient(w, h);
  for (let x = 9; x <= 15; x++) lum[12 * w + x] = 0.05;
  const mask = new Float32Array(w * h).fill(0.02);
  const before = mask.slice();
  pipeline.enhanceFaceDetail(mask, lum, w, h, centeredFace(w, h, 9));
  assert.deepEqual(mask, before, '没有有效面部样本时必须保持输入不变');
});

test('可忽略动态范围的平坦面部是确定性 no-op', () => {
  const w = 25, h = 25;
  const lum = new Float32Array(w * h).fill(0.6);
  const mask = Float32Array.from({ length: w * h }, (_, i) => 0.5 + i / (w * h) * 0.2);
  const before = mask.slice();
  pipeline.enhanceFaceDetail(mask, lum, w, h, centeredFace(w, h, 9));
  assert.deepEqual(mask, before, '平坦面部不能被压向 ped');
});

test('孤立暗噪点不会被负残差放大为黑点', () => {
  const w = 31, h = 31, center = 15 * w + 15;
  const lum = gradient(w, h);
  lum[center] = 0;
  const cfg = centeredFace(w, h, 12);
  const baseline = new Float32Array(w * h).fill(0.94);
  const enhanced = baseline.slice();
  pipeline.enhanceFaceDetail(baseline, lum, w, h, { ...cfg, fineGain: 0, mediumGain: 0 });
  pipeline.enhanceFaceDetail(enhanced, lum, w, h, cfg);
  assert.ok(enhanced[center] >= baseline[center] - 0.02,
    '孤立暗噪点的细节修正应被抑制而非依赖最终 clamp');
  assertBounded(enhanced);
});

test('注入历史自动模糊口径时结果确定且有界', () => {
  const w = 17, h = 25;
  const lum = gradient(w, h);
  for (let x = 6; x <= 10; x++) lum[8 * w + x] -= 0.1;
  const calls = [];
  const historicalBlur = (src, width, height, radius) => {
    calls.push(radius);
    return pipeline.boxBlur(src, width, height, radius, {
      yTop: Math.min(width, height),
      yLo: width - 1
    });
  };
  const cfg = {
    face: [8 / w, 8 / h],
    faceR: [6 / w, 7 / h],
    blur: historicalBlur
  };
  const first = new Float32Array(w * h).fill(0.91);
  const second = first.slice();
  pipeline.enhanceFaceDetail(first, lum, w, h, cfg);
  pipeline.enhanceFaceDetail(second, lum, w, h, cfg);
  assert.deepEqual(calls, [2, 8, 2, 8], '共享阶段必须按原半径调用注入的历史模糊');
  assert.deepEqual(second, first, '历史自动模糊路径必须逐值确定');
  assertBounded(first);
});


// ---------- v2 管线测试(旧用例全部保留在上方) ----------

const makeSample = (w, h, paint) => {
  const r = new Float32Array(w * h), g = new Float32Array(w * h), b = new Float32Array(w * h);
  const lum = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = paint(x, y, w, h);
      const i = y * w + x;
      r[i] = c[0]; g[i] = c[1]; b[i] = c[2];
      lum[i] = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    }
  }
  return { r, g, b, lum, w, h };
};

const inEllipse = (x, y, cx, cy, rx, ry) => {
  const u = (x - cx) / rx, v = (y - cy) / ry;
  return u * u + v * v <= 1;
};

/** 合成一张干净背景 + 椭圆脸 + 五官暗带 + 深色肩部的肖像样张 */
const paintedPortrait = (w, h, { bg = [0.8, 0.8, 0.76], skin = [0.72, 0.54, 0.42], dark = [0.16, 0.15, 0.16], stripes = false } = {}) => makeSample(w, h, (x, y) => {
  const u = x / (w - 1), v = y / (h - 1);
  let c = [bg[0] - 0.05 * u, bg[1] - 0.05 * u, bg[2] - 0.04 * u];
  if (stripes && Math.floor(x / 14) % 2 === 0) c = [c[0] - 0.06, c[1] - 0.06, c[2] - 0.05];
  if (v > 0.66 && Math.abs(u - 0.5) < 0.19 + 0.28 * (v - 0.66)) c = dark;
  if (v > 0.54 && v <= 0.68 && Math.abs(u - 0.5) < 0.10) c = skin;
  if (inEllipse(u, v, 0.5, 0.34, 0.21, 0.25)) c = dark;
  if (inEllipse(u, v, 0.5, 0.43, 0.135, 0.20)) c = skin;
  if (inEllipse(u, v, 0.5, 0.39, 0.105, 0.018)) c = [skin[0] * 0.35, skin[1] * 0.35, skin[2] * 0.35];
  if (inEllipse(u, v, 0.438, 0.40, 0.032, 0.016) || inEllipse(u, v, 0.562, 0.40, 0.032, 0.016)) c = [0.12, 0.1, 0.1];
  if (inEllipse(u, v, 0.5, 0.46, 0.016, 0.045)) c = [skin[0] * 0.72, skin[1] * 0.72, skin[2] * 0.72];
  if (inEllipse(u, v, 0.5, 0.512, 0.05, 0.014)) c = [0.28, 0.16, 0.15];
  return c;
});

const FACE360 = { cx: 0.5, cy: 0.42, rx: 0.19, ry: 0.22 };
const FACE128 = { cx: 0.5, cy: 0.42, rx: 0.19, ry: 0.22 };

test('v2 boxBlurFull 完整列写入不截断高图底部且与暴力卷积一致', () => {
  const w = 64, h = 520, r = 3;
  const src = new Float32Array(w * h).fill(0.25);
  for (let x = 0; x < w; x++) src[(h - 6) * w + x] = 0.95;
  const out = v2.boxBlurFull(src, w, h, r);
  assert.equal(out.length, w * h);
  assert.ok(out[(h - 1) * w + 5] >= 0.24, '底部行必须被写入,不能像旧口径在 min(w,h) 以下截零');
  assert.ok(out[(h - 5) * w + 5] > 0.27, '近底部脉冲必须影响底部邻域');
  assert.equal(out[0], 0.25, '常量边界区域保持常量');
  const sw = 9, sh = 7, sr = 2;
  const s2 = new Float32Array(sw * sh);
  for (let i = 0; i < s2.length; i++) s2[i] = ((i * 37) % 23) / 23;
  const got = v2.boxBlurFull(s2, sw, sh, sr);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let acc = 0, cnt = 0;
    for (let dy = -sr; dy <= sr; dy++) for (let dx = -sr; dx <= sr; dx++) {
      acc += s2[Math.min(sh - 1, Math.max(0, y + dy)) * sw + Math.min(sw - 1, Math.max(0, x + dx))];
      cnt++;
    }
    assert.ok(Math.abs(got[y * sw + x] - acc / cnt) < 1e-6, `boxBlurFull 与参考不一致 (${x},${y})`);
  }
});

test('v2 合成夹具: 背景/边框清理干净、单一头肩轮廓、脸部结构可辨', () => {
  const w = 360, h = 450;
  const sample = paintedPortrait(w, h, { stripes: true });
  const r = v2.buildMaskV2(sample, FACE360, v2.PROFILES.photo);
  const { mask } = r;
  let min = Infinity, max = -Infinity;
  for (const v of mask) { if (v < min) min = v; if (v > max) max = v; }
  assert.ok(min >= 0 && max <= 1, '掩膜值域必须在 0..1');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const corner = (x < w * 0.10 || x >= w * 0.90) && (y < h * 0.10 || y >= h * 0.90);
    if (corner) assert.equal(mask[y * w + x], 0, `四角残留 (${x},${y})`);
    if (y >= Math.ceil(h * 0.97)) assert.equal(mask[y * w + x], 0, `底部 3% 必须为空 (${x},${y})`);
    if (x < 4 || x >= w - 4 || y < 4) assert.equal(mask[y * w + x], 0, `外框残留 (${x},${y})`);
  }
  const q = v2.maskQuality(mask, w, h);
  assert.ok(q.coverage >= 0.20 && q.coverage <= 0.75, `覆盖率应在合理区间,得到 ${q.coverage}`);
  assert.ok(q.stdActive >= 0.15, '主体密度不能是一块平色');
  assert.ok(q.hfRatio <= 0.45, `干净照片不该出现雪花高频,得到 ${q.hfRatio}`);
  let s = 0, s2 = 0, n = 0;
  for (let y = 120; y < 270; y++) for (let x = 130; x < 230; x++) {
    const v = mask[y * w + x]; s += v; s2 += v * v; n++;
  }
  const mean = s / n, sd = Math.sqrt(Math.max(0, s2 / n - mean * mean));
  assert.ok(mean > 0.35, `脸区密度过低 ${mean}`);
  assert.ok(sd > 0.09, `脸区缺少五官结构对比 ${sd}`);
  assert.ok(r.diag.extraBigComponents === 0, '干净单人样张不应触发多主体告警');
});

test('v2 合成夹具: 暗脸提亮与过曝脸不洗白', () => {
  const w = 128, h = 128;
  const darkSkin = [0.16, 0.13, 0.11];
  const darkSample = makeSample(w, h, (x, y) => {
    const u = x / (w - 1), v = y / (h - 1);
    if (inEllipse(u, v, 0.5, 0.43, 0.16, 0.22)) {
      if (inEllipse(u, v, 0.438, 0.40, 0.032, 0.018) || inEllipse(u, v, 0.562, 0.40, 0.032, 0.018)) return [0.03, 0.025, 0.025];
      if (inEllipse(u, v, 0.5, 0.512, 0.055, 0.016)) return [0.05, 0.03, 0.03];
      return darkSkin;
    }
    return [0.035, 0.035, 0.04];
  });
  const avDark = v2.buildAvatarV2(darkSample, FACE128, v2.PROFILES.oldphoto);
  const decDark = v2.decodeImage(avDark.jpeg);
  let m = 0, under = 0;
  for (let i = 0; i < w * h; i++) {
    const l = 0.299 * decDark.data[i * 4] + 0.587 * decDark.data[i * 4 + 1] + 0.114 * decDark.data[i * 4 + 2];
    m += l; if (l <= 16) under++;
  }
  m /= w * h; under /= w * h;
  assert.ok(m > 75, `暗脸源输出平均亮度应提升,得到 ${m}`);
  assert.ok(under < 0.35, `暗脸源不应大面积死黑,得到 ${under}`);
  const darkMaskSample = makeSample(360, 450, (x, y) => {
    const u = x / 359, v = y / 449;
    if (inEllipse(u, v, 0.5, 0.43, 0.135, 0.20)) {
      if (inEllipse(u, v, 0.438, 0.40, 0.032, 0.016) || inEllipse(u, v, 0.562, 0.40, 0.032, 0.016)) return [0.03, 0.03, 0.03];
      if (inEllipse(u, v, 0.5, 0.512, 0.05, 0.014)) return [0.04, 0.03, 0.03];
      return [0.15, 0.12, 0.10];
    }
    return [0.04, 0.04, 0.045];
  });
  const dm = v2.buildMaskV2(darkMaskSample, FACE360, v2.PROFILES.oldphoto);
  const dq = v2.maskQuality(dm.mask, 360, 450);
  assert.ok(dq.meanActive > 0.25, `暗脸掩膜有效密度应被恢复,得到 ${dq.meanActive}`);
  assert.ok(dq.stdActive > 0.10, '暗脸掩膜仍要有层次');

  const brightSkin = [0.985, 0.975, 0.965];
  const brightSample = makeSample(w, h, (x, y) => {
    const u = x / (w - 1), v = y / (h - 1);
    if (inEllipse(u, v, 0.5, 0.43, 0.16, 0.22)) {
      if (inEllipse(u, v, 0.438, 0.40, 0.032, 0.018) || inEllipse(u, v, 0.562, 0.40, 0.032, 0.018)) return [0.86, 0.84, 0.84];
      if (inEllipse(u, v, 0.5, 0.512, 0.055, 0.016)) return [0.88, 0.84, 0.84];
      return brightSkin;
    }
    return [0.92, 0.92, 0.92];
  });
  const avBright = v2.buildAvatarV2(brightSample, FACE128, v2.PROFILES.photo);
  const decB = v2.decodeImage(avBright.jpeg);
  let over = 0;
  for (let i = 0; i < w * h; i++) {
    const l = 0.299 * decB.data[i * 4] + 0.587 * decB.data[i * 4 + 1] + 0.114 * decB.data[i * 4 + 2];
    if (l >= 245) over++;
  }
  assert.ok(over / (w * h) <= 0.10, `过曝脸头像不应洗白,over245=${over / (w * h)}`);
  const brightMaskSample = makeSample(360, 450, (x, y) => {
    const u = x / 359, v = y / 449;
    if (inEllipse(u, v, 0.5, 0.43, 0.135, 0.20)) {
      if (inEllipse(u, v, 0.438, 0.40, 0.032, 0.016) || inEllipse(u, v, 0.562, 0.40, 0.032, 0.016)) return [0.82, 0.8, 0.8];
      if (inEllipse(u, v, 0.5, 0.512, 0.05, 0.014)) return [0.84, 0.8, 0.8];
      return brightSkin;
    }
    return [0.94, 0.94, 0.94];
  });
  const bm = v2.buildMaskV2(brightMaskSample, FACE360, v2.PROFILES.photo);
  let blown = 0, faceN = 0;
  for (let y = 90; y < 300; y++) for (let x = 120; x < 240; x++) {
    if (!inEllipse(x / 359, y / 449, 0.5, 0.42, 0.16, 0.24)) continue;
    faceN++; if (bm.mask[y * 360 + x] >= 0.97) blown++;
  }
  assert.ok(blown / faceN <= 0.38, `过曝脸掩膜不应出现成片纯白 blown=${blown / faceN}`);
});

test('v2 合成夹具: 版画排线被压噪而不是放大成雪花', () => {
  const w = 360, h = 450;
  const sample = makeSample(w, h, (x, y) => {
    const u = x / (w - 1), v = y / (h - 1);
    const hatch = 0.5 + 0.5 * Math.sin((x + y * 0.7) * 1.45);
    let base = 0.86 + 0.03 * Math.sin(y * 0.11);
    if (v > 0.66 && Math.abs(u - 0.5) < 0.5) base = 0.42 + 0.28 * hatch;
    if (inEllipse(u, v, 0.5, 0.34, 0.21, 0.25)) base = 0.36 + 0.22 * hatch;
    if (inEllipse(u, v, 0.5, 0.43, 0.135, 0.20)) {
      base = 0.72 + 0.16 * hatch;
      if (inEllipse(u, v, 0.438, 0.40, 0.032, 0.018) || inEllipse(u, v, 0.562, 0.40, 0.032, 0.018)) base = 0.2;
      if (inEllipse(u, v, 0.5, 0.512, 0.05, 0.014)) base = 0.25;
    }
    return [base, base * 0.98, base * 0.94];
  });
  const eng = v2.buildMaskV2(sample, FACE360, v2.PROFILES.engraving);
  const q = v2.maskQuality(eng.mask, w, h);
  assert.ok(q.hfRatio <= 0.38, `版画掩膜高频残差应受限,得到 ${q.hfRatio}`);
  assert.ok(q.coverage >= 0.20 && q.coverage <= 0.75);
  assert.ok(q.stdActive > 0.09, '版画掩膜仍需保持明暗层次');
});

test('v2 合成夹具: 多主体/第二人被诊断检出(needsManualFrame)', () => {
  const w = 360, h = 450;
  const sample = makeSample(w, h, (x, y) => {
    const u = x / (w - 1), v = y / (h - 1);
    let c = [0.5, 0.5, 0.5];
    if (v > 0.62 && Math.abs(u - 0.5) < 0.22 + 0.2 * (v - 0.62)) c = [0.2, 0.22, 0.26];
    if (inEllipse(u, v, 0.5, 0.42, 0.14, 0.2)) c = [0.8, 0.62, 0.5];
    if (u > 0.05 && u < 0.18 && v > 0.50 && v < 0.72) c = [0.12, 0.10, 0.14];
    return c;
  });
  const r = v2.buildMaskV2(sample, FACE360, v2.PROFILES.photo);
  assert.ok(r.diag.extraBigComponents >= 1, `应检出额外大连通块,得到 ${r.diag.extraBigComponents}`);
  assert.equal(r.diag.needsManualFrame, true, '多主体必须标记 needsManualFrame');
});

test('v2 切肩线随脸框缩放平移、底部 3% 为空且不删真实肩部', () => {
  const w = 360, h = 450;
  const base = { cx: 0.5, cy: 0.42, rx: 0.19, ry: 0.22 };
  const small = { cx: 0.56, cy: 0.36, rx: 0.14, ry: 0.15 };
  const A = v2.buildSilhouetteTemplate(base, w, h, v2.PROFILES.photo);
  const B = v2.buildSilhouetteTemplate(small, w, h, v2.PROFILES.photo);
  const expectY = (f) => Math.min(h * 0.955, (f.cy + f.ry) * h + v2.PROFILES.photo.cutK * (2 * f.ry * h));
  assert.ok(Math.abs(A.yCut - expectY(base)) < 1e-6, '切肩线必须由人脸框几何推导');
  assert.ok(Math.abs(B.yCut - expectY(small)) < 1e-6);
  assert.ok(B.yCut < A.yCut - 10, '脸框变化时切肩线必须随动,不是固定行清零');
  for (const [sil, f] of [[A, base], [B, small]]) {
    let cx = 0, mass = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = sil.alpha[y * w + x];
      assert.ok(a >= 0 && a <= 1);
      if (y >= Math.ceil(h * 0.97)) assert.equal(a, 0, '底部 3% 必须为空');
      if (a > 0) { cx += x * a; mass += a; }
    }
    assert.ok(mass > 0);
    assert.ok(Math.abs(cx / mass / w - f.cx) < 0.05, '轮廓质心应跟随脸框水平位置');
    const facePix = sil.alpha[Math.round(f.cy * h) * w + Math.round(f.cx * w)];
    assert.ok(facePix > 0.9, '脸部中心必须为实心');
    const shY = Math.round(Math.min(h - 10, (f.cy + f.ry) * h + 0.06 * 2 * f.ry * h + 0.35 * (v2.PROFILES.photo.cutK * 2 * f.ry * h)));
    assert.ok(sil.alpha[shY * w + Math.round(f.cx * w)] > 0.5, '肩部中心不应被误删');
  }
  assert.ok(Math.abs(A.alpha[Math.round(0.75 * h) * w + 100] - B.alpha[Math.round(0.75 * h) * w + 100]) > 1e-3, '轮廓应随脸框平移变化');
});

test('v2 几何解析与覆盖表源指纹校验', () => {
  const g = v2.computeGeometry(421, 562, null);
  const maskAspect = (g.mask.frame.x1 - g.mask.frame.x0) / (g.mask.frame.y1 - g.mask.frame.y0);
  const avaAspect = (g.avatar.frame.x1 - g.avatar.frame.x0) / (g.avatar.frame.y1 - g.avatar.frame.y0);
  assert.ok(Math.abs(maskAspect - 0.8) < 1e-6, `掩膜取景应为 4:5,得到 ${maskAspect}`);
  assert.ok(Math.abs(avaAspect - 1) < 1e-6, '头像取景应为 1:1(不拉伸)');
  assert.ok(g.mask.frame.x0 >= 0 && g.mask.frame.y0 >= 0 && g.mask.frame.x1 <= 421 && g.mask.frame.y1 <= 562);
  assert.ok(g.avatar.frame.x0 >= 0 && g.avatar.frame.y0 >= 0 && g.avatar.frame.x1 <= 421 && g.avatar.frame.y1 <= 562);
  const buf = Buffer.from('fixture-source-bytes');
  const sha = v2.sha256Hex(buf);
  const okOv = { sourceFile: 'x.jpg', sourceSha256: sha, sourceWidth: 10, sourceHeight: 20, face: [0.5, 0.4], faceR: [0.1, 0.15], type: 'photo', reason: 'fixture' };
  assert.doesNotThrow(() => v2.validateOverride('x', okOv, buf, { w: 10, h: 20 }));
  assert.throws(() => v2.validateOverride('x', { ...okOv, sourceSha256: '0'.repeat(64) }, buf, { w: 10, h: 20 }), /SHA-256/);
  assert.throws(() => v2.validateOverride('x', { ...okOv, sourceWidth: 11 }, buf, { w: 10, h: 20 }), /宽/);
  assert.throws(() => v2.validateOverride('x', { ...okOv, bgTol: 0.2 }, buf, { w: 10, h: 20 }), /不允许的字段/);
  assert.throws(() => v2.validateOverride('x', { ...okOv, type: 'magic' }, buf, { w: 10, h: 20 }), /type/);
});

test('v2 离线字母图版占位: 规格、确定性、清晰字母徽记', () => {
  const p1 = v2.buildLetterPlate('winstanley', 'W');
  const p2 = v2.buildLetterPlate('winstanley', 'W');
  const pD = v2.buildLetterPlate('dezamy', 'D');
  const pJ = v2.buildLetterPlate('jiangzhujun', 'J');
  assert.ok(Buffer.compare(p1.avatarJpeg, p2.avatarJpeg) === 0, '占位头像必须逐字节确定');
  assert.ok(Buffer.compare(p1.maskPng, p2.maskPng) === 0, '占位掩膜必须逐字节确定');
  assert.notEqual(p1.avatarJpeg.toString('base64'), pD.avatarJpeg.toString('base64'));
  assert.notEqual(pD.maskPng.toString('base64'), pJ.maskPng.toString('base64'));
  const av = v2.decodeImage(p1.avatarJpeg);
  assert.equal(av.w, 128); assert.equal(av.h, 128);
  const dec = PNG.sync.read(p1.maskPng);
  assert.equal(dec.width, 360); assert.equal(dec.height, 450);
  let active = 0, bright = 0, ring = 0;
  for (let y = 0; y < 450; y++) for (let x = 0; x < 360; x++) {
    const o = (y * 360 + x) * 4;
    assert.equal(dec.data[o], dec.data[o + 1]); assert.equal(dec.data[o], dec.data[o + 2]);
    assert.equal(dec.data[o + 3], 255);
    const v = dec.data[o] / 255;
    if (v > 8 / 255) active++;
    if (v > 0.85 && x > 90 && x < 270 && y > 60 && y < 330) bright++;
    if (y >= Math.ceil(450 * 0.97) && v > 0) assert.fail('占位掩膜底部 3% 必须为空');
    if ((x < 20 || x > 339 || y < 20) && v > 0) assert.fail('占位掩膜四角/外框必须为空');
    const d = Math.hypot(x + 0.5 - 180, y + 0.5 - 450 * 0.42);
    if (Math.abs(d - 136) <= 5 && v > 0.5) ring++;
  }
  const cov = active / (360 * 450);
  assert.ok(cov > 0.20 && cov < 0.70, `占位掩膜覆盖率异常 ${cov}`);
  assert.ok(bright > 500, '字母笔画必须有足够高亮像素供星尘聚合成形');
  assert.ok(ring > 500, '圆章双环应可见');
});

test('v2 掩膜与头像重复调用逐字节确定', () => {
  const w = 360, h = 450;
  const sample = paintedPortrait(w, h);
  const a = v2.buildMaskV2(sample, FACE360, v2.PROFILES.photo);
  const b = v2.buildMaskV2(sample, FACE360, v2.PROFILES.photo);
  for (let i = 0; i < a.mask.length; i++) assert.equal(a.mask[i], b.mask[i]);
  const s128 = paintedPortrait(128, 128);
  const av1 = v2.buildAvatarV2(s128, FACE128, v2.PROFILES.photo);
  const av2 = v2.buildAvatarV2(s128, FACE128, v2.PROFILES.photo);
  assert.ok(Buffer.compare(av1.jpeg, av2.jpeg) === 0, '头像生成必须确定性');
  assert.ok(av1.jpeg.length >= 1024 && av1.jpeg.length <= 24576);
});


test('v2 合成夹具: 低清模糊老照片可恢复可用掩膜与头像(不依赖新依赖)', () => {
  const sw = 90, sh = 120;
  const sm = paintedPortrait(sw, sh, { skin: [0.56, 0.44, 0.36], dark: [0.14, 0.13, 0.14] });
  const rgba = new Uint8Array(sw * sh * 4);
  for (let i = 0; i < sw * sh; i++) {
    rgba[i * 4] = Math.round(sm.r[i] * 255);
    rgba[i * 4 + 1] = Math.round(sm.g[i] * 255);
    rgba[i * 4 + 2] = Math.round(sm.b[i] * 255);
    rgba[i * 4 + 3] = 255;
  }
  const src = { w: sw, h: sh, data: rgba };
  const upMask = v2.resampleImage(src, sw, sh, { x0: 0, y0: 0, x1: sw, y1: sh }, 360, 450);
  const m = v2.buildMaskV2(upMask, FACE360, v2.PROFILES.oldphoto);
  const q = v2.maskQuality(m.mask, 360, 450);
  assert.ok(q.coverage > 0.20 && q.coverage < 0.75, `低清源掩膜覆盖率异常 ${q.coverage}`);
  assert.ok(q.stdActive > 0.10, '低清源掩膜仍要保留脸部结构');
  assert.ok(q.hfRatio <= 0.38, '低清源掩膜不应被噪点/锐化拉成雪花');
  for (let y = Math.ceil(450 * 0.97); y < 450; y++) for (let x = 0; x < 360; x++) assert.equal(m.mask[y * 360 + x], 0);
  const upAva = v2.resampleImage(src, sw, sh, { x0: 0, y0: 0, x1: sw, y1: sh }, 128, 128);
  const av = v2.buildAvatarV2(upAva, FACE128, v2.PROFILES.oldphoto);
  const dec = v2.decodeImage(av.jpeg);
  let mean = 0, mean2 = 0;
  for (let i = 0; i < 128 * 128; i++) {
    const l = 0.299 * dec.data[i * 4] + 0.587 * dec.data[i * 4 + 1] + 0.114 * dec.data[i * 4 + 2];
    mean += l; mean2 += l * l;
  }
  mean /= 128 * 128; const std = Math.sqrt(Math.max(0, mean2 / (128 * 128) - mean * mean));
  assert.ok(mean > 70 && mean < 195, `低清源头像亮度应可用,得到 ${mean}`);
  assert.ok(std > 30, `低清源头像仍需层次,得到 ${std}`);
});

const failures = [];
for (const { name, run } of tests) {
  try { run(); }
  catch (error) { failures.push(`${name}: ${error.message}`); }
}
if (failures.length) throw new Error(`图像管线测试失败:\n- ${failures.join('\n- ')}`);
console.log('图像管线测试通过');
