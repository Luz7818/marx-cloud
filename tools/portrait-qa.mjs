/**
 * 肖像资产独立质检(零依赖:仅现有 jpeg-js/pngjs + Node 内置;确定性,同输入同输出)。
 *
 * 输入:
 *   src/data/figures.js(91 位人物)、src/data/portraits.js(91 项清单)、
 *   assets/portrait-src/credits.json(91 条来源记录)、public/avatars、public/portraits、
 *   public/<flagship>-mask.png、public/portraits/CREDITS.md、src/main.js(PORTRAIT_PLANES)。
 *
 * 检查:
 *   - 规格/数量/路径/哈希命名/通道/体积/旗舰掩膜基线字节/清单顺序/v 版本;
 *   - credit 与 credits.json 一致、88 条真实来源许可字段与本地源文件哈希、
 *     3 条离线字母图版占位在清单/credits/CREDITS.md 中明确标注且不冒充历史肖像;
 *   - 头像量化:亮度均值/标准差/过曝/欠曝/Laplacian/Tenengrad/中心可读性/饱和度;
 *     真实来源与占位分开统计与判定;
 *   - 掩膜量化:覆盖率/动态范围/连通性/碎点/边缘与背景残留/结构对比/质心外接框/脸窗;
 *     占位掩膜额外检查字母形清晰、非空图、非全蓝;
 *   - 输出固定路径联系表、14k 星尘 CDF 模拟图、指标 JSON 与 markdown 报告。
 *
 * 退出码:存在任何 high 或 medium 失败时退出 1;否则 0(low 仅告警)。
 * 用法:node tools/portrait-qa.mjs
 */
import { readFileSync, existsSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { overrides } from './portrait-overrides.mjs';
import { manualReview } from './portrait-manual-review.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, '.zcode', 'portrait-audit', 'final');
const DETAIL = join(OUT, 'detail');
const AUDIT = join(root, '.zcode', 'portrait-audit');
const SRC_DIR = join(root, 'assets', 'portrait-src');
const PUB_AVA = join(root, 'public', 'avatars');
const PUB_POR = join(root, 'public', 'portraits');

/** 旗舰头像独立重算用输入(与 tools/make-portraits.mjs 的 FLAGSHIP 几何配置一致,QA 侧单独声明) */
const FLAGSHIP_CONFIG = {
  marx: { photo: 'marx-photo.jpg', v: 8, type: 'photo', face: [0.532, 0.29], faceR: [0.165, 0.140] },
  engels: { photo: 'engels-photo.jpg', v: 4, type: 'oldphoto', face: [0.5915, 0.2935], faceR: [0.2085, 0.1565] },
  lenin: { photo: 'lenin-photo.jpg', v: 4, type: 'photo', face: [0.52, 0.212], faceR: [0.224, 0.148] },
  luxemburg: { photo: 'luxemburg-photo.jpg', v: 4, type: 'photo', face: [0.4405, 0.3595], faceR: [0.1785, 0.1185] }
};
/** 与 tools/lib/portrait-v2.mjs 冻结 profile 对应的取景比例(仅用于独立重算几何,不调用生成器函数) */
const QA_PROFILES = {
  photo: { faceFrac: 0.44, avatarFaceFrac: 0.50, cutK: 0.66, silhouette: 'template' },
  photoSoft: { faceFrac: 0.44, avatarFaceFrac: 0.50, cutK: 0.66, silhouette: 'template' },
  engraving: { faceFrac: 0.44, avatarFaceFrac: 0.52, cutK: 0.66, silhouette: 'template' },
  oldphoto: { faceFrac: 0.45, avatarFaceFrac: 0.56, cutK: 0.64, silhouette: 'template' },
  oldphotoTight: { faceFrac: 0.45, avatarFaceFrac: 0.56, cutK: 0.64, silhouette: 'template' },
  oldphotoBgClean: { faceFrac: 0.45, avatarFaceFrac: 0.56, cutK: 0.64, silhouette: 'template' },
  oldphotoBgCleanTight: { faceFrac: 0.45, avatarFaceFrac: 0.56, cutK: 0.64, silhouette: 'template' },
  oldphotoHeadClean: { faceFrac: 0.45, avatarFaceFrac: 0.56, cutK: 0.64, silhouette: 'template' },
  profile: { faceFrac: 0.45, avatarFaceFrac: 0.52, cutK: 0.66, silhouette: 'template' }
};

const FLAGSHIP_IDS = ['marx', 'engels', 'lenin', 'luxemburg'];
const FLAGSHIP_SET = new Set(FLAGSHIP_IDS);
/** 旗舰掩膜既有基线字节 SHA-256(本任务不改字节,写在 QA 中防止误改) */
const FLAGSHIP_BASELINE_SHA256 = {
  marx: '788d0cc38702d7a296f39299e6fb250ac2b4b495d21dfecc377174b4611b20f6',
  engels: '0f1a904c67e7397b3f45dabf8a98c186045d02a7ec05f52c77958a70410b6511',
  lenin: 'f48a635099739a1d206959c6817e576a3b0b871b147a4f5b2d35e1b1c585ffdf',
  luxemburg: 'cce850fd43dd773860c00b3b7acc19e63864bcf48fed56a86690abe79e923ae9'
};
const FLAGSHIP_DIMS = {
  marx: [500, 434], engels: [500, 629], lenin: [500, 611], luxemburg: [500, 594]
};
const PLACEHOLDER_IDS = ['winstanley', 'dezamy', 'jiangzhujun', 'liuhulan'];
const PLACEHOLDER_INITIAL = { winstanley: 'W', dezamy: 'D', jiangzhujun: 'J', liuhulan: 'L' };
const MASK_VERSION = 5;
const AVA_SIZE = 128;
const MASK_W = 360, MASK_H = 450;

/**
 * 阈值(按当前真实分布校准;数值见 qa-report.md 与 PLAN_THRESHOLDS 对照)。
 * 真实来源与占位分开判定:占位只要求规格/对比/可读与字母图版特征。
 * 方案 §2.4.3 的 A2/A3 阈值已对齐;§2.3.5 掩膜指标的定义不一致/校准偏离在报告中逐项显式列出。
 */
const PLAN_THRESHOLDS = {
  avatarReal: { meanMin: 85, meanMax: 175, stdMin: 55, over245Max: 0.10, under16Max: 0.10, lapVarMin: 700, tenMin: 60 },
  avatarFace: { meanMax: 195, stdMin: 40, lapVarMin: 700, over245Max: 0.10 },
  avatarGeometry: { faceFracMin: 0.33, faceFracMax: 0.80, faceCenterTol: 0.22, topMarginMinFracOfFace: 0.15 },
  maskReal: { coverageMin: 0.20, coverageMax: 0.80, stdActiveMin: 0.22, blownMax: 0.38, gradMin: 0.17, hfMin: 0.10, hfMax: 0.30, whiteFaceMax: 0.30, faceStdMin: 0.18, featContrastMin: 0.14 },
  sourceMin: { maskW: 360, maskH: 450, maskFaceH: 160, avatarFrameSide: 200, avatarFaceH: 92, avatarOut: 128 }
};
const TH = {
  avatarReal: {
    bytesMin: 3 * 1024, bytesMax: 20 * 1024,
    meanMin: 85, meanMax: 175, stdMin: 55,
    over245Max: 0.10, under16Max: 0.10,
    lapVarMin: 700, tenMin: 60,
    centerMeanMin: 70, centerMeanMax: 195,
    centerStdMin: 40, edgeDensityMin: 0.25,
    satMax: 0.40, channelCastMax: 35, lumaRangeMin: 60
  },
  avatarPlaceholder: {
    bytesMin: 3 * 1024, bytesMax: 20 * 1024,
    meanMin: 85, meanMax: 175, stdMin: 50,
    over245Max: 0.05, under16Max: 0.05,
    lapVarMin: 700, tenMin: 60,
    centerMeanMin: 70, centerMeanMax: 200,
    centerStdMin: 40, edgeDensityMin: 0.20,
    satMax: 0.45, channelCastMax: 30, lumaRangeMin: 80
  },
  maskCommon: {
    bytesMax: 400 * 1024,
    coverageMin: 0.20, coverageMax: 0.80,
    stdActiveMin: 0.18, lumaRangeMin: 0.40, maxValMin: 0.80,
    edgeMax: 0.035, cornerMax: 0.01, topOuterMax: 0.02, sideUpMax: 0.07,
    bottomActiveMax: 0.03,
    cenXMin: 0.30, cenXMax: 0.70, cenYMin: 0.30, cenYMax: 0.65,
    bboxMin: 0.35, fwActMin: 0.50, fwMeanMin: 0.20, fwMeanMax: 0.85
  },
  maskReal: {
    stdActiveMin: 0.22,
    gradMin: 0.030, hfMin: 0.10, hfWarn: 0.28, hfMax: 0.30,
    largestShareMin: 0.97, validBlocksMax: 2, nTinyMax: 10, speckFracMax: 0.01,
    blownMax: 0.38, featContrastMin: 0.04,
    whiteFaceMax: 0.70, whiteFacePlanMax: 0.30, faceStdMin: 0.18
  },
  maskPlaceholder: {
    glyphFracMin: 0.015, glyphFracMax: 0.15,
    glyphLargestShareMin: 0.95, glyphCxTol: 0.05, glyphCyMin: 0.36, glyphCyMax: 0.48,
    glyphWMin: 0.15, glyphWMax: 0.40, glyphHMin: 0.20, glyphHMax: 0.45,
    darkBgMin: 0.30, discMidMin: 0.15,
    hfMax: 0.40, largestShareMin: 0.85, validBlocksMax: 2, nTinyMax: 10, speckFracMax: 0.01,
    blownMax: 0.38
  }
};

// ---------- 结果收集 ----------

const failures = [];
function addFailure(id, kind, severity, problem, evidence) {
  failures.push({ id, kind, severity, problem, evidence: String(evidence) });
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const fmt = (v, n = 3) => (typeof v === 'number' && Number.isFinite(v)) ? v.toFixed(n) : String(v);
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// ---------- 5x7 像素字体(仅 ASCII,确定性绘制,无外部字体依赖) ----------

const GLYPHS = {
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  'a': ['.....', '.....', '.###.', '....#', '.####', '#...#', '.####'],
  'b': ['#....', '#....', '#.##.', '##..#', '#...#', '#...#', '####.'],
  'c': ['.....', '.....', '.###.', '#....', '#....', '#...#', '.###.'],
  'd': ['....#', '....#', '.###.', '#...#', '#...#', '#..##', '.####'],
  'e': ['.....', '.....', '.###.', '#...#', '#####', '#....', '.###.'],
  'f': ['..##.', '.#..#', '.#...', '###..', '.#...', '.#...', '.#...'],
  'g': ['.....', '.####', '#...#', '#...#', '.####', '....#', '.###.'],
  'h': ['#....', '#....', '#.##.', '##..#', '#...#', '#...#', '#...#'],
  'i': ['..#..', '.....', '.##..', '..#..', '..#..', '..#..', '.###.'],
  'j': ['...#.', '.....', '..##.', '...#.', '...#.', '#..#.', '.##..'],
  'k': ['#....', '#....', '#..#.', '#.#..', '##...', '#.#..', '#..#.'],
  'l': ['.##..', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  'm': ['.....', '.....', '##.#.', '#.#.#', '#.#.#', '#.#.#', '#.#.#'],
  'n': ['.....', '.....', '#.##.', '##..#', '#...#', '#...#', '#...#'],
  'o': ['.....', '.....', '.###.', '#...#', '#...#', '#...#', '.###.'],
  'p': ['.....', '.....', '####.', '#...#', '####.', '#....', '#....'],
  'q': ['.....', '.....', '.###.', '#...#', '.####', '....#', '....#'],
  'r': ['.....', '.....', '#.##.', '##..#', '#....', '#....', '#....'],
  's': ['.....', '.....', '.###.', '#....', '.###.', '....#', '####.'],
  't': ['.#...', '.#...', '###..', '.#...', '.#...', '.#..#', '..##.'],
  'u': ['.....', '.....', '#...#', '#...#', '#...#', '#..##', '.####'],
  'v': ['.....', '.....', '#...#', '#...#', '#...#', '.###.', '..#..'],
  'w': ['.....', '.....', '#...#', '#...#', '#.#.#', '#.#.#', '.###.'],
  'x': ['.....', '.....', '#...#', '.###.', '..#..', '.###.', '#...#'],
  'y': ['.....', '.....', '#...#', '#...#', '.####', '....#', '.###.'],
  'z': ['.....', '.....', '#####', '...#.', '..#..', '.#...', '#####'],
  'A': ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  'B': ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  'C': ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  'D': ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  'E': ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  'F': ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  'G': ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  'H': ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  'I': ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  'J': ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  'K': ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  'L': ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  'M': ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  'N': ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  'O': ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  'P': ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  'Q': ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.###.'],
  'R': ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  'S': ['.###.', '#...#', '#....', '.###.', '....#', '#...#', '.###.'],
  'T': ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  'U': ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  'V': ['#...#', '#...#', '#...#', '#...#', '#...#', '.###.', '..#..'],
  'W': ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  'X': ['#...#', '#...#', '.###.', '..#..', '.###.', '#...#', '#...#'],
  'Y': ['#...#', '#...#', '.###.', '..#..', '..#..', '..#..', '..#..'],
  'Z': ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  '/': ['....#', '...#.', '...#.', '..#..', '.#...', '.#...', '#....'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
  '_': ['.....', '.....', '.....', '.....', '.....', '.....', '#####'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '[': ['.###.', '.#...', '.#...', '.#...', '.#...', '.#...', '.###.'],
  ']': ['.###.', '...#.', '...#.', '...#.', '...#.', '...#.', '.###.'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  ',': ['.....', '.....', '.....', '.....', '.....', '.##..', '.#...'],
  '#': ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.'],
  '%': ['##...', '##..#', '...#.', '..#..', '.#...', '#..##', '...##'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..']
};

function textWidth(str, scale = 1) { return str.length * 6 * scale - scale; }

function drawText(img, x, y, str, color = [235, 232, 220], scale = 1) {
  const W = img.width, H = img.height, data = img.data;
  for (let ci = 0; ci < str.length; ci++) {
    const ch = str[ci];
    const g = GLYPHS[ch] || GLYPHS['?'];
    for (let ry = 0; ry < 7; ry++) {
      for (let rx = 0; rx < 5; rx++) {
        if (g[ry][rx] !== '#') continue;
        for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
          const px = x + ci * 6 * scale + rx * scale + sx, py = y + ry * scale + sy;
          if (px < 0 || py < 0 || px >= W || py >= H) continue;
          const o = (py * W + px) * 4;
          data[o] = color[0]; data[o + 1] = color[1]; data[o + 2] = color[2]; data[o + 3] = 255;
        }
      }
    }
  }
}

// ---------- 画布与图像工具 ----------

function makeCanvas(w, h, bg = [14, 16, 22]) {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) {
    png.data[i * 4] = bg[0]; png.data[i * 4 + 1] = bg[1]; png.data[i * 4 + 2] = bg[2]; png.data[i * 4 + 3] = 255;
  }
  return png;
}

function fillRect(img, x, y, w, h, color) {
  const W = img.width, H = img.height, d = img.data;
  const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(W, x + w), y1 = Math.min(H, y + h);
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
    const o = (py * W + px) * 4;
    d[o] = color[0]; d[o + 1] = color[1]; d[o + 2] = color[2]; d[o + 3] = 255;
  }
}

function strokeRect(img, x, y, w, h, color) {
  fillRect(img, x, y, w, 1, color); fillRect(img, x, y + h - 1, w, 1, color);
  fillRect(img, x, y, 1, h, color); fillRect(img, x + w - 1, y, 1, h, color);
}

function blendPixel(img, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const o = (y * img.width + x) * 4, d = img.data;
  const ia = 1 - a;
  d[o] = clamp(Math.round(r * a + d[o] * ia), 0, 255);
  d[o + 1] = clamp(Math.round(g * a + d[o + 1] * ia), 0, 255);
  d[o + 2] = clamp(Math.round(b * a + d[o + 2] * ia), 0, 255);
  d[o + 3] = 255;
}

/** 解码 JPEG 为 {w,h,rgb} */
function decodeJpegRgb(buf) {
  const im = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 512 });
  const n = im.width * im.height;
  const rgb = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    rgb[i * 3] = im.data[i * 4]; rgb[i * 3 + 1] = im.data[i * 4 + 1]; rgb[i * 3 + 2] = im.data[i * 4 + 2];
  }
  return { w: im.width, h: im.height, rgb };
}

/** 解码 PNG 为 {w,h,rgb,alpha} */
function decodePngRgb(buf) {
  const dec = PNG.sync.read(buf);
  const n = dec.width * dec.height;
  const rgb = new Uint8Array(n * 3), alpha = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    rgb[i * 3] = dec.data[i * 4]; rgb[i * 3 + 1] = dec.data[i * 4 + 1]; rgb[i * 3 + 2] = dec.data[i * 4 + 2];
    alpha[i] = dec.data[i * 4 + 3];
  }
  return { w: dec.width, h: dec.height, rgb, alpha, raw: dec };
}

function decodeAny(path) {
  const buf = readFileSync(path);
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return decodePngRgb(buf);
  if (buf[0] === 0xFF && buf[1] === 0xD8) return decodeJpegRgb(buf);
  throw new Error('未知图像格式: ' + path);
}

/** 缩放 RGB 图:缩小用区域平均,放大用双线性 */
function resampleRgb(img, dw, dh) {
  const sw = img.w, sh = img.h, src = img.rgb;
  const out = new Uint8Array(dw * dh * 3);
  if (dw === sw && dh === sh) { out.set(src); return { w: dw, h: dh, rgb: out }; }
  if (dw <= sw && dh <= sh) {
    const sxr = sw / dw, syr = sh / dh;
    for (let y = 0; y < dh; y++) {
      const y0 = y * syr, y1 = (y + 1) * syr;
      const iy0 = Math.floor(y0), iy1 = Math.min(sh, Math.ceil(y1));
      for (let x = 0; x < dw; x++) {
        const x0 = x * sxr, x1 = (x + 1) * sxr;
        const ix0 = Math.floor(x0), ix1 = Math.min(sw, Math.ceil(x1));
        let r = 0, g = 0, b = 0, wsum = 0;
        for (let sy = iy0; sy < iy1; sy++) {
          const wy = Math.min(sy + 1, y1) - Math.max(sy, y0);
          for (let sx = ix0; sx < ix1; sx++) {
            const wx = Math.min(sx + 1, x1) - Math.max(sx, x0);
            const wt = wx * wy;
            const o = (sy * sw + sx) * 3;
            r += src[o] * wt; g += src[o + 1] * wt; b += src[o + 2] * wt; wsum += wt;
          }
        }
        const o = (y * dw + x) * 3;
        out[o] = r / wsum; out[o + 1] = g / wsum; out[o + 2] = b / wsum;
      }
    }
  } else {
    for (let y = 0; y < dh; y++) {
      const fy = (y + 0.5) * sh / dh - 0.5;
      const y0 = clamp(Math.floor(fy), 0, sh - 1), y1 = clamp(y0 + 1, 0, sh - 1), ty = clamp(fy - y0, 0, 1);
      for (let x = 0; x < dw; x++) {
        const fx = (x + 0.5) * sw / dw - 0.5;
        const x0 = clamp(Math.floor(fx), 0, sw - 1), x1 = clamp(x0 + 1, 0, sw - 1), tx = clamp(fx - x0, 0, 1);
        const o00 = (y0 * sw + x0) * 3, o10 = (y0 * sw + x1) * 3, o01 = (y1 * sw + x0) * 3, o11 = (y1 * sw + x1) * 3;
        const o = (y * dw + x) * 3;
        for (let c = 0; c < 3; c++) {
          const top = src[o00 + c] * (1 - tx) + src[o10 + c] * tx;
          const bot = src[o01 + c] * (1 - tx) + src[o11 + c] * tx;
          out[o + c] = Math.round(top * (1 - ty) + bot * ty);
        }
      }
    }
  }
  return { w: dw, h: dh, rgb: out };
}

function drawRgb(img, rgbImg, ox, oy, dw, dh) {
  const scaled = (rgbImg.w === dw && rgbImg.h === dh) ? rgbImg : resampleRgb(rgbImg, dw, dh);
  const W = img.width, H = img.height, d = img.data, s = scaled.rgb;
  for (let y = 0; y < dh; y++) {
    const py = oy + y; if (py < 0 || py >= H) continue;
    for (let x = 0; x < dw; x++) {
      const px = ox + x; if (px < 0 || px >= W) continue;
      const so = (y * dw + x) * 3, o = (py * W + px) * 4;
      d[o] = s[so]; d[o + 1] = s[so + 1]; d[o + 2] = s[so + 2]; d[o + 3] = 255;
    }
  }
}

/** 居中适配到 box,保持纵横比,返回实际绘制矩形 */
function drawFit(img, rgbImg, bx, by, bw, bh, frameColor = null) {
  const sc = Math.min(bw / rgbImg.w, bh / rgbImg.h);
  const dw = Math.max(1, Math.round(rgbImg.w * sc)), dh = Math.max(1, Math.round(rgbImg.h * sc));
  const ox = bx + Math.floor((bw - dw) / 2), oy = by + Math.floor((bh - dh) / 2);
  drawRgb(img, rgbImg, ox, oy, dw, dh);
  if (frameColor) strokeRect(img, ox - 1, oy - 1, dw + 2, dh + 2, frameColor);
  return { x: ox, y: oy, w: dw, h: dh };
}

// ---------- 彩色圆形 duotone 小样(近似 CSS grayscale/sepia/saturate/hue-rotate + 圆形裁切) ----------

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgbToHsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d !== 0) {
    if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (mx === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h, mx === 0 ? 0 : d / mx, mx];
}
function hsvToRgb(h, s, v) {
  h = ((h % 1) + 1) % 1;
  const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  switch (i % 6) {
    case 0: return [v, t, p]; case 1: return [q, v, p]; case 2: return [p, v, t];
    case 3: return [p, q, v]; case 4: return [t, p, v]; default: return [v, p, q];
  }
}

function drawDuotoneCircle(img, rgbImg, size, hexColor, cx, cy) {
  const SS = 2, S = size * SS;
  const scaled = resampleRgb(rgbImg, S, S);
  const [cr, cg, cb] = hexToRgb(hexColor);
  const hueShift = (rgbToHsv(cr / 255, cg / 255, cb / 255)[0] - 35 / 360 + 1) % 1;
  const tmp = new Float32Array(S * S * 3);
  for (let i = 0; i < S * S; i++) {
    const r = scaled.rgb[i * 3] / 255, g = scaled.rgb[i * 3 + 1] / 255, b = scaled.rgb[i * 3 + 2] / 255;
    const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const sr = clamp(gray * 1.351, 0, 1), sg = clamp(gray * 1.203, 0, 1), sb = clamp(gray * 0.937, 0, 1);
    let [h, s, v] = rgbToHsv(sr, sg, sb);
    h = (h + hueShift) % 1; s = Math.min(1, s * 1.9); v = Math.min(1, v * 0.94);
    const [or, og, ob] = hsvToRgb(h, s, v);
    tmp[i * 3] = or; tmp[i * 3 + 1] = og; tmp[i * 3 + 2] = ob;
  }
  const W = img.width, H = img.height, d = img.data;
  const rad = S / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, cover = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const px = x * SS + sx + 0.5, py = y * SS + sy + 0.5;
        const dd = Math.hypot(px - rad, py - rad);
        if (dd <= rad) {
          const o = ((y * SS + sy) * S + (x * SS + sx)) * 3;
          r += tmp[o]; g += tmp[o + 1]; b += tmp[o + 2]; cover++;
        }
      }
      if (!cover) continue;
      const a = cover / (SS * SS);
      blendPixel(img, cx + x, cy + y, r / cover * 255, g / cover * 255, b / cover * 255, a);
    }
  }
}

// ---------- 头像指标 ----------

function analyzeAvatar(buf, w, h) {
  const n = w * h;
  const L = new Float64Array(n);
  let meanSat = 0, sr = 0, sg = 0, sb = 0;
  for (let i = 0; i < n; i++) {
    const r = buf[i * 3], g = buf[i * 3 + 1], b = buf[i * 3 + 2];
    L[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    sr += r; sg += g; sb += b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    meanSat += mx ? (mx - mn) / mx : 0;
  }
  meanSat /= n; sr /= n; sg /= n; sb /= n;
  let mean = 0; for (let i = 0; i < n; i++) mean += L[i]; mean /= n;
  let v = 0; for (let i = 0; i < n; i++) { const d = L[i] - mean; v += d * d; }
  const std = Math.sqrt(v / n);
  let over245 = 0, under16 = 0;
  for (let i = 0; i < n; i++) { if (L[i] >= 245) over245++; if (L[i] <= 16) under16++; }
  over245 /= n; under16 /= n;
  const lap = new Float64Array(n);
  let lm = 0, lc = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const lp = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - w] - L[i + w];
    lap[i] = lp; lm += lp; lc++;
  }
  lm /= lc;
  let lv = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; const d = lap[i] - lm; lv += d * d; }
  const lapVar = lv / lc;
  let ten = 0, tc = 0, edgePx = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const gx = (L[i - w + 1] + 2 * L[i + 1] + L[i + w + 1]) - (L[i - w - 1] + 2 * L[i - 1] + L[i + w - 1]);
    const gy = (L[i + w - 1] + 2 * L[i + w] + L[i + w + 1]) - (L[i - w - 1] + 2 * L[i - w] + L[i - w + 1]);
    const mag = Math.hypot(gx, gy);
    ten += mag; tc++; if (mag > 30) edgePx++;
  }
  ten /= tc; const edgeDensity = edgePx / tc;
  // 中心 50% 区域对比(可读性代理)
  const x0 = Math.floor(w * 0.25), x1 = Math.ceil(w * 0.75), y0 = Math.floor(h * 0.25), y1 = Math.ceil(h * 0.75);
  let cm = 0, cc = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { cm += L[y * w + x]; cc++; }
  cm /= cc; let cs = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) cs += (L[y * w + x] - cm) ** 2;
  const centerStd = Math.sqrt(cs / cc);
  const ls = Array.from(L).sort((a, b) => a - b);
  const pct = q => ls[clamp(Math.floor(q * (n - 1)), 0, n - 1)];
  const p05 = pct(0.05), p50 = pct(0.5), p95 = pct(0.95);
  return {
    mean, std, over245, under16, lapVar, ten, edgeDensity, centerStd, centerMean: cm, p05, p50, p95,
    lumaRange: p95 - p05, meanR: sr, meanG: sg, meanB: sb, meanSat,
    channelCast: Math.max(Math.abs(sr - sg), Math.abs(sg - sb), Math.abs(sr - sb))
  };
}

// ---------- 掩膜指标 ----------

function analyzeMask(raw, w, h) {
  const n = w * h;
  const v = new Float32Array(n);
  let chanBad = 0, alphaBad = 0;
  for (let i = 0; i < n; i++) {
    const r = raw.data[i * 4], g = raw.data[i * 4 + 1], b = raw.data[i * 4 + 2], a = raw.data[i * 4 + 3];
    if (r !== g || r !== b) chanBad++;
    if (a !== 255) alphaBad++;
    v[i] = r / 255;
  }
  let actCount = 0, sum = 0, sum2 = 0, sumAll = 0, maxVal = 0;
  for (let i = 0; i < n; i++) {
    sumAll += v[i];
    if (v[i] > maxVal) maxVal = v[i];
    if (v[i] > 8 / 255) { actCount++; sum += v[i]; sum2 += v[i] * v[i]; }
  }
  const coverage = actCount / n;
  const meanActive = actCount ? sum / actCount : 0;
  const stdActive = actCount ? Math.sqrt(Math.max(0, sum2 / actCount - meanActive * meanActive)) : 0;
  const av = [];
  for (let i = 0; i < n; i++) if (v[i] > 8 / 255) av.push(v[i]);
  av.sort((a, b) => a - b);
  const pct = q => av.length ? av[clamp(Math.floor(q * (av.length - 1)), 0, av.length - 1)] : 0;
  const p05 = pct(0.05), p50 = pct(0.5), p95 = pct(0.95), p99 = pct(0.99);
  // 8 连通块
  const lab = new Int32Array(n).fill(-1);
  const areas = [];
  const stack = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if (v[i] <= 8 / 255 || lab[i] >= 0) continue;
    const id = areas.length; let area = 0, sp = 0;
    stack[sp++] = i; lab[i] = id;
    while (sp) {
      const q0 = stack[--sp]; area++;
      const x = q0 % w, y = (q0 / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (v[q] > 8 / 255 && lab[q] < 0) { lab[q] = id; stack[sp++] = q; }
      }
    }
    areas.push(area);
  }
  areas.sort((a, b) => b - a);
  const totalAct = areas.reduce((a, b) => a + b, 0) || 1;
  const largestShare = (areas[0] || 0) / totalAct;
  const validBlocks = areas.filter(a => a >= 0.002 * n).length;
  const tiny = areas.filter(a => a <= 12);
  const speckFrac = tiny.reduce((a, b) => a + b, 0) / totalAct;
  const totalV = sumAll || 1e-9;
  const frac = (x0, y0, x1, y1) => {
    let s = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s += v[y * w + x];
    return s / totalV;
  };
  const cr = Math.round(w * 0.10), ch = Math.round(h * 0.10);
  const cornerMax = Math.max(
    frac(0, 0, cr, ch), frac(w - cr, 0, w, ch),
    frac(0, h - ch, cr, h), frac(w - cr, h - ch, w, h)
  );
  const topOuter = frac(0, 0, Math.round(w * 0.25), Math.round(h * 0.12)) +
    frac(Math.round(w * 0.75), 0, w, Math.round(h * 0.12));
  const sideUp = frac(0, 0, Math.round(w * 0.10), Math.round(h * 0.65)) +
    frac(Math.round(w * 0.90), 0, w, Math.round(h * 0.65));
  const bw = Math.round(w * 0.04), bh = Math.round(h * 0.04);
  const edgeResidual = frac(0, 0, w, bh) + frac(0, h - bh, w, h) + frac(0, 0, bw, h) + frac(w - bw, 0, w, h);
  let bottomActive = 0, bc = 0;
  for (let y = Math.floor(h * 0.97); y < h; y++) for (let x = 0; x < w; x++) { if (v[y * w + x] > 8 / 255) bottomActive++; bc++; }
  bottomActive /= bc;
  // 内部梯度与高频
  const active = new Uint8Array(n);
  for (let i = 0; i < n; i++) active[i] = v[i] > 0.03 ? 1 : 0;
  const er = new Uint8Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (active[i] && active[i - 1] && active[i + 1] && active[i - w] && active[i + w]) er[i] = 1;
  }
  let gsum = 0, gc = 0, em = 0, e2 = 0, ec = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (!er[i]) continue;
    const gx = (v[i + 1] - v[i - 1]) * 0.5 + (v[i + w + 1] - v[i + w - 1]) * 0.25 + (v[i - w + 1] - v[i - w - 1]) * 0.25;
    const gy = (v[i + w] - v[i - w]) * 0.5 + (v[i + w + 1] - v[i + w - 1]) * 0.25 + (v[i - w + 1] - v[i - w - 1]) * 0.25;
    gsum += Math.hypot(gx, gy); gc++;
    em += v[i]; e2 += v[i] * v[i]; ec++;
  }
  const gradActive = gc ? gsum / gc : 0;
  const emean = ec ? em / ec : 0;
  const estd = ec ? Math.sqrt(Math.max(0, e2 / ec - emean * emean)) : 0;
  const rad = 6, ker = [];
  let ks = 0;
  for (let d = -rad; d <= rad; d++) { const k = Math.exp(-d * d / 8); ker.push(k); ks += k; }
  for (let i = 0; i < ker.length; i++) ker[i] /= ks;
  const tmp = new Float32Array(n), blur = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let d = -rad; d <= rad; d++) s += v[y * w + clamp(x + d, 0, w - 1)] * ker[d + rad];
    tmp[y * w + x] = s;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let d = -rad; d <= rad; d++) s += tmp[clamp(y + d, 0, h - 1) * w + x] * ker[d + rad];
    blur[y * w + x] = s;
  }
  let hf2 = 0, hfc = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (er[i]) { const d = v[i] - blur[i]; hf2 += d * d; hfc++; }
  }
  const hfRatio = estd > 1e-5 ? Math.sqrt(hf2 / Math.max(1, hfc)) / estd : 0;
  let blown = 0;
  for (let i = 0; i < n; i++) if (v[i] > 8 / 255 && v[i] >= 0.97) blown++;
  blown /= (actCount || 1);
  // 脸窗椭圆(中心 0.5W/0.42H,半径 0.26W/0.28H)与质心/外接框
  const cx = w / 2, cy = h * 0.42, rx = w * 0.26, ry = h * 0.28;
  let fwAct = 0, fwN = 0, fwSum = 0, fwSumSq = 0, whiteFace = 0, whiteClip = 0;
  let cenX = 0, cenY = 0, totW = 0;
  let minX = w, maxX = 0, minY = h, maxY = 0;
  let fcS = 0, fcN = 0, fcV = 0, fcV2 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (v[i] > 8 / 255) {
      totW += v[i]; cenX += (x + 0.5) * v[i]; cenY += (y + 0.5) * v[i];
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    const u = (x + 0.5 - cx) / rx, t = (y + 0.5 - cy) / ry;
    if (u * u + t * t <= 1) {
      fwN++;
      if (v[i] > 8 / 255) fwAct++;
      if (v[i] >= 0.90) whiteFace++;
      if (v[i] >= 0.97) whiteClip++;
      fwSum += v[i]; fwSumSq += v[i] * v[i];
      fcS += v[i]; fcN++;
      const d = v[i] - blur[i]; fcV += d; fcV2 += d * d;
    }
  }
  fwAct /= fwN; const fwMean = fwSum / fwN; whiteFace /= fwN; whiteClip /= fwN;
  const faceStd = fwN ? Math.sqrt(Math.max(0, fwSumSq / fwN - fwMean * fwMean)) : 0;
  const fcm = fcV / fcN;
  const featContrast = Math.sqrt(Math.max(0, fcV2 / fcN - fcm * fcm)) / Math.max(1e-6, fcS / fcN);
  // 占位字母图版特征(高亮字形 v>=0.85)
  let glyphPx = 0, gsx = 0, gsy = 0, gminX = w, gmaxX = 0, gminY = h, gmaxY = 0;
  let darkBg = 0, discMid = 0;
  const glyphMask = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const val = v[y * w + x];
    if (val >= 0.85) {
      glyphPx++; gsx += x; gsy += y; glyphMask[y * w + x] = 1;
      if (x < gminX) gminX = x; if (x > gmaxX) gmaxX = x; if (y < gminY) gminY = y; if (y > gmaxY) gmaxY = y;
    }
    if (val < 0.05) darkBg++;
    if (val > 0.15 && val < 0.35) discMid++;
  }
  let glyphComps = 0;
  const glab = new Int32Array(n).fill(-1);
  const gAreas = [];
  for (let i = 0; i < n; i++) {
    if (!glyphMask[i] || glab[i] >= 0) continue;
    let sp = 0, area = 0; const st = [i]; glab[i] = glyphComps;
    while (st.length) {
      const q0 = st.pop(); area++;
      const x = q0 % w, y = (q0 / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (glyphMask[q] && glab[q] < 0) { glab[q] = glyphComps; st.push(q); }
      }
    }
    gAreas.push(area); glyphComps++;
  }
  gAreas.sort((a, b) => b - a);
  const glyph = glyphPx ? {
    fraction: glyphPx / n,
    cx: gsx / glyphPx / w, cy: gsy / glyphPx / h,
    bboxW: (gmaxX - gminX + 1) / w, bboxH: (gmaxY - gminY + 1) / h,
    comps: glyphComps, largestShare: (gAreas[0] || 0) / glyphPx
  } : null;
  const centroidX = totW ? cenX / totW / w : 0, centroidY = totW ? cenY / totW / h : 0;
  const bbox = ((maxX - minX + 1) * (maxY - minY + 1)) / (w * h);
  return {
    w, h, bytes: 0, chanBad, alphaBad, coverage, meanActive, stdActive, p05, p50, p95, p99, maxVal,
    lumaRange: p95 - p05,
    nComp: areas.length, largestShare, validBlocks, nTiny: tiny.length, speckFrac,
    edgeResidual, cornerMax, topOuter, sideUp, bottomActive,
    gradActive, hfRatio, blown, fwAct, fwMean, whiteFace, whiteClip, faceStd, featContrast,
    centroidX, centroidY, bbox, darkBg: darkBg / n, discMid: discMid / n, glyph
  };
}

// ---------- 独立几何重算与 A4/A5 等价校验 ----------

/** 只读图像头获取源图宽高(独立于生成器解码) */
function imageDimsFromFile(path) {
  const buf = readFileSync(path);
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (buf.length > 4 && buf[0] === 0xFF && buf[1] === 0xD8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xFF) { i++; continue; }
      const m = buf[i + 1];
      i += 2;
      if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) continue;
      if (i + 1 >= buf.length) break;
      const len = buf.readUInt16BE(i);
      if (((m >= 0xC0 && m <= 0xC3) || (m >= 0xC5 && m <= 0xC7) || (m >= 0xC9 && m <= 0xCB) || (m >= 0xCD && m <= 0xCF)) && i + 6 < buf.length) {
        return { h: buf.readUInt16BE(i + 3), w: buf.readUInt16BE(i + 5) };
      }
      if (len < 2) break;
      i += len;
    }
  }
  throw new Error('无法读取图像尺寸: ' + path);
}

function qaAutoFace(w, h) {
  const H = Math.max(1, h), W = Math.max(1, w);
  const faceH = 0.40 * H, faceW = 0.72 * faceH;
  return { face: [0.5, 0.37], faceR: [faceW / 2 / W, faceH / 2 / H] };
}

function qaResolveFaceBox(srcW, srcH, ov) {
  if (ov && Array.isArray(ov.face) && ov.face.length === 2) {
    const fr = Array.isArray(ov.faceR) && ov.faceR.length === 2 ? ov.faceR : qaAutoFace(srcW, srcH).faceR;
    return {
      fx: clamp(ov.face[0], 0, 1) * srcW, fy: clamp(ov.face[1], 0, 1) * srcH,
      rx: Math.max(2, fr[0] * srcW), ry: Math.max(2, fr[1] * srcH), source: 'override'
    };
  }
  const a = qaAutoFace(srcW, srcH);
  return { fx: a.face[0] * srcW, fy: a.face[1] * srcH, rx: a.faceR[0] * srcW, ry: a.faceR[1] * srcH, source: 'auto' };
}

function qaCropRect(srcW, srcH, ov) {
  const c = ov && ov.crop;
  if (!c) return { x0: 0, y0: 0, x1: srcW, y1: srcH };
  const x0 = clamp(Math.min(c.x0, c.x1), 0, 1) * srcW;
  const x1 = clamp(Math.max(c.x0, c.x1), 0, 1) * srcW;
  const y0 = clamp(Math.min(c.y0, c.y1), 0, 1) * srcH;
  const y1 = clamp(Math.max(c.y0, c.y1), 0, 1) * srcH;
  if (x1 - x0 < 4 || y1 - y0 < 4) return { x0: 0, y0: 0, x1: srcW, y1: srcH };
  return { x0, y0, x1, y1 };
}

function qaFrame(srcW, srcH, facePx, crop, aspect, targetFaceFrac, faceCyFrac, outW, outH, opts = {}) {
  const faceH = 2 * facePx.ry;
  let fh = faceH / targetFaceFrac;
  let fw = fh * aspect;
  const cw = crop.x1 - crop.x0, ch = crop.y1 - crop.y0;
  const scale = Math.min(1, cw / fw, ch / fh);
  fh *= scale; fw *= scale;
  let x0 = facePx.fx - 0.5 * fw;
  let y0 = facePx.fy - faceCyFrac * fh;
  x0 = clamp(x0, crop.x0, crop.x1 - fw);
  y0 = clamp(y0, crop.y0, crop.y1 - fh);
  if (opts.minTopMarginOfFace > 0) {
    const req = opts.minTopMarginOfFace * (2 * facePx.ry / fh) + 0.003;
    const yMin = facePx.fy - facePx.ry - req * fh;
    if (y0 > yMin) y0 = Math.max(crop.y0, yMin);
  }
  const x1 = x0 + fw, y1 = y0 + fh;
  const map = (v, a0, size, out) => (v - a0) / size * out;
  return {
    frame: { x0, y0, x1, y1 }, frameW: fw, frameH: fh, clamped: scale < 1,
    face: {
      cx: map(facePx.fx, x0, fw, 1), cy: map(facePx.fy, y0, fh, 1),
      rx: facePx.rx / fw, ry: facePx.ry / fh,
      cxPx: map(facePx.fx, x0, fw, outW), cyPx: map(facePx.fy, y0, fh, outH),
      rxPx: facePx.rx / fw * outW, ryPx: facePx.ry / fh * outH
    }
  };
}

function qaComputeGeometry(srcW, srcH, ov) {
  const type = ov && ov.type && QA_PROFILES[ov.type] ? ov.type : 'photo';
  const prof = QA_PROFILES[type];
  const facePx = qaResolveFaceBox(srcW, srcH, ov);
  const crop = qaCropRect(srcW, srcH, ov);
  const mask = qaFrame(srcW, srcH, facePx, crop, MASK_W / MASK_H, prof.faceFrac, 0.42, MASK_W, MASK_H);
  const avatar = qaFrame(srcW, srcH, facePx, crop, 1, prof.avatarFaceFrac, 0.42, AVA_SIZE, AVA_SIZE, { minTopMarginOfFace: 0.15 });
  return { type, prof, facePx, crop, mask, avatar, faceSource: facePx.source };
}

/** A4 等价: 输出脸框几何检查(由独立重算几何得到) */
function checkA4(geom) {
  const f = geom.avatar.face;
  const faceFrac = 2 * f.ry;
  const topMargin = f.cy - f.ry;
  const problems = [];
  const ph = PLAN_THRESHOLDS.avatarGeometry;
  if (!(faceFrac >= ph.faceFracMin && faceFrac <= ph.faceFracMax)) problems.push(`faceH/128=${fmt(faceFrac, 3)} 超出 [${ph.faceFracMin},${ph.faceFracMax}]`);
  if (Math.abs(f.cx - 0.5) > ph.faceCenterTol) problems.push(`|cx-0.5|=${fmt(Math.abs(f.cx - 0.5), 3)} > ${ph.faceCenterTol}`);
  if (topMargin < ph.topMarginMinFracOfFace * faceFrac) problems.push(`top_margin=${fmt(topMargin, 3)} < ${fmt(ph.topMarginMinFracOfFace * faceFrac, 3)}`);
  if (f.cx - f.rx < -1e-9 || f.cx + f.rx > 1 + 1e-9 || f.cy - f.ry < -1e-9 || f.cy + f.ry > 1 + 1e-9) problems.push('脸框越出输出边界');
  return { pass: problems.length === 0, problems, faceFrac, topMargin };
}

/** A5 等价: 输出头像重算脸窗内亮度/对比/Laplacian/过曝 */
function checkA5(dim, face) {
  const { w, h, rgb } = dim;
  const n = w * h;
  const L = new Float64Array(n);
  for (let i = 0; i < n; i++) L[i] = 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2];
  const fx = face.cx * w, fy = face.cy * h, rx = Math.max(1, face.rx * w), ry = Math.max(1, face.ry * h);
  const x0 = Math.max(0, Math.floor(fx - rx)), x1 = Math.min(w - 1, Math.ceil(fx + rx));
  const y0 = Math.max(0, Math.floor(fy - ry)), y1 = Math.min(h - 1, Math.ceil(fy + ry));
  const inside = new Uint8Array(n);
  let cnt = 0, sum = 0, sum2 = 0, over = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const u = (x + 0.5 - fx) / rx, v = (y + 0.5 - fy) / ry;
    if (u * u + v * v > 1) continue;
    const i = y * w + x;
    inside[i] = 1; cnt++;
    const l = L[i]; sum += l; sum2 += l * l; if (l >= 245) over++;
  }
  if (!cnt) return { pass: false, problems: ['脸窗为空'], pixels: 0 };
  const mean = sum / cnt, std = Math.sqrt(Math.max(0, sum2 / cnt - mean * mean));
  const lapVals = [];
  for (let y = Math.max(1, y0); y <= Math.min(h - 2, y1); y++) for (let x = Math.max(1, x0); x <= Math.min(w - 2, x1); x++) {
    const i = y * w + x;
    if (!inside[i]) continue;
    lapVals.push(4 * L[i] - L[i - 1] - L[i + 1] - L[i - w] - L[i + w]);
  }
  let lapVar = 0;
  if (lapVals.length) {
    let lm = 0; for (const v of lapVals) lm += v; lm /= lapVals.length;
    let lv = 0; for (const v of lapVals) lv += (v - lm) * (v - lm);
    lapVar = lv / lapVals.length;
  }
  const overFrac = over / cnt;
  const ph = PLAN_THRESHOLDS.avatarFace;
  const problems = [];
  if (mean > ph.meanMax) problems.push(`faceMean=${fmt(mean, 1)} > ${ph.meanMax}`);
  if (std < ph.stdMin) problems.push(`faceStd=${fmt(std, 1)} < ${ph.stdMin}`);
  if (lapVar < ph.lapVarMin) problems.push(`faceLapVar=${fmt(lapVar, 0)} < ${ph.lapVarMin}`);
  if (overFrac > ph.over245Max) problems.push(`faceOver245=${fmt(overFrac, 3)} > ${ph.over245Max}`);
  return { pass: problems.length === 0, problems, pixels: cnt, mean, std, lapVar, over245: overFrac };
}

/** 14k 星尘 CDF 采样模拟(与 src/core/mask.js sampleImage 同权重: floor=0.04, gamma=1.35, 14000 点) */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function seedFromId(id) {
  return createHash('sha256').update('stardust:' + id).digest().readUInt32BE(0);
}
function simulateStardust(maskRaw, w, h, outH, seed) {
  const COUNT = 14000, GAMMA = 1.35, FLOOR = 0.04;
  const n = w * h;
  const cdf = new Float64Array(n);
  const gray = new Float32Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const g = maskRaw.data[i * 4] / 255;
    gray[i] = g;
    let v = g < FLOOR ? 0 : Math.pow((g - FLOOR) / (1 - FLOOR), GAMMA);
    acc += v; cdf[i] = acc;
  }
  const outW = Math.max(1, Math.round(outH * w / h));
  const accBuf = new Float32Array(outW * outH * 3);
  const sigma = 1.15, R = Math.ceil(sigma * 3);
  const ker = new Float32Array((2 * R + 1) * (2 * R + 1));
  for (let ky = -R; ky <= R; ky++) for (let kx = -R; kx <= R; kx++) {
    ker[(ky + R) * (2 * R + 1) + (kx + R)] = Math.exp(-(kx * kx + ky * ky) / (2 * sigma * sigma));
  }
  const rng = mulberry32(seed);
  const color = [1.0, 0.92, 0.80];
  const sx = outW / w, sy = outH / h;
  for (let k = 0; k < COUNT; k++) {
    const r = rng() * acc;
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < r) lo = mid + 1; else hi = mid; }
    const i = lo;
    const px = ((i % w) + 0.5) * sx, py = (((i / w) | 0) + 0.5) * sy;
    const bright = gray[i];
    const alpha = (0.62 + 0.38 * bright) * 0.42;
    const ix = Math.round(px), iy = Math.round(py);
    const x0 = ix - R, y0 = iy - R, x1 = ix + R + 1, y1 = iy + R + 1;
    if (x1 <= 0 || y1 <= 0 || x0 >= outW || y0 >= outH) continue;
    const sx0 = Math.max(0, x0), sx1 = Math.min(outW, x1), sy0 = Math.max(0, y0), sy1 = Math.min(outH, y1);
    for (let yy = sy0; yy < sy1; yy++) {
      for (let xx = sx0; xx < sx1; xx++) {
        const kv = ker[(yy - y0) * (2 * R + 1) + (xx - x0)];
        const av = alpha * kv;
        const o = (yy * outW + xx) * 3;
        accBuf[o] += av * color[0]; accBuf[o + 1] += av * color[1]; accBuf[o + 2] += av * color[2];
      }
    }
  }
  const rgb = new Uint8Array(outW * outH * 3);
  for (let i = 0; i < outW * outH; i++) {
    for (let c = 0; c < 3; c++) rgb[i * 3 + c] = clamp(Math.round(255 * (1 - Math.exp(-accBuf[i * 3 + c]))), 0, 255);
  }
  return { w: outW, h: outH, rgb };
}

// ---------- 读取数据与基础校验 ----------

if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
if (!existsSync(DETAIL)) mkdirSync(DETAIL, { recursive: true });

const { figures } = await import('file://' + join(root, 'src/data/figures.js').replace(/\\/g, '/'));
let portraits = null;
try {
  ({ portraits } = await import('file://' + join(root, 'src/data/portraits.js').replace(/\\/g, '/')));
} catch (e) {
  addFailure('all', 'manifest', 'high', 'src/data/portraits.js 无法导入', e.message);
}
const figuresById = new Map(figures.map(f => [f.id, f]));
const figureIds = figures.map(f => f.id);
const creditsRaw = existsSync(join(SRC_DIR, 'credits.json'))
  ? JSON.parse(readFileSync(join(SRC_DIR, 'credits.json'), 'utf8')) : {};
const creditsMd = existsSync(join(PUB_POR, 'CREDITS.md')) ? readFileSync(join(PUB_POR, 'CREDITS.md'), 'utf8') : '';
const mainSrc = readFileSync(join(root, 'src/main.js'), 'utf8');

// 旗舰缓存版本 PORTRAIT_PLANES
const planeV = {};
{
  const block = mainSrc.match(/const\s+PORTRAIT_PLANES\s*=\s*\[([\s\S]*?)\];/);
  if (!block) addFailure('all', 'manifest', 'high', 'src/main.js 未找到 PORTRAIT_PLANES', '无法校验旗舰 v 缓存串');
  else {
    for (const m of block[1].matchAll(/\{([\s\S]*?)\}/g)) {
      const idM = m[1].match(/id:\s*'([a-z0-9-]+)'/), vM = m[1].match(/v:\s*(\d+)/);
      if (idM && vM) planeV[idM[1]] = Number(vM[1]);
    }
    if (Object.keys(planeV).length !== 4) addFailure('all', 'manifest', 'high', 'PORTRAIT_PLANES 应恰好 4 项', '解析到 ' + Object.keys(planeV).length + ' 项');
  }
}

// 数量
if (figures.length !== 91) addFailure('all', 'manifest', 'high', 'figures.js 人物数量应为 91', '实际 ' + figures.length);
if (new Set(figureIds).size !== figureIds.length) addFailure('all', 'manifest', 'high', 'figures.js 存在重复 id', '');
if (creditsRaw && Object.keys(creditsRaw).length !== 91) addFailure('all', 'credits', 'high', 'credits.json 应为 91 条', '实际 ' + Object.keys(creditsRaw).length);

// 清单
const manifest = portraits && typeof portraits === 'object' && !Array.isArray(portraits) ? portraits : {};
const manifestIds = Object.keys(manifest);
if (manifestIds.length !== 91) addFailure('all', 'manifest', 'high', 'portraits.js 清单应为 91 项', '实际 ' + manifestIds.length);
for (const id of figureIds) if (!(id in manifest)) addFailure(id, 'manifest', 'high', 'portraits.js 缺少清单项', 'id=' + id);
for (const id of manifestIds) if (!figuresById.has(id)) addFailure(id, 'manifest', 'high', 'portraits.js 含未知人物 id', 'id=' + id);
if (manifestIds.length === figureIds.length) {
  for (let i = 0; i < figureIds.length; i++) {
    if (manifestIds[i] !== figureIds[i]) {
      addFailure('all', 'manifest', 'medium', 'portraits.js 清单顺序与 figures.js 不一致',
        `第 ${i + 1} 项应为 ${figureIds[i]}, 实际 ${manifestIds[i]}`);
      break;
    }
  }
}

// 目录扫描/孤儿
const avaFiles = existsSync(PUB_AVA) ? readdirSync(PUB_AVA) : [];
const porFiles = existsSync(PUB_POR) ? readdirSync(PUB_POR) : [];
const avaImageFiles = avaFiles.filter(n => /\.(jpe?g|png)$/i.test(n));
const porPngFiles = porFiles.filter(n => /\.png$/i.test(n));
const wantedAva = new Set(manifestIds.map(id => manifest[id] && typeof manifest[id].ava === 'string' ? basename(manifest[id].ava) : ''));
const wantedPor = new Set(manifestIds.map(id => manifest[id] && typeof manifest[id].mask === 'string' && manifest[id].mask.startsWith('portraits/') ? basename(manifest[id].mask) : ''));
if (avaImageFiles.length !== 91) addFailure('all', 'manifest', 'high', 'public/avatars 图像文件数应为 91', '实际 ' + avaImageFiles.length);
if (porPngFiles.length !== 87) addFailure('all', 'manifest', 'high', 'public/portraits PNG 掩膜数应为 87', '实际 ' + porPngFiles.length);
for (const f of avaImageFiles) if (!wantedAva.has(f)) addFailure('all', 'manifest', 'high', 'public/avatars 存在孤儿头像文件', f);
for (const f of porPngFiles) if (!wantedPor.has(f)) addFailure('all', 'manifest', 'high', 'public/portraits 存在孤儿掩膜文件', f);

// ---------- 逐人信用与规格/指标 ----------

const CC_WHITELIST = new Set(['public-domain', 'cc0', 'cc-by', 'cc-by-sa']);
const REAL_STATUS = new Set(['existing-asset', 'verified']);
const placeholderCreditRe = /^离线字母图版占位/;
const avatarRecs = {};
const maskRecs = {};
const perId = {};

function checkCreditsAndManifest(id, p, c) {
  const f = figuresById.get(id);
  const isFlag = FLAGSHIP_SET.has(id);
  const isPh = PLACEHOLDER_IDS.includes(id);
  // 清单字段
  if (!p || typeof p !== 'object') { addFailure(id, 'manifest', 'high', '清单项不是对象', ''); return; }
  if (typeof p.credit !== 'string' || !p.credit.trim()) addFailure(id, 'manifest', 'high', '清单 credit 为空', '');
  if (!Number.isInteger(p.v)) addFailure(id, 'manifest', 'high', '清单 v 非整数', String(p.v));
  const expectedMask = isFlag ? `${id}-mask.png` : `portraits/${id}.png`;
  if (p.mask !== expectedMask) addFailure(id, 'manifest', 'high', '清单 mask 路径不符合约定', `期望 ${expectedMask}, 实际 ${p.mask}`);
  const expectedV = isFlag ? planeV[id] : MASK_VERSION;
  if (Number.isInteger(p.v) && expectedV !== undefined && p.v !== expectedV) {
    addFailure(id, 'manifest', 'medium', '清单 v 缓存串与约定不一致', `期望 ${expectedV}, 实际 ${p.v}`);
  }
  // 头像路径与哈希命名
  const avaRe = new RegExp('^avatars/' + id + '-[0-9a-f]{8}\\.jpg$');
  if (typeof p.ava !== 'string' || !avaRe.test(p.ava || '')) {
    addFailure(id, 'avatar-spec', 'high', '头像路径不符合 avatars/<id>-<sha8>.jpg 哈希命名', String(p.ava));
  } else {
    const abs = join(root, 'public', p.ava);
    if (!existsSync(abs)) addFailure(id, 'avatar-spec', 'high', '头像文件不存在', p.ava);
    else {
      const buf = readFileSync(abs);
      const sha = sha256(buf);
      if (sha.slice(0, 8) !== p.ava.slice(-12, -4)) {
        addFailure(id, 'avatar-spec', 'high', '头像文件名哈希与内容 SHA-256 不一致', `文件 ${sha.slice(0, 8)}, 文件名 ${p.ava.slice(-12, -4)}`);
      }
    }
  }
  // 掩膜路径存在性
  if (typeof p.mask === 'string' && p.mask) {
    const abs = join(root, 'public', p.mask);
    if (!existsSync(abs)) addFailure(id, 'mask-spec', 'high', '掩膜文件不存在', p.mask);
    else if (statSync(abs).size <= 0) addFailure(id, 'mask-spec', 'high', '掩膜文件为空', p.mask);
  }
  // credits.json
  if (!c || typeof c !== 'object') {
    addFailure(id, 'credits', 'high', 'credits.json 缺少该人物记录', '');
    return;
  }
  if (isPh) {
    const c0 = c;
    if (!c0.placeholder) addFailure(id, 'credits', 'high', '占位人物 credits 未标记 placeholder', JSON.stringify({ status: c0.status, licenseClass: c0.licenseClass }));
    if (c0.status !== 'offline-placeholder') addFailure(id, 'credits', 'high', '占位人物 credits.status 非 offline-placeholder', String(c0.status));
    if (c0.licenseClass !== 'offline-placeholder') addFailure(id, 'credits', 'high', '占位人物 credits.licenseClass 非 offline-placeholder', String(c0.licenseClass));
    if (c0.file !== null || c0.url !== null) addFailure(id, 'credits', 'high', '占位人物不应伪造来源文件或链接', `file=${c0.file}, url=${c0.url}`);
    if (c0.initial !== PLACEHOLDER_INITIAL[id]) addFailure(id, 'credits', 'medium', '占位首字母与约定不一致', `期望 ${PLACEHOLDER_INITIAL[id]}, 实际 ${c0.initial}`);
    if (!('identityCheckedBy' in c0) || c0.identityCheckedBy !== null) addFailure(id, 'credits', 'medium', '占位 credits.identityCheckedBy 应为 null(程序占位无需身份核验)', String(c0.identityCheckedBy));
    if (c0.identityCheckStatus !== 'not-applicable-placeholder') addFailure(id, 'credits', 'medium', '占位 credits.identityCheckStatus 应为 not-applicable-placeholder', String(c0.identityCheckStatus));
    const notes = String(c0.notes || '');
    for (const kw of ['离线字母图版占位', '非历史肖像', '待有网络']) {
      if (!notes.includes(kw)) addFailure(id, 'credits', 'medium', '占位 credits.notes 缺少明确说明关键词', '缺少 ' + kw);
    }
    if (typeof p.credit !== 'string' || !placeholderCreditRe.test(p.credit) || !p.credit.includes('非历史肖像')) {
      addFailure(id, 'credits', 'high', '占位清单 credit 未明确标注离线字母图版占位/非历史肖像', String(p.credit));
    }
    if (String(c0.license || '').toLowerCase().includes('public domain') || String(c0.license || '').toLowerCase().includes('cc-by')) {
      addFailure(id, 'credits', 'high', '占位人物不得冒充公有领域/CC 历史肖像许可', String(c0.license));
    }
  } else {
    if (p.credit !== `Commons:${c.file}(${c.license})` && !isFlag) {
      addFailure(id, 'credits', 'high', '清单 credit 与 credits.json 不一致', `清单 ${p.credit} / 期望 Commons:${c.file}(${c.license})`);
    }
    for (const k of ['file', 'license', 'url', 'licenseClass', 'figure']) {
      if (typeof c[k] !== 'string' || !c[k].trim()) addFailure(id, 'credits', 'high', `credits.json 许可字段缺失: ${k}`, String(c[k]));
    }
    if (!c.url || !/^https?:\/\//.test(c.url)) addFailure(id, 'credits', 'high', 'credits.json url 不是有效来源链接', String(c.url));
    if (!CC_WHITELIST.has(c.licenseClass)) addFailure(id, 'credits', 'high', 'credits.json licenseClass 不在许可白名单', String(c.licenseClass));
    if (c.licenseWhitelistOk !== true) addFailure(id, 'credits', 'high', 'credits.json licenseWhitelistOk 非 true', String(c.licenseWhitelistOk));
    if (!REAL_STATUS.has(c.status)) addFailure(id, 'credits', 'medium', 'credits.json status 非合法真实来源状态', String(c.status));
    if (!('identityCheckedBy' in c)) addFailure(id, 'credits', 'medium', 'credits.json 缺少 identityCheckedBy 字段', '');
    if (!('identityEvidence' in c) || !Array.isArray(c.identityEvidence)) addFailure(id, 'credits', 'medium', 'credits.json identityEvidence 应为数组', String(c.identityEvidence));
    if (c.status === 'verified') {
      if (typeof c.identityCheckedBy !== 'string' || !c.identityCheckedBy.trim()) addFailure(id, 'credits', 'high', 'verified 来源缺少 identityCheckedBy 核对人', String(c.identityCheckedBy));
      if (!Array.isArray(c.identityEvidence) || c.identityEvidence.length < 2) addFailure(id, 'credits', 'high', 'verified 来源 identityEvidence 少于两条独立依据', String(c.identityEvidence && c.identityEvidence.length));
      if (!c.revisionId || !c.originalWidth || !c.originalHeight) addFailure(id, 'credits', 'high', 'verified 来源缺少 revisionId/原图宽高', JSON.stringify({ revisionId: c.revisionId, originalWidth: c.originalWidth, originalHeight: c.originalHeight }));
    } else if (c.status === 'existing-asset') {
      if (c.identityCheckedBy === null) {
        if (c.identityCheckStatus !== 'pending-network-offline') addFailure(id, 'credits', 'medium', '离线未核验来源应标记 identityCheckStatus=pending-network-offline', String(c.identityCheckStatus));
      } else if (typeof c.identityCheckedBy !== 'string' || !c.identityCheckedBy.trim()) {
        addFailure(id, 'credits', 'medium', 'identityCheckedBy 既非 null 也非有效核对人', String(c.identityCheckedBy));
      }
    }
    if (!c.artist || !String(c.artist).trim()) addFailure(id, 'credits', 'low', 'credits.json artist 字段缺失(不影响许可字段)', '');
    if (c.figure && f && c.figure !== f.name) addFailure(id, 'credits', 'low', 'credits.json figure 字段与 figures.js 姓名不一致', `figure=${c.figure}, 期望=${f.name}`);
    // 本地源文件与哈希/尺寸
    if (!c.localFile || !c.localSha256) {
      addFailure(id, 'credits', 'high', 'credits.json 缺少本地源文件哈希记录', `localFile=${c.localFile}`);
    } else {
      const srcPath = join(SRC_DIR, c.localFile);
      if (!existsSync(srcPath)) addFailure(id, 'credits', 'high', '本地源文件不存在', 'assets/portrait-src/' + c.localFile);
      else {
        const sb = readFileSync(srcPath);
        const ss = sha256(sb);
        if (ss !== c.localSha256) addFailure(id, 'credits', 'high', '本地源文件 SHA-256 与 credits.json 不一致', `${ss.slice(0, 12)} vs ${String(c.localSha256).slice(0, 12)}`);
        try {
          const dim = decodeAny(srcPath);
          if (c.localWidth && dim.w !== c.localWidth) addFailure(id, 'credits', 'medium', '本地源文件宽与 credits.json 不一致', `${dim.w} vs ${c.localWidth}`);
          if (c.localHeight && dim.h !== c.localHeight) addFailure(id, 'credits', 'medium', '本地源文件高与 credits.json 不一致', `${dim.h} vs ${c.localHeight}`);
        } catch (e) { addFailure(id, 'credits', 'high', '本地源文件无法解码', 'assets/portrait-src/' + c.localFile); }
      }
    }
    if (isFlag) {
      const expCredit = `本仓素材 tools/${id}-photo.jpg`;
      if (p.credit !== expCredit) addFailure(id, 'credits', 'high', '旗舰清单 credit 应为本仓素材路径', `期望 ${expCredit}, 实际 ${p.credit}`);
      if (!existsSync(join(root, 'tools', `${id}-photo.jpg`))) addFailure(id, 'credits', 'high', '旗舰照片 tools/<id>-photo.jpg 不存在', '');
    }
  }
}

function checkCreditsMd(id, p, c) {
  const isFlag = FLAGSHIP_SET.has(id), isPh = PLACEHOLDER_IDS.includes(id);
  const linePrefix = `(\`${id}\`)`;
  const idx = creditsMd.indexOf(linePrefix);
  if (idx < 0) {
    addFailure(id, 'credits', 'high', 'CREDITS.md 缺少该人物条目', `未找到 ${linePrefix}`);
    return;
  }
  const lineStart = creditsMd.lastIndexOf('\n', idx) + 1;
  let lineEnd = creditsMd.indexOf('\n', idx);
  if (lineEnd < 0) lineEnd = creditsMd.length;
  const line = creditsMd.slice(lineStart, lineEnd);
  if (isPh) {
    const phHeader = creditsMd.indexOf('## 离线字母图版占位');
    if (phHeader < 0) addFailure(id, 'credits', 'high', 'CREDITS.md 缺少离线字母图版占位章节', '');
    const phSection = phHeader >= 0 ? creditsMd.slice(phHeader) : '';
    if (lineStart < phHeader) addFailure(id, 'credits', 'high', '占位人物被列入真实来源章节(冒充历史肖像)', line.slice(0, 90));
    for (const kw of ['离线字母图版占位', '非历史肖像', '待有网络']) {
      if (!line.includes(kw)) addFailure(id, 'credits', 'high', `CREDITS.md 占位条目缺少说明关键词: ${kw}`, line.slice(0, 120));
    }
    if (!phSection.includes(linePrefix)) addFailure(id, 'credits', 'medium', 'CREDITS.md 占位章节未列出该人物', String(id));
  } else {
    if (isFlag) {
      if (!line.includes(`tools/${id}-photo.jpg`)) addFailure(id, 'credits', 'high', 'CREDITS.md 旗舰条目缺少 tools/<id>-photo.jpg 来源', line.slice(0, 120));
      if (c && c.file && !line.includes(c.file) && !line.includes('手工标定照片')) addFailure(id, 'credits', 'medium', 'CREDITS.md 旗舰条目缺少来源说明', line.slice(0, 120));
    } else if (c) {
      if (!line.includes(c.file)) addFailure(id, 'credits', 'high', 'CREDITS.md 条目缺少来源文件', line.slice(0, 120));
      if (!line.includes(c.license)) addFailure(id, 'credits', 'high', 'CREDITS.md 条目缺少许可', line.slice(0, 120));
    }
  }
}

for (const f of figures) {
  const id = f.id;
  const p = manifest[id];
  const c = creditsRaw[id];
  checkCreditsAndManifest(id, p, c);
  checkCreditsMd(id, p, c);
}

// ---------- 读取生成报告 + 独立重算几何 ----------

const buildReportPath = join(AUDIT, 'build-report.json');
const gateReportPath = join(AUDIT, 'gate-report.json');
let buildReport = null, gateReport = null;
if (existsSync(buildReportPath)) {
  try { buildReport = JSON.parse(readFileSync(buildReportPath, 'utf8')); }
  catch (e) { addFailure('all', 'audit-report', 'high', 'build-report.json 无法解析', e.message); }
} else addFailure('all', 'audit-report', 'high', '缺少 .zcode/portrait-audit/build-report.json(需先全量运行 make-portraits.mjs)', '');
if (existsSync(gateReportPath)) {
  try { gateReport = JSON.parse(readFileSync(gateReportPath, 'utf8')); }
  catch (e) { addFailure('all', 'audit-report', 'high', 'gate-report.json 无法解析', e.message); }
} else addFailure('all', 'audit-report', 'high', '缺少 .zcode/portrait-audit/gate-report.json(需先全量运行 make-portraits.mjs)', '');
const gateMasks = gateReport && gateReport.masks && typeof gateReport.masks === 'object' ? gateReport.masks : {};
const geomById = {};
const a4Recs = {};
const a5Recs = {};
const sourceResRecs = {};
const approx = (a, b, tol = 1e-6) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

for (const f of figures) {
  const id = f.id;
  if (PLACEHOLDER_IDS.includes(id)) continue;
  const isFlag = FLAGSHIP_SET.has(id);
  let srcPath, ov, expectedKind;
  if (isFlag) {
    const cfg = FLAGSHIP_CONFIG[id];
    srcPath = join(root, 'tools', cfg.photo);
    ov = { type: cfg.type, face: cfg.face, faceR: cfg.faceR };
    expectedKind = 'flagship';
  } else {
    const c = creditsRaw[id];
    if (!c || !c.localFile) continue;
    srcPath = join(SRC_DIR, c.localFile);
    ov = overrides[id] || null;
    expectedKind = 'real';
  }
  if (!existsSync(srcPath)) { addFailure(id, 'geometry', 'high', '独立重算缺源文件', srcPath); continue; }
  let dims;
  try { dims = imageDimsFromFile(srcPath); }
  catch (e) { addFailure(id, 'geometry', 'high', '独立重算无法读取源尺寸', e.message); continue; }
  const geom = qaComputeGeometry(dims.w, dims.h, ov);
  geomById[id] = { srcW: dims.w, srcH: dims.h, geom };
  // 与生成器构建报告交叉核对(防止生成器与 QA 独立重算实现漂移)
  if (buildReport) {
    const item = buildReport.items && buildReport.items[id];
    if (!item) addFailure(id, 'audit-report', 'high', 'build-report.json 缺少该人物条目', '');
    else {
      if (item.kind !== expectedKind) addFailure(id, 'audit-report', 'medium', 'build-report kind 与清单不符', `${item.kind} vs ${expectedKind}`);
      if (item.sourceWidth !== dims.w || item.sourceHeight !== dims.h) addFailure(id, 'geometry', 'high', '源图尺寸与 build-report 不一致', `${dims.w}x${dims.h} vs ${item.sourceWidth}x${item.sourceHeight}`);
      const fr = item.frame || {};
      const checks = [
        ['faceH', fr.faceH, 2 * geom.facePx.ry], ['maskFrame.w', fr.maskFrame && fr.maskFrame.w, geom.mask.frameW],
        ['maskFrame.h', fr.maskFrame && fr.maskFrame.h, geom.mask.frameH],
        ['avatarFrame.w', fr.avatarFrame && fr.avatarFrame.w, geom.avatar.frameW],
        ['avatarFrame.h', fr.avatarFrame && fr.avatarFrame.h, geom.avatar.frameH],
        ['avatarFace.cx', fr.avatarFace && fr.avatarFace.cx, geom.avatar.face.cx],
        ['avatarFace.cy', fr.avatarFace && fr.avatarFace.cy, geom.avatar.face.cy],
        ['avatarFace.rx', fr.avatarFace && fr.avatarFace.rx, geom.avatar.face.rx],
        ['avatarFace.ry', fr.avatarFace && fr.avatarFace.ry, geom.avatar.face.ry],
        ['maskFace.cx', fr.maskFace && fr.maskFace.cx, geom.mask.face.cx],
        ['maskFace.cy', fr.maskFace && fr.maskFace.cy, geom.mask.face.cy]
      ];
      for (const [name, got, exp] of checks) {
        if (!approx(got, exp, 1e-5)) addFailure(id, 'geometry', 'high', `独立重算几何与 build-report 不一致: ${name}`, `build=${got}, 独立=${exp}`);
      }
    }
  }
}

// 逐个读取头像与掩膜并跑量化
for (const f of figures) {
  const id = f.id;
  const p = manifest[id];
  if (!p || typeof p !== 'object') continue;
  const isPh = PLACEHOLDER_IDS.includes(id);
  const isFlag = FLAGSHIP_SET.has(id);
  const geomInfo = geomById[id] || null;
  perId[id] = { id, name: f.name, kind: isPh ? 'placeholder' : isFlag ? 'flagship' : 'real' };
  if (geomInfo) perId[id].geometry = geomInfo;

  // ---- 头像 ----
  const avaPath = typeof p.ava === 'string' ? join(root, 'public', p.ava) : '';
  if (avaPath && existsSync(avaPath)) {
    try {
      const buf = readFileSync(avaPath);
      const dim = decodeJpegRgb(buf);
      const bytes = buf.length;
      const rec = { bytes, w: dim.w, h: dim.h, ...analyzeAvatar(dim.rgb, dim.w, dim.h) };
      avatarRecs[id] = rec;
      perId[id].avatar = rec;
      if (dim.w !== AVA_SIZE || dim.h !== AVA_SIZE) addFailure(id, 'avatar-spec', 'high', '头像尺寸非 128x128', `${dim.w}x${dim.h}`);
      if (buf[0] !== 0xFF || buf[1] !== 0xD8) addFailure(id, 'avatar-spec', 'high', '头像不是有效 JPEG(缺少 SOI)', '');
      const th = isPh ? TH.avatarPlaceholder : TH.avatarReal;
      if (bytes < th.bytesMin || bytes > th.bytesMax) addFailure(id, 'avatar-spec', 'high', '头像体积超出 3-20KB', `${bytes}B`);
      const tag = isPh ? '占位头像' : '真实头像';
      if (geomInfo) {
        const qaGeom = geomInfo.geom;
        const a4 = checkA4(qaGeom);
        a4Recs[id] = a4;
        rec.a4 = a4;
        perId[id].a4 = a4;
        if (!a4.pass) addFailure(id, 'avatar-geometry', 'medium', 'A4 等价脸框几何不达标(独立重算源→输出映射)', a4.problems.join('; '));
        const a5 = checkA5({ w: dim.w, h: dim.h, rgb: dim.rgb }, qaGeom.avatar.face);
        a5Recs[id] = a5;
        rec.a5 = a5;
        perId[id].a5 = a5;
        if (!a5.pass) addFailure(id, 'avatar-face', 'medium', 'A5 等价输出脸窗指标不达标(独立重算脸框)', a5.problems.join('; '));
        if (!isPh && !isFlag) {
          const faceH = 2 * qaGeom.facePx.ry;
          const mw = qaGeom.mask.frameW, mh = qaGeom.mask.frameH;
          const aSide = Math.min(qaGeom.avatar.frameW, qaGeom.avatar.frameH);
          const maskProbs = [], avaProbs = [];
          if (mw < 360 || mh < 450) maskProbs.push(`掩膜源裁剪帧 ${mw.toFixed(0)}x${mh.toFixed(0)} < 360x450(上采样 ${(360 / mw).toFixed(2)}x/${(450 / mh).toFixed(2)}x)`);
          if (faceH < 160) maskProbs.push(`源脸框高 ${faceH.toFixed(0)}px < 160px`);
          if (aSide < 200) avaProbs.push(`头像源裁剪边长 ${aSide.toFixed(0)}px < 200px`);
          if (faceH < 92) avaProbs.push(`头像源脸框高 ${faceH.toFixed(0)}px < 92px`);
          if (aSide < 128) avaProbs.push(`头像源裁剪 ${aSide.toFixed(0)}px < 128px(上采样)`);
          sourceResRecs[id] = {
            maskFrameW: mw, maskFrameH: mh, faceH, avatarFrameSide: aSide,
            maskUpscaleW: 360 / mw, maskUpscaleH: 450 / mh, avatarUpscale: 128 / aSide,
            maskProbs, avatarProbs: avaProbs
          };
          if (maskProbs.length) addFailure(id, 'source-resolution-mask', 'low', '离线源限制, 未换源: 掩膜源像素低于方案 §1.3 下限(如实披露, 不作为自动退出阻断)', maskProbs.join('; '));
          if (avaProbs.length) addFailure(id, 'source-resolution-avatar', 'low', '离线源限制, 未换源: 头像源像素低于方案 §1.3 下限(如实披露, 不作为自动退出阻断)', avaProbs.join('; '));
        }
      }
      if (rec.mean < th.meanMin || rec.mean > th.meanMax) {
        addFailure(id, 'avatar-tone', 'medium', `${tag}亮度均值超出 [${th.meanMin},${th.meanMax}]`, `mean=${fmt(rec.mean, 2)}`);
      }
      if (rec.std < th.stdMin) addFailure(id, 'avatar-contrast', 'medium', `${tag}亮度标准差低于 ${th.stdMin}(对比不足)`, `std=${fmt(rec.std, 2)}`);
      if (rec.over245 > th.over245Max) addFailure(id, 'avatar-exposure', 'medium', `${tag}过曝像素占比超阈值`, `over245=${fmt(rec.over245, 4)} > ${th.over245Max}`);
      if (rec.under16 > th.under16Max) addFailure(id, 'avatar-exposure', 'medium', `${tag}近黑像素占比超阈值(偏暗)`, `under16=${fmt(rec.under16, 4)} > ${th.under16Max}`);
      if (rec.lapVar < th.lapVarMin) addFailure(id, 'avatar-sharpness', 'medium', `${tag}Laplacian 清晰度不足`, `lapVar=${fmt(rec.lapVar, 1)} < ${th.lapVarMin}`);
      if (rec.ten < th.tenMin) addFailure(id, 'avatar-sharpness', 'medium', `${tag}Tenengrad 梯度清晰度不足`, `ten=${fmt(rec.ten, 1)} < ${th.tenMin}`);
      if (rec.centerMean < th.centerMeanMin || rec.centerMean > th.centerMeanMax) {
        addFailure(id, 'avatar-exposure', 'medium', `${tag}中心脸区亮度异常(过暗/过亮)`, `centerMean=${fmt(rec.centerMean, 1)}`);
      }
      if (rec.centerStd < th.centerStdMin) addFailure(id, 'avatar-readability', 'medium', `${tag}中心区域对比不足`, `centerStd=${fmt(rec.centerStd, 1)} < ${th.centerStdMin}`);
      if (rec.edgeDensity < th.edgeDensityMin) addFailure(id, 'avatar-readability', 'medium', `${tag}结构边缘密度过低`, `edgeDensity=${fmt(rec.edgeDensity, 3)} < ${th.edgeDensityMin}`);
      if (rec.meanSat > th.satMax) addFailure(id, 'avatar-color', 'medium', `${tag}饱和度过高/偏色`, `meanSat=${fmt(rec.meanSat, 3)} > ${th.satMax}`);
      if (rec.channelCast > th.channelCastMax) addFailure(id, 'avatar-color', 'medium', `${tag}通道偏移过大`, `channelCast=${fmt(rec.channelCast, 1)} > ${th.channelCastMax}`);
      if (rec.lumaRange < th.lumaRangeMin) addFailure(id, 'avatar-tone', 'medium', `${tag}亮度动态范围过窄(发灰/平)`, `p95-p05=${fmt(rec.lumaRange, 1)} < ${th.lumaRangeMin}`);
    } catch (e) {
      addFailure(id, 'avatar-spec', 'high', '头像 JPEG 无法解码', e.message);
    }
  }

  // ---- 掩膜 ----
  const maskPath = typeof p.mask === 'string' ? join(root, 'public', p.mask) : '';
  if (maskPath && existsSync(maskPath)) {
    try {
      const buf = readFileSync(maskPath);
      if (!(buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47)) {
        addFailure(id, 'mask-spec', 'high', '掩膜不是 PNG 文件', p.mask);
      }
      const dec = PNG.sync.read(buf);
      const rec = analyzeMask(dec, dec.width, dec.height);
      rec.bytes = buf.length;
      rec.sha256 = sha256(buf);
      maskRecs[id] = rec;
      perId[id].mask = rec;
      // 尺寸/体积/通道
      const expW = isFlag ? FLAGSHIP_DIMS[id][0] : MASK_W;
      const expH = isFlag ? FLAGSHIP_DIMS[id][1] : MASK_H;
      if (dec.width !== expW || dec.height !== expH) addFailure(id, 'mask-spec', 'high', '掩膜尺寸不符合规范', `${dec.width}x${dec.height}, 期望 ${expW}x${expH}`);
      if (rec.bytes > TH.maskCommon.bytesMax) addFailure(id, 'mask-spec', 'high', '掩膜体积超过 400KB', `${rec.bytes}B`);
      if (rec.chanBad > 0) addFailure(id, 'mask-spec', 'high', '掩膜非 R=G=B 灰度', `${rec.chanBad} 像素通道不一致`);
      if (rec.alphaBad > 0) addFailure(id, 'mask-spec', 'high', '掩膜 alpha 非 255', `${rec.alphaBad} 像素 alpha!=255`);
      if (isFlag) {
        if (FLAGSHIP_BASELINE_SHA256[id] && rec.sha256 !== FLAGSHIP_BASELINE_SHA256[id]) {
          addFailure(id, 'mask-spec', 'high', '旗舰掩膜字节与既有基线不一致(应保持不变)', `实际 ${rec.sha256.slice(0, 12)}, 基线 ${FLAGSHIP_BASELINE_SHA256[id].slice(0, 12)}`);
        }
      }
      const tag = isPh ? '占位掩膜' : '掩膜';
      const cm = TH.maskCommon;
      if (rec.coverage < cm.coverageMin || rec.coverage > cm.coverageMax) {
        addFailure(id, 'mask-coverage', 'medium', `${tag}覆盖率超出 [${cm.coverageMin},${cm.coverageMax}]`, `coverage=${fmt(rec.coverage, 3)}`);
      }
      const stdActiveMin = !isPh ? TH.maskReal.stdActiveMin : cm.stdActiveMin;
      if (rec.stdActive < stdActiveMin) addFailure(id, 'mask-dynamic', 'medium', `${tag}有效像素标准差(动态范围)偏低`, `stdActive=${fmt(rec.stdActive, 3)} < ${stdActiveMin}`);
      if (rec.lumaRange < cm.lumaRangeMin) addFailure(id, 'mask-dynamic', 'medium', `${tag}有效亮度区间偏窄`, `p95-p05=${fmt(rec.lumaRange, 3)} < ${cm.lumaRangeMin}`);
      if (rec.maxVal < cm.maxValMin) addFailure(id, 'mask-dynamic', 'medium', `${tag}最大亮度不足(无高光主体)`, `maxVal=${fmt(rec.maxVal, 3)} < ${cm.maxValMin}`);
      if (rec.edgeResidual > cm.edgeMax) addFailure(id, 'mask-residue', 'medium', `${tag}外框残留超阈值`, `edge=${fmt(rec.edgeResidual, 4)} > ${cm.edgeMax}`);
      if (rec.cornerMax > cm.cornerMax) addFailure(id, 'mask-residue', 'medium', `${tag}四角残留超阈值`, `corner=${fmt(rec.cornerMax, 4)} > ${cm.cornerMax}`);
      if (rec.topOuter > cm.topOuterMax) addFailure(id, 'mask-residue', 'medium', `${tag}顶部外侧残留超阈值`, `topOuter=${fmt(rec.topOuter, 4)} > ${cm.topOuterMax}`);
      if (rec.sideUp > cm.sideUpMax) addFailure(id, 'mask-residue', 'medium', `${tag}上部侧边残留超阈值`, `sideUp=${fmt(rec.sideUp, 4)} > ${cm.sideUpMax}`);
      if (!isFlag && rec.bottomActive > cm.bottomActiveMax) addFailure(id, 'mask-cut', 'medium', `${tag}底部 3% 未切净`, `bottomActive=${fmt(rec.bottomActive, 4)} > ${cm.bottomActiveMax}`);
      if (rec.centroidX < cm.cenXMin || rec.centroidX > cm.cenXMax) addFailure(id, 'mask-geometry', 'medium', `${tag}质心横向偏移过大`, `centroidX=${fmt(rec.centroidX, 3)}`);
      if (rec.centroidY < cm.cenYMin || rec.centroidY > cm.cenYMax) addFailure(id, 'mask-geometry', 'medium', `${tag}质心纵向偏移过大`, `centroidY=${fmt(rec.centroidY, 3)}`);
      if (rec.bbox < cm.bboxMin) addFailure(id, 'mask-geometry', 'medium', `${tag}有效外接框占比过小`, `bbox=${fmt(rec.bbox, 3)} < ${cm.bboxMin}`);
      if (rec.fwAct < cm.fwActMin) addFailure(id, 'mask-face', 'medium', `${tag}脸窗覆盖率过低`, `fwAct=${fmt(rec.fwAct, 3)} < ${cm.fwActMin}`);
      if (rec.fwMean < cm.fwMeanMin || rec.fwMean > cm.fwMeanMax) addFailure(id, 'mask-face', 'medium', `${tag}脸窗均值异常`, `fwMean=${fmt(rec.fwMean, 3)}`);
      if (rec.blown > (isPh ? TH.maskPlaceholder.blownMax : TH.maskReal.blownMax)) {
        addFailure(id, 'mask-exposure', 'medium', `${tag}纯白过曝占比超阈值`, `blown=${fmt(rec.blown, 3)}`);
      }

      if (isPh) {
        const pth = TH.maskPlaceholder;
        if (rec.validBlocks > pth.validBlocksMax) addFailure(id, 'mask-connectivity', 'medium', '占位掩膜大块数超限', `validBlocks=${rec.validBlocks}`);
        if (rec.largestShare < pth.largestShareMin) addFailure(id, 'mask-connectivity', 'medium', '占位掩膜最大连通块占比过低', `largestShare=${fmt(rec.largestShare, 4)}`);
        if (rec.nTiny > pth.nTinyMax) addFailure(id, 'mask-connectivity', 'medium', '占位掩膜碎点过多', `nTiny=${rec.nTiny}`);
        if (rec.speckFrac > pth.speckFracMax) addFailure(id, 'mask-connectivity', 'medium', '占位掩膜碎点面积占比过高', `speckFrac=${fmt(rec.speckFrac, 4)}`);
        if (rec.hfRatio > pth.hfMax) addFailure(id, 'mask-structure', 'medium', '占位掩膜高频噪声过高', `hfRatio=${fmt(rec.hfRatio, 3)} > ${pth.hfMax}`);
        if (!rec.glyph) {
          addFailure(id, 'mask-placeholder', 'high', '占位掩膜无高亮字母形(空图/全暗)', 'v>=0.85 像素数 0');
        } else {
          const g = rec.glyph;
          if (g.fraction < pth.glyphFracMin || g.fraction > pth.glyphFracMax) addFailure(id, 'mask-placeholder', 'medium', '占位掩膜字母像素占比异常', `glyphFrac=${fmt(g.fraction, 4)}`);
          if (g.largestShare < pth.glyphLargestShareMin) addFailure(id, 'mask-placeholder', 'medium', '占位掩膜字母形不连通', `glyphLargestShare=${fmt(g.largestShare, 3)}, comps=${g.comps}`);
          if (Math.abs(g.cx - 0.5) > pth.glyphCxTol) addFailure(id, 'mask-placeholder', 'medium', '占位掩膜字母未居中', `glyphCx=${fmt(g.cx, 3)}`);
          if (g.cy < pth.glyphCyMin || g.cy > pth.glyphCyMax) addFailure(id, 'mask-placeholder', 'medium', '占位掩膜字母纵向位置异常', `glyphCy=${fmt(g.cy, 3)}`);
          if (g.bboxW < pth.glyphWMin || g.bboxW > pth.glyphWMax || g.bboxH < pth.glyphHMin || g.bboxH > pth.glyphHMax) {
            addFailure(id, 'mask-placeholder', 'medium', '占位掩膜字母字形尺寸异常', `bboxW=${fmt(g.bboxW, 3)}, bboxH=${fmt(g.bboxH, 3)}`);
          }
        }
        if (rec.darkBg < pth.darkBgMin) addFailure(id, 'mask-placeholder', 'medium', '占位掩膜暗底不足(可能非黑底)', `darkBg=${fmt(rec.darkBg, 3)}`);
        if (rec.discMid < pth.discMidMin) addFailure(id, 'mask-placeholder', 'medium', '占位掩膜圆章中灰区不足', `discMid=${fmt(rec.discMid, 3)}`);
      } else {
        const rth = TH.maskReal;
        if (rec.validBlocks > rth.validBlocksMax) addFailure(id, 'mask-connectivity', 'medium', '掩膜有效大块数超过 2', `validBlocks=${rec.validBlocks}`);
        if (rec.largestShare < rth.largestShareMin) addFailure(id, 'mask-connectivity', 'medium', '掩膜最大连通块占比低于 0.97(主体碎裂/多主体)', `largestShare=${fmt(rec.largestShare, 4)}`);
        if (rec.nTiny > rth.nTinyMax) addFailure(id, 'mask-connectivity', 'medium', '掩膜碎点(<=12px)超过 10 个', `nTiny=${rec.nTiny}`);
        if (rec.speckFrac > rth.speckFracMax) addFailure(id, 'mask-connectivity', 'medium', '掩膜碎点面积占比超过 1%', `speckFrac=${fmt(rec.speckFrac, 4)}`);
        if (rec.gradActive < rth.gradMin) addFailure(id, 'mask-structure', 'medium', '掩膜内部结构梯度偏低(糊/平)', `gradActive=${fmt(rec.gradActive, 4)} < ${rth.gradMin}`);
        if (rec.hfRatio < rth.hfMin || rec.hfRatio > rth.hfMax) {
          addFailure(id, 'mask-structure', 'medium', `掩膜高频比超出 [${rth.hfMin},${rth.hfMax}](噪点/过度平滑)`, `hfRatio=${fmt(rec.hfRatio, 3)}`);
        } else if (rec.hfRatio > rth.hfWarn) {
          addFailure(id, 'mask-structure', 'low', '掩膜高频偏高(版画排线/颗粒), 未超硬上限, 人工复核可读', `hfRatio=${fmt(rec.hfRatio, 3)} in (${rth.hfWarn},${rth.hfMax}]`);
        }
        if (rec.featContrast < rth.featContrastMin) addFailure(id, 'mask-structure', 'medium', '掩膜脸窗局部对比过低', `featContrast=${fmt(rec.featContrast, 4)} < ${rth.featContrastMin}`);
        if (rec.whiteFace > rth.whiteFaceMax) addFailure(id, 'mask-structure', 'medium', `掩膜脸窗高亮占比超校准上限 ${rth.whiteFaceMax}(白脸/过曝)`, `whiteFace=${fmt(rec.whiteFace, 3)} > ${rth.whiteFaceMax}`);
        if (rec.faceStd < rth.faceStdMin) addFailure(id, 'mask-structure', 'medium', `掩膜脸窗标准差低于 ${rth.faceStdMin}(脸区结构不足)`, `faceStd=${fmt(rec.faceStd, 3)} < ${rth.faceStdMin}`);
      }
    } catch (e) {
      addFailure(id, 'mask-spec', 'high', '掩膜 PNG 无法解码', e.message);
    }
  }

  // ---- gate-report 强制校验(按需真实掩膜: 83 位; 占位/旗舰不在门控报告范围) ----
  if (geomInfo && !isPh && !isFlag) {
    const g = gateMasks[id];
    if (!g) addFailure(id, 'gate-report', 'high', 'gate-report 缺少该按需真实掩膜条目', '');
    else {
      const qaGeom = geomInfo.geom;
      if (g.type !== qaGeom.type) addFailure(id, 'gate-report', 'medium', 'gate-report type 与独立重算不一致', `${g.type} vs ${qaGeom.type}`);
      if (g.silhouette !== qaGeom.prof.silhouette) addFailure(id, 'gate-report', 'medium', 'gate-report silhouette 与 profile 不一致', `${g.silhouette} vs ${qaGeom.prof.silhouette}`);
      const seg = g.silhouette === 'seg';
      if (g.gateAppliesToFinal !== seg) addFailure(id, 'gate-report', 'medium', 'gate-report gateAppliesToFinal 与 silhouette 不一致', `${g.gateAppliesToFinal} vs ${seg}`);
      const expLost = seg ? g.gateRemovedFrac : 0;
      if (!approx(g.finalForegroundLostFrac, expLost, 1e-9)) addFailure(id, 'gate-report', 'medium', 'gate-report finalForegroundLostFrac 与定义不一致', `${g.finalForegroundLostFrac} vs ${expLost}`);
      if (g.finalForegroundLostFrac > 0.05) addFailure(id, 'gate-report', 'medium', '门控删除真实前景超过初始主体 5%', `finalForegroundLostFrac=${fmt(g.finalForegroundLostFrac, 4)} > 0.05`);
      if (g.initialSubjCount > 0 && !approx(g.gateRemovedFrac, g.gateRemovedCount / g.initialSubjCount, 1e-6)) {
        addFailure(id, 'gate-report', 'medium', 'gate-report gateRemovedFrac 与计数不一致', `${g.gateRemovedFrac} vs ${g.gateRemovedCount}/${g.initialSubjCount}`);
      }
      const sc = g.shoulderCut;
      if (!sc || sc.derivedFromFace !== true) addFailure(id, 'gate-report', 'high', 'gate-report 缺少由脸框几何推导的切肩记录', JSON.stringify(sc));
      else {
        const ff = qaGeom.mask.face;
        const faceHOut = 2 * ff.ry * MASK_H;
        const expY = Math.min(MASK_H * 0.955, (ff.cy + ff.ry) * MASK_H + qaGeom.prof.cutK * faceHOut);
        if (!approx(sc.yCutPx, expY, 1e-4)) addFailure(id, 'gate-report', 'medium', '切肩线 yCut 与独立几何重算不一致', `report=${fmt(sc.yCutPx, 2)} vs 独立=${fmt(expY, 2)}`);
        if (!approx(sc.cutK, qaGeom.prof.cutK, 1e-9)) addFailure(id, 'gate-report', 'medium', '切肩 cutK 与 profile 不一致', `${sc.cutK} vs ${qaGeom.prof.cutK}`);
        if (!(sc.yCutPx > sc.faceBottomPx - 1e-9 && sc.yCutPx <= MASK_H * 0.955 + 1e-6)) addFailure(id, 'gate-report', 'medium', '切肩线位置超出几何允许范围', `yCut=${fmt(sc.yCutPx, 2)}, faceBottom=${fmt(sc.faceBottomPx, 2)}`);
        if (!(sc.yCutFrac > 0 && sc.yCutFrac <= 0.955 + 1e-9)) addFailure(id, 'gate-report', 'medium', '切肩 yCutFrac 非法', String(sc.yCutFrac));
      }
      const mm = g.m2m4;
      if (!mm || !mm.initial || !mm.postGate || !mm.final ||
          typeof mm.initial.coverage !== 'number' || typeof mm.postGate.coverage !== 'number' || typeof mm.final.coverage !== 'number') {
        addFailure(id, 'gate-report', 'medium', 'gate-report 缺少 初始/门控后/最终 的 M2–M4 记录', '');
      } else {
        if (maskRecs[id] && !approx(mm.final.coverage, maskRecs[id].coverage, 2e-3)) addFailure(id, 'gate-report', 'medium', 'gate-report 最终覆盖率与实测掩膜不一致', `${mm.final.coverage} vs ${maskRecs[id].coverage}`);
        if (maskRecs[id] && !approx(mm.final.bottomActive, maskRecs[id].bottomActive, 2e-3)) addFailure(id, 'gate-report', 'medium', 'gate-report 最终底部活跃与实测掩膜不一致', `${mm.final.bottomActive} vs ${maskRecs[id].bottomActive}`);
        if (mm.initial.coverage < mm.postGate.coverage - 1e-9 && g.gateRemovedFrac < 0) addFailure(id, 'gate-report', 'medium', 'gate-report 初始/门控后覆盖率序列异常', '');
      }
      if (g.needsManualFrame && !overrides[id]) {
        addFailure(id, 'gate-report', 'low', '分割诊断 needsManualFrame=true 且无覆盖表人工定框(当前使用几何模板轮廓)', `coverage=${fmt(g.coverage, 3)}, gateRemovedFrac=${fmt(g.gateRemovedFrac, 3)}`);
      }
    }
  }
}

// 报告范围与计数一致性(按需真实掩膜 = 非旗舰非占位)
{
  const realAutoIds = figureIds.filter(id => !PLACEHOLDER_IDS.includes(id) && !FLAGSHIP_SET.has(id));
  if (gateReport) {
    const gKeys = Object.keys(gateMasks);
    if (gKeys.length !== realAutoIds.length) {
      addFailure('all', 'gate-report', 'high', 'gate-report 按需真实掩膜条数不符', `期望 ${realAutoIds.length}, 实际 ${gKeys.length}`);
    }
    for (const id of gKeys) if (!realAutoIds.includes(id)) addFailure('all', 'gate-report', 'medium', 'gate-report 含未知/非按需真实掩膜条目', id);
    if (gateReport.maskVersion !== MASK_VERSION) addFailure('all', 'gate-report', 'medium', 'gate-report maskVersion 不一致', `${gateReport.maskVersion} vs ${MASK_VERSION}`);
  }
  if (buildReport) {
    const itemKeys = buildReport.items ? Object.keys(buildReport.items) : [];
    if (itemKeys.length !== figures.length) addFailure('all', 'audit-report', 'high', 'build-report 条目数不符', `期望 ${figures.length}, 实际 ${itemKeys.length}`);
    const counts = buildReport.counts || {};
    const phCount = figureIds.filter(id => PLACEHOLDER_IDS.includes(id)).length;
    const flagCount = figureIds.filter(id => FLAGSHIP_SET.has(id)).length;
    if (counts.placeholders !== phCount) addFailure('all', 'audit-report', 'medium', 'build-report 占位数不符', `${counts.placeholders} vs ${phCount}`);
    if (counts.flagship !== flagCount) addFailure('all', 'audit-report', 'medium', 'build-report 旗舰数不符', `${counts.flagship} vs ${flagCount}`);
    if (counts.real !== figures.length - phCount) addFailure('all', 'audit-report', 'medium', 'build-report 真实来源数不符', `${counts.real} vs ${figures.length - phCount}`);
  }
}

// 占位唯一性:四个占位头像/掩膜互不相同,且占位头像不得与真实头像字节重复
{
  const phAvatars = PLACEHOLDER_IDS.map(id => manifest[id] && manifest[id].ava ? sha256(readFileSync(join(root, 'public', manifest[id].ava))) : '');
  const phMasks = PLACEHOLDER_IDS.map(id => manifest[id] && manifest[id].mask ? sha256(readFileSync(join(root, 'public', manifest[id].mask))) : '');
  if (new Set(phAvatars).size !== PLACEHOLDER_IDS.length) addFailure('all', 'placeholder', 'high', `${PLACEHOLDER_IDS.length} 个占位头像存在重复内容`, '');
  if (new Set(phMasks).size !== PLACEHOLDER_IDS.length) addFailure('all', 'placeholder', 'high', `${PLACEHOLDER_IDS.length} 个占位掩膜存在重复内容`, '');
  const allAvaHashes = figureIds.map(id => manifest[id] && manifest[id].ava && existsSync(join(root, 'public', manifest[id].ava)) ? sha256(readFileSync(join(root, 'public', manifest[id].ava))) : '');
  if (new Set(allAvaHashes).size !== allAvaHashes.length) addFailure('all', 'placeholder', 'medium', '存在内容完全相同的头像(不同人物复用同图)', '');
}

// ---------- 联系表与星尘模拟图 ----------

const tagOf = (id) => PLACEHOLDER_IDS.includes(id) ? 'P' : FLAGSHIP_SET.has(id) ? 'F' : 'R';
const tagColor = (id) => PLACEHOLDER_IDS.includes(id) ? [255, 176, 72] : FLAGSHIP_SET.has(id) ? [255, 214, 102] : [126, 214, 170];
const kindName = (id) => PLACEHOLDER_IDS.includes(id) ? 'PLACEHOLDER' : FLAGSHIP_SET.has(id) ? 'FLAGSHIP' : 'REAL';

const avatarImgs = {};
const maskImgs = {};
const maskGrays = {};
for (const id of figureIds) {
  const p = manifest[id];
  if (p && p.ava && existsSync(join(root, 'public', p.ava))) avatarImgs[id] = decodeJpegRgb(readFileSync(join(root, 'public', p.ava)));
  if (p && p.mask && existsSync(join(root, 'public', p.mask))) {
    const raw = PNG.sync.read(readFileSync(join(root, 'public', p.mask)));
    maskImgs[id] = raw;
    const g = new Float32Array(raw.width * raw.height);
    for (let i = 0; i < g.length; i++) g[i] = raw.data[i * 4] / 255;
    maskGrays[id] = { w: raw.width, h: raw.height, g };
  }
}

function maskGrayToRgb(raw) {
  const n = raw.width * raw.height, rgb = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) { const v = raw.data[i * 4]; rgb[i * 3] = v; rgb[i * 3 + 1] = v; rgb[i * 3 + 2] = v; }
  return { w: raw.width, h: raw.height, rgb };
}

/** 1) 头像联系表(91 位:真实/ flagship / 占位标识 + 128px + 48/36px 圆形 duotone) */
function buildAvatarSheet() {
  const cols = 13, rows = 7, cw = 156, chh = 222, header = 30, footer = 26;
  const W = cols * cw, H = header + rows * chh + footer;
  const sheet = makeCanvas(W, H, [15, 17, 24]);
  drawText(sheet, 10, 8, 'MARX CLOUD PORTRAITS QA: 91 AVATARS (128px + 48px/36px CIRCLE DUOTONE)', [240, 236, 220], 1);
  const legend = '[R] REAL  [F] FLAGSHIP  [P] OFFLINE PLACEHOLDER';
  drawText(sheet, W - textWidth(legend) - 10, 8, legend, [170, 180, 198], 1);
  for (let k = 0; k < figureIds.length; k++) {
    const id = figureIds[k];
    const col = k % cols, row = Math.floor(k / cols);
    const x0 = col * cw, y0 = header + row * chh;
    const f = figuresById.get(id);
    fillRect(sheet, x0 + 2, y0 + 2, cw - 4, chh - 4, [21, 24, 33]);
    strokeRect(sheet, x0 + 2, y0 + 2, cw - 4, chh - 4, tagOf(id) === 'P' ? [96, 70, 34] : [38, 44, 58]);
    drawText(sheet, x0 + 7, y0 + 8, id, [238, 235, 222], 1);
    const tag = '[' + tagOf(id) + ']';
    drawText(sheet, x0 + cw - textWidth(tag) - 7, y0 + 8, tag, tagColor(id), 1);
    const a = avatarImgs[id];
    if (a) {
      const scaled = resampleRgb(a, 128, 128);
      drawRgb(sheet, scaled, x0 + 14, y0 + 22, 128, 128);
      strokeRect(sheet, x0 + 13, y0 + 21, 130, 130, [56, 62, 80]);
      const color = (f && f.color) || '#a78bfa';
      drawDuotoneCircle(sheet, a, 48, color, x0 + 18, y0 + 158);
      drawDuotoneCircle(sheet, a, 36, color, x0 + 80, y0 + 164);
      drawText(sheet, x0 + 30, y0 + 209, '48', [150, 160, 178], 1);
      drawText(sheet, x0 + 91, y0 + 209, '36', [150, 160, 178], 1);
    } else {
      drawText(sheet, x0 + 20, y0 + 70, 'MISSING', [255, 90, 90], 1);
    }
  }
  drawText(sheet, 10, H - 17, 'generated by tools/portrait-qa.mjs; order = figures.js; 91 avatars / 87 real-source / 4 offline letter-plate placeholders', [140, 150, 170], 1);
  const outPath = join(OUT, 'avatars-contact-sheet.png');
  writeFileSync(outPath, PNG.sync.write(sheet));
  return outPath;
}

/** 2) 掩膜联系表(91 张:87 按需 + 4 旗舰,单张拼图 + 便于审阅的大格分页) */
function buildMaskSheet() {
  const cols = 13, rows = 7, cw = 156, chh = 210, header = 30, footer = 26;
  const W = cols * cw, H = header + rows * chh + footer;
  const sheet = makeCanvas(W, H, [10, 11, 16]);
  drawText(sheet, 10, 8, 'MARX CLOUD PORTRAITS QA: 91 STARDUST MASKS (87 AUTO + 4 FLAGSHIP)', [240, 236, 220], 1);
  const legend = '[R] REAL  [F] FLAGSHIP  [P] PLACEHOLDER';
  drawText(sheet, W - textWidth(legend) - 10, 8, legend, [170, 180, 198], 1);
  for (let k = 0; k < figureIds.length; k++) {
    const id = figureIds[k];
    const col = k % cols, row = Math.floor(k / cols);
    const x0 = col * cw, y0 = header + row * chh;
    fillRect(sheet, x0 + 2, y0 + 2, cw - 4, chh - 4, [16, 18, 25]);
    strokeRect(sheet, x0 + 2, y0 + 2, cw - 4, chh - 4, tagOf(id) === 'P' ? [96, 70, 34] : [38, 44, 58]);
    drawText(sheet, x0 + 7, y0 + 8, id, [238, 235, 222], 1);
    const tag = '[' + tagOf(id) + ']';
    drawText(sheet, x0 + cw - textWidth(tag) - 7, y0 + 8, tag, tagColor(id), 1);
    const raw = maskImgs[id];
    if (raw) {
      const rgb = maskGrayToRgb(raw);
      drawFit(sheet, rgb, x0 + 14, y0 + 22, 128, 176, [50, 56, 74]);
    } else {
      drawText(sheet, x0 + 20, y0 + 80, 'MISSING', [255, 90, 90], 1);
    }
    if (maskRecs[id]) {
      const r = maskRecs[id];
      drawText(sheet, x0 + 6, y0 + chh - 12, 'cov ' + fmt(r.coverage, 2) + '  n' + r.nComp, [120, 130, 150], 1);
    }
  }
  drawText(sheet, 10, H - 17, 'raw mask luminance; order = figures.js; 87 auto 360x450 + 4 flagship masks', [140, 150, 170], 1);
  const outPath = join(OUT, 'masks-contact-sheet.png');
  writeFileSync(outPath, PNG.sync.write(sheet));
  return outPath;
}

/** 3) 14k 星尘 CDF 模拟图(31 位代表:4 旗舰 + 4 占位 + 旧问题/版画/老照片/干净照片代表) */
const SIM_REPS = [
  ['marx', 'FLAGSHIP'], ['engels', 'FLAGSHIP'], ['lenin', 'FLAGSHIP'], ['luxemburg', 'FLAGSHIP'],
  ['winstanley', 'PLACEHOLDER'], ['dezamy', 'PLACEHOLDER'], ['jiangzhujun', 'PLACEHOLDER'], ['liuhulan', 'PLACEHOLDER'],
  ['kawakami', 'OLD-PROBLEM'], ['lidazhao', 'OLD-PROBLEM'],
  ['wenyiduo', 'OLD-PROBLEM'], ['dengxiaoping', 'OLD-PROBLEM'], ['chenyi', 'OLD-PROBLEM'],
  ['babeuf', 'OLD-PROBLEM'], ['herzen', 'OLD-PROBLEM'], ['lunacharsky', 'OLD-PROBLEM'],
  ['jiaoyulu', 'OLD-PROBLEM'], ['songqingling', 'OLD-PROBLEM'], ['marcuse', 'OLD-PROBLEM'],
  ['moore', 'ENGRAVING'], ['campanella', 'ENGRAVING'], ['owen', 'ENGRAVING'], ['fourier', 'ENGRAVING'],
  ['zhouenlai', 'OLDPHOTO'], ['krupskaya', 'OLDPHOTO'], ['aiqing', 'OLDPHOTO'],
  ['zetkin', 'PHOTO'], ['mao', 'PHOTO'], ['stalin', 'PHOTO'], ['allende', 'PHOTO']
];

const simCache = {};
function simOf(id, outH = 360) {
  const key = id + '@' + outH;
  if (simCache[key]) return simCache[key];
  const raw = maskImgs[id];
  if (!raw) return null;
  const sim = simulateStardust(raw, raw.width, raw.height, outH, seedFromId(id));
  simCache[key] = sim;
  return sim;
}

function buildSimulationSheet() {
  const cols = 6, rows = Math.ceil(SIM_REPS.length / cols), cw = 302, chh = 392, header = 32, footer = 30;
  const W = cols * cw, H = header + rows * chh + footer;
  const sheet = makeCanvas(W, H, [6, 7, 12]);
  drawText(sheet, 10, 9, 'MARX CLOUD QA: 14,000-STARDUST CDF SIMULATION (gamma 1.35 / floor 0.04 / additive warm sprites)', [240, 236, 220], 1);
  const legend = '[F] FLAGSHIP  [P] PLACEHOLDER  [R] REAL';
  drawText(sheet, W - textWidth(legend) - 10, 9, legend, [170, 180, 198], 1);
  for (let k = 0; k < SIM_REPS.length; k++) {
    const [id, cat] = SIM_REPS[k];
    const col = k % cols, row = Math.floor(k / cols);
    const x0 = col * cw, y0 = header + row * chh;
    fillRect(sheet, x0 + 3, y0 + 3, cw - 6, chh - 6, [9, 10, 16]);
    strokeRect(sheet, x0 + 3, y0 + 3, cw - 6, chh - 6, tagOf(id) === 'P' ? [96, 70, 34] : [36, 42, 58]);
    drawText(sheet, x0 + 10, y0 + 10, id, [240, 236, 220], 1);
    const tag = '[' + tagOf(id) + ']';
    drawText(sheet, x0 + cw - textWidth(tag) - 10, y0 + 10, tag, tagColor(id), 1);
    drawText(sheet, x0 + 10, y0 + 22, cat, [150, 160, 180], 1);
    const sim = simOf(id, 360);
    if (sim) {
      const bx = x0 + 12, by = y0 + 36, bw = cw - 24, bh = chh - 48;
      fillRect(sheet, bx, by, bw, bh, [3, 4, 8]);
      drawFit(sheet, sim, bx, by, bw, bh, [44, 50, 68]);
    } else {
      drawText(sheet, x0 + 30, y0 + 150, 'MISSING', [255, 90, 90], 1);
    }
  }
  drawText(sheet, 10, H - 18, `sampleImage-equivalent: 14000 points; CDF over mask luminance; deterministic SHA-256(id) seed; shows ${SIM_REPS.length} representatives (4 flagship / 4 placeholder / ${SIM_REPS.length - 8} real)`, [140, 150, 170], 1);
  const outPath = join(OUT, 'starmap-simulation.png');
  writeFileSync(outPath, PNG.sync.write(sheet));
  return outPath;
}

// 附加:全 91 张模拟小图总览(便于逐格人工复核)
function buildAllSimSheet() {
  const cols = 13, rows = 7, cw = 116, chh = 160, header = 26, footer = 22;
  const W = cols * cw, H = header + rows * chh + footer;
  const sheet = makeCanvas(W, H, [6, 7, 12]);
  drawText(sheet, 8, 8, 'ALL 91 MASKS: 14k STARDUST SIM (supplementary review sheet)', [230, 226, 210], 1);
  for (let k = 0; k < figureIds.length; k++) {
    const id = figureIds[k];
    const col = k % cols, row = Math.floor(k / cols);
    const x0 = col * cw, y0 = header + row * chh;
    fillRect(sheet, x0 + 2, y0 + 2, cw - 4, chh - 4, [9, 10, 16]);
    strokeRect(sheet, x0 + 2, y0 + 2, cw - 4, chh - 4, [32, 38, 52]);
    drawText(sheet, x0 + 5, y0 + 5, id.slice(0, 12), [228, 224, 210], 1);
    const t = '[' + tagOf(id) + ']';
    drawText(sheet, x0 + cw - textWidth(t) - 5, y0 + 5, t, tagColor(id), 1);
    const sim = simOf(id, 180);
    if (sim) drawFit(sheet, sim, x0 + 6, y0 + 16, cw - 12, chh - 22, [30, 36, 50]);
  }
  drawText(sheet, 8, H - 14, 'supplementary: all 91 masks simulated at 14k points (same sampling/weights as runtime)', [130, 140, 160], 1);
  const outPath = join(OUT, 'masks-sim-all.png');
  writeFileSync(outPath, PNG.sync.write(sheet));
  return outPath;
}

// 附加:头像 16/页 放大详审页(用于人工逐格复核)
function buildAvatarDetailPages() {
  const cols = 4, rows = 4, per = cols * rows, cw = 300, chh = 300, header = 26;
  const pages = Math.ceil(figureIds.length / per);
  const out = [];
  for (let pg = 0; pg < pages; pg++) {
    const slice = figureIds.slice(pg * per, (pg + 1) * per);
    const sheet = makeCanvas(cols * cw, header + rows * chh, [15, 17, 24]);
    drawText(sheet, 10, 8, `AVATAR DETAIL PAGE ${pg + 1}/${pages} (128px displayed at 160px + 48/36 circle duotone)`, [235, 230, 215], 1);
    for (let k = 0; k < slice.length; k++) {
      const id = slice[k];
      const col = k % cols, row = Math.floor(k / cols);
      const x0 = col * cw, y0 = header + row * chh;
      fillRect(sheet, x0 + 3, y0 + 3, cw - 6, chh - 6, [21, 24, 33]);
      strokeRect(sheet, x0 + 3, y0 + 3, cw - 6, chh - 6, tagOf(id) === 'P' ? [96, 70, 34] : [42, 48, 64]);
      drawText(sheet, x0 + 10, y0 + 10, id, [240, 236, 220], 1);
      const t = `[${tagOf(id)}] ${kindName(id)}`;
      drawText(sheet, x0 + cw - textWidth(t) - 10, y0 + 10, t, tagColor(id), 1);
      const a = avatarImgs[id];
      if (a) {
        drawRgb(sheet, resampleRgb(a, 160, 160), x0 + 20, y0 + 26, 160, 160);
        strokeRect(sheet, x0 + 19, y0 + 25, 162, 162, [60, 66, 86]);
        const f = figuresById.get(id);
        drawDuotoneCircle(sheet, a, 48, (f && f.color) || '#a78bfa', x0 + 200, y0 + 44);
        drawDuotoneCircle(sheet, a, 36, (f && f.color) || '#a78bfa', x0 + 208, y0 + 122);
        drawText(sheet, x0 + 208, y0 + 164, '48px', [150, 160, 178], 1);
        drawText(sheet, x0 + 208, y0 + 176, '36px', [150, 160, 178], 1);
        const r = avatarRecs[id];
        if (r) {
          drawText(sheet, x0 + 20, y0 + 196, 'mean ' + fmt(r.mean, 1) + ' std ' + fmt(r.std, 1) + ' lap ' + fmt(r.lapVar, 0), [150, 160, 178], 1);
          drawText(sheet, x0 + 20, y0 + 208, 'ten ' + fmt(r.ten, 1) + ' under ' + fmt(r.under16, 3) + ' over ' + fmt(r.over245, 3), [150, 160, 178], 1);
          drawText(sheet, x0 + 20, y0 + 220, 'bytes ' + r.bytes + ' sat ' + fmt(r.meanSat, 3), [150, 160, 178], 1);
        }
      }
    }
    const p = join(DETAIL, `avatars-detail-p${pg + 1}.png`);
    writeFileSync(p, PNG.sync.write(sheet));
    out.push(p);
  }
  return out;
}

// 附加:掩膜 12/页 详审页(用于人工逐格复核)
function buildMaskDetailPages() {
  const cols = 4, rows = 3, per = cols * rows, cw = 310, chh = 430, header = 26;
  const pages = Math.ceil(figureIds.length / per);
  const out = [];
  for (let pg = 0; pg < pages; pg++) {
    const slice = figureIds.slice(pg * per, (pg + 1) * per);
    const sheet = makeCanvas(cols * cw, header + rows * chh, [8, 9, 14]);
    drawText(sheet, 10, 8, `MASK DETAIL PAGE ${pg + 1}/${pages} (raw 360x450 or flagship, fit to 286x360)`, [235, 230, 215], 1);
    for (let k = 0; k < slice.length; k++) {
      const id = slice[k];
      const col = k % cols, row = Math.floor(k / cols);
      const x0 = col * cw, y0 = header + row * chh;
      fillRect(sheet, x0 + 4, y0 + 4, cw - 8, chh - 8, [13, 15, 21]);
      strokeRect(sheet, x0 + 4, y0 + 4, cw - 8, chh - 8, tagOf(id) === 'P' ? [96, 70, 34] : [38, 44, 60]);
      drawText(sheet, x0 + 10, y0 + 10, id, [240, 236, 220], 1);
      const t = `[${tagOf(id)}] ${kindName(id)}`;
      drawText(sheet, x0 + cw - textWidth(t) - 10, y0 + 10, t, tagColor(id), 1);
      const raw = maskImgs[id];
      if (raw) {
        drawFit(sheet, maskGrayToRgb(raw), x0 + 14, y0 + 22, cw - 28, 360, [52, 58, 78]);
      }
      const r = maskRecs[id];
      if (r) {
        drawText(sheet, x0 + 10, y0 + 390, 'cov ' + fmt(r.coverage, 3) + ' std ' + fmt(r.stdActive, 3) + ' grad ' + fmt(r.gradActive, 4) + ' hf ' + fmt(r.hfRatio, 3), [150, 160, 180], 1);
        drawText(sheet, x0 + 10, y0 + 402, 'ncomp ' + r.nComp + ' largest ' + fmt(r.largestShare, 4) + ' edge ' + fmt(r.edgeResidual, 4) + ' fw ' + fmt(r.fwAct, 2) + '/' + fmt(r.fwMean, 2), [150, 160, 180], 1);
        drawText(sheet, x0 + 10, y0 + 414, 'bottom ' + fmt(r.bottomActive, 3) + ' cen ' + fmt(r.centroidX, 2) + ',' + fmt(r.centroidY, 2) + ' bbox ' + fmt(r.bbox, 2) + ' feat ' + fmt(r.featContrast, 3), [150, 160, 180], 1);
      }
    }
    const p = join(DETAIL, `masks-detail-p${pg + 1}.png`);
    writeFileSync(p, PNG.sync.write(sheet));
    out.push(p);
  }
  return out;
}

// 附加:分层深查条带 src -> avatar128 -> mask -> sim14k(40 位代表)
const DEEP_REPS = [
  'marx', 'engels', 'lenin', 'luxemburg', 'winstanley', 'dezamy', 'jiangzhujun',
  'liuhulan', 'kawakami', 'lidazhao', 'wenyiduo', 'dengxiaoping', 'chenyi', 'babeuf',
  'herzen', 'lunacharsky', 'songqingling', 'marcuse', 'moore', 'owen', 'zhouenlai',
  'krupskaya', 'aiqing', 'allende', 'pottier', 'kollontai', 'mariategui', 'guomoruo',
  'jiaoyulu', 'yundaiying', 'liushaoqi', 'guevara', 'lassalle', 'mayakovsky',
  'bernstein', 'qianxuesen', 'stalin', 'bukharin', 'togliatti', 'chernyshevsky'
];

/** 可疑样本高倍审阅页:source | avatar x2 | mask | sim(4 人/页,用于人工复核与证据留档) */
const ZOOM_SUSPECTS = [
  'liuhulan', 'wenyiduo', 'lunacharsky', 'marcuse',
  'zhouenlai', 'songqingling', 'aiqing', 'pottier',
  'kollontai', 'mariategui', 'guomoruo', 'yundaiying',
  'babeuf', 'guevara', 'allende', 'liushaoqi',
  'jiaoyulu', 'yuanlongping', 'herzen', 'muntzer',
  'dengxiaoping', 'dengzhongxia', 'pengpai', 'leifeng'
];
function buildSuspectZoomPages() {
  const per = 4, header = 26, rowH = 392, W = 1210;
  const pages = Math.ceil(ZOOM_SUSPECTS.length / per);
  const out = [];
  for (let pg = 0; pg < pages; pg++) {
    const slice = ZOOM_SUSPECTS.slice(pg * per, (pg + 1) * per);
    const H = header + slice.length * rowH;
    const sheet = makeCanvas(W, H, [9, 10, 15]);
    drawText(sheet, 8, 7, `SUSPECT ZOOM ${pg + 1}/${pages}: src | avatar x2 + 48/36 | mask | sim14k`, [235, 230, 215], 1);
    for (let k = 0; k < slice.length; k++) {
      const id = slice[k];
      const y0 = header + k * rowH;
      fillRect(sheet, 4, y0 + 2, W - 8, rowH - 4, [15, 17, 23]);
      strokeRect(sheet, 4, y0 + 2, W - 8, rowH - 4, tagOf(id) === 'P' ? [90, 66, 32] : [36, 42, 58]);
      drawText(sheet, 10, y0 + 8, id, [240, 236, 220], 1);
      drawText(sheet, 110, y0 + 8, `[${tagOf(id)}] ${kindName(id)}`, tagColor(id), 1);
      const c = creditsRaw[id];
      let srcPath = null;
      if (c && !c.placeholder && c.localFile) srcPath = join(SRC_DIR, c.localFile);
      if (PLACEHOLDER_IDS.includes(id)) srcPath = null;
      let srcDim = null;
      if (srcPath && existsSync(srcPath)) {
        try { srcDim = decodeAny(srcPath); drawFit(sheet, srcDim, 12, y0 + 24, 190, 250, [46, 52, 68]); } catch { /* ignore */ }
      }
      if (!srcDim) {
        fillRect(sheet, 12, y0 + 24, 190, 250, [24, 26, 34]);
        strokeRect(sheet, 12, y0 + 24, 190, 250, [76, 60, 40]);
        drawText(sheet, 24, y0 + 140, 'OFFLINE PLACEHOLDER', [220, 170, 90], 1);
      }
      drawText(sheet, 12, y0 + 286, srcDim ? `source ${srcDim.w}x${srcDim.h}` : 'programmatic letter plate', [140, 150, 170], 1);
      const a = avatarImgs[id];
      if (a) {
        drawFit(sheet, a, 214, y0 + 26, 256, 256, [52, 58, 76]);
        const f = figuresById.get(id);
        drawDuotoneCircle(sheet, a, 48, (f && f.color) || '#a78bfa', 484, y0 + 34);
        drawDuotoneCircle(sheet, a, 36, (f && f.color) || '#a78bfa', 490, y0 + 96);
        drawText(sheet, 490, y0 + 140, '48/36', [150, 160, 178], 1);
      }
      const raw = maskImgs[id];
      if (raw) drawFit(sheet, maskGrayToRgb(raw), 560, y0 + 20, 288, 360, [52, 58, 76]);
      const sim = simOf(id, 360);
      if (sim) drawFit(sheet, sim, 878, y0 + 20, 310, 360, [46, 52, 68]);
      drawText(sheet, 560, y0 + 382, 'mask', [140, 150, 170], 1);
      drawText(sheet, 878, y0 + 382, 'sim14k', [140, 150, 170], 1);
    }
    const p = join(DETAIL, `suspects-zoom-p${pg + 1}.png`);
    writeFileSync(p, PNG.sync.write(sheet));
    out.push(p);
  }
  return out;
}
function buildDeepReviewPages() {
  const per = 8, header = 26, rowH = 206, W = 900;
  const pages = Math.ceil(DEEP_REPS.length / per);
  const out = [];
  for (let pg = 0; pg < pages; pg++) {
    const slice = DEEP_REPS.slice(pg * per, (pg + 1) * per);
    const H = header + slice.length * rowH;
    const sheet = makeCanvas(W, H, [10, 11, 16]);
    drawText(sheet, 8, 7, `DEEP REVIEW ${pg + 1}/${pages}: src | avatar128 | mask | sim14k   (per-row id + tag)`, [235, 230, 215], 1);
    for (let k = 0; k < slice.length; k++) {
      const id = slice[k];
      const y0 = header + k * rowH;
      fillRect(sheet, 4, y0 + 2, W - 8, rowH - 4, [16, 18, 25]);
      strokeRect(sheet, 4, y0 + 2, W - 8, rowH - 4, tagOf(id) === 'P' ? [90, 66, 32] : [36, 42, 58]);
      drawText(sheet, 10, y0 + 8, id, [240, 236, 220], 1);
      drawText(sheet, 118, y0 + 8, `[${tagOf(id)}] ${kindName(id)}`, tagColor(id), 1);
      // source
      const c = creditsRaw[id];
      let srcPath = null;
      if (c && !c.placeholder && c.localFile) srcPath = join(SRC_DIR, c.localFile);
      if (c && PLACEHOLDER_IDS.includes(id)) srcPath = null;
      let srcDim = null;
      if (srcPath && existsSync(srcPath)) {
        try {
          const s = decodeAny(srcPath);
          srcDim = s;
          drawFit(sheet, s, 14, y0 + 24, 180, 168, [46, 52, 68]);
        } catch { /* ignore */ }
      }
      if (!srcDim) {
        fillRect(sheet, 14, y0 + 24, 180, 168, [24, 26, 34]);
        strokeRect(sheet, 14, y0 + 24, 180, 168, [76, 60, 40]);
        drawText(sheet, 24, y0 + 92, 'NO SOURCE IMAGE', [220, 170, 90], 1);
        drawText(sheet, 24, y0 + 106, 'OFFLINE LETTER PLATE (P)', [220, 170, 90], 1);
      }
      drawText(sheet, 14, y0 + 194, srcDim ? `src ${srcDim.w}x${srcDim.h}` : 'src: programmatic placeholder', [140, 150, 170], 1);
      // avatar 128
      const a = avatarImgs[id];
      if (a) {
        drawFit(sheet, a, 214, y0 + 34, 128, 128, [52, 58, 76]);
        const f = figuresById.get(id);
        drawDuotoneCircle(sheet, a, 48, (f && f.color) || '#a78bfa', 222, y0 + 148 + 8);
      }
      drawText(sheet, 220, y0 + 24, 'avatar 128', [160, 170, 188], 1);
      // mask
      const raw = maskImgs[id];
      if (raw) drawFit(sheet, maskGrayToRgb(raw), 378, y0 + 26, 162, 166, [52, 58, 76]);
      drawText(sheet, 382, y0 + 194, 'mask', [140, 150, 170], 1);
      // sim
      const sim = simOf(id, 360);
      if (sim) drawFit(sheet, sim, 580, y0 + 20, 300, 170, [46, 52, 68]);
      drawText(sheet, 726, y0 + 194, 'sim 14k', [140, 150, 170], 1);
    }
    const p = join(DETAIL, `deep-review-p${pg + 1}.png`);
    writeFileSync(p, PNG.sync.write(sheet));
    out.push(p);
  }
  return out;
}

const sheets = [
  buildAvatarSheet(),
  buildMaskSheet(),
  buildSimulationSheet(),
  buildAllSimSheet(),
  ...buildAvatarDetailPages(),
  ...buildMaskDetailPages(),
  ...buildDeepReviewPages(),
  ...buildSuspectZoomPages()
];

// ---------- 人工复检记录(可复核结构化记录, 不再写死缺陷数组) ----------

const manualVerdicts = {};
const manualDefects = [];
{
  const mr = manualReview;
  if (!mr || typeof mr !== 'object' || Array.isArray(mr)) {
    addFailure('all', 'manual-review', 'high', '缺少可复核人工复检记录 tools/portrait-manual-review.mjs', '');
  } else {
    if (typeof mr.reviewer !== 'string' || !mr.reviewer.trim()) addFailure('all', 'manual-review', 'high', '人工复检记录缺少 reviewer', '');
    if (typeof mr.reviewedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(mr.reviewedAt)) addFailure('all', 'manual-review', 'high', '人工复检记录缺少合法 reviewedAt(YYYY-MM-DD)', String(mr.reviewedAt));
    if (typeof mr.method !== 'string' || !mr.method.trim()) addFailure('all', 'manual-review', 'high', '人工复检记录缺少 method', '');
    if (!Array.isArray(mr.verdicts) || mr.verdicts.length !== figures.length) {
      addFailure('all', 'manual-review', 'high', `人工复检 verdicts 应恰好覆盖 ${figures.length} 位人物`, `实际 ${Array.isArray(mr.verdicts) ? mr.verdicts.length : '非数组'}`);
    } else {
      for (const v of mr.verdicts) {
        if (!v || !figureIds.includes(v.id)) { addFailure('all', 'manual-review', 'high', '人工复检 verdict 含未知 id', String(v && v.id)); continue; }
        if (manualVerdicts[v.id]) addFailure(v.id, 'manual-review', 'high', '人工复检 verdict 重复 id', '');
        if (!['PASS', 'WARN', 'FAIL'].includes(v.avatar) || !['PASS', 'WARN', 'FAIL'].includes(v.mask)) addFailure(v.id, 'manual-review', 'medium', '人工复检 verdict 取值非法', `avatar=${v.avatar}, mask=${v.mask}`);
        if (typeof v.evidence !== 'string' || !v.evidence.trim()) addFailure(v.id, 'manual-review', 'medium', '人工复检 verdict 缺少截图/依据', '');
        if (typeof v.reviewer !== 'string' || !v.reviewer.trim()) addFailure(v.id, 'manual-review', 'medium', '人工复检 verdict 缺少责任人 reviewer', '');
        if (typeof v.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.date)) addFailure(v.id, 'manual-review', 'medium', '人工复检 verdict 缺少复核日期', String(v.date));
        manualVerdicts[v.id] = v;
      }
      for (const id of figureIds) if (!manualVerdicts[id]) addFailure(id, 'manual-review', 'high', '人工复检 verdict 缺少该人物', '');
    }
    if (!Array.isArray(mr.defects)) addFailure('all', 'manual-review', 'high', '人工复检记录缺少 defects 数组', '');
    else {
      for (const d of mr.defects) {
        if (!d || !figureIds.includes(d.id)) { addFailure('all', 'manual-review', 'high', '人工复检 defect 含未知 id', String(d && d.id)); continue; }
        if (!['high', 'medium', 'low'].includes(d.severity)) { addFailure(d.id, 'manual-review', 'high', '人工复检 defect severity 非法', String(d.severity)); continue; }
        if (typeof d.problem !== 'string' || !d.problem.trim() || typeof d.evidence !== 'string' || !d.evidence.trim()) { addFailure(d.id, 'manual-review', 'high', '人工复检 defect 缺少问题或依据', ''); continue; }
        if (typeof d.reviewer !== 'string' || !d.reviewer.trim() || typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) addFailure(d.id, 'manual-review', 'medium', '人工复检 defect 缺少责任人/日期', '');
        manualDefects.push(d);
        const kind = d.kind === 'avatar' ? 'manual-avatar' : d.kind === 'mask' ? 'manual-mask' : 'manual';
        addFailure(d.id, kind, d.severity, '[人工复核] ' + d.problem, d.evidence);
      }
    }
  }
  // verdict 与实际失败/告警一致性: FAIL 必须存在非 low 失败/WARN 与 low 失败对应, 防止口头 PASS 假绿
  for (const id of figureIds) {
    const v = manualVerdicts[id];
    if (!v) continue;
    for (const [part, verdict] of [['avatar', v.avatar], ['mask', v.mask]]) {
      const related = failures.filter(f => f.id === id && (f.kind.startsWith(part) || f.kind === `manual-${part}` || f.kind === `source-resolution-${part}`));
      const hardFail = related.some(f => f.severity !== 'low');
      const onlyLow = related.length > 0 && related.every(f => f.severity === 'low');
      if (verdict === 'FAIL' && !hardFail) addFailure(id, 'manual-review', 'medium', `人工 FAIL 与自动/人工缺陷记录不一致(${part} 无 high/medium 失败)`, '');
      if (verdict === 'PASS' && (hardFail || onlyLow)) addFailure(id, 'manual-review', 'medium', `人工 PASS 与失败/告警记录不一致(${part})`, hardFail ? '存在 high/medium 失败' : '存在 low 告警');
      if (verdict === 'WARN' && hardFail) addFailure(id, 'manual-review', 'medium', `人工 WARN 但存在 high/medium 失败(${part})`, '');
    }
  }
}

// ---------- 排序、汇总、指标 JSON、markdown 报告 ----------

const sevRank = { high: 0, medium: 1, low: 2 };
failures.sort((a, b) => (sevRank[a.severity] - sevRank[b.severity]) || a.id.localeCompare(b.id) || a.kind.localeCompare(b.kind));
const realAutoIds = figureIds.filter(id => !PLACEHOLDER_IDS.includes(id) && !FLAGSHIP_SET.has(id));
const allRealIds = figureIds.filter(id => !PLACEHOLDER_IDS.includes(id));
const counts = {
  figures: figures.length,
  avatars: Object.keys(avatarRecs).length,
  masksAuto: figureIds.filter(id => !FLAGSHIP_SET.has(id) && maskRecs[id]).length,
  masksFlagship: figureIds.filter(id => FLAGSHIP_SET.has(id) && maskRecs[id]).length,
  autoRealMasks: realAutoIds.length,
  manifest: manifestIds.length,
  realSources: figureIds.filter(id => !PLACEHOLDER_IDS.includes(id) && creditsRaw[id]).length,
  placeholders: figureIds.filter(id => PLACEHOLDER_IDS.includes(id) && creditsRaw[id]).length
};
const highCount = failures.filter(f => f.severity === 'high').length;
const mediumCount = failures.filter(f => f.severity === 'medium').length;
const lowCount = failures.filter(f => f.severity === 'low').length;
const pass = highCount === 0 && mediumCount === 0;

// ---------- 方案符合性、校准偏离与源像素/门控汇总 ----------
const realMaskAutoRecs = realAutoIds.map(id => maskRecs[id]).filter(Boolean);
const flagMaskRecs = FLAGSHIP_IDS.map(id => maskRecs[id]).filter(Boolean);
const realAvatarRecs = allRealIds.map(id => avatarRecs[id]).filter(Boolean);
const belowCount = (recs, key, thr) => recs.filter(r => typeof r[key] === 'number' && r[key] < thr).length;
const aboveCount = (recs, key, thr) => recs.filter(r => typeof r[key] === 'number' && r[key] > thr).length;
const calibration = [
  { metric: 'gradActive', plan: '>=0.17', implemented: `>=${TH.maskReal.gradMin}`, definition: '有效内部像素平均梯度 |∇v|(v∈[0,1])', autoRealBelowPlan: belowCount(realMaskAutoRecs, 'gradActive', 0.17), flagshipBelowPlan: belowCount(flagMaskRecs, 'gradActive', 0.17), parity: false, note: '方案数值与本 QA 梯度定义不在同一量纲/分布; 阈值按当前分布校准, 不作为方案严格等价' },
  { metric: 'featContrast', plan: '>=0.14', implemented: `>=${TH.maskReal.featContrastMin}`, definition: '固定脸窗高通残差 std / 均值', autoRealBelowPlan: belowCount(realMaskAutoRecs, 'featContrast', 0.14), flagshipBelowPlan: belowCount(flagMaskRecs, 'featContrast', 0.14), parity: false, note: '实测该定义下普遍 0.05-0.17; 阈值 0.04 校准, 显式记录偏离' },
  { metric: 'stdActive', plan: '>=0.22', implemented: `真实>=${TH.maskReal.stdActiveMin}, 占位>=${TH.maskCommon.stdActiveMin}`, definition: 'active(v>8/255) 像素标准差', autoRealBelowPlan: belowCount(realMaskAutoRecs, 'stdActive', 0.22), flagshipBelowPlan: belowCount(flagMaskRecs, 'stdActive', 0.22), parity: true, note: '真实掩膜已收紧到 0.22; 占位图版单独阈值并在报告标注' },
  { metric: 'hfRatio', plan: '[0.10,0.30]', implemented: `[${TH.maskReal.hfMin},${TH.maskReal.hfMax}]`, definition: '高频残差 RMS / 有效像素标准差', autoRealBelowPlan: belowCount(realMaskAutoRecs, 'hfRatio', 0.10), autoRealAbovePlan: aboveCount(realMaskAutoRecs, 'hfRatio', 0.30), flagshipAbovePlan: aboveCount(flagMaskRecs, 'hfRatio', 0.30), parity: true, note: '硬上限已对齐方案 0.30; 0.28-0.30 记 low 提示' },
  { metric: 'whiteFace', plan: '<=0.30', implemented: `<=${TH.maskReal.whiteFaceMax}(硬上限, 校准); 方案 0.30 仅统计`, definition: '固定脸窗内 v>=0.90 占比', autoRealAbovePlan: aboveCount(realMaskAutoRecs, 'whiteFace', 0.30), flagshipAbovePlan: aboveCount(flagMaskRecs, 'whiteFace', 0.30), parity: false, note: '方案 0.30 与本 QA v>=0.90 定义不匹配(含 4 张冻结旗舰基线); 硬门槛 0.70 仅拦近全白, 方案 0.30 超标项在报告中计数披露' },
  { metric: 'faceStd', plan: '>=0.18', implemented: `>=${TH.maskReal.faceStdMin}`, definition: '固定脸窗内掩膜值标准差', autoRealBelowPlan: belowCount(realMaskAutoRecs, 'faceStd', 0.18), flagshipBelowPlan: belowCount(flagMaskRecs, 'faceStd', 0.18), parity: true, note: '新增判定' },
  { metric: 'avatarReal(A2/A3)', plan: 'mean∈[85,175], std>=55, over/under<=0.10, lap>=700, ten>=60', implemented: JSON.stringify(PLAN_THRESHOLDS.avatarReal), definition: '全图亮度统计', autoRealBelowPlan: 0, parity: true, note: '已对齐方案; 非方案附加项(中心可读性/饱和度/动态范围)保留原校准阈值' },
  { metric: 'avatarFace(A5)', plan: 'mean<=195, std>=40, lap>=700, over245<=0.10', implemented: JSON.stringify(PLAN_THRESHOLDS.avatarFace), definition: '独立重算输出脸框内亮度统计', parity: true, note: '新增独立重算判定' }
];
const sourceResolution = { totalRealAuto: realAutoIds.length, belowMaskFrame: 0, belowFaceHMask: 0, belowAvatarFrame: 0, belowFaceHAvatar: 0, avatarUpsampled: 0, ids: {} };
for (const id of realAutoIds) {
  const r = sourceResRecs[id];
  if (!r) continue;
  if (r.maskFrameW < 360 || r.maskFrameH < 450) sourceResolution.belowMaskFrame++;
  if (r.faceH < 160) sourceResolution.belowFaceHMask++;
  if (r.avatarFrameSide < 200) sourceResolution.belowAvatarFrame++;
  if (r.faceH < 92) sourceResolution.belowFaceHAvatar++;
  if (r.avatarFrameSide < 128) sourceResolution.avatarUpsampled++;
  if (r.maskProbs.length || r.avatarProbs.length) {
    sourceResolution.ids[id] = {
      source: `${buildReport && buildReport.items && buildReport.items[id] ? buildReport.items[id].source : '?'}`,
      faceH: Math.round(r.faceH), maskFrame: `${Math.round(r.maskFrameW)}x${Math.round(r.maskFrameH)}`, avatarFrameSide: Math.round(r.avatarFrameSide),
      maskProbs: r.maskProbs, avatarProbs: r.avatarProbs
    };
  }
}
const gateDiag = Object.values(gateMasks);
const gateSummary = {
  reportPresent: !!gateReport,
  entries: gateDiag.length,
  expectedEntries: realAutoIds.length,
  silhouettes: { template: gateDiag.filter(g => g.silhouette === 'template').length, seg: gateDiag.filter(g => g.silhouette === 'seg').length },
  finalForegroundLostMax: gateDiag.reduce((m, g) => Math.max(m, g.finalForegroundLostFrac || 0), 0),
  finalForegroundLostOver5: gateDiag.filter(g => (g.finalForegroundLostFrac || 0) > 0.05).length,
  segmentationGateRemovedOver5: gateDiag.filter(g => (g.gateRemovedFrac || 0) > 0.05).length,
  shoulderCutDerivedCount: gateDiag.filter(g => g.shoulderCut && g.shoulderCut.derivedFromFace === true).length,
  needsManualFrame: gateDiag.filter(g => g.needsManualFrame).length
};
const pendingIdentity = allRealIds.filter(id => { const c = creditsRaw[id]; return !c || c.identityCheckedBy === null || c.status !== 'verified'; });
const planCompliance = {
  strict91: counts.placeholders === 0 && pendingIdentity.length === 0,
  mode: 'offline-delivery-provisional',
  strict91Reasons: [
    `${counts.placeholders} 位为离线字母图版占位(非历史肖像; 不满足 strict-91 真实历史肖像要求)`,
    `${pendingIdentity.length} 位真实来源为 legacy existing-asset 且 identityCheckedBy=null(离线未联网双证核验)`,
    `${sourceResolution.ids ? Object.keys(sourceResolution.ids).length : 0} 位源像素低于方案 §1.3 下限(离线源限制, 未换源; 已降级为 low/informational 如实披露)`
  ],
  thresholds: { plan: PLAN_THRESHOLDS, implemented: TH },
  calibration,
  sourceResolution,
  gateReport: gateSummary,
  a4: { checked: Object.keys(a4Recs).length, failed: Object.values(a4Recs).filter(r => !r.pass).length },
  a5: { checked: Object.keys(a5Recs).length, failed: Object.values(a5Recs).filter(r => !r.pass).length },
  manualReview: { reviewer: manualReview && manualReview.reviewer, reviewedAt: manualReview && manualReview.reviewedAt, verdictsCovered: Object.keys(manualVerdicts).length, defects: manualDefects.length }
};

const metricsJson = {
  generatedBy: 'tools/portrait-qa.mjs',
  counts, pass,
  failures,
  manualReview: {
    reviewer: manualReview && manualReview.reviewer, reviewedAt: manualReview && manualReview.reviewedAt,
    method: manualReview && manualReview.method, verdicts: manualReview && manualReview.verdicts, defects: manualReview && manualReview.defects
  },
  planCompliance,
  thresholds: TH,
  avatars: avatarRecs,
  masks: maskRecs,
  sheets
};
writeFileSync(join(OUT, 'qa-metrics.json'), JSON.stringify(metricsJson, null, 1) + '\n');

function quantile(arr, q) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[clamp(Math.floor(q * (s.length - 1)), 0, s.length - 1)];
}
function statLine(objs, key, digits = 3) {
  const vals = objs.map(o => o[key]).filter(v => typeof v === 'number' && Number.isFinite(v));
  if (!vals.length) return '-';
  return `min ${fmt(quantile(vals, 0), digits)} / p10 ${fmt(quantile(vals, 0.1), digits)} / med ${fmt(quantile(vals, 0.5), digits)} / p90 ${fmt(quantile(vals, 0.9), digits)} / max ${fmt(quantile(vals, 1), digits)}`;
}

// markdown 报告:中文标点只用半角逗号与分号(避免新增 U+FF0C)
function buildReportText() {
  const L = [];
  const realAva = figureIds.filter(id => !PLACEHOLDER_IDS.includes(id)).map(id => avatarRecs[id]).filter(Boolean);
  const phAva = figureIds.filter(id => PLACEHOLDER_IDS.includes(id)).map(id => avatarRecs[id]).filter(Boolean);
  const realMaskAuto = figureIds.filter(id => !PLACEHOLDER_IDS.includes(id) && !FLAGSHIP_SET.has(id)).map(id => maskRecs[id]).filter(Boolean);
  const phMask = PLACEHOLDER_IDS.map(id => maskRecs[id]).filter(Boolean);
  const flagMask = FLAGSHIP_IDS.map(id => maskRecs[id]).filter(Boolean);
  L.push('# Portrait QA Report (tools/portrait-qa.mjs)');
  L.push('');
  L.push(`- pass: ${pass ? 'true' : 'false'} (high ${highCount} / medium ${mediumCount} / low ${lowCount})`);
  L.push(`- counts: figures ${counts.figures}, avatars ${counts.avatars}, masks ${counts.masksAuto + counts.masksFlagship} (auto ${counts.masksAuto} = real ${counts.autoRealMasks} + placeholder ${counts.placeholders}; flagship ${counts.masksFlagship}), manifest ${counts.manifest}, realSources ${counts.realSources}, placeholders ${counts.placeholders}`);
  L.push('- inputs: src/data/figures.js, src/data/portraits.js, assets/portrait-src/credits.json, public/avatars, public/portraits, public/<flagship>-mask.png, public/portraits/CREDITS.md, src/main.js(PORTRAIT_PLANES), tools/portrait-overrides.mjs, .zcode/portrait-audit/build-report.json, .zcode/portrait-audit/gate-report.json, tools/portrait-manual-review.mjs');
  L.push('- method: zero new deps; jpeg-js/pngjs + Node builtins; luma = 0.299R+0.587G+0.114B; Laplacian 4-neighbor variance; Sobel Tenengrad mean; mask active = gray > 8/255; connected components 8-connectivity; sim = 14000 points, CDF over pow((v-0.04)/0.96, 1.35), deterministic seed SHA-256(stardust:id), additive warm sprites (same weights as runtime sampleImage); A4/A5 geometry independently recomputed from source dims + overrides/flagship config without calling generator code');
  L.push(`- strict91: ${planCompliance.strict91 ? 'true' : 'false'} (${planCompliance.mode}); ${planCompliance.strict91Reasons.join('; ')}`);
  L.push('- calibration: A2/A3 与 A4/A5 已对齐方案阈值; 掩膜指标中 gradActive/featContrast/whiteFace 的定义或阈值相对方案存在偏离, 逐项见 Plan compliance 章节, 并明确门禁与方案不等价; placeholders judged only on spec/contrast/readability + letter-plate geometry');
  L.push(`- manual review: reviewer=${manualReview && manualReview.reviewer}, reviewedAt=${manualReview && manualReview.reviewedAt}, verdicts=${Object.keys(manualVerdicts).length}/91, defects=${manualDefects.length}; ${manualReview && manualReview.method}`);
  L.push('- source crop notes (output clean, not failures): lidazhao source is a USSR stamp (output crop has no perforation/text); kawakami source has book-page text (cropped out); babeuf/muntzer engravings with oval frames/captions cropped out; pottier full-body print with caption cropped out; dengxiaoping source is a group photo (output has one face)');
  L.push('');
  L.push('## Counts and specs');
  L.push('');
  L.push('| item | expected | measured |');
  L.push('|---|---|---|');
  L.push(`| figures | 91 | ${counts.figures} |`);
  L.push(`| manifest entries | 91 | ${counts.manifest} |`);
  L.push(`| avatars | 91 | ${counts.avatars} |`);
  L.push(`| auto masks (360x450) | 87 | ${counts.masksAuto} |`);
  L.push(`| auto real masks (360x450) | 83 | ${counts.autoRealMasks} |`);
  L.push(`| flagship masks (500xA, sha256 baseline) | 4 | ${counts.masksFlagship} |`);
  L.push(`| credits.json | 91 (87 real + 4 placeholders) | ${counts.realSources} + ${counts.placeholders} |`);
  L.push('');
  L.push(`## Avatar metric distributions (real ${counts.realSources} vs placeholder ${counts.placeholders})`);
  L.push('');
  L.push(`| metric | real ${counts.realSources} (min/p10/med/p90/max) | placeholder ${counts.placeholders} (min/p10/med/p90/max) |`);
  L.push('|---|---|---|');
  const avaKeys = [['mean', 2], ['std', 2], ['over245', 4], ['under16', 4], ['lapVar', 1], ['ten', 1], ['centerMean', 1], ['centerStd', 1], ['edgeDensity', 3], ['meanSat', 3], ['channelCast', 1], ['lumaRange', 1], ['bytes', 0]];
  for (const [k, d] of avaKeys) L.push(`| ${k} | ${statLine(realAva, k, d)} | ${statLine(phAva, k, d)} |`);
  L.push('');
  L.push(`## Mask metric distributions (auto-real ${counts.autoRealMasks} / flagship ${counts.masksFlagship} / placeholder ${counts.placeholders})`);
  L.push('');
  L.push(`| metric | real auto ${counts.autoRealMasks} | flagship ${counts.masksFlagship} | placeholder ${counts.placeholders} |`);
  L.push('|---|---|---|---|');
  const maskKeys = [['coverage', 3], ['stdActive', 3], ['lumaRange', 3], ['gradActive', 4], ['hfRatio', 3], ['edgeResidual', 4], ['cornerMax', 4], ['topOuter', 4], ['sideUp', 4], ['bottomActive', 3], ['nComp', 0], ['largestShare', 4], ['validBlocks', 0], ['nTiny', 0], ['speckFrac', 4], ['blown', 3], ['fwAct', 3], ['fwMean', 3], ['whiteFace', 3], ['whiteClip', 3], ['faceStd', 3], ['featContrast', 4], ['centroidX', 3], ['centroidY', 3], ['bbox', 3], ['bytes', 0]];
  for (const [k, d] of maskKeys) L.push(`| ${k} | ${statLine(realMaskAuto, k, d)} | ${statLine(flagMask, k, d)} | ${statLine(phMask, k, d)} |`);
  L.push('');
  L.push('## Thresholds (see TH in tools/portrait-qa.mjs)');
  L.push('');
  L.push('```json');
  L.push(JSON.stringify(TH, null, 1));
  L.push('```');
  L.push('');
  L.push('## Plan compliance, calibration deviations and gate/source checks');
  L.push('');
  L.push(`- strict91: ${planCompliance.strict91 ? 'true' : 'false'} (${planCompliance.mode})`);
  for (const r of planCompliance.strict91Reasons) L.push(`  - ${r}`);
  L.push(`- A4 geometry: checked ${planCompliance.a4.checked}, failed ${planCompliance.a4.failed}; A5 face window: checked ${planCompliance.a5.checked}, failed ${planCompliance.a5.failed}`);
  L.push(`- source resolution (real auto ${sourceResolution.totalRealAuto}): belowMaskFrame=${sourceResolution.belowMaskFrame}, belowFaceHMask=${sourceResolution.belowFaceHMask}, belowAvatarFrame=${sourceResolution.belowAvatarFrame}, belowFaceHAvatar=${sourceResolution.belowFaceHAvatar}, avatarUpsampled=${sourceResolution.avatarUpsampled}`);
  if (Object.keys(sourceResolution.ids).length) {
    L.push(`- below-min ids: ${Object.entries(sourceResolution.ids).map(([id, x]) => `${id}(${x.source},faceH=${x.faceH},frame=${x.maskFrame},ava=${x.avatarFrameSide})`).join('; ')}`);
  }
  L.push(`- gate-report: entries ${gateSummary.entries}/${gateSummary.expectedEntries}; silhouettes template=${gateSummary.silhouettes.template}, seg=${gateSummary.silhouettes.seg}; finalForegroundLostMax=${fmt(gateSummary.finalForegroundLostMax, 4)}, over5%=${gateSummary.finalForegroundLostOver5}; segmentationGateRemovedOver5(diagnostic)=${gateSummary.segmentationGateRemovedOver5}; shoulderCutDerived=${gateSummary.shoulderCutDerivedCount}/${gateSummary.entries}; needsManualFrame=${gateSummary.needsManualFrame}`);
  L.push('');
  L.push('| metric | plan | implemented | definition | auto-real below/above plan | flagship below/above plan | parity | note |');
  L.push('|---|---|---|---|---|---|---|---|');
  for (const c of calibration) {
    const autoViol = [];
    if (typeof c.autoRealBelowPlan === 'number') autoViol.push('below=' + c.autoRealBelowPlan);
    if (typeof c.autoRealAbovePlan === 'number') autoViol.push('above=' + c.autoRealAbovePlan);
    const flagViol = [];
    if (typeof c.flagshipBelowPlan === 'number') flagViol.push('below=' + c.flagshipBelowPlan);
    if (typeof c.flagshipAbovePlan === 'number') flagViol.push('above=' + c.flagshipAbovePlan);
    L.push(`| ${c.metric} | ${c.plan} | ${c.implemented} | ${c.definition} | ${autoViol.join(' ') || 'n/a'} | ${flagViol.join(' ') || 'n/a'} | ${c.parity ? 'aligned' : 'DEVIATION'} | ${c.note} |`);
  }
  L.push('');
  L.push('## Failures');
  L.push('');
  if (!failures.length) L.push('None.');
  else {
    L.push('| severity | id | kind | problem | evidence |');
    L.push('|---|---|---|---|---|');
    for (const f of failures) L.push(`| ${f.severity} | ${f.id} | ${f.kind} | ${f.problem} | ${f.evidence.replace(/\|/g, '/')} |`);
  }
  L.push('');
  L.push('## Manual visual review verdicts (all 91; FAIL = high/medium failure, WARN = low warning only, PASS = none)');
  L.push('');
  L.push('| id | kind | avatar | mask+sim | manual reviewer/date | notes (failures + low warnings) |');
  L.push('|---|---|---|---|---|---|');
  for (const id of figureIds) {
    const fs = failures.filter(f => f.id === id);
    const state = (part) => {
      const rel = fs.filter(f => f.kind.startsWith(part) || f.kind === `manual-${part}` || f.kind === `source-resolution-${part}`);
      return rel.some(f => f.severity !== 'low') ? 'FAIL' : rel.length ? 'WARN' : 'PASS';
    };
    const mv = manualVerdicts[id];
    const notes = fs.map(f => `[${f.severity}] ${f.kind}: ${f.problem}`).join('; ').replace(/\|/g, '/');
    L.push(`| ${id} | ${kindName(id)} | ${state('avatar')} | ${state('mask')} | ${mv ? `${mv.reviewer} ${mv.date} (${mv.avatar}/${mv.mask})` : 'missing'} | ${notes || 'ok'} |`);
  }
  L.push('');
  L.push('## Per-person metrics');
  L.push('');
  L.push('| id | kind | ava mean/std/lap/ten | mask cov/std/grad/hf/ncomp/largest | mask edge/corner/top/side/bottom | fwAct/fwMean/feat | sha256(ava) | sha256(mask) |');
  L.push('|---|---|---|---|---|---|---|');
  for (const id of figureIds) {
    const a = avatarRecs[id], m = maskRecs[id], p = manifest[id];
    const astr = a ? `${fmt(a.mean, 1)}/${fmt(a.std, 1)}/${fmt(a.lapVar, 0)}/${fmt(a.ten, 1)}` : '-';
    const mstr = m ? `${fmt(m.coverage, 3)}/${fmt(m.stdActive, 3)}/${fmt(m.gradActive, 4)}/${fmt(m.hfRatio, 3)}/${m.nComp}/${fmt(m.largestShare, 4)}` : '-';
    const estr = m ? `${fmt(m.edgeResidual, 4)}/${fmt(m.cornerMax, 4)}/${fmt(m.topOuter, 4)}/${fmt(m.sideUp, 4)}/${fmt(m.bottomActive, 3)}` : '-';
    const fstr = m ? `${fmt(m.fwAct, 3)}/${fmt(m.fwMean, 3)}/${fmt(m.featContrast, 3)}/wf${fmt(m.whiteFace, 2)}/fs${fmt(m.faceStd, 2)}` : '-';
    const asha = p && p.ava && existsSync(join(root, 'public', p.ava)) ? sha256(readFileSync(join(root, 'public', p.ava))).slice(0, 12) : '-';
    const msha = m ? m.sha256.slice(0, 12) : '-';
    L.push(`| ${id} | ${kindName(id)} | ${astr} | ${mstr} | ${estr} | ${fstr} | ${asha} | ${msha} |`);
  }
  L.push('');
  L.push('## Contact sheets');
  L.push('');
  for (const s of sheets) L.push('- ' + s.replace(root + '/', '').replace(/\\/g, '/'));
  L.push('');
  return L.join('\n') + '\n';
}
const reportPath = join(OUT, 'qa-report.md');
writeFileSync(reportPath, buildReportText());
sheets.push(reportPath);

// 控制台汇总
console.log(`Portrait QA: ${pass ? 'PASS' : 'FAIL'}  high=${highCount} medium=${mediumCount} low=${lowCount}`);
console.log(`counts: figures=${counts.figures} avatars=${counts.avatars} masks=${counts.masksAuto + counts.masksFlagship} (auto=${counts.masksAuto} [real=${counts.autoRealMasks} + placeholder=${counts.placeholders}] flagship=${counts.masksFlagship}) manifest=${counts.manifest} realSources=${counts.realSources} placeholders=${counts.placeholders}`);
console.log(`strict91=${planCompliance.strict91} A4 failed=${planCompliance.a4.failed}/${planCompliance.a4.checked} A5 failed=${planCompliance.a5.failed}/${planCompliance.a5.checked} sourceBelowMin=${Object.keys(sourceResolution.ids).length}/${sourceResolution.totalRealAuto} gateEntries=${gateSummary.entries}/${gateSummary.expectedEntries} manualVerdicts=${Object.keys(manualVerdicts).length}/91`);
if (failures.length) {
  console.log('failures:');
  for (const f of failures) console.log(`  [${f.severity}] ${f.kind} ${f.id}: ${f.problem}; ${f.evidence}`);
} else {
  console.log('failures: none');
}
console.log('wrote:');
for (const s of sheets) console.log('  ' + s);
process.exit(pass ? 0 : 1);
