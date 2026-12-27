import { useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useStore } from '../store';
import { carState } from './carState';
import { RIVER_WATER, pond, riverDistance } from './layout';

/**
 * Planar reflections on the pond and the river (High only). The world is drawn once more from below the water, small
 * and without grass, sky or shadow pass, and the water shaders look it up. Where nothing was drawn the picture is
 * transparent and the water keeps mirroring the sky it computes itself (see waterReflection).
 *
 * The two waters lie at different heights and each height needs its own picture, so only the one nearer to the car
 * gets it; the strength fades out and in when that changes.
 */
const picture = { uMirror: { value: null as THREE.Texture | null }, uMirrorMatrix: { value: new THREE.Matrix4() } };
const waters = {
  pond: { height: pond.water, uMirrorOn: { value: 0 } },
  river: { height: RIVER_WATER, uMirrorOn: { value: 0 } },
};
type Water = keyof typeof waters;

export const mirrorUniforms = (water: Water): Record<string, THREE.IUniform> => ({ ...picture, uMirrorOn: waters[water].uMirrorOn });

/** GLSL: the mirrored world at a point of the water, premultiplied by how much of it is covered. */
export const mirrorGlsl = /* glsl */ `
uniform sampler2D uMirror;
uniform mat4 uMirrorMatrix;
uniform float uMirrorOn;

vec4 mirrored(vec3 world, vec3 n) {
  if (uMirrorOn <= 0.0) return vec4(0.0);
  vec4 at = uMirrorMatrix * vec4(world, 1.0);
  return texture2D(uMirror, at.xy / at.w + n.xz * 0.09) * uMirrorOn;
}
`;

const hidden = new Set<THREE.Object3D>();
/** Ref callback for objects the reflection leaves out, because they are too small to see in it or lie under the water. */
export const notMirrored = (o: THREE.Object3D | null) => {
  if (!o) return;
  hidden.add(o);
  return () => void hidden.delete(o);
};

/** How close (metres) the water has to be to the car, and how fast the reflection fades in and out. */
const REACH = 16;
const FADE_PER_SECOND = 2.5;
/** Share of the screen's resolution; ripples hide the difference. */
const SCALE = 0.25;
/** How far (metres) the reflection sees; past it the water mirrors the sky. */
const FAR = 30;
/** The picture is drawn again every so many frames: its matrix is kept with it, so an old one still lands right. */
const EVERY = 3;

const state = { on: false, active: 'pond' as Water, due: false, frame: 0, target: null as THREE.WebGLRenderTarget | null };

const eye = new THREE.PerspectiveCamera();
const look = new THREE.Vector3();
const from = new THREE.Vector3();
const plane = new THREE.Plane();
const clip = new THREE.Vector4();
const q = new THREE.Vector4();
const size = new THREE.Vector2();
const clearColor = new THREE.Color();

function draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, height: number) {
  from.setFromMatrixPosition(camera.matrixWorld);
  if (from.y <= height + 0.05) return;
  camera.getWorldDirection(look).add(from);
  // the camera and what it looks at, both flipped to the other side of the water
  eye.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
  eye.up.y *= -1;
  eye.position.set(from.x, 2 * height - from.y, from.z);
  eye.lookAt(look.x, 2 * height - look.y, look.z);
  eye.near = camera.near;
  eye.far = FAR;
  eye.fov = camera.fov;
  eye.aspect = camera.aspect;
  eye.updateProjectionMatrix();
  eye.updateMatrixWorld();
  picture.uMirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);

  // Tilt the near plane onto the water, so nothing below it is drawn (Lengyel, "Oblique View Frustum Depth Projection").
  plane.normal.set(0, 1, 0);
  plane.constant = -height;
  plane.applyMatrix4(eye.matrixWorldInverse);
  clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  const p = eye.projectionMatrix.elements;
  q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
  clip.multiplyScalar(2 / clip.dot(q));
  [p[2], p[6], p[10], p[14]] = [clip.x, clip.y, clip.z + 1, clip.w];

  renderer.getDrawingBufferSize(size).multiplyScalar(SCALE).round();
  state.target ??= new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
  state.target.setSize(size.x, size.y);
  // not while it is being drawn into: the water is hidden, but the texture must not stay bound to it either
  picture.uMirror.value = state.target.texture;

  const { background, matrixWorldAutoUpdate } = scene;
  const { autoUpdate } = renderer.shadowMap;
  const before = renderer.getRenderTarget();
  const alpha = renderer.getClearAlpha();
  renderer.getClearColor(clearColor);
  const shown = [...hidden].filter((o) => o.visible);
  for (const o of shown) o.visible = false;
  scene.background = null;
  scene.matrixWorldAutoUpdate = false;
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(state.target);
  renderer.clear();
  renderer.render(scene, eye);
  renderer.setRenderTarget(before);
  renderer.setClearColor(clearColor, alpha);
  renderer.shadowMap.autoUpdate = autoUpdate;
  scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
  scene.background = background;
  for (const o of shown) o.visible = true;
}

/**
 * onBeforeRender for a water mesh. Drawing the reflection from there means it uses the very camera of this frame, and
 * costs nothing while the water is off screen.
 */
export const mirrorOnto = (water: Water): THREE.Object3D['onBeforeRender'] => (renderer, scene, camera) => {
  if (!state.due || state.active !== water) return;
  state.due = false;
  draw(renderer, scene as THREE.Scene, camera as THREE.PerspectiveCamera, waters[water].height);
};

/** Decides every frame which water, if any, gets the reflection. */
export function Mirror() {
  const on = useStore((s) => s.tier === 'high');
  useEffect(() => {
    state.on = on;
    return () => {
      state.on = false;
      state.target?.dispose();
      state.target = null;
      picture.uMirror.value = null;
      waters.pond.uMirrorOn.value = waters.river.uMirrorOn.value = 0;
      state.due = false;
    };
  }, [on]);
  useFrame((_, dt) => {
    if (!state.on) return;
    const toPond = Math.hypot(carState.x - pond.x, carState.z - pond.z) - pond.rx;
    const toRiver = riverDistance(carState.x, carState.z);
    const nearest: Water = toPond < toRiver ? 'pond' : 'river';
    const strength = waters[state.active].uMirrorOn;
    const wanted = state.active === nearest && Math.min(toPond, toRiver) < REACH;
    strength.value = THREE.MathUtils.clamp(strength.value + (wanted ? 1 : -1) * dt * FADE_PER_SECOND, 0, 1);
    if (strength.value === 0) state.active = nearest;
    state.due = strength.value > 0 && (state.frame++ % EVERY === 0 || !state.target);
  });
  return null;
}
