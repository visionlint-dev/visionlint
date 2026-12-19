import { getSvgModule, rasterizeSvgBytes } from './svg/wasm.js';

/**
 * 「两枚像不像」—— 一批图标里,哪两枚用户分不出来。
 *
 * 几何那几条规则(出画布、没摆正、笔画太细)量的是**单枚**图标画得好不好;
 * 这一条量的是**两枚之间**:同一分类里摆着两枚几乎一样的图标,用户就分不出
 * 哪个是哪个 —— 这是「图标库」最要紧的一半,却是几何规则测不到的。
 *
 * **怎么算「像」** —— 三个信号都要高才算像:
 *
 * - **颜色**:两者都着墨的像素上的平均色差(反过来的就是像不像)
 * - **结构·亮度**:亮度格子图的梯度方向 —— 看明暗的走向
 * - **结构·着墨**:着墨格子图的梯度方向 —— 看哪一格有墨
 *
 * 只看颜色会误报:白卡片上淡淡的圆盘跟淡淡的方块,颜色几乎一样,可它们一眼能分;
 * 只看亮度会漏报:线稿那套(bootstrap、simple icons)的画布大半是空的,
 * 相邻格多半一样亮,谁亮谁暗全是「一样」,于是每一对都像 ✗;
 * 只看着墨会漏报:白卡片整块都是墨,里面画的是圆盘还是色块,着墨看不出来。
 *
 * 三个取**最小的那个** —— 颜色像、两种结构也都像,才算真像。
 *
 * 门槛从真数据来:iconbase 自绘那批 776 枚,24px 下
 * 0.90 挑出 15 对(逐对看过,全是真像),0.85 挑出 74 对(仍然基本是真像)。
 */

/** 一枚待比的图标 */
export interface AlikeIcon {
  /** 名字 —— 文件名或 id */
  name: string;
  /** 哪一组(同一分类)—— 只在组内比:跨分类的两枚不算撞 */
  group: string;
  /** SVG 字节 */
  bytes: Uint8Array;
}

export interface AlikePair {
  /** 两枚的名字 */
  a: string;
  b: string;
  /** 所在的那一组 */
  group: string;
  /** 颜色像不像(0~1) */
  colour: number;
  /** 结构像不像(0~1) */
  structure: number;
  /** 两者的较小值 —— 这就是要跟门槛比的那个 */
  alike: number;
}

export interface AlikeOptions {
  /** 按多大的尺寸判(px)。图标在 24px 的目录页与 48px 的架构图里判定不同 ✓ */
  size?: number;
  /** 门槛:alike 到了这儿就算「像」 */
  threshold?: number;
  /** 换一份 wasm(测试用) */
  wasmBytes?: BufferSource;
}

/** 门槛的默认值 —— 取自 iconbase 自绘那批的真实分布(见 docs/likeness.md) */
export const ALIKE_THRESHOLD = 0.9;

/** 网格:16×16 格 */
const GRID = 16;
/** 多大算「有梯度」(亮度级)—— 低于这个就是平的 */
const GRADIENT_MIN = 8;

/** 灰度图:不透明像素取自己的亮度,透明的当白(白底上比结构) */
function luma(raster: { width: number; height: number; data: Uint8Array }): Float32Array {
  const n = raster.width * raster.height;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = raster.data[i * 4 + 3] ?? 0;
    if (a < 8) {
      out[i] = 255;
      continue;
    }
    out[i] =
      0.299 * (raster.data[i * 4] ?? 0) +
      0.587 * (raster.data[i * 4 + 1] ?? 0) +
      0.114 * (raster.data[i * 4 + 2] ?? 0);
  }
  return out;
}

/** dHash 的格子:GRID×GRID 的亮度,相邻两格比出「谁亮谁暗」 */
function grid(l: Float32Array, w: number, h: number): Float32Array {
  const small = new Float32Array(GRID * GRID);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      let sum = 0;
      let n = 0;
      const x0 = Math.floor((x * w) / GRID);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / GRID));
      const y0 = Math.floor((y * h) / GRID);
      const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / GRID));
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          sum += l[yy * w + xx] ?? 0;
          n++;
        }
      }
      small[y * GRID + x] = n ? sum / n : 0;
    }
  }
  return small;
}

interface Gradients {
  dir: Int8Array;
  mag: Float32Array;
}

/**
 * 把格子图拉满对比 —— 每一格的最暗拉到 0、最亮拉到 255。
 *
 * 不拉的话,线稿那套的格子差只有几十级,谁亮谁暗全是噪声,
 * 于是每一对线稿都像 ✗。拉满之后,笔画落在哪一格就清楚了。
 */
function normalise(small: Float32Array): Float32Array {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of small) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (hi - lo < 1) return small;
  const out = new Float32Array(small.length);
  for (let i = 0; i < small.length; i++) out[i] = ((small[i] ?? 0) - lo) * (255 / (hi - lo));
  return out;
}

/** 梯度:每对相邻格的方向与大小 */
function gradients(small: Float32Array): Gradients {
  const dir = new Int8Array(GRID * (GRID - 1));
  const mag = new Float32Array(GRID * (GRID - 1));
  let k = 0;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID - 1; x++) {
      const left = small[y * GRID + x] ?? 0;
      const right = small[y * GRID + x + 1] ?? 0;
      dir[k] = left > right ? 1 : left < right ? -1 : 0;
      mag[k] = Math.abs(left - right);
      k++;
    }
  }
  return { dir, mag };
}

/** 着墨的格子图:每格有多少墨(0~255) */
function inkGrid(raster: { width: number; height: number; data: Uint8Array }): Float32Array {
  const small = new Float32Array(GRID * GRID);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      let sum = 0;
      let n = 0;
      const x0 = Math.floor((x * raster.width) / GRID);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * raster.width) / GRID));
      const y0 = Math.floor((y * raster.height) / GRID);
      const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * raster.height) / GRID));
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          sum += raster.data[(yy * raster.width + xx) * 4 + 3] ?? 0;
          n++;
        }
      }
      small[y * GRID + x] = n ? sum / n : 0;
    }
  }
  return small;
}

/** 颜色像不像:两者都着墨的像素上的平均色差,反过来 */
function colourSim(
  a: { data: Uint8Array },
  b: { data: Uint8Array },
  n: number,
): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < n; i++) {
    if ((a.data[i * 4 + 3] ?? 0) < 8 || (b.data[i * 4 + 3] ?? 0) < 8) continue;
    const dr = (a.data[i * 4] ?? 0) - (b.data[i * 4] ?? 0);
    const dg = (a.data[i * 4 + 1] ?? 0) - (b.data[i * 4 + 1] ?? 0);
    const db = (a.data[i * 4 + 2] ?? 0) - (b.data[i * 4 + 2] ?? 0);
    sum += Math.min(1, Math.hypot(dr, dg, db) / 441.67);
    count++;
  }
  if (!count) return 1;
  return 1 - sum / count;
}

/**
 * 结构像不像:两张图的梯度方向一致的比例。
 *
 * 两个量法取**较大的那个**:
 *
 * - **亮度梯度** —— 看的是明暗的走向,实心剪影那套最灵
 * - **着墨梯度** —— 看的是「哪一格有墨」,线稿那套最灵
 *
 * 只用亮度梯度时,线稿那套(bootstrap、simple icons)会整片误报:
 * 线稿的画布大半是空的,相邻格多半一样亮,谁亮谁暗全是「一样」,
 * 于是每一对都像 ✗。着墨梯度把这件事掰回来。
 *
 * 只用着墨梯度也不行:白卡片打底的那套(图表图标),卡片整块都是墨,
 * 里面画的是圆盘还是色块,着墨梯度看不出来 —— 亮度梯度看得出来。
 */
function structureSim(
  a: { luma: Gradients; ink: Gradients },
  b: { luma: Gradients; ink: Gradients },
): number {
  return Math.min(signSim(a.luma, b.luma), signSim(a.ink, b.ink));
}

/** 梯度方向一致的比例(所有位置都算分母) */
function signSim(a: Gradients, b: Gradients): number {
  let same = 0;
  for (let i = 0; i < a.dir.length; i++) if (a.dir[i] === b.dir[i]) same++;
  return same / a.dir.length;
}

/** 平均色(只算着墨的像素)—— 拿来做便宜的预筛 */
function meanColour(raster: { data: Uint8Array }): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < raster.data.length / 4; i++) {
    if ((raster.data[i * 4 + 3] ?? 0) < 8) continue;
    r += raster.data[i * 4] ?? 0;
    g += raster.data[i * 4 + 1] ?? 0;
    b += raster.data[i * 4 + 2] ?? 0;
    n++;
  }
  if (!n) return [255, 255, 255];
  return [r / n, g / n, b / n];
}

/**
 * 找出一批图标里彼此分不出来的那些对。
 *
 * 只在组内比(同一分类)—— 跨分类的两枚图标不构成「撞车」。
 */
export async function findAlikePairs(
  icons: AlikeIcon[],
  opts: AlikeOptions = {},
): Promise<AlikePair[]> {
  const size = opts.size ?? 24;
  const threshold = opts.threshold ?? ALIKE_THRESHOLD;
  const instance = await getSvgModule(opts.wasmBytes);

  const groups = new Map<
    string,
    {
      name: string;
      grad: { luma: Gradients; ink: Gradients };
      raster: { data: Uint8Array; width: number; height: number };
      mean: [number, number, number];
    }[]
  >();
  for (const icon of icons) {
    let raster;
    try {
      raster = rasterizeSvgBytes(instance, icon.bytes, size);
    } catch {
      continue; // 画不出来的跳过 —— 少几枚,总比整批倒掉好
    }
    const l = luma(raster);
    const list = groups.get(icon.group) ?? [];
    list.push({
      name: icon.name,
      grad: {
        luma: gradients(grid(l, raster.width, raster.height)),
        ink: gradients(inkGrid(raster)),
      },
      raster,
      mean: meanColour(raster),
    });
    groups.set(icon.group, list);
  }

  const pairs: AlikePair[] = [];
  for (const [group, list] of groups) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (!a || !b) continue;

        // 结构先算(便宜):alike 取的是两者的较小值,结构不到门槛就不用比颜色了
        const structure = structureSim(a.grad, b.grad);
        if (structure < threshold) continue;

        const colour = colourSim(a.raster, b.raster, size * size);
        const alike = Math.min(colour, structure);
        if (alike < threshold) continue;
        pairs.push({ a: a.name, b: b.name, group, colour, structure, alike });
      }
    }
  }
  pairs.sort((x, y) => y.alike - x.alike);
  return pairs;
}
