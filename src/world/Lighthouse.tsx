import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { lighthouse } from './layout';
import { M, gable, limb, shapes, softBox, turned } from './geo';
import { Pile } from './surfaces';
import { at, barrel, railFence, windowAt } from './builders';
import { Built } from './Built';
import { moves } from './StillWorld';
import { rockGeometry } from './stone';
import { dayState } from './dayState';
import { reducedMotion } from '../ui/device';

const { box, cyl, ball, torus } = shapes;

const BASE = 1.5;
const TOP = 0.95;
const HEIGHT = 8;
/** The keeper's cottage, relative to the tower. */
const COTTAGE = { x: -4.4, z: -1.2, yaw: 0.35 };

const radius = (y: number) => BASE + ((TOP - BASE) * y) / HEIGHT;

function build() {
  const pile = new Pile();
  const add = pile.add;
  const white = '#F6EEDF';
  const red = '#CF5B47';

  // tower: five bands on a stone foot
  add('stone', cyl(BASE + 0.18, BASE + 0.34, 0.7, 28));
  add('trim', cyl(BASE + 0.12, BASE + 0.24, 0.12, 28), M(0, 0.7, 0));
  for (let i = 0; i < 5; i++) {
    const y = (i * HEIGHT) / 5;
    add(i % 2 ? red : white, new THREE.CylinderGeometry(radius(y + HEIGHT / 5), radius(y), HEIGHT / 5, 28, 1, true).translate(0, HEIGHT / 10, 0), M(0, y, 0));
  }
  // door with steps, and small windows climbing round the tower
  const door = at(add, M(Math.sin(0.5) * 1.42, 0, Math.cos(0.5) * 1.42, 0, 0.5, 0));
  door('trim', box(1.0, 2.05, 0.3), M(0, 0.3, 0));
  door('darkWood', box(0.72, 1.8, 0.12), M(0, 0.3, 0.13));
  door('iron', ball(0.04, 8, 6), M(0.24, 1.15, 0.22));
  for (const y of [0.75, 1.65]) door('iron', box(0.5, 0.05, 0.03), M(-0.08, y, 0.2));
  door('trim', gable(1.2, 0.5, 0.3), M(0, 2.35, 0.06));
  for (let i = 0; i < 2; i++) door('trim', softBox(1.3 - i * 0.2, 0.15, 0.75 - i * 0.3, 0.03), M(0, i * 0.15, 0.42 - i * 0.12));
  for (const [y, a] of [[3.2, 1.0], [5.0, 0.35], [6.5, 1.5]]) windowAt(add, M(Math.sin(a) * (radius(y) - 0.02), y, Math.cos(a) * (radius(y) - 0.02), 0, a, 0, 0.8), 0.42, 0.6, { arched: true });

  // gallery on brackets, with a railing
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    add('iron', limb([Math.sin(a) * TOP, HEIGHT - 0.4, Math.cos(a) * TOP], [Math.sin(a) * 1.42, HEIGHT, Math.cos(a) * 1.42], 0.04, 0.04, 5));
    add('iron', cyl(0.025, 0.025, 0.7, 6), M(Math.sin(a) * 1.42, HEIGHT + 0.12, Math.cos(a) * 1.42));
  }
  add('trim', cyl(1.5, 1.42, 0.14, 28), M(0, HEIGHT, 0));
  for (const y of [0.35, 0.58, 0.82]) add('iron', torus(1.42, y > 0.8 ? 0.03 : 0.018, Math.PI * 2, 5, 32), M(0, HEIGHT + y, 0, Math.PI / 2));

  // lantern room: a lamp behind glazing bars, under a ribbed cap with a ball and a weather vane
  add(white, cyl(0.86, 0.9, 0.35, 20), M(0, HEIGHT + 0.14, 0));
  add('glow', cyl(0.5, 0.5, 0.85, 16), M(0, HEIGHT + 0.5, 0));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    add('iron', cyl(0.028, 0.028, 0.95, 6), M(Math.sin(a) * 0.78, HEIGHT + 0.48, Math.cos(a) * 0.78));
    add('iron', limb([Math.sin(a) * 1.0, HEIGHT + 1.46, Math.cos(a) * 1.0], [Math.sin(a) * 0.14, HEIGHT + 2.05, Math.cos(a) * 0.14], 0.025, 0.02, 5));
  }
  add('iron', torus(0.79, 0.025, Math.PI * 2, 5, 28), M(0, HEIGHT + 0.95, 0, Math.PI / 2));
  add(red, turned([[0.98, 0], [1.02, 0.06], [0.72, 0.36], [0.36, 0.56], [0.14, 0.66], [0.12, 0.8]], 24), M(0, HEIGHT + 1.4, 0));
  add('gold', ball(0.14, 12, 8), M(0, HEIGHT + 2.28, 0));
  add('iron', cyl(0.018, 0.018, 0.7, 6), M(0, HEIGHT + 2.35, 0));
  add('iron', limb([-0.3, HEIGHT + 2.85, 0], [0.3, HEIGHT + 2.85, 0], 0.015, 0.015, 5));
  add('iron', shapes.cone(0.06, 0.14, 4), M(0.3, HEIGHT + 2.85, 0, 0, 0, -Math.PI / 2));

  // the keeper's cottage
  const c = at(add, M(COTTAGE.x, 0, COTTAGE.z, 0, COTTAGE.yaw, 0));
  c('stone', box(3.5, 0.4, 2.6));
  c('wall', box(3.3, 1.75, 2.4), M(0, 0.4, 0));
  c('wall', gable(3.3, 2.4, 1.12), M(0, 2.15, 0));
  for (const s of [-1, 1]) {
    c('roof', new THREE.BoxGeometry(3.8, 0.1, 1.95), M(0, 2.68, s * 0.76, s * 0.75));
    c('trim', box(0.12, 1.75, 0.12), M(s * 1.63, 0.4, 1.18));
  }
  c('roof', limb([-1.92, 3.36, 0], [1.92, 3.36, 0], 0.09, 0.09, 8));
  c('brick', box(0.46, 1.5, 0.46), M(-1.05, 2.4, -0.35));
  c('trim', softBox(0.58, 0.1, 0.58, 0.02), M(-1.05, 3.88, -0.35));
  for (const x of [-0.12, 0.12]) c('brick', cyl(0.07, 0.09, 0.22, 8), M(-1.05 + x, 3.96, -0.35));
  c('trim', box(0.96, 1.6, 0.08), M(0, 0.4, 1.2));
  c(red, softBox(0.78, 1.5, 0.08, 0.02), M(0, 0.4, 1.23));
  c('gold', ball(0.035, 8, 6), M(0.28, 1.1, 1.3));
  c('trim', softBox(1.1, 0.2, 0.5, 0.03), M(0, 0, 1.5));
  for (const x of [-1.05, 1.05]) windowAt(c, M(x, 0.95, 1.21), 0.62, 0.7);
  windowAt(c, M(1.67, 0.95, 0, 0, Math.PI / 2, 0), 0.62, 0.7);
  barrel(c, M(2.0, 0, 0.9), 0.8);
  // firewood stacked against the end wall
  for (let i = 0; i < 9; i++) c('darkWood', limb([-1.72, 0.12 + Math.floor(i / 3) * 0.2, -0.8 + (i % 3) * 0.22], [-2.45, 0.12 + Math.floor(i / 3) * 0.2, -0.8 + (i % 3) * 0.22], 0.1, 0.095, 7));
  railFence(add, [[-7.0, 2.6], [-4.4, 3.4], [-1.9, 3.1]]);

  // boulders heaped round the foot of the tower
  for (let i = 0; i < 9; i++) {
    const a = 1.3 + i * 0.58;
    const s = 0.32 + ((i * 7) % 5) * 0.09;
    add('stone', rockGeometry(20 + i, 1, true), M(Math.sin(a) * 2.05, s * 0.25, Math.cos(a) * 2.05, 0, i, 0, s * 1.2, s, s));
  }
  return pile.meshes();
}

/** A soft shaft of light, brightest at the lamp, lying along +z. */
function beamGeometry() {
  const g = new THREE.CylinderGeometry(1.7, 0.22, 17, 20, 1, true).translate(0, 8.5, 0).rotateX(Math.PI / 2);
  const p = g.getAttribute('position');
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill(p.getZ(i) < 1 ? 1 : 0, i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** A banded lighthouse with a gallery and a keeper's cottage. After dark two beams sweep round from the lamp. */
export function Lighthouse() {
  const meshes = useMemo(() => build(), []);
  const beams = useRef<THREE.Group>(null);
  const beam = useMemo(
    () => ({
      geometry: beamGeometry(),
      material: new THREE.MeshBasicMaterial({ color: '#FFDFA0', vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    }),
    [],
  );
  useEffect(
    () => () => {
      beam.geometry.dispose();
      beam.material.dispose();
    },
    [beam],
  );
  const still = useMemo(() => reducedMotion(), []);
  useFrame(({ clock }) => {
    const g = beams.current;
    if (!g) return;
    beam.material.opacity = Math.max(0, dayState.night - 0.15) * 0.3;
    g.visible = beam.material.opacity > 0.01;
    if (!still) g.rotation.y = clock.elapsedTime * 0.45;
  });
  return (
    <group position={[lighthouse.x, 0, lighthouse.z]}>
      <Built meshes={meshes} />
      <group ref={beams} userData={moves} position={[0, HEIGHT + 0.92, 0]} visible={false}>
        <mesh geometry={beam.geometry} material={beam.material} />
        <mesh geometry={beam.geometry} material={beam.material} rotation={[0, Math.PI, 0]} />
      </group>
      <RigidBody type="fixed" colliders={false} userData={{ material: 'stone' }}>
        <CylinderCollider args={[4.5, 1.6]} position={[0, 4.5, 0]} />
        <CuboidCollider args={[1.75, 1.6, 1.3]} position={[COTTAGE.x, 1.6, COTTAGE.z]} rotation={[0, COTTAGE.yaw, 0]} />
      </RigidBody>
    </group>
  );
}
