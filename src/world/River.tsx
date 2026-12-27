import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BallCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { mirrorGlsl, mirrorOnto, mirrorUniforms, notMirrored } from './Mirror';
import { shade } from './shading';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RIVER_BANK, RIVER_HALF_WIDTH, RIVER_WATER, WORLD_SIZE, bridge, distanceToSegment, inRiver, palette, riverBedHeight, riverPath, rng, roadSegments, terrainHeight, type RiverPoint } from './layout';
import { SEA_LEVEL } from './Atmosphere';
import { actors, type Actor } from './actors';
import { splash } from '../ui/sound';
import { mossyStoneMaterial, rockGeometry } from './stone';
import { shareUniforms, waterLight, waterLightGlsl } from './waterLight';
import { causticGlsl, causticMap, pebbleMap, waterMaps, waterSurfaceGlsl } from './waterTextures';
import { useStore, type Tier } from '../store';

const HALF = WORLD_SIZE / 2;
const H = RIVER_HALF_WIDTH;
const MAX_DROPS = 70;
const FLOW_SPEED = 0.9; // m/s, visual only
/** Metres from the centreline where the water's surface meets the sloping bank. */
const SHORE = H + 0.42;
/** Stones standing in the stream, on top of the solid boulders along the banks. */
const STREAM_STONES = 26;
const REED_CLUSTERS: Record<Tier, number> = { low: 54, medium: 95, high: 122 };
/** Rocks sunk into the slope of the bank, and flowers on its upper half: how many to draw per tier. */
const SLOPE_ROCKS: Record<Tier, number> = { low: 24, medium: 48, high: 80 };
const BANK_FLOWERS: Record<Tier, number> = { low: 30, medium: 60, high: 100 };

/** The part of the river on the island, so meshes stop at the cliff edge where the waterfalls start. */
const onIsland = riverPath.filter((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) <= HALF + 0.15);

/** Near the bridge or the road it carries: keep rocks and reeds off it. */
const nearCrossing = (x: number, z: number) =>
  Math.hypot(x - bridge.x, z - bridge.z) < bridge.deckHalf + bridge.ramp + 0.6 || distanceToSegment(x, z, roadSegments[0]) < 2.4;

/** Point `across` metres to the left of the centreline at path point p (negative = right bank). */
const offset = (p: RiverPoint, across: number): [number, number] => [p.x - p.tz * across, p.z + p.tx * across];

/**
 * Strip along the river between two signed offsets, `cols` vertices across. Each vertex carries
 * aRiver = (across in metres, distance along the river) and aFlow = the downstream direction for the shaders; `color` optionally gives RGBA per column.
 * `y` is a height, or a function of the offset when the strip has to follow the sloping terrain.
 */
function ribbon(from: number, to: number, y: number | ((across: number) => number), cols = 2, color?: (col: number) => [number, number, number, number]) {
  const pos: number[] = [];
  const river: number[] = [];
  const flow: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  onIsland.forEach((p, i) => {
    for (let c = 0; c < cols; c++) {
      const across = from + ((to - from) * c) / (cols - 1);
      const [x, z] = offset(p, across);
      pos.push(x, typeof y === 'number' ? y : y(across), z);
      river.push(across, p.s);
      flow.push(p.tx, p.tz);
      if (color) colors.push(...color(c));
      if (i > 0 && c > 0) {
        const a = (i - 1) * cols + c - 1;
        const b = i * cols + c - 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRiver', new THREE.Float32BufferAttribute(river, 2));
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  // Winding depends on which way the offsets run; flip it where needed so every strip faces up (front side).
  const [i0, i1, i2] = index;
  const ax = pos[i1 * 3] - pos[i0 * 3];
  const az = pos[i1 * 3 + 2] - pos[i0 * 3 + 2];
  const bx = pos[i2 * 3] - pos[i0 * 3];
  const bz = pos[i2 * 3 + 2] - pos[i0 * 3 + 2];
  // y of (b - a0) x (c - a0); counter-clockwise seen from above gives a positive y normal
  if (az * bx - ax * bz < 0) for (let k = 0; k < index.length; k += 3) [index[k + 1], index[k + 2]] = [index[k + 2], index[k + 1]];
  g.setIndex(index);
  const normals = new Float32Array(pos.length);
  for (let k = 1; k < normals.length; k += 3) normals[k] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return g;
}

// ---------- water ----------

const waterVertex = /* glsl */ `
#include <fog_pars_vertex>
attribute vec2 aRiver;
attribute vec2 aFlow;
varying vec3 vWorld;
varying vec2 vRiver;
varying vec2 vFlow;
void main() {
  vRiver = aRiver;
  vFlow = aFlow;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const waterFragment = /* glsl */ `
#include <fog_pars_fragment>
uniform float uTime;
uniform vec3 uShallow;
uniform vec3 uDeep;
${waterLightGlsl}
${mirrorGlsl}
${waterSurfaceGlsl}
varying vec3 vWorld;
varying vec2 vRiver;
varying vec2 vFlow;

void main() {
  vec2 r = vRiver; // across, along
  float edge = abs(r.x) / ${SHORE.toFixed(2)}; // 1 where the surface meets the bank
  float depth = 1.0 - smoothstep(0.1, 1.0, edge);
  vec3 v = normalize(cameraPosition - vWorld);
  float dist = distance(cameraPosition, vWorld);

  // two ripple layers carried downstream at different speeds, livelier mid-river than in the slack water by the banks
  vec2 slope = rippleSlope(vec2(r.x, (r.y - uTime * ${FLOW_SPEED.toFixed(2)}) * 0.7) * 0.2, vec2(r.x + r.y * 0.2, r.y - uTime * ${(FLOW_SPEED * 0.6).toFixed(2)}) * 0.37);
  vec2 fine = texture2D(uRippleMap, vec2(r.x, r.y - uTime * ${(FLOW_SPEED * 1.2).toFixed(2)}) * 0.9).xy - 0.5;
  slope *= 0.32 + 0.3 * depth;
  // from river axes to world axes
  vec2 flow = normalize(vFlow + vec2(1e-5, 0.0));
  vec2 acrossDir = vec2(-flow.y, flow.x);
  vec2 tilt = acrossDir * slope.x + flow * slope.y;
  vec3 n = normalize(vec3(tilt.x, 1.0, tilt.y));
  vec2 sparkle = tilt + (acrossDir * fine.x + flow * fine.y) * 0.35;
  vec3 glint = waterGlint(normalize(vec3(sparkle.x, 1.0, sparkle.y)), v, dist);

  // clear at the edges, where the gravel shows through; the deeper the water the more of its own colour it has
  float fresnel = waterFresnel(n, v);
  float body = mix(0.12, 0.78, depth);
  float alpha = 1.0 - (1.0 - body) * (1.0 - fresnel);
  vec3 water = mix(uShallow, uDeep, depth) * uAmbient * (1.0 + (slope.x + slope.y) * 1.3);
  vec3 color = (water * body * (1.0 - fresnel) + waterReflection(vWorld, n, v) * fresnel) / alpha;

  // foam: a broken line along both banks and a few loose rafts drifting mid-river
  float patches = texture2D(uRippleMap, vec2(r.x * 0.05, (r.y - uTime * 0.5) * 0.024)).r;
  float bank = smoothstep(0.86, 1.0, edge + slope.x * 0.25) * (0.45 + 0.7 * patches);
  float raft = smoothstep(0.6, 0.78, patches) * 0.42 * depth;
  float foam = foamLace(vec2(r.x, r.y - uTime * 0.45) * 0.6, clamp(max(bank, raft), 0.0, 1.0)) * 0.75;
  color = mix(color, vec3(0.92, 0.95, 0.93) * uAmbient, foam) + glint;
  alpha = max(alpha, foam);
  alpha = clamp(alpha + max(glint.r, max(glint.g, glint.b)), 0.0, 1.0) * (1.0 - smoothstep(0.97, 1.03, edge));

  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

// ---------- wakes ----------

const wakeVertex = /* glsl */ `
#include <fog_pars_vertex>
attribute vec3 aWake; // across and downstream in stone radii, seed
varying vec3 vWake;
void main() {
  vWake = aWake;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const wakeFragment = /* glsl */ `
#include <fog_pars_fragment>
uniform float uTime;
uniform sampler2D uCaustics;
uniform sampler2D uRippleMap;
uniform float uAmbient;
varying vec3 vWake;
void main() {
  vec2 p = vWake.xy;
  float d = length(p);
  // piled up against the upstream side, two arms opening downstream, broken water between them
  float collar = (1.0 - smoothstep(0.0, 0.32, abs(d - 1.0))) * (0.55 + 0.45 * smoothstep(0.4, -0.8, p.y));
  float down = clamp(p.y / 5.0, 0.0, 1.0);
  float behind = smoothstep(0.0, 0.7, p.y);
  float arm = (1.0 - smoothstep(0.0, 0.3 + down * 0.5, abs(abs(p.x) - (0.95 + p.y * 0.22)))) * behind;
  float slick = (1.0 - smoothstep(0.3, 1.0, abs(p.x))) * behind * 0.7;
  float amount = clamp(max(collar, max(arm, slick) * (1.0 - down) * (1.0 - down)), 0.0, 1.0);
  vec2 uv = vec2(p.x, p.y - uTime * 1.6) * 0.27 + vWake.z;
  uv += (texture2D(uRippleMap, uv * 0.7).xy - 0.5) * 0.35;
  float net = max(texture2D(uCaustics, uv).r, texture2D(uCaustics, uv * 2.1).r * 0.85);
  float foam = smoothstep(1.0 - amount, 1.7 - amount, net * 0.9 + amount * 0.45) * smoothstep(0.0, 0.15, amount);
  gl_FragColor = vec4(vec3(0.93, 0.96, 0.94) * uAmbient, foam * 0.8);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** A flat patch of foam around and downstream of every stone that breaks the surface, all in one mesh. */
function wakeGeometry(stones: { x: number; z: number; r: number; p: RiverPoint }[]) {
  const pos: number[] = [];
  const wake: number[] = [];
  const index: number[] = [];
  stones.forEach(({ x, z, r, p }, i) => {
    for (const [a, d] of [[-2.4, -1.5], [2.4, -1.5], [-2.4, 5], [2.4, 5]]) {
      pos.push(x + (-p.tz * a + p.tx * d) * r, RIVER_WATER + 0.012, z + (p.tx * a + p.tz * d) * r);
      wake.push(a, d, (i * 0.37) % 1);
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aWake', new THREE.Float32BufferAttribute(wake, 3));
  g.setIndex(index);
  return g;
}

function wakeMaterial(time: THREE.IUniform) {
  const material = new THREE.ShaderMaterial({
    vertexShader: wakeVertex,
    fragmentShader: wakeFragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
  });
  return shareUniforms(material, { uTime: time, uAmbient: waterLight.uAmbient, ...waterMaps() });
}

function waterMaterial(time: THREE.IUniform) {
  const material = new THREE.ShaderMaterial({
    vertexShader: waterVertex,
    fragmentShader: waterFragment,
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uShallow: { value: new THREE.Color('#6FA98C') },
        uDeep: { value: new THREE.Color('#1F6468') },
      },
    ]),
  });
  return shareUniforms(material, { uTime: time, ...waterLight, ...waterMaps(), ...mirrorUniforms('river') });
}

/** River bed: gravel, sandier towards the banks, wobbling a little under the moving water, with caustics on top. */
function bedMaterial(time: THREE.IUniform) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.uPebbles = { value: pebbleMap() };
    shader.uniforms.uCaustics = { value: causticMap() };
    shader.vertexShader = 'attribute vec2 aRiver;\nvarying vec2 vRiver;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRiver = aRiver;');
    shader.fragmentShader = `uniform float uTime;\nuniform sampler2D uPebbles;\nuniform sampler2D uCaustics;\nvarying vec2 vRiver;\n${causticGlsl}` + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float mid = smoothstep(${H.toFixed(2)}, 0.3, abs(vRiver.x));
      // refraction: the bed swims a little, more where the water is deeper
      vec2 swim = vec2(sin(vRiver.y * 2.3 - uTime * 1.9 + vRiver.x), sin(vRiver.x * 3.1 + vRiver.y * 1.3 - uTime * 1.4)) * 0.035 * mid;
      vec3 gravel = texture2D(uPebbles, (vRiver + swim) / 2.4).rgb;
      diffuseColor.rgb = mix(vec3(0.42, 0.31, 0.16), gravel, smoothstep(0.0, 0.35, mid + (gravel.g - 0.3) * 0.5));
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.66, 0.58), mid);
      diffuseColor.rgb *= 1.0 + causticLight(vec2(vRiver.x, vRiver.y - uTime * ${(FLOW_SPEED * 0.25).toFixed(2)}) + swim, uTime) * (0.4 + 0.7 * mid);`,
    );
  };
  return material;
}

// ---------- waterfalls ----------

export const fallVertex = /* glsl */ `
#include <fog_pars_vertex>
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const fallFragment = /* glsl */ `
#include <fog_pars_fragment>
uniform float uTime;
uniform float uAmbient;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  // falling streaks, a little wobble across, whiter and more broken toward the bottom
  float x = vUv.x * 18.0 + sin(vUv.y * 6.0 + uTime) * 0.4;
  float s = sin(x) * 0.5 + 0.5;
  float fall = fract(vUv.y * 2.2 - uTime * 1.6 + sin(floor(x / 6.2832) * 7.1) * 0.5);
  float streak = smoothstep(0.35, 1.0, s) * (0.6 + 0.4 * smoothstep(0.0, 0.6, fall));
  vec3 color = mix(vec3(0.53, 0.82, 0.78), vec3(1.0), clamp(streak * 0.7 + vUv.y * 0.6, 0.0, 1.0));
  float side = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
  float alpha = side * clamp(0.55 + streak * 0.4, 0.0, 0.95);
  gl_FragColor = vec4(color * uAmbient, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** A curtain of water spilling over the cliff edge at a river mouth, bowing outward as it falls. */
function fallGeometry(p: RiverPoint, outward: 1 | -1) {
  const tx = p.tx * outward;
  const tz = p.tz * outward;
  const rows = 10;
  const cols = 8;
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const top = RIVER_WATER;
  const bottom = SEA_LEVEL + 0.05;
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const out = 0.2 + 1.5 * Math.sqrt(t);
    const y = top + (bottom - top) * t * t * 0.3 + (bottom - top) * t * 0.7;
    for (let c = 0; c <= cols; c++) {
      const across = -H + (2 * H * c) / cols;
      pos.push(p.x - p.tz * across + tx * out, y, p.z + p.tx * across + tz * out);
      uv.push(c / cols, t);
      if (r > 0 && c > 0) {
        const a = (r - 1) * (cols + 1) + c - 1;
        const b = r * (cols + 1) + c - 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

// ---------- rocks and reeds ----------

/** Reed blades lean and sway from their base; the base (y = 0) stays put. */
function reedMaterial(time: THREE.IUniform) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec2 root = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
      float bend = position.y * position.y;
      transformed.x += sin(uTime * 1.6 + root.x * 0.8 + root.y * 0.3) * 0.12 * bend;
      transformed.z += cos(uTime * 1.3 + root.y * 0.7) * 0.08 * bend;`,
    );
  };
  return material;
}

type Drop = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number };
type Track = { x: number; z: number; inside: boolean };

/** The river: water, bed, banks, pebbles, boulders, reeds, waterfalls at both ends, and splashes. */
export function River() {
  const tier = useStore((s) => s.tier);
  const tracks = useRef(new Map<Actor, Track>());

  const scene = useMemo(() => {
    const r = rng(91);
    const time = { value: 0 };
    // a little wider than the channel, so the water's edge always runs into the sloping bank
    const water = new THREE.Mesh(ribbon(-SHORE - 0.15, SHORE + 0.15, RIVER_WATER), waterMaterial(time));
    water.renderOrder = 2;
    water.onBeforeRender = mirrorOnto('river');
    // the strips below follow the trench (a hair above it, so they never sink into the ground mesh)
    const onBed = (across: number) => riverBedHeight(Math.abs(across)) + 0.03;
    const bed = new THREE.Mesh(ribbon(-H - 0.2, H + 0.2, onBed, 9), bedMaterial(time));
    bed.receiveShadow = true;

    // Banks: wet dark sand at the water, dry sand, then fading into the ground with a ragged outer edge.
    const wet = new THREE.Color('#8E7650');
    const dry = new THREE.Color('#E9D5A6');
    const bankMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 });
    const BANK_COLS = 9;
    const mixed = new THREE.Color();
    const bankColor = (c: number): [number, number, number, number] => {
      const f = c / (BANK_COLS - 1);
      mixed.copy(wet).lerp(dry, THREE.MathUtils.smoothstep(f, 0, 0.45));
      // the first column fades into the gravel of the bed
      return [mixed.r, mixed.g, mixed.b, c === 0 ? 0 : f < 0.7 ? 1 : 1 - (f - 0.7) / 0.3];
    };
    // both banks in one mesh (and below, both waterfalls and both foam patches): one draw call each
    const bankGeometries = [1, -1].map((side) => {
      // wet sand at the water line, drying out up the slope and fading into the ground; the outer column wobbles
      const geom = ribbon(side * (H - 0.3), side * (H + RIVER_BANK), onBed, BANK_COLS, bankColor);
      const pos = geom.getAttribute('position');
      const riv = geom.getAttribute('aRiver');
      for (let i = 0; i < pos.count; i++) {
        if (i % BANK_COLS !== BANK_COLS - 1) continue;
        const s = riv.getY(i);
        const wobble = Math.sin(s * 0.9) * 0.35 + Math.sin(s * 2.3 + side) * 0.2;
        const p = onIsland[Math.floor(i / BANK_COLS)];
        pos.setX(i, pos.getX(i) - p.tz * side * wobble);
        pos.setZ(i, pos.getZ(i) + p.tx * side * wobble);
      }
      return geom;
    });
    const banks = new THREE.Mesh(mergeGeometries(bankGeometries)!, bankMaterial);
    banks.receiveShadow = true;

    // Pebbles along both water lines, boulders a little further up the banks.
    const matrix = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const color = new THREE.Color();
    const place = (across: number) => {
      const p = onIsland[Math.floor(r() * onIsland.length)];
      const side = r() < 0.5 ? 1 : -1;
      const [x, z] = offset(p, side * across);
      return { x, z };
    };
    const pebbles: { x: number; z: number; s: number }[] = [];
    for (let guard = 0; pebbles.length < 320 && guard < 2600; guard++) {
      const { x, z } = place(H - 0.5 + r() * 2.2);
      if (nearCrossing(x, z) || Math.max(Math.abs(x), Math.abs(z)) > HALF - 1) continue;
      pebbles.push({ x, z, s: 0.06 + r() ** 2 * 0.16 });
    }
    const boulders: { x: number; y: number; z: number; s: number }[] = [];
    for (let guard = 0; boulders.length < 22 && guard < 2600; guard++) {
      const { x, z } = place(H - 0.2 + r() * 2.2);
      const s = 0.35 + r() * 0.45;
      if (nearCrossing(x, z) || Math.max(Math.abs(x), Math.abs(z)) > HALF - 2 || boulders.some((b) => Math.hypot(b.x - x, b.z - z) < 3)) continue;
      boulders.push({ x, y: terrainHeight(x, z), z, s });
    }
    const stone = mossyStoneMaterial(0.6, RIVER_WATER);
    const pebbleMesh = new THREE.InstancedMesh(rockGeometry(1, 1, true), stone, pebbles.length);
    pebbles.forEach((k, i) => {
      pebbleMesh.setMatrixAt(i, matrix.compose(v.set(k.x, terrainHeight(k.x, k.z) + k.s * 0.2, k.z), q.setFromEuler(e.set(0, r() * 6.3, 0)), sc.set(k.s * (1 + r() * 0.5), k.s * 0.55, k.s)));
      pebbleMesh.setColorAt(i, color.set(r() < 0.3 ? '#C9BBA2' : palette.rock).offsetHSL(0, 0, (r() - 0.5) * 0.14));
    });
    pebbleMesh.receiveShadow = true;
    const boulderMesh = new THREE.InstancedMesh(rockGeometry(4, 3, true), stone, boulders.length);
    boulders.forEach((k, i) => {
      boulderMesh.setMatrixAt(i, matrix.compose(v.set(k.x, k.y + k.s * 0.35, k.z), q.setFromEuler(e.set((r() - 0.5) * 0.3, r() * 6.3, (r() - 0.5) * 0.3)), sc.set(k.s * 1.2, k.s * 0.8, k.s)));
      boulderMesh.setColorAt(i, color.set(palette.rock).offsetHSL(0, 0, (r() - 0.5) * 0.12));
    });
    boulderMesh.castShadow = boulderMesh.receiveShadow = true;

    // Low, worn stones in the stream itself (not solid: a wheel rolls over them), and the foam each one stirs up.
    // Own random numbers, so the reeds and flowers below stay where they were.
    const sr = rng(417);
    const stream: { x: number; z: number; s: number; p: RiverPoint }[] = [];
    for (let guard = 0; stream.length < STREAM_STONES && guard < 2000; guard++) {
      const p = onIsland[Math.floor(sr() * onIsland.length)];
      const [x, z] = offset(p, (sr() * 2 - 1) * (H - 0.5));
      if (nearCrossing(x, z) || Math.max(Math.abs(x), Math.abs(z)) > HALF - 3 || stream.some((k) => Math.hypot(k.x - x, k.z - z) < 2)) continue;
      stream.push({ x, z, s: 0.3 + sr() * 0.22, p });
    }
    const streamMesh = new THREE.InstancedMesh(rockGeometry(6, 2, true), stone, stream.length);
    stream.forEach((k, i) => {
      // the top stands a hand above the water, whatever the depth
      streamMesh.setMatrixAt(i, matrix.compose(v.set(k.x, RIVER_WATER + 0.1 - k.s * 0.62, k.z), q.setFromEuler(e.set((sr() - 0.5) * 0.3, sr() * 6.3, 0)), sc.set(k.s * (1 + sr() * 0.4), k.s * 0.7, k.s)));
      streamMesh.setColorAt(i, color.set(sr() < 0.3 ? '#8F8B7C' : palette.rock).offsetHSL(0, 0, (sr() - 0.5) * 0.12));
    });
    streamMesh.receiveShadow = true;
    const wakeSpots = stream.map((k) => ({ x: k.x, z: k.z, r: k.s * 0.95, p: k.p }));
    for (const b of boulders) {
      const p = onIsland.reduce((a, c) => (Math.hypot(c.x - b.x, c.z - b.z) < Math.hypot(a.x - b.x, a.z - b.z) ? c : a), onIsland[0]);
      if (Math.hypot(p.x - b.x, p.z - b.z) < SHORE) wakeSpots.push({ x: b.x, z: b.z, r: b.s * 1.1, p });
    }
    const wakes = new THREE.Mesh(wakeGeometry(wakeSpots), wakeMaterial(time));
    wakes.renderOrder = 3;

    // Reeds and tall grass in clumps along the water's edge; greens with some dry straw blades.
    const clumps: { x: number; y: number; z: number }[] = [];
    for (let guard = 0; clumps.length < REED_CLUSTERS.high && guard < 3000; guard++) {
      const { x, z } = place(H - 0.3 + r() * 2);
      if (nearCrossing(x, z) || Math.max(Math.abs(x), Math.abs(z)) > HALF - 1) continue;
      clumps.push({ x, y: terrainHeight(x, z), z });
    }
    const blade = new THREE.ConeGeometry(0.035, 1, 3, 4).translate(0, 0.5, 0);
    const blades: { m: THREE.Matrix4; c: THREE.Color; clump: number }[] = [];
    clumps.forEach((k, ci) => {
      const n = 5 + Math.floor(r() * 6);
      for (let b = 0; b < n; b++) {
        const a = r() * Math.PI * 2;
        const d = r() * 0.35;
        const h = 0.55 + r() * 0.75;
        blades.push({
          m: new THREE.Matrix4().compose(v.set(k.x + Math.cos(a) * d, k.y, k.z + Math.sin(a) * d), q.setFromEuler(e.set((r() - 0.5) * 0.5, r() * 6.3, (r() - 0.5) * 0.5)), sc.set(1, h, 1)),
          c: new THREE.Color(r() < 0.22 ? '#CDB46A' : r() < 0.5 ? '#7E9A4C' : '#5E8A3E').offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.1),
          clump: ci,
        });
      }
    });
    const reedMesh = new THREE.InstancedMesh(blade, reedMaterial(time), blades.length);
    blades.forEach((b, i) => {
      reedMesh.setMatrixAt(i, b.m);
      reedMesh.setColorAt(i, b.c);
    });
    reedMesh.castShadow = true;

    // Medium rocks sunk into the slope (not solid, they stand no higher than a wheel), and flowers on its upper half.
    // Counts per tier are a prefix of the instances, so they are placed in random order.
    const slope: { x: number; y: number; z: number; s: number }[] = [];
    for (let guard = 0; slope.length < SLOPE_ROCKS.high && guard < 3000; guard++) {
      const { x, z } = place(H + 0.1 + r() * 2.2);
      if (nearCrossing(x, z) || Math.max(Math.abs(x), Math.abs(z)) > HALF - 2) continue;
      slope.push({ x, y: terrainHeight(x, z), z, s: 0.22 + r() ** 1.5 * 0.34 });
    }
    const slopeRockMesh = new THREE.InstancedMesh(rockGeometry(9, 2, true), stone, slope.length);
    slope.forEach((k, i) => {
      // sunk about a third into the ground, tilted along the slope
      slopeRockMesh.setMatrixAt(i, matrix.compose(v.set(k.x, k.y + k.s * 0.18, k.z), q.setFromEuler(e.set((r() - 0.5) * 0.5, r() * 6.3, (r() - 0.5) * 0.5)), sc.set(k.s * (1 + r() * 0.5), k.s * 0.75, k.s)));
      slopeRockMesh.setColorAt(i, color.set(r() < 0.3 ? '#A8A08C' : palette.rock).offsetHSL(0, 0, (r() - 0.5) * 0.14));
    });
    slopeRockMesh.castShadow = slopeRockMesh.receiveShadow = true;

    const flowerSpots: { x: number; y: number; z: number; h: number; c: string }[] = [];
    const flowerColors = [palette.coral, palette.yellow, palette.cream, '#B18CD9'];
    for (let guard = 0; flowerSpots.length < BANK_FLOWERS.high && guard < 3000; guard++) {
      const { x, z } = place(H + 1.5 + r() * 1.0);
      if (nearCrossing(x, z) || Math.max(Math.abs(x), Math.abs(z)) > HALF - 2) continue;
      flowerSpots.push({ x, y: terrainHeight(x, z), z, h: 0.18 + r() * 0.2, c: flowerColors[Math.floor(r() * flowerColors.length)] });
    }
    const stemMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.016, 1, 4).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#5E8A3E', roughness: 1 }), flowerSpots.length);
    const bloomMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.065, 0), shade(new THREE.MeshStandardMaterial({ roughness: 0.8 }), { scatter: 0.9 }), flowerSpots.length);
    flowerSpots.forEach((k, i) => {
      stemMesh.setMatrixAt(i, matrix.compose(v.set(k.x, k.y, k.z), q.identity(), sc.set(1, k.h, 1)));
      bloomMesh.setMatrixAt(i, matrix.compose(v.set(k.x, k.y + k.h, k.z), q.identity(), sc.set(1, 0.8, 1)));
      bloomMesh.setColorAt(i, color.set(k.c));
    });
    const bladesPerClump = blades.map((b) => b.clump);

    // Waterfalls where the river leaves the island at each end.
    const fallMaterial = new THREE.ShaderMaterial({
      vertexShader: fallVertex,
      fragmentShader: fallFragment,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    });
    shareUniforms(fallMaterial, { uTime: time, uAmbient: waterLight.uAmbient });
    // the path runs from the north mouth to the east mouth, so "outward" is upstream at the start, downstream at the end
    const mouths: [RiverPoint, 1 | -1][] = [[onIsland[0], -1], [onIsland[onIsland.length - 1], 1]];
    const falls = new THREE.Mesh(mergeGeometries(mouths.map(([p, out]) => fallGeometry(p, out)))!, fallMaterial);
    // foam where each fall hits the sea
    const foamMaterial = new THREE.MeshBasicMaterial({ color: '#FFFDF7', transparent: true, opacity: 0.4, depthWrite: false });
    const foams = new THREE.Mesh(
      mergeGeometries(mouths.map(([p, out]) => new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2).scale(H * 1.1, 1, H * 1.1).translate(p.x + p.tx * out * 1.9, SEA_LEVEL + 0.12, p.z + p.tz * out * 1.9)))!,
      foamMaterial,
    );

    // Splash droplets.
    const dropMesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ color: '#E4F6F4', roughness: 0.2, transparent: true, opacity: 0.85 }),
      MAX_DROPS,
    );
    dropMesh.frustumCulled = false;
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_DROPS; i++) dropMesh.setMatrixAt(i, hidden);
    const drops: (Drop | null)[] = Array(MAX_DROPS).fill(null);

    return { time, water, bed, banks, pebbleMesh, boulders, boulderMesh, streamMesh, wakes, reedMesh, bladesPerClump, slopeRockMesh, stemMesh, bloomMesh, falls, foams, dropMesh, drops };
  }, []);

  // Fewer reed clumps on lower tiers: the blades are ordered by clump, so draw a prefix.
  useEffect(() => {
    const keep = REED_CLUSTERS[tier];
    const count = scene.bladesPerClump.findIndex((c) => c >= keep);
    scene.reedMesh.count = count === -1 ? scene.bladesPerClump.length : count;
    scene.slopeRockMesh.count = Math.min(SLOPE_ROCKS[tier], scene.slopeRockMesh.instanceMatrix.count);
    scene.stemMesh.count = scene.bloomMesh.count = Math.min(BANK_FLOWERS[tier], scene.stemMesh.instanceMatrix.count);
  }, [scene, tier]);

  // free the GPU buffers when the river goes away
  useEffect(
    () => () => {
      for (const m of [scene.water, scene.bed, scene.banks, scene.pebbleMesh, scene.boulderMesh, scene.streamMesh, scene.wakes, scene.reedMesh, scene.slopeRockMesh, scene.stemMesh, scene.bloomMesh, scene.falls, scene.foams]) m.geometry.dispose();
    },
    [scene],
  );

  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3() }), []);

  const spray = (x: number, z: number, vx: number, vz: number, count: number) => {
    const { drops } = scene;
    for (let i = 0; i < MAX_DROPS && count > 0; i++) {
      if (drops[i]) continue;
      count--;
      const a = Math.random() * Math.PI * 2;
      const out = 1 + Math.random() * 1.5;
      drops[i] = {
        x: x + Math.cos(a) * 0.7,
        y: RIVER_WATER,
        z: z + Math.sin(a) * 0.7,
        vx: vx * 0.3 + Math.cos(a) * out,
        vy: 2 + Math.random() * 2.5,
        vz: vz * 0.3 + Math.sin(a) * out,
        age: 0,
        life: 0.6 + Math.random() * 0.5,
        size: 0.04 + Math.random() * 0.05,
      };
    }
  };

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 1 / 30);
    scene.time.value = clock.elapsedTime;
    const { m, q, p, s } = tmp;

    // Splash and spray when something drives or walks into the water, a trickle of spray while wading.
    for (const a of actors) {
      let t = tracks.current.get(a);
      if (!t) {
        t = { x: a.x, z: a.z, inside: false };
        tracks.current.set(a, t);
      }
      const vx = (a.x - t.x) / Math.max(rawDt, 1e-3);
      const vz = (a.z - t.z) / Math.max(rawDt, 1e-3);
      const speed = Math.hypot(vx, vz);
      t.x = a.x;
      t.z = a.z;
      const inside = a.radius > 0 && inRiver(a.x, a.z);
      if (inside && !t.inside && speed > 1.5) {
        splash(Math.min(speed / 12, 1), { x: a.x, y: RIVER_WATER, z: a.z });
        spray(a.x, a.z, vx, vz, 10 + Math.floor(speed * 2));
      } else if (inside && speed > 1) {
        spray(a.x, a.z, vx, vz, Math.random() < speed * dt * 4 ? 2 : 0);
      }
      t.inside = inside;
    }

    let anyDrop = false;
    scene.drops.forEach((d, i) => {
      if (!d) return;
      anyDrop = true;
      d.age += dt;
      d.vy -= 9.8 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.age > d.life || (d.vy < 0 && d.y < RIVER_WATER)) {
        scene.drops[i] = null;
        scene.dropMesh.setMatrixAt(i, m.makeScale(0, 0, 0));
        return;
      }
      scene.dropMesh.setMatrixAt(i, m.compose(p.set(d.x, d.y, d.z), q.identity(), s.setScalar(d.size * (1 - (d.age / d.life) * 0.5))));
    });
    if (anyDrop) scene.dropMesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {/* boulders are solid; pebbles and reeds are just looks */}
      <RigidBody type="fixed" colliders={false} userData={{ material: 'stone' }}>
        {scene.boulders.map((b, i) => (
          <BallCollider key={i} args={[b.s * 0.9]} position={[b.x, b.y + b.s * 0.3, b.z]} />
        ))}
      </RigidBody>
      <primitive object={scene.bed} ref={notMirrored} />
      <primitive object={scene.banks} ref={notMirrored} />
      <primitive object={scene.water} ref={notMirrored} />
      <primitive object={scene.pebbleMesh} ref={notMirrored} />
      <primitive object={scene.boulderMesh} />
      <primitive object={scene.streamMesh} />
      <primitive object={scene.wakes} ref={notMirrored} />
      <primitive object={scene.reedMesh} />
      <primitive object={scene.slopeRockMesh} />
      <primitive object={scene.stemMesh} ref={notMirrored} />
      <primitive object={scene.bloomMesh} />
      <primitive object={scene.falls} ref={notMirrored} />
      <primitive object={scene.foams} ref={notMirrored} />
      <primitive object={scene.dropMesh} />
    </group>
  );
}
