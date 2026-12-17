/**
 * 从 public/marx-mask.png(亮度掩膜:越亮粒子越密)采样星尘点位。
 * 返回归一化坐标(x∈[-w/2,w/2], y∈[-h/2,h/2])与亮度权重,单位与肖像高度无关,
 * 由调用方统一缩放到世界坐标。
 * 加载带超时与监听/URL 清理;多张掩膜只并行预加载,采样严格按 URL 顺序同步执行。
 */
export function loadImage(url, { timeout = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let settled = false;
    let timer = 0;
    const cleanup = () => {
      clearTimeout(timer);
      timer = 0;
      img.onload = null;
      img.onerror = null;
    };
    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      img.src = '';
      reject(err);
    };
    img.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(img);
    };
    img.onerror = () => fail(new Error(`掩膜图加载失败: ${url}`));
    const ms = Number.isFinite(timeout) && timeout > 0 ? timeout : 15000;
    timer = setTimeout(() => fail(new Error(`掩膜图加载超时: ${url}`)), ms);
    img.src = url;
  });
}

/** 同步采样已加载的掩膜图(含 CDF 构建与 rng 消费顺序,视觉基线单源) */
export function sampleImage(img, count, { gamma = 1.35, floor = 0.04, rng = Math.random } = {}) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, w, h).data;

  const n = w * h;
  const cdf = new Float32Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    let v = data[i * 4] / 255;           // 灰度图取红通道
    v = v < floor ? 0 : Math.pow((v - floor) / (1 - floor), gamma);
    acc += v;
    cdf[i] = acc;
  }

  const pts = new Float32Array(count * 2);
  const bright = new Float32Array(count);
  const aspect = w / h;
  for (let k = 0; k < count; k++) {
    const r = rng() * acc;
    let lo = 0, hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] < r) lo = mid + 1; else hi = mid;
    }
    const i = lo;
    const px = i % w, py = (i / w) | 0;
    pts[k * 2] = px / w - 0.5;
    pts[k * 2 + 1] = 0.5 - py / h;
    bright[k] = data[i * 4] / 255;
  }
  return { pts, bright, aspect };
}

export async function samplePortrait(url, count, { gamma = 1.35, floor = 0.04, rng = Math.random, timeout = 15000 } = {}) {
  const img = await loadImage(url, { timeout });
  return sampleImage(img, count, { gamma, floor, rng });
}

/**
 * 并行预加载多张掩膜,全部到齐后按 urls 原顺序共用同一 rng 同步采样(每张 count 个点),
 * 返回 [{pts, bright, aspect}],顺序即四块肖像平面(每 90° 一位)。
 * 预加载阶段不触碰 rng,采样顺序与旧串行实现一致,星↔句配对与视觉基线不变。
 */
export async function samplePortraits(urls, count, opts = {}) {
  const settled = await Promise.allSettled(urls.map((url) => loadImage(url, opts)));
  const imgs = [];
  const failed = [];
  settled.forEach((r, k) => {
    if (r.status === 'fulfilled') {
      imgs.push(r.value);
      return;
    }
    const reason = r.reason && r.reason.message ? String(r.reason.message) : `${urls[k]}: ${r.reason}`;
    // 外层已标明「掩膜图加载失败(N/M)」,单条去掉 loadImage 的统一前缀以免文案重复
    const prefix = '掩膜图加载失败: ';
    failed.push(reason.startsWith(prefix) ? reason.slice(prefix.length) : reason);
  });
  if (failed.length) {
    throw new Error(`掩膜图加载失败(${failed.length}/${urls.length}): ${failed.join('; ')}`);
  }
  const out = [];
  for (const img of imgs) out.push(sampleImage(img, count, opts));
  return out;
}
