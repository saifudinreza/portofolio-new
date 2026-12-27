import { useLayoutEffect, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Everything that keeps two parts from sharing a material, except the colour: that goes into the vertices. */
const lookOf = (mesh: THREE.Mesh, m: THREE.MeshStandardMaterial) =>
  [m.roughness, m.metalness, m.emissiveIntensity > 0 ? `${m.emissive.getHex()} ${m.emissiveIntensity}` : 0, m.map?.uuid, m.side, mesh.castShadow, mesh.receiveShadow].join('|');

/** Merge every mesh under `group` into one per look, in the group's own frame. */
function merge(group: THREE.Group) {
  group.updateWorldMatrix(true, true);
  const toLocal = group.matrixWorld.clone().invert();
  const looks = new Map<string, { mesh: THREE.Mesh; material: THREE.MeshStandardMaterial; parts: THREE.BufferGeometry[] }>();
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const material = mesh.material as THREE.MeshStandardMaterial;
    const g = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(new THREE.Matrix4().multiplyMatrices(toLocal, mesh.matrixWorld));
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && !(name === 'uv' && material.map)) g.deleteAttribute(name);
    const { r, g: green, b } = material.color;
    const colors = new Float32Array(g.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) colors.set([r, green, b], i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const key = lookOf(mesh, material);
    const look = looks.get(key);
    if (look) look.parts.push(g);
    else looks.set(key, { mesh, material, parts: [g] });
  });
  return [...looks.values()].map(({ mesh, material, parts }) => {
    const shared = material.clone();
    shared.color.set('#FFFFFF');
    shared.vertexColors = true;
    const out = new THREE.Mesh(mergeGeometries(parts)!, shared);
    out.castShadow = mesh.castShadow;
    out.receiveShadow = mesh.receiveShadow;
    for (const p of parts) p.dispose();
    return out;
  });
}

/**
 * Draws its children as a few merged meshes instead of one draw call each (two with shadows). They look the same. Only
 * for plain meshes with a MeshStandardMaterial that never move or change on their own; the whole group may still move.
 * The originals are taken out of the scene, so they cost nothing per frame either.
 */
export function Merged({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const group = ref.current;
    if (!group) return;
    const originals = [...group.children];
    const merged = merge(group);
    group.remove(...originals);
    group.add(...merged);
    return () => {
      group.remove(...merged);
      for (const m of merged) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
      group.add(...originals);
    };
  }, []);
  return <group ref={ref}>{children}</group>;
}
