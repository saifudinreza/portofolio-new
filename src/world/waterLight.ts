import * as THREE from 'three';
import { palette } from './layout';
import type { DaySample } from './dayCycle';

/**
 * The sky and sun as the water sees them, shared by every water shader and refreshed by the day cycle, so the river,
 * the ponds and the sea mirror the sky that is really overhead and sparkle in the colour of the current sun or moon.
 */
export const waterLight = {
  uSky: { value: new THREE.Color(palette.sky) },
  uZenith: { value: new THREE.Color('#8FCFD6') },
  uSun: { value: new THREE.Vector3(12, 22, 8).normalize() },
  uSunColor: { value: new THREE.Color('#FFD9A0') },
  /** how much daylight falls on the water itself, so it does not glow in the dark */
  uAmbient: { value: 1 },
};

export function updateWaterLight(s: DaySample) {
  waterLight.uAmbient.value = 1 - 0.7 * s.night;
  waterLight.uSky.value.copy(s.horizon);
  waterLight.uZenith.value.copy(s.zenith);
  waterLight.uSun.value.set(12, s.sunHeight, 8).normalize();
  waterLight.uSunColor.value.copy(s.sun).multiplyScalar(Math.min(1.2, 0.25 + s.sunIntensity * 0.4) * (0.3 + 0.7 * Math.min(1, s.sunGlow)));
}

/**
 * Point a material at shared uniforms. UniformsUtils.merge copies the values, so uniforms passed through it stop
 * following their source (this is how the river and the waterfalls once stood still); assign shared ones afterwards.
 */
export function shareUniforms(material: THREE.ShaderMaterial, shared: Record<string, THREE.IUniform>) {
  Object.assign(material.uniforms, shared);
  return material;
}

/** GLSL: declarations and helpers for reflecting that sky and sun. */
export const waterLightGlsl = /* glsl */ `
uniform vec3 uSky;
uniform vec3 uZenith;
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform float uAmbient;

vec3 skyReflection(vec3 n, vec3 v) {
  return mix(uSky, uZenith, pow(clamp(reflect(-v, n).y, 0.0, 1.0), 0.8));
}

// Sun glitter: small steep wavelets, finer than the visible waves, that flash when one happens to mirror the sun.
// Fades with distance, where the wavelets would be smaller than a pixel and only shimmer.
vec3 sunGlitter(vec2 p, vec3 n, vec3 v, float time, float dist) {
  vec2 s = vec2(
    sin(p.x * 5.3 + p.y * 2.1 + time * 1.9) + sin(p.x * 9.7 - p.y * 7.3 - time * 2.6),
    sin(p.y * 6.1 - p.x * 1.7 - time * 1.6) + sin(p.y * 11.3 + p.x * 6.7 + time * 2.9));
  vec3 g = normalize(vec3(n.x + s.x * 0.24, n.y, n.z + s.y * 0.24));
  float glint = pow(max(dot(g, normalize(uSun + v)), 0.0), 260.0);
  return uSunColor * glint * 1.6 * (1.0 - smoothstep(25.0, 80.0, dist));
}
`;
