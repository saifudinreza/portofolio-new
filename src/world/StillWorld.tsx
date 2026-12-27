import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import type * as THREE from 'three';

/** Put on an object inside a `still` part that code moves every frame: `userData={moves}`. */
export const moves = { moves: true };

/**
 * Seconds between sweeps. They go on for good: on a slow device parts arrive long after the world counts as built, and a
 * quality change mounts new ones. A sweep only walks the scene, for about as long as three does on every frame.
 */
const SWEEP_EVERY = 2;

const freeze = (o: THREE.Object3D) => {
  if (!o.matrixAutoUpdate) return;
  o.updateMatrix();
  o.matrixAutoUpdate = false;
};

/**
 * three works out the position of every object again on every frame, and most of this world never moves. This turns
 * that off (`matrixAutoUpdate`) for the parts marked `still` (see StatsPart), leaving out what can move: physics bodies
 * that are not fixed, and objects tagged with `moves`. Anything added later simply keeps updating until the next sweep.
 */
export function StillWorld() {
  const scene = useThree((s) => s.scene);
  const { rigidBodyStates } = useRapier();
  useEffect(() => {
    const sweep = () => {
      const bodies = new Set<THREE.Object3D>();
      rigidBodyStates.forEach((s) => !s.rigidBody.isFixed() && bodies.add(s.object));
      scene.traverse((part) => {
        if (!part.userData.still) return;
        part.traverse((o) => {
          if (!o.userData.moves && !bodies.has(o)) freeze(o);
        });
        // the groups around it, up to the scene: one that updates makes three redo everything below it
        part.traverseAncestors(freeze);
      });
    };
    const timer = window.setInterval(sweep, SWEEP_EVERY * 1000);
    return () => window.clearInterval(timer);
  }, [scene, rigidBodyStates]);
  return null;
}
