import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { BrightnessContrast, Bloom, EffectComposer, HueSaturation, N8AO, SMAA, TiltShift2, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, Effect, ShaderPass, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { useStore } from '../store';

/**
 * Split-tone grade: shadows lean teal like the sea, highlights lean warm like the sand, midtones barely move.
 * Pushes colour, not brightness, so it sits after tone mapping without clipping.
 */
class SplitToneEffect extends Effect {
  constructor(shadow: string, highlight: string, amount: number) {
    super(
      'SplitToneEffect',
      /* glsl */ `
      uniform vec3 uShadow;
      uniform vec3 uHighlight;
      uniform float uAmount;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = inputColor.rgb;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        vec3 tint = mix(uShadow, uHighlight, smoothstep(0.12, 0.8, l)) - 0.5;
        // strongest in the shadows and highlights, fading out through the midtones
        float w = 0.35 + 0.65 * abs(l - 0.5) * 2.0;
        outputColor = vec4(c + tint * uAmount * w, inputColor.a);
      }`,
      {
        blendFunction: BlendFunction.NORMAL,
        uniforms: new Map<string, THREE.Uniform>([
          ['uShadow', new THREE.Uniform(new THREE.Color(shadow))],
          ['uHighlight', new THREE.Uniform(new THREE.Color(highlight))],
          ['uAmount', new THREE.Uniform(amount)],
        ]),
      },
    );
  }
}

/**
 * Blacks out broken pixels (NaN or infinite) before the bloom sees them. The bloom blurs across the whole screen, so
 * a single one, from any material, would otherwise turn the entire frame black: the flashes along the island's edge
 * (#73). It tests the bits because shader compilers may optimise isnan() away.
 */
function createPixelGuard() {
  return new ShaderPass(
    new THREE.ShaderMaterial({
      name: 'PixelGuard',
      glslVersion: THREE.GLSL3,
      uniforms: { inputBuffer: { value: null } },
      vertexShader: /* glsl */ `
      out vec2 vUv;
      void main() {
        vUv = position.xy * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }`,
      fragmentShader: /* glsl */ `
      uniform highp sampler2D inputBuffer;
      in vec2 vUv;
      layout(location = 0) out highp vec4 outColor;
      void main() {
        highp vec4 c = texture(inputBuffer, vUv);
        bvec4 broken = equal(floatBitsToUint(c) & 0x7f800000u, uvec4(0x7f800000u));
        outColor = any(broken) ? vec4(0.0, 0.0, 0.0, 1.0) : c;
      }`,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.NoBlending,
    }),
    'inputBuffer',
  );
}

/**
 * N8AO notices transparent materials by itself and then draws all of them a second time, only to keep the occlusion
 * off them. With this much glass, water and foliage that cost more than the occlusion itself.
 */
const skipTransparency = (pass: object | null) => {
  if (pass) Object.assign(pass, { autoDetectTransparency: false });
};

// Ambient occlusion is one of the heavier passes on an integrated GPU, so when Auto picked High it is on trial:
// it switches itself off for good if the first few seconds average under this frame rate. Whoever chose High by hand
// asked for the full picture and keeps it.
const AO_MIN_FPS = 50;
const AO_TRIAL_SECONDS = 3;

/**
 * High-quality post-processing: soft ambient occlusion (when the GPU can afford it), a gentle bloom that only
 * catches bright emissives (lights, lanterns, LED bar, boost flame), ACES tone mapping (the composer turns the
 * renderer's off), a teal-and-warm split-tone grade, a light tilt-shift depth of field, a thin vignette and SMAA.
 * Rendered only on the "high" quality setting.
 */
export function PostFx() {
  const [ao, setAo] = useState(true);
  const splitTone = useMemo(() => new SplitToneEffect('#3F9098', '#F4B577', 0.2), []);
  const pixelGuard = useMemo(() => createPixelGuard(), []);
  const trial = useRef({ time: 0, frames: 0, done: false });

  useFrame((_, dt) => {
    const t = trial.current;
    if (t.done || useStore.getState().quality !== 'auto') return;
    // skip the first half second: shader compilation makes the opening frames slow on every machine
    t.time += dt;
    if (t.time < 0.5) return;
    t.frames++;
    if (t.time >= 0.5 + AO_TRIAL_SECONDS) {
      t.done = true;
      if (t.frames / AO_TRIAL_SECONDS < AO_MIN_FPS) setAo(false);
    }
  });

  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {ao ? <N8AO ref={skipTransparency} halfRes quality="performance" aoRadius={1.6} distanceFalloff={0.6} intensity={2.2} color="#3A2A1C" /> : <></>}
      <primitive object={pixelGuard} />
      <Bloom mipmapBlur luminanceThreshold={1.0} luminanceSmoothing={0.25} intensity={0.72} />
      {/* a light tilt-shift: the band around the car stays sharp, the top and bottom of the view soften like a
          miniature. It blurs before tone mapping and grading so every colour step sees the same image. */}
      <TiltShift2 blur={0.1} taper={0.6} samples={8} start={[0, 0.5]} end={[1, 0.5]} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <primitive object={splitTone} />
      <HueSaturation saturation={0.2} />
      <BrightnessContrast brightness={0} contrast={0.1} />
      <Vignette offset={0.32} darkness={0.42} />
      <SMAA />
    </EffectComposer>
  );
}
