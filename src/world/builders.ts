// Pieces that several buildings share: windows, lantern posts, crates, barrels, fences, urns and a human figure.
import * as THREE from 'three';
import { M, limb, shapes, softBox, taper, turned } from './geo';
import type { Add, Surface } from './surfaces';

const { box, cyl, ball, torus } = shapes;

/** `add`, but relative to `frame`. */
export const at = (add: Add, frame: THREE.Matrix4): Add => (s, g, m) => add(s, g, m ? frame.clone().multiply(m) : frame);

/** A window standing on its sill at the origin and facing +z: glass, mullions, a stone surround, and a round head if `arched`. */
export function windowAt(add: Add, frame: THREE.Matrix4, w: number, h: number, { arched = false, trim = 'trim' as Surface, bars = 'darkWood' as Surface } = {}) {
  const put = at(add, frame);
  const t = 0.1;
  put('glass', box(w, h, 0.05), M());
  put(trim, softBox(w + t * 3.4, 0.1, 0.24, 0.02), M(0, -0.1, 0.05));
  for (const s of [-1, 1]) put(trim, box(t, h, 0.14), M(s * (w / 2 + t / 2), 0, 0.02));
  put(bars, box(0.045, h, 0.05), M(0, 0, 0.025));
  for (const f of [0.36, 0.7]) put(bars, box(w, 0.04, 0.045), M(0, h * f, 0.025));
  if (arched) {
    const r = w / 2;
    put('glass', new THREE.CylinderGeometry(r, r, 0.05, 16, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), M(0, h, 0));
    put(trim, torus(r + t / 2, t / 2, Math.PI, 5, 14), M(0, h, 0.04));
    put(bars, box(w, 0.045, 0.05), M(0, h - 0.02, 0.025));
    put(bars, box(0.04, r, 0.05), M(0, h, 0.025));
    put(trim, taper(0.13, 0.16, 0.24, 0.2, 0.16), M(0, h + r - 0.03, 0.05));
  } else put(trim, softBox(w + t * 3, 0.14, 0.18, 0.02), M(0, h, 0.03));
}

/** A cast-iron lantern on a post: stepped foot, slim shaft with rings, glazed lamp with a hipped cap. 2.45 m tall. */
export function lanternPost(add: Add, x: number, z: number) {
  const put = at(add, M(x, 0, z));
  put('trim', cyl(0.16, 0.2, 0.14, 12));
  put('iron', cyl(0.07, 0.12, 0.2, 10), M(0, 0.14, 0));
  put('iron', cyl(0.035, 0.05, 1.5, 8), M(0, 0.32, 0));
  for (const y of [0.42, 1.62]) put('iron', torus(0.055, 0.02, Math.PI * 2, 5, 12), M(0, y, 0, Math.PI / 2));
  put('iron', taper(0.1, 0.1, 0.1, 0.26, 0.26), M(0, 1.8, 0));
  put('glow', taper(0.2, 0.2, 0.32, 0.27, 0.27), M(0, 1.9, 0));
  for (const a of [-1, 1]) for (const b of [-1, 1]) put('iron', limb([a * 0.11, 1.9, b * 0.11], [a * 0.145, 2.22, b * 0.145], 0.014, 0.014, 4));
  put('iron', taper(0.36, 0.36, 0.17, 0.08, 0.08), M(0, 2.22, 0));
  put('gold', ball(0.045, 8, 6), M(0, 2.43, 0));
}

/** A slatted crate with a frame, standing at the origin. */
export function crate(add: Add, frame: THREE.Matrix4, s = 0.7, wood: Surface = 'wood') {
  const put = at(add, frame);
  put(wood, box(s * 0.94, s * 0.94, s * 0.94), M(0, s * 0.03, 0));
  const t = s * 0.1;
  for (const y of [0, s - t]) {
    for (const k of [-1, 1]) {
      put('darkWood', box(s, t, t), M(0, y, k * (s - t) * 0.5));
      put('darkWood', box(t, t, s - t * 2), M(k * (s - t) * 0.5, y, 0));
    }
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) put('darkWood', box(t, s - t * 2, t), M(a * (s - t) * 0.5, t, b * (s - t) * 0.5));
}

/** A coopered barrel standing at the origin. */
export function barrel(add: Add, frame: THREE.Matrix4, h = 0.9) {
  const put = at(add, frame);
  put('wood', turned([[0.26, 0], [0.32, h * 0.25], [0.345, h * 0.5], [0.32, h * 0.75], [0.26, h]], 14));
  put('darkWood', cyl(0.25, 0.25, 0.02, 14), M(0, h - 0.03, 0));
  for (const [y, r] of [[0.12, 0.3], [0.34, 0.34], [0.66, 0.34], [0.88, 0.3]]) put('iron', torus(r, 0.016, Math.PI * 2, 4, 16), M(0, h * y, 0, Math.PI / 2));
}

/** Split-rail fence through the points, with posts every couple of metres. */
export function railFence(add: Add, points: [number, number][]) {
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.7));
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n;
      const z = az + ((bz - az) * k) / n;
      if (k || !i) add('darkWood', cyl(0.05, 0.07, 0.95, 6), M(x, 0, z, 0.03 * Math.sin(x * 7), x, 0.04 * Math.sin(z * 5)));
      if (k === n) break;
      const nx = ax + ((bx - ax) * (k + 1)) / n;
      const nz = az + ((bz - az) * (k + 1)) / n;
      for (const y of [0.38, 0.74]) add('wood', limb([x, y + 0.04 * Math.sin(x * 3 + y), z], [nx, y + 0.04 * Math.sin(nx * 3 + y), nz], 0.04, 0.035, 5));
    }
  }
}

/** A stone urn on a foot; put a shrub in it at `URN_TOP`. */
export const URN_TOP = 0.62;
export function urn(add: Add, frame: THREE.Matrix4) {
  const put = at(add, frame);
  put('trim', box(0.42, 0.1, 0.42));
  put('trim', turned([[0.17, 0.1], [0.1, 0.18], [0.13, 0.24], [0.27, 0.38], [0.3, 0.5], [0.27, 0.56], [0.35, 0.62], [0.3, 0.63]], 16));
  put('soil', cyl(0.29, 0.29, 0.02, 14), M(0, 0.58, 0));
}

/** A clipped box hedge with rounded shoulders, `w` long. */
export function hedge(add: Add, frame: THREE.Matrix4, w: number, h = 0.7, d = 0.7) {
  const put = at(add, frame);
  put('leaf', softBox(w, h, d, 0.16, 2));
  put('leaf', ball(0.44, 12, 8), M(-w / 2 + 0.2, h * 0.86, 0));
  put('leaf', ball(0.44, 12, 8), M(w / 2 - 0.2, h * 0.86, 0));
}

type P3 = [number, number, number];
export type Pose = { handL: P3; elbowL: P3; handR: P3; elbowR: P3 };

/**
 * A standing person about 3.1 units tall with the soles at the origin, facing +z: boots, trousers with a stride,
 * a waisted torso, bent arms and a head with a face. Made for statues, so it takes one surface.
 */
export function figure(add: Add, s: Surface, pose: Pose, { legs = true } = {}) {
  if (legs) {
    for (const k of [-1, 1]) {
      const fz = k * 0.12;
      add(s, softBox(0.26, 0.16, 0.5, 0.06, 2), M(k * 0.24, 0, fz + 0.08, 0, k * 0.16, 0));
      add(s, limb([k * 0.24, 0.1, fz], [k * 0.23, 0.78, fz * 0.9 + 0.05], 0.13, 0.17, 10));
      add(s, ball(0.175, 10, 8), M(k * 0.23, 0.78, fz * 0.9 + 0.05));
      add(s, limb([k * 0.23, 0.78, fz * 0.9 + 0.05], [k * 0.17, 1.5, 0], 0.17, 0.23, 10));
    }
    add(s, ball(0.36, 14, 8), M(0, 1.5, 0, 0, 0, 0, 1, 0.62, 0.72));
  }
  add(s, turned([[0.33, 1.42], [0.31, 1.62], [0.36, 1.95], [0.42, 2.2], [0.38, 2.4], [0.2, 2.52], [0.12, 2.56]], 18), M(0, 0, 0, 0, 0, 0, 1, 1, 0.68));
  const arm = (shoulder: P3, elbow: P3, hand: P3) => {
    add(s, ball(0.18, 12, 8), M(...shoulder));
    add(s, limb(shoulder, elbow, 0.155, 0.12, 10));
    add(s, ball(0.122, 10, 8), M(...elbow));
    add(s, limb(elbow, hand, 0.118, 0.085, 10));
    add(s, ball(0.12, 10, 8), M(hand[0], hand[1], hand[2], 0, 0, 0, 0.9, 1.1, 0.8));
  };
  arm([-0.42, 2.3, 0], pose.elbowL, pose.handL);
  arm([0.42, 2.3, 0], pose.elbowR, pose.handR);
  add(s, limb([0, 2.48, 0], [0, 2.72, 0.02], 0.13, 0.12, 10));
  add(s, ball(0.25, 16, 12), M(0, 2.9, 0.02, 0, 0, 0, 0.88, 1.12, 0.96));
  add(s, limb([0, 2.94, 0.24], [0, 2.84, 0.3], 0.025, 0.045, 6));
  for (const k of [-1, 1]) {
    add(s, ball(0.06, 8, 6), M(k * 0.22, 2.88, 0.02, 0, 0, 0, 0.5, 1, 0.8));
    add(s, limb([k * 0.15, 2.97, 0.2], [k * 0.05, 2.96, 0.25], 0.02, 0.02, 5));
  }
}
