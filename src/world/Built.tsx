import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useStore } from '../store';
import { setCardShare, shrubParts } from './foliage';
import type { BuiltMesh } from './surfaces';

/** Draws the merged meshes of a `Pile`; they cast shadows above Low. */
export function Built({ meshes }: { meshes: BuiltMesh[] }) {
  const shadow = useStore((s) => s.tier !== 'low');
  useEffect(
    () => () => {
      for (const m of meshes) m.geometry.dispose();
    },
    [meshes],
  );
  return (
    <>
      {meshes.map((m) => (
        <mesh key={m.key} geometry={m.geometry} material={m.material} castShadow={shadow && m.key !== 'glow'} receiveShadow />
      ))}
    </>
  );
}

export type ShrubSpot = { x: number; y: number; z: number; s: number; tint?: string };

let parts: ReturnType<typeof shrubParts> | undefined;

/** Leafy bushes at exact places (urns, planters, tree crowns), made like the ones in the meadows. One draw call for the leaves, one for the cores. */
export function Shrubs({ spots }: { spots: ShrubSpot[] }) {
  const tier = useStore((s) => s.tier);
  const [cards, cores] = useMemo(() => {
    parts ??= shrubParts();
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    return ([[parts.cards, parts.cardMaterial], [parts.core, parts.coreMaterial]] as const).map(([g, material]) => {
      const mesh = new THREE.InstancedMesh(g, material, spots.length);
      spots.forEach((p, i) => {
        mesh.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.4), new THREE.Vector3(p.s, p.s, p.s)));
        mesh.setColorAt(i, c.set(p.tint ?? '#FFFFFF'));
      });
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      return mesh;
    });
  }, [spots]);
  useEffect(() => {
    setCardShare(cards.geometry, tier);
    cores.castShadow = tier !== 'low';
  }, [cards, cores, tier]);
  useEffect(
    () => () => {
      cards.dispose();
      cores.dispose();
    },
    [cards, cores],
  );
  return (
    <>
      <primitive object={cards} />
      <primitive object={cores} />
    </>
  );
}
