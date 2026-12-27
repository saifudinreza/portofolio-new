// The materials buildings, monuments and decorations are made of, and `Pile`, which collects shapes per material so a
// whole building costs one draw call for each. All of them are shared by every building.
import * as THREE from 'three';
import { mergeParts, metreUv } from './geo';
import { surfaceMaps, type SurfaceKind } from './surfaceTextures';
import { foliageFillMap } from './foliageTextures';
import { trackLamp } from './dayCycle';
import { shade } from './shading';

type Look = {
  color: string;
  map?: SurfaceKind;
  rough?: number;
  metal?: number;
  /** how much moss grows on faces that look up, and how much dirt splashes up from the ground */
  moss?: number;
  grime?: number;
  glow?: [color: string, intensity: number];
  twoSided?: boolean;
  /** relief strength of the normal map */
  relief?: number;
  /** the grain follows the longest side of each part */
  grain?: boolean;
  /** rough to the touch: fine procedural bumps on top of the map */
  gritty?: boolean;
};

const looks = {
  stone: { color: '#D9CFBB', map: 'masonry', rough: 0.95, moss: 0.45, grime: 0.5, gritty: true },
  /** dressed stone without joints: mouldings, steps, columns */
  trim: { color: '#EDE3CF', map: 'plaster', rough: 0.85, moss: 0.18, grime: 0.35, gritty: true },
  wall: { color: '#F1E2C4', map: 'plaster', rough: 0.95, grime: 0.55, gritty: true },
  brick: { color: '#C98A68', map: 'masonry', rough: 0.95, moss: 0.2, grime: 0.4, gritty: true },
  roof: { color: '#D98363', map: 'tiles', rough: 0.85, moss: 0.12 },
  slate: { color: '#5FA79B', map: 'tiles', rough: 0.6, metal: 0.15, relief: 0.6 },
  thatch: { color: '#D9B878', map: 'thatch', rough: 1, moss: 0.12 },
  wood: { color: '#C39468', map: 'boards', rough: 0.85, grime: 0.3, grain: true },
  darkWood: { color: '#94694A', map: 'boards', rough: 0.85, grime: 0.2, grain: true },
  sheet: { color: '#7E9BC4', map: 'corrugated', rough: 0.55, metal: 0.35, grime: 0.45 },
  sheetRoof: { color: '#C9CFD3', map: 'corrugated', rough: 0.5, metal: 0.4 },
  bronze: { color: '#FFFFFF', map: 'bronze', rough: 0.45, metal: 0.55 },
  gold: { color: '#EDBE55', map: 'plaster', rough: 0.28, metal: 0.75, relief: 0.35 },
  iron: { color: '#4A505C', map: 'plaster', rough: 0.55, metal: 0.55, relief: 0.6 },
  rubber: { color: '#33363C', rough: 0.95 },
  leaf: { color: '#86AE5C', rough: 0.95 },
  soil: { color: '#8A6547', map: 'plaster', rough: 1, gritty: true },
  straw: { color: '#E7C774', map: 'thatch', rough: 1 },
  paper: { color: '#FFF6E6', rough: 0.85 },
  cloth: { color: '#FFF1DC', map: 'plaster', rough: 0.95, twoSided: true },
  glass: { color: '#A9D3D6', rough: 0.12, metal: 0.1, glow: ['#FFC26B', 0.3] },
  glow: { color: '#FFF1C9', rough: 0.3, glow: ['#FFC26B', 2.2] },
  goldGlow: { color: '#F7B02A', rough: 0.35, metal: 0.3, glow: ['#F7B02A', 0.8] },
  cyan: { color: '#BFF3F0', rough: 0.3, glow: ['#4FE3D6', 1.5] },
} satisfies Record<string, Look>;

/** A named surface, or paint of any colour (`#rrggbb`; `cloth#rrggbb` for fabric seen from both sides). */
export type Surface = keyof typeof looks | `#${string}` | `cloth#${string}`;

const lookOf = (s: Surface): Look => {
  if (s.startsWith('cloth#')) return { ...looks.cloth, color: s.slice(5) };
  if (s.startsWith('#')) return { color: s, map: 'plaster', rough: 0.6, grime: 0.15, relief: 0.4 };
  return looks[s as keyof typeof looks];
};

/** Moss on faces that look up and dirt near the ground, both broken up by the surface's own texture. */
function weather(material: THREE.MeshStandardMaterial, moss: number, grime: number) {
  const uniforms = { uMoss: { value: moss }, uGrime: { value: grime } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec4 vWeather;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvWeather = vec4((modelMatrix * vec4(position, 1.0)).xyz, normalize(mat3(modelMatrix) * normal).y);',
    );
    shader.fragmentShader = 'uniform float uMoss;\nuniform float uGrime;\nvarying vec4 vWeather;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
float patch1 = sin(vWeather.x * 1.7 + sin(vWeather.z * 2.3) * 1.3) * sin(vWeather.z * 1.9 + vWeather.y * 2.1 + sin(vWeather.x * 3.1));
float patch2 = sin(vWeather.x * 7.3 + vWeather.y * 5.1) * sin(vWeather.z * 8.9 - vWeather.y * 6.3);
float mossy = smoothstep(0.55, 0.95, vWeather.w) * smoothstep(-0.5, 0.7, patch1 + patch2 * 0.5) * uMoss;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.40, 0.16) * (0.75 + 0.25 * patch2), mossy);
float dirt = (1.0 - smoothstep(0.0, 0.75, vWeather.y + patch1 * 0.16 + patch2 * 0.07)) * uGrime;
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.52, 0.40), dirt);`,
    );
  };
}

const made = new Map<Surface, THREE.MeshStandardMaterial>();

export function surface(s: Surface) {
  const hit = made.get(s);
  if (hit) return hit;
  const look = lookOf(s);
  const m = new THREE.MeshStandardMaterial({ color: look.color, roughness: look.rough ?? 0.8, metalness: look.metal ?? 0, side: look.twoSided ? THREE.DoubleSide : THREE.FrontSide });
  if (s === 'leaf') m.map = foliageFillMap();
  else if (look.map) {
    Object.assign(m, surfaceMaps(look.map));
    // the map only takes roughness away, so start a little higher to end up at the look's own value on average
    m.roughness = Math.min(1, m.roughness * 1.15);
    m.normalScale.setScalar(look.relief ?? 1);
  }
  if (look.moss || look.grime) weather(m, look.moss ?? 0, look.grime ?? 0);
  if (look.gritty) shade(m, { detail: [9, 0.02] });
  if (look.twoSided) shade(m, { scatter: 0.6 });
  if (!look.glow) shade(m, { rim: 0.3 });
  if (look.glow) {
    m.emissive.set(look.glow[0]);
    m.emissiveIntensity = look.glow[1];
    trackLamp(m);
  }
  made.set(s, m);
  return m;
}

export type Add = (s: Surface, geometry: THREE.BufferGeometry, at?: THREE.Matrix4) => void;
export type BuiltMesh = { key: string; geometry: THREE.BufferGeometry; material: THREE.Material };

/** Shapes piled up per surface; `meshes()` merges each pile into one geometry with uvs in metres. */
export class Pile {
  private parts = new Map<Surface, THREE.BufferGeometry[]>();

  add: Add = (s, geometry, at) => {
    const g = metreUv(geometry, at, lookOf(s).grain);
    const list = this.parts.get(s);
    if (list) list.push(g);
    else this.parts.set(s, [g]);
  };

  /** The same `add`, but everything lands relative to `frame`. */
  within(frame: THREE.Matrix4): Add {
    return (s, g, at) => this.add(s, g, at ? frame.clone().multiply(at) : frame);
  }

  meshes(): BuiltMesh[] {
    return [...this.parts].map(([s, list]) => ({ key: s, geometry: mergeParts(list, true), material: surface(s) }));
  }
}
