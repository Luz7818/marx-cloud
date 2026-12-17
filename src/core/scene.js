import * as THREE from 'three';
import { easeInOutCubic } from './easing.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// 四块肖像平面:法线朝向 k·90°(k=0 面向 +Z,即初始视角)
const N = [0, 1, 2, 3].map(k => {
  const th = (k * Math.PI) / 2;
  return { nx: Math.sin(th), nz: Math.cos(th) };
});

export function createScene(canvas, cloud, backdrop, { planes }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setClearColor(new THREE.Color('#07080f'), 1);
  // 减少动态偏好:不自动巡游、不做空闲摇摆、flyTo 默认 0.15s;随媒体查询变化实时更新
  const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = reduceMQ.matches;
  const onReduceChange = (e) => { reducedMotion = !!e.matches; };
  if (typeof reduceMQ.addEventListener === 'function') reduceMQ.addEventListener('change', onReduceChange);
  else if (typeof reduceMQ.addListener === 'function') reduceMQ.addListener(onReduceChange);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  const target = new THREE.Vector3(0, 0.1, 0);
  scene.add(backdrop);
  scene.add(cloud.points);

  // ---- 自定义环绕状态 ----
  const state = {
    theta: 0, phi: 1.42,
    radius: 10,
    fit: 10,
    spread: 0,
    lastInteract: -1e9,
    dragging: false,
    pointers: new Map(),
    pinchDist: 0,
    // 自动巡游:像位停留 DWELL 秒 → TRAVEL 秒转到下一位
    autoArmed: false, autoT: 0, traveling: false, fromTheta: 0, toTheta: 0,
    speed: 1,
    fly: null,
    paused: false,
    shift: false,
    // 朝向权重
    weights: [1, 0, 0, 0], activePlane: 0, maxW: 1
  };
  const DWELL = 9, TRAVEL = 8;

  function computeFit(aspect) {
    const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
    let fit = 0;
    for (const p of planes) {
      const rH = p.h / (0.74 * 2 * tanHalf);
      const rW = p.w / (0.94 * 2 * tanHalf * aspect);
      fit = Math.max(fit, rH, rW);
    }
    return fit;
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    // 嵌入式 webview 启动瞬间视口可能为 0,此时跳过(逐帧自愈检查会补一次)
    if (!w || !h) return;
    const fit = computeFit(w / h);
    if (!Number.isFinite(fit)) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    state.fit = fit;
    state.radius = Number.isFinite(state.radius)
      ? clamp(state.radius, state.fit * 0.42, state.fit * 3.4)
      : state.fit; // 之前被污染成 NaN/Infinity 时自愈
    state.vw = w; state.vh = h;
  }
  window.addEventListener('resize', resize);
  resize();
  state.radius = Number.isFinite(state.radius) ? state.radius : state.fit;

  // ---- 指针交互 ----
  const clickHandlers = [];
  let downX = 0, downY = 0, downT = 0, maxPointers = 0;

  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* 合成事件无真实 pointerId */ }
    state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    maxPointers = Math.max(maxPointers, state.pointers.size);
    state.dragging = true;
    state.lastInteract = performance.now();
    state.fly = null;
    downX = e.clientX; downY = e.clientY; downT = performance.now();
    inputSinceFrame = true;
    if (state.pointers.size === 2) {
      const [a, b] = [...state.pointers.values()];
      state.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = state.pointers.get(e.pointerId);
    if (!p) { return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    state.lastInteract = performance.now();
    if (state.pointers.size === 1) {
      state.theta -= dx * 0.005;
      state.phi = clamp(state.phi - dy * 0.005, 0.55, 2.5);
    } else if (state.pointers.size === 2) {
      const [a, b] = [...state.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (state.pinchDist > 0) {
        state.radius = clamp(state.radius * (state.pinchDist / d), state.fit * 0.42, state.fit * 3.4);
      }
      state.pinchDist = d;
    }
    inputSinceFrame = true;
    pumpOnInput();
  });

  const endPointer = (e) => {
    state.pointers.delete(e.pointerId);
    if (state.pointers.size === 0) state.dragging = false;
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (maxPointers === 1 && moved < 6 && performance.now() - downT < 500) {
      clickHandlers.forEach(fn => fn(e.clientX, e.clientY, e));
    }
    if (state.pointers.size === 0) maxPointers = 0;
    inputSinceFrame = true;
    pumpOnInput();
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', (e) => { state.pointers.delete(e.pointerId); if (!state.pointers.size) state.dragging = false; });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.lastInteract = performance.now();
    state.fly = null;
    state.radius = clamp(state.radius * Math.exp(e.deltaY * 0.0012), state.fit * 0.42, state.fit * 3.4);
    inputSinceFrame = true;
    pumpOnInput();
  }, { passive: false });

  // ---- 键盘飞行:WASD 转向、QE 进退、P 暂停巡游(输入框内不劫持按键) ----
  const keys = new Set();
  const pauseFns = [];
  const isField = (el) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable === true);
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (isField(e.target)) return;
    const k = e.key.toLowerCase();
    state.shift = e.shiftKey;
    if ('wasdqe'.includes(k)) {
      keys.add(k);
      state.lastInteract = performance.now();
      state.fly = null;
      e.preventDefault();
    } else if (k === 'p') {
      state.paused = !state.paused;
      pauseFns.forEach(fn => fn(state.paused));
    }
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); state.shift = e.shiftKey; });
  window.addEventListener('blur', () => keys.clear());

  function flyControls(dt) {
    if (!keys.size) return;
    const fast = state.shift ? 2.2 : 1;
    const yaw = 1.5 * fast * dt, pit = 1.1 * fast * dt, dol = 7 * fast * dt;
    if (keys.has('a')) state.theta += yaw;
    if (keys.has('d')) state.theta -= yaw;
    if (keys.has('w')) state.phi = clamp(state.phi - pit, 0.55, 2.5);
    if (keys.has('s')) state.phi = clamp(state.phi + pit, 0.55, 2.5);
    if (keys.has('q')) state.radius = clamp(state.radius - dol, state.fit * 0.42, state.fit * 3.4);
    if (keys.has('e')) state.radius = clamp(state.radius + dol, state.fit * 0.42, state.fit * 3.4);
    state.lastInteract = performance.now();
    inputSinceFrame = true;
  }

  // ---- 渲染循环 ----
  const tickFns = [];
  const dir = new THREE.Vector3();
  let prev = performance.now();
  let lastFrameAt = 0;
  let lastRafAt = 0;
  // WebGL 上下文丢失/恢复:丢失时暂停 render,恢复后 resize 并通知
  let contextLost = false;
  const lostFns = [];
  const restoredFns = [];
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    lostFns.forEach(fn => fn());
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    resize();
    restoredFns.forEach(fn => fn());
  });

  function frame(now, pumped = false) {
    lastFrameAt = now;
    if (!pumped) lastRafAt = now;
    const dt = Math.max(0, Math.min(0.05, (now - prev) / 1000));
    prev = now;
    const t = now / 1000;

    // 视口尺寸逐帧自愈(嵌入式 webview 冷启动 0×0 的场景)
    if (canvas.clientWidth !== state.vw || canvas.clientHeight !== state.vh) resize();

    // 键盘飞行(与自动巡游互斥:按键即接管)
    flyControls(dt);

    // 飞抵:平滑转到目标方位角(取与当前最近的等价角)
    if (state.fly) {
      state.fly.t += dt;
      const u = state.fly.dur > 0 ? Math.min(1, state.fly.t / state.fly.dur) : 1;
      const e = easeInOutCubic(u);
      state.theta = state.fly.from + (state.fly.to - state.fly.from) * e;
      if (u >= 1) state.fly = null;
    }

    // 自动巡游:开场进入后武装;空闲 4 秒起,像位停留 DWELL 后用 TRAVEL 转到下一位
    const idle = now - state.lastInteract > 4000;
    if (state.autoArmed && idle && !state.fly && !state.paused && !reducedMotion) {
      state.autoT += dt * state.speed;
      if (!state.traveling && state.autoT > DWELL) {
        state.traveling = true;
        state.autoT = 0;
        state.fromTheta = state.theta;
        const HALF = Math.PI / 2;
        state.toTheta = (Math.floor(state.theta / HALF) + 1) * HALF;
      }
      if (state.traveling) {
        const u = Math.min(1, state.autoT / TRAVEL);
        const e = easeInOutCubic(u); // 曲线单源:src/core/easing.js
        state.theta = state.fromTheta + (state.toTheta - state.fromTheta) * e;
        if (u >= 1) {
          state.traveling = false;
          state.autoT = 0;
          state.theta = state.toTheta % (Math.PI * 2);
        }
      }
    } else {
      state.autoT = 0;
      state.traveling = false;
    }

    // 空闲后轻微摇摄,让肖像保持呼吸感(减少动态偏好下不动)
    const swayAmp = lerp(state.swayAmp || 0, idle && !reducedMotion ? 1 : 0, Math.min(1, dt * 1.5));
    state.swayAmp = swayAmp;
    const swayTheta = Math.sin(t * 0.14) * 0.10 * swayAmp;
    const swayPhi = Math.sin(t * 0.1 + 1.3) * 0.05 * swayAmp;

    const th = state.theta + swayTheta;
    const ph = clamp(state.phi + swayPhi, 0.55, 2.5);
    const sp = Math.sin(ph);
    dir.set(sp * Math.sin(th), Math.cos(ph), sp * Math.cos(th));
    camera.position.copy(target).addScaledVector(dir, state.radius);
    camera.lookAt(target);

    // 相机朝向与四块肖像平面法线的夹角 → 各平面权重;45° 过渡区全部散成星云
    let maxW = 0, active = 0;
    for (let k = 0; k < 4; k++) {
      const facing = dir.x * N[k].nx + dir.z * N[k].nz;
      const w = facing <= 0.7 ? 0 : smoothstep(0.7, 0.965, facing);
      state.weights[k] = w;
      if (w > maxW) { maxW = w; active = k; }
    }
    state.maxW = maxW;
    state.activePlane = active;

    const spreadTarget = 1 - maxW;
    state.spread = lerp(state.spread, spreadTarget, Math.min(1, dt * 3.2));
    cloud.uniforms.uSpread.value = state.spread;
    cloud.uniforms.uW0.value = state.weights[0];
    cloud.uniforms.uW1.value = state.weights[1];
    cloud.uniforms.uW2.value = state.weights[2];
    cloud.uniforms.uW3.value = state.weights[3];
    cloud.uniforms.uTime.value = t;
    if (backdrop.material.uniforms) backdrop.material.uniforms.uTime.value = t;

    if (!contextLost) renderer.render(scene, camera);
    inputSinceFrame = false;
    tickFns.forEach(fn => fn(dt, t, now));
    // 泵动帧不再注册 rAF:节流环境里否则每次泵动都会多留一个待触发回调,恢复时成倍渲染
    if (!pumped) requestAnimationFrame((n) => frame(n, false));
  }
  requestAnimationFrame((n) => frame(n, false));
  // 兜底驱动:rAF 被节流的环境(后台标签、自动化截图、OBS 抓屏)仍保持画面可用
  setInterval(() => {
    const n = performance.now();
    if (n - lastFrameAt > 400) frame(n, true);
  }, 300);

  // rAF 停摆的 webview 里,拖拽/滚轮必须自己出画,否则改了角度却看不到动静。
  // 用「输入未出画」标记而非时间差判定:循环正常时下一帧就会清掉,不会多渲染。
  let inputSinceFrame = false;
  function pumpOnInput() {
    if (!inputSinceFrame) return;
    inputSinceFrame = false;
    frame(performance.now(), true);
  }

  // ---- 拾取:CPU 复算着色器位置 → 屏幕空间最近邻,任何姿态(成形/散开/徽章)都可用 ----
  const fract = (v) => v - Math.floor(v);
  let groupCache = null;   // 四团星位缓存(与相机无关,只算一次)

  // 与着色器 groupPos 同公式:本组落在镰刀锤子上,其余组退为外晕球壳
  function buildGroupCache(emScale, haloR) {
    const n = cloud.count;
    const sd = cloud.seeds, gp = cloud.groupIdx, eb = cloud.emblem;
    const groupPos = (k, seed, g, i, out) => {
      const mine = Math.abs(g - k) < 0.5 ? 1 : 0;
      const ca = Math.cos(k * 1.5707963), sa = Math.sin(k * 1.5707963);
      const ex = eb[i * 2] * emScale, ey = eb[i * 2 + 1] * emScale;
      const ez = (fract(seed * 13.7) - 0.5) * 0.18;
      const r = haloR * (0.95 + 0.45 * fract(seed * 11.3 + k * 0.07));
      const th = fract(seed * 3.7 + k * 0.31) * 6.2831853;
      const ph = Math.acos(2 * fract(seed * 9.13 + k * 0.17) - 1);
      const hx = Math.sin(ph) * Math.cos(th) * r, hy = Math.cos(ph) * 0.82 * r, hz = Math.sin(ph) * Math.sin(th) * r;
      const mx = ex * ca + ez * sa, my = ey, mz = -ex * sa + ez * ca;
      out[0] = hx + (mx - hx) * mine;
      out[1] = hy + (my - hy) * mine;
      out[2] = hz + (mz - hz) * mine;
    };
    groupCache = [0, 1, 2, 3].map(() => new Float32Array(n * 3));
    const tmp = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const seed = sd[i], g = gp[i];
      for (let k = 0; k < 4; k++) {
        groupPos(k, seed, g, i, tmp);
        const a = groupCache[k], j = i * 3;
        a[j] = tmp[0]; a[j + 1] = tmp[1]; a[j + 2] = tmp[2];
      }
    }
  }

  // 单次拾取/投影的环境快照(uniform 与几何数据在同步调用期间不变)
  function pickEnv() {
    const u = cloud.uniforms;
    const uv = u.uView.value;
    if (uv > 0.001 && !groupCache) buildGroupCache(u.uEmScale.value, u.uHaloR.value);
    return {
      uv,
      w0: u.uW0.value, w1: u.uW1.value, w2: u.uW2.value, w3: u.uW3.value,
      sp0: u.uSpread.value,
      p0: cloud.positions, p1: cloud.planePositions[1], p2: cloud.planePositions[2], p3: cloud.planePositions[3],
      cp: cloud.cloudPos, sd: cloud.seeds, gc: groupCache
    };
  }

  // 单粒子世界坐标混合:公式、常数与运算顺序与原拾取循环逐字一致,供 pickStar 与 projectStar 共用
  function worldOf(i, env, out) {
    const k = i * 3;
    const seed = env.sd[i];
    const uv = env.uv;
    const cp = env.cp;
    const p0 = env.p0, p1 = env.p1, p2 = env.p2, p3 = env.p3;
    const w0 = env.w0, w1 = env.w1, w2 = env.w2, w3 = env.w3;
    let x = cp[k], y = cp[k + 1], z = cp[k + 2];
    let g0x = 0, g0y = 0, g0z = 0;
    let g1x = 0, g1y = 0, g1z = 0;
    let g2x = 0, g2y = 0, g2z = 0;
    let g3x = 0, g3y = 0, g3z = 0;
    if (uv > 0.001) {
      const c0 = env.gc[0], c1 = env.gc[1], c2 = env.gc[2], c3 = env.gc[3];
      g0x = c0[k]; g0y = c0[k + 1]; g0z = c0[k + 2];
      g1x = c1[k]; g1y = c1[k + 1]; g1z = c1[k + 2];
      g2x = c2[k]; g2y = c2[k + 1]; g2z = c2[k + 2];
      g3x = c3[k]; g3y = c3[k + 1]; g3z = c3[k + 2];
    }
    const m0x = p0[k] + (g0x - p0[k]) * uv, m0y = p0[k + 1] + (g0y - p0[k + 1]) * uv, m0z = p0[k + 2] + (g0z - p0[k + 2]) * uv;
    const m1x = p1[k] + (g1x - p1[k]) * uv, m1y = p1[k + 1] + (g1y - p1[k + 1]) * uv, m1z = p1[k + 2] + (g1z - p1[k + 2]) * uv;
    const m2x = p2[k] + (g2x - p2[k]) * uv, m2y = p2[k + 1] + (g2y - p2[k + 1]) * uv, m2z = p2[k + 2] + (g2z - p2[k + 2]) * uv;
    const m3x = p3[k] + (g3x - p3[k]) * uv, m3y = p3[k + 1] + (g3y - p3[k + 1]) * uv, m3z = p3[k + 2] + (g3z - p3[k + 2]) * uv;
    x += (m0x - x) * w0; y += (m0y - y) * w0; z += (m0z - z) * w0;
    x += (m1x - x) * w1; y += (m1y - y) * w1; z += (m1z - z) * w1;
    x += (m2x - x) * w2; y += (m2y - y) * w2; z += (m2z - z) * w2;
    x += (m3x - x) * w3; y += (m3y - y) * w3; z += (m3z - z) * w3;
    const sp = env.sp0 * (0.35 + 0.65 * fract(seed * 7.31));
    x += (cp[k] - x) * sp; y += (cp[k + 1] - y) * sp; z += (cp[k + 2] - z) * sp;
    out[0] = x; out[1] = y; out[2] = z;
  }

  // 可视粒子上限:与画质状态机写入的 drawRange.count 同源(隐藏粒子不参与拾取)
  function visibleLimit() {
    return Math.min(cloud.count, Math.max(0, cloud.points.geometry.drawRange?.count ?? cloud.count));
  }

  function pickStar(clientX, clientY, maxPx = 18, step = 2) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return -1;
    const lim = visibleLimit();
    if (lim <= 0) return -1;
    const px = clientX - rect.left, py = clientY - rect.top;
    const P = camera.projectionMatrix.elements, V = camera.matrixWorldInverse.elements;
    const env = pickEnv();
    const out = [0, 0, 0];
    let best = -1, bestD = maxPx * maxPx;
    for (let i = 0; i < lim; i += step) {
      worldOf(i, env, out);
      const x = out[0], y = out[1], z = out[2];
      const vz = V[2] * x + V[6] * y + V[10] * z + V[14];
      if (vz >= -0.5) continue;
      const vx = V[0] * x + V[4] * y + V[8] * z + V[12];
      const vy = V[1] * x + V[5] * y + V[9] * z + V[13];
      const cw = P[3] * vx + P[7] * vy + P[11] * vz + P[15];
      const sx = ((P[0] * vx + P[4] * vy + P[8] * vz + P[12]) / cw * 0.5 + 0.5) * rect.width;
      const sy = (-((P[1] * vx + P[5] * vy + P[9] * vz + P[13]) / cw) * 0.5 + 0.5) * rect.height;
      const dx = sx - px, dy = sy - py;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  // 调试/冒烟用:返回单粒子当前屏幕坐标(视口坐标)与可见性,不参与拾取逻辑
  function projectStar(i) {
    if (!Number.isInteger(i) || i < 0 || i >= cloud.count) return { x: 0, y: 0, visible: false };
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0, visible: false };
    const env = pickEnv();
    const out = [0, 0, 0];
    worldOf(i, env, out);
    const x = out[0], y = out[1], z = out[2];
    const P = camera.projectionMatrix.elements, V = camera.matrixWorldInverse.elements;
    const vz = V[2] * x + V[6] * y + V[10] * z + V[14];
    if (vz >= -0.5) return { x: 0, y: 0, visible: false };
    const vx = V[0] * x + V[4] * y + V[8] * z + V[12];
    const vy = V[1] * x + V[5] * y + V[9] * z + V[13];
    const cw = P[3] * vx + P[7] * vy + P[11] * vz + P[15];
    if (!cw) return { x: 0, y: 0, visible: false };
    const sx = ((P[0] * vx + P[4] * vy + P[8] * vz + P[12]) / cw * 0.5 + 0.5) * rect.width;
    const sy = (-((P[1] * vx + P[5] * vy + P[9] * vz + P[13]) / cw) * 0.5 + 0.5) * rect.height;
    const cx = rect.left + sx, cy = rect.top + sy;
    const inRange = i < visibleLimit();
    const visible = inRange && Number.isFinite(cx) && Number.isFinite(cy)
      && cx >= rect.left && cx <= rect.right && cy >= rect.top && cy <= rect.bottom;
    return { x: cx, y: cy, visible };
  }

  return {
    camera, renderer,
    onClick(fn) { clickHandlers.push(fn); },
    onTick(fn) { tickFns.push(fn); },
    pickStar,
    projectStar,
    onContextLost(fn) { lostFns.push(fn); },
    onContextRestored(fn) { restoredFns.push(fn); },
    isContextLost() { return contextLost; },
    onPauseChange(fn) { pauseFns.push(fn); },
    isPaused() { return state.paused; },
    prefersReducedMotion() { return reducedMotion; },
    getAutoState() {
      return { armed: state.autoArmed, autoT: state.autoT, traveling: state.traveling, paused: state.paused };
    },
    armAuto() { state.autoArmed = true; },
    disarmAuto() { state.autoArmed = false; state.autoT = 0; state.traveling = false; },
    setSpeed(v) { state.speed = v; },
    renderNow() { frame(performance.now(), true); },
    flyTo(theta, dur = reducedMotion ? 0.15 : 1.6) {
      const TWO = Math.PI * 2;
      const to = theta + Math.round((state.theta - theta) / TWO) * TWO;
      state.fly = { from: state.theta, to, t: 0, dur };
      state.autoT = 0;
      state.traveling = false;
    },
    // 当前相机方位角(换装取最近像位槽用)
    getTheta() { return state.theta; },
    // 平面尺寸被换装改动后重算取景(不动渲染器状态)
    refit() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const fit = computeFit(w / h);
      if (!Number.isFinite(fit)) return;
      state.fit = fit;
      state.radius = clamp(state.radius, fit * 0.42, fit * 3.4);
    },
    // 正对的像位:main.js 用它决定底部字幕
    getOrientation() { return { active: state.activePlane, maxW: state.maxW }; },
    get lastRafAt() { return lastRafAt; },
    isDragging() { return state.dragging; }
  };
}
