import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CylinderCollider, RigidBody } from '@react-three/rapier';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { shade } from './shading';
import { bannerPoles, grandStatue, monumentLanterns, palette, projectMonuments, roadSegments, distanceToSegment, riverDistance } from './layout';
import { projects, profile } from '../data/profile';
import { M, limb, shapes, softBox, taper, turned } from './geo';
import { Pile, surface, type Add } from './surfaces';
import { at, figure, hedge, lanternPost, urn, windowAt, URN_TOP } from './builders';
import { Built, Shrubs, type ShrubSpot } from './Built';
import { windUniforms } from './wind';
import { DISPLAY_FONT } from './common';

const { box, cyl, ball, torus } = shapes;

/** Top of the standard two-tier plinth every project monument stands on. */
const TOP = 0.95;
const COINS = 6;
const COIN_RING = { r: 1.65, y: 2.7 };

/** The colour of project i as paint, softened so it still reads as a painted surface in strong light. */
const paint = (i: number) => `#${new THREE.Color(projects[i].color).lerp(new THREE.Color('#D9CDBA'), 0.22).getHexString()}` as const;

/** The plinth: a moulded drum of cut stone on a step, with the name on a framed plate. Its top is at TOP. */
function plinth(add: Add, big = false) {
  if (big) {
    add('trim', cyl(2.68, 2.74, 0.14, 40), M());
    add('stone', cyl(2.55, 2.6, 0.32, 40), M(0, 0.14, 0));
    add('trim', cyl(2.5, 2.66, 0.08, 40), M(0, 0.46, 0));
    add('stone', cyl(2.12, 2.16, 0.42, 36), M(0, 0.54, 0));
    add('trim', cyl(2.24, 2.12, 0.1, 36), M(0, 0.96, 0));
    add('stone', cyl(1.72, 1.76, 0.42, 32), M(0, 1.06, 0));
    add('trim', cyl(1.86, 1.72, 0.12, 32), M(0, 1.48, 0));
    add('bronze', softBox(2.24, 0.66, 0.07), M(0, 0.47, 2.15));
    add('paper', box(2.08, 0.53, 0.06), M(0, 0.535, 2.17));
    return;
  }
  add('trim', cyl(1.38, 1.42, 0.13, 32), M());
  add('stone', cyl(1.3, 1.33, 0.25, 32), M(0, 0.13, 0));
  add('trim', cyl(1.2, 1.36, 0.08, 32), M(0, 0.38, 0));
  add('stone', cyl(1.08, 1.1, 0.38, 28), M(0, 0.46, 0));
  add('trim', cyl(1.2, 1.08, 0.11, 28), M(0, 0.84, 0));
  add('bronze', softBox(1.6, 0.5, 0.07), M(0, 0.45, 1.11));
  add('paper', box(1.48, 0.39, 0.06), M(0, 0.505, 1.13));
}

const shieldGeometry = (scale = 1, depth = 0.32) => {
  const s = new THREE.Shape();
  s.moveTo(-0.9, 0.78);
  s.quadraticCurveTo(-0.45, 0.8, 0, 1.02);
  s.quadraticCurveTo(0.45, 0.8, 0.9, 0.78);
  s.bezierCurveTo(0.92, 0.1, 0.6, -0.6, 0, -0.98);
  s.bezierCurveTo(-0.6, -0.6, -0.92, 0.1, -0.9, 0.78);
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -depth / 2).scale(scale, scale, 1);
};

/** A coin lying flat: a disc with a raised rim. */
function coin(add: Add, m: THREE.Matrix4, r = 0.42) {
  const put = at(add, m);
  put('gold', cyl(r * 0.94, r * 0.94, 0.08, 24));
  put('gold', torus(r * 0.95, 0.035, Math.PI * 2, 6, 24), M(0, 0.045, 0, Math.PI / 2));
}

/** The six monuments, in the order of `projects` (and of the pads). */
const monuments: ((add: Add) => void)[] = [
  // KasirAI: an obelisk with a receipt carved into it, crowned with a glowing coin, and coins piled at its foot
  (add) => {
    add('trim', softBox(1.0, 0.16, 1.0), M(0, TOP, 0));
    add('gold', softBox(0.88, 0.06, 0.88), M(0, TOP + 0.16, 0));
    add(paint(0), taper(0.76, 0.76, 2.2, 0.46, 0.46), M(0, TOP + 0.22, 0));
    add('gold', softBox(0.54, 0.07, 0.54), M(0, TOP + 2.42, 0));
    add('gold', taper(0.46, 0.46, 0.42, 0.02, 0.02), M(0, TOP + 2.49, 0));
    // the receipt: lines of print and a bar code, leaning back with the face of the obelisk
    const face = at(add, M(0, TOP + 0.5, 0.345, -0.068));
    face('paper', box(0.42, 1.25, 0.03));
    for (let i = 0; i < 6; i++) face('iron', box(i % 2 ? 0.2 : 0.3, 0.035, 0.02), M(i % 2 ? -0.05 : 0, 1.1 - i * 0.12, 0.02));
    for (let i = 0; i < 8; i++) face('iron', box(i % 3 ? 0.016 : 0.032, 0.2, 0.02), M(-0.14 + i * 0.04, 0.12, 0.02));
    add('goldGlow', new THREE.CylinderGeometry(0.52, 0.52, 0.14, 32).rotateX(Math.PI / 2), M(0, TOP + 3.45, 0));
    add('gold', torus(0.56, 0.085, Math.PI * 2, 8, 32), M(0, TOP + 3.45, 0));
    for (const s of [-1, 1]) {
      add('gold', torus(0.17, 0.035, Math.PI * 1.4, 6, 14), M(0, TOP + 3.54, s * 0.08, 0, 0, 0.6));
      add('gold', torus(0.17, 0.035, Math.PI * 1.4, 6, 14), M(0, TOP + 3.36, s * 0.08, 0, 0, 0.6 + Math.PI));
    }
    for (let i = 0; i < 5; i++) coin(add, M(0.78 + (i % 2) * 0.04, TOP + i * 0.09, 0.36, 0, i * 0.7, 0), 0.3);
    for (let i = 0; i < 2; i++) coin(add, M(-0.8, TOP + i * 0.09, 0.3 - i * 0.03, 0, i, 0), 0.3);
    coin(add, M(-0.52, TOP + 0.24, 0.62, Math.PI / 2 - 0.3, 0.2, 0), 0.27);
  },
  // KostKu: a little boarding house with a tiled roof, a porch and flower boxes, and a golden key
  (add) => {
    const h = at(add, M(-0.22, TOP, -0.12));
    h('stone', box(1.62, 0.14, 1.3));
    h('wall', box(1.5, 1.05, 1.16), M(0, 0.14, 0));
    for (const x of [-0.72, 0.72]) for (const z of [-0.55, 0.55]) h('darkWood', box(0.09, 1.05, 0.09), M(x, 0.14, z));
    h('trim', box(1.6, 0.07, 1.28), M(0, 1.17, 0));
    h('roof', taper(2.0, 1.68, 0.82, 0.62, 0), M(0, 1.24, 0));
    h('darkWood', box(2.0, 0.05, 1.68), M(0, 1.2, 0));
    h('roof', limb([-0.33, 2.06, 0], [0.33, 2.06, 0], 0.05, 0.05, 6));
    for (const x of [-1, 1]) for (const z of [-1, 1]) h('roof', limb([x * 0.31, 2.06, 0], [x, 1.25, z * 0.84], 0.045, 0.045, 6));
    h('brick', box(0.22, 0.62, 0.22), M(0.42, 1.55, -0.2));
    h('trim', box(0.29, 0.06, 0.29), M(0.42, 2.15, -0.2));
    h('trim', box(0.42, 0.74, 0.06), M(0, 0.14, 0.58));
    h('darkWood', softBox(0.32, 0.68, 0.05, 0.02), M(0, 0.14, 0.6));
    h('gold', ball(0.025, 8, 6), M(0.1, 0.46, 0.64));
    h('trim', softBox(0.6, 0.07, 0.28), M(0, 0.07, 0.72));
    for (const x of [-0.5, 0.5]) {
      windowAt(h, M(x, 0.55, 0.58, 0, 0, 0, 0.62), 0.42, 0.62);
      h('wood', box(0.36, 0.08, 0.12), M(x, 0.42, 0.66));
      for (let i = 0; i < 4; i++) h(i % 2 ? '#E98A9A' : 'leaf', ball(0.05, 7, 5), M(x - 0.13 + i * 0.087, 0.52, 0.67));
    }
    windowAt(h, M(0.75, 0.55, 0, 0, Math.PI / 2, 0, 0.62), 0.42, 0.62);
    // the key, standing on its bit
    const k = at(add, M(0.92, TOP, 0.42, 0, -0.15, -0.06));
    k('gold', torus(0.2, 0.05, Math.PI * 2, 8, 24), M(0, 1.2, 0));
    k('gold', cyl(0.045, 0.045, 1.0, 10));
    k('gold', cyl(0.075, 0.075, 0.07, 10), M(0, 0.92, 0));
    k('gold', softBox(0.24, 0.1, 0.06), M(0.12, 0.08, 0));
    k('gold', softBox(0.17, 0.1, 0.06), M(0.09, 0.26, 0));
  },
  // TrustPay: a riveted shield with a padlock (the coins that circle it are animated, see below)
  (add) => {
    const Y = TOP + 1.78;
    add('trim', cyl(0.42, 0.52, 0.12, 20), M(0, TOP, 0));
    add('stone', cyl(0.3, 0.36, 0.42, 18), M(0, TOP + 0.12, 0));
    add('trim', cyl(0.44, 0.3, 0.12, 20), M(0, TOP + 0.54, 0));
    add('gold', shieldGeometry(1.13, 0.2), M(0, Y, -0.02));
    add('iron', shieldGeometry(1.04, 0.28), M(0, Y, 0));
    add(paint(2), shieldGeometry(0.96, 0.36), M(0, Y, 0));
    for (const [x, y] of [[-0.78, 0.7], [0.78, 0.7], [-0.72, 0.05], [0.72, 0.05], [-0.42, -0.55], [0.42, -0.55], [0, 0.9], [0, -0.84]]) add('gold', ball(0.045, 8, 6), M(x * 1.12, Y + y * 1.12, 0.1));
    add('iron', torus(0.2, 0.055, Math.PI, 8, 18), M(0, Y + 0.14, 0.24));
    for (const x of [-0.2, 0.2]) add('iron', cyl(0.055, 0.055, 0.18, 8), M(x, Y - 0.02, 0.24));
    add('gold', softBox(0.6, 0.48, 0.18, 0.06, 2), M(0, Y - 0.44, 0.24));
    add('rubber', new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12).rotateX(Math.PI / 2), M(0, Y - 0.16, 0.33));
    add('rubber', taper(0.09, 0.03, 0.14, 0.05, 0.03), M(0, Y - 0.32, 0.33));
  },
  // Loka Living: a tree of life with spreading roots and golden fruit (its crown is real foliage, see CROWN) and a bench
  (add) => {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      add('darkWood', limb([Math.cos(a) * 0.62, TOP - 0.02, Math.sin(a) * 0.62], [Math.cos(a) * 0.12, TOP + 0.5, Math.sin(a) * 0.12], 0.05, 0.13, 6));
    }
    add('darkWood', limb([0, TOP, 0], [0.07, TOP + 0.95, 0.04], 0.27, 0.19, 10));
    add('darkWood', limb([0.07, TOP + 0.9, 0.04], [-0.02, TOP + 1.9, 0], 0.195, 0.13, 10));
    for (const [x, y, z] of [[0.75, 2.95, 0.2], [-0.72, 3.0, -0.15], [0.15, 3.0, 0.72], [-0.1, 3.05, -0.7]]) add('darkWood', limb([0.02, TOP + 1.25, 0.02], [x, y, z], 0.1, 0.045, 7));
    for (const [x, y, z] of [[0.75, 3.35, 0.72], [-0.95, 3.2, 0.42], [0.2, 3.95, 0.62], [-0.3, 2.92, 1.05], [1.28, 3.15, 0.1], [0.45, 2.85, 0.95], [-0.55, 3.75, 0.5]]) add('gold', ball(0.1, 10, 8), M(x, y, z, 0, 0, 0, 1, 1.12, 1));
    for (let i = 0; i < 4; i++) add('wood', softBox(1.5, 0.045, 0.1, 0.015), M(0, 0.42, 1.86 + i * 0.12));
    for (let i = 0; i < 2; i++) add('wood', softBox(1.5, 0.1, 0.04, 0.015), M(0, 0.56 + i * 0.17, 2.29, 0.12));
    for (const x of [-0.6, 0.6]) {
      add('iron', softBox(0.06, 0.42, 0.42, 0.02), M(x, 0, 2.04));
      add('iron', softBox(0.05, 0.42, 0.05, 0.02), M(x, 0.44, 2.27, 0.12));
    }
  },
  // Z-bot: a chat bubble with three glowing "typing" dots on a post, and a game controller at its foot
  (add) => {
    add('bronze', cyl(0.2, 0.28, 0.12, 16), M(0, TOP, -0.25));
    add('bronze', cyl(0.07, 0.1, 1.3, 12), M(0, TOP + 0.1, -0.25));
    add('gold', softBox(2.1, 1.32, 0.22, 0.1, 3), M(0, TOP + 1.22, -0.27));
    add(paint(4), softBox(1.94, 1.16, 0.34, 0.15, 4), M(0, TOP + 1.3, -0.25));
    add(paint(4), taper(0.04, 0.26, 0.42, 0.55, 0.28), M(-0.5, TOP + 0.98, -0.25, 0, 0, 0.35));
    for (const x of [-0.5, 0, 0.5]) add('cyan', ball(0.15, 14, 10), M(x, TOP + 1.88, -0.07));
    const c = at(add, M(0, TOP + 0.06, 0.6, 0.3));
    c('rubber', softBox(1.0, 0.24, 0.44, 0.1, 3));
    for (const x of [-1, 1]) {
      c('rubber', new THREE.CapsuleGeometry(0.17, 0.3, 4, 12), M(x * 0.47, 0.07, 0.17, Math.PI / 2 - 0.35, 0, x * -0.35));
      c('iron', cyl(0.085, 0.085, 0.06, 14), M(x * 0.17, 0.23, 0.12));
      c('rubber', cyl(0.1, 0.07, 0.05, 14), M(x * 0.17, 0.28, 0.12));
      c('iron', softBox(0.26, 0.07, 0.12, 0.03), M(x * 0.32, 0.12, -0.21));
    }
    c('paper', softBox(0.2, 0.04, 0.065, 0.012), M(-0.36, 0.235, -0.04));
    c('paper', softBox(0.065, 0.04, 0.2, 0.012), M(-0.36, 0.235, -0.04));
    for (const [x, z] of [[0.28, -0.04], [0.42, -0.04], [0.35, -0.11], [0.35, 0.03]]) c('goldGlow', ball(0.04, 8, 6), M(x, 0.25, z));
  },
  // AgentMon: a robot guardian holding up a glowing phone
  (add) => {
    const p = paint(5);
    for (const x of [-0.25, 0.25]) {
      add('iron', softBox(0.32, 0.16, 0.48, 0.06, 2), M(x, TOP, 0.05));
      add('iron', cyl(0.09, 0.09, 0.7, 10), M(x, TOP + 0.1, 0));
      add(p, softBox(0.26, 0.32, 0.28, 0.06, 2), M(x, TOP + 0.2, 0));
      add('iron', ball(0.13, 10, 8), M(x, TOP + 0.6, 0));
    }
    add('iron', softBox(0.66, 0.16, 0.42, 0.05, 2), M(0, TOP + 0.72, 0));
    add(p, softBox(1.0, 0.86, 0.6, 0.14, 3), M(0, TOP + 0.84, 0));
    add('paper', softBox(0.62, 0.44, 0.06, 0.04, 2), M(0, TOP + 1.06, 0.29));
    for (let i = 0; i < 3; i++) add(i ? 'cyan' : 'goldGlow', ball(0.05, 8, 6), M(-0.18 + i * 0.18, TOP + 1.38, 0.32));
    for (let i = 0; i < 2; i++) add('iron', box(0.44, 0.03, 0.02), M(0, TOP + 1.16 + i * 0.09, 0.32));
    add('iron', cyl(0.13, 0.16, 0.12, 12), M(0, TOP + 1.7, 0));
    add('paper', softBox(0.78, 0.6, 0.6, 0.16, 3), M(0, TOP + 1.79, 0));
    add('rubber', softBox(0.62, 0.3, 0.06, 0.08, 2), M(0, TOP + 1.94, 0.28));
    for (const x of [-0.16, 0.16]) add('cyan', ball(0.085, 12, 8), M(x, TOP + 2.09, 0.31));
    for (const x of [-1, 1]) add(p, new THREE.CylinderGeometry(0.15, 0.15, 0.1, 14).rotateZ(Math.PI / 2), M(x * 0.42, TOP + 2.09, 0));
    add('iron', cyl(0.025, 0.035, 0.34, 8), M(0, TOP + 2.38, 0));
    add('cyan', ball(0.09, 12, 8), M(0, TOP + 2.78, 0));
    const arm = (s: number, elbow: [number, number, number], hand: [number, number, number]) => {
      add('iron', ball(0.17, 12, 8), M(s * 0.58, TOP + 1.52, 0));
      add(p, limb([s * 0.6, TOP + 1.5, 0], elbow, 0.12, 0.1, 10));
      add('iron', ball(0.12, 10, 8), M(...elbow));
      add(p, limb(elbow, hand, 0.1, 0.13, 10));
      add('iron', ball(0.13, 10, 8), M(...hand));
    };
    arm(-1, [-0.78, TOP + 1.05, 0.05], [-0.7, TOP + 0.62, 0.2]);
    arm(1, [0.95, TOP + 1.35, 0.3], [0.98, TOP + 1.85, 0.42]);
    const phone = at(add, M(0.98, TOP + 1.86, 0.5, -0.1, 0, -0.05));
    phone('iron', softBox(0.48, 0.86, 0.08, 0.035, 2));
    phone('cyan', box(0.4, 0.72, 0.02), M(0, 0.07, 0.04));
  },
];

/** The leafy crown of the tree of life, in its own frame. */
const CROWN: ShrubSpot[] = [[0, 2.75, 0, 1.05], [0.72, 2.55, 0.25, 0.72], [-0.7, 2.6, -0.15, 0.76], [0.1, 2.5, 0.68, 0.68], [0, 3.3, 0, 0.72]].map(([x, y, z, s]) => ({ x, y, z, s }));

/** The grand statue: a builder in a hard hat and tool belt holding up a trophy, cast in bronze. */
function grandStatueParts(add: Add) {
  plinth(add, true);
  const b = at(add, M(0, 1.6, 0, 0, 0, 0, 1.3));
  b('bronze', cyl(0.62, 0.7, 0.1, 20));
  const f = at(b, M(0, 0.09, 0));
  figure(f, 'bronze', { elbowL: [-0.78, 1.86, 0.08], handL: [-0.5, 1.56, 0.26], elbowR: [0.86, 2.62, 0.06], handR: [0.78, 3.22, 0.16] });
  // hard hat
  f('gold', turned([[0.36, 3.0], [0.29, 3.03], [0.28, 3.12], [0.22, 3.24], [0.1, 3.31], [0.01, 3.32]], 20), M(0, 0, 0.03));
  f('gold', torus(0.27, 0.03, Math.PI, 6, 16), M(0, 3.05, 0.03, 0, Math.PI / 2));
  // belt with pouches and a hammer, and the lapels of the jacket
  f('bronze', torus(0.33, 0.045, Math.PI * 2, 6, 20), M(0, 1.6, 0, Math.PI / 2, 0, 0, 1, 0.7, 1));
  for (const x of [-0.24, 0.24]) f('bronze', softBox(0.17, 0.2, 0.1, 0.03, 2), M(x, 1.42, 0.24, 0, x * 1.4, 0));
  f('iron', limb([0.4, 1.18, 0.05], [0.4, 1.6, 0.05], 0.022, 0.022, 6));
  f('iron', softBox(0.08, 0.08, 0.24, 0.02), M(0.4, 1.58, 0.05));
  for (const x of [-1, 1]) f('bronze', limb([x * 0.12, 2.5, 0.16], [x * 0.03, 1.72, 0.25], 0.035, 0.025, 6));
  // rolled plans under the left arm
  f('paper', limb([-0.62, 1.74, -0.22], [-0.42, 1.78, 0.5], 0.06, 0.06, 10));
  // the trophy
  const t = at(f, M(0.78, 3.28, 0.16));
  t('gold', cyl(0.13, 0.16, 0.07, 16));
  t('gold', turned([[0.05, 0.07], [0.04, 0.18], [0.09, 0.24], [0.2, 0.36], [0.25, 0.56], [0.27, 0.62]], 18));
  for (const x of [-1, 1]) t('gold', torus(0.1, 0.022, Math.PI, 6, 12), M(x * 0.23, 0.44, 0, 0, 0, x * -Math.PI / 2));
  t('goldGlow', ball(0.17, 14, 10), M(0, 0.68, 0));
}

/** Flags on the banner poles: a few strips of cloth that ripple, fixed at the pole side. */
const FLAG_COLORS = [projects[0].color, projects[2].color, projects[4].color, projects[5].color];

/**
 * A stone monument or statue beside each project pad, a grand statue at the north end of the field, lanterns, low
 * hedges and banner poles. Everything static is merged into one mesh per material, so the whole area costs a couple
 * of dozen draw calls; the coins around the TrustPay shield and the flags are animated.
 */
export function ProjectMonuments() {
  const coins = useRef<THREE.InstancedMesh>(null);
  const flags = useRef<THREE.InstancedMesh>(null);

  const scene = useMemo(() => {
    const pile = new Pile();
    const root = (x: number, z: number, yaw: number) => M(x, 0, z, 0, yaw, 0);
    const shrubs: ShrubSpot[] = [];

    projectMonuments.forEach((m, i) => {
      const add = pile.within(root(m.x, m.z, m.yaw));
      plinth(add);
      monuments[i](add);
    });
    const tree = projectMonuments[3];
    const crown = new THREE.Vector3();
    for (const c of CROWN) {
      crown.set(c.x, c.y, c.z).applyMatrix4(root(tree.x, tree.z, tree.yaw));
      shrubs.push({ ...c, x: crown.x, z: crown.z });
    }
    grandStatueParts(pile.within(root(grandStatue.x, grandStatue.z, grandStatue.yaw)));

    // lanterns and banner poles, in world space
    for (const [x, z] of monumentLanterns) lanternPost(pile.add, x, z);
    for (const [x, z] of bannerPoles) {
      pile.add('trim', cyl(0.2, 0.25, 0.16, 12), M(x, 0, z));
      pile.add('iron', cyl(0.045, 0.065, 4.24, 10), M(x, 0.16, z));
      for (const y of [3.5, 4.2]) pile.add('gold', cyl(0.07, 0.07, 0.05, 10), M(x, y, z));
      pile.add('gold', ball(0.1, 12, 8), M(x, 4.46, z));
    }
    // clipped hedges and urns in an arc behind the grand statue, left out where they would touch a road or the river
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * 0.55 + (i / 8) * Math.PI * 1.1;
      const x = grandStatue.x + Math.sin(a) * 4.6;
      const z = grandStatue.z + Math.cos(a) * 4.6;
      if (roadSegments.some((seg) => distanceToSegment(x, z, seg) < 3.2) || riverDistance(x, z) < 6.5) continue;
      if (i % 2) {
        urn(pile.add, M(x, 0, z, 0, a, 0));
        shrubs.push({ x, y: URN_TOP - 0.14, z, s: 0.42, tint: i % 4 === 1 ? '#FFC3CC' : '#FFFFFF' });
      } else hedge(pile.add, M(x, 0, z, 0, a, 0), 2.0);
    }
    const meshes = pile.meshes();

    // animated bits: coins orbiting the TrustPay shield, and the flags
    const coinGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.07, 18).rotateX(Math.PI / 2);
    const flagGeo = new THREE.PlaneGeometry(1.2, 0.75, 10, 1).translate(0.6, 0, 0);
    const flagMat = shade(new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }), { scatter: 0.6 });
    const uniforms = { uTime: { value: 0 }, uWindStrength: windUniforms.uWindStrength };
    flagMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = 'uniform float uTime;\nuniform float uWindStrength;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float k = position.x / 1.2;
float w = sin(uTime * 3.2 + position.x * 5.0 + instanceMatrix[3].x) * 0.1 * k * (0.6 + 0.4 * uWindStrength);
transformed.z += w;
transformed.y += sin(uTime * 2.1 + position.x * 3.0 + instanceMatrix[3].z) * 0.035 * k;`,
      );
    };
    return { meshes, coinGeo, flagGeo, flagMat, uniforms, coinMat: surface('goldGlow'), shrubs };
  }, []);

  useEffect(
    () => () => {
      scene.coinGeo.dispose();
      scene.flagGeo.dispose();
    },
    [scene],
  );

  // flags: placed once, each one on a pole, with the colour of one project
  useEffect(() => {
    const f = flags.current;
    if (!f) return;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    bannerPoles.forEach(([x, z], i) => {
      f.setMatrixAt(i, m.compose(new THREE.Vector3(x + 0.07, 3.85, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.5), new THREE.Vector3(1, 1, 1)));
      f.setColorAt(i, c.set(FLAG_COLORS[i % FLAG_COLORS.length]));
    });
    f.instanceMatrix.needsUpdate = true;
    if (f.instanceColor) f.instanceColor.needsUpdate = true;
  }, []);

  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(1, 1, 1), e: new THREE.Euler() }), []);
  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    scene.uniforms.uTime.value = now;
    const c = coins.current;
    if (!c) return;
    // the coins circle the shield in a ring that turns slowly, each one spinning on its own axis
    const m5 = projectMonuments[2];
    const cos = Math.cos(m5.yaw);
    const sin = Math.sin(m5.yaw);
    for (let i = 0; i < COINS; i++) {
      const a = now * 0.5 + (i / COINS) * Math.PI * 2;
      const lx = Math.cos(a) * COIN_RING.r;
      const lz = Math.sin(a) * COIN_RING.r;
      tmp.p.set(m5.x + lx * cos + lz * sin, COIN_RING.y + Math.sin(now * 1.6 + i) * 0.08, m5.z - lx * sin + lz * cos);
      tmp.q.setFromEuler(tmp.e.set(0, now * 1.5 + i, 0));
      c.setMatrixAt(i, tmp.m.compose(tmp.p, tmp.q, tmp.s));
    }
    c.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <RigidBody type="fixed" colliders={false} userData={{ material: 'stone' }}>
        {projectMonuments.map((m, i) => (
          <CylinderCollider key={i} args={[0.9, 1.4]} position={[m.x, 0.9, m.z]} />
        ))}
        <CylinderCollider args={[0.8, 2.6]} position={[grandStatue.x, 0.8, grandStatue.z]} />
        {monumentLanterns.map(([x, z], i) => (
          <CylinderCollider key={`l${i}`} args={[1, 0.12]} position={[x, 1, z]} />
        ))}
      </RigidBody>
      <Built meshes={scene.meshes} />
      <Shrubs spots={scene.shrubs} />
      <instancedMesh ref={coins} args={[scene.coinGeo, scene.coinMat, COINS]} frustumCulled={false} />
      <instancedMesh ref={flags} args={[scene.flagGeo, scene.flagMat, bannerPoles.length]} frustumCulled={false} />
      {/* name plates: the project name on its monument, and the builder's name on the grand statue */}
      {projectMonuments.map((m, i) => (
        <group key={i} position={[m.x, 0, m.z]} rotation={[0, m.yaw, 0]}>
          <Text position={[0, 0.7, 1.18]} fontSize={0.19} color={palette.navy} font={DISPLAY_FONT} anchorX="center" anchorY="middle" maxWidth={1.4}>
            {projects[i].name.toUpperCase()}
          </Text>
        </group>
      ))}
      <group position={[grandStatue.x, 0, grandStatue.z]} rotation={[0, grandStatue.yaw, 0]}>
        <Text position={[0, 0.9, 2.22]} fontSize={0.22} color={palette.navy} font={DISPLAY_FONT} anchorX="center" anchorY="middle">THE BUILDER</Text>
        <Text position={[0, 0.66, 2.22]} fontSize={0.13} color={palette.navy} font={DISPLAY_FONT} anchorX="center" anchorY="middle" maxWidth={1.9}>
          {profile.name.toUpperCase()}
        </Text>
      </group>
    </group>
  );
}
