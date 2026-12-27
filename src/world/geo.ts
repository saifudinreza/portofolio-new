import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** Merge geometries (indexed or not) into one non-indexed geometry that keeps only position and normal (and uv, if asked). The parts are disposed. */
export function mergeParts(parts: THREE.BufferGeometry[], withUv = false) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const total = flat.reduce((n, g) => n + g.getAttribute('position').count, 0);
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const uv = new Float32Array(withUv ? total * 2 : 0);
  let o = 0;
  for (const g of flat) {
    position.set(g.getAttribute('position').array as Float32Array, o * 3);
    normal.set(g.getAttribute('normal').array as Float32Array, o * 3);
    if (withUv) uv.set(g.getAttribute('uv').array as Float32Array, o * 2);
    o += g.getAttribute('position').count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  if (withUv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

/**
 * A pile of shapes that will share one material: each `add` copies a geometry, moves it with a matrix, and `merged()`
 * turns the whole pile into one geometry, so a whole monument made of many shapes costs one draw call per material.
 */
export class Parts {
  private list: THREE.BufferGeometry[] = [];
  add(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4) {
    this.list.push(geometry.clone().applyMatrix4(matrix));
  }
  get empty() {
    return this.list.length === 0;
  }
  merged() {
    return mergeParts(this.list.splice(0));
  }
}

/** Matrix from a position, an Euler rotation (x, y, z) and a scale (one number or three). */
export const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

/** Handy shapes that stand on y = 0 (so they can be placed by their base). */
export const shapes = {
  box: (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0),
  cyl: (rTop: number, rBottom: number, h: number, seg = 16) => new THREE.CylinderGeometry(rTop, rBottom, h, seg).translate(0, h / 2, 0),
  cone: (r: number, h: number, seg = 16) => new THREE.ConeGeometry(r, h, seg).translate(0, h / 2, 0),
  ball: (r: number, wSeg = 14, hSeg = 10) => new THREE.SphereGeometry(r, wSeg, hSeg),
  torus: (r: number, tube: number, arc = Math.PI * 2, rSeg = 8, tSeg = 24) => new THREE.TorusGeometry(r, tube, rSeg, tSeg, arc),
};

const ROUND = ['CylinderGeometry', 'ConeGeometry', 'SphereGeometry', 'LatheGeometry', 'TorusGeometry', 'CapsuleGeometry'];
/** Circumference as a whole number of 2 m texture tiles, so the pattern closes without a seam (small things are left alone). */
const wrap = (c: number) => (c < 1.2 ? c : Math.max(2, Math.round(c / 2) * 2));

/** For round shapes: how many metres their own 0..1 uvs cover around and along. */
function roundSize(g: THREE.BufferGeometry): [number, number] | null {
  if (!ROUND.includes(g.type)) return null;
  const p = (g as unknown as { parameters: Record<string, number> & { points: THREE.Vector2[] } }).parameters;
  const around = (r: number, share = 1) => wrap(Math.PI * 2 * r * share);
  switch (g.type) {
    case 'CylinderGeometry':
      return p.radialSegments < 8 ? null : [around(Math.max(p.radiusTop, p.radiusBottom), p.thetaLength / (Math.PI * 2)), Math.hypot(p.height, p.radiusTop - p.radiusBottom)];
    case 'ConeGeometry':
      return p.radialSegments < 8 ? null : [around(p.radius), Math.hypot(p.height, p.radius)];
    case 'SphereGeometry':
      return [around(p.radius, p.phiLength / (Math.PI * 2)), p.radius * p.thetaLength];
    case 'LatheGeometry':
      return [around(Math.max(...p.points.map((q) => q.x))), p.points.reduce((n, q, i) => (i ? n + q.distanceTo(p.points[i - 1]) : 0), 0)];
    case 'TorusGeometry':
      return [around(p.radius, p.arc / (Math.PI * 2)), Math.PI * 2 * p.tube];
    default:
      return [around(p.radius), p.height + Math.PI * p.radius];
  }
}

/**
 * A copy of `source` placed by `at`, non-indexed, with uvs in metres so a tiling texture has the same scale on every
 * part. Flat faces are mapped in their own plane, u level and v up the face; round ones keep their wrap-around uvs.
 * With `grain`, u follows the part's longest side instead.
 */
export function metreUv(source: THREE.BufferGeometry, at?: THREE.Matrix4, grain = false) {
  const g = source.index ? source.toNonIndexed() : source.clone();
  const size = new THREE.Vector3(1, 1, 1);
  if (at) size.setFromMatrixScale(at);
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const old = g.getAttribute('uv');
  const uv = new Float32Array(pos.count * 2);
  const round = roundSize(source);
  g.computeBoundingBox();
  const box = g.boundingBox!.getSize(new THREE.Vector3()).multiply(size);
  const long = box.y >= box.x && box.y >= box.z ? new THREE.Vector3(0, 1, 0) : box.x >= box.z ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const [e1, e2, n, u, v] = Array.from({ length: 5 }, () => new THREE.Vector3());
  for (let i = 0; i < pos.count; i += 3) {
    for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, i + k).multiply(size);
    n.crossVectors(e1.subVectors(p[1], p[0]), e2.subVectors(p[2], p[0]));
    if (n.lengthSq() < 1e-14) n.fromBufferAttribute(nor, i);
    n.normalize();
    const cap = (source.type === 'CylinderGeometry' || source.type === 'ConeGeometry') && Math.abs(n.y) > 0.999;
    if (round && !cap) {
      const swap = grain; // the grain of a round bar runs along it
      for (let k = 0; k < 3; k++) {
        const a = old.getX(i + k) * round[0];
        const b = old.getY(i + k) * round[1] * size.y;
        uv.set(swap ? [b, a] : [a, b], (i + k) * 2);
      }
      continue;
    }
    if (grain) u.copy(long).addScaledVector(n, -n.dot(long));
    if (!grain || u.lengthSq() < 0.04) u.set(n.z, 0, -n.x);
    if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
    u.normalize();
    v.crossVectors(n, u);
    for (let k = 0; k < 3; k++) uv.set([p[k].dot(u), p[k].dot(v)], (i + k) * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return at ? g.applyMatrix4(at) : g;
}

/** Flat-faced solid from triangles and quads (corners counter-clockwise from outside). */
function faceted(faces: [number, number, number][][]) {
  const position: number[] = [];
  const normal: number[] = [];
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = new THREE.Vector3();
  for (const face of faces) {
    for (let i = 1; i < face.length - 1; i++) {
      a.set(...face[0]);
      b.set(...face[i]);
      c.set(...face[i + 1]);
      n.crossVectors(b.clone().sub(a), c.clone().sub(a));
      if (n.lengthSq() < 1e-12) continue; // a side that has shrunk to a point
      n.normalize();
      for (const p of [a, b, c]) {
        position.push(p.x, p.y, p.z);
        normal.push(n.x, n.y, n.z);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}

/** Block on y = 0 whose top (tw x td) differs from its foot (w x d): plinths, obelisks, and hip roofs (td = 0 gives a ridge along x). */
export function taper(w: number, d: number, h: number, tw: number, td: number) {
  const ring = (a: number, b: number, y: number): [number, number, number][] => [[-a / 2, y, b / 2], [a / 2, y, b / 2], [a / 2, y, -b / 2], [-a / 2, y, -b / 2]];
  const lo = ring(w, d, 0);
  const hi = ring(tw, td, h);
  return faceted([...lo.map((p, i) => [p, lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]]), hi, [...lo].reverse()]);
}

/** Gable roof (or a tent) on y = 0: ridge along x, `w` long, `d` deep. */
export const gable = (w: number, d: number, h: number) => taper(w, d, h, w, 0);

/** A tapered round bar from `a` to `b`: limbs, branches, poles, ropes. */
export function limb(a: [number, number, number], b: [number, number, number], ra: number, rb = ra, seg = 8) {
  const from = new THREE.Vector3(...a);
  const dir = new THREE.Vector3(...b).sub(from);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(rb, ra, len, seg).translate(0, len / 2, 0);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())).translate(...a);
}

/** Smooth turned shape from a profile of [radius, height] points. */
export const turned = (profile: [number, number][], seg = 20) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);

/** Box with softened edges, standing on y = 0. */
export const softBox = (w: number, h: number, d: number, r = 0.03, seg = 1) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, Math.min(w, h, d) * 0.45)).translate(0, h / 2, 0);

/** Fluted column shaft that swells a little on its way up, standing on y = 0. */
export function flutedShaft(rTop: number, rBottom: number, h: number, flutes = 14) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, flutes * 4, 4, true).translate(0, h / 2, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const t = p.getY(i) / h;
    const k = (1 - 0.075 * Math.abs(Math.sin((a * flutes) / 2))) * (1 + 0.05 * Math.sin(t * Math.PI));
    p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}
