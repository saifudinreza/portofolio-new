import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { mossyStoneMaterial, rockGeometry } from './stone';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RIVER_HALF_WIDTH, WORLD_SIZE, palette, riverDistance, rng } from './layout';
import { day, daySample, trackCloud } from './dayCycle';
import { shareUniforms, waterLight, waterLightGlsl } from './waterLight';

const HALF = WORLD_SIZE / 2;
export const SEA_LEVEL = -1.4;

/** Brightness of the sky and ground halves of the reflection map. */
const ENV_SKY = 1.3;
const ENV_GROUND = 0.6;
const neutral = new THREE.Color();

const envFragment = /* glsl */ `
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uSunTint;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 sky = mix(uHorizon, uZenith, pow(clamp(d.y, 0.0, 1.0), 0.55));
  vec3 col = mix(uGround, sky, smoothstep(-0.06, 0.04, d.y));
  // the sun with a wide halo, and a bright cloud bank opposite: what gives curved paint and chrome their highlights
  float s = max(dot(d, uSunDir), 0.0);
  col += uSunTint * (pow(s, 90.0) * 9.0 + pow(s, 10.0) * 0.7);
  col += sky * 0.9 * smoothstep(0.12, 0.3, d.y) * smoothstep(0.62, 0.36, d.y) * smoothstep(0.1, 0.8, sin(atan(d.z, d.x) * 3.0 + 1.0));
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Image-based lighting without an HDRI file: the sky as it is right now (colours, sun, sand below) is baked into a
 * small reflection map for paint, chrome and glass, and baked again only when the time of day or the rain has moved
 * on enough to notice. Each bake takes one frame a few milliseconds.
 */
export function EnvLighting() {
  const { gl, scene } = useThree();
  const env = useMemo(() => {
    const material = new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vDir;\nvoid main() {\n  vDir = position;\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}',
      fragmentShader: envFragment,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uHorizon: { value: new THREE.Color() },
        uZenith: { value: new THREE.Color() },
        uGround: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3() },
        uSunTint: { value: new THREE.Color() },
      },
    });
    const room = new THREE.Scene();
    room.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), material));
    return { material, room };
  }, []);
  const baked = useRef<{ target: THREE.WebGLRenderTarget | null; t: number; rain: number }>({ target: null, t: -1, rain: -1 });
  const pmrem = useMemo(() => new THREE.PMREMGenerator(gl), [gl]);

  useFrame(() => {
    const b = baked.current;
    if (b.target && Math.abs(day.t - b.t) < 0.02 && Math.abs(day.rain - b.rain) < 0.25) return;
    const u = env.material.uniforms;
    u.uHorizon.value.copy(daySample.horizon);
    u.uZenith.value.copy(daySample.zenith);
    u.uGround.value.copy(daySample.hemiGround).multiplyScalar(0.8);
    u.uSunDir.value.set(12, daySample.sunHeight, 8).normalize();
    u.uSunTint.value.copy(daySample.sun).multiplyScalar(Math.min(1, daySample.sunIntensity / 2.5));
    // Only the colours follow the sky; the strength of the fill light belongs to scene.environmentIntensity (see
    // dayCycle), and dimming it twice made the nights pitch black. After dark the map leans back to a neutral warm
    // tone, because a deep blue one turns everything it lights blue.
    const night = daySample.night;
    const level = (c: THREE.Color, to: number) => {
      c.multiplyScalar(Math.min(40, to / Math.max(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, 0.001)));
      return c.lerp(neutral.set('#E9D2AA').multiplyScalar(to / 0.66), 0.25 + 0.55 * night);
    };
    level(u.uHorizon.value, ENV_SKY * 0.8);
    level(u.uZenith.value, ENV_SKY);
    level(u.uGround.value, ENV_GROUND);
    u.uSunTint.value.multiplyScalar(1 - 0.85 * night);
    const old = b.target;
    b.target = pmrem.fromScene(env.room, 0, 0.1, 100, { size: 128 });
    b.t = day.t;
    b.rain = day.rain;
    scene.environment = b.target.texture;
    old?.dispose();
  });

  useEffect(() => {
    const b = baked.current;
    return () => {
      scene.environment = null;
      b.target?.dispose();
      b.target = null;
      pmrem.dispose();
    };
  }, [scene, pmrem]);
  return null;
}

// ---------- sky ----------

const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const skyFragment = /* glsl */ `
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uSunDir;
uniform float uSunGlow;
varying vec3 vDir;
void main() {
  float h = clamp(vDir.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
  float sun = max(dot(vDir, uSunDir), 0.0);
  col += vec3(1.0, 0.86, 0.6) * (pow(sun, 12.0) * 0.35 + pow(sun, 400.0) * 1.2) * uSunGlow;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Warm gradient dome with a soft sun glow. Follows the camera so it is never clipped, and is drawn after the
 * other opaque objects so only the pixels the island leaves uncovered get shaded (same for the sea). */
export function Sky() {
  const ref = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uHorizon: { value: new THREE.Color(palette.sky) },
          uZenith: { value: new THREE.Color('#A9D8DA') },
          uSunDir: { value: new THREE.Vector3(12, 22, 8).normalize() },
          uSunGlow: { value: 1 },
        },
      }),
    [],
  );
  useFrame(({ camera }) => {
    ref.current?.position.copy(camera.position);
    // the dome's colours and the sun's glow follow the time of day
    const u = material.uniforms;
    u.uHorizon.value.copy(daySample.horizon);
    u.uZenith.value.copy(daySample.zenith);
    u.uSunDir.value.set(12, daySample.sunHeight, 8).normalize();
    u.uSunGlow.value = daySample.sunGlow;
  });
  return (
    <mesh ref={ref} material={material} renderOrder={1000} frustumCulled={false}>
      <sphereGeometry args={[150, 32, 16]} />
    </mesh>
  );
}

/** Puffy low-poly clouds drifting slowly across the island and wrapping around. */
export function Clouds() {
  const { mesh, clouds } = useMemo(() => {
    const r = rng(77);
    const puffs: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const s = 1.4 + r() * 1.6;
      puffs.push(new THREE.IcosahedronGeometry(s, 1).translate((i - 2.5) * 1.6, (r() - 0.3) * 1.2, (r() - 0.5) * 2));
    }
    const geometry = mergeGeometries(puffs)!;
    geometry.scale(1, 0.55, 1);
    const count = 12;
    const mesh = new THREE.InstancedMesh(geometry, trackCloud(new THREE.MeshStandardMaterial({ color: '#FFF8EC', roughness: 1, flatShading: true, emissive: '#FFF1DC', emissiveIntensity: 0.25 })), count);
    mesh.frustumCulled = false;
    const clouds = Array.from({ length: count }, () => ({ x: (r() * 2 - 1) * 110, z: (r() * 2 - 1) * 110, y: 26 + r() * 14, s: 0.8 + r() * 1.1, yaw: r() * Math.PI }));
    return { mesh, clouds };
  }, []);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) }), []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 30);
    clouds.forEach((c, i) => {
      c.x += dt * 1.2;
      if (c.x > 120) c.x -= 240;
      mesh.setMatrixAt(i, tmp.m.compose(tmp.p.set(c.x, c.y, c.z), tmp.q.setFromAxisAngle(tmp.up, c.yaw), tmp.s.setScalar(c.s)));
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={mesh} />;
}

// ---------- sea and cliffs ----------

const seaVertex = /* glsl */ `
#include <fog_pars_vertex>
uniform float uTime;
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  world.y += sin(world.x * 0.18 + uTime * 0.9) * 0.08 + sin(world.z * 0.23 - uTime * 0.7) * 0.06;
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const seaFragment = /* glsl */ `
#include <fog_pars_fragment>
uniform float uTime;
uniform float uHalf;
uniform vec3 uShallow;
uniform vec3 uDeep;
${waterLightGlsl}
varying vec3 vWorld;
void main() {
  // distance from the island's square shore
  vec2 q = abs(vWorld.xz) - vec2(uHalf);
  float shore = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 22.0, shore));
  float ripple = sin(vWorld.x * 1.3 + uTime * 1.6) * sin(vWorld.z * 1.1 - uTime * 1.3);
  col += vec3(0.06) * smoothstep(0.6, 1.0, ripple);
  col *= uAmbient;
  // the sky mirrored at a shallow angle, and the sun glittering on the swell
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vec3(cos(vWorld.x * 0.9 + uTime * 0.9) * 0.08, 1.0, cos(vWorld.z * 0.8 - uTime * 0.7) * 0.08));
  col = mix(col, skyReflection(n, v), (0.05 + 0.95 * pow(1.0 - max(dot(n, v), 0.0), 4.0)) * 0.6);
  col += sunGlitter(vWorld.xz * 0.6, n, v, uTime, distance(cameraPosition, vWorld));
  float foam = (1.0 - smoothstep(0.0, 3.0, shore)) * (0.6 + 0.4 * sin(shore * 3.0 - uTime * 2.5));
  col = mix(col, vec3(1.0, 0.98, 0.94) * uAmbient, clamp(foam, 0.0, 1.0) * 0.8);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** Turquoise sea around the island with gentle swell and foam along the cliffs. */
export function Sea() {
  const material = useMemo(
    () =>
      shareUniforms(new THREE.ShaderMaterial({
        vertexShader: seaVertex,
        fragmentShader: seaFragment,
        fog: true,
        uniforms: THREE.UniformsUtils.merge([
          THREE.UniformsLib.fog,
          { uTime: { value: 0 }, uHalf: { value: HALF + 1.5 }, uShallow: { value: new THREE.Color('#6CC7BA') }, uDeep: { value: new THREE.Color('#2C8C95') } },
        ]),
      }), waterLight),
    [],
  );
  useFrame(({ clock }) => (material.uniforms.uTime.value = clock.elapsedTime));
  return (
    <mesh material={material} position={[0, SEA_LEVEL, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={999}>
      <planeGeometry args={[420, 420, 60, 60]} />
    </mesh>
  );
}

/** Ring of chunky rocks around the island's edge, replacing the flat box skirt. */
export function Cliffs() {
  const mesh = useMemo(() => {
    const r = rng(55);
    const rocks: { x: number; y: number; z: number; s: number; yaw: number; tilt: number }[] = [];
    for (const side of [0, 1, 2, 3]) {
      for (let t = -HALF - 1; t <= HALF + 1; t += 1.6 + r() * 1.2) {
        const out = HALF + 0.4 + r() * 1.2;
        const s = 1.1 + r() * 1.3;
        const [x, z] = side === 0 ? [t, -out] : side === 1 ? [t, out] : side === 2 ? [-out, t] : [out, t];
        // leave a gap where the river spills over the edge as a waterfall
        if (riverDistance(x, z) < RIVER_HALF_WIDTH + 2.6) continue;
        rocks.push({ x, z, y: -1.6 + r() * 1.1, s, yaw: r() * Math.PI * 2, tilt: (r() - 0.5) * 0.5 });
      }
    }
    const inst = new THREE.InstancedMesh(rockGeometry(11, 1), mossyStoneMaterial(0.3), rocks.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();
    rocks.forEach((k, i) => {
      inst.setMatrixAt(i, m.compose(new THREE.Vector3(k.x, k.y, k.z), q.setFromEuler(e.set(k.tilt, k.yaw, k.tilt * 0.5)), new THREE.Vector3(k.s, k.s * 1.25, k.s)));
      inst.setColorAt(i, c.set(r() > 0.35 ? palette.rock : palette.groundEdge).offsetHSL(0, 0, (r() - 0.5) * 0.1));
    });
    inst.castShadow = false; // nothing out there receives it, and it would cost a shadow pass
    inst.receiveShadow = true;
    return inst;
  }, []);
  return <primitive object={mesh} />;
}
