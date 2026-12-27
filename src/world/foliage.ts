// Tree and shrub shapes: kinds, branched trunks, leaf-card canopies and their solid cores.
// Kept apart from Trees.tsx so the meadow shrubs in Details can reuse them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { palette, rng } from './layout';
import { foliageFillMap, leafClusterMap } from './foliageTextures';
import { waterLight } from './waterLight';
import type { Tier } from '../store';

/** Share of leaf cards drawn per tier; the solid core behind them keeps a thinner canopy looking full. */
const CARD_SHARE: Record<Tier, number> = { low: 0.42, medium: 0.7, high: 1 };

// ---------- shapes ----------

export type Blob = { c: [number, number, number]; r: number; squash?: number };
export type Kind = {
  name: string;
  weight: number;
  /** trunk height, bottom and top radius, and branches as [height on trunk, yaw, tilt, length] */
  trunk: { h: number; r0: number; r1: number; lean: number; branches: [number, number, number, number][] };
  canopy: { blobs: Blob[]; cards: number; size: number } | { tiers: number; bottom: number; top: number; radius: number; cards: number; size: number };
  /** leaf colours picked per card; the instance colour only nudges lightness per tree */
  colors: string[];
  bark: string;
  texture: 'leaves' | 'blossoms' | 'needles';
  /** height the ambient leaves fall from, and whether this kind drops any */
  leafY: number;
  sheds: boolean;
};

export const kinds: Kind[] = [
  {
    name: 'oak',
    weight: 0.3,
    trunk: { h: 1.9, r0: 0.2, r1: 0.12, lean: 0.06, branches: [[1.3, 0.4, 0.8, 0.9], [1.5, 2.6, 0.9, 0.8], [1.7, 4.4, 0.7, 0.7]] },
    canopy: { blobs: [{ c: [0, 2.55, 0], r: 1.15 }, { c: [0.75, 2.25, 0.3], r: 0.8 }, { c: [-0.65, 2.3, -0.4], r: 0.85 }, { c: [0.1, 3.15, -0.1], r: 0.75 }, { c: [-0.2, 2.2, 0.7], r: 0.7 }], cards: 330, size: 0.78 },
    colors: ['#5E9A42', '#74A84A', '#4A8238', '#8DB855'],
    bark: '#8A6242',
    texture: 'leaves',
    leafY: 2.4,
    sheds: true,
  },
  {
    name: 'autumn',
    weight: 0.2,
    trunk: { h: 1.7, r0: 0.18, r1: 0.11, lean: 0.08, branches: [[1.2, 1.1, 0.85, 0.8], [1.45, 3.9, 0.8, 0.75]] },
    canopy: { blobs: [{ c: [0, 2.4, 0], r: 1.1 }, { c: [0.55, 2.95, 0.2], r: 0.72 }, { c: [-0.55, 2.15, 0.4], r: 0.78 }, { c: [0.45, 2.0, -0.55], r: 0.7 }], cards: 290, size: 0.76 },
    colors: ['#F5B83D', '#E9A93A', '#E8873A', '#F2C94C', '#D9722F'],
    bark: '#7A5639',
    texture: 'leaves',
    leafY: 2.3,
    sheds: true,
  },
  {
    name: 'sakura',
    weight: 0.15,
    trunk: { h: 1.6, r0: 0.17, r1: 0.1, lean: 0.12, branches: [[1.1, 0.2, 1.0, 1.0], [1.3, 2.3, 1.05, 0.95], [1.45, 4.3, 0.95, 0.85]] },
    canopy: { blobs: [{ c: [0, 2.35, 0], r: 1.25, squash: 0.72 }, { c: [0.85, 2.15, 0.1], r: 0.8, squash: 0.8 }, { c: [-0.75, 2.2, 0.35], r: 0.82, squash: 0.8 }, { c: [0.1, 2.25, -0.8], r: 0.75, squash: 0.8 }], cards: 300, size: 0.62 },
    colors: ['#F4A6B8', '#F7C3CF', '#F18FA8', '#FCE1E7'],
    bark: '#6B4A3C',
    texture: 'blossoms',
    leafY: 2.2,
    sheds: true,
  },
  {
    name: 'pine',
    weight: 0.2,
    trunk: { h: 3.4, r0: 0.18, r1: 0.06, lean: 0.02, branches: [] },
    canopy: { tiers: 11, bottom: 0.7, top: 3.85, radius: 1.4, cards: 300, size: 1 },
    colors: ['#4A8049', '#5C9150', '#3F7342', '#6C9E58'],
    bark: '#6E4B33',
    texture: 'needles',
    leafY: 0,
    sheds: false,
  },
  {
    name: 'bush',
    weight: 0.15,
    trunk: { h: 0.35, r0: 0.08, r1: 0.05, lean: 0, branches: [] },
    canopy: { blobs: [{ c: [0, 0.6, 0], r: 0.78 }, { c: [0.55, 0.48, 0.2], r: 0.55 }, { c: [-0.5, 0.5, -0.2], r: 0.58 }, { c: [0.05, 0.45, 0.6], r: 0.5 }], cards: 140, size: 0.6 },
    colors: ['#4E8C47', '#5E9E50', '#6BAA5C'],
    bark: palette.woodDark,
    texture: 'leaves',
    leafY: 0,
    sheds: false,
  },
];

/** Tapered, slightly bent trunk plus a few branches reaching up into the canopy. */
export function trunkGeometry(k: Kind) {
  const { h, r0, r1, lean, branches } = k.trunk;
  const main = new THREE.CylinderGeometry(r1, r0, h, 10, 8).translate(0, h / 2, 0);
  const p = main.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    // gentle S-bend and a flared root
    p.setX(i, p.getX(i) + Math.sin((y / h) * Math.PI) * lean);
    // five roots spreading out at the foot
    const root = Math.max(0, 0.45 - y) / 0.45;
    const flare = 1 + root * root * (0.75 + 0.55 * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 5 + 1));
    p.setX(i, p.getX(i) * flare);
    p.setZ(i, p.getZ(i) * flare);
  }
  main.computeVertexNormals();
  const parts: THREE.BufferGeometry[] = [main];
  for (const [at, yaw, tilt, len] of branches) {
    const b = new THREE.CylinderGeometry(r1 * 0.3, r1 * 0.8, len, 6, 4).translate(0, len / 2, 0);
    // branches curve upwards, towards the light
    const bp = b.getAttribute('position');
    for (let i = 0; i < bp.count; i++) bp.setZ(i, bp.getZ(i) - (bp.getY(i) / len) ** 2 * len * 0.22);
    b.computeVertexNormals();
    b.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, yaw, 0, 'YXZ')));
    b.translate(Math.sin((at / h) * Math.PI) * lean, at, 0);
    parts.push(b);
  }
  return mergeGeometries(parts)!;
}

/**
 * Canopy of leaf cards: small alpha-tested quads scattered through a few overlapping volumes. Each vertex's
 * normal points out from its volume's centre, so the canopy shades like one soft rounded mass instead of a
 * spiky mess of flat cards. Vertex colours carry the leaf hue and a little baked occlusion (darker deep inside
 * and underneath).
 */
export function canopyGeometry(k: Kind, seed: number) {
  const r = rng(seed);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const colors = k.colors.map((c) => new THREE.Color(c));
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const corners = [[-0.5, -0.5, 0, 0], [0.5, -0.5, 1, 0], [0.5, 0.5, 1, 1], [-0.5, 0.5, 0, 1]];

  const card = (x: number, y: number, z: number, centre: THREE.Vector3, radius: number, size: number) => {
    q.setFromEuler(e.set(r() * Math.PI * 2, r() * Math.PI * 2, r() * Math.PI * 2));
    const base = pos.length / 3;
    const c = colors[Math.floor(r() * colors.length)];
    for (const [cx, cy, u, w] of corners) {
      v.set(cx * size, cy * size, 0).applyQuaternion(q).add(new THREE.Vector3(x, y, z));
      pos.push(v.x, v.y, v.z);
      n.copy(v).sub(centre).normalize().lerp(new THREE.Vector3(0, 1, 0), 0.35).normalize();
      nor.push(n.x, n.y, n.z);
      uv.push(u, w);
      // occlusion: deeper and lower in the volume is darker
      const out = Math.min(v.distanceTo(centre) / radius, 1.2);
      const up = THREE.MathUtils.clamp((v.y - centre.y) / radius, -1, 1);
      const ao = 0.45 + 0.4 * out + 0.2 * up;
      col.push(c.r * ao, c.g * ao, c.b * ao);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  /** A fir branch: a card with its base at the trunk, its tip along `dir`, rolled about that axis by `roll`. */
  const frond = (y: number, yaw: number, droop: number, len: number, roll: number, shade: number) => {
    const dir = new THREE.Vector3(Math.cos(yaw) * Math.cos(droop), Math.sin(droop), Math.sin(yaw) * Math.cos(droop));
    const flat = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
    const across = flat.multiplyScalar(Math.cos(roll)).addScaledVector(new THREE.Vector3(0, 1, 0), Math.sin(roll));
    const base = pos.length / 3;
    const c = colors[Math.floor(r() * colors.length)];
    for (const [cx, , u, w] of corners) {
      // the tip sags a little more than the branch itself
      v.set(0, y - w * len * 0.08, 0).addScaledVector(dir, len * (0.04 + w * 0.96)).addScaledVector(across, cx * len * 0.72);
      pos.push(v.x, v.y, v.z);
      n.set(Math.cos(yaw), 0.95, Math.sin(yaw)).addScaledVector(across, cx * 0.7).normalize();
      nor.push(n.x, n.y, n.z);
      uv.push(u, w);
      // dark by the trunk, fresh growth at the tips
      const ao = shade * (0.5 + 0.6 * w);
      col.push(c.r * ao, c.g * ao, c.b * ao);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const cv = k.canopy;
  if ('blobs' in cv) {
    const total = cv.blobs.reduce((a, b) => a + b.r ** 2, 0);
    for (const b of cv.blobs) {
      const centre = new THREE.Vector3(...b.c);
      const count = Math.round((cv.cards * b.r ** 2) / total);
      for (let i = 0; i < count; i++) {
        // mostly near the surface (that's what the camera sees), biased upward
        const dir = new THREE.Vector3(r() * 2 - 1, r() * 1.6 - 0.5, r() * 2 - 1).normalize();
        const d = b.r * (0.55 + 0.5 * Math.sqrt(r()));
        card(centre.x + dir.x * d, centre.y + dir.y * d * (b.squash ?? 1), centre.z + dir.z * d, centre, b.r, cv.size * (0.8 + r() * 0.45));
      }
    }
  } else {
    // pine: whorls of branches, long and drooping at the bottom, short and reaching up at the top
    const rows = Array.from({ length: cv.tiers }, (_, t) => 1.25 - (t / (cv.tiers - 1)) * 0.75);
    const perWeight = cv.cards / 2 / rows.reduce((a, b) => a + b, 0);
    rows.forEach((weight, t) => {
      const f = t / (cv.tiers - 1);
      const branches = Math.max(5, Math.round(weight * perWeight));
      const reach = cv.size * (0.22 + cv.radius * (1 - f) ** 0.9);
      for (let i = 0; i < branches; i++) {
        const yaw = ((i + r() * 0.5) / branches) * Math.PI * 2 + t * 1.3;
        const y = cv.bottom + (cv.top - cv.bottom) * f + (r() - 0.5) * 0.16;
        const len = reach * (0.82 + r() * 0.3);
        const droop = -0.38 + f * 0.85 + (r() - 0.5) * 0.16;
        const shade = 0.85 + r() * 0.25;
        // two cards in a shallow V, so a branch has body from the side as well
        frond(y, yaw, droop, len, 0.5, shade);
        frond(y, yaw, droop, len, -0.5, shade);
      }
    });
    // the leading shoot
    for (let i = 0; i < 4; i++) frond(cv.top - 0.05, (i / 4) * Math.PI * 2, 1.25, 0.45, 0, 1.05);
  }

  // Shuffle the cards, so drawing only the first part of the index (lower tiers) thins the canopy evenly.
  const cards = index.length / 6;
  for (let i = cards - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    for (let k = 0; k < 6; k++) [index[i * 6 + k], index[j * 6 + k]] = [index[j * 6 + k], index[i * 6 + k]];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  return g;
}

/** Draw only a tier's share of a shuffled card canopy. */
export function setCardShare(g: THREE.BufferGeometry, tier: Tier) {
  const cards = g.getIndex()!.count / 6;
  g.setDrawRange(0, Math.round(cards * CARD_SHARE[tier]) * 6);
}

/**
 * Solid, smooth inner volumes in a deep shade of the leaf colour. Seen through the gaps between cards they read as
 * dense foliage in shadow instead of letting the ground show through, and they give the canopy a solid shadow.
 */
export function coreGeometry(k: Kind) {
  const deep = k.colors.map((c) => new THREE.Color(c)).reduce((a, c) => (c.getHSL({ h: 0, s: 0, l: 0 }).l < a.getHSL({ h: 0, s: 0, l: 0 }).l ? c : a));
  const parts: THREE.BufferGeometry[] = [];
  const cv = k.canopy;
  if ('blobs' in cv) {
    for (const b of cv.blobs) {
      // lumpy, so a gap between the leaves never shows the outline of a ball
      const blob = new THREE.IcosahedronGeometry(b.r * 0.7, 1);
      const bp = blob.getAttribute('position');
      const v = new THREE.Vector3();
      for (let i = 0; i < bp.count; i++) {
        v.fromBufferAttribute(bp, i);
        const lump = 1 + 0.13 * Math.sin(v.x * 7 + b.c[0] * 5) * Math.sin(v.y * 6 + 1) + 0.1 * Math.sin(v.z * 8 + b.c[2] * 7);
        bp.setXYZ(i, v.x * lump, v.y * lump, v.z * lump);
      }
      parts.push(blob.scale(1, b.squash ?? 1, 1).translate(...b.c));
    }
  } else {
    // stacked cones well inside the branches: shade between them, and the tree's shadow
    const cones = 5;
    for (let t = 0; t < cones; t++) {
      const f = t / (cones - 1);
      const y0 = cv.bottom + (cv.top - cv.bottom) * f * 0.8 - 0.1;
      const tierH = ((cv.top - cv.bottom) / cones) * 1.5;
      parts.push(new THREE.ConeGeometry(cv.radius * (1 - f * 0.8) * 0.62, tierH, 9, 1).translate(0, y0 + tierH / 2, 0));
    }
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()))!;
  const p = g.getAttribute('position');
  const col: number[] = [];
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < p.count; i++) {
    minY = Math.min(minY, p.getY(i));
    maxY = Math.max(maxY, p.getY(i));
  }
  for (let i = 0; i < p.count; i++) {
    // darker underneath, like the shade inside a real canopy
    // kept well below the leaf colour so a core seen through the gaps reads as shade, not as a smooth plastic ball
    const f = 0.5 + 0.45 * ((p.getY(i) - minY) / (maxY - minY || 1));
    col.push(deep.r * f, deep.g * f, deep.b * f);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/**
 * Finish the leaf cards' shading: clean edges, leaves that survive being far away, and sunlight shining through them.
 * Call from onBeforeCompile.
 */
export function leafShading(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.uniforms.uSun = waterLight.uSun;
  shader.uniforms.uSunColor = waterLight.uSunColor;
  shader.fragmentShader = ('uniform vec3 uSun;\nuniform vec3 uSunColor;\n' + shader.fragmentShader)
    .replace(
      '#include <map_fragment>',
      `#include <map_fragment>
// the transparent texels are black: divide them out again, or every leaf gets a dark outline
diffuseColor.rgb /= max(sampledDiffuseColor.a, 0.35);
// smaller mips average thin leaves away; raise alpha with the mip level so the canopy keeps its density
float texels = max(length(fwidth(vMapUv)) * 256.0, 1.0);
diffuseColor.a *= 1.0 + min(log2(texels), 4.0) * 0.22;`,
    )
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
float through = pow(max(dot(-normalize(vViewPosition), normalize((viewMatrix * vec4(uSun, 0.0)).xyz)), 0.0), 3.0);
totalEmissiveRadiance += diffuseColor.rgb * uSunColor * (0.05 + through * 0.5);`,
    );
}

/** A static leaf-card shrub (cards + solid core) for undergrowth elsewhere in the world. */
export function shrubParts() {
  const kind = kinds[kinds.length - 1];
  const map = leafClusterMap();
  const cardMaterial = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, roughness: 0.85 });
  cardMaterial.onBeforeCompile = leafShading;
  return {
    cards: canopyGeometry(kind, 404),
    core: coreGeometry(kind),
    cardMaterial,
    coreMaterial: new THREE.MeshStandardMaterial({ map: foliageFillMap(), vertexColors: true, roughness: 0.95 }),
  };
}
