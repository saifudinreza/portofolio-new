import { useMemo } from 'react';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { aboutBuilding, palette } from './layout';
import { certifications, education } from '../data/profile';
import { M, flutedShaft, limb, shapes, softBox, taper, turned } from './geo';
import { Pile } from './surfaces';
import { URN_TOP, at, figure, hedge, lanternPost, urn, windowAt } from './builders';
import { Built, Shrubs, type ShrubSpot } from './Built';
import { BODY_FONT, DISPLAY_FONT } from './common';

const { box, cyl, ball, torus } = shapes;

/** Shapes are laid out in the building's own frame: x across the front, z out of the front door, y up. */
const PODIUM = { hx: 8.7, hz: 5.1, h: 0.9 };
const HALL = { w: 9, d: 7, h: 4.5 };
const WING = { w: 3.8, d: 5.4, h: 3.4, x: 6.4, z: -0.6 };
const COLUMN_Z = 4.4;
const STEP_COUNT = 4;
const STEP_DEPTH = 0.45;
/** Front of the portico (where the pediment's face is) and of each wing. */
const FRONT_Z = COLUMN_Z + 0.95;
const WING_FRONT_Z = WING.z + WING.d / 2;

function pediment() {
  const s = new THREE.Shape();
  s.moveTo(-4.7, 0);
  s.lineTo(4.7, 0);
  s.lineTo(0, 1.6);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 1.7, bevelEnabled: false }).translate(0, 0, -0.85);
}

function buildParts() {
  const pile = new Pile();
  const add = pile.add;
  const shrubs: ShrubSpot[] = [];
  const top = PODIUM.h + HALL.h;

  // podium: coursed stone on a footing, with a projecting paved edge
  add('trim', box(PODIUM.hx * 2 + 0.24, 0.16, PODIUM.hz * 2 + 0.24), M());
  add('stone', box(PODIUM.hx * 2, PODIUM.h - 0.12, PODIUM.hz * 2), M());
  add('trim', softBox(PODIUM.hx * 2 + 0.2, 0.12, PODIUM.hz * 2 + 0.2, 0.03), M(0, PODIUM.h - 0.12, 0));
  for (let j = 0; j < STEP_COUNT; j++) {
    const h = PODIUM.h * (1 - (j + 1) / (STEP_COUNT + 1));
    const z = PODIUM.hz + STEP_DEPTH * (j + 0.5);
    add('stone', box(6.3, h - 0.06, STEP_DEPTH), M(0, 0, z));
    add('trim', softBox(6.4, 0.07, STEP_DEPTH + 0.05, 0.02), M(0, h - 0.07, z + 0.02));
  }
  // cheek walls beside the steps, each ending in an urn
  for (const x of [-3.42, 3.42]) {
    add('stone', box(0.42, PODIUM.h - 0.1, 1.5), M(x, 0, PODIUM.hz + 0.75));
    add('trim', softBox(0.52, 0.1, 1.6, 0.03), M(x, PODIUM.h - 0.1, PODIUM.hz + 0.77));
    urn(add, M(x, PODIUM.h, PODIUM.hz + 1.15));
    shrubs.push({ x, y: PODIUM.h + URN_TOP - 0.12, z: PODIUM.hz + 1.15, s: 0.36, tint: '#FFC3CC' });
  }

  /** A block of building: plastered walls on a stone base, dressed corners and a two-step cornice. */
  const block = (x: number, z: number, w: number, d: number, h: number) => {
    add('wall', box(w, h, d), M(x, PODIUM.h, z));
    add('stone', box(w + 0.14, 0.5, d + 0.14), M(x, PODIUM.h, z));
    add('trim', softBox(w + 0.22, 0.08, d + 0.22, 0.02), M(x, PODIUM.h + 0.5, z));
    const n = Math.floor((h - 0.75) / 0.34);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < n; i++) {
      const [a, b] = i % 2 ? [0.52, 0.32] : [0.32, 0.52];
      add('trim', box(a, 0.3, b), M(x + sx * (w / 2 - a / 2 + 0.05), PODIUM.h + 0.62 + i * 0.34, z + sz * (d / 2 - b / 2 + 0.05)));
    }
    add('trim', box(w + 0.24, 0.12, d + 0.24), M(x, PODIUM.h + h - 0.12, z));
    add('trim', softBox(w + 0.5, 0.16, d + 0.5, 0.04), M(x, PODIUM.h + h, z));
  };

  // main hall, and the dome on its windowed drum
  block(0, 0, HALL.w, HALL.d, HALL.h);
  add('sheetRoof', box(HALL.w, 0.06, HALL.d), M(0, top + 0.15, 0));
  add('trim', cyl(2.6, 2.7, 0.22, 36), M(0, top + 0.18, 0));
  add('wall', cyl(2.3, 2.3, 0.8, 36), M(0, top + 0.4, 0));
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2;
    windowAt(add, M(Math.sin(a) * 2.3, top + 0.55, Math.cos(a) * 2.3, 0, a, 0, 0.62), 0.42, 0.5, { arched: true });
    const b = (i / 12) * Math.PI * 2;
    add('trim', box(0.18, 0.8, 0.12), M(Math.sin(b) * 2.32, top + 0.4, Math.cos(b) * 2.32, 0, b, 0));
  }
  add('trim', cyl(2.55, 2.4, 0.16, 36), M(0, top + 1.18, 0));
  const D = top + 1.3;
  add('slate', new THREE.SphereGeometry(2.3, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2), M(0, D, 0));
  for (let i = 0; i < 6; i++) add('gold', torus(2.31, 0.035, Math.PI, 5, 28), M(0, D, 0, 0, (i * Math.PI) / 6, 0));
  add('trim', cyl(0.55, 0.66, 0.16, 18), M(0, D + 2.2, 0));
  add('glow', cyl(0.27, 0.27, 0.72, 12), M(0, D + 2.36, 0));
  for (let i = 0; i < 8; i++) add('trim', cyl(0.05, 0.05, 0.72, 8), M(Math.sin((i / 8) * Math.PI * 2) * 0.42, D + 2.36, Math.cos((i / 8) * Math.PI * 2) * 0.42));
  add('trim', cyl(0.56, 0.5, 0.1, 18), M(0, D + 3.08, 0));
  add('gold', turned([[0.5, 0], [0.42, 0.16], [0.22, 0.32], [0.08, 0.44], [0.05, 0.7], [0.01, 0.85]], 18), M(0, D + 3.18, 0));
  add('gold', ball(0.1, 10, 8), M(0, D + 3.82, 0));

  // portico: six fluted columns, the entablature with its row of dentils, and the pediment
  for (let i = 0; i < 6; i++) {
    const c = at(add, M(-3.9 + i * 1.56, PODIUM.h, COLUMN_Z));
    c('trim', softBox(0.92, 0.12, 0.92, 0.02));
    c('trim', torus(0.36, 0.075, Math.PI * 2, 8, 24), M(0, 0.18, 0, Math.PI / 2));
    c('trim', torus(0.33, 0.045, Math.PI * 2, 6, 24), M(0, 0.28, 0, Math.PI / 2));
    c('trim', flutedShaft(0.27, 0.33, HALL.h - 0.7), M(0, 0.3, 0));
    c('trim', torus(0.28, 0.035, Math.PI * 2, 6, 24), M(0, HALL.h - 0.42, 0, Math.PI / 2));
    c('trim', cyl(0.44, 0.29, 0.22, 24), M(0, HALL.h - 0.4, 0));
    for (const s of [-1, 1]) for (const f of [-1, 1]) c('trim', new THREE.CylinderGeometry(0.12, 0.12, 0.16, 12).rotateX(Math.PI / 2), M(s * 0.36, HALL.h - 0.28, f * 0.3));
    c('trim', softBox(0.96, 0.16, 0.86, 0.02), M(0, HALL.h - 0.18, 0));
  }
  add('trim', box(9.4, 0.22, 1.6), M(0, top, COLUMN_Z));
  add('wall', box(9.3, 0.2, 1.5), M(0, top + 0.2, COLUMN_Z));
  for (let i = 0; i < 32; i++) add('trim', box(0.15, 0.12, 0.12), M(-4.5 + i * 0.29, top + 0.28, COLUMN_Z + 0.8));
  add('trim', softBox(9.9, 0.12, 2.1, 0.03), M(0, top + 0.4, COLUMN_Z));
  add('wall', pediment(), M(0, top + 0.5, COLUMN_Z));
  const slope = Math.atan2(1.6, 4.7);
  for (const s of [-1, 1]) {
    add('trim', softBox(5.35, 0.17, 2.1, 0.03), M(s * 2.45, top + 0.5 + 0.83 - 0.03, COLUMN_Z, 0, 0, -s * slope));
    add('roof', box(5.3, 0.07, 1.95), M(s * 2.47, top + 0.5 + 1.0 - 0.03, COLUMN_Z - 0.05, 0, 0, -s * slope));
    add('gold', turned([[0.12, 0], [0.16, 0.1], [0.1, 0.22], [0.13, 0.34], [0.01, 0.5]], 12), M(s * 4.75, top + 0.62, COLUMN_Z + 0.85));
  }
  add('gold', torus(0.2, 0.04, Math.PI * 2, 6, 20), M(0, top + 0.5 + 1.13, FRONT_Z - 0.08));
  add('gold', ball(0.09, 10, 8), M(0, top + 0.5 + 1.13, FRONT_Z - 0.08));
  add('gold', turned([[0.16, 0], [0.2, 0.12], [0.12, 0.3], [0.16, 0.42], [0.01, 0.7]], 12), M(0, top + 2.2, COLUMN_Z + 0.85));

  // the doorway: a stone surround, a fanlight and two panelled leaves
  const door = at(add, M(0, PODIUM.h, HALL.d / 2));
  door('trim', box(2.1, 2.62, 0.16), M(0, 0, 0.04));
  door('darkWood', box(1.6, 2.4, 0.1), M(0, 0, 0.1));
  for (const s of [-1, 1]) {
    for (const [y, h] of [[0.18, 0.5], [0.82, 0.72], [1.68, 0.56]]) door('wood', softBox(0.56, h, 0.07, 0.03), M(s * 0.39, y, 0.14));
    door('gold', cyl(0.025, 0.025, 0.34, 8), M(s * 0.07, 1.0, 0.21));
  }
  door('trim', softBox(2.4, 0.14, 0.34, 0.03), M(0, 2.6, 0.1));
  door('glass', new THREE.CylinderGeometry(0.8, 0.8, 0.06, 20, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), M(0, 2.76, 0.06));
  door('trim', torus(0.87, 0.075, Math.PI, 6, 20), M(0, 2.76, 0.1));
  for (let i = 1; i < 5; i++) door('darkWood', box(0.04, 0.8, 0.05), M(0, 2.76, 0.08, 0, 0, Math.PI / 2 - (i * Math.PI) / 5));

  // windows (they glow at night)
  for (const x of [-2.9, 2.9]) windowAt(add, M(x, PODIUM.h + 1.1, HALL.d / 2 + 0.02), 0.9, 1.7, { arched: true });
  for (const side of [-1, 1]) {
    for (const dz of [-1.4, 1.0]) windowAt(add, M(side * (WING.x + WING.w / 2 + 0.02), PODIUM.h + 1.05, WING.z + dz, 0, (side * Math.PI) / 2, 0), 0.8, 1.15, { arched: true });
    windowAt(add, M(side * (HALL.w / 2 + 0.02), PODIUM.h + 1.5, 2.8, 0, (side * Math.PI) / 2, 0), 0.7, 1.5, { arched: true });
    for (const dx of [-1, 1]) windowAt(add, M(side * WING.x + dx, PODIUM.h + 1.1, WING.z - WING.d / 2 - 0.02, 0, Math.PI, 0), 0.8, 1.2);
  }

  // wings: the left one for education, the right one for certificates, under hipped tile roofs
  for (const side of [-1, 1]) {
    const x = side * WING.x;
    block(x, WING.z, WING.w, WING.d, WING.h);
    const y = PODIUM.h + WING.h + 0.16;
    add('roof', taper(WING.w + 0.5, WING.d + 0.5, 1.35, 0.02, 1.5), M(x, y, WING.z));
    add('roof', limb([x, y + 1.36, WING.z - 0.75], [x, y + 1.36, WING.z + 0.75], 0.08, 0.08, 8));
    for (const a of [-1, 1]) for (const b of [-1, 1]) add('roof', limb([x, y + 1.35, WING.z + b * 0.75], [x + a * (WING.w / 2 + 0.24), y + 0.02, WING.z + b * (WING.d / 2 + 0.24)], 0.07, 0.07, 8));
    for (const b of [-1, 1]) add('gold', ball(0.11, 10, 8), M(x, y + 1.46, WING.z + b * 0.75));
  }
  // frames for the three certificates on the right wing, and the plaque on the left one
  for (const dx of [-1.2, 0, 1.2]) {
    add('gold', softBox(1.08, 0.82, 0.05, 0.02), M(WING.x + dx, PODIUM.h + 1.4, WING_FRONT_Z + 0.02));
    add('paper', box(0.96, 0.7, 0.05), M(WING.x + dx, PODIUM.h + 1.46, WING_FRONT_Z + 0.035));
    add('iron', limb([WING.x + dx, PODIUM.h + 2.42, WING_FRONT_Z], [WING.x + dx, PODIUM.h + 2.42, WING_FRONT_Z + 0.24], 0.02, 0.02, 6));
    add('glow', taper(0.4, 0.07, 0.05, 0.3, 0.07), M(WING.x + dx, PODIUM.h + 2.36, WING_FRONT_Z + 0.26));
  }
  add('gold', softBox(2.76, 0.86, 0.06, 0.02), M(-WING.x, PODIUM.h + 1.67, WING_FRONT_Z + 0.02));
  add('#33507F', box(2.6, 0.7, 0.06), M(-WING.x, PODIUM.h + 1.75, WING_FRONT_Z + 0.035));

  // statues on each side of the steps: a graduate and an open book, on moulded pedestals
  for (const side of [-1, 1]) {
    add('trim', box(1.0, 0.12, 1.0), M(side * 4.7, 0, 6.5));
    add('stone', box(0.82, 0.7, 0.82), M(side * 4.7, 0.12, 6.5));
    add('trim', softBox(0.98, 0.1, 0.98, 0.03), M(side * 4.7, 0.82, 6.5));
  }
  const grad = at(add, M(-4.7, 0.92, 6.5, 0, 0, 0, 0.66));
  grad('bronze', turned([[0.52, 0], [0.5, 0.06], [0.42, 0.7], [0.36, 1.4], [0.38, 1.5]], 20), M(0, 0, 0, 0, 0, 0, 1, 1, 0.8));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    grad('bronze', limb([Math.sin(a) * 0.5, 0.02, Math.cos(a) * 0.4], [Math.sin(a) * 0.35, 1.45, Math.cos(a) * 0.27], 0.055, 0.02, 6));
  }
  figure(grad, 'bronze', { elbowL: [-0.62, 1.85, 0.1], handL: [-0.36, 1.72, 0.42], elbowR: [0.72, 2.4, 0.12], handR: [0.74, 2.95, 0.2] }, { legs: false });
  grad('bronze', cyl(0.25, 0.25, 0.14, 16), M(0, 3.06, 0.02));
  grad('bronze', softBox(0.76, 0.05, 0.76, 0.02), M(0, 3.18, 0.02, 0, 0.6, 0));
  grad('gold', limb([0, 3.24, 0.02], [0.4, 3.21, 0.14], 0.014, 0.014, 5));
  grad('gold', limb([0.4, 3.21, 0.14], [0.42, 2.9, 0.15], 0.018, 0.035, 6));
  grad('paper', limb([0.5, 3.02, 0.2], [0.98, 3.08, 0.2], 0.065, 0.065, 12));
  grad('#C4553F', torus(0.07, 0.018, Math.PI * 2, 5, 12), M(0.74, 3.05, 0.2, 0, Math.PI / 2));
  // the book: leather covers, blocks of pages and a ribbon
  const book = at(add, M(4.7, 1.12, 6.5, 0.42));
  for (const s of [-1, 1]) {
    book('#2F7F78', softBox(0.66, 0.05, 0.86, 0.02), M(s * 0.32, 0, 0, 0, 0, s * 0.14));
    for (let i = 0; i < 3; i++) book('paper', softBox(0.58 - i * 0.03, 0.045, 0.78, 0.015), M(s * (0.3 - i * 0.012), 0.05 + i * 0.04, 0, 0, 0, s * (0.16 + i * 0.05)));
    for (let i = 0; i < 5; i++) book('iron', box(i === 4 ? 0.24 : 0.4, 0.012, 0.025), M(s * 0.3, 0.19, -0.26 + i * 0.13, 0, 0, s * 0.26));
  }
  book('#C4553F', box(0.06, 0.02, 0.95), M(0.02, 0.18, 0.04));
  add('bronze', taper(0.5, 0.5, 0.28, 0.24, 0.24), M(4.7, 0.9, 6.45));

  // lanterns and hedges at the foot of the steps, and a flag pole
  for (const x of [-3.6, 3.6]) lanternPost(add, x, 7.4);
  for (const [x, z, ry] of [[-7.2, 6.1, 0], [7.2, 6.1, 0], [-6.4, 7.4, 0.25], [6.4, 7.4, -0.25]] as const) hedge(add, M(x, 0, z, 0, ry, 0), 2.2);
  for (const x of [-8.4, -5.9, 5.9]) shrubs.push({ x, y: 0, z: 5.7, s: 0.42 });
  add('trim', cyl(0.24, 0.3, 0.2, 14), M(8.0, 0, 7.6));
  add('iron', cyl(0.04, 0.07, 5.2, 10), M(8.0, 0.2, 7.6));
  add('gold', ball(0.11, 12, 8), M(8.0, 5.48, 7.6));
  const flag = new THREE.PlaneGeometry(1.4, 0.85, 14, 3).translate(0.72, 0, 0);
  const fp = flag.getAttribute('position');
  for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin(fp.getX(i) * 5.2 + fp.getY(i)) * 0.09 * fp.getX(i));
  flag.computeVertexNormals();
  add('cloth#3FA89A', flag, M(8.05, 4.85, 7.6));

  return { meshes: pile.meshes(), shrubs };
}

/**
 * The About Me monument: a small domed academy on a podium with a portico of fluted columns, two wings (education
 * and certificates), a statue of a graduate and an open book beside the steps, lanterns, hedges and a flag. It faces the
 * About road; the About pad is the courtyard in front of the steps. Everything is merged into one mesh per surface.
 */
export function AboutMonument() {
  const scene = useMemo(() => buildParts(), []);

  const certs = [
    { title: 'BOOTCAMP · 97.26 (A+)', dx: -1.2, line: certifications[0]?.issuer ?? '' },
    { title: 'AWS CLOUD & GENAI', dx: 0, line: certifications[1]?.issuer ?? '' },
    { title: 'PYTHON FUNDAMENTALS', dx: 1.2, line: certifications[2]?.issuer ?? '' },
  ];
  return (
    <group position={[aboutBuilding.x, 0, aboutBuilding.z]} rotation={[0, aboutBuilding.yaw, 0]}>
      <RigidBody type="fixed" colliders={false} userData={{ material: 'stone' }}>
        <CuboidCollider args={[PODIUM.hx, PODIUM.h / 2, PODIUM.hz]} position={[0, PODIUM.h / 2, 0]} />
        <CuboidCollider args={[HALL.w / 2, 2.6, HALL.d / 2]} position={[0, PODIUM.h + 2.6, 0]} />
        {[-1, 1].map((side) => (
          <CuboidCollider key={side} args={[WING.w / 2, WING.h / 2, WING.d / 2]} position={[side * WING.x, PODIUM.h + WING.h / 2, WING.z]} />
        ))}
        <CuboidCollider args={[3.2, PODIUM.h / 2, (STEP_COUNT * STEP_DEPTH) / 2]} position={[0, PODIUM.h / 2, PODIUM.hz + (STEP_COUNT * STEP_DEPTH) / 2]} />
        {[-1, 1].map((side) => (
          <CuboidCollider key={`c${side}`} args={[0.24, 0.8, 0.8]} position={[side * 3.42, 0.8, PODIUM.hz + 0.77]} />
        ))}
        {[-1, 1].map((side) => (
          <CuboidCollider key={`s${side}`} args={[0.45, 1.2, 0.45]} position={[side * 4.7, 1.2, 6.5]} />
        ))}
        {[-3.6, 3.6].map((x) => (
          <CuboidCollider key={x} args={[0.1, 1, 0.1]} position={[x, 1, 7.4]} />
        ))}
      </RigidBody>
      <Built meshes={scene.meshes} />
      <Shrubs spots={scene.shrubs} />
      {/* the name on the pediment, the education sign and the three certificates */}
      <Text position={[0, PODIUM.h + HALL.h + 0.5 + 0.5, FRONT_Z - 0.08]} fontSize={0.5} color="#8A5A2E" font={DISPLAY_FONT} anchorX="center" anchorY="middle">ABOUT ME</Text>
      <Text position={[-WING.x, PODIUM.h + 2.2, WING_FRONT_Z + 0.07]} fontSize={0.26} color={palette.cream} font={DISPLAY_FONT} anchorX="center" anchorY="middle">EDUCATION</Text>
      <Text position={[-WING.x, PODIUM.h + 1.95, WING_FRONT_Z + 0.07]} fontSize={0.12} color={palette.cream} font={BODY_FONT} anchorX="center" anchorY="middle" maxWidth={2.4} textAlign="center">
        {(education[0]?.place ?? '').toUpperCase()}
      </Text>
      {certs.map((c) => (
        <group key={c.title} position={[WING.x + c.dx, PODIUM.h + 1.81, WING_FRONT_Z + 0.07]}>
          <Text fontSize={0.1} color={palette.navy} font={DISPLAY_FONT} anchorX="center" anchorY="middle" maxWidth={0.85} textAlign="center" position={[0, 0.08, 0]}>{c.title}</Text>
          <Text fontSize={0.07} color={palette.woodDark} font={BODY_FONT} anchorX="center" anchorY="middle" maxWidth={0.85} textAlign="center" position={[0, -0.2, 0]}>{c.line}</Text>
        </group>
      ))}
    </group>
  );
}
