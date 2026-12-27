import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { actors } from './actors';
import { groundHeight, terrainHeight } from './layout';
import { carState } from './carState';

const MAX_MOVING = 24;

let blob: THREE.CanvasTexture | null = null;
function blobTexture() {
  if (blob) return blob;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return (blob = new THREE.CanvasTexture(c));
}

/**
 * Soft dark discs under trees, people, animals and the car: what the Low tier gets instead of a shadow map. Two draw
 * calls, no extra pass, and things stop looking as if they float.
 */
export function BlobShadows({ still }: { still: readonly { x: number; z: number; r: number }[] }) {
  const { fixed, moving } = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({ color: '#2A2338', map: blobTexture(), transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const m = new THREE.Matrix4();
    const fixed = new THREE.InstancedMesh(geometry, material, still.length);
    // the sun stands to the south-east, so a tree's shadow falls to its north-west
    still.forEach((t, i) => fixed.setMatrixAt(i, m.makeScale(t.r, 1, t.r).setPosition(t.x - t.r * 0.45, 0.05, t.z - t.r * 0.3)));
    const moving = new THREE.InstancedMesh(geometry, material, MAX_MOVING);
    moving.frustumCulled = false;
    fixed.renderOrder = moving.renderOrder = 1;
    return { fixed, moving };
  }, [still]);
  const m = useMemo(() => new THREE.Matrix4(), []);
  useFrame(() => {
    let i = 0;
    for (const a of actors) {
      if (i >= MAX_MOVING - 1 || a.radius <= 0 || Math.hypot(a.x - carState.x, a.z - carState.z) < 0.5) continue;
      const y = groundHeight(a.x, a.z) || terrainHeight(a.x, a.z);
      if (y < -0.2) continue; // wading: the water hides it
      moving.setMatrixAt(i++, m.makeScale(0.42, 1, 0.42).setPosition(a.x, y + 0.05, a.z));
    }
    // the car's own, shrinking as it leaves the ground
    const lift = THREE.MathUtils.clamp(1.25 - (carState.y - 0.5) * 0.3, 0.4, 1.25);
    moving.setMatrixAt(i++, m.makeRotationY(carState.yaw).scale(new THREE.Vector3(lift, 1, lift * 1.5)).setPosition(carState.x, (groundHeight(carState.x, carState.z) || terrainHeight(carState.x, carState.z)) + 0.06, carState.z));
    moving.count = i;
    moving.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <primitive object={fixed} />
      <primitive object={moving} />
    </>
  );
}
