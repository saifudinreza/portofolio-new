import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { notMirrored } from './Mirror';
import { WORLD_SIZE, scaled, distanceToSegment, isClear, meadowField, rng, roadSegments } from './layout';
import { actors } from './actors';
import { windUniforms } from './wind';
import { waterLight } from './waterLight';
import { useStore, type Tier } from '../store';

const HALF = WORLD_SIZE / 2;
const MAX_STAMPS = 12;
// One instance is a tuft of seven slender, arching blades (21 triangles). Each blade has just two segments; the vertex
// shader still bends the tip with the wind.
const BLADES_PER_TUFT = 7;
// Tuned for the old 96 m island; the bigger one gets about 1.6x as many (not 2.25x) because every tuft is drawn every frame.
const TUFTS_FULL = scaled(19500, 0.5);
const TUFTS_COARSE = scaled(6200, 0.5);
const GRASS_DENSITY: Record<Tier, number> = { low: 0.6, medium: 0.8, high: 1 };
/** Blades drawn per tuft. On Low, more tufts of fewer blades cover the ground better than a few full ones. */
const GRASS_BLADES: Record<Tier, number> = { low: 3, medium: 6, high: BLADES_PER_TUFT };
/** Low also trims the blades a little: fewer grass pixels to shade, which is what low-end GPUs struggle with. */
const GRASS_HEIGHT: Record<Tier, number> = { low: 0.72, medium: 0.9, high: 1 };
/** Fewer tufts on lower tiers: each one fans out wider instead, so the lawn still covers the ground. */
const GRASS_SPREAD: Record<Tier, number> = { low: 1.5, medium: 1.2, high: 1 };
/** Tufts are wider than they were, so the jittered grid below (one tuft per cell) leaves no bare patch between them. */
const TUFT_SPREAD = 1.6;
/** Spacing of the jittered grid the meadow is planted on, metres. */
const CELL = 0.62;
const TRAIL_SECONDS = 2.2;
const TRAIL_SPACING = 0.9;
const textClear: [number, number, number][] = [
  [-6, 12, 3.5], // ABOUT ground text
  [6.5, 12, 3.5], // CONTACT ground text
];

/**
 * A tuft: blades fanned out around the centre, each leaning outwards. Vertex position.xz holds the blade's offset
 * from the tuft centre (rotated by the instance yaw in the shader), position.y the 0..1 height along the blade.
 * aShape = (height factor, tint shift, side) per blade, so a tuft is never one flat colour or one height; side runs
 * from -1 to 1 across the blade, for its rib and its rounded shading.
 */
function tuftGeometry() {
  const r = rng(7);
  const pos: number[] = [];
  const shape: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < BLADES_PER_TUFT; i++) {
    // every third direction in turn, so the first few blades alone already fan out all round
    const a = (((i * 3) % BLADES_PER_TUFT) / BLADES_PER_TUFT) * Math.PI * 2 + (r() - 0.5) * 0.7;
    const rho = (i === 0 ? 0.02 : 0.06 + r() * 0.13) * TUFT_SPREAD;
    const cx = Math.cos(a) * rho;
    const cz = Math.sin(a) * rho;
    const face = a + Math.PI / 2 + (r() - 0.5) * 0.9; // width axis, roughly across the outward direction
    const wx = Math.cos(face);
    const wz = Math.sin(face);
    const width = 0.03 + r() * 0.018; // half-width at the widest point, metres
    const hf = i === 0 ? 1.2 : 0.6 + r() * 0.55;
    const tint = (r() - 0.5) * 0.24;
    const lean = 0.07 + r() * 0.26;
    const lx = Math.cos(a) * lean;
    const lz = Math.sin(a) * lean;
    const base = pos.length / 3;
    for (const [h, w] of [[0, 0.75], [0.5, 1], [1, 0]] as const) {
      const k = h * h; // lean grows towards the tip
      const rows = h === 1 ? [0] : [-1, 1];
      for (const side of rows) {
        pos.push(cx + wx * width * w * side + lx * k, h, cz + wz * width * w * side + lz * k);
        shape.push(hf, tint, side);
        // mostly up, so blades are lit like the ground, but tipped outwards and rounded across the blade
        nor.push(Math.cos(a) * 0.35 * h + wx * side * 0.4, 1, Math.sin(a) * 0.35 * h + wz * side * 0.4);
      }
    }
    // rows: L0 R0 | L1 R1 | T
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aShape', new THREE.Float32BufferAttribute(shape, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Distance to the nearest road centreline. */
const roadDistance = (x: number, z: number) => Math.min(...roadSegments.map((seg) => distanceToSegment(x, z, seg)));

function scatter(target: number) {
  const r = rng(42);
  const blades = new Float32Array(target * 4);
  const tints = new Float32Array(target);
  let n = 0;
  /** Patches of fresh, deep and dry grass drift slowly across the island instead of changing tuft by tuft. */
  const patchTint = (x: number, z: number) => 0.5 + 0.5 * Math.sin(x * 0.11 + Math.sin(z * 0.13) * 1.7) * Math.cos(z * 0.09 - x * 0.05) + (r() - 0.5) * 0.25;
  const add = (x: number, z: number, height: number, tint: number) => {
    blades.set([x, z, r() * Math.PI * 2, height], n * 4);
    tints[n] = THREE.MathUtils.clamp(tint + (r() - 0.5) * 0.3, 0, 1);
    n++;
  };

  // Thick verges: grass bunches up along both edges of every road, where the wheels don't reach.
  const verge = Math.floor(target * 0.12);
  for (const [x1, z1, x2, z2] of roadSegments) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const nx = -(z2 - z1) / len;
    const nz = (x2 - x1) / len;
    for (let d = 0; d < len && n < verge; d += 0.45) {
      for (const side of [-1, 1]) {
        const off = 2.35 + r() * 0.9;
        const cx = x1 + ((x2 - x1) * d) / len + nx * side * off;
        const cz = z1 + ((z2 - z1) * d) / len + nz * side * off;
        const tint = r();
        for (let k = 0; k < 2 && n < verge; k++) {
          const x = cx + (r() - 0.5) * 0.6;
          const z = cz + (r() - 0.5) * 0.6;
          if (!isClear(x, z, 2.3) || textClear.some(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) < tr)) continue;
          add(x, z, 0.45 + r() * 0.45, tint);
        }
      }
    }
  }

  // Plant the meadow on a jittered grid (one tuft per cell, wobbled inside it) instead of dropping tufts at random:
  // random scatter always leaves bare holes next to piles, and the sand shows through the holes. The cells are then
  // shuffled, because the density setting draws only the first N tufts and that must thin the lawn evenly.
  const cells: [number, number][] = [];
  for (let gx = -HALF + 0.5; gx < HALF - 0.5; gx += CELL) for (let gz = -HALF + 0.5; gz < HALF - 0.5; gz += CELL) cells.push([gx, gz]);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  for (const [gx, gz] of cells) {
    if (n >= target) break;
    const x = gx + r() * CELL;
    const z = gz + r() * CELL;
    if (!isClear(x, z, 2.3) || textClear.some(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) < tr)) continue;
    // low-frequency field: lusher, taller patches and slightly thinner ones, but never bare
    const field = meadowField(x, z);
    if (r() > 0.82 + 0.18 * field) continue;
    // the edge of the road thins out: sparser and shorter next to the dirt, full meadow further away
    const rd = roadDistance(x, z);
    if (rd < 3.6 && r() > (rd - 2.3) / 1.3) continue;
    // taller in lush patches and in open meadow away from the roads
    const open = Math.min(1, Math.max(0, (rd - 3) / 8));
    add(x, z, 0.32 + r() * 0.5 * (0.6 + field * 0.6) + open * 0.18, patchTint(x, z));
  }
  return { blades: blades.subarray(0, n * 4), tints: tints.subarray(0, n), count: n };
}

/** Side of a grass patch in metres. */
const PATCH = 18;

/**
 * Split the meadow into square patches, each its own draw call with its own bounds, so the ones outside the view are
 * skipped. As one mesh, the whole island's grass went through the vertex shader every frame, mostly off screen.
 */
function patchwork({ blades, tints, count }: { blades: Float32Array; tints: Float32Array; count: number }) {
  const cells = new Map<string, number[]>();
  for (let i = 0; i < count; i++) {
    const key = `${Math.floor(blades[i * 4] / PATCH)},${Math.floor(blades[i * 4 + 1] / PATCH)}`;
    const list = cells.get(key);
    if (list) list.push(i);
    else cells.set(key, [i]);
  }
  const tuft = tuftGeometry();
  return [...cells].map(([key, list]) => {
    const b = new Float32Array(list.length * 4);
    const t = new Float32Array(list.length);
    list.forEach((from, to) => {
      b.set(blades.subarray(from * 4, from * 4 + 4), to * 4);
      t[to] = tints[from];
    });
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(tuft.index);
    for (const [name, attribute] of Object.entries(tuft.attributes)) geometry.setAttribute(name, attribute);
    geometry.setAttribute('aBlade', new THREE.InstancedBufferAttribute(b, 4));
    geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(t, 1));
    const [cx, cz] = key.split(',').map((v) => (Number(v) + 0.5) * PATCH);
    // a tuft leans and fans out up to about a metre past its root
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, 0.5, cz), PATCH * Math.SQRT1_2 + 1.5);
    return { geometry, count: list.length };
  });
}

const vertexHead = /* glsl */ `
uniform float uTime;
uniform float uHeight;
uniform float uSpread;
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform vec4 uStamps[${MAX_STAMPS}];
attribute vec4 aBlade; // tuft root x, root z, yaw, height
attribute float aTint;
attribute vec3 aShape; // per blade: height factor, tint shift, side
varying float vH;
varying float vTint;
varying float vSide;
`;

const vertexBody = /* glsl */ `
float h = position.y;
vec2 root = aBlade.xy;
float height = aBlade.w * uHeight * aShape.x;
vec2 rot = vec2(cos(aBlade.z), sin(aBlade.z));
vec2 offset = vec2(rot.x * position.x - rot.y * position.z, rot.y * position.x + rot.x * position.z) * uSpread;

vec2 windDir = uWindDir;
float gust = sin(uTime * 0.9 - dot(root, windDir) * 0.22) * 0.5 + 0.5;
float flutter = sin(uTime * 3.1 + aBlade.z * 9.0 + root.x * 1.3) + 0.5 * sin(uTime * 4.7 + root.y * 2.1);
vec2 bend = (windDir * (0.1 + 0.32 * gust * gust) + vec2(-windDir.y, windDir.x) * flutter * 0.05) * uWindStrength;

vec2 push = vec2(0.0);
for (int i = 0; i < ${MAX_STAMPS}; i++) {
  vec4 s = uStamps[i];
  if (s.z <= 0.0) continue;
  vec2 d = root - s.xy;
  float dist = length(d);
  float f = (1.0 - smoothstep(s.z * 0.45, s.z, dist)) * s.w;
  push += d / max(dist, 0.001) * f;
}
float pushAmt = min(length(push), 1.0);
bend = mix(bend, push * 1.5, pushAmt);

float b = min(length(bend), 1.3);
float curve = h * h;
vec3 transformed = vec3(
  root.x + offset.x + bend.x * curve * height,
  h * height * (1.0 - 0.45 * b * b * h),
  root.y + offset.y + bend.y * curve * height
);
vH = h;
vTint = clamp(aTint + aShape.y, 0.0, 1.0);
vSide = aShape.z;
vNormal = normalize(normalMatrix * vec3(rot.x * normal.x - rot.y * normal.z + bend.x * h * 0.4, normal.y, rot.y * normal.x + rot.x * normal.z + bend.y * h * 0.4));
`;

const fragmentHead = /* glsl */ `
varying float vH;
varying float vTint;
varying float vSide;
uniform vec3 uSun;
uniform vec3 uSunColor;
`;

// Dark, shaded roots to bright tips; each clump's tint picks between fresh green, deep green and dry straw.
const fragmentColor = /* glsl */ `
vec3 grassBase = mix(vec3(0.035, 0.1, 0.03), vec3(0.08, 0.13, 0.035), vTint);
vec3 fresh = vec3(0.31, 0.5, 0.09);
vec3 deep = vec3(0.13, 0.33, 0.07);
vec3 straw = vec3(0.6, 0.52, 0.2);
vec3 grassTip = vTint < 0.8 ? mix(deep, fresh, vTint / 0.8) : mix(fresh, straw, (vTint - 0.8) / 0.2);
float t = smoothstep(0.0, 1.0, vH);
vec4 diffuseColor = vec4(mix(grassBase, grassTip, t * (1.35 - 0.35 * t)), opacity);
// a paler rib down the middle, and tips that start to dry out
diffuseColor.rgb *= 0.9 + 0.22 * (1.0 - smoothstep(0.0, 0.35, abs(vSide)));
diffuseColor.rgb = mix(diffuseColor.rgb, straw, smoothstep(0.75, 1.0, vH) * 0.18);
`;

// Looking towards the sun, light shines through the upper half of the blades.
const fragmentGlow = /* glsl */ `#include <emissivemap_fragment>
float through = pow(max(dot(-normalize(vViewPosition), normalize((viewMatrix * vec4(uSun, 0.0)).xyz)), 0.0), 3.0);
totalEmissiveRadiance += diffuseColor.rgb * uSunColor * through * vH * 0.6;
`;

export function Grass() {
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const trail = useRef<{ x: number; z: number; r: number; t: number }[]>([]);
  const lastDrop = useRef(new Map<object, { x: number; z: number }>());

  const tier = useStore((st) => st.tier);

  const { patches, material, uniforms } = useMemo(() => {
    const patches = patchwork(scatter(coarse ? TUFTS_COARSE : TUFTS_FULL));

    const uniforms = {
      uTime: { value: 0 },
      uHeight: { value: 1 },
      uSpread: { value: 1 },
      ...windUniforms,
      uSun: waterLight.uSun,
      uSunColor: waterLight.uSunColor,
      uStamps: { value: Array.from({ length: MAX_STAMPS }, () => new THREE.Vector4()) },
    };
    const material = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = vertexHead + shader.vertexShader.replace('#include <begin_vertex>', vertexBody);
      shader.fragmentShader = (fragmentHead + shader.fragmentShader)
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', fragmentColor)
        .replace('#include <emissivemap_fragment>', fragmentGlow)
        // blades are lit like the ground on both faces, so ignore the back-face normal flip
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );\nnonPerturbedNormal = normal;');
    };
    return { patches, material, uniforms };
  }, [coarse]);

  // Blades were scattered one random tuft at a time, so drawing only the first N of a patch thins it evenly.
  useEffect(() => {
    for (const p of patches) {
      p.geometry.instanceCount = Math.round(p.count * GRASS_DENSITY[tier]);
      p.geometry.setDrawRange(0, GRASS_BLADES[tier] * 9); // three triangles a blade
    }
    uniforms.uHeight.value = GRASS_HEIGHT[tier];
    uniforms.uSpread.value = GRASS_SPREAD[tier];
  }, [patches, tier, uniforms]);

  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    uniforms.uTime.value = now;
    const stamps = uniforms.uStamps.value;
    let i = 0;

    for (const a of actors) {
      if (a.radius <= 0 || i >= MAX_STAMPS) continue;
      stamps[i++].set(a.x, a.z, a.radius, 1);
      const last = lastDrop.current.get(a);
      if (!last || Math.hypot(a.x - last.x, a.z - last.z) > TRAIL_SPACING) {
        lastDrop.current.set(a, { x: a.x, z: a.z });
        trail.current.push({ x: a.x, z: a.z, r: a.radius, t: now });
      }
    }

    trail.current = trail.current.filter((s) => now - s.t < TRAIL_SECONDS);
    // newest trail stamps first, so a long trail fades from its tail when slots run out
    for (let k = trail.current.length - 1; k >= 0 && i < MAX_STAMPS; k--) {
      const s = trail.current[k];
      const life = 1 - (now - s.t) / TRAIL_SECONDS;
      stamps[i++].set(s.x, s.z, s.r, life * life * (3 - 2 * life));
    }
    while (i < MAX_STAMPS) stamps[i++].set(0, 0, 0, 0);
  });

  return (
    <group ref={notMirrored}>
      {patches.map((p, i) => (
        <mesh key={i} geometry={p.geometry} material={material} receiveShadow />
      ))}
    </group>
  );
}
