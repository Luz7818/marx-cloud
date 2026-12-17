/**
 * 肖像资产管线 v2 (确定性,零新依赖)。
 *
 * 与旧管线隔离:
 *   - 旧 tools/lib/image-pipeline.mjs 的默认行为与 tools/prepare-mask.mjs 的旗舰掩膜口径保持不变;
 *   - v2 使用完整列盒式模糊 boxBlurFull(修复旧 make-portraits 在 >360 行底部截零的问题);
 *   - 背景分割以边界环带聚类 + 边界连通泛洪为主体,不再使用固定面部椭圆保护与全局背景投票;
 *   - 取景与切肩线完全由同一人脸框几何推导,头像与掩膜共享同一源空间人脸框;
 *   - 影调按人脸区统计做软肩压缩与受限细节增强,版画/老照片用命名 profile 抑制排线与颗粒。
 *
 * 所有导出函数对相同输入确定:无随机数,无时间戳。
 */
import { decode as decodeJpeg, encode as encodeJpeg } from 'jpeg-js';
import { PNG } from 'pngjs';
import { createHash } from 'node:crypto';
import { clamp, smooth } from './image-pipeline.mjs';

export const MASK_W = 360;
export const MASK_H = 450;
export const AVA_SIZE = 128;
export const MASK_VERSION = 5;
export const AVA_JPEG_QUALITY = 88;

/** 命名 profile 参数(冻结常量;覆盖表不允许逐人改写这些旋钮) */
export const PROFILES = Object.freeze({
  photo: Object.freeze({
    name: 'photo', silhouette: 'template',
    segSmoothR: 2, bgK: 4, bgSigma: 2.6, bgTolMin: 0.045, bgTolMax: 0.12,
    morphOpen: 1, morphClose: 2,
    extraSmooth: 0.20, medianMix: 0,
    denoise: 0.22, detailGain: 0.88, lowR: 10, midGain: 0.25, midR: 20, hpLimit: 0.085, faceBoostMax: 1.35, maxGain: 3.2,
    highlightKnee: 0.82, gamma: 1.04, ped: 0.14,
    faceFrac: 0.44, cutK: 0.66, fadeFrac: 0.035,
    avatarDenoise: 0, avatarSharpen: 0.62, avatarMidSharpen: 0.25, avatarGainMax: 2.2, avatarDesat: 0.15, avatarFaceFrac: 0.50
  }),
  engraving: Object.freeze({
    name: 'engraving', silhouette: 'template',
    segSmoothR: 3, bgK: 4, bgSigma: 3.0, bgTolMin: 0.05, bgTolMax: 0.14,
    morphOpen: 1, morphClose: 2,
    extraSmooth: 0.58, medianMix: 0,
    denoise: 0.62, detailGain: 0.34, lowR: 14, midGain: 0.12, midR: 24, hpLimit: 0.032, faceBoostMax: 1.20, maxGain: 2.8,
    highlightKnee: 0.78, gamma: 1.0, ped: 0.18,
    faceFrac: 0.44, cutK: 0.66, fadeFrac: 0.035,
    avatarDenoise: 0.32, avatarSharpen: 0.34, avatarMidSharpen: 0.15, avatarGainMax: 2.1, avatarDesat: 0.35, avatarFaceFrac: 0.52
  }),
  oldphoto: Object.freeze({
    name: 'oldphoto', silhouette: 'template',
    segSmoothR: 2, bgK: 4, bgSigma: 2.8, bgTolMin: 0.045, bgTolMax: 0.12,
    morphOpen: 1, morphClose: 2,
    extraSmooth: 0.10, medianMix: 0.85,
    denoise: 0.36, detailGain: 0.88, lowR: 8, midGain: 0.75, midR: 20, hpLimit: 0.115, faceBoostMax: 2.8, maxGain: 3.0,
    highlightKnee: 0.78, gamma: 0.82, ped: 0.16,
    faceFrac: 0.45, cutK: 0.64, fadeFrac: 0.035,
    avatarDenoise: 0.20, avatarSharpen: 0.85, avatarMidSharpen: 0.55, avatarGainMax: 2.2, avatarDesat: 0.45, avatarFaceFrac: 0.56
  }),
  oldphotoBgClean: Object.freeze({
    name: 'oldphotoBgClean', silhouette: 'template', avatarBgClean: true,
    segSmoothR: 2, bgK: 4, bgSigma: 2.8, bgTolMin: 0.045, bgTolMax: 0.12,
    morphOpen: 1, morphClose: 2,
    extraSmooth: 0.10, medianMix: 0.85,
    denoise: 0.36, detailGain: 0.88, lowR: 8, midGain: 0.75, midR: 20, hpLimit: 0.115, faceBoostMax: 2.8, maxGain: 3.0,
    highlightKnee: 0.78, gamma: 0.82, ped: 0.16,
    faceFrac: 0.45, cutK: 0.64, fadeFrac: 0.035,
    avatarDenoise: 0.20, avatarSharpen: 0.85, avatarMidSharpen: 0.55, avatarGainMax: 2.2, avatarDesat: 0.45, avatarFaceFrac: 0.56
  }),
  oldphotoHeadClean: Object.freeze({
    name: 'oldphotoHeadClean', silhouette: 'template', avatarBgClean: true,
    trimHeadBg: true, trimBodyBg: false, trimFloodRatio: 2.2, trimFloodAll: true,
    trimInnerX: 0.78, trimInnerY: 1.02, trimHeadFry: 1.0, trimCleanLargest: true, shoulderGrow: 0.95,
    segSmoothR: 2, bgK: 1, bgSigma: 3.6, bgTolMin: 0.10, bgTolMax: 0.22,
    morphOpen: 1, morphClose: 2,
    extraSmooth: 0.24, medianMix: 0.92,
    denoise: 0.46, detailGain: 0.76, lowR: 8, midGain: 0.55, midR: 20, hpLimit: 0.095, faceBoostMax: 2.8, maxGain: 3.0,
    highlightKnee: 0.78, gamma: 0.82, ped: 0.16,
    faceFrac: 0.45, cutK: 0.64, fadeFrac: 0.035,
    avatarDenoise: 0.20, avatarSharpen: 0.85, avatarMidSharpen: 0.55, avatarGainMax: 2.2, avatarDesat: 0.45, avatarFaceFrac: 0.56
  }),
  photoSoft: Object.freeze({
    name: 'photoSoft', silhouette: 'template',
    segSmoothR: 2, bgK: 4, bgSigma: 2.6, bgTolMin: 0.045, bgTolMax: 0.12,
    morphOpen: 1, morphClose: 2,
    extraSmooth: 0.34, medianMix: 0,
    denoise: 0.34, detailGain: 0.74, lowR: 10, midGain: 0.12, midR: 20, hpLimit: 0.066, faceBoostMax: 1.35, maxGain: 3.2,
    highlightKnee: 0.82, gamma: 1.04, ped: 0.14,
    faceFrac: 0.44, cutK: 0.66, fadeFrac: 0.035,
    avatarDenoise: 0, avatarSharpen: 0.62, avatarMidSharpen: 0.25, avatarGainMax: 2.2, avatarDesat: 0.15, avatarFaceFrac: 0.50
  }),
  oldphotoTight: Object.freeze({
    name: 'oldphotoTight', silhouette: 'template', shoulderGrow: 0.80,
    segSmoothR: 2, bgK: 4, bgSigma: 2.8, bgTolMin: 0.045, bgTolMax: 0.12,
    morphOpen: 1, morphClose: 2,
    extraSmooth: 0.10, medianMix: 0.85,
    denoise: 0.36, detailGain: 0.88, lowR: 8, midGain: 0.75, midR: 20, hpLimit: 0.115, faceBoostMax: 2.8, maxGain: 3.0,
    highlightKnee: 0.78, gamma: 0.82, ped: 0.16,
    faceFrac: 0.45, cutK: 0.64, fadeFrac: 0.035,
    avatarDenoise: 0.20, avatarSharpen: 0.85, avatarMidSharpen: 0.55, avatarGainMax: 2.2, avatarDesat: 0.45, avatarFaceFrac: 0.56
  }),
  oldphotoBgCleanTight: Object.freeze({
    name: 'oldphotoBgCleanTight', silhouette: 'template', avatarBgClean: true, shoulderGrow: 0.62,
    segSmoothR: 2, bgK: 4, bgSigma: 2.8, bgTolMin: 0.045, bgTolMax: 0.12,
    morphOpen: 1, morphClose: 2,
    extraSmooth: 0.10, medianMix: 0.85,
    denoise: 0.36, detailGain: 0.88, lowR: 8, midGain: 0.75, midR: 20, hpLimit: 0.115, faceBoostMax: 2.8, maxGain: 3.0,
    highlightKnee: 0.78, gamma: 0.82, ped: 0.16,
    faceFrac: 0.45, cutK: 0.64, fadeFrac: 0.035,
    avatarDenoise: 0.20, avatarSharpen: 0.85, avatarMidSharpen: 0.55, avatarGainMax: 2.2, avatarDesat: 0.45, avatarFaceFrac: 0.56
  }),
  profile: Object.freeze({
    name: 'profile', silhouette: 'template',
    segSmoothR: 2, bgK: 4, bgSigma: 2.6, bgTolMin: 0.045, bgTolMax: 0.12,
    morphOpen: 1, morphClose: 2,
    extraSmooth: 0.20, medianMix: 0,
    denoise: 0.20, detailGain: 0.86, lowR: 10, midGain: 0.25, midR: 20, hpLimit: 0.085, faceBoostMax: 1.35, maxGain: 3.0,
    highlightKnee: 0.82, gamma: 1.04, ped: 0.14,
    faceFrac: 0.45, cutK: 0.66, fadeFrac: 0.035,
    avatarDenoise: 0.05, avatarSharpen: 0.62, avatarMidSharpen: 0.30, avatarGainMax: 2.2, avatarDesat: 0.15, avatarFaceFrac: 0.52
  })
});

const PROFILE_TYPES = new Set(Object.keys(PROFILES));

// ---------- 哈希与编解码 ----------

export function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

/** 解码 JPEG/PNG 为 RGBA {w,h,data}; 不支持则抛错 */
export function decodeImage(buf) {
  if (!buf || buf.length < 4) throw new Error('图像数据为空或过短');
  if (buf[0] === 0xFF && buf[1] === 0xD8) {
    const j = decodeJpeg(buf, { useTArray: true, maxMemoryUsageInMB: 2048 });
    if (!j || !(j.width > 0) || !(j.height > 0)) throw new Error('JPEG 解码失败');
    return { w: j.width, h: j.height, data: j.data };
  }
  if (buf[0] === 0x89 && buf[1] === 0x50) {
    const p = PNG.sync.read(buf);
    if (!p || !(p.width > 0) || !(p.height > 0)) throw new Error('PNG 解码失败');
    return { w: p.width, h: p.height, data: p.data };
  }
  throw new Error('不支持的图像格式(需 JPEG/PNG)');
}

export function encodeJpegRgba(rgba, w, h, quality = AVA_JPEG_QUALITY) {
  return Buffer.from(encodeJpeg({ data: rgba, width: w, height: h }, quality).data);
}

export function grayToPng(gray, w, h) {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) {
    const b = Math.round(clamp(gray[i], 0, 1) * 255);
    const o = i * 4;
    png.data[o] = b;
    png.data[o + 1] = b;
    png.data[o + 2] = b;
    png.data[o + 3] = 255;
  }
  return PNG.sync.write(png);
}

// ---------- 完整列盒式模糊 ----------

/**
 * 完整列盒式模糊:纵向写入全部 h 行,上下边界都 clamp 到 h-1。
 * 修复旧 make-portraits 口径在 min(w,h) 以下截零并污染梯度/纹理判定。
 */
export function boxBlurFull(src, w, h, r) {
  r = Math.max(0, Math.floor(r));
  if (r === 0) return Float32Array.from(src);
  const win = 2 * r + 1;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[row + clamp(x, 0, w - 1)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc / win;
      acc += src[row + clamp(x + r + 1, 0, w - 1)] - src[row + clamp(x - r, 0, w - 1)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / win;
      acc += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x];
    }
  }
  return out;
}

// ---------- 3x3 中值滤波(确定性,保边去颗粒) ----------

export function median3(src, w, h) {
  const out = new Float32Array(w * h);
  const v = new Float32Array(9);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = clamp(y + dy, 0, h - 1);
        for (let dx = -1; dx <= 1; dx++) v[k++] = src[yy * w + clamp(x + dx, 0, w - 1)];
      }
      for (let a = 1; a < 9; a++) {
        const cur = v[a]; let b = a - 1;
        while (b >= 0 && v[b] > cur) { v[b + 1] = v[b]; b--; }
        v[b + 1] = cur;
      }
      out[y * w + x] = v[4];
    }
  }
  return out;
}

// ---------- 区域重采样(下采样面积平均,上采样双线性) ----------

export function resampleImage(src, srcW, srcH, rect, outW, outH) {
  const X0 = clamp(rect.x0, 0, srcW), X1 = clamp(rect.x1, 0, srcW);
  const Y0 = clamp(rect.y0, 0, srcH), Y1 = clamp(rect.y1, 0, srcH);
  const fw = Math.max(1e-4, X1 - X0), fh = Math.max(1e-4, Y1 - Y0);
  const stepX = fw / outW, stepY = fh / outH;
  const r = new Float32Array(outW * outH);
  const g = new Float32Array(outW * outH);
  const b = new Float32Array(outW * outH);
  const data = src.data;
  if (stepX >= 1 && stepY >= 1) {
    for (let oy = 0; oy < outH; oy++) {
      const sy0 = Y0 + oy * stepY, sy1 = sy0 + stepY;
      const iy0 = Math.max(0, Math.floor(sy0));
      const iy1 = Math.min(srcH - 1, Math.ceil(sy1) - 1);
      for (let ox = 0; ox < outW; ox++) {
        const sx0 = X0 + ox * stepX, sx1 = sx0 + stepX;
        const ix0 = Math.max(0, Math.floor(sx0));
        const ix1 = Math.min(srcW - 1, Math.ceil(sx1) - 1);
        let ar = 0, ag = 0, ab = 0, aw = 0;
        for (let iy = iy0; iy <= iy1; iy++) {
          const wy = Math.min(sy1, iy + 1) - Math.max(sy0, iy);
          if (wy <= 0) continue;
          let ro = iy * srcW;
          for (let ix = ix0; ix <= ix1; ix++) {
            const wx = Math.min(sx1, ix + 1) - Math.max(sx0, ix);
            if (wx <= 0) continue;
            const w = wx * wy;
            const o = (ro + ix) * 4;
            ar += data[o] * w;
            ag += data[o + 1] * w;
            ab += data[o + 2] * w;
            aw += w;
          }
        }
        const di = oy * outW + ox;
        if (aw > 0) {
          r[di] = ar / aw / 255;
          g[di] = ag / aw / 255;
          b[di] = ab / aw / 255;
        }
      }
    }
  } else {
    for (let oy = 0; oy < outH; oy++) {
      const sy = clamp(Y0 + (oy + 0.5) * stepY - 0.5, 0, srcH - 1);
      const iy0 = Math.floor(sy), iy1 = Math.min(srcH - 1, iy0 + 1), ty = sy - iy0;
      for (let ox = 0; ox < outW; ox++) {
        const sx = clamp(X0 + (ox + 0.5) * stepX - 0.5, 0, srcW - 1);
        const ix0 = Math.floor(sx), ix1 = Math.min(srcW - 1, ix0 + 1), tx = sx - ix0;
        const o00 = (iy0 * srcW + ix0) * 4, o10 = (iy0 * srcW + ix1) * 4;
        const o01 = (iy1 * srcW + ix0) * 4, o11 = (iy1 * srcW + ix1) * 4;
        const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
        const di = oy * outW + ox;
        r[di] = (data[o00] * w00 + data[o10] * w10 + data[o01] * w01 + data[o11] * w11) / 255;
        g[di] = (data[o00 + 1] * w00 + data[o10 + 1] * w10 + data[o01 + 1] * w01 + data[o11 + 1] * w11) / 255;
        b[di] = (data[o00 + 2] * w00 + data[o10 + 2] * w10 + data[o01 + 2] * w01 + data[o11 + 2] * w11) / 255;
      }
    }
  }
  const lum = new Float32Array(outW * outH);
  for (let i = 0; i < lum.length; i++) lum[i] = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i];
  return { r, g, b, lum, w: outW, h: outH };
}

// ---------- 几何:源空间人脸框 → 头像/掩膜取景 ----------

/** 自动先验人脸框(源图归一化坐标):居中胸像假设,覆盖表负责困难样本 */
export function autoFace(srcW, srcH) {
  const H = Math.max(1, srcH), W = Math.max(1, srcW);
  const faceH = 0.40 * H;
  const faceW = 0.72 * faceH;
  return {
    face: [0.5, 0.37],
    faceR: [faceW / 2 / W, faceH / 2 / H]
  };
}

/** 解析覆盖表人脸框,返回源图像素坐标 */
export function resolveFaceBox(srcW, srcH, override) {
  if (override && Array.isArray(override.face) && override.face.length === 2) {
    const face = override.face;
    const fr = Array.isArray(override.faceR) && override.faceR.length === 2
      ? override.faceR : autoFace(srcW, srcH).faceR;
    const fx = clamp(face[0], 0, 1) * srcW;
    const fy = clamp(face[1], 0, 1) * srcH;
    const rx = Math.max(2, fr[0] * srcW);
    const ry = Math.max(2, fr[1] * srcH);
    return { fx, fy, rx, ry, source: 'override' };
  }
  const a = autoFace(srcW, srcH);
  return { fx: a.face[0] * srcW, fy: a.face[1] * srcH, rx: a.faceR[0] * srcW, ry: a.faceR[1] * srcH, source: 'auto' };
}

function cropRectOf(srcW, srcH, override) {
  const c = override && override.crop;
  if (!c) return { x0: 0, y0: 0, x1: srcW, y1: srcH };
  const x0 = clamp(Math.min(c.x0, c.x1), 0, 1) * srcW;
  const x1 = clamp(Math.max(c.x0, c.x1), 0, 1) * srcW;
  const y0 = clamp(Math.min(c.y0, c.y1), 0, 1) * srcH;
  const y1 = clamp(Math.max(c.y0, c.y1), 0, 1) * srcH;
  if (x1 - x0 < 4 || y1 - y0 < 4) return { x0: 0, y0: 0, x1: srcW, y1: srcH };
  return { x0, y0, x1, y1 };
}

function computeFrame(srcW, srcH, facePx, crop, aspect, targetFaceFrac, faceCyFrac, outW, outH, opts = {}) {
  const faceH = 2 * facePx.ry;
  let fh = faceH / targetFaceFrac;
  let fw = fh * aspect;
  const cw = crop.x1 - crop.x0, ch = crop.y1 - crop.y0;
  const scale = Math.min(1, cw / fw, ch / fh);
  fh *= scale;
  fw *= scale;
  let x0 = facePx.fx - 0.5 * fw;
  let y0 = facePx.fy - faceCyFrac * fh;
  x0 = clamp(x0, crop.x0, crop.x1 - fw);
  y0 = clamp(y0, crop.y0, crop.y1 - fh);
  // 输出取景脸框顶留白下限: 若脸框在取景内过高, 向上平移取景(减小 y0)补足留白
  if (opts.minTopMarginOfFace > 0) {
    const req = opts.minTopMarginOfFace * (2 * facePx.ry / fh) + 0.003;
    const yMin = facePx.fy - facePx.ry - req * fh;
    if (y0 > yMin) y0 = Math.max(crop.y0, yMin);
  }
  const frame = { x0, y0, x1: x0 + fw, y1: y0 + fh };
  const face = {
    cx: (facePx.fx - x0) / fw,
    cy: (facePx.fy - y0) / fh,
    rx: facePx.rx / fw,
    ry: facePx.ry / fh,
    cxPx: (facePx.fx - x0) / fw * outW,
    cyPx: (facePx.fy - y0) / fh * outH,
    rxPx: facePx.rx / fw * outW,
    ryPx: facePx.ry / fh * outH
  };
  return { frame, face, frameW: fw, frameH: fh, clamped: scale < 1 };
}

/** 由源图尺寸 + 覆盖表解析头像/掩膜两套取景与 profile */
export function computeGeometry(srcW, srcH, override) {
  const type = override && override.type && PROFILE_TYPES.has(override.type) ? override.type : 'photo';
  const prof = PROFILES[type];
  const facePx = resolveFaceBox(srcW, srcH, override);
  const crop = cropRectOf(srcW, srcH, override);
  const mask = computeFrame(srcW, srcH, facePx, crop, MASK_W / MASK_H, prof.faceFrac, 0.42, MASK_W, MASK_H);
  const avatar = computeFrame(srcW, srcH, facePx, crop, 1, prof.avatarFaceFrac || 0.48, 0.42, AVA_SIZE, AVA_SIZE, { minTopMarginOfFace: 0.15 });
  return { type, prof, facePx, crop, mask, avatar, faceSource: facePx.source };
}

// ---------- 形态学与连通块(3x3,确定性) ----------

function morphStep(src, w, h, dilate) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (dilate) {
        let v = 0;
        for (let dy = -1; dy <= 1 && !v; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            if (src[yy * w + xx]) { v = 1; break; }
          }
        }
        out[i] = v;
      } else {
        let v = 1;
        for (let dy = -1; dy <= 1 && v; dy++) {
          const yy = clamp(y + dy, 0, h - 1);
          for (let dx = -1; dx <= 1; dx++) {
            const xx = clamp(x + dx, 0, w - 1);
            if (!src[yy * w + xx]) { v = 0; break; }
          }
        }
        out[i] = v;
      }
    }
  }
  return out;
}

export function morphBinary(bin, w, h, op, iters) {
  let cur = Uint8Array.from(bin);
  for (let t = 0; t < iters; t++) cur = morphStep(cur, w, h, op === 'dilate');
  return cur;
}

function connectedFromSeed(open, w, h, seedIdx, out) {
  const queue = new Int32Array(w * h);
  let qh = 0, qt = 0;
  if (seedIdx < 0 || !open[seedIdx]) return 0;
  out[seedIdx] = 1;
  queue[qt++] = seedIdx;
  let n = 0;
  while (qh < qt) {
    const i = queue[qh++];
    n++;
    const x = i % w, y = (i / w) | 0;
    if (x > 0 && open[i - 1] && !out[i - 1]) { out[i - 1] = 1; queue[qt++] = i - 1; }
    if (x < w - 1 && open[i + 1] && !out[i + 1]) { out[i + 1] = 1; queue[qt++] = i + 1; }
    if (y > 0 && open[i - w] && !out[i - w]) { out[i - w] = 1; queue[qt++] = i - w; }
    if (y < h - 1 && open[i + w] && !out[i + w]) { out[i + w] = 1; queue[qt++] = i + w; }
  }
  return n;
}

export function fillHoles(bin, w, h) {
  const out = Uint8Array.from(bin);
  const seen = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qh = 0, qt = 0;
  const push = (i) => { if (!out[i] && !seen[i]) { seen[i] = 1; queue[qt++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (qh < qt) {
    const i = queue[qh++];
    const x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  for (let i = 0; i < w * h; i++) if (!out[i] && !seen[i]) out[i] = 1;
  return out;
}

function largestComponent(bin, w, h) {
  const seen = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let best = null, bestN = 0;
  for (let s = 0; s < w * h; s++) {
    if (!bin[s] || seen[s]) continue;
    let qh = 0, qt = 0, n = 0;
    seen[s] = 1;
    queue[qt++] = s;
    const comp = [];
    while (qh < qt) {
      const i = queue[qh++];
      n++;
      comp.push(i);
      const x = i % w, y = (i / w) | 0;
      if (x > 0 && bin[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; queue[qt++] = i - 1; }
      if (x < w - 1 && bin[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; queue[qt++] = i + 1; }
      if (y > 0 && bin[i - w] && !seen[i - w]) { seen[i - w] = 1; queue[qt++] = i - w; }
      if (y < h - 1 && bin[i + w] && !seen[i + w]) { seen[i + w] = 1; queue[qt++] = i + w; }
    }
    if (n > bestN) { bestN = n; best = comp; }
  }
  const out = new Uint8Array(w * h);
  if (best) for (const i of best) out[i] = 1;
  return { mask: out, area: bestN };
}

/** 统计连通块(用于多主体/碎点检测与诊断) */
export function componentAreas(bin, w, h) {
  const seen = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const areas = [];
  for (let s = 0; s < w * h; s++) {
    if (!bin[s] || seen[s]) continue;
    let qh = 0, qt = 0, n = 0;
    seen[s] = 1;
    queue[qt++] = s;
    while (qh < qt) {
      const i = queue[qh++];
      n++;
      const x = i % w, y = (i / w) | 0;
      if (x > 0 && bin[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; queue[qt++] = i - 1; }
      if (x < w - 1 && bin[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; queue[qt++] = i + 1; }
      if (y > 0 && bin[i - w] && !seen[i - w]) { seen[i - w] = 1; queue[qt++] = i - w; }
      if (y < h - 1 && bin[i + w] && !seen[i + w]) { seen[i + w] = 1; queue[qt++] = i + w; }
    }
    areas.push(n);
  }
  areas.sort((a, b) => b - a);
  return areas;
}

// ---------- 背景模型与泛洪分割 ----------

function kMeansRing(samples, k) {
  const n = samples.length;
  if (!n) return [];
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = samples[i][0] * 0.299 + samples[i][1] * 0.587 + samples[i][2] * 0.114;
  const sorted = Array.from(lum).sort((a, b) => a - b);
  const centers = [];
  for (let c = 0; c < k; c++) {
    // 初始中心取亮度分位两端(含最暗/最亮样本),避免忽略暗角/亮背景尾部
    const q = sorted[Math.min(n - 1, Math.round(c / Math.max(1, k - 1) * (n - 1)))];
    let best = 0, bd = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(lum[i] - q);
      if (d < bd) { bd = d; best = i; }
    }
    centers.push([samples[best][0], samples[best][1], samples[best][2]]);
  }
  const assign = new Int32Array(n);
  for (let it = 0; it < 7; it++) {
    for (let i = 0; i < n; i++) {
      let bi = 0, bd = Infinity;
      for (let c = 0; c < k; c++) {
        const dr = samples[i][0] - centers[c][0], dg = samples[i][1] - centers[c][1], db = samples[i][2] - centers[c][2];
        const d = dr * dr + dg * dg + db * db;
        if (d < bd) { bd = d; bi = c; }
      }
      assign[i] = bi;
    }
    for (let c = 0; c < k; c++) {
      let sr = 0, sg = 0, sb = 0, cnt = 0;
      for (let i = 0; i < n; i++) if (assign[i] === c) {
        sr += samples[i][0]; sg += samples[i][1]; sb += samples[i][2]; cnt++;
      }
      if (cnt > 0) centers[c] = [sr / cnt, sg / cnt, sb / cnt];
    }
  }
  const stats = centers.map(() => ({ n: 0, sum2: 0, dists: [] }));
  for (let i = 0; i < n; i++) {
    const c = assign[i], ce = centers[c];
    const dr = samples[i][0] - ce[0], dg = samples[i][1] - ce[1], db = samples[i][2] - ce[2];
    const d2 = dr * dr + dg * dg + db * db;
    stats[c].n++;
    stats[c].sum2 += d2;
    stats[c].dists.push(Math.sqrt(d2));
  }
  return centers.map((ce, c) => {
    const ds = stats[c].dists.slice().sort((a, b) => a - b);
    const p95 = ds.length ? ds[Math.min(ds.length - 1, Math.floor(ds.length * 0.95))] : 0.05;
    return {
      r: ce[0], g: ce[1], b: ce[2],
      sigma: stats[c].n ? Math.sqrt(stats[c].sum2 / stats[c].n) : 0.05,
      p95
    };
  });
}

function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-12) return null;
    if (piv !== col) { const t = M[piv]; M[piv] = M[col]; M[col] = t; }
    const dv = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= dv;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      if (!f) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map(row => row[n]);
}

/** 对环带样本拟合二次空间背景曲面,用于渐变/暗角相纸背景的延伸预测 */
function fitQuadraticBg(samples, uvs) {
  const n = samples.length;
  if (n < 24) return null;
  const M = Array.from({ length: 6 }, () => new Array(6).fill(0));
  const br = new Array(6).fill(0), bg = new Array(6).fill(0), bb = new Array(6).fill(0);
  for (let i = 0; i < n; i++) {
    const u = uvs[i][0], v = uvs[i][1];
    const f = [1, u, v, u * u, v * v, u * v];
    for (let a = 0; a < 6; a++) {
      br[a] += f[a] * samples[i][0];
      bg[a] += f[a] * samples[i][1];
      bb[a] += f[a] * samples[i][2];
      for (let c = 0; c < 6; c++) M[a][c] += f[a] * f[c];
    }
  }
  for (let a = 0; a < 6; a++) M[a][a] += 1e-6;
  const cr = solveLinear(M, br), cg = solveLinear(M, bg), cb = solveLinear(M, bb);
  if (!cr || !cg || !cb) return null;
  let sum2 = 0;
  for (let i = 0; i < n; i++) {
    const u = uvs[i][0], v = uvs[i][1];
    const pr = cr[0] + cr[1] * u + cr[2] * v + cr[3] * u * u + cr[4] * v * v + cr[5] * u * v;
    const pg = cg[0] + cg[1] * u + cg[2] * v + cg[3] * u * u + cg[4] * v * v + cg[5] * u * v;
    const pb = cb[0] + cb[1] * u + cb[2] * v + cb[3] * u * u + cb[4] * v * v + cb[5] * u * v;
    const dr = samples[i][0] - pr, dg = samples[i][1] - pg, db = samples[i][2] - pb;
    sum2 += dr * dr + dg * dg + db * db;
  }
  return { cr, cg, cb, rms: Math.sqrt(sum2 / n) };
}

function buildBackgroundModel(sr, sg, sb, w, h, facePx, prof) {
  const fx = facePx.cx * w, fy = facePx.cy * h, frx = facePx.rx * w, fry = facePx.ry * h;
  const topRows = Math.max(2, Math.round(h * 0.03));
  const sideW = Math.max(2, Math.round(w * 0.035));
  // 只取头部两侧以上环带:避免紧构图肩部/衣领进入背景聚类或作为泛洪种子
  const sideMaxY = Math.min(h - 1, Math.round(fy + fry * 0.35));
  const stepX = Math.max(1, Math.round(w / 80));
  const stepY = Math.max(1, Math.round(h / 80));
  const samples = [];
  const uvs = [];
  const pushSample = (x, y) => {
    const i = y * w + x;
    samples.push([sr[i], sg[i], sb[i]]);
    uvs.push([w > 1 ? x / (w - 1) * 2 - 1 : 0, h > 1 ? y / (h - 1) * 2 - 1 : 0]);
  };
  for (let y = 0; y < topRows; y += stepY) {
    for (let x = 0; x < w; x += stepX) pushSample(x, y);
  }
  for (let y = topRows; y <= sideMaxY; y += stepY) {
    for (let x = 0; x < sideW; x += Math.max(1, Math.round(sideW / 4))) {
      pushSample(x, y);
      pushSample(w - 1 - x, y);
    }
  }
  const fit = fitQuadraticBg(samples, uvs);
  const predValid = !!(fit && fit.rms < 0.065);
  const predTol = fit ? clamp(2.3 * fit.rms + 0.025, 0.045, 0.115) : 0.06;
  const k = Math.min(prof.bgK, Math.max(1, samples.length));
  const clusters = kMeansRing(samples, k);
  // 容忍度同时受最近邻簇距离约束,避免环带窄色域时多个簇的容忍度重叠把主体深色衣物/头发一并吞掉
  const tols = clusters.map((c, ci) => {
    let nn = Infinity;
    for (let cj = 0; cj < clusters.length; cj++) {
      if (cj === ci) continue;
      const o = clusters[cj];
      const d = Math.hypot(c.r - o.r, c.g - o.g, c.b - o.b);
      if (d < nn) nn = d;
    }
    const base = prof.bgSigma * c.sigma + 0.025;
    const cap = clusters.length > 1 ? Math.max(prof.bgTolMin, 0.72 * nn) : prof.bgTolMax;
    return clamp(Math.min(base, cap), prof.bgTolMin, prof.bgTolMax);
  });
  const n = w * h;
  const cand = new Uint8Array(n);
  const ratio = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const v = h > 1 ? y / (h - 1) * 2 - 1 : 0;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let bestR = Infinity;
      for (let c = 0; c < clusters.length; c++) {
        const ce = clusters[c];
        const dr = sr[i] - ce.r, dg = sg[i] - ce.g, db = sb[i] - ce.b;
        const r = Math.sqrt(dr * dr + dg * dg + db * db) / Math.max(1e-4, tols[c]);
        if (r < bestR) bestR = r;
      }
      if (predValid && fit) {
        const u = w > 1 ? x / (w - 1) * 2 - 1 : 0;
        const pr = fit.cr[0] + fit.cr[1] * u + fit.cr[2] * v + fit.cr[3] * u * u + fit.cr[4] * v * v + fit.cr[5] * u * v;
        const pg = fit.cg[0] + fit.cg[1] * u + fit.cg[2] * v + fit.cg[3] * u * u + fit.cg[4] * v * v + fit.cg[5] * u * v;
        const pb = fit.cb[0] + fit.cb[1] * u + fit.cb[2] * v + fit.cb[3] * u * u + fit.cb[4] * v * v + fit.cb[5] * u * v;
        const dr = sr[i] - pr, dg = sg[i] - pg, db = sb[i] - pb;
        const r = Math.sqrt(dr * dr + dg * dg + db * db) / Math.max(1e-4, predTol);
        if (r < bestR) bestR = r;
      }
      ratio[i] = bestR;
      if (bestR < 1) cand[i] = 1;
    }
  }
  return { clusters, tols, cand, ratio, sideMaxY, fx, fy, frx, fry, predValid, predRms: fit ? fit.rms : null, predTol };
}
function floodFromBorders(cand, w, h, sideMaxY, ratio) {
  const n = w * h;
  const isBg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let qh = 0, qt = 0;
  const seed = (i) => { if (cand[i] && !isBg[i]) { isBg[i] = 1; queue[qt++] = i; } };
  for (let x = 0; x < w; x++) seed(x);
  for (let y = 0; y <= sideMaxY && y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (qh < qt) {
    const i = queue[qh++];
    const x = i % w, y = (i / w) | 0;
    if (x > 0 && cand[i - 1] && !isBg[i - 1]) { isBg[i - 1] = 1; queue[qt++] = i - 1; }
    if (x < w - 1 && cand[i + 1] && !isBg[i + 1]) { isBg[i + 1] = 1; queue[qt++] = i + 1; }
    if (y > 0 && cand[i - w] && !isBg[i - w]) { isBg[i - w] = 1; queue[qt++] = i - w; }
    if (y < h - 1 && cand[i + w] && !isBg[i + w]) { isBg[i + w] = 1; queue[qt++] = i + w; }
  }
  return isBg;
}

/**
 * 由人脸框推导的干净头肩轮廓(用于星尘掩膜 alpha):
 * 头部椭圆按实际脸框放缩,颈肩由下巴向下巴+肩线平滑展开至切肩线。
 * 轮廓随 face 框缩放/平移,不使用固定像素坐标,也不含任何背景/画框/文字区域。
 */
export function buildSilhouetteTemplate(facePx, w, h, prof) {
  const { cx, cy, rx, ry } = facePx;
  const fx = cx * w, fy = cy * h;
  const frx = Math.max(2, rx * w), fry = Math.max(2, ry * h);
  const faceH = 2 * fry;
  const headCx = fx, headCy = fy - 0.05 * faceH;
  const headRx = 1.10 * frx, headRy = 0.57 * faceH;
  const faceBottom = fy + fry;
  const chinY = faceBottom - 0.04 * faceH;
  const shoulderY = faceBottom + 0.05 * faceH;
  const yCut = Math.min(h * 0.955, faceBottom + (prof.cutK ?? 0.66) * faceH);
  const shape = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let halfW = 0;
    const dy = (y + 0.5 - headCy) / headRy;
    if (dy > -1 && dy < 1) halfW = headRx * Math.sqrt(1 - dy * dy);
    if (y >= chinY && y <= shoulderY) {
      halfW = Math.max(halfW, 0.62 * frx);
    } else if (y > shoulderY && y <= yCut) {
      const t = clamp((y - shoulderY) / Math.max(1, yCut - shoulderY), 0, 1);
      const grow = prof.shoulderGrow ?? 1.26;
      halfW = Math.max(halfW, frx * (0.62 + grow * smooth(clamp(t * 1.4, 0, 1))));
    }
    if (halfW <= 0) continue;
    const x0 = Math.max(0, Math.floor(fx - halfW));
    const x1 = Math.min(w - 1, Math.ceil(fx + halfW));
    for (let x = x0; x <= x1; x++) shape[y * w + x] = 1;
  }
  // 软边 alpha
  const soft = boxBlurFull(Float32Array.from(shape), w, h, 2);
  const alpha = new Float32Array(w * h);
  const fadePx = Math.max(4, (prof.fadeFrac ?? 0.035) * h);
  const yFade0 = yCut - fadePx;
  for (let y = 0; y < h; y++) {
    let fade = 1;
    if (y >= yCut) fade = 0;
    else if (y > yFade0) fade = smooth((yCut - y) / fadePx);
    if (fade <= 0) continue;
    const row = y * w;
    for (let x = 0; x < w; x++) alpha[row + x] = smooth(clamp((soft[row + x] - 0.18) / 0.62, 0, 1)) * fade;
  }
  return { alpha, shape, yCut, headCy, headRx, headRy, shoulderY };
}

/** 由人脸框推导的头肩包络(几何派生,非固定椭圆清零) */
export function buildHeadShoulderEnvelope(facePx, w, h, cutK) {
  const { cx, cy, rx, ry } = facePx;
  const fx = cx * w, fy = cy * h, frx = Math.max(1, rx * w), fry = Math.max(1, ry * h);
  const faceH = 2 * fry;
  const headHalf = 1.55 * frx;
  const headCenterY = fy - 0.12 * faceH;
  const headRadY = 0.68 * faceH;
  const headTop = Math.max(0, headCenterY - headRadY);
  const faceBottom = fy + fry;
  const shoulderY = faceBottom + 0.05 * faceH;
  const yCut = Math.min(h * 0.955, faceBottom + cutK * faceH);
  const shoulderStart = Math.max(0.9 * headHalf * 0.6, headHalf * 0.62);
  const shoulderEnd = Math.max(w * 0.62, headHalf * 1.1);
  const env = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let halfW = 0;
    if (y >= headTop && y <= shoulderY) {
      const dy = (y - headCenterY) / headRadY;
      const ell = dy * dy < 1 ? Math.sqrt(1 - dy * dy) : 0;
      halfW = headHalf * ell;
      if (y > fy + 0.12 * faceH) halfW = Math.max(halfW, 1.15 * headHalf * 0.55);
    } else if (y > shoulderY && y <= yCut) {
      const t = clamp((y - shoulderY) / Math.max(1, yCut - shoulderY), 0, 1);
      halfW = shoulderStart + (shoulderEnd - shoulderStart) * t;
    } else if (y > yCut) {
      halfW = w;
    }
    if (halfW <= 0) continue;
    const x0 = Math.max(0, Math.floor(fx - halfW - 2));
    const x1 = Math.min(w - 1, Math.ceil(fx + halfW + 2));
    for (let x = x0; x <= x1; x++) env[y * w + x] = 1;
  }
  // 颈肩核心模板(由同一人脸框几何推导):仅在颜色分割缺失颈肩/衣领时兜底补齐,
  // 头部不设模板(避免脸周光晕);外扩头发/帽檐/宽肩仍由分割结果提供并受上面 env 约束。
  const core = new Uint8Array(w * h);
  const neckHalf = 0.58 * frx;
  for (let y = 0; y < h; y++) {
    let halfW = -1;
    if (y >= faceBottom - 0.02 * faceH && y <= shoulderY) {
      halfW = neckHalf;
    } else if (y > shoulderY && y <= yCut) {
      const t = clamp((y - shoulderY) / Math.max(1, yCut - shoulderY), 0, 1);
      halfW = frx * (0.9 + 1.15 * smooth(clamp(t * 1.15, 0, 1)));
    }
    if (halfW <= 0) continue;
    const x0 = Math.max(0, Math.floor(fx - halfW));
    const x1 = Math.min(w - 1, Math.ceil(fx + halfW));
    for (let x = x0; x <= x1; x++) core[y * w + x] = 1;
  }
  return { env, core, yCut, headTop, shoulderY, fx, fy, frx, fry, faceH };
}

// ---------- 掩膜生成 ----------

export function buildMaskV2(sample, facePx, prof, opts = {}) {
  const { r, g, b, lum } = sample;
  const w = sample.w, h = sample.h;
  const n = w * h;
  const useProfile = prof || PROFILES.photo;
  const segR = useProfile.segSmoothR;
  const sr = boxBlurFull(r, w, h, segR);
  const sg = boxBlurFull(g, w, h, segR);
  const sb = boxBlurFull(b, w, h, segR);

  const bgModel = buildBackgroundModel(sr, sg, sb, w, h, facePx, useProfile);
  const fx = facePx.cx * w, fy = facePx.cy * h, frx = facePx.rx * w, fry = facePx.ry * h;
  const envInfo = buildHeadShoulderEnvelope(facePx, w, h, useProfile.cutK);

  // 平滑亮度梯度:作为边缘屏障,避免泛洪穿过弱边界进入深色头发/衣领
  const sl = new Float32Array(n);
  for (let i = 0; i < n; i++) sl[i] = 0.299 * sr[i] + 0.587 * sg[i] + 0.114 * sb[i];
  const grad = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = (sl[i + 1] - sl[i - 1]) * 0.5 + (sl[i + w + 1] - sl[i + w - 1]) * 0.25 + (sl[i - w + 1] - sl[i - w - 1]) * 0.25;
      const gy = (sl[i + w] - sl[i - w]) * 0.5 + (sl[i + w + 1] - sl[i + w - 1]) * 0.25 + (sl[i - w + 1] - sl[i - w - 1]) * 0.25;
      grad[i] = Math.hypot(gx, gy);
    }
  }
  const ringGrad = [];
  const topR = Math.max(2, Math.round(h * 0.03));
  const sideW = Math.max(2, Math.round(w * 0.035));
  for (let y = 0; y < topR; y += 2) for (let x = 0; x < w; x += 4) ringGrad.push(grad[y * w + x]);
  for (let y = topR; y <= bgModel.sideMaxY; y += 3) {
    for (let x = 0; x < sideW; x += 2) { ringGrad.push(grad[y * w + x]); ringGrad.push(grad[y * w + (w - 1 - x)]); }
  }
  ringGrad.sort((a, b) => a - b);
  const gP90 = ringGrad.length ? ringGrad[Math.floor(ringGrad.length * 0.9)] : 0.01;
  const gradLimit = clamp(2.5 * gP90 + 0.018, 0.03, 0.13);
  for (let i = 0; i < n; i++) {
    // 颜色明显接近背景簇(ratio<0.6)时允许穿过颗粒/排线梯度;接近阈值边缘才用梯度屏障
    if (bgModel.cand[i] && bgModel.ratio[i] >= 0.6 && grad[i] >= gradLimit) bgModel.cand[i] = 0;
  }

  // 核心前景种子(由实际人脸框推导,不是固定椭圆):只保护面部中心椭圆。
  // 背景泛洪不得进入该核心,避免暗半脸与暗背景同色时被吞成黑洞;颈肩衣领交给颜色/梯度分割。
  const core = new Uint8Array(n);
  {
    const y0 = Math.max(0, Math.floor(fy - fry * 0.96));
    const y1 = Math.min(h - 1, Math.ceil(fy + fry * 0.96));
    const x0 = Math.max(0, Math.floor(fx - frx * 0.96));
    const x1 = Math.min(w - 1, Math.ceil(fx + frx * 0.96));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const u = (x - fx) / (frx * 0.96), v = (y - fy) / (fry * 0.96);
        if (u * u + v * v <= 1) core[y * w + x] = 1;
      }
    }
  }
  const candCoreFree = new Uint8Array(n);
  for (let i = 0; i < n; i++) candCoreFree[i] = (bgModel.cand[i] && !core[i]) ? 1 : 0;

  const isBg = floodFromBorders(candCoreFree, w, h, bgModel.sideMaxY, bgModel.ratio);
  const fg = new Uint8Array(n);
  for (let i = 0; i < n; i++) fg[i] = isBg[i] ? 0 : 1;
  const faceCoreFrac = (() => {
    let cnt = 0, tot = 0;
    const rx = Math.max(2, frx * 0.45), ry = Math.max(2, fry * 0.45);
    const y0 = Math.max(0, Math.floor(fy - ry)), y1 = Math.min(h - 1, Math.ceil(fy + ry));
    const x0 = Math.max(0, Math.floor(fx - rx)), x1 = Math.min(w - 1, Math.ceil(fx + rx));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = (x - fx) / rx, v = (y - fy) / ry;
      if (u * u + v * v <= 1) { tot++; if (fg[y * w + x]) cnt++; }
    }
    return tot ? cnt / tot : 0;
  })();

  // 取包含脸部种子的连通块(核心前景保证脸心必为前景)
  let seed = clamp(Math.round(fy), 1, h - 2) * w + clamp(Math.round(fx), 1, w - 2);
  if (!fg[seed]) {
    seed = -1;
    outer: for (let rr = 0; rr < Math.max(4, Math.ceil(Math.max(frx, fry))); rr += 2) {
      for (let dy = -rr; dy <= rr; dy += 2) {
        for (let dx = -rr; dx <= rr; dx += 2) {
          const x = Math.round(fx + dx), y = Math.round(fy + dy);
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== rr) continue;
          const i = y * w + x;
          if (fg[i]) { seed = i; break outer; }
        }
      }
    }
    if (seed < 0) seed = clamp(Math.round(fy), 1, h - 2) * w + clamp(Math.round(fx), 1, w - 2);
  }

  let subj = new Uint8Array(n);
  connectedFromSeed(fg, w, h, seed, subj);
  // 多主体检测:其他非背景连通块面积 >= 2% 记为疑似第二人/场景杂物
  const fgAreas = componentAreas(fg, w, h);
  const mainArea = fgAreas.length ? fgAreas[0] : 0;
  const extraBig = fgAreas.slice(1).filter(a => a >= n * 0.02).length;

  // 头肩模板兜底:只补回几何核心内且颜色明显不同于背景环带的像素(头发/面颊/肩部),
  // 背景色接近环带的像素不补,避免把椭圆光晕重新带回轮廓。
  let templateFill = 0;
  if (useProfile.silhouette !== 'seg') {
    for (let i = 0; i < n; i++) {
      if (!subj[i] && envInfo.core[i] && envInfo.env[i] && bgModel.ratio[i] > 1.0) {
        subj[i] = 1; templateFill++;
      }
    }
  }

  // 形态学清理与填孔
  if (useProfile.morphOpen > 0) subj = morphBinary(subj, w, h, 'erode', useProfile.morphOpen);
  if (useProfile.morphOpen > 0) subj = morphBinary(subj, w, h, 'dilate', useProfile.morphOpen);
  if (useProfile.morphClose > 0) subj = morphBinary(subj, w, h, 'dilate', useProfile.morphClose);
  if (useProfile.morphClose > 0) subj = morphBinary(subj, w, h, 'erode', useProfile.morphClose);
  subj = fillHoles(subj, w, h);
  subj = largestComponent(subj, w, h).mask;

  // 门控前初始主体统计(供 gate-report 记录“初始分割/门控后/最终归一化” M2/M4)
  const bottomActiveOf = (bin) => {
    let c = 0, t = 0;
    for (let y = Math.floor(h * 0.97); y < h; y++) for (let x = 0; x < w; x++) { t++; if (bin[y * w + x]) c++; }
    return t ? c / t : 0;
  };
  let initialSubjCount = 0;
  for (let i = 0; i < n; i++) if (subj[i]) initialSubjCount++;
  const initialCoverage = initialSubjCount / n;
  const initialBottomActive = bottomActiveOf(subj);

  // 几何包络门控(只删除包络外的已分割像素)
  let subjCount = 0, gateRemoved = 0;
  for (let i = 0; i < n; i++) {
    if (!subj[i]) continue;
    subjCount++;
    if (!envInfo.env[i]) { subj[i] = 0; gateRemoved++; }
  }
  subj = largestComponent(subj, w, h).mask;
  subj = fillHoles(subj, w, h);
  const postGateSubjCount = subj.reduce((a, v) => a + v, 0);
  const coverage = postGateSubjCount / n;
  const postGateBottomActive = bottomActiveOf(subj);
  const gateRemovedFrac = initialSubjCount ? gateRemoved / initialSubjCount : 0;
  const gateRemovedFracPost = subjCount ? gateRemoved / subjCount : 0;

  // 最终轮廓:几何模板(标准)或 前景分割主体 ∪ 几何颈肩核心(去除椭圆光晕/背景)
  const sil = buildSilhouetteTemplate(facePx, w, h, useProfile);
  let alpha = sil.alpha;
  const yCut = sil.yCut;
  const silhouetteKind = useProfile.silhouette === 'seg' ? 'seg' : 'template';
  if (useProfile.silhouette === 'seg') {
    const sg0 = new Uint8Array(n);
    const coreFillRatio = useProfile.coreFillRatio ?? 0;
    for (let i = 0; i < n; i++) {
      let keep = !!subj[i];
      // 面部保护椭圆外缘(中心 0.68 倍以外)若明显接近背景色, 从分割轮廓剔除, 去掉贴脸白边/光晕
      if (keep) {
        const x = i % w, y = (i / w) | 0;
        const u = (x - fx) / Math.max(1, frx), v = (y - fy) / Math.max(1, fry);
        const outsideInner = u * u + v * v > 0.68 * 0.68;
        if (outsideInner && (bgModel.ratio[i] < 0.55 || (useProfile.brightTrim && lum[i] > useProfile.brightTrim))) keep = false;
      }
      const coreFg = envInfo.core[i] && (coreFillRatio <= 0 || bgModel.ratio[i] > coreFillRatio);
      sg0[i] = (keep || coreFg) ? 1 : 0;
    }
    let sg = morphBinary(sg0, w, h, 'dilate', 2);
    sg = morphBinary(sg, w, h, 'erode', 2);
    sg = fillHoles(sg, w, h);
    sg = largestComponent(sg, w, h).mask;
    const soft = boxBlurFull(Float32Array.from(sg), w, h, 2);
    const segAlpha = new Float32Array(n);
    const fadePx = Math.max(4, useProfile.fadeFrac * h);
    const yFade0 = yCut - fadePx;
    let segCount = 0;
    for (let y = 0; y < h; y++) {
      let fade = 1;
      if (y >= yCut) fade = 0;
      else if (y > yFade0) fade = smooth((yCut - y) / fadePx);
      if (fade <= 0) continue;
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const av = smooth(clamp((soft[row + x] - 0.17) / 0.62, 0, 1)) * fade;
        segAlpha[row + x] = av;
        if (av > 0.03) segCount++;
      }
    }
    if (segCount / n >= 0.14) alpha = segAlpha;
  }

  // 轮廓内连通背景剔除(按 profile 开关): 从轮廓外缘沿接近背景环带的像素泛洪,
  // 只清除与轮廓外相接的背景残片(发丝间白底/肩侧背景), 不触及被发丝/五官包围的额头高光。
  if (useProfile.trimFloodRatio > 0) {
    const innerRX = useProfile.trimInnerX ?? useProfile.trimInner ?? 0.80;
    const innerRY = useProfile.trimInnerY ?? useProfile.trimInner ?? 0.80;
    const ratioT = useProfile.trimFloodRatio;
    const headY = fy + fry * (useProfile.trimHeadFry ?? 1.05);
    const pass = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (alpha[i] <= 0.02) continue;
      const x = i % w, y = (i / w) | 0;
      const u = (x - fx) / Math.max(1, frx), v = (y - fy) / Math.max(1, fry);
      if ((u * u) / (innerRX * innerRX) + (v * v) / (innerRY * innerRY) <= 1) continue;
      const isHead = y <= headY;
      if ((isHead && useProfile.trimHeadBg) || (!isHead && useProfile.trimBodyBg)) {
        if (bgModel.ratio[i] < ratioT) pass[i] = 1;
      }
    }
    const reached = new Uint8Array(n);
    const queue = new Int32Array(n);
    let qh = 0, qt = 0;
    const seed = (i) => {
      if (pass[i] && !reached[i]) { reached[i] = 1; queue[qt++] = i; }
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!pass[i]) continue;
        if (useProfile.trimFloodAll ||
            x === 0 || y === 0 || x === w - 1 || y === h - 1 ||
            alpha[i - 1] <= 0.02 || alpha[i + 1] <= 0.02 || alpha[i - w] <= 0.02 || alpha[i + w] <= 0.02) seed(i);
      }
    }
    while (qh < qt) {
      const i = queue[qh++];
      const x = i % w, y = (i / w) | 0;
      if (x > 0) seed(i - 1);
      if (x < w - 1) seed(i + 1);
      if (y > 0) seed(i - w);
      if (y < h - 1) seed(i + w);
    }
    for (let i = 0; i < n; i++) if (reached[i]) alpha[i] = 0;
    if (useProfile.trimCleanLargest) {
      const keptBin = new Uint8Array(n);
      for (let i = 0; i < n; i++) keptBin[i] = alpha[i] > 0.03 ? 1 : 0;
      const lc = largestComponent(keptBin, w, h).mask;
      for (let i = 0; i < n; i++) if (!lc[i]) alpha[i] = 0;
    }
  }

  // 影调与受限细节: Lfeat 保留边缘/五官细节, L 用于曝光统计与基调
  let Lfeat = lum;
  let L = lum;
  if (useProfile.denoise > 0) {
    const mm = useProfile.medianMix || 0;
    if (mm > 0) {
      const med = median3(lum, w, h);
      const lb = boxBlurFull(lum, w, h, 1);
      Lfeat = new Float32Array(n);
      L = new Float32Array(n);
      const a = 1 - useProfile.denoise;
      for (let i = 0; i < n; i++) {
        const base = lum[i] * (1 - mm) + med[i] * mm;
        Lfeat[i] = base;
        L[i] = base * a + lb[i] * useProfile.denoise;
      }
    } else {
      const lb = boxBlurFull(lum, w, h, 1);
      L = new Float32Array(n);
      const a = 1 - useProfile.denoise;
      for (let i = 0; i < n; i++) L[i] = lum[i] * a + lb[i] * useProfile.denoise;
      Lfeat = L;
    }
  }
  const extra = useProfile.extraSmooth || 0;
  if (extra > 0) {
    const lb2 = boxBlurFull(L, w, h, 2);
    const b = 1 - extra;
    const L2 = new Float32Array(n);
    for (let i = 0; i < n; i++) L2[i] = L[i] * b + lb2[i] * extra;
    L = L2;
  }
  const fcx = fx, fcy = fy, frxS = Math.max(3, frx), fryS = Math.max(3, fry);
  const faceVals = [];
  for (let y = Math.max(0, Math.floor(fcy - fryS * 1.15)); y <= Math.min(h - 1, Math.ceil(fcy + fryS * 1.15)); y++) {
    for (let x = Math.max(0, Math.floor(fcx - frxS * 1.15)); x <= Math.min(w - 1, Math.ceil(fcx + frxS * 1.15)); x++) {
      const u = (x - fcx) / frxS, v = (y - fcy) / fryS;
      const i = y * w + x;
      if (u * u + v * v <= 1.2 && alpha[i] > 0.35) faceVals.push(L[i]);
    }
  }
  if (faceVals.length < 40) {
    for (let i = 0; i < n; i++) if (alpha[i] > 0.35) faceVals.push(L[i]);
  }
  if (faceVals.length < 12) {
    for (let i = 0; i < n; i++) faceVals.push(L[i]);
  }
  faceVals.sort((a, b) => a - b);
  const qv = (p) => faceVals[clamp(Math.floor(p * (faceVals.length - 1)), 0, faceVals.length - 1)];
  let pLo = qv(0.05), pHi = qv(0.95);
  const minSpan = 1 / (useProfile.maxGain || 3);
  if (pHi - pLo < minSpan) {
    const mid = (pLo + pHi) / 2;
    pLo = mid - minSpan / 2;
    pHi = mid + minSpan / 2;
  }
  // 自适应人脸低对比增强:脸区对比不足时只在脸部椭圆内提升局部明暗细节强度(有界)
  let ftMean = 0, ftVar = 0;
  const fspan = Math.max(1e-4, pHi - pLo);
  for (const lv of faceVals) {
    const tt = clamp((lv - pLo) / fspan, 0, 1);
    ftMean += tt; ftVar += tt * tt;
  }
  ftMean /= faceVals.length; ftVar = Math.max(0, ftVar / faceVals.length - ftMean * ftMean);
  const ftStd = Math.sqrt(ftVar);
  const lowContrast = clamp((0.26 - ftStd) / 0.26, 0, 1);
  const faceBoost = 1 + ((useProfile.faceBoostMax || 1) - 1) * lowContrast;
  const low = boxBlurFull(Lfeat, w, h, useProfile.lowR);
  const lowMid = (useProfile.midGain || 0) > 0 ? boxBlurFull(Lfeat, w, h, useProfile.midR || 20) : null;
  const knee = useProfile.highlightKnee;
  const mask = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = alpha[i];
    if (a <= 0.001) { mask[i] = 0; continue; }
    let t = clamp((L[i] - pLo) / Math.max(1e-4, pHi - pLo), 0, 1);
    t = Math.pow(t, useProfile.gamma);
    const x = i % w, y = (i / w) | 0;
    const ux = (x - fx) / Math.max(1, frx), vy = (y - fy) / Math.max(1, fry);
    const faceW = 1 - smooth(clamp((Math.hypot(ux, vy) - 0.82) / 0.38, 0, 1));
    const boostHere = 1 + (faceBoost - 1) * faceW;
    let hp = (Lfeat[i] - low[i]) * useProfile.detailGain;
    if (lowMid) hp += (Lfeat[i] - lowMid[i]) * (useProfile.midGain || 0);
    hp *= boostHere;
    const hlim = useProfile.hpLimit * boostHere;
    hp = clamp(hp, -hlim, hlim);
    if (t > 0.82) hp *= 1 - 0.65 * smooth((t - 0.82) / 0.18);
    let v = useProfile.ped + (1 - useProfile.ped) * t + hp;
    // 暗部托底:避免深色衣领/头发/颈部阴影被负细节扣成纯黑洞,同时保证轮廓内仍有密度
    v = Math.max(useProfile.ped * 1.25, v);
    v = clamp(v, 0, 1);
    if (v > knee) {
      const u2 = (v - knee) / (1 - knee);
      v = knee + (1 - knee) * Math.tanh(u2 * 0.95);
    }
    mask[i] = v * a;
  }
  // 清除极小灰尘值,避免背景残留
  for (let i = 0; i < n; i++) if (mask[i] < 0.012) mask[i] = 0;

  // 最终归一化后的有效覆盖与底部 3% 活跃度(与 QA active 阈值 8/255 对齐)
  let finalActiveCount = 0, finalBottomActive = 0, finalBottomTotal = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (mask[i] > 8 / 255) {
      finalActiveCount++;
      if (y >= Math.floor(h * 0.97)) finalBottomActive++;
    }
    if (y >= Math.floor(h * 0.97)) finalBottomTotal++;
  }
  const finalCoverage = finalActiveCount / n;
  const finalBottomFrac = finalBottomTotal ? finalBottomActive / finalBottomTotal : 0;
  const faceBottomPx = fy + fry;
  const shoulderCut = {
    yCutPx: yCut,
    yCutFrac: yCut / h,
    faceBottomPx,
    faceH: 2 * fry,
    cutK: useProfile.cutK,
    maxYFrac: 0.955,
    fadePx: Math.max(4, (useProfile.fadeFrac ?? 0.035) * h),
    derivedFromFace: true
  };
  const gateAppliesToFinal = silhouetteKind === 'seg';
  const diag = {
    type: useProfile.name,
    silhouette: silhouetteKind,
    coverage,
    gateRemovedFrac,
    gateRemovedFracPost,
    initialSubjCount,
    postGateSubjCount,
    gateRemovedCount: gateRemoved,
    initialCoverage,
    postGateCoverage: coverage,
    finalCoverage,
    m2m4: {
      initial: { coverage: initialCoverage, bottomActive: initialBottomActive },
      postGate: { coverage, bottomActive: postGateBottomActive },
      final: { coverage: finalCoverage, bottomActive: finalBottomFrac }
    },
    shoulderCut,
    gateAppliesToFinal,
    finalForegroundLostFrac: gateAppliesToFinal ? gateRemovedFrac : 0,
    templateFillFrac: n ? templateFill / n : 0,
    extraBigComponents: extraBig,
    faceCoreFg: faceCoreFrac,
    coreProtected: true,
    yCut,
    headTop: envInfo.headTop,
    faceBox: { cx: facePx.cx, cy: facePx.cy, rx: facePx.rx, ry: facePx.ry },
    needsManualFrame: extraBig > 0 || coverage < 0.12 || coverage > 0.86 || gateRemovedFracPost > 0.12,
    pLo, pHi,
    dbg: { clusters: bgModel.clusters, tols: bgModel.tols, gradLimit, sideMaxY: bgModel.sideMaxY, predValid: bgModel.predValid, predRms: bgModel.predRms, predTol: bgModel.predTol }
  };
  return { mask, subj, alpha, diag, debug: { isBg, fg, env: envInfo.env, core: envInfo.core, ratio: bgModel.ratio } };
}

/** 掩膜质量摘要(确定性整数/浮点,用于构建摘要与测试) */
export function maskQuality(mask, w, h) {
  const n = w * h;
  let active = 0, sum = 0, sum2 = 0;
  const er = new Float32Array(n);
  // 3x3 腐蚀后的内部像素(邻域全 active)
  const act = new Uint8Array(n);
  for (let i = 0; i < n; i++) { act[i] = mask[i] > 0.03 ? 1 : 0; }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (act[i] && act[i - 1] && act[i + 1] && act[i - w] && act[i + w]) er[i] = mask[i];
    }
  }
  let eSum = 0, eSum2 = 0, eCnt = 0, gradSum = 0, gradCnt = 0, hfSum2 = 0;
  const blur = boxBlurFull(mask, w, h, 2);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (mask[i] > 0.03) { active++; sum += mask[i]; sum2 += mask[i] * mask[i]; }
      if (er[i] > 0) {
        eCnt++; eSum += mask[i]; eSum2 += mask[i] * mask[i];
        const gx = (mask[i + 1] - mask[i - 1]) * 0.5 + (mask[i + w + 1] - mask[i + w - 1]) * 0.25 + (mask[i - w + 1] - mask[i - w - 1]) * 0.25;
        const gy = (mask[i + w] - mask[i - w]) * 0.5 + (mask[i + w + 1] - mask[i + w - 1]) * 0.25 + (mask[i - w + 1] - mask[i - w - 1]) * 0.25;
        gradSum += Math.hypot(gx, gy);
        gradCnt++;
        const hf = mask[i] - blur[i];
        hfSum2 += hf * hf;
      }
    }
  }
  const meanActive = active ? sum / active : 0;
  const stdActive = active ? Math.sqrt(Math.max(0, sum2 / active - meanActive * meanActive)) : 0;
  const meanEr = eCnt ? eSum / eCnt : 0;
  const stdEr = eCnt ? Math.sqrt(Math.max(0, eSum2 / eCnt - meanEr * meanEr)) : 0;
  return {
    coverage: active / n,
    meanActive, stdActive,
    gradActive: gradCnt ? gradSum / gradCnt : 0,
    hfRatio: stdEr > 1e-5 ? Math.sqrt(hfSum2 / Math.max(1, eCnt)) / stdEr : 0,
    maxValue: mask.reduce((a, v) => Math.max(a, v), 0)
  };
}

// ---------- 头像生成 ----------

function percentilesOf(arr, qs) {
  if (!arr.length) return qs.map(() => 0);
  const s = Array.from(arr).sort((a, b) => a - b);
  return qs.map(q => s[clamp(Math.floor(q * (s.length - 1)), 0, s.length - 1)]);
}

/** 仅用于测试/预览的输出头像 RGBA + 诊断 */
export function buildAvatarV2(sample, facePx, prof, opts = {}) {
  const { w, h } = sample;
  const n = w * h;
  const useProfile = prof || PROFILES.photo;
  let R = Float32Array.from(sample.r);
  let G = Float32Array.from(sample.g);
  let B = Float32Array.from(sample.b);
  const fx = facePx.cx * w, fy = facePx.cy * h;
  const frx = Math.max(2, facePx.rx * w), fry = Math.max(2, facePx.ry * h);

  // 脸部椭圆采样(用于白平衡与曝光统计)
  const inFace = (i, scale = 1) => {
    const x = i % w, y = (i / w) | 0;
    const u = (x - fx) / (frx * scale), v = (y - fy) / (fry * scale);
    return u * u + v * v <= 1;
  };

  // 1) 偏色校正:只对明显色偏/泛黄/泛绿生效,避免改动画作自然色彩
  let mr = 0, mg = 0, mb = 0, mc = 0;
  for (let i = 0; i < n; i++) {
    if (!inFace(i, 1.25)) continue;
    const l = sample.lum[i];
    if (l < 0.05 || l > 0.97) continue;
    mr += R[i]; mg += G[i]; mb += B[i]; mc++;
  }
  if (mc > 10) {
    mr /= mc; mg /= mc; mb /= mc;
    const ml = 0.299 * mr + 0.587 * mg + 0.114 * mb;
    const cast = Math.max(Math.abs(mr - ml), Math.abs(mg - ml), Math.abs(mb - ml));
    if (cast > 0.045) {
      const k = clamp((cast - 0.04) / 0.10, 0, 1) * 0.9;
      const gr = clamp(ml / Math.max(0.04, mr), 0.72, 1.38);
      const gg = clamp(ml / Math.max(0.04, mg), 0.72, 1.38);
      const gb = clamp(ml / Math.max(0.04, mb), 0.72, 1.38);
      for (let i = 0; i < n; i++) {
        R[i] *= (1 - k) + k * gr;
        G[i] *= (1 - k) + k * gg;
        B[i] *= (1 - k) + k * gb;
      }
      if (cast > 0.085 || useProfile.avatarDesat > 0) {
        const ds = clamp((cast - 0.075) / 0.075, 0, 1) * 0.55 + (useProfile.avatarDesat || 0) * 0.35;
        const amt = clamp(ds, 0, 0.78);
        for (let i = 0; i < n; i++) {
          const l = 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i];
          R[i] = R[i] * (1 - amt) + l * amt;
          G[i] = G[i] * (1 - amt) + l * amt;
          B[i] = B[i] * (1 - amt) + l * amt;
        }
      }
    }
  }

  // 2) 曝光映射:脸部椭圆内的亮度 p4..p96 软肩压缩到 0.08..0.90,增益上限 2.2
  const faceLum = [];
  for (let i = 0; i < n; i++) if (inFace(i, 1.15)) faceLum.push(0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i]);
  if (faceLum.length < 20) for (let i = 0; i < n; i++) faceLum.push(0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i]);
  const [pLo, pHi] = percentilesOf(faceLum, [0.04, 0.96]);
  const tLo = 0.08, tHi = 0.90, tKnee = 0.82;
  const span = Math.max(1e-4, pHi - pLo);
  const gain = Math.min(useProfile.avatarGainMax || 2.2, (tHi - tLo) / span);
  const off = tLo - gain * pLo;
  const outL = new Float32Array(n);
  const preL = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const l0 = 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i];
    preL[i] = l0;
    let l = clamp(l0 * gain + off, 0, 1);
    if (l > tKnee) {
      const u = (l - tKnee) / (1 - tKnee);
      l = tKnee + (1 - tKnee) * Math.tanh(u * 0.95);
    }
    outL[i] = l;
  }
  for (let i = 0; i < n; i++) {
    const l0 = Math.max(1e-4, preL[i]);
    const f = outL[i] / l0;
    R[i] = clamp(R[i] * f, 0, 1);
    G[i] = clamp(G[i] * f, 0, 1);
    B[i] = clamp(B[i] * f, 0, 1);
  }
  // 2b) 全局影调平衡:暗背景肖像整体过暗时按亮度软伽马提亮阴影(保留高光软肩)
  let meanL = 0;
  for (let i = 0; i < n; i++) meanL += 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i];
  meanL /= n;
  if (meanL > 1e-4 && meanL < 0.40) {
    const gam = clamp(Math.log(0.40) / Math.log(Math.max(1e-3, meanL)), 0.5, 1.0);
    const floorL = 0.075;
    if (gam < 0.995) {
      for (let i = 0; i < n; i++) {
        const l = clamp(0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i], 0, 1);
        let l2 = floorL + (1 - floorL) * Math.pow(l, gam);
        if (l2 > tKnee) {
          const u = (l2 - tKnee) / (1 - tKnee);
          l2 = tKnee + (1 - tKnee) * Math.tanh(u * 0.9);
        }
        const delta = l2 - l;
        R[i] = clamp(R[i] + delta, 0, 1);
        G[i] = clamp(G[i] + delta, 0, 1);
        B[i] = clamp(B[i] + delta, 0, 1);
      }
    }
  }

  // 2c) 低反差肖像对比度恢复到可用区间(限定增益上限,避免拉成噪点)
  {
    let ml = 0, vl = 0;
    for (let i = 0; i < n; i++) {
      const l = 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i];
      ml += l; vl += l * l;
    }
    ml /= n; vl = Math.max(0, vl / n - ml * ml);
    const sl = Math.sqrt(vl);
    if (sl > 1e-4 && sl < 0.225) {
      const k = Math.min(1.35, 0.225 / sl);
      for (let i = 0; i < n; i++) {
        const l = clamp(0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i], 0, 1);
        let l2 = clamp(ml + (l - ml) * k, 0, 1);
        if (l2 > tKnee) {
          const u = (l2 - tKnee) / (1 - tKnee);
          l2 = tKnee + (1 - tKnee) * Math.tanh(u * 0.9);
        }
        const delta = l2 - l;
        R[i] = clamp(R[i] + delta, 0, 1);
        G[i] = clamp(G[i] + delta, 0, 1);
        B[i] = clamp(B[i] + delta, 0, 1);
      }
    }
  }

  // 3) 轻度去噪 + 受限锐化(保留 RGB 比例,不造锐化光环)
  const baseLum = new Float32Array(n);
  for (let i = 0; i < n; i++) baseLum[i] = 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i];
  const blurLum = boxBlurFull(baseLum, w, h, 1);
  const den = useProfile.avatarDenoise || 0;
  const sharp = useProfile.avatarSharpen || 0;
  const midSharp = useProfile.avatarMidSharpen || 0;
  const blurMid = midSharp > 0 ? boxBlurFull(baseLum, w, h, 2) : null;
  for (let i = 0; i < n; i++) {
    const l = baseLum[i];
    const lb = blurLum[i];
    const res = clamp(l - lb, -0.11, 0.11);
    let lT = l * (1 - den) + lb * den + sharp * res;
    if (blurMid) lT += midSharp * clamp(l - blurMid[i], -0.085, 0.085);
    lT = clamp(lT, 0, 1);
    const f = lT / Math.max(1e-4, l);
    R[i] = clamp(R[i] * f, 0, 1);
    G[i] = clamp(G[i] * f, 0, 1);
    B[i] = clamp(B[i] * f, 0, 1);
  }

  // 4) 可选背景净化:按掩膜轮廓 alpha 将场景背景替换为自适应中性影棚底(保留层次/对比,去除树叶/白边杂乱)
  if (opts.replaceBg && opts.alpha) {
    const a = opts.alpha;
    let br = 0, bg2 = 0, bb = 0, bn = 0;
    for (let i = 0; i < n; i++) {
      if (a[i] < 0.15) { br += R[i]; bg2 += G[i]; bb += B[i]; bn++; }
    }
    if (bn > 20) { br /= bn; bg2 /= bn; bb /= bn; } else { br = 0.34; bg2 = 0.33; bb = 0.31; }
    const bl0 = Math.max(1e-3, 0.299 * br + 0.587 * bg2 + 0.114 * bb);
    // 背景色向中性灰靠拢保留少量色温
    const nr = br / bl0 * 0.5 + 0.5, ng = bg2 / bl0 * 0.5 + 0.5, nb = bb / bl0 * 0.5 + 0.5;
    const nNorm = Math.max(1e-3, 0.299 * nr + 0.587 * ng + 0.114 * nb);
    const cr = nr / nNorm, cg = ng / nNorm, cb = nb / nNorm;
    // 候选底色亮度:选满足均值/欠曝约束且总体对比最大的中性底(暗室或浅纸)
    let bestT = 0.34, bestScore = -1;
    for (const tL of [0.10, 0.16, 0.22, 0.30, 0.40, 0.52, 0.64, 0.76, 0.88]) {
      let sum = 0, sum2 = 0, under = 0, over = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          const al = clamp(a[i], 0, 1);
          const nx = (x + 0.5) / w - 0.5, ny = (y + 0.5) / h - 0.5;
          const vig = 1 + 0.20 * (-ny) + 0.12 * Math.cos(nx * Math.PI * 1.4);
          const tex = 0.0;
          const bl2 = clamp(tL * vig + tex, 0, 1);
          const l = (0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i]) * al + bl2 * (1 - al);
          sum += l; sum2 += l * l;
          if (l <= 16 / 255) under++;
          if (l >= 245 / 255) over++;
        }
      }
      const mean = sum / n, variance = Math.max(0, sum2 / n - mean * mean), std = Math.sqrt(variance);
      const uf = under / n, of = over / n;
      if (mean < 88 / 255 || mean > 172 / 255 || uf > 0.16 || of > 0.06) continue;
      const score = std;
      if (score > bestScore) { bestScore = score; bestT = tL; }
    }
    const baseR = cr * bestT, baseG = cg * bestT, baseB = cb * bestT;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const al = clamp(a[i], 0, 1);
        if (al >= 0.999) continue;
        const nx = (x + 0.5) / w - 0.5, ny = (y + 0.5) / h - 0.5;
        const vig = 1 + 0.20 * (-ny) + 0.12 * Math.cos(nx * Math.PI * 1.4);
        const tex = 0.0;
        const scale = Math.max(0, (bestT * vig + tex) / Math.max(1e-4, bestT));
        const brc = clamp(baseR * scale, 0, 1), bgc = clamp(baseG * scale, 0, 1), bbc = clamp(baseB * scale, 0, 1);
        R[i] = R[i] * al + brc * (1 - al);
        G[i] = G[i] * al + bgc * (1 - al);
        B[i] = B[i] * al + bbc * (1 - al);
      }
    }
  }

  // 4b) 最终影调守护(确定性): 暗部底线抬升、全局对比下限、脸窗过曝/过亮与整体过亮收敛
  //    只做单调亮度曲线;参数在 512-bin 直方图上搜索,再按精确像素亮度套用。
  let toneGuard = { applied: false, k: 1, s: 1, mcap: 1 };
  {
    const BINS = 512;
    const KNEE = 0.82, TOE = 0.085, FLOOR = 0.080;
    const hg = new Float64Array(BINS), hf = new Float64Array(BINS);
    const faceFlags = new Uint8Array(n);
    const ffx = facePx.cx * w, ffy = facePx.cy * h;
    const ffxR = Math.max(1, facePx.rx * w), ffyR = Math.max(1, facePx.ry * h);
    const L0 = new Float32Array(n);
    let faceN = 0, under16N = 0, mu = 0;
    for (let i = 0; i < n; i++) {
      const l = 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i];
      L0[i] = l; mu += l;
      if (l <= 16.5 / 255) under16N++;
      hg[clamp(Math.floor(l * BINS), 0, BINS - 1)]++;
    }
    mu /= n;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5 - ffx) / ffxR, v = (y + 0.5 - ffy) / ffyR;
        if (u * u + v * v > 1) continue;
        const i = y * w + x;
        faceFlags[i] = 1; faceN++;
        hf[clamp(Math.floor(L0[i] * BINS), 0, BINS - 1)]++;
      }
    }
    if (faceN === 0) {
      for (let i = 0; i < n; i++) { faceFlags[i] = 1; hf[clamp(Math.floor(L0[i] * BINS), 0, BINS - 1)]++; }
      faceN = n;
    }
    const baseHL = (l, k, s) => {
      let x = mu + (l - mu) * k;
      if (x < 0) x = 0; else if (x > 1) x = 1;
      if (s < 1 && x > KNEE) {
        const u = (x - KNEE) / (1 - KNEE);
        const v = s * u / (s + (1 - s) * u);
        x = KNEE + (1 - KNEE) * v;
      }
      return x;
    };
    const applyFloor = (x) => x <= TOE ? FLOOR + (TOE - FLOOR) * (x / TOE) : x;
    const evalCurve = (k, s, useFloor) => {
      let meanPre = 0, fsumPre = 0;
      for (let b = 0; b < BINS; b++) {
        const cb = hg[b], cf = hf[b];
        if (!cb && !cf) continue;
        const pb = baseHL((b + 0.5) / BINS, k, s);
        if (cb) meanPre += pb * cb;
        if (cf) fsumPre += pb * cf;
      }
      meanPre /= n;
      const fMeanPre = fsumPre / Math.max(1, faceN);
      let mcap = 1;
      if (meanPre > 0.668) mcap = Math.min(mcap, 0.668 / meanPre);
      if (fMeanPre > 0.753) mcap = Math.min(mcap, 0.753 / fMeanPre);
      let gs = 0, gs2 = 0, fs = 0, fs2 = 0, fOver = 0;
      for (let b = 0; b < BINS; b++) {
        const cb = hg[b], cf = hf[b];
        if (!cb && !cf) continue;
        let v = baseHL((b + 0.5) / BINS, k, s) * mcap;
        if (useFloor) v = applyFloor(v);
        if (cb) { gs += v * cb; gs2 += v * v * cb; }
        if (cf) {
          fs += v * cf; fs2 += v * v * cf;
          if (v > 241 / 255) fOver += cf;
        }
      }
      const mean = gs / n, std = Math.sqrt(Math.max(0, gs2 / n - mean * mean));
      const fMean = fs / Math.max(1, faceN), fStd = Math.sqrt(Math.max(0, fs2 / Math.max(1, faceN) - fMean * fMean));
      const over = fOver / Math.max(1, faceN);
      const ok = std >= 0.226 && mean <= 0.668 && fMean <= 0.750 && fStd >= 0.166 && over <= 0.025;
      return { ok, mean, std, fMean, fStd, over, mcap };
    };
    const baseFloor = under16N / n > 0.085;
    let chosenK = 1, chosenS = 1;
    let baseRec = evalCurve(1, 1, baseFloor);
    const searched = !baseRec.ok;
    if (searched) {
      let best = null;
      for (let ki = 0; ki <= 30; ki++) {
        const k = 1 + ki * 0.01;
        for (let si = 0; si <= 45; si++) {
          const s = 1 - si * 0.01;
          if (s < 0.55 - 1e-9) break;
          const rec = evalCurve(k, s, true);
          if (!rec.ok) continue;
          const cost = Math.abs(k - 1) * 2.0 + (1 - s) * 0.6;
          if (!best || cost < best.cost - 1e-9) best = { k, s, cost };
        }
      }
      if (best) { chosenK = best.k; chosenS = best.s; }
    }
    const changed = searched || chosenK !== 1 || chosenS !== 1 || baseRec.mcap < 0.9999;
    const doFloor = baseFloor || changed;
    if (changed || doFloor) {
      const mcap = (() => {
        let meanPre = 0, fsumPre = 0;
        for (let i = 0; i < n; i++) {
          const pb = baseHL(L0[i], chosenK, chosenS);
          meanPre += pb;
          if (faceFlags[i]) fsumPre += pb;
        }
        meanPre /= n; const fm = fsumPre / Math.max(1, faceN);
        let mc = 1;
        if (meanPre > 0.668) mc = Math.min(mc, 0.668 / meanPre);
        if (fm > 0.753) mc = Math.min(mc, 0.753 / fm);
        return mc;
      })();
      for (let i = 0; i < n; i++) {
        const l = L0[i];
        let x = null;
        if (chosenK !== 1 || chosenS !== 1 || mcap < 0.9999) x = baseHL(l, chosenK, chosenS) * mcap;
        else x = l;
        if (doFloor) x = applyFloor(x);
        const d = x - l;
        if (d !== 0) {
          R[i] = clamp(R[i] + d, 0, 1);
          G[i] = clamp(G[i] + d, 0, 1);
          B[i] = clamp(B[i] + d, 0, 1);
        }
      }
      toneGuard = { applied: true, k: chosenK, s: chosenS, mcap, floor: doFloor };
    }
  }

  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    rgba[o] = Math.round(R[i] * 255);
    rgba[o + 1] = Math.round(G[i] * 255);
    rgba[o + 2] = Math.round(B[i] * 255);
    rgba[o + 3] = 255;
  }
  const jpeg = encodeJpegRgba(rgba, w, h, AVA_JPEG_QUALITY);
  const diag = { gain, pLo, pHi, toneGuard, outFace: { cx: facePx.cx, cy: facePx.cy, rx: facePx.rx, ry: facePx.ry } };
  return { jpeg, rgba, diag };
}

// ---------- 离线字母图版占位 ----------

const GLYPHS = Object.freeze({
  W: {
    segs: [
      [14, 12, 32, 128, 13], [32, 128, 50, 44, 12], [50, 44, 68, 128, 12], [68, 128, 86, 12, 13]
    ],
    rects: [[5, 5, 25, 14], [39, 5, 59, 13], [75, 5, 95, 14]],
    circles: []
  },
  D: {
    segs: [[28, 8, 28, 132, 16]],
    rects: [[16, 3, 44, 13], [16, 127, 44, 137]],
    circles: [],
    arcs: [{ cx: 28, cy: 70, rx: 58, ry: 56, half: 16, side: 'right' }]
  },
  J: {
    segs: [[64, 8, 64, 92, 16]],
    rects: [[48, 3, 84, 13]],
    circles: [[24, 82, 9]],
    arcs: [{ cx: 40, cy: 92, rx: 24, ry: 24, half: 8, side: 'bottom' }]
  },
  L: {
    segs: [[30, 10, 30, 126, 18], [30, 126, 78, 126, 18], [78, 126, 78, 114, 14]],
    rects: [[18, 4, 42, 14], [66, 126, 86, 136]],
    circles: [],
    arcs: []
  }
});

function inGlyph(initial, gx, gy) {
  const g = GLYPHS[initial] || GLYPHS.D;
  for (const s of g.segs) {
    const [x0, y0, x1, y1, t] = s;
    const dx = x1 - x0, dy = y1 - y0;
    const len2 = dx * dx + dy * dy;
    let t2 = len2 ? ((gx - x0) * dx + (gy - y0) * dy) / len2 : 0;
    t2 = clamp(t2, 0, 1);
    const px = x0 + dx * t2, py = y0 + dy * t2;
    if (Math.hypot(gx - px, gy - py) <= t / 2) return true;
  }
  for (const r of g.rects || []) {
    if (gx >= r[0] && gx <= r[2] && gy >= r[1] && gy <= r[3]) return true;
  }
  for (const c of g.circles || []) {
    if (Math.hypot(gx - c[0], gy - c[1]) <= c[2]) return true;
  }
  for (const a of g.arcs || []) {
    const nx = (gx - a.cx) / a.rx, ny = (gy - a.cy) / a.ry;
    const rad = Math.hypot(nx, ny);
    const outer = Math.abs(rad - 1) * Math.min(a.rx, a.ry) <= a.half;
    const inner = rad < 1 - a.half / Math.min(a.rx, a.ry);
    if (a.side === 'right' && gx >= a.cx && outer) return true;
    if (a.side === 'bottom' && gy >= a.cy - 2 && outer && !(gy < a.cy && nx > 0)) return true;
  }
  return false;
}

/**
 * 确定性离线字母图版占位:
 *   - 头像:深色底 + 象牙圆章 + 深色衬线首字母 + 双金环(圆形裁切安全)
 *   - 掩膜:360x450 灰度,黑底上给出可被星尘聚合的清晰字母与圆章双环
 */
export function buildLetterPlate(id, initial) {
  const ch = String(initial || '?').toUpperCase().slice(0, 1);
  // ---- 头像 128x128:2x 超采样后缩小 ----
  const S = AVA_SIZE;
  const SS = 2;
  const W2 = S * SS;
  const rgba2 = new Float32Array(W2 * W2 * 4);
  const cx = W2 / 2, cy = W2 / 2, Rdisc = W2 * 0.385;
  for (let y = 0; y < W2; y++) {
    for (let x = 0; x < W2; x++) {
      const nx = (x + 0.5) / W2, ny = (y + 0.5) / W2;
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      // 背景:深墨蓝径向渐变 + 细腻斜纹(确定性,无随机)
      const bgv = 0.5 + 0.5 * Math.cos((nx - 0.5) * 2.6) * Math.cos((ny - 0.5) * 2.6);
      let r = 0.065 + 0.040 * bgv, g = 0.085 + 0.048 * bgv, b = 0.125 + 0.065 * bgv;
      const grain = 0.006 * Math.sin((x * 0.31 + y * 0.17) * 2.1) * Math.sin((x * 0.11 - y * 0.23) * 1.7);
      r += grain; g += grain; b += grain;
      // 徽章外圈双金环
      const ringOuter = Math.abs(d - Rdisc * 1.075) <= W2 * 0.007;
      const ringInner = Math.abs(d - Rdisc * 1.015) <= W2 * 0.004;
      // 圆章底:象牙羊皮纸色
      if (d <= Rdisc) {
        const t = d / Rdisc;
        const sh = 1 - 0.10 * t * t;
        r = 0.905 * sh; g = 0.865 * sh; b = 0.775 * sh;
        const n = 0.006 * Math.sin(x * 0.41 + y * 0.27) * Math.sin(x * 0.13 - y * 0.37);
        r += n; g += n; b += n;
      }
      // 圆章内细边线
      if (Math.abs(d - Rdisc * 0.92) <= W2 * 0.0035) { r = 0.55; g = 0.44; b = 0.24; }
      if (ringOuter || ringInner) { r = 0.80; g = 0.66; b = 0.38; }
      // 字母(暗墨色)
      if (d <= Rdisc * 0.88) {
        const gh = W2 * 0.50; // 字形高度
        const gw = gh * 100 / 140;
        const gx = (nx - 0.5) * W2 / gw * 100 + 50;
        const gy = ((ny - 0.49) * W2 / gh) * 140 + 70;
        if (inGlyph(ch, gx, gy)) { r = 0.095; g = 0.125; b = 0.185; }
      }
      const o = (y * W2 + x) * 4;
      rgba2[o] = clamp(r, 0, 1); rgba2[o + 1] = clamp(g, 0, 1); rgba2[o + 2] = clamp(b, 0, 1); rgba2[o + 3] = 1;
    }
  }
  const rgba = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const o = ((y * SS + sy) * W2 + x * SS + sx) * 4;
        r += rgba2[o]; g += rgba2[o + 1]; b += rgba2[o + 2];
      }
      const o = (y * S + x) * 4;
      rgba[o] = Math.round(r / (SS * SS) * 255);
      rgba[o + 1] = Math.round(g / (SS * SS) * 255);
      rgba[o + 2] = Math.round(b / (SS * SS) * 255);
      rgba[o + 3] = 255;
    }
  }
  const avatarJpeg = encodeJpegRgba(rgba, S, S, AVA_JPEG_QUALITY);

  // ---- 掩膜 360x450:黑底 + 圆章微光 + 亮字母 + 双环 ----
  const mw = MASK_W, mh = MASK_H;
  const mask = new Float32Array(mw * mh);
  const mcx = mw / 2, mcy = mh * 0.42, mR = 136;
  const gh = 152, gw = gh * 100 / 140;
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      const dx = x + 0.5 - mcx, dy = y + 0.5 - mcy;
      const d = Math.hypot(dx, dy);
      let v = 0;
      if (d <= mR) {
        const t = d / mR;
        v = 0.235 + 0.055 * (1 - t * t);
        if (Math.abs(d - mR * 0.92) <= 1.6) v = 0.44;
        else if (d <= mR * 0.88) {
          const gx = (dx / gw) * 100 + 50;
          const gy = ((y + 0.5 - (mcy - 4)) / gh) * 140 + 70;
          if (inGlyph(ch, gx, gy)) v = 0.94;
        }
      }
      // 圆章外侧双金环(与头像视觉一致,供星尘聚合成徽记轮廓)
      if (Math.abs(d - mR * 1.075) <= 3.2) v = 0.70;
      else if (Math.abs(d - mR * 1.015) <= 1.8) v = 0.56;
      mask[y * mw + x] = v;
    }
  }
  const maskPng = grayToPng(mask, mw, mh);
  return { id, initial: ch, avatarJpeg, maskPng, mask };
}

// ---------- 构建辅助 ----------

/** 解析覆盖表条目并校验源文件指纹(无覆盖返回 null) */
export function validateOverride(id, override, srcBuf, srcInfo) {
  if (!override) return null;
  if (override.type && !PROFILE_TYPES.has(override.type)) {
    throw new Error(`${id}: 覆盖 type "${override.type}" 不在 ${[...PROFILE_TYPES].join('/')} 中`);
  }
  if (!srcBuf) throw new Error(`${id}: 覆盖表要求源文件存在`);
  if (override.sourceFile && override.sourceFile !== `${id}.jpg` && override.sourceFile !== `${id}.png`) {
    throw new Error(`${id}: 覆盖表 sourceFile "${override.sourceFile}" 与人物 id 不匹配`);
  }
  const sha = sha256Hex(srcBuf);
  if (override.sourceSha256 && override.sourceSha256 !== sha) {
    throw new Error(`${id}: 源文件 SHA-256 与覆盖表不一致(期望 ${override.sourceSha256}, 实际 ${sha})`);
  }
  if (override.sourceWidth && override.sourceWidth !== srcInfo.w) {
    throw new Error(`${id}: 源文件宽与覆盖表不一致(期望 ${override.sourceWidth}, 实际 ${srcInfo.w})`);
  }
  if (override.sourceHeight && override.sourceHeight !== srcInfo.h) {
    throw new Error(`${id}: 源文件高与覆盖表不一致(期望 ${override.sourceHeight}, 实际 ${srcInfo.h})`);
  }
  const allowed = new Set(['sourceFile', 'sourceSha256', 'sourceWidth', 'sourceHeight', 'crop', 'face', 'faceR', 'type', 'reason']);
  for (const k of Object.keys(override)) {
    if (!allowed.has(k)) throw new Error(`${id}: 覆盖表出现不允许的字段 "${k}"(只允许 crop/face/faceR/type 及源指纹)`);
  }
  return { sha };
}

/** 真实来源人物:返回 { avatarJpeg, mask (Float32Array|null), maskPng, geom, maskDiag } */
export function processRealPortrait({ srcBuf, override }) {
  const img = decodeImage(srcBuf);
  const geom = computeGeometry(img.w, img.h, override);
  const maskSample = resampleImage(img, img.w, img.h, geom.mask.frame, MASK_W, MASK_H);
  const m = buildMaskV2(maskSample, geom.mask.face, geom.prof);
  const maskPng = grayToPng(m.mask, MASK_W, MASK_H);
  const avatarSample = resampleImage(img, img.w, img.h, geom.avatar.frame, AVA_SIZE, AVA_SIZE);
  let avAlpha = null;
  if (geom.prof.avatarBgClean) {
    avAlpha = new Float32Array(AVA_SIZE * AVA_SIZE);
    const mf = geom.mask.frame, af = geom.avatar.frame;
    const mw = mf.x1 - mf.x0, mh = mf.y1 - mf.y0, aw = af.x1 - af.x0, ah = af.y1 - af.y0;
    for (let y = 0; y < AVA_SIZE; y++) {
      for (let x = 0; x < AVA_SIZE; x++) {
        const sx = af.x0 + (x + 0.5) / AVA_SIZE * aw;
        const sy = af.y0 + (y + 0.5) / AVA_SIZE * ah;
        const u = (sx - mf.x0) / mw * MASK_W - 0.5;
        const v = (sy - mf.y0) / mh * MASK_H - 0.5;
        if (u < -1 || v < -1 || u > MASK_W || v > MASK_H) continue;
        const x0 = Math.floor(u), y0 = Math.floor(v), tx = u - x0, ty = v - y0;
        const a00 = m.alpha[clamp(y0, 0, MASK_H - 1) * MASK_W + clamp(x0, 0, MASK_W - 1)];
        const a10 = m.alpha[clamp(y0, 0, MASK_H - 1) * MASK_W + clamp(x0 + 1, 0, MASK_W - 1)];
        const a01 = m.alpha[clamp(y0 + 1, 0, MASK_H - 1) * MASK_W + clamp(x0, 0, MASK_W - 1)];
        const a11 = m.alpha[clamp(y0 + 1, 0, MASK_H - 1) * MASK_W + clamp(x0 + 1, 0, MASK_W - 1)];
        avAlpha[y * AVA_SIZE + x] = (a00 * (1 - tx) + a10 * tx) * (1 - ty) + (a01 * (1 - tx) + a11 * tx) * ty;
      }
    }
  }
  const av = buildAvatarV2(avatarSample, geom.avatar.face, geom.prof, { alpha: avAlpha, replaceBg: !!geom.prof.avatarBgClean });
  return {
    imgW: img.w, imgH: img.h,
    geom,
    avatarJpeg: av.jpeg,
    avatarDiag: av.diag,
    mask: m.mask,
    maskPng,
    maskDiag: m.diag
  };
}

/** 仅生成头像(旗舰使用,掩膜沿用既有 public/<id>-mask.png) */
export function processAvatarOnly({ srcBuf, override }) {
  const img = decodeImage(srcBuf);
  const geom = computeGeometry(img.w, img.h, override);
  const avatarSample = resampleImage(img, img.w, img.h, geom.avatar.frame, AVA_SIZE, AVA_SIZE);
  const av = buildAvatarV2(avatarSample, geom.avatar.face, geom.prof);
  return { imgW: img.w, imgH: img.h, geom, avatarJpeg: av.jpeg, avatarDiag: av.diag };
}
