/**
 * 画质与粒子预算状态机(纯状态机,无 DOM / three 依赖)。
 * 模式 auto|high|low;?lite 由调用方转成 forceLite 后锁定为 low;
 * 低档固定 0.4 预算与 1.35 尺寸倍率;自动档按 2200ms 间隔与 22fps 阈值逐级下调且不回升。
 */
export const MODES = ['auto', 'high', 'low'];
export const ADAPT_LEVELS = [1, 0.65, 0.45, 0.3, 0.2];
export const LOW_FACTOR = 0.4;
export const LOW_SIZE_MULT = 1.35;
export const FPS_THRESHOLD = 22;

const ADAPT_INTERVAL_MS = 2200;
const LABELS = { auto: '画质·自动', high: '画质·高', low: '画质·低' };

/**
 * @param {{count:number, forceLite?:boolean, initialMode?:string}} opts
 */
export function createQuality({ count, forceLite = false, initialMode = 'auto' } = {}) {
  const total = Number.isFinite(count) ? count : 0;
  const locked = !!forceLite;
  let mode = locked ? 'low' : (MODES.includes(initialMode) ? initialMode : 'auto');
  let levelIndex = 0;
  let lastAdaptAt = null;

  function fraction() {
    if (mode === 'low') return LOW_FACTOR;
    if (mode === 'auto') return ADAPT_LEVELS[levelIndex];
    return 1;
  }

  function isAdaptive() {
    return mode === 'auto' && !locked;
  }

  function getState() {
    const f = fraction();
    return {
      mode,
      locked,
      levelIndex,
      fraction: f,
      visibleCount: Math.max(1, Math.floor(total * f)),
      sizeMult: mode === 'low' ? LOW_SIZE_MULT : 1,
      label: LABELS[mode],
      adaptive: isAdaptive()
    };
  }

  /** 切换模式;forceLite 锁定或非法模式返回 false。设置模式即重置自适应档位与计时。 */
  function setMode(next) {
    if (locked || !MODES.includes(next)) return false;
    mode = next;
    levelIndex = 0;
    lastAdaptAt = null;
    return true;
  }

  /**
   * 自动档帧率自适应采样:now 为毫秒时间戳,fps 为本窗口实测帧率。
   * 首次调用只记录窗口起点;满 2200ms 且 fps < 22 时下调一级并返回 true。
   */
  function adapt(now, fps) {
    if (!isAdaptive()) return false;
    if (!Number.isFinite(now) || !Number.isFinite(fps)) return false;
    if (lastAdaptAt === null) {
      lastAdaptAt = now;
      return false;
    }
    if (now - lastAdaptAt < ADAPT_INTERVAL_MS) return false;
    lastAdaptAt = now;
    if (fps < FPS_THRESHOLD && levelIndex < ADAPT_LEVELS.length - 1) {
      levelIndex++;
      return true;
    }
    return false;
  }

  return { getState, setMode, adapt, isAdaptive };
}
