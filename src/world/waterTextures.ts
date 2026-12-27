// Procedural, tileable textures for the river and the koi pond: ripple normals, caustics and a pebbled bed.
import * as THREE from 'three';
import { rng } from './layout';
import { draw, noiseField, normalCanvas, texture } from './textures';

const SIZE = 256;

/** Normals of small, irregular ripples. Two copies sliding over each other never visibly repeat. */
export const rippleMap = () => texture('water-ripples', () => normalCanvas(noiseField(SIZE, 137, 5), SIZE, 9), { srgb: false });

/**
 * A net of thin bright lines around uneven cells, in one channel. The minimum of two drifting copies looks like light
 * focused on the bed by the waves; the same net also breaks foam up into lace.
 */
export function causticMap() {
  return texture('water-caustics', () => {
    const cells = 7;
    const r = rng(61);
    const px = Array.from({ length: cells * cells }, () => [r(), r()]);
    return draw([SIZE, SIZE], (g) => {
      const img = g.createImageData(SIZE, SIZE);
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          // bent by a few whole waves, so the lines curve instead of meeting in straight-edged polygons
          const ax = (x / SIZE) * Math.PI * 2;
          const ay = (y / SIZE) * Math.PI * 2;
          const fx = (((x / SIZE) * cells + 0.22 * Math.sin(ay * 3 + 1) + 0.12 * Math.sin(ay * 7 + ax * 2)) + cells) % cells;
          const fy = (((y / SIZE) * cells + 0.22 * Math.sin(ax * 3 + 4) + 0.12 * Math.sin(ax * 7 - ay * 2)) + cells) % cells;
          const ix = Math.floor(fx);
          const iy = Math.floor(fy);
          // distance to the nearest and second nearest cell centre; they are equal on the line between two cells
          let near = 9;
          let second = 9;
          for (let j = -1; j <= 1; j++) {
            for (let i = -1; i <= 1; i++) {
              const [ox, oy] = px[((iy + j + cells) % cells) * cells + ((ix + i + cells) % cells)];
              const d = Math.hypot(ix + i + ox - fx, iy + j + oy - fy);
              if (d < near) {
                second = near;
                near = d;
              } else if (d < second) second = d;
            }
          }
          const line = Math.max(0, 1 - (second - near) * 1.5) ** 2.6;
          img.data.set([line * 255, line * 255, line * 255, 255], (y * SIZE + x) * 4);
        }
      }
      g.putImageData(img, 0, 0);
    });
  }, { srgb: false });
}

/** River gravel: overlapping rounded stones in greys, tans and a few greens on dark silt. */
export function pebbleMap() {
  return texture('water-pebbles', () =>
    draw([512, 512], (g, w, h) => {
      const r = rng(83);
      g.fillStyle = '#4E4835';
      g.fillRect(0, 0, w, h);
      const tones = ['#857A62', '#6F6957', '#978867', '#615F52', '#8A7454', '#5B6450', '#A3967A'];
      for (let i = 0; i < 1100; i++) {
        const s = 5 + r() ** 2.6 * 19;
        const x = r() * w;
        const y = r() * h;
        const ratio = 0.62 + r() * 0.3;
        const turn = r() * Math.PI;
        const tone = tones[Math.floor(r() * tones.length)];
        // drawn again across each border it touches, so the texture tiles
        for (const ox of [-w, 0, w]) {
          for (const oy of [-h, 0, h]) {
            if (x + ox < -s - 4 || x + ox > w + s + 4 || y + oy < -s - 4 || y + oy > h + s + 4) continue;
            g.save();
            g.translate(x + ox, y + oy);
            g.fillStyle = 'rgba(30,28,18,0.55)';
            g.beginPath();
            g.ellipse(s * 0.1, s * 0.16, s * 1.06, s * ratio * 1.08, turn, 0, Math.PI * 2);
            g.fill();
            const lit = g.createRadialGradient(-s * 0.3, -s * 0.35, s * 0.1, 0, 0, s * 1.15);
            lit.addColorStop(0, 'rgba(255,250,232,0.2)');
            lit.addColorStop(0.5, 'rgba(255,250,232,0)');
            lit.addColorStop(1, 'rgba(25,22,12,0.35)');
            for (const fill of [tone, lit]) {
              g.fillStyle = fill;
              g.beginPath();
              g.ellipse(0, 0, s, s * ratio, turn, 0, Math.PI * 2);
              g.fill();
            }
            g.restore();
          }
        }
      }
    }));
}

/** The maps every surface of the river and the pond reads. */
export const waterMaps = (): Record<string, THREE.IUniform> => ({ uRippleMap: { value: rippleMap() }, uCaustics: { value: causticMap() } });

/** GLSL for the river and the pond. Needs waterLightGlsl and mirrorGlsl first. */
export const waterSurfaceGlsl = /* glsl */ `
uniform sampler2D uRippleMap;
uniform sampler2D uCaustics;

/** Slope of the surface from two ripple layers; xy are along the axes of the coordinates passed in. */
vec2 rippleSlope(vec2 a, vec2 b) {
  return (texture2D(uRippleMap, a).xy + texture2D(uRippleMap, b).xy - 1.0);
}

/** Share of light that is mirrored. With a real reflection to show, water seen from above gives more of it than physics would. */
float waterFresnel(vec3 n, vec3 v) {
  float base = mix(0.05, 0.2, uMirrorOn);
  return base + (1.0 - base) * pow(1.0 - max(dot(n, v), 0.0), 4.0);
}

/**
 * What the water mirrors: the world where the mirror holds it, and otherwise the sky, with the dark band of banks and
 * trees that a low, flat reflection picks up instead.
 */
vec3 waterReflection(vec3 world, vec3 n, vec3 v) {
  float up = clamp(reflect(-v, n).y, 0.0, 1.0);
  vec3 trees = vec3(0.09, 0.15, 0.07) * uAmbient;
  vec3 sky = mix(mix(trees, uSky, 0.35), skyReflection(n, v), smoothstep(0.04, 0.3, up));
  vec4 seen = mirrored(world, n);
  return sky * (1.0 - clamp(seen.a, 0.0, 1.0)) + seen.rgb;
}

/** Sun on the ripples: a tight sparkle inside a soft sheen. */
vec3 waterGlint(vec3 n, vec3 v, float dist) {
  float s = max(dot(n, normalize(uSun + v)), 0.0);
  return uSunColor * (pow(s, 420.0) * 1.5 + pow(s, 60.0) * 0.12) * (1.0 - smoothstep(30.0, 90.0, dist));
}

/** Foam as lace: dense where amount is 1, breaking into a net of bubbles as it fades. */
float foamLace(vec2 uv, float amount) {
  uv += (texture2D(uRippleMap, uv * 0.7).xy - 0.5) * 0.35;
  float net = max(texture2D(uCaustics, uv).r, texture2D(uCaustics, uv * 2.3 + 0.37).r * 0.85);
  return smoothstep(1.0 - amount, 1.7 - amount, net * 0.9 + amount * 0.35) * smoothstep(0.0, 0.15, amount);
}
`;

/** GLSL: light the waves focus on the bed. Needs uCaustics. */
export const causticGlsl = /* glsl */ `
float causticLight(vec2 p, float time) {
  float a = texture2D(uCaustics, p * 0.21 + vec2(time * 0.021, time * 0.013)).r;
  float b = texture2D(uCaustics, p * 0.17 - vec2(time * 0.017, time * 0.024) + 0.4).r;
  return min(a, b) * 2.0;
}
`;
