import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WORLD_SIZE, groundHeight, isClear, pondDistance, rng, terrainHeight } from './layout';
import { actors, type Actor } from './actors';
import { carState } from './carState';
import { loadModels, useRig } from './rig';
import { useStore, type Tier } from '../store';

const HALF = WORLD_SIZE / 2 - 5;
/** Animals beyond this distance from the car keep walking but are not animated or drawn. */
const VISIBLE = 48;
const SCARE = 8;
const COUNT: Record<Tier, number> = { low: 2, medium: 4, high: 6 };

type Kind = { model: 'fox' | 'deer'; height: number; walk: number; run: number; stride: number; runStride: number };
const FOX: Kind = { model: 'fox', height: 0.78, walk: 0.7, run: 5, stride: 0.75, runStride: 4 };
const DEER: Kind = { model: 'deer', height: 1.35, walk: 0.9, run: 6, stride: 1.1, runStride: 6 };
/** Home meadow of each animal; the first ones are drawn on every tier. */
const HOMES: { kind: Kind; x: number; z: number }[] = [
  { kind: DEER, x: -10, z: -18 },
  { kind: FOX, x: 12, z: 18 },
  { kind: DEER, x: 44, z: 16 },
  { kind: FOX, x: -40, z: -26 },
  { kind: DEER, x: -44, z: 18 },
  { kind: FOX, x: 50, z: -34 },
];

loadModels(['fox', 'deer']);

const open = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) < HALF && isClear(x, z, 3) && pondDistance(x, z) > 1.5;

/** One animal: grazes, wanders round its meadow, and bolts when the car comes close. */
function Animal({ kind, x, z, seed }: { kind: Kind; x: number; z: number; seed: number }) {
  const group = useRef<THREE.Group>(null);
  const rig = useRig(kind.model, kind.height, {});
  const r = useMemo(() => rng(400 + seed * 17), [seed]);
  const actor = useRef<Actor>({ x, z, radius: 0 });
  const s = useRef<{ x: number; z: number; yaw: number; tx: number; tz: number; state: 'graze' | 'walk' | 'flee'; timer: number; clip: string }>({
    x, z, yaw: seed, tx: x, tz: z, state: 'graze', timer: 1 + seed, clip: 'Eating',
  });

  useEffect(() => {
    const a = actor.current;
    actors.add(a);
    return () => void actors.delete(a);
  }, []);

  // out of sight, its 50-odd bones need no updating either
  useEffect(() => {
    const g = group.current;
    if (!g) return;
    const update = g.updateMatrixWorld;
    g.updateMatrixWorld = (force) => void (g.visible && update.call(g, force));
  }, []);

  useFrame((_, rawDt) => {
    const g = group.current;
    if (!g) return;
    const dt = Math.min(rawDt, 1 / 30);
    const a = s.current;
    const dx = a.x - carState.x;
    const dz = a.z - carState.z;
    const dist = Math.hypot(dx, dz);

    if (dist < SCARE && Math.abs(carState.speed) > 2 && a.state !== 'flee') {
      // run away from the car, to the first of a fan of directions that is open ground
      const away = Math.atan2(dx, dz);
      for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
        const tx = a.x + Math.sin(away + turn) * 13;
        const tz = a.z + Math.cos(away + turn) * 13;
        if (!open(tx, tz)) continue;
        Object.assign(a, { state: 'flee', tx, tz });
        break;
      }
    }

    a.timer -= dt;
    if (a.state === 'graze') {
      if (a.timer <= 0) {
        for (let i = 0; i < 8; i++) {
          const tx = x + (r() - 0.5) * 18;
          const tz = z + (r() - 0.5) * 18;
          if (!open(tx, tz) || !open((a.x + tx) / 2, (a.z + tz) / 2)) continue;
          Object.assign(a, { state: 'walk', tx, tz });
          break;
        }
        a.timer = 2;
      }
    } else {
      const mx = a.tx - a.x;
      const mz = a.tz - a.z;
      const d = Math.hypot(mx, mz);
      const speed = a.state === 'flee' ? kind.run : kind.walk;
      const want = Math.atan2(mx, mz);
      const turn = Math.atan2(Math.sin(want - a.yaw), Math.cos(want - a.yaw));
      const maxTurn = (a.state === 'flee' ? 7 : 2.5) * dt;
      a.yaw += THREE.MathUtils.clamp(turn, -maxTurn, maxTurn);
      const step = Math.min(d, speed * dt) * Math.max(0.15, Math.cos(turn));
      if (d > 0.3) {
        a.x += (mx / d) * step;
        a.z += (mz / d) * step;
      } else {
        a.state = 'graze';
        a.timer = 4 + r() * 6;
        a.clip = r() < 0.6 ? 'Eating' : r() < 0.5 ? 'Idle' : 'Idle_2';
      }
    }

    const near = dist < VISIBLE;
    g.visible = near;
    actor.current.x = a.x;
    actor.current.z = a.z;
    actor.current.radius = near ? 0.7 : 0;
    if (!near) return;
    g.position.set(a.x, groundHeight(a.x, a.z) || terrainHeight(a.x, a.z), a.z);
    g.rotation.y = a.yaw;
    if (a.state === 'graze') rig.play(a.clip);
    else if (a.state === 'walk') rig.play('Walk', kind.walk / kind.stride);
    else rig.play('Gallop', Math.max(1, kind.run / kind.runStride));
    rig.update(dt);
  });

  return (
    <group ref={group}>
      <primitive object={rig.object} />
    </group>
  );
}

/** Deer and foxes in the meadows. */
export function Wildlife() {
  const tier = useStore((s) => s.tier);
  return (
    <>
      {HOMES.slice(0, COUNT[tier]).map((h, i) => (
        <Animal key={i} {...h} seed={i} />
      ))}
    </>
  );
}
