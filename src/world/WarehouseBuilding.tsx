import { useMemo } from 'react';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { palette, warehouse } from './layout';
import { M, gable, limb, shapes, softBox, taper } from './geo';
import { Pile, type Add } from './surfaces';
import { at, barrel, crate, windowAt } from './builders';
import { Built } from './Built';
import { DISPLAY_FONT } from './common';

const { box, cyl, torus } = shapes;

/** The shed stands behind the concrete floor. Its own frame: x along the front, the front wall at z = 0, inside is -z. */
const FRONT = -5.1;
const W = 12.6;
const D = 4.2;
const H = 4;
/** Half the width, and the height, of the open roller door. */
const DOOR = 2.7;
const DOOR_H = 2.9;
const FORKLIFT = { x: 5.2, z: 0.6, yaw: -0.5 };
const PALLETS = { x: -5.3, z: -2.6 };
const KRAFT = ['#C9A271', '#B98D5E', '#D6B283'] as const;

/** A wooden pallet, `n` high. */
function pallets(add: Add, n: number) {
  for (let i = 0; i < n; i++) {
    const p = at(add, M((i % 2) * 0.05, i * 0.15, 0, 0, i * 0.05, 0));
    for (const z of [-0.45, 0, 0.45]) p('darkWood', box(1.2, 0.08, 0.1), M(0, 0, z));
    for (let k = 0; k < 6; k++) p('wood', box(0.15, 0.03, 1.05), M(-0.52 + k * 0.21, 0.08, 0));
  }
}

function forklift(add: Add) {
  const body = '#E9A93A';
  add(body, softBox(1.0, 0.5, 1.5, 0.1, 2), M(0, 0.3, -0.25));
  add('rubber', softBox(0.96, 0.55, 0.42, 0.12, 2), M(0, 0.42, -0.95));
  add(body, softBox(0.9, 0.3, 0.7, 0.08, 2), M(0, 0.75, -0.62));
  add('rubber', softBox(0.5, 0.12, 0.45, 0.05, 2), M(0, 0.86, -0.18));
  add('rubber', softBox(0.5, 0.45, 0.12, 0.05, 2), M(0, 0.95, -0.42, -0.15));
  for (const x of [-0.5, 0.5]) for (const [z, r] of [[0.32, 0.27], [-0.72, 0.23]]) {
    add('rubber', new THREE.CylinderGeometry(r, r, 0.2, 18).rotateZ(Math.PI / 2), M(x, r, z));
    add('trim', new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.22, 12).rotateZ(Math.PI / 2), M(x, r, z));
  }
  // overhead guard, steering wheel and mast
  for (const x of [-0.42, 0.42]) {
    add('iron', limb([x, 0.75, 0.36], [x, 1.85, 0.12], 0.03, 0.03, 6));
    add('iron', limb([x, 1.0, -0.85], [x, 1.85, -0.7], 0.03, 0.03, 6));
    add('iron', box(0.09, 2.1, 0.12), M(x * 0.75, 0.1, 0.62));
  }
  for (let i = 0; i < 6; i++) add('iron', box(0.9, 0.035, 0.05), M(0, 1.84, 0.12 - i * 0.164));
  add('iron', torus(0.14, 0.02, Math.PI * 2, 5, 16), M(0, 1.12, 0.22, -0.6));
  add('iron', limb([0, 0.8, 0.36], [0, 1.12, 0.22], 0.025, 0.025, 6));
  for (const y of [0.3, 1.1, 2.12]) add('iron', box(0.72, 0.08, 0.08), M(0, y, 0.62));
  add('iron', box(0.8, 0.4, 0.05), M(0, 0.32, 0.72));
  for (const x of [-0.24, 0.24]) add('iron', box(0.11, 0.04, 1.0), M(x, 0.3, 1.2));
  add('goldGlow', cyl(0.05, 0.06, 0.09, 10), M(0.3, 1.88, -0.6));
  // its load
  const load = at(add, M(0, 0.34, 1.25));
  pallets(load, 1);
  for (const [x, y, c] of [[-0.27, 0, 0], [0.27, 0, 1], [0, 0.46, 2]] as const) load(KRAFT[c], softBox(0.52, 0.45, 0.7, 0.02), M(x, 0.12 + y, 0));
}

function build() {
  const pile = new Pile();
  const add = pile.within(M(warehouse.x, 0, warehouse.z + FRONT));
  const side = W / 2 - DOOR;

  // slab, low brick wall and corrugated walls round an open roller door
  add('trim', box(W + 0.5, 0.1, D + 0.4), M(0, 0, -D / 2));
  const wall = (w: number, d: number, x: number, z: number) => {
    add('brick', box(w + 0.08, 0.7, d + 0.08), M(x, 0, z));
    add('sheet', box(w, H - 0.7, d), M(x, 0.7, z));
  };
  for (const s of [-1, 1]) {
    wall(side, 0.16, s * (DOOR + side / 2), -0.08);
    wall(0.16, D, s * (W / 2 - 0.08), -D / 2);
    add('trim', box(0.2, DOOR_H + 0.1, 0.3), M(s * (DOOR + 0.06), 0, -0.06));
    add('iron', cyl(0.05, 0.05, H, 8), M(s * (W / 2 + 0.06), 0, 0.08));
  }
  wall(W, 0.16, 0, -D + 0.08);
  add('sheet', box(DOOR * 2, H - DOOR_H, 0.16), M(0, DOOR_H, -0.08));
  add('trim', box(DOOR * 2 + 0.5, 0.2, 0.3), M(0, DOOR_H, -0.04));
  add('sheetRoof', new THREE.CylinderGeometry(0.2, 0.2, DOOR * 2, 14).rotateZ(Math.PI / 2), M(0, DOOR_H - 0.12, -0.2));
  for (let i = 0; i < 12; i++) add(i % 2 ? 'rubber' : '#F0B83A', box((DOOR * 2) / 12, 0.12, 0.04), M(-DOOR + (DOOR * 2 * (i + 0.5)) / 12, DOOR_H - 0.4, -0.2));

  // gable roof with overhanging eaves, ridge cap, gutter and two spinning-top vents
  const roof = (z0: number, z1: number, y0: number, y1: number) => {
    const len = Math.hypot(z1 - z0, y1 - y0);
    add('sheetRoof', new THREE.BoxGeometry(W + 0.7, 0.07, len), M(0, (y0 + y1) / 2, (z0 + z1) / 2, Math.atan2(y0 - y1, z1 - z0)));
  };
  const mid = -D / 2;
  roof(mid, 0.55, H + 1.25, H - 0.15);
  roof(-D - 0.55, mid, H - 0.15, H + 1.25);
  for (const s of [-1, 1]) add('sheet', gable(0.12, D, 1.13), M(s * (W / 2 - 0.08), H, mid));
  add('iron', limb([-W / 2 - 0.35, H + 1.28, mid], [W / 2 + 0.35, H + 1.28, mid], 0.09, 0.09, 8));
  add('iron', new THREE.BoxGeometry(W + 0.7, 0.1, 0.12), M(0, H - 0.18, 0.6));
  for (const x of [-3.4, 3.4]) {
    add('sheetRoof', cyl(0.2, 0.24, 0.35, 14), M(x, H + 1.15, mid));
    add('sheetRoof', new THREE.SphereGeometry(0.32, 14, 8), M(x, H + 1.68, mid, 0, 0, 0, 1, 0.75, 1));
  }

  // sign board with three gooseneck lamps
  add('trim', softBox(6.5, 0.92, 0.08, 0.02), M(0, H - 0.96, 0.03));
  add('#33507F', softBox(6.3, 0.76, 0.1, 0.02), M(0, H - 0.88, 0.05));
  for (const x of [-2.3, 0, 2.3]) {
    add('iron', limb([x, H - 0.05, 0], [x, H + 0.05, 0.62], 0.025, 0.025, 6));
    add('iron', shapes.cone(0.17, 0.15, 12), M(x, H - 0.08, 0.64));
    add('glow', new THREE.SphereGeometry(0.075, 10, 6), M(x, H - 0.08, 0.64));
  }

  // side panels: a window on the left, a staff door on the right
  windowAt(add, M(-4.6, 1.25, 0.02), 1.7, 1.1, { bars: 'iron' });
  const door = at(add, M(4.5, 0, 0.02));
  door('trim', box(1.12, 2.2, 0.1));
  door('#4E7D8C', softBox(0.92, 2.06, 0.12, 0.02), M(0, 0.04, 0.01));
  door('glass', box(0.4, 0.5, 0.03), M(0, 1.35, 0.075));
  door('iron', limb([0.34, 0.95, 0.12], [0.34, 1.15, 0.12], 0.018, 0.018, 6));
  door('sheetRoof', new THREE.BoxGeometry(1.5, 0.05, 0.75), M(0, 2.48, 0.35, 0.22));
  door('iron', cyl(0.13, 0.13, 0.5, 12), M(1.0, 0, 0.25));
  door('#C4553F', cyl(0.11, 0.11, 0.5, 12), M(1.0, 0.02, 0.27));

  // inside: racking full of boxes, and a strip light
  for (const x of [-3.9, -1.95, 0, 1.95, 3.9]) for (const z of [-3.75, -3.0]) add('#D9743F', box(0.09, 2.9, 0.09), M(x, 0.1, z));
  for (const y of [0.35, 1.25, 2.15]) add('#D9743F', box(7.8, 0.09, 0.84), M(0, y, -3.38));
  for (let i = 0; i < 27; i++) {
    const bay = i % 9;
    const h = 0.42 + ((i * 37) % 10) * 0.028;
    if (i % 7 === 4) continue;
    add(KRAFT[(i * 5) % 3], softBox(0.62, h, 0.6, 0.02), M(-3.5 + bay * 0.87, [0.44, 1.34, 2.24][Math.floor(i / 9)], -3.36, 0, ((i * 13) % 5) * 0.03 - 0.06, 0));
  }
  add('glow', box(3.6, 0.06, 0.12), M(0, DOOR_H + 0.35, -1.6));

  // the yard: bay markings, a forklift, pallets, a drum and spare crates
  const yard = pile.within(M(warehouse.x, 0, warehouse.z));
  for (const x of [-6.7, 6.7]) yard('#F0C04A', box(0.12, 0.012, 10.6), M(x, 0.036, 0.2));
  yard('#F0C04A', box(13.4, 0.012, 0.12), M(0, 0.036, 5.5));
  for (const x of [-DOOR, DOOR]) yard('#F0C04A', box(0.1, 0.012, 3.0), M(x, 0.036, -3.4));
  forklift(at(yard, M(FORKLIFT.x, 0.04, FORKLIFT.z, 0, FORKLIFT.yaw, 0)));
  pallets(at(yard, M(PALLETS.x, 0.04, PALLETS.z)), 6);
  crate(yard, M(PALLETS.x - 0.1, 0.94, PALLETS.z, 0, 0.25, 0), 0.72);
  barrel(yard, M(5.9, 0.04, -4.2));
  barrel(yard, M(5.1, 0.04, -4.45));
  yard('iron', taper(0.5, 0.35, 0.04, 0.5, 0.35), M(3.3, 0.04, -4.5));
  return pile.meshes();
}

/** The shed behind the skill crates: corrugated walls and roof, an open roller door on full racking, and a busy yard. */
export function WarehouseBuilding() {
  const meshes = useMemo(() => build(), []);
  const z0 = warehouse.z + FRONT;
  return (
    <>
      <Built meshes={meshes} />
      <RigidBody type="fixed" colliders={false} userData={{ material: 'metal' }}>
        <CuboidCollider args={[W / 2, 2.6, D / 2]} position={[warehouse.x, 2.6, z0 - D / 2]} />
        <CuboidCollider args={[0.55, 0.95, 1.25]} position={[warehouse.x + FORKLIFT.x + Math.sin(FORKLIFT.yaw) * 0.25, 0.95, warehouse.z + FORKLIFT.z + Math.cos(FORKLIFT.yaw) * 0.25]} rotation={[0, FORKLIFT.yaw, 0]} />
        <CuboidCollider args={[0.65, 0.8, 0.6]} position={[warehouse.x + PALLETS.x, 0.8, warehouse.z + PALLETS.z]} />
        <CuboidCollider args={[0.8, 0.5, 0.4]} position={[warehouse.x + 5.5, 0.5, warehouse.z - 4.3]} />
      </RigidBody>
      <Text position={[warehouse.x, H - 0.5, z0 + 0.17]} fontSize={0.52} color={palette.cream} font={DISPLAY_FONT} anchorX="center" anchorY="middle" letterSpacing={0.06}>WAREHOUSE</Text>
    </>
  );
}
