// Surfaces for buildings and monuments, drawn in code: cut stone, plaster, roof tiles, boards, sheet metal, old bronze
// and thatch. Every map covers TILE x TILE metres, and each one has a matching normal map made from its height field.
import { rng } from './layout';
import { draw, noiseField, normalCanvas, occlusionRoughnessCanvas, texture } from './textures';

/** Metres covered by one repeat of every map here (geometry uvs are in metres, see `metreUv`). */
export const TILE = 2;

type RGB = [number, number, number];
/** `rough` (0..1, scales the material's roughness) follows the height when left out. */
type Texel = { color: RGB; height: number; rough?: number };
export type SurfaceKind = 'masonry' | 'plaster' | 'tiles' | 'boards' | 'corrugated' | 'bronze' | 'thatch';

const SIZE: Record<SurfaceKind, number> = { masonry: 512, plaster: 128, tiles: 512, boards: 256, corrugated: 256, bronze: 256, thatch: 256 };
/** How deep the relief looks. */
const RELIEF: Record<SurfaceKind, number> = { masonry: 5, plaster: 1.6, tiles: 5, boards: 2.2, corrugated: 4, bronze: 1.6, thatch: 3 };

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const grey = (v: number, warm = 0.03): RGB => [v, v * (1 - warm), v * (1 - warm * 2.4)];

/** Each painter returns the look of the point (u, v), both 0..1 across the tile; `n` is tileable noise at that point. */
const painters: Record<SurfaceKind, () => (u: number, v: number, n: number, fine: number) => Texel> = {
  // dressed blocks in courses of 25 cm, every other course shifted by half a block
  masonry: () => {
    const r = rng(811);
    const rows = 8;
    const cols = 4;
    const tone = Array.from({ length: rows * cols }, () => 0.84 + r() * 0.16);
    const warm = Array.from({ length: rows * cols }, () => 0.01 + r() * 0.05);
    return (u, v, n, fine) => {
      const y = v * rows;
      const row = Math.floor(y) % rows;
      const x = (u * cols + (row % 2) * 0.5) % cols;
      const col = Math.floor(x);
      const fx = x - col;
      const fy = y - Math.floor(y);
      // distance to the joint, in metres, with a slightly chipped edge
      const joint = Math.min(Math.min(fx, 1 - fx) * 0.5, Math.min(fy, 1 - fy) * 0.25) + (n - 0.5) * 0.012;
      const face = smooth(0.004, 0.02, joint);
      const pit = smooth(0.66, 0.8, fine) * 0.12;
      const k = row * cols + col;
      return { color: mix([0.55, 0.5, 0.43], grey(tone[k] * (0.88 + n * 0.2) - pit, warm[k]), face), height: face * (0.75 + n * 0.25) - pit };
    };
  },
  // hand-floated render: soft clouds of tone, faint pores
  plaster: () => (_u, _v, n, fine) => ({ color: grey(0.86 + n * 0.16 - smooth(0.7, 0.85, fine) * 0.05, 0.02), height: n * 0.6 + fine * 0.4 }),
  // clay pantiles: ten barrels across, eight overlapping rows up the slope
  tiles: () => {
    const r = rng(827);
    const rows = 8;
    const cols = 10;
    const tone = Array.from({ length: rows * cols }, () => 0.74 + r() * 0.26);
    return (u, v, n) => {
      const x = u * cols;
      const y = v * rows;
      const col = Math.floor(x) % cols;
      const row = Math.floor(y) % rows;
      const fx = x - Math.floor(x);
      const fy = y - Math.floor(y); // 0 at a tile's lower edge, 1 where the next row covers it
      const barrel = Math.sqrt(Math.max(0, 1 - (fx * 2 - 1) ** 2));
      const covered = smooth(0.82, 1, fy);
      const gap = smooth(0, 0.35, barrel);
      const t = tone[row * cols + col] * (0.86 + n * 0.22) * (0.5 + 0.5 * gap) * (1 - covered * 0.42);
      return { color: [t, t * (0.97 + n * 0.04), t * 0.95], height: barrel * 0.7 + (1 - fy) * 0.45 };
    };
  },
  // boards 25 cm wide with the grain along u
  boards: () => {
    const r = rng(839);
    const rows = 8;
    const tone = Array.from({ length: rows }, () => 0.8 + r() * 0.2);
    const shift = Array.from({ length: rows }, () => r() * 6);
    return (u, v, n) => {
      const y = v * rows;
      const row = Math.floor(y) % rows;
      const fy = y - Math.floor(y);
      const grain = 0.5 + 0.5 * Math.sin((fy * 5 + n * 2.6 + shift[row]) * Math.PI * 2 + Math.sin(u * Math.PI * 2 + shift[row]) * 1.4);
      const seam = smooth(0.01, 0.07, Math.min(fy, 1 - fy));
      const t = tone[row] * (0.8 + 0.2 * grain) * (0.35 + 0.65 * seam);
      return { color: [t, t * 0.965, t * 0.91], height: seam * 0.8 + grain * 0.2 };
    };
  },
  // corrugated sheet, ribs running along v, with faint rust streaks running down from the laps
  corrugated: () => (u, v, n, fine) => {
    const rib = 0.5 + 0.5 * Math.cos(u * 16 * Math.PI * 2);
    const lap = 1 - smooth(0, 0.035, v % 0.5);
    const streak = smooth(0.55, 1, 0.5 + 0.5 * Math.sin(u * 6 * Math.PI) * Math.sin(u * 14 * Math.PI + 1)) * smooth(0.12, 0.5, v % 0.5);
    const rust = clamp(streak * (0.35 + fine * 0.5) + lap * n * 0.4);
    const t = 0.82 + rib * 0.12 + n * 0.08 - lap * 0.18;
    return { color: mix(grey(t, 0.005), [0.74, 0.56, 0.43], rust * 0.7), height: rib + (1 - lap) * 0.2, rough: 0.62 + rust * 0.38 };
  },
  // cast bronze gone green where the rain sits
  bronze: () => (_u, _v, n, fine) => {
    const green = smooth(0.4, 0.9, n * 0.7 + fine * 0.3);
    const t = 0.82 + fine * 0.3;
    return { color: mix([0.66 * t, 0.47 * t, 0.29 * t], [0.42 * t, 0.62 * t, 0.52 * t], green * 0.5), height: n * 0.5 + fine * 0.5, rough: 0.55 + green * 0.45 };
  },
  // bundles of straw hanging down the slope (v)
  thatch: () => (u, v, n, fine) => {
    const row = (v * 5) % 1;
    const straw = 0.5 + 0.5 * Math.sin(u * 46 * Math.PI * 2 + n * 9);
    const t = (0.66 + straw * 0.24 + fine * 0.12) * (0.68 + 0.32 * smooth(0, 0.28, 1 - row));
    return { color: [t, t * 0.94, t * 0.8], height: straw * 0.5 + (1 - row) * 0.6 };
  },
};

function paint(kind: SurfaceKind) {
  const size = SIZE[kind];
  const at = painters[kind]();
  const n = noiseField(size, 853, 4);
  const fine = noiseField(size, 857, 6);
  const height = new Float32Array(size * size);
  let rough: Float32Array | undefined;
  const canvas = draw([size, size], (g) => {
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        // canvas rows run down, v runs up
        const p = at((x + 0.5) / size, 1 - (y + 0.5) / size, clamp((n[i] - 0.5) * 1.7 + 0.5), clamp((fine[i] - 0.5) * 2 + 0.5));
        height[i] = p.height;
        if (p.rough !== undefined) (rough ??= new Float32Array(size * size))[i] = p.rough;
        for (let c = 0; c < 3; c++) img.data[i * 4 + c] = clamp(p.color[c]) * 255;
        img.data[i * 4 + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  });
  return { canvas, height, rough };
}

/** Colour, normal and occlusion + roughness map of one kind of surface, painted on first use. */
export function surfaceMaps(kind: SurfaceKind) {
  let made: ReturnType<typeof paint> | undefined;
  const once = () => (made ??= paint(kind));
  const repeat: [number, number] = [1 / TILE, 1 / TILE];
  const orm = texture(`surface-${kind}-orm`, () => occlusionRoughnessCanvas(once().height, SIZE[kind], 2, once().rough), { srgb: false, repeat });
  return {
    aoMap: orm,
    roughnessMap: orm,
    map: texture(`surface-${kind}`, () => once().canvas, { repeat }),
    normalMap: texture(`surface-${kind}-normal`, () => normalCanvas(once().height, SIZE[kind], RELIEF[kind]), { srgb: false, repeat }),
  };
}
