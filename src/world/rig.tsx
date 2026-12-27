import { Component, useEffect, useMemo, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { shade } from './shading';

/**
 * Animated GLB models (public/models). Each file is one skinned mesh, so a person or an animal costs a single draw
 * call; colours sit in the vertices, with a slot number per vertex (`_slot`, named by `scene.userData.slots`) so every
 * copy can be recoloured without a material of its own.
 */
const url = (name: string) => `/models/${name}.glb`;
export const loadModels = (names: readonly string[]) => names.forEach((n) => useGLTF.preload(url(n), false, true));

let shared: THREE.MeshStandardMaterial | null = null;
/** Everyone's material. Sunlight reddens inside skin; clothes, hair and fur only let a little through. */
function rigMaterial() {
  if (shared) return shared;
  shared = shade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), { rim: 0.55, scatter: '0.25 + 0.95 * vSkin', tint: '#FF9A78' });
  shared.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute float aSkin;\nvarying float vSkin;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = aSkin;');
    shader.fragmentShader = 'varying float vSkin;\n' + shader.fragmentShader;
  };
  return shared;
}

const FADE = 0.22;

export type Rig = {
  object: THREE.Object3D;
  bone: (name: string) => THREE.Object3D | undefined;
  /** cross-fade to a clip and set how fast it plays; `hold` plays it once and stays on the last frame */
  play: (clip: string, speed?: number, hold?: boolean) => void;
  update: (dt: number) => void;
};

/** One copy of a model, `height` metres tall, with its own colours and animation state. `clips` names the file the animations are in. */
export function useRig(name: string, height: number, colors: Record<string, string>, clips = name): Rig {
  const model = useGLTF(url(name), false, true);
  const { animations } = useGLTF(url(clips), false, true);
  const palette = JSON.stringify(colors);

  const rig = useMemo(() => {
    const inner = cloneSkinned(model.scene);
    const slots = (model.parser.json.extras?.slots ?? []) as string[];
    const wanted = JSON.parse(palette) as Record<string, string>;
    const own: THREE.BufferGeometry[] = [];
    inner.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      // shares every buffer with the original except the colours
      const source = mesh.geometry;
      const g = new THREE.BufferGeometry();
      g.setIndex(source.index);
      for (const [key, attribute] of Object.entries(source.attributes)) g.setAttribute(key, attribute);
      const slot = source.getAttribute('_slot');
      const from = source.getAttribute('color');
      const out = new Float32Array(from.count * 3);
      const skin = new Float32Array(from.count);
      const skinSlot = slots.indexOf('Skin');
      const paint = slots.map((s) => (wanted[s] ? new THREE.Color(wanted[s]) : null));
      for (let i = 0; i < from.count; i++) {
        const s = Math.round(slot.getX(i));
        const c = paint[s];
        skin[i] = s === skinSlot ? 1 : 0;
        out.set(c ? [c.r, c.g, c.b] : [from.getX(i), from.getY(i), from.getZ(i)], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(out, 3));
      g.setAttribute('aSkin', new THREE.BufferAttribute(skin, 1));
      mesh.geometry = g;
      mesh.material = rigMaterial();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      own.push(g);
    });

    // stand on y = 0 at the wanted height, whatever units the file was made in
    inner.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(inner, true);
    const scale = height / Math.max(0.001, box.max.y - box.min.y);
    const object = new THREE.Group();
    object.add(inner);
    object.scale.setScalar(scale);
    inner.position.y -= box.min.y;

    const mixer = new THREE.AnimationMixer(inner);
    let current: THREE.AnimationAction | null = null;
    let currentName = '';
    const play: Rig['play'] = (clip, speed = 1, hold = false) => {
      if (clip !== currentName) {
        const found = animations.find((a) => a.name === clip);
        if (!found) return;
        const next = mixer.clipAction(found);
        next.reset();
        next.setLoop(hold ? THREE.LoopOnce : THREE.LoopRepeat, hold ? 1 : Infinity);
        next.clampWhenFinished = hold;
        next.play();
        if (current) next.crossFadeFrom(current, FADE, false);
        current = next;
        currentName = clip;
      }
      if (current) current.timeScale = speed;
    };
    const bones = new Map<string, THREE.Object3D>();
    inner.traverse((o) => void bones.set(o.name, o));
    return { object, bone: (n: string) => bones.get(n), play, update: (dt: number) => void mixer.update(dt), mixer, inner, own };
  }, [model, animations, palette, height]);

  useEffect(
    () => () => {
      rig.mixer.stopAllAction();
      rig.mixer.uncacheRoot(rig.inner);
    },
    [rig],
  );
  return rig;
}

/** Decoration that needs a download: if a model or picture cannot be fetched the world simply goes without it. */
export class Optional extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
