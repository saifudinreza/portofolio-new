import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CylinderCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { mirrorGlsl, mirrorOnto, mirrorUniforms, notMirrored } from './Mirror';
import { shade } from './shading';
import { shareUniforms, waterLight, waterLightGlsl } from './waterLight';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { palette, pond, pondDistance, rng } from './layout';
import { actors, type Actor } from './actors';
import { splash } from '../ui/sound';
import { mossyStoneMaterial, rockGeometry } from './stone';
import { causticGlsl, causticMap, pebbleMap, waterMaps, waterSurfaceGlsl } from './waterTextures';
import { FOUNTAIN_KEEP, Fountain } from './Fountain';

const MAX_RIPPLES = 12;
const FISH_COUNT = 12;
const MAX_DROPS = 90;
const LILY_COUNT = 9;
const REED_COUNT = 44;
// Beach opening on the camera side (+z) so the rim doesn't hide the water and the car can drive in.
const GAP_FROM = Math.PI / 2 - 0.6;
const GAP_TO = Math.PI / 2 + 0.6;

/** World point on the pond ellipse at angle `a` and normalised radius `r` (1 = water's edge). */
const onEllipse = (a: number, r: number): [number, number] => [pond.x + Math.cos(a) * pond.rx * r, pond.z + Math.sin(a) * pond.rz * r];

const koiColors: [string, string][] = [
  ['#F7F1E6', '#E2462B'], // kohaku: white with red
  ['#F07A28', '#FFF4E4'], // orange with white
  ['#F2B233', '#FFD86E'], // ogon: gold
  ['#F7F1E6', '#26262C'], // white with black
  ['#E2462B', '#26262C'], // red with black
  ['#B77A45', '#E1B27C'], // chagoi: brown
];

// ---------- water ----------

const waterVertex = /* glsl */ `
#include <fog_pars_vertex>
varying vec3 vWorld;
varying vec2 vLocal;
void main() {
  vLocal = position.xy;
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
uniform vec4 uRipples[${MAX_RIPPLES}]; // x, z, start time, strength
uniform vec3 uShallow;
uniform vec3 uDeep;
${waterLightGlsl}
${mirrorGlsl}
${waterSurfaceGlsl}
varying vec3 vWorld;
varying vec2 vLocal;

float ripples(vec2 p) {
  float h = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 2.5) continue;
    float d = length(p - r.xy);
    float front = age * 1.4;
    float env = exp(-(d - front) * (d - front) * 6.0) * (1.0 - age / 2.5) * r.w;
    h += sin((d - front) * 18.0) * 0.02 * env;
  }
  return h;
}

float waterHeight(vec2 p) {
  return sin(p.x * 1.7 + uTime * 1.2) * 0.010
    + sin(p.y * 2.3 - uTime * 0.9 + p.x * 0.7) * 0.008
    + sin((p.x - p.y) * 5.1 + uTime * 2.3) * 0.003
    + ripples(p);
}

void main() {
  vec2 p = vWorld.xz;
  float e = 0.02;
  float h = waterHeight(p);
  vec3 n = normalize(vec3(-(waterHeight(p + vec2(e, 0.0)) - h) / e, 1.0, -(waterHeight(p + vec2(0.0, e)) - h) / e));
  vec3 v = normalize(cameraPosition - vWorld);

  float r = length(vLocal);
  float dist = distance(cameraPosition, vWorld);
  // small ripples wandering in two directions on top of the slow swell and the rings
  vec2 slope = rippleSlope(p * 0.19 + vec2(uTime * 0.022, uTime * 0.014), p * 0.33 - vec2(uTime * 0.016, uTime * 0.027)) * 0.34;
  n = normalize(n + vec3(slope.x, 0.0, slope.y));
  vec2 fine = texture2D(uRippleMap, p * 0.8 + vec2(uTime * 0.05, -uTime * 0.04)).xy - 0.5;
  vec3 glint = waterGlint(normalize(n + vec3(fine.x, 0.0, fine.y) * 0.3), v, dist);

  float depth = 1.0 - smoothstep(0.5, 1.04, r);
  float fresnel = waterFresnel(n, v);
  // clear water: the bed carries most of the colour, so the koi stay bright
  float body = mix(0.06, 0.42, depth);
  float alpha = 1.0 - (1.0 - body) * (1.0 - fresnel);
  vec3 color = (mix(uShallow, uDeep, depth) * uAmbient * (1.0 + (slope.x + slope.y) * 1.2) * body * (1.0 - fresnel) + waterReflection(vWorld, n, v) * fresnel) / alpha;

  float crest = clamp(ripples(p) * 40.0, 0.0, 1.0);
  color += crest * 0.12 * uAmbient;
  float foam = foamLace(p * 0.75 + uTime * 0.01, smoothstep(0.98, 1.07, r + slope.x * 0.2) * 0.65) * 0.6;
  color = mix(color, vec3(0.92, 0.95, 0.93) * uAmbient, foam) + glint;
  alpha = clamp(max(alpha + crest * 0.08, foam) + max(glint.r, max(glint.g, glint.b)), 0.0, 1.0) * (1.0 - smoothstep(1.04, 1.085, r));
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

function waterMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: waterVertex,
    fragmentShader: waterFragment,
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uRipples: { value: Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4()) },
        uShallow: { value: new THREE.Color('#7DAE8E') },
        uDeep: { value: new THREE.Color('#1D5A50') },
      },
    ]),
  });
}

/** The water's edge dips down to the sand past the rocks, so on the beach it laps onto the shore instead of ending in mid-air. */
function surfaceGeometry() {
  const g = new THREE.RingGeometry(0, 1.09, 64, 20);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, -(pond.water - 0.02) * THREE.MathUtils.smoothstep(Math.hypot(p.getX(i), p.getY(i)), 0.92, 1.08));
  return g;
}

/**
 * The bed: gravel that looks a good half metre deep although the ground is flat. The texture is shifted along the line
 * of sight as if it lay further down, and darkens towards the middle; caustics move over it.
 */
function sandMaterial(time: THREE.IUniform) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.uPebbles = { value: pebbleMap() };
    shader.uniforms.uCaustics = { value: causticMap() };
    shader.vertexShader = 'varying vec4 vBed;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvBed = vec4((modelMatrix * vec4(transformed, 1.0)).xyz, length(position.xy) * 1.1);',
    );
    shader.fragmentShader = `uniform float uTime;\nuniform sampler2D uPebbles;\nuniform sampler2D uCaustics;\nvarying vec4 vBed;\n${causticGlsl}` + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec3 eye = normalize(cameraPosition - vBed.xyz);
      float deep = 1.0 - smoothstep(0.55, 1.02, vBed.w);
      vec2 q = vBed.xz - eye.xz / max(eye.y, 0.3) * deep * 0.55;
      q += vec2(sin(q.y * 2.6 + uTime * 1.1), sin(q.x * 2.9 - uTime * 0.9)) * 0.018 * deep;
      vec3 gravel = texture2D(uPebbles, q / 2.4).rgb;
      vec3 bedColor = mix(vec3(0.62, 0.47, 0.25), gravel, smoothstep(0.02, 0.2, 1.02 - vBed.w + (gravel.g - 0.2) * 0.3));
      bedColor *= mix(vec3(1.0), vec3(0.42, 0.6, 0.48), deep);
      diffuseColor.rgb = bedColor * (1.0 + causticLight(q, uTime) * 0.8 * smoothstep(1.0, 0.7, vBed.w));`,
    );
  };
  return material;
}

// ---------- plants ----------

/** A repeatable 0..1 number for index i, for looks that must not disturb the seeded layout. */
const hash = (i: number) => {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

/** A notched lily pad: a slightly cupped disc with pale veins running out to a reddish, upturned rim. */
function lilyPadGeometry() {
  const spokes = 36;
  // the hole in the middle is invisible, but without it the innermost triangles have no area, so no normal (see #73)
  const g = new THREE.RingGeometry(0.02, 1, spokes, 4, 0.2, Math.PI * 2 - 0.4).rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  const col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const spoke = i % (spokes + 1);
    const d = Math.floor(i / (spokes + 1)) / 4;
    const wave = Math.sin(spoke * 1.4) * 0.02;
    const edge = 1 + wave * 1.5 * d;
    p.setXYZ(i, p.getX(i) * edge, 0.07 * d ** 4 + wave * d * d, p.getZ(i) * edge);
    const vein = spoke % 4 === 0 ? 1.35 : 0.88;
    const v = d === 0 ? 1.4 : vein + (1 - vein) * d * 0.4;
    if (d === 1) col.push(1.25, 0.72, 0.6);
    else col.push(v, v, v * 0.9);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** A lotus: three whorls of cupped petals, white at the base and pink at the tips, round a yellow heart. */
function lotusGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, at: (y: number) => THREE.Color) => {
    const p = g.getAttribute('position');
    const col: number[] = [];
    for (let i = 0; i < p.count; i++) col.push(...at(p.getY(i)).toArray());
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  };
  const base = new THREE.Color('#FFF3EE');
  const tip = new THREE.Color('#EE7FA6');
  for (const [count, len, open, turn] of [[8, 0.2, 1.05, 0], [7, 0.17, 0.65, 0.4], [5, 0.13, 0.28, 0.1]]) {
    for (let k = 0; k < count; k++) {
      const petal = new THREE.PlaneGeometry(1, 1, 2, 4).translate(0, 0.5, 0);
      const p = petal.getAttribute('position');
      paint(petal, (y) => new THREE.Color().lerpColors(base, tip, y ** 1.6));
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        const x = p.getX(i) * 2;
        const half = 0.36 * len * Math.sin(Math.PI * Math.min(0.97, 0.12 + y * 0.86)) ** 0.8;
        // cupped across, and curling back in towards the tip
        p.setXYZ(i, x * half, y * len, x * x * half * 0.45 - Math.sin(y * Math.PI) * len * 0.16);
      }
      petal.computeVertexNormals();
      parts.push(petal.rotateX(open).rotateY(turn + (k / count) * Math.PI * 2));
    }
  }
  parts.push(paint(new THREE.SphereGeometry(0.032, 8, 6).scale(1, 0.8, 1).translate(0, 0.03, 0), () => new THREE.Color('#F2B533')));
  return mergeGeometries(parts)!;
}

/** A cattail one unit tall: a thin stem with three long leaves arching away from it. */
function reedGeometry() {
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.01, 0.018, 1, 5).translate(0, 0.5, 0)];
  for (const [yaw, tall, out] of [[0.3, 0.95, 0.2], [2.5, 0.78, 0.26], [4.4, 0.62, 0.3]]) {
    const leaf = new THREE.PlaneGeometry(1, 1, 1, 5).translate(0, 0.5, 0);
    const p = leaf.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      p.setXYZ(i, p.getX(i) * 0.05 * (1.03 - y ** 3), y * tall * (1 - 0.14 * y * y), 0.015 + out * y ** 2.4);
    }
    leaf.computeVertexNormals();
    parts.push(leaf.rotateY(yaw));
  }
  return mergeGeometries(parts)!;
}

// ---------- koi ----------

/** Marks what each vertex belongs to in its uv: x = 1 on fins, y = 1 on eyes, both 0 on the body. */
function tagged(g: THREE.BufferGeometry, fin: number, eye: number) {
  const n = g.getAttribute('position').count;
  g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: n * 2 }, (_, i) => (i % 2 ? eye : fin)), 2));
  return g;
}

/** A thin fin as a fan of triangles from its root through a list of rim points. */
function finGeometry(root: [number, number, number], rim: [number, number, number][]) {
  const pts = rim.slice(1).flatMap((b, i) => [...root, ...rim[i], ...b]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.computeVertexNormals();
  return tagged(g, 1, 0);
}

/** Half-width of the body from the nose (0) to the root of the tail (1), as a share of the widest point. */
const KOI_PROFILE = [0, 0.52, 0.76, 0.92, 1, 0.99, 0.9, 0.74, 0.54, 0.34, 0.2];

/** Head points along +z. The big fins lie flat, so the fish reads well from the top-down camera. */
function koiGeometry() {
  const body = new THREE.SphereGeometry(1, 14, 18).rotateX(Math.PI / 2);
  const p = body.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const u = THREE.MathUtils.clamp((1 - p.getZ(i)) / 2, 0, 1);
    const at = u * (KOI_PROFILE.length - 1);
    const k = Math.min(Math.floor(at), KOI_PROFILE.length - 2);
    const w = u > 0.999 ? 0 : KOI_PROFILE[k] + (KOI_PROFILE[k + 1] - KOI_PROFILE[k]) * (at - k);
    const ring = Math.hypot(p.getX(i), p.getY(i)) || 1;
    p.setXYZ(i, (p.getX(i) / ring) * w * 0.062, (p.getY(i) / ring) * w * 0.058, 0.23 - u * 0.44);
  }
  body.computeVertexNormals();
  const parts = [tagged(body.toNonIndexed(), 0, 0)];
  for (const s of [-1, 1]) {
    // tail lobe, pectoral fin, pelvic fin, eye, whisker
    parts.push(finGeometry([0, 0, -0.19], [[0, 0, -0.3], [s * 0.035, 0.004, -0.37], [s * 0.085, 0.008, -0.42], [s * 0.09, 0.006, -0.37], [s * 0.05, 0, -0.27], [s * 0.008, 0, -0.19]]));
    parts.push(finGeometry([s * 0.045, -0.015, 0.105], [[s * 0.06, -0.015, 0.11], [s * 0.115, -0.022, 0.09], [s * 0.14, -0.028, 0.05], [s * 0.125, -0.028, 0.02], [s * 0.085, -0.022, 0.025], [s * 0.048, -0.015, 0.075]]));
    parts.push(finGeometry([s * 0.045, -0.025, -0.03], [[s * 0.055, -0.025, -0.03], [s * 0.09, -0.032, -0.06], [s * 0.08, -0.032, -0.085], [s * 0.04, -0.025, -0.055]]));
    parts.push(tagged(new THREE.SphereGeometry(0.0095, 6, 5).translate(s * 0.038, 0.016, 0.187).toNonIndexed(), 0, 1));
    parts.push(finGeometry([s * 0.018, -0.008, 0.222], [[s * 0.022, -0.008, 0.226], [s * 0.05, -0.014, 0.236], [s * 0.022, -0.01, 0.219]]));
  }
  // dorsal fin along the back
  parts.push(finGeometry([0, 0.045, 0], [[0, 0.054, 0.06], [0, 0.092, 0.035], [0, 0.084, -0.02], [0, 0.066, -0.075], [0, 0.034, -0.095]]));
  return mergeGeometries(parts)!;
}

const koiVertexHead = /* glsl */ `
attribute vec3 aSwim; // phase, amplitude, pattern seed
attribute vec3 aBaseColor;
attribute vec3 aPatchColor;
varying vec3 vKoiPos;
varying vec3 vBaseColor;
varying vec3 vPatchColor;
varying float vSeed;
varying vec2 vPart;
`;

// Travelling sine wave along the body; the tail swings far more than the head.
const koiVertexBody = /* glsl */ `
vec3 transformed = vec3(position);
float tailWeight = smoothstep(0.12, -0.38, position.z);
transformed.x += sin(position.z * 9.0 + aSwim.x) * aSwim.y * (0.25 + tailWeight);
vKoiPos = position;
vBaseColor = aBaseColor;
vPatchColor = aPatchColor;
vSeed = aSwim.z;
vPart = uv;
// fins beat gently on their own
transformed.y += vPart.x * abs(position.x) * sin(aSwim.x * 0.6 + position.z * 12.0) * 0.18;
`;

const koiFragmentHead = /* glsl */ `
varying vec3 vKoiPos;
varying vec3 vBaseColor;
varying vec3 vPatchColor;
varying float vSeed;
varying vec2 vPart;
`;

// Large irregular patches over the back, a pale belly, rows of scales, thin pale fins and black eyes.
const koiFragmentColor = /* glsl */ `
vec3 k = vKoiPos;
float patches = sin(k.z * 19.0 + vSeed * 7.0 + sin(k.x * 46.0 + vSeed * 3.0) * 0.9) + 0.55 * sin(k.z * 41.0 - vSeed * 5.0 + k.x * 38.0) + k.y * 9.0;
vec3 koi = mix(vBaseColor, vPatchColor, smoothstep(0.12, 0.26, patches));
koi = mix(koi, vBaseColor * 0.5 + 0.45, smoothstep(0.0, -0.035, k.y) * 0.7);
vec2 row = vec2(atan(k.x, k.y + 0.02) * 7.0, k.z * 95.0);
row.x += mod(floor(row.y), 2.0) * 0.5;
float scale = length(fract(row) - vec2(0.5, 0.15));
koi *= 1.0 - 0.2 * smoothstep(0.5, 0.75, scale) * smoothstep(0.15, 0.11, k.z) * (1.0 - vPart.x);
koi = mix(koi, mix(vBaseColor, vec3(1.0, 0.95, 0.88), 0.45) * (0.86 + 0.14 * sin(k.z * 260.0 + abs(k.x) * 180.0)), vPart.x);
koi = mix(koi, vec3(0.015), vPart.y);
vec4 diffuseColor = vec4(koi, opacity);
`;

function koiMaterial() {
  const material = shade(new THREE.MeshStandardMaterial({ roughness: 0.28, side: THREE.DoubleSide }), { rim: 0.4, scatter: 0.6 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = koiVertexHead + shader.vertexShader.replace('#include <begin_vertex>', koiVertexBody);
    shader.fragmentShader = (koiFragmentHead + shader.fragmentShader).replace('vec4 diffuseColor = vec4( diffuse, opacity );', koiFragmentColor);
  };
  return material;
}

type Fish = { x: number; z: number; y: number; heading: number; speed: number; cruise: number; wander: number; scare: number; phase: number; scale: number; depth: number; rise: number; nextRise: number };
type Drop = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number };
type ActorTrack = { x: number; z: number; inside: boolean; lastRipple: number };

export function Pond() {
  const tracks = useRef(new Map<Actor, ActorTrack>());
  const rippleIndex = useRef(0);

  const scene = useMemo(() => {
    const r = rng(23);
    const water = shareUniforms(waterMaterial(), { ...waterLight, ...waterMaps(), ...mirrorUniforms('pond') });
    const time = water.uniforms.uTime;

    // Rocky rim with a sandy beach gap.
    const rocks: { x: number; z: number; s: number; yaw: number }[] = [];
    for (let a = 0; a < Math.PI * 2; a += 0.16 + r() * 0.06) {
      if (a > GAP_FROM && a < GAP_TO) continue;
      const [x, z] = onEllipse(a, 1.03 + r() * 0.07);
      rocks.push({ x, z, s: 0.3 + r() * 0.35, yaw: r() * Math.PI * 2 });
    }
    const rockMesh = new THREE.InstancedMesh(rockGeometry(3, 2, true), mossyStoneMaterial(0.5, pond.water), rocks.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const color = new THREE.Color();
    rocks.forEach((k, i) => {
      rockMesh.setMatrixAt(i, m.compose(new THREE.Vector3(k.x, k.s * 0.2, k.z), q.setFromEuler(e.set(0, k.yaw, 0)), new THREE.Vector3(k.s, k.s * 0.6, k.s * 0.9)));
      rockMesh.setColorAt(i, color.set(palette.rock).offsetHSL(0, 0, (r() - 0.5) * 0.12));
    });
    rockMesh.castShadow = true;
    rockMesh.receiveShadow = true;

    // Lily pads (notched discs) and a few lotus flowers sitting on them.
    const pads: { x: number; z: number; s: number; yaw: number; phase: number }[] = [];
    for (let guard = 0; pads.length < LILY_COUNT && guard < 500; guard++) {
      const a = r() * Math.PI * 2;
      const [x, z] = onEllipse(a, FOUNTAIN_KEEP + 0.15 + r() * 0.35); // clear of the fountain in the middle
      const s = 0.25 + r() * 0.2;
      if (pads.some((p) => Math.hypot(p.x - x, p.z - z) < p.s + s + 0.3)) continue;
      pads.push({ x, z, s, yaw: r() * Math.PI * 2, phase: r() * 10 });
    }
    const padMesh = new THREE.InstancedMesh(
      lilyPadGeometry(),
      shade(new THREE.MeshStandardMaterial({ roughness: 0.45, side: THREE.DoubleSide, vertexColors: true }), { scatter: 0.6 }),
      pads.length,
    );
    pads.forEach((_, i) => padMesh.setColorAt(i, color.set('#5B9440').offsetHSL((r() - 0.5) * 0.06, 0, (r() - 0.5) * 0.1)));
    padMesh.receiveShadow = true;
    const flowerPads = pads.slice(0, 3);
    const flowerMesh = new THREE.InstancedMesh(lotusGeometry(), shade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), { scatter: 1 }), flowerPads.length);
    flowerMesh.castShadow = true;

    // Reeds with cattail heads, kept to the far (north) side so they frame the pond without hiding it.
    const reeds: { x: number; z: number; h: number; phase: number; head: boolean }[] = [];
    for (let i = 0; i < REED_COUNT; i++) {
      const cluster = Math.floor(r() * 4);
      const a = Math.PI + 0.35 + cluster * 0.75 + (r() - 0.5) * 0.4;
      const [x, z] = onEllipse(a, 0.94 + r() * 0.14);
      reeds.push({ x, z, h: 0.75 + r() * 0.65, phase: r() * 10, head: r() > 0.45 });
    }
    const reedMesh = new THREE.InstancedMesh(reedGeometry(), new THREE.MeshStandardMaterial({ color: '#6F8F42', roughness: 0.8, side: THREE.DoubleSide }), reeds.length);
    // every reed turned its own way and a little greener or drier
    reeds.forEach((_, i) => reedMesh.setColorAt(i, color.setRGB(0.8 + hash(i) * 0.5, 0.85 + hash(i + 50) * 0.25, 0.8)));
    const headMesh = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.03, 0.17, 3, 8), new THREE.MeshStandardMaterial({ color: '#6B4A2E' }), reeds.length);
    reedMesh.castShadow = headMesh.castShadow = true;

    // Koi.
    const fish: Fish[] = Array.from({ length: FISH_COUNT }, () => {
      const [x, z] = onEllipse(r() * Math.PI * 2, FOUNTAIN_KEEP + 0.1 + r() * 0.35);
      return { x, z, y: 0.1, heading: r() * Math.PI * 2, speed: 0.4, cruise: 0.3 + r() * 0.2, wander: 0, scare: 0, phase: r() * 10, scale: 0.85 + r() * 0.5, depth: 0.07 + r() * 0.06, rise: 0, nextRise: 3 + r() * 10 };
    });
    const fishGeometry = koiGeometry();
    const swim = new THREE.InstancedBufferAttribute(new Float32Array(FISH_COUNT * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const base = new Float32Array(FISH_COUNT * 3);
    const patch = new Float32Array(FISH_COUNT * 3);
    fish.forEach((_, i) => {
      const [b, p] = koiColors[i % koiColors.length];
      color.set(b).toArray(base, i * 3);
      color.set(p).toArray(patch, i * 3);
      swim.setZ(i, r() * 10);
    });
    fishGeometry.setAttribute('aSwim', swim);
    fishGeometry.setAttribute('aBaseColor', new THREE.InstancedBufferAttribute(base, 3));
    fishGeometry.setAttribute('aPatchColor', new THREE.InstancedBufferAttribute(patch, 3));
    const fishMesh = new THREE.InstancedMesh(fishGeometry, koiMaterial(), FISH_COUNT);
    fishMesh.castShadow = true;
    fishMesh.frustumCulled = false;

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

    return { water, time, rocks, rockMesh, pads, padMesh, flowerPads, flowerMesh, reeds, reedMesh, headMesh, fish, fishMesh, swim, drops, dropMesh, sand: sandMaterial(time), surface: surfaceGeometry() };
  }, []);

  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3(), up: new THREE.Vector3() }), []);

  const addRipple = (x: number, z: number, strength: number, now: number) => {
    scene.water.uniforms.uRipples.value[rippleIndex.current].set(x, z, now, strength);
    rippleIndex.current = (rippleIndex.current + 1) % MAX_RIPPLES;
  };

  const spray = (x: number, z: number, vx: number, vz: number, count: number) => {
    const { drops } = scene;
    for (let i = 0; i < MAX_DROPS && count > 0; i++) {
      if (drops[i]) continue;
      count--;
      const a = Math.random() * Math.PI * 2;
      const out = 1 + Math.random() * 1.5;
      drops[i] = {
        x: x + Math.cos(a) * 0.7,
        y: pond.water,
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
    const now = clock.elapsedTime;
    const { m, q, e, p, s, up } = tmp;
    scene.time.value = now;

    // Actors near or in the water: ripples as they approach, splash + spray when they drive in.
    const moving: { x: number; z: number; speed: number }[] = [];
    for (const a of actors) {
      let t = tracks.current.get(a);
      if (!t) {
        t = { x: a.x, z: a.z, inside: false, lastRipple: 0 };
        tracks.current.set(a, t);
      }
      const vx = (a.x - t.x) / Math.max(rawDt, 1e-3);
      const vz = (a.z - t.z) / Math.max(rawDt, 1e-3);
      const speed = Math.hypot(vx, vz);
      t.x = a.x;
      t.z = a.z;
      const d = pondDistance(a.x, a.z);
      moving.push({ x: a.x, z: a.z, speed });
      const inside = a.radius > 0 && d < 1;
      if (inside) {
        if (!t.inside && speed > 1.5) {
          splash(Math.min(speed / 12, 1), { x: a.x, y: pond.water, z: a.z });
          spray(a.x, a.z, vx, vz, 10 + Math.floor(speed * 2));
          addRipple(a.x, a.z, 1, now);
          t.lastRipple = now;
        }
        if (speed > 1) {
          spray(a.x, a.z, vx, vz, Math.random() < speed * dt * 4 ? 2 : 0);
          if (now - t.lastRipple > 0.2) {
            addRipple(a.x, a.z, Math.min(speed / 8, 1), now);
            t.lastRipple = now;
          }
        }
      } else if (d < 1.35 && speed > 2 && now - t.lastRipple > 0.5) {
        // footsteps / engine rumble on the bank make small rings at the nearest shore point
        const k = 0.95 / d;
        addRipple(pond.x + (a.x - pond.x) * k, pond.z + (a.z - pond.z) * k, 0.35, now);
        t.lastRipple = now;
      }
      t.inside = inside;
    }

    // Koi: wander, stay inside the ellipse, keep apart, flee from anything nearby.
    const { fish, fishMesh, swim } = scene;
    fish.forEach((f, i) => {
      const dirX = Math.sin(f.heading);
      const dirZ = Math.cos(f.heading);
      f.wander = THREE.MathUtils.clamp(f.wander + (Math.random() - 0.5) * dt * 3, -1, 1);
      let sx = Math.sin(f.heading + f.wander);
      let sz = Math.cos(f.heading + f.wander);

      const ahead = pondDistance(f.x + dirX * 0.9, f.z + dirZ * 0.9);
      if (ahead > 0.6) {
        const cx = pond.x - f.x;
        const cz = pond.z - f.z;
        const cl = Math.hypot(cx, cz) || 1;
        sx += (cx / cl) * (ahead - 0.6) * 8;
        sz += (cz / cl) * (ahead - 0.6) * 8;
      }
      // steer round the fountain in the middle
      const nearC = pondDistance(f.x + dirX * 0.9, f.z + dirZ * 0.9);
      if (nearC < FOUNTAIN_KEEP + 0.15) {
        const ox = f.x - pond.x;
        const oz = f.z - pond.z;
        const ol = Math.hypot(ox, oz) || 1;
        sx += (ox / ol) * (FOUNTAIN_KEEP + 0.15 - nearC) * 8;
        sz += (oz / ol) * (FOUNTAIN_KEEP + 0.15 - nearC) * 8;
      }
      for (const o of fish) {
        if (o === f) continue;
        const dx = f.x - o.x;
        const dz = f.z - o.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.5 && d > 1e-4) {
          sx += (dx / d) * (0.5 - d) * 4;
          sz += (dz / d) * (0.5 - d) * 4;
        } else if (d < 1.5) {
          sx += Math.sin(o.heading) * 0.15;
          sz += Math.cos(o.heading) * 0.15;
        }
      }
      for (const a of moving) {
        const dx = f.x - a.x;
        const dz = f.z - a.z;
        const d = Math.hypot(dx, dz);
        const range = 4 + Math.min(a.speed, 10) * 0.2;
        // someone sitting still on the bank is ignored; only movement scares the koi
        if (d > range || d < 1e-4 || a.speed < 0.3) continue;
        const k = 1 - d / range;
        sx += (dx / d) * k * 6;
        sz += (dz / d) * k * 6;
        f.scare = Math.max(f.scare, k);
      }

      const target = Math.atan2(sx, sz);
      const diff = Math.atan2(Math.sin(target - f.heading), Math.cos(target - f.heading));
      const turnRate = 1.6 + f.scare * 4;
      f.heading += THREE.MathUtils.clamp(diff, -turnRate * dt, turnRate * dt);
      f.speed = THREE.MathUtils.lerp(f.speed, f.cruise + f.scare * 1.8, 1 - Math.exp(-3 * dt));
      f.x += Math.sin(f.heading) * f.speed * dt;
      f.z += Math.cos(f.heading) * f.speed * dt;
      const d = pondDistance(f.x, f.z);
      if (d > 0.82) {
        // hard wall just inside the rocks
        f.x = pond.x + (f.x - pond.x) * (0.82 / d);
        f.z = pond.z + (f.z - pond.z) * (0.82 / d);
        f.heading = Math.atan2(pond.x - f.x, pond.z - f.z);
      }
      if (d < FOUNTAIN_KEEP) {
        // never inside the fountain's stone: push back out and turn away from it
        const k = FOUNTAIN_KEEP / Math.max(d, 1e-3);
        f.x = pond.x + (f.x - pond.x) * k;
        f.z = pond.z + (f.z - pond.z) * k;
        f.heading = Math.atan2(f.x - pond.x, f.z - pond.z);
      }
      f.scare = Math.max(0, f.scare - dt * 0.5);

      // Now and then a calm fish rises to the surface, making a ring.
      if (f.rise === 0 && f.scare === 0 && now > f.nextRise) f.rise = 1e-4;
      if (f.rise > 0) {
        const before = f.rise;
        f.rise += dt / 1.6;
        if (before < 0.5 && f.rise >= 0.5) addRipple(f.x + Math.sin(f.heading) * 0.2 * f.scale, f.z + Math.cos(f.heading) * 0.2 * f.scale, 0.6, now);
        if (f.rise >= 1 || f.scare > 0) {
          f.rise = 0;
          f.nextRise = now + 5 + Math.random() * 10;
        }
      }
      f.y = f.depth + Math.sin(Math.min(f.rise, 1) * Math.PI) * (pond.water - 0.03 - f.depth);

      f.phase += dt * (5 + f.speed * 10);
      swim.setXY(i, f.phase, 0.03 + Math.min(f.speed, 2) * 0.035);
      fishMesh.setMatrixAt(i, m.compose(p.set(f.x, f.y, f.z), q.setFromEuler(e.set(0, f.heading, 0)), s.setScalar(f.scale)));
    });
    swim.needsUpdate = true;
    fishMesh.instanceMatrix.needsUpdate = true;

    // Lily pads and flowers bob on the small waves.
    scene.pads.forEach((pad, i) => {
      const bob = Math.sin(now * 1.3 + pad.phase);
      q.setFromEuler(e.set(bob * 0.04, pad.yaw + Math.sin(now * 0.2 + pad.phase) * 0.15, Math.cos(now * 1.1 + pad.phase) * 0.04));
      m.compose(p.set(pad.x, pond.water + 0.006 + bob * 0.006, pad.z), q, s.setScalar(pad.s));
      scene.padMesh.setMatrixAt(i, m);
      if (i < scene.flowerPads.length) {
        m.compose(p, q, s.setScalar(1));
        scene.flowerMesh.setMatrixAt(i, m);
      }
    });
    scene.padMesh.instanceMatrix.needsUpdate = true;
    scene.flowerMesh.instanceMatrix.needsUpdate = true;

    // Reeds sway in the wind.
    scene.reeds.forEach((reed, i) => {
      q.setFromEuler(e.set(Math.sin(now * 1.4 + reed.phase) * 0.05 + 0.03, reed.phase, Math.cos(now * 1.1 + reed.phase) * 0.06 - 0.04));
      scene.reedMesh.setMatrixAt(i, m.compose(p.set(reed.x, 0, reed.z), q, s.set(1, reed.h, 1)));
      up.set(0, reed.h, 0).applyQuaternion(q).add(p);
      scene.headMesh.setMatrixAt(i, m.compose(up, q, s.setScalar(reed.head ? 1 : 0)));
    });
    scene.reedMesh.instanceMatrix.needsUpdate = true;
    scene.headMesh.instanceMatrix.needsUpdate = true;

    // Splash droplets.
    let anyDrop = false;
    scene.drops.forEach((d, i) => {
      if (!d) return;
      anyDrop = true;
      d.age += dt;
      d.vy -= 9.8 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.age > d.life || (d.vy < 0 && d.y < pond.water)) {
        scene.drops[i] = null;
        scene.dropMesh.setMatrixAt(i, m.makeScale(0, 0, 0));
        return;
      }
      scene.dropMesh.setMatrixAt(i, m.compose(p.set(d.x, d.y, d.z), q.identity(), s.setScalar(d.size * (1 - d.age / d.life * 0.5))));
    });
    if (anyDrop) scene.dropMesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {/* rim rocks block the car; the beach gap on the south side lets it drive in */}
      <RigidBody type="fixed" colliders={false} userData={{ material: 'stone' }}>
        {scene.rocks.map((k, i) => (
          <CylinderCollider key={i} args={[0.5, k.s * 0.8]} position={[k.x, 0.5, k.z]} />
        ))}
      </RigidBody>
      {/* sandy shore, then the pond bed with caustics */}
      <mesh position={[pond.x, 0.008, pond.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[pond.rx * 1.25, pond.rz * 1.25, 1]} receiveShadow ref={notMirrored}>
        <circleGeometry args={[1, 48]} />
        <meshStandardMaterial color="#E9D5A6" roughness={1} />
      </mesh>
      <mesh position={[pond.x, 0.012, pond.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[pond.rx * 1.1, pond.rz * 1.1, 1]} material={scene.sand} receiveShadow ref={notMirrored}>
        <circleGeometry args={[1, 48]} />
      </mesh>
      <mesh position={[pond.x, pond.water, pond.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[pond.rx, pond.rz, 1]} material={scene.water} ref={notMirrored} onBeforeRender={mirrorOnto('pond')}>
        <primitive object={scene.surface} attach="geometry" />
      </mesh>
      <primitive object={scene.rockMesh} />
      <primitive object={scene.padMesh} ref={notMirrored} />
      <primitive object={scene.flowerMesh} />
      <primitive object={scene.reedMesh} />
      <primitive object={scene.headMesh} />
      <primitive object={scene.fishMesh} ref={notMirrored} />
      <primitive object={scene.dropMesh} />
      <Fountain onRipple={addRipple} />
    </group>
  );
}
