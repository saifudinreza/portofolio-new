import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { shade } from './shading';
import { moves } from './StillWorld';
import { landmarks, palette, plazaPlanters, rng } from './layout';
import { M, gable, limb, shapes, softBox, taper, turned } from './geo';
import { Pile, type Add, type BuiltMesh } from './surfaces';
import { at, barrel, crate, lanternPost, railFence, windowAt } from './builders';
import { Built, Shrubs, type ShrubSpot } from './Built';
import { rockGeometry } from './stone';
import { lightPoolMap } from './decorTextures';
import { daySample } from './dayCycle';
import { windUniforms } from './wind';
import { DISPLAY_FONT } from './common';
import { reducedMotion } from '../ui/device';

// Places to come across between the main areas: a windmill, a kitchen garden, a Javanese pendopo with a gong, a coffee
// stall, a campsite and a tethered hot-air balloon, plus flower planters round the plaza. Each place is merged into
// one mesh per surface, so it costs a handful of draw calls and drops out of view on its own.

const { box, cyl, ball, torus } = shapes;

/** One place: its merged meshes at its spot on the island, and its colliders. */
function Place({ at: spot, meshes, material = 'wood', solids, children }: { at: { x: number; z: number; yaw: number }; meshes: BuiltMesh[]; material?: string; solids: ReactNode; children?: ReactNode }) {
  return (
    <group position={[spot.x, 0, spot.z]} rotation={[0, spot.yaw, 0]}>
      <Built meshes={meshes} />
      <RigidBody type="fixed" colliders={false} userData={{ material }}>
        {solids}
      </RigidBody>
      {children}
    </group>
  );
}

const hayBale = (add: Add, m: THREE.Matrix4) => {
  const put = at(add, m);
  put('straw', softBox(1.0, 0.46, 0.55, 0.06, 2));
  for (const x of [-0.25, 0.25]) put('darkWood', box(0.025, 0.475, 0.565), M(x, -0.005, 0));
};
const roundBale = (add: Add, m: THREE.Matrix4) => {
  const put = at(add, m);
  put('straw', new THREE.CylinderGeometry(0.62, 0.62, 1.0, 22).rotateZ(Math.PI / 2), M(0, 0.6, 0));
  for (const s of [-1, 1]) for (const r of [0.18, 0.36, 0.52]) put('darkWood', new THREE.TorusGeometry(r, 0.012, 4, 20).rotateY(Math.PI / 2), M(s * 0.502, 0.6, 0));
};
const sack = (add: Add, m: THREE.Matrix4) => {
  const put = at(add, m);
  put('#D8C29A', turned([[0.2, 0], [0.25, 0.08], [0.25, 0.32], [0.17, 0.46], [0.07, 0.5], [0.12, 0.58]], 12), M(0, 0, 0, 0, 0, 0, 1, 1, 0.75));
  put('darkWood', torus(0.075, 0.018, Math.PI * 2, 5, 10), M(0, 0.5, 0, Math.PI / 2, 0, 0, 1, 0.75, 1));
};

// ---------- windmill ----------

const HUB = { y: 6.35, z: 1.72 };

function buildWindmill() {
  const body = new Pile();
  const add = body.add;
  add('stone', cyl(1.95, 2.15, 1.5, 28));
  add('trim', cyl(2.05, 1.95, 0.12, 28), M(0, 1.5, 0));
  add('wall', cyl(1.22, 1.75, 4.2, 28), M(0, 1.6, 0));
  for (const [y, r] of [[3.0, 1.6], [4.6, 1.4]]) add('darkWood', torus(r, 0.05, Math.PI * 2, 6, 32), M(0, y, 0, Math.PI / 2));
  // gallery
  add('wood', cyl(2.75, 2.75, 0.08, 28), M(0, 1.62, 0));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    add('darkWood', limb([s * 2.0, 1.0, c * 2.0], [s * 2.65, 1.62, c * 2.65], 0.05, 0.05, 5));
    add('darkWood', cyl(0.035, 0.035, 0.72, 6), M(s * 2.66, 1.7, c * 2.66));
  }
  for (const y of [2.05, 2.4]) add('wood', torus(2.66, 0.035, Math.PI * 2, 5, 32), M(0, y, 0, Math.PI / 2));
  // cap: thatched, with the windshaft poking out at the front
  add('trim', cyl(1.42, 1.3, 0.18, 28), M(0, 5.8, 0));
  add('thatch', turned([[1.6, 0], [1.66, 0.1], [1.42, 0.7], [0.92, 1.25], [0.35, 1.55], [0.02, 1.62]], 24), M(0, 5.92, 0));
  add('gold', ball(0.12, 10, 8), M(0, 7.6, 0));
  add('darkWood', limb([0, HUB.y, 0.6], [0, HUB.y, HUB.z - 0.05], 0.17, 0.13, 10));
  add('darkWood', softBox(0.8, 0.7, 0.5, 0.05), M(0, HUB.y - 0.35, 1.0));
  // doors and windows
  const door = at(add, M(0.65, 0, 1.98, 0, 0.32, 0));
  door('trim', box(1.0, 1.34, 0.2));
  door('darkWood', box(0.78, 1.24, 0.1), M(0, 0, 0.08));
  door('iron', ball(0.035, 8, 6), M(0.26, 0.62, 0.15));
  for (const [y, a] of [[3.3, 0.25], [4.7, -0.2], [3.4, 1.7], [3.4, -1.5]]) {
    const r = 1.75 - ((y - 1.6) / 4.2) * 0.53 - 0.04;
    windowAt(add, M(Math.sin(a) * r, y, Math.cos(a) * r, -0.12, a, 0, 0.8), 0.5, 0.62, { arched: true });
  }
  // sacks and bales by the door, a millstone and a hand cart
  for (const [x, z, y] of [[-0.6, 2.75, 0], [-1.1, 2.6, 0], [-0.85, 2.7, 0.42]]) sack(add, M(x, y, z, 0, x * 3, 0));
  add('trim', new THREE.CylinderGeometry(0.6, 0.6, 0.2, 24).rotateX(Math.PI / 2), M(-2.3, 0.56, 1.75, -0.3, -0.7, 0));
  roundBale(add, M(3.4, 0, 1.4, 0, 0.5, 0));
  hayBale(add, M(3.2, 0, 2.7, 0, 0.2, 0));
  hayBale(add, M(3.9, 0, 2.95, 0, 1.3, 0));
  const cart = at(add, M(-3.4, 0, 0.4, 0, 0.9, 0));
  cart('wood', box(1.0, 0.06, 1.6), M(0, 0.55, 0));
  for (const x of [-0.5, 0.5]) {
    cart('wood', box(0.05, 0.3, 1.6), M(x, 0.6, 0));
    cart('darkWood', new THREE.TorusGeometry(0.42, 0.045, 6, 22).rotateY(Math.PI / 2), M(x * 1.24, 0.46, -0.1));
    for (let i = 0; i < 4; i++) cart('darkWood', limb([x * 1.24, 0.46 + Math.sin((i * Math.PI) / 4) * 0.4, -0.1 + Math.cos((i * Math.PI) / 4) * 0.4], [x * 1.24, 0.46 - Math.sin((i * Math.PI) / 4) * 0.4, -0.1 - Math.cos((i * Math.PI) / 4) * 0.4], 0.025, 0.025, 5));
    cart('darkWood', limb([x * 0.7, 0.56, 0.75], [x * 0.6, 0.16, 1.9], 0.035, 0.03, 6));
  }
  for (const [x, z] of [[-0.2, -0.4], [0.22, 0], [-0.18, 0.4]]) sack(cart, M(x, 0.61, z, 0, z * 4, 0));

  // the sails: four lattice frames, half covered in canvas, turning round the hub
  const sails = new Pile();
  sails.add('iron', new THREE.CylinderGeometry(0.2, 0.24, 0.34, 14).rotateX(Math.PI / 2));
  for (let i = 0; i < 4; i++) {
    const arm = at(sails.add, M(0, 0, 0.05, 0, 0, (i * Math.PI) / 2));
    arm('darkWood', limb([0, 0, 0], [0, 4.0, 0], 0.075, 0.045, 7));
    for (let k = 0; k < 9; k++) arm('wood', box(0.78, 0.035, 0.03), M(0.31, 0.92 + k * 0.37, 0.02, 0, 0.16, 0));
    for (const x of [0.36, 0.68]) arm('wood', box(0.03, 3.05, 0.03), M(x, 0.9, 0.02 - x * 0.16));
    arm('cloth#F6EAD2', new THREE.PlaneGeometry(0.62, 2.95).translate(0.36, 2.4, 0), M(0, 0, 0.05, 0, 0.16, 0));
  }
  return { body: body.meshes(), sails: sails.meshes() };
}

function Windmill() {
  const { body, sails } = useMemo(() => buildWindmill(), []);
  const turning = useRef<THREE.Group>(null);
  const still = useMemo(() => reducedMotion(), []);
  useFrame((_, dt) => {
    if (turning.current && !still) turning.current.rotation.z -= Math.min(dt, 0.1) * 0.55 * windUniforms.uWindStrength.value;
  });
  return (
    <Place
      at={landmarks.windmill}
      meshes={body}
      material="stone"
      solids={
        <>
          <CylinderCollider args={[3.5, 2.1]} position={[0, 3.5, 0]} />
          <CuboidCollider args={[0.9, 0.5, 0.9]} position={[3.5, 0.5, 2.1]} />
          <CuboidCollider args={[0.65, 0.5, 0.9]} position={[-3.4, 0.5, 0.4]} rotation={[0, 0.9, 0]} />
        </>
      }
    >
      <group ref={turning} userData={moves} position={[0, HUB.y, HUB.z]} rotation={[0, 0, 0.4]}>
        <Built meshes={sails} />
      </group>
    </Place>
  );
}

// ---------- kitchen garden ----------

/** A cabbage: three rings of cupped leaves round a heart. */
function cabbageGeometry() {
  const pile = new Pile();
  for (const [n, r, tilt, s] of [[7, 0.13, 0.55, 0.19], [6, 0.08, 0.95, 0.15]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + tilt;
      pile.add('leaf', new THREE.SphereGeometry(s, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.45).scale(0.8, 0.35, 1), M(Math.sin(a) * r, 0.08 + tilt * 0.05, Math.cos(a) * r, Math.PI * 0.5 - tilt, a, 0));
    }
  }
  pile.add('leaf', ball(0.12, 9, 7), M(0, 0.13, 0));
  return pile.meshes()[0].geometry;
}

/** A maize plant: a stalk with long arching leaves and a cob. */
function maizeGeometry() {
  const position: number[] = [];
  const color: number[] = [];
  const stalk = limb([0, 0, 0], [0.02, 1.15, 0], 0.026, 0.012, 5).toNonIndexed();
  const green = new THREE.Color('#7FA04C');
  const pale = new THREE.Color('#B9BE62');
  const gold = new THREE.Color('#E7BE58');
  const put = (g: THREE.BufferGeometry, c: THREE.Color) => {
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      position.push(p.getX(i), p.getY(i), p.getZ(i));
      color.push(c.r, c.g, c.b);
    }
  };
  put(stalk, green);
  put(limb([0.02, 1.12, 0], [0.03, 1.42, 0], 0.03, 0.008, 5).toNonIndexed(), pale);
  put(limb([0.02, 0.55, 0.02], [0.08, 0.82, 0.07], 0.035, 0.02, 6).toNonIndexed(), gold);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const y = 0.2 + i * 0.13;
    const len = 0.58 - Math.abs(i - 3) * 0.05;
    const spine = (t: number) => [Math.sin(a) * len * t, y + 0.3 * t - 0.42 * t * t, Math.cos(a) * len * t];
    const [px, pz] = [Math.cos(a), -Math.sin(a)];
    for (let k = 0; k < 4; k++) {
      const [t0, t1] = [k / 4, (k + 1) / 4];
      const w = (t: number) => 0.045 * Math.sin(Math.PI * (0.18 + t * 0.8));
      const [p, q] = [spine(t0), spine(t1)];
      const corner = (s: number[], half: number) => [s[0] + px * half, s[1], s[2] + pz * half];
      const [A, B, C, D] = [corner(p, -w(t0)), corner(p, w(t0)), corner(q, w(t1)), corner(q, -w(t1))];
      for (const v of [A, B, C, A, C, D]) {
        position.push(...v);
        color.push(green.r * (0.8 + t0 * 0.5), green.g * (0.8 + t0 * 0.4), green.b * (0.9 + t0 * 0.3));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g;
}

function buildGarden() {
  const r = rng(907);
  const pile = new Pile();
  const add = pile.add;
  const cabbages: THREE.Matrix4[] = [];
  const maize: THREE.Matrix4[] = [];
  // ridged beds: cabbages at the front, pumpkins, then maize at the back so nothing hides behind it
  for (let row = 0; row < 7; row++) {
    const z = 3.1 - row * 0.95;
    add('soil', new THREE.CylinderGeometry(0.36, 0.42, 6.4, 10).rotateZ(Math.PI / 2), M(-1.2, 0, z, 0, 0, 0, 1, 0.5, 1));
    for (let k = 0; k < 11; k++) {
      const x = -4.1 + k * 0.58 + (r() - 0.5) * 0.1;
      const jitter = z + (r() - 0.5) * 0.12;
      if (row < 3) cabbages.push(M(x, 0.15, jitter, 0, r() * 6, 0, 0.95 + r() * 0.4));
      else if (row === 3) {
        if (k % 2) continue;
        const s = 0.16 + r() * 0.1;
        for (let i = 0; i < 6; i++) add('#E58A3C', ball(s * 0.62, 8, 6), M(x + Math.sin(i * 1.047) * s * 0.52, 0.17 + s * 0.5, jitter + Math.cos(i * 1.047) * s * 0.52));
        add('darkWood', limb([x, 0.17 + s, jitter], [x + 0.03, 0.27 + s, jitter + 0.03], 0.025, 0.018, 5));
        cabbages.push(M(x + 0.3, 0.13, jitter, 0, r() * 6, 0, 0.8));
      } else maize.push(M(x, 0.12, jitter, (r() - 0.5) * 0.12, r() * 6, (r() - 0.5) * 0.12, 0.95 + r() * 0.35));
    }
  }
  railFence(add, [[-5.0, 4.0], [-5.0, -3.6], [2.6, -3.6]]);
  railFence(add, [[-5.0, 4.0], [-1.6, 4.0]]);
  // scarecrow
  const crow = at(add, M(-1.0, 0, 0.2, 0, 0.25, 0));
  crow('darkWood', cyl(0.035, 0.045, 1.75, 7));
  crow('darkWood', limb([-0.72, 1.35, 0], [0.72, 1.4, 0], 0.03, 0.03, 6));
  crow('#C4604A', turned([[0.3, 0.72], [0.24, 0.95], [0.22, 1.3], [0.13, 1.48], [0.05, 1.5]], 12), M(0, 0, 0, 0, 0, 0, 1, 1, 0.7));
  for (const s of [-1, 1]) {
    crow('#C4604A', limb([s * 0.12, 1.38, 0], [s * 0.58, 1.38, 0], 0.11, 0.13, 8));
    crow('straw', limb([s * 0.56, 1.38, 0], [s * 0.74, 1.36, 0], 0.07, 0.11, 7));
  }
  crow('#E5CFA0', ball(0.17, 12, 9), M(0, 1.66, 0));
  crow('rubber', ball(0.022, 6, 5), M(-0.06, 1.69, 0.155));
  crow('rubber', ball(0.022, 6, 5), M(0.06, 1.69, 0.155));
  crow('straw', turned([[0.38, 0], [0.36, 0.03], [0.16, 0.08], [0.14, 0.22], [0.02, 0.28]], 16), M(0, 1.76, 0, 0.08));
  // a stone well with a tiled roof and a bucket
  const well = at(add, M(3.7, 0, 0.6));
  well('stone', new THREE.CylinderGeometry(0.85, 0.92, 0.8, 22, 1, true).translate(0, 0.4, 0));
  well('trim', torus(0.8, 0.12, Math.PI * 2, 8, 26), M(0, 0.82, 0, Math.PI / 2, 0, 0, 1, 1, 0.7));
  well('#3F6E78', cyl(0.76, 0.76, 0.02, 20), M(0, 0.45, 0));
  for (const x of [-0.78, 0.78]) well('darkWood', box(0.12, 2.1, 0.12), M(x, 0.1, 0));
  well('wood', limb([-0.85, 1.65, 0], [0.95, 1.65, 0], 0.08, 0.08, 9));
  well('iron', limb([0.95, 1.65, 0], [0.95, 1.4, 0.05], 0.022, 0.022, 5));
  well('roof', gable(2.3, 1.7, 0.75), M(0, 2.1, 0));
  well('darkWood', limb([0, 1.65, 0], [0, 1.15, 0], 0.014, 0.014, 5));
  well('wood', turned([[0.13, 0], [0.17, 0.26]], 12), M(0, 0.88, 0));
  // wheelbarrow and tools
  const barrow = at(add, M(2.4, 0, 3.0, 0, -0.7, 0));
  barrow('#5C8F86', taper(0.45, 0.5, 0.32, 0.7, 0.95), M(0, 0.32, 0));
  barrow('soil', softBox(0.6, 0.1, 0.8, 0.04), M(0, 0.58, 0));
  barrow('rubber', new THREE.TorusGeometry(0.17, 0.05, 7, 18).rotateY(Math.PI / 2), M(0, 0.22, 0.68));
  for (const x of [-0.24, 0.24]) {
    barrow('wood', limb([x * 0.3, 0.24, 0.72], [x * 1.3, 0.56, -1.05], 0.03, 0.03, 6));
    barrow('iron', limb([x, 0.36, -0.3], [x, 0, -0.38], 0.022, 0.022, 5));
  }
  crate(add, M(1.75, 0, 1.6, 0, 0.3, 0), 0.5);
  for (let i = 0; i < 6; i++) add('#D9553F', ball(0.09, 8, 6), M(1.62 + (i % 3) * 0.13, 0.52, 1.52 + Math.floor(i / 3) * 0.15));
  hayBale(add, M(4.1, 0, 3.0, 0, 0.4, 0));
  hayBale(add, M(4.15, 0.46, 3.0, 0, 0.55, 0));
  return { meshes: pile.meshes(), cabbages, maize };
}

function Garden() {
  const { meshes, plants } = useMemo(() => {
    const g = buildGarden();
    const make = (geometry: THREE.BufferGeometry, material: THREE.Material, spots: THREE.Matrix4[], hues: string[]) => {
      const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
      const c = new THREE.Color();
      spots.forEach((m, i) => {
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, c.set(hues[i % hues.length]));
      });
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      return mesh;
    };
    return {
      meshes: g.meshes,
      plants: [
        make(cabbageGeometry(), shade(new THREE.MeshStandardMaterial({ color: '#9DBB76', roughness: 0.75, side: THREE.DoubleSide }), { scatter: 0.8 }), g.cabbages, ['#FFFFFF', '#E3F2CF', '#D2DCC0']),
        make(maizeGeometry(), shade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), { scatter: 0.8 }), g.maize, ['#FFFFFF', '#F1F0D2', '#DDEBC8']),
      ],
    };
  }, []);
  return (
    <Place
      at={landmarks.garden}
      meshes={meshes}
      solids={
        <>
          <CylinderCollider args={[0.5, 0.95]} position={[3.7, 0.5, 0.6]} />
          <CuboidCollider args={[0.05, 0.5, 3.8]} position={[-5, 0.5, 0.2]} />
          <CuboidCollider args={[3.8, 0.5, 0.05]} position={[-1.2, 0.5, -3.6]} />
          <CuboidCollider args={[1.7, 0.5, 0.05]} position={[-3.3, 0.5, 4.0]} />
          <CylinderCollider args={[0.9, 0.1]} position={[-1.0, 0.9, 0.2]} />
          <CuboidCollider args={[0.5, 0.46, 0.3]} position={[4.1, 0.46, 3.0]} rotation={[0, 0.4, 0]} />
        </>
      }
    >
      {plants.map((p, i) => (
        <primitive key={i} object={p} />
      ))}
    </Place>
  );
}

// ---------- pendopo ----------

function buildPendopo() {
  const pile = new Pile();
  const add = pile.add;
  // platform of brick with a stone edge and steps on the front and the back
  add('trim', box(8.0, 0.1, 8.0));
  add('brick', box(7.6, 0.42, 7.6), M());
  add('trim', softBox(7.8, 0.1, 7.8, 0.03), M(0, 0.4, 0));
  add('#C9785A', box(7.0, 0.02, 7.0), M(0, 0.495, 0));
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) add('trim', softBox(2.4, 0.17 * (2 - i), 0.42, 0.03), M(0, 0, s * (4.05 + i * 0.4)));
  /** A turned teak post on a stone foot, with a carved band. */
  const post = (x: number, z: number, h: number, r: number) => {
    add('stone', taper(r * 4, r * 4, 0.24, r * 2.8, r * 2.8), M(x, 0.5, z));
    add('darkWood', box(r * 1.9, h, r * 1.9), M(x, 0.72, z));
    for (const y of [0.95, h * 0.86]) {
      add('gold', box(r * 2.15, 0.06, r * 2.15), M(x, 0.5 + y, z));
      add('#3E8C80', box(r * 2.05, 0.16, r * 2.05), M(x, 0.56 + y, z));
    }
  };
  for (const x of [-1, 1]) for (const z of [-1, 1]) post(x * 1.35, z * 1.35, 3.2, 0.12);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
    post(-3.15 + i * 2.1, s * 3.15, 1.95, 0.08);
    if (i && i < 3) post(s * 3.15, -3.15 + i * 2.1, 1.95, 0.08);
  }
  // beams, a ceiling of stacked frames, brackets
  for (const s of [-1, 1]) {
    add('darkWood', box(6.7, 0.18, 0.16), M(0, 2.62, s * 3.15));
    add('darkWood', box(0.16, 0.18, 6.7), M(s * 3.15, 2.62, 0));
    add('darkWood', box(3.1, 0.2, 0.2), M(0, 3.7, s * 1.35));
    add('darkWood', box(0.2, 0.2, 3.1), M(s * 1.35, 3.7, 0));
    for (let i = 0; i < 7; i++) add('wood', limb([-3 + i, 2.75, s * 3.3], [(-3 + i) * 0.45, 3.85, s * 1.4], 0.04, 0.04, 5));
  }
  // the joglo roof: a wide shallow skirt and the steep crown in the middle
  add('darkWood', taper(8.7, 8.7, 0.1, 8.7, 8.7), M(0, 2.46, 0));
  add('roof', taper(8.9, 8.9, 1.35, 3.3, 3.3), M(0, 2.54, 0));
  add('roof', taper(3.36, 3.36, 1.55, 1.9, 0.12), M(0, 3.88, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    add('roof', limb([x * 4.42, 2.58, z * 4.42], [x * 1.65, 3.9, z * 1.65], 0.09, 0.09, 7));
    add('roof', limb([x * 1.66, 3.92, z * 1.66], [x * 0.95, 5.42, z * 0.06], 0.08, 0.08, 7));
    add('gold', turned([[0.09, 0], [0.13, 0.08], [0.05, 0.2], [0.01, 0.34]], 10), M(x * 4.4, 2.64, z * 4.4, z * 0.3, 0, -x * 0.3));
  }
  add('roof', limb([-1.05, 5.46, 0], [1.05, 5.46, 0], 0.1, 0.1, 8));
  for (const x of [-1, 1]) add('gold', turned([[0.1, 0], [0.15, 0.1], [0.06, 0.26], [0.01, 0.46]], 12), M(x * 1.0, 5.5, 0, 0, 0, -x * 0.25));
  // hanging lamp
  add('iron', limb([0, 3.7, 0], [0, 2.95, 0], 0.018, 0.018, 5));
  add('gold', turned([[0.3, 0], [0.26, 0.1], [0.08, 0.2], [0.03, 0.28]], 16), M(0, 2.72, 0));
  add('glow', ball(0.16, 14, 10), M(0, 2.66, 0));
  // a low table with tea, cushions, and a gong in a carved frame
  add('wood', softBox(1.5, 0.07, 0.85, 0.02), M(0.9, 0.82, 0.4));
  for (const x of [-0.6, 0.6]) for (const z of [-0.3, 0.3]) add('darkWood', box(0.08, 0.32, 0.08), M(0.9 + x, 0.5, 0.4 + z));
  add('#6FA7A0', turned([[0.08, 0], [0.13, 0.06], [0.12, 0.15], [0.04, 0.19]], 14), M(0.85, 0.89, 0.4));
  for (const x of [0.5, 1.2]) add('paper', cyl(0.045, 0.03, 0.07, 10), M(x, 0.89, 0.5));
  for (const [x, z, c] of [[0.4, 1.2, '#C4604A'], [1.4, 1.2, '#E0A83F'], [0.4, -0.4, '#3E8C80'], [1.4, -0.4, '#C4604A']] as const) add(c, softBox(0.6, 0.13, 0.6, 0.06, 2), M(x, 0.5, z, 0, x, 0));
  const gong = at(add, M(-1.9, 0.5, 0.4, 0, 0.55, 0));
  for (const x of [-0.75, 0.75]) {
    gong('darkWood', box(0.12, 1.6, 0.12), M(x, 0, 0));
    gong('darkWood', softBox(0.16, 0.12, 0.7, 0.03), M(x, 0, 0));
    gong('gold', ball(0.08, 10, 8), M(x, 1.7, 0));
  }
  gong('darkWood', box(1.9, 0.14, 0.12), M(0, 1.5, 0));
  gong('gold', turned([[0.02, 0.13], [0.1, 0.12], [0.13, 0.06], [0.42, 0.04], [0.5, 0], [0.5, -0.12]], 28), M(0, 0.82, 0, Math.PI / 2));
  for (const x of [-0.25, 0.25]) gong('#C4553F', limb([x, 1.24, 0], [x, 1.52, 0], 0.014, 0.014, 5));
  // jars on the corners of the steps
  const shrubs: ShrubSpot[] = [];
  for (const x of [-1.75, 1.75]) {
    add('brick', turned([[0.2, 0], [0.32, 0.2], [0.34, 0.4], [0.22, 0.6], [0.28, 0.68]], 16), M(x, 0, 4.4));
    shrubs.push({ x, y: 0.5, z: 4.4, s: 0.45, tint: x < 0 ? '#FFFFFF' : '#FFE7B0' });
  }
  for (const [x, z] of [[-4.6, 4.3], [4.6, 4.3], [-4.7, -4.4], [4.7, -4.4]]) shrubs.push({ x, y: 0, z, s: 0.62 });
  for (const x of [-2.9, 2.9]) lanternPost(add, x, 5.0);
  return { meshes: pile.meshes(), shrubs };
}

function Pendopo() {
  const { meshes, shrubs } = useMemo(() => buildPendopo(), []);
  return (
    <Place
      at={landmarks.pendopo}
      meshes={meshes}
      material="stone"
      solids={
        <>
          <CuboidCollider args={[3.9, 0.25, 3.9]} position={[0, 0.25, 0]} />
          {[-3.15, -1.05, 1.05, 3.15].flatMap((k) => [-3.15, 3.15].flatMap((s) => [[k, s], [s, k]])).map(([x, z], i) => (
            <CylinderCollider key={i} args={[1.1, 0.12]} position={[x, 1.6, z]} />
          ))}
          <CuboidCollider args={[4.4, 0.7, 4.4]} position={[0, 3.3, 0]} />
          {[-2.9, 2.9].map((x) => <CylinderCollider key={x} args={[1.2, 0.12]} position={[x, 1.2, 5]} />)}
        </>
      }
    >
      <Shrubs spots={shrubs} />
    </Place>
  );
}

// ---------- coffee stall ----------

/** A sagging line of bulbs between two points. */
function bulbs(add: Add, a: [number, number, number], b: [number, number, number], n: number, sag: number) {
  const p = (t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < n; i++) {
    add('rubber', limb(p(i / n), p((i + 1) / n), 0.012, 0.012, 4));
    const [x, y, z] = p((i + 0.5) / n);
    add('rubber', cyl(0.022, 0.022, 0.06, 6), M(x, y - 0.06, z));
    add('glow', ball(0.055, 8, 6), M(x, y - 0.1, z));
  }
}

function buildStall() {
  const pile = new Pile();
  const add = pile.add;
  // deck, posts, back wall and counter
  add('darkWood', box(4.4, 0.14, 3.0));
  add('wood', softBox(4.5, 0.06, 3.1, 0.02), M(0, 0.13, 0));
  for (const x of [-2.0, 2.0]) for (const z of [-1.3, 1.1]) add('darkWood', box(0.13, 2.5, 0.13), M(x, 0.18, z));
  add('wood', box(4.0, 2.3, 0.08), M(0, 0.18, -1.3));
  for (const s of [-1, 1]) add('wood', box(0.08, 1.0, 2.4), M(s * 2.0, 0.18, -0.1));
  add('wood', box(3.9, 0.95, 0.1), M(0, 0.18, 1.02));
  for (let i = 0; i < 7; i++) add('darkWood', box(0.07, 0.95, 0.04), M(-1.8 + i * 0.6, 0.18, 1.09));
  add('trim', softBox(4.3, 0.08, 0.62, 0.02), M(0, 1.13, 1.08));
  // roof boards and a scalloped striped awning
  add('sheetRoof', new THREE.BoxGeometry(4.7, 0.07, 2.9), M(0, 2.78, -0.2, 0.1));
  const stripes = 12;
  for (let i = 0; i < stripes; i++) {
    const w = 4.6 / stripes;
    const x = -2.3 + w * (i + 0.5);
    const c = i % 2 ? 'cloth#FFF3DD' : 'cloth#D9694F';
    add(c, new THREE.BoxGeometry(w, 0.03, 1.25), M(x, 2.45, 1.68, 0.42));
    add(c, new THREE.CylinderGeometry(w / 2, w / 2, 0.03, 10, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2), M(x, 2.17, 2.27));
    add(c, new THREE.BoxGeometry(w, 0.12, 0.03), M(x, 2.2, 2.25));
  }
  for (const x of [-2.1, 2.1]) add('iron', limb([x, 1.95, 1.15], [x, 2.2, 2.18], 0.022, 0.022, 5));
  // shelves with jars and cups, the coffee machine, a kettle and a basket of buns
  for (const y of [1.35, 1.8]) {
    add('darkWood', box(3.4, 0.05, 0.28), M(0, y, -1.12));
    for (let i = 0; i < 11; i++) {
      const x = -1.55 + i * 0.31;
      if ((i + (y > 1.5 ? 1 : 0)) % 3) add((['#B5764A', '#6FA7A0', '#E3C07A', '#8A5A3C'] as const)[i % 4], cyl(0.075, 0.075, 0.2, 10), M(x, y + 0.05, -1.12));
      else add('paper', cyl(0.06, 0.045, 0.1, 10), M(x, y + 0.05, -1.12));
    }
  }
  add('#C3C9CC', softBox(0.75, 0.42, 0.42, 0.06, 2), M(-1.2, 1.21, 1.05));
  add('rubber', box(0.6, 0.14, 0.05), M(-1.2, 1.3, 1.27));
  for (const x of [-1.38, -1.02]) add('iron', limb([x, 1.36, 1.26], [x, 1.34, 1.42], 0.025, 0.03, 6));
  for (let i = 0; i < 4; i++) add('paper', cyl(0.05, 0.035, 0.07, 9), M(-1.42 + i * 0.15, 1.63, 1.02));
  add('gold', turned([[0.13, 0], [0.16, 0.08], [0.12, 0.2], [0.04, 0.25]], 14), M(0.95, 1.21, 1.0));
  add('gold', limb([1.07, 1.3, 1.0], [1.24, 1.42, 1.0], 0.028, 0.016, 6));
  add('gold', torus(0.1, 0.014, Math.PI, 5, 12), M(0.95, 1.42, 1.0));
  add('straw', turned([[0.2, 0], [0.26, 0.12]], 16), M(1.6, 1.21, 1.08));
  for (let i = 0; i < 6; i++) add('#D9A05C', ball(0.085, 9, 6), M(1.6 + Math.sin(i * 1.05) * 0.12, 1.33, 1.08 + Math.cos(i * 1.05) * 0.12, 0, 0, 0, 1, 0.75, 1));
  // sign over the awning, and a chalk board standing outside
  add('darkWood', softBox(3.3, 0.66, 0.08, 0.02), M(0, 2.94, 0.9));
  add('#3C5A54', softBox(3.14, 0.52, 0.08, 0.02), M(0, 3.01, 0.92));
  for (const x of [-1.3, 1.3]) add('darkWood', box(0.07, 0.3, 0.07), M(x, 2.75, 0.88));
  const chalk = at(add, M(2.75, 0, 2.0, 0, -0.35, 0));
  for (const s of [-1, 1]) {
    chalk('wood', softBox(0.72, 1.05, 0.05, 0.015), M(0, 0, s * 0.18, -s * 0.17));
    chalk('#39413F', box(0.6, 0.8, 0.03), M(0, 0.15, s * 0.18, -s * 0.17));
  }
  for (let i = 0; i < 4; i++) chalk('paper', box([0.34, 0.44, 0.38, 0.28][i], 0.03, 0.01), M(0, 0.78 - i * 0.14, 0.095 + i * 0.024, -0.17));
  // stools at the counter, and two tables under parasols
  const stool = (x: number, z: number) => {
    add('#D9694F', cyl(0.2, 0.2, 0.08, 14), M(x, 0.6, z));
    for (let i = 0; i < 3; i++) add('darkWood', limb([x + Math.sin(i * 2.09) * 0.2, 0, z + Math.cos(i * 2.09) * 0.2], [x + Math.sin(i * 2.09) * 0.1, 0.61, z + Math.cos(i * 2.09) * 0.1], 0.024, 0.024, 5));
  };
  for (const x of [-1.2, 0, 1.2]) stool(x, 1.95);
  for (const [x, z, c] of [[-2.4, 4.0, 'cloth#5FA79B'], [1.6, 4.4, 'cloth#E9B44C']] as const) {
    add('wood', cyl(0.55, 0.55, 0.06, 20), M(x, 0.72, z));
    add('iron', cyl(0.035, 0.035, 2.3, 8), M(x, 0, z));
    add('trim', cyl(0.28, 0.32, 0.08, 16), M(x, 0, z));
    for (let i = 0; i < 8; i++) {
      const seg = new THREE.ConeGeometry(1.3, 0.5, 3, 1, true, (i / 8) * Math.PI * 2, Math.PI / 4).translate(0, 0.25, 0);
      add(i % 2 ? 'cloth#FFF3DD' : c, seg, M(x, 2.0, z, 0.05));
    }
    add('gold', ball(0.05, 8, 6), M(x, 2.52, z));
    for (const [dx, dz] of [[-0.15, 0.1], [0.2, -0.12]]) add('paper', cyl(0.05, 0.035, 0.08, 9), M(x + dx, 0.78, z + dz));
    for (const a of [0.6, 2.7, 4.8]) stool(x + Math.sin(a) * 0.95, z + Math.cos(a) * 0.95);
  }
  // festoon lights between the stall and three poles
  for (const [x, z] of [[-4.2, 5.0], [4.0, 5.2]]) {
    add('darkWood', cyl(0.05, 0.07, 3.1, 8), M(x, 0, z));
    add('trim', cyl(0.2, 0.24, 0.16, 12), M(x, 0, z));
  }
  bulbs(add, [-2.2, 2.75, 1.1], [-4.2, 3.0, 5.0], 8, 0.35);
  bulbs(add, [2.2, 2.75, 1.1], [4.0, 3.0, 5.2], 8, 0.35);
  bulbs(add, [-4.2, 3.0, 5.0], [4.0, 3.0, 5.2], 14, 0.55);
  // supplies round the side
  crate(add, M(-2.75, 0, 0.4, 0, 0.1, 0), 0.65);
  crate(add, M(-2.7, 0.65, 0.42, 0, 0.35, 0), 0.5);
  barrel(add, M(2.65, 0, 0.3), 0.85);
  sack(add, M(2.6, 0, -0.5));
  sack(add, M(2.95, 0, -0.2, 0, 1, 0));
  return pile.meshes();
}

function CoffeeStall() {
  const meshes = useMemo(() => buildStall(), []);
  return (
    <Place
      at={landmarks.stall}
      meshes={meshes}
      solids={
        <>
          <CuboidCollider args={[2.2, 1.4, 1.5]} position={[0, 1.4, 0]} />
          <CylinderCollider args={[0.5, 0.55]} position={[-2.4, 0.5, 4.0]} />
          <CylinderCollider args={[0.5, 0.55]} position={[1.6, 0.5, 4.4]} />
          <CylinderCollider args={[1.5, 0.12]} position={[-4.2, 1.5, 5.0]} />
          <CylinderCollider args={[1.5, 0.12]} position={[4.0, 1.5, 5.2]} />
          <CuboidCollider args={[0.45, 0.5, 0.45]} position={[-2.75, 0.5, 0.4]} />
          <CuboidCollider args={[0.45, 0.45, 0.7]} position={[2.7, 0.45, 0]} />
        </>
      }
    >
      <Text position={[0, 3.27, 1.03]} fontSize={0.34} color={palette.cream} font={DISPLAY_FONT} anchorX="center" anchorY="middle">WARUNG KOPI</Text>
    </Place>
  );
}

// ---------- campsite ----------

const FIRE = { x: 0.4, z: 1.2 };
const FLAMES = 9;

function buildCamp() {
  const pile = new Pile();
  const add = pile.add;
  const r = rng(911);
  // a ridge tent, open at the front, with guy ropes
  const tent = at(add, M(-2.3, 0, -1.2, 0, 0.7, 0));
  const L = 2.9;
  const slope = Math.atan2(1.75, 1.25);
  const len = Math.hypot(1.75, 1.25);
  for (const s of [-1, 1]) {
    tent('cloth#D98A4E', new THREE.BoxGeometry(len + 0.12, 0.03, L), M(s * 0.6, 0.87, 0, 0, 0, -s * slope));
    tent('cloth#F3DFB8', new THREE.BoxGeometry(len * 0.98, 0.025, 0.24), M(s * 0.625, 0.88, L / 2 - 0.12, 0, 0, -s * slope));
    // door flaps, tied back
    tent('cloth#C97A42', limb([s * 0.25, 1.4, L / 2 - 0.05], [s * 0.95, 0.12, L / 2 + 0.04], 0.05, 0.12, 7));
    for (const z of [-1, 1]) {
      tent('trim', limb([0, 1.75, (z * L) / 2], [s * 0.9, 0.03, (z * L) / 2 + z * 1.0], 0.01, 0.01, 4));
      tent('darkWood', limb([s * 0.92, 0, (z * L) / 2 + z * 1.05], [s * 0.88, 0.16, (z * L) / 2 + z * 0.98], 0.025, 0.025, 5));
    }
  }
  tent('cloth#B96E3B', taper(2.5, 0.03, 1.72, 0.02, 0.03), M(0, 0.02, -L / 2 + 0.05));
  tent('darkWood', limb([0, 1.77, -L / 2 - 0.12], [0, 1.77, L / 2 + 0.12], 0.035, 0.035, 6));
  for (const z of [-1, 1]) tent('darkWood', cyl(0.03, 0.035, 1.82, 6), M(0, 0, (z * L) / 2));
  tent('#4E7D8C', softBox(0.8, 0.12, 1.9, 0.06, 2), M(-0.35, 0.03, 0.1));
  tent('paper', softBox(0.5, 0.14, 0.3, 0.06, 2), M(-0.35, 0.14, -0.7));
  tent('#8A6A4E', box(2.3, 0.02, L), M(0, 0.01, 0));
  // fire ring, logs leaning together, a cooking pot on a tripod
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    const s = 0.15 + r() * 0.05;
    add('stone', rockGeometry(40 + i, 1, true), M(FIRE.x + Math.sin(a) * 0.62, s * 0.4, FIRE.z + Math.cos(a) * 0.62, 0, i, 0, s * 1.2, s, s));
  }
  add('rubber', cyl(0.5, 0.55, 0.03, 16), M(FIRE.x, 0, FIRE.z));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    add('darkWood', limb([FIRE.x + Math.sin(a) * 0.42, 0.05, FIRE.z + Math.cos(a) * 0.42], [FIRE.x - Math.sin(a) * 0.05, 0.42, FIRE.z - Math.cos(a) * 0.05], 0.06, 0.045, 6));
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    add('iron', limb([FIRE.x + Math.sin(a) * 0.78, 0, FIRE.z + Math.cos(a) * 0.78], [FIRE.x, 1.6, FIRE.z], 0.022, 0.022, 5));
  }
  add('iron', limb([FIRE.x, 1.58, FIRE.z], [FIRE.x, 1.12, FIRE.z], 0.01, 0.01, 4));
  add('rubber', turned([[0.06, 0], [0.2, 0.05], [0.23, 0.16], [0.2, 0.26], [0.22, 0.28]], 16), M(FIRE.x, 0.84, FIRE.z));
  add('iron', torus(0.2, 0.012, Math.PI, 5, 14), M(FIRE.x, 1.1, FIRE.z, 0, 0.4));
  // log seats, a rucksack, a lantern on a stump, a chopping block and a guitar left leaning
  for (const [x, z, yaw] of [[2.3, 1.5, 1.35], [0.9, 3.1, 0.1], [0.2, -0.75, -0.2]]) {
    add('darkWood', new THREE.CylinderGeometry(0.22, 0.24, 1.6, 12, 1, true).rotateZ(Math.PI / 2), M(x, 0.24, z, 0, yaw, 0));
    for (const s of [-1, 1]) add('#D9B27C', new THREE.CylinderGeometry(0.2, 0.2, 0.03, 12).rotateZ(Math.PI / 2), M(x + Math.cos(yaw) * 0.79 * s, 0.24, z - Math.sin(yaw) * 0.79 * s, 0, yaw, 0));
  }
  const pack = at(add, M(2.9, 0, 0.1, -0.15, -0.6, 0));
  pack('#4E7D5C', softBox(0.5, 0.68, 0.3, 0.1, 3));
  pack('#3F674B', softBox(0.4, 0.3, 0.14, 0.06, 2), M(0, 0.08, 0.2));
  pack('#C4604A', new THREE.CylinderGeometry(0.12, 0.12, 0.6, 12).rotateZ(Math.PI / 2), M(0, 0.78, 0));
  add('darkWood', cyl(0.24, 0.3, 0.42, 12), M(-0.6, 0, 2.7));
  add('#D9B27C', cyl(0.235, 0.235, 0.02, 12), M(-0.6, 0.41, 2.7));
  add('iron', cyl(0.09, 0.11, 0.06, 12), M(-0.6, 0.43, 2.7));
  add('glow', cyl(0.065, 0.065, 0.16, 12), M(-0.6, 0.49, 2.7));
  add('iron', shapes.cone(0.11, 0.09, 12), M(-0.6, 0.65, 2.7));
  const guitar = at(add, M(1.15, 0.5, 3.0, -0.35, 0.3, 0.5));
  guitar('#C98948', cyl(0.2, 0.2, 0.09, 18), M(0, -0.02, 0, Math.PI / 2));
  guitar('#C98948', cyl(0.155, 0.155, 0.09, 18), M(0, 0.24, 0, Math.PI / 2));
  guitar('rubber', cyl(0.06, 0.06, 0.012, 14), M(0, 0.12, 0.09, Math.PI / 2));
  guitar('darkWood', box(0.055, 0.62, 0.04), M(0, 0.32, 0.075));
  guitar('darkWood', box(0.09, 0.15, 0.03), M(0, 0.92, 0.075));
  for (let i = 0; i < 10; i++) add('darkWood', limb([-4.6 + (i % 5) * 0.21, 0.1 + Math.floor(i / 5) * 0.19, 1.7], [-4.6 + (i % 5) * 0.21, 0.1 + Math.floor(i / 5) * 0.19, 2.5], 0.1, 0.095, 7));
  return pile.meshes();
}

function Campsite() {
  const meshes = useMemo(() => buildCamp(), []);
  const flames = useRef<THREE.InstancedMesh>(null);
  const glow = useRef<THREE.Mesh>(null);
  const fire = useMemo(() => {
    const tongue = turned([[0.02, 0], [0.13, 0.1], [0.12, 0.25], [0.05, 0.48], [0.005, 0.7]], 9);
    return {
      tongue,
      hot: new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      disc: new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2),
      pool: new THREE.MeshBasicMaterial({ color: '#FF9A45', map: lightPoolMap(), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      m: new THREE.Matrix4(),
      p: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      e: new THREE.Euler(),
      s: new THREE.Vector3(),
    };
  }, []);
  useEffect(() => {
    const f = flames.current;
    if (!f) return;
    const c = new THREE.Color();
    for (let i = 0; i < FLAMES; i++) f.setColorAt(i, c.set(i < 3 ? '#FFD27A' : i < 6 ? '#FF9A3C' : '#E8562A').multiplyScalar(0.75));
    if (f.instanceColor) f.instanceColor.needsUpdate = true;
  }, []);
  useFrame(({ clock }) => {
    const f = flames.current;
    if (!f) return;
    const now = clock.elapsedTime;
    for (let i = 0; i < FLAMES; i++) {
      const a = (i / FLAMES) * Math.PI * 2 * 2.6;
      const out = i < 3 ? 0.05 : i < 6 ? 0.13 : 0.2;
      const lick = 0.72 + 0.22 * Math.sin(now * (7 + i * 0.9) + i * 2.1) + 0.12 * Math.sin(now * 13.7 + i);
      const tall = (i < 3 ? 1.15 : i < 6 ? 0.95 : 0.7) * lick;
      fire.p.set(FIRE.x + Math.sin(a) * out, 0.12, FIRE.z + Math.cos(a) * out);
      fire.q.setFromEuler(fire.e.set(Math.sin(now * 3.1 + i) * 0.14, i, Math.cos(now * 2.7 + i * 1.7) * 0.14));
      f.setMatrixAt(i, fire.m.compose(fire.p, fire.q, fire.s.set(0.85, tall, 0.85)));
    }
    f.instanceMatrix.needsUpdate = true;
    if (glow.current) fire.pool.opacity = Math.min(1, 0.16 * daySample.lamp * (0.9 + 0.1 * Math.sin(now * 9) + 0.06 * Math.sin(now * 23)));
  });
  return (
    <Place
      at={landmarks.camp}
      meshes={meshes}
      solids={
        <>
          <CuboidCollider args={[1.15, 0.8, 1.5]} position={[-2.3, 0.8, -1.2]} rotation={[0, 0.7, 0]} />
          <CylinderCollider args={[0.4, 0.75]} position={[FIRE.x, 0.4, FIRE.z]} />
          {[[2.3, 1.5, 1.35], [0.9, 3.1, 0.1], [0.2, -0.75, -0.2]].map(([x, z, yaw], i) => (
            <CuboidCollider key={i} args={[0.8, 0.22, 0.22]} position={[x, 0.22, z]} rotation={[0, yaw, 0]} />
          ))}
        </>
      }
    >
      <instancedMesh ref={flames} args={[fire.tongue, fire.hot, FLAMES]} frustumCulled={false} />
      <mesh ref={glow} geometry={fire.disc} material={fire.pool} position={[FIRE.x, 0.03, FIRE.z]} renderOrder={2} />
    </Place>
  );
}

// ---------- hot-air balloon ----------

const GORES = 16;
const GORE_COLORS = ['cloth#E07A5C', 'cloth#FFF0D6', 'cloth#4FA79B', 'cloth#F0BC55'] as const;

function buildBalloon() {
  const ground = new Pile();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const [x, z] = [Math.sin(a) * 3.1, Math.cos(a) * 3.1];
    ground.add('darkWood', limb([x * 1.03, 0, z * 1.03], [x * 0.97, 0.3, z * 0.97], 0.05, 0.05, 6));
    sack(ground.add, M(x * 0.9, 0, z * 0.9, 0, a, 0, 0.85));
  }
  ground.add('trim', cyl(1.7, 1.8, 0.1, 28));
  ground.add('wood', cyl(1.55, 1.55, 0.04, 28), M(0, 0.09, 0));
  for (let i = 0; i < 2; i++) ground.add('wood', softBox(0.8, 0.22 * (2 - i), 0.35, 0.02), M(0, 0.1, 1.05 + i * 0.32));
  crate(ground.add, M(2.5, 0, 0.6, 0, 0.4, 0), 0.6);
  ground.add('sheetRoof', cyl(0.17, 0.17, 0.75, 14), M(-2.3, 0, 0.9));
  ground.add('#C4553F', cyl(0.17, 0.17, 0.75, 14), M(-2.65, 0, 0.6));

  // everything that floats; y = 0 is the basket's floor
  const air = new Pile();
  const add = air.add;
  // envelope: gores bulging between their seams, each in its own colour
  const profile: [number, number][] = [[0.62, 2.9], [1.15, 3.5], [1.95, 4.5], [2.55, 5.7], [2.75, 6.8], [2.5, 7.9], [1.85, 8.75], [0.95, 9.25], [0.02, 9.4]];
  const curve = new THREE.CatmullRomCurve3(profile.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const pts = curve.getPoints(22).map((p) => new THREE.Vector2(Math.max(0.01, p.x), p.y));
  const da = (Math.PI * 2) / GORES;
  const gore = (line: THREE.Vector2[], a0: number) => {
    const g = new THREE.LatheGeometry(line, 4, a0, da);
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const a = Math.atan2(p.getX(k), p.getZ(k));
      const u = THREE.MathUtils.euclideanModulo(a - a0 + 0.001, Math.PI * 2) / da;
      const bulge = 1 + 0.035 * Math.sin(Math.PI * Math.min(1, u));
      p.setXYZ(k, p.getX(k) * bulge, p.getY(k), p.getZ(k) * bulge);
    }
    return g;
  };
  // a blue belt round the widest part follows the same bulges, just outside the cloth
  const belt = pts.filter((p) => p.y > 6.3 && p.y < 7.3).map((p) => new THREE.Vector2(p.x * 1.012, p.y));
  for (let i = 0; i < GORES; i++) {
    add(GORE_COLORS[i % 4], gore(pts, i * da));
    add('cloth#4A6FA8', gore(belt, i * da));
    add('gold', ball(0.1, 8, 6), M(Math.sin((i + 0.5) * da) * 2.87, 6.8, Math.cos((i + 0.5) * da) * 2.87));
  }
  // basket: woven bands between corner posts, a padded rim, ropes and the burner
  add('straw', softBox(1.3, 0.12, 1.3, 0.04));
  for (let k = 0; k < 6; k++) for (const s of [-1, 1]) {
    const w = 1.26 + (k % 2) * 0.05;
    add(k % 2 ? 'wood' : 'straw', softBox(w, 0.13, 0.08, 0.03), M(0, 0.1 + k * 0.125, s * 0.6));
    add(k % 2 ? 'wood' : 'straw', softBox(0.08, 0.13, w, 0.03), M(s * 0.6, 0.1 + k * 0.125, 0));
  }
  for (const s of [-1, 1]) {
    add('#8A4F38', limb([-0.64, 0.9, s * 0.62], [0.64, 0.9, s * 0.62], 0.07, 0.07, 8));
    add('#8A4F38', limb([s * 0.62, 0.9, -0.64], [s * 0.62, 0.9, 0.64], 0.07, 0.07, 8));
    for (const f of [-1, 1]) {
      add('iron', limb([s * 0.6, 0.85, f * 0.6], [s * 0.42, 2.0, f * 0.42], 0.028, 0.028, 6));
      add('trim', limb([s * 0.42, 2.0, f * 0.42], [s * 0.46, 2.95, f * 0.46], 0.012, 0.012, 4));
      add('trim', limb([s * 0.6, 0.3, f * 0.6], [s * 2.1, -1.0, f * 2.1], 0.014, 0.014, 4));
    }
    sack(add, M(s * 0.78, 0.1, 0.2, 0, 0, 0, 0.6));
  }
  add('iron', torus(0.58, 0.03, Math.PI * 2, 5, 20), M(0, 2.0, 0, Math.PI / 2));
  add('sheetRoof', cyl(0.13, 0.17, 0.3, 12), M(0, 1.92, 0));
  add('goldGlow', shapes.cone(0.1, 0.5, 10), M(0, 2.24, 0));
  return { ground: ground.meshes(), air: air.meshes() };
}

function Balloon() {
  const { ground, air } = useMemo(() => buildBalloon(), []);
  const floating = useRef<THREE.Group>(null);
  const still = useMemo(() => reducedMotion(), []);
  useFrame(({ clock }) => {
    const g = floating.current;
    if (!g || still) return;
    const t = clock.elapsedTime;
    g.position.y = 1.15 + Math.sin(t * 0.5) * 0.1;
    g.rotation.set(Math.sin(t * 0.37) * 0.025, Math.sin(t * 0.16) * 0.12, Math.sin(t * 0.43 + 1) * 0.03);
  });
  return (
    <Place at={landmarks.balloon} meshes={ground} solids={<CylinderCollider args={[1.1, 1.3]} position={[0, 1.1, 0]} />}>
      <group ref={floating} userData={moves} position={[0, 1.15, 0]}>
        <Built meshes={air} />
      </group>
    </Place>
  );
}

// ---------- plaza planters ----------

function buildPlanters() {
  const pile = new Pile();
  const shrubs: ShrubSpot[] = [];
  const blooms = ['#F2A0AE', '#FFD27A', '#FFF3DD', '#C9A3DC'] as const;
  plazaPlanters.forEach(([x, z], i) => {
    const add = pile.within(M(x, 0, z, 0, i * 0.8, 0));
    add('trim', cyl(0.78, 0.84, 0.1, 24));
    add('stone', cyl(0.7, 0.72, 0.36, 24), M(0, 0.1, 0));
    add('trim', torus(0.68, 0.09, Math.PI * 2, 8, 28), M(0, 0.48, 0, Math.PI / 2, 0, 0, 1, 1, 0.7));
    add('soil', cyl(0.64, 0.64, 0.04, 20), M(0, 0.44, 0));
    shrubs.push({ x, y: 0.36, z, s: 0.52 });
    for (let k = 0; k < 18; k++) {
      const a = k * 2.4;
      const d = 0.42 + (k % 3) * 0.08;
      add(blooms[(i + (k % 5 === 0 ? 1 : 0)) % 4], ball(0.065, 7, 5), M(Math.sin(a) * d, 0.56 + (k % 4) * 0.03, Math.cos(a) * d, 0, 0, 0, 1, 0.7, 1));
    }
  });
  return { meshes: pile.meshes(), shrubs };
}

function Planters() {
  const { meshes, shrubs } = useMemo(() => buildPlanters(), []);
  return (
    <>
      <Built meshes={meshes} />
      <Shrubs spots={shrubs} />
      <RigidBody type="fixed" colliders={false} userData={{ material: 'stone' }}>
        {plazaPlanters.map(([x, z], i) => (
          <CylinderCollider key={i} args={[0.28, 0.76]} position={[x, 0.28, z]} />
        ))}
      </RigidBody>
    </>
  );
}

export function Landmarks() {
  return (
    <>
      <Planters />
      <Windmill />
      <Garden />
      <Pendopo />
      <CoffeeStall />
      <Campsite />
      <Balloon />
    </>
  );
}
