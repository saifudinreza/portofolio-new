import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CoefficientCombineRule, RigidBody, RoundCuboidCollider, useBeforePhysicsStep, useRapier, type CollisionEnterPayload, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { input, readDriveInput, useStore } from '../store';
import { inRiver, nearestZone, pondDistance, zones, type ZoneId } from './layout';
import { AIRTIME_GOAL, DRIFT_GOAL, SPEED_GOAL, addHonk, addJump, tickPlayTime, unlock, visitZone } from '../game/achievements';
import { cancelLap } from '../game/circuit';
import { openPrimaryLink } from '../ui/primaryLink';
import { impact, updateAmbience, updateCarAudio, updateListener, whoosh, type SurfaceMaterial } from '../ui/sound';
import { emitImpact } from './impactQueue';
import { CarModel } from './CarModel';
import { carState } from './carState';
import { actors, type Actor } from './actors';
import { reducedMotion, vibrate } from '../ui/device';

// Arcade driving tuning. Units: metres, seconds.
const MAX_SPEED = 13;
const BOOST_SPEED = 19;
const REVERSE_SPEED = 6;
const ACCEL = 24;
const TURN_RATE = 2.5;
const GRIP = 10;
// Drift: hold the brake (B / Ctrl / gamepad B / touch Drift) while steering above DRIFT_MIN_SPEED. Sideways grip drops,
// the car turns harder and slides, but the slide is capped so it never spins out. Letting go brings the grip back in ~0.5 s.
const DRIFT_MIN_SPEED = 6;
const DRIFT_GRIP = 1.8;
const DRIFT_TURN_BOOST = 0.15; // extra turn rate at full drift
const DRIFT_LIGHT_DRAG = 0.8; // the handbrake drag while drifting (a plain brake uses 6)
const SLIP_LIMIT_RATIO = 0.55; // sideways speed never exceeds this share of the forward speed (about 33 degrees)
const STEER_FALLOFF = 0.35; // share of the steering lost at the top speed
const BASE_FOV = 38;
const FOV_EXTRA = 4; // the view widens by this much at full boost speed
const CAMERA_MIN_DIST = 6; // the camera is never pulled closer to the car than this by a wall
const RIDE_HEIGHT = 0.4; // distance from body centre to the bottom of the wheels
const GROUND_PROBE = 0.1; // radius of the ball that feels for the ground
const NO_ROTATION = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 };
const ROLLING_RESISTANCE = 2; // constant deceleration when coasting, m/s²
const PARK_SPEED = 0.3; // below this with no throttle the parking brake holds the car
const JUMP_SPEED = 7.5; // upward speed of a jump; with gravity 25 that is about 1.1 m high
const INTRO_SECONDS = 2; // how long the camera takes to drop from the island view to the car
const INTRO_EXTRA_ZOOM = 0.4; // the intro starts 1.4x further out than the normal follow distance
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const ZONE_VISIT_RADIUS = 6; // metres from an area's spawn point that count as having visited it
const ZONE_IDS = Object.keys(zones) as ZoneId[];
const CAR_GRASS_RADIUS = 1.8;
const WATER_SPEED = 0.45; // top speed multiplier while wading through the pond or the river
const WATER_DRAG = 1.5;
// Collisions: closing speed along the contact normal (m/s) below which nothing is heard, the speed that
// counts as a full-strength crash, and how long the same collider stays quiet after making a sound.
const IMPACT_MIN = 1.2;
const IMPACT_FULL = 12;
const IMPACT_COOLDOWN = 0.35;
const VEL_HISTORY = 6; // physics steps (~0.1 s at 60 Hz)

const CAMERA_OFFSET = new THREE.Vector3(4, 14, 14);
let zoom = 1;
// Dragging the mouse swings the camera around the car; it eases back to the default angle after a pause.
const UP = new THREE.Vector3(0, 1, 0);
const ORBIT_SPEED = 0.005; // radians per pixel dragged
const ORBIT_RETURN_MS = 3000;
let orbit = 0;
let lastDragAt = 0;
let dragging = false;
const tmpOffset = new THREE.Vector3();
const tmpCam = new THREE.Vector3();

const tmpQuat = new THREE.Quaternion();
const tmpForward = new THREE.Vector3();
const tmpUp = new THREE.Vector3();

const yawFromQuat = (q: { y: number; w: number }) => 2 * Math.atan2(q.y, q.w);

export function Car() {
  const body = useRef<RapierRigidBody>(null);
  const chassis = useRef<THREE.Group>(null);
  const wheels = useRef<(THREE.Group | null)[]>([]);
  const frontPivots = useRef<(THREE.Group | null)[]>([]);
  const lookAt = useRef(new THREE.Vector3());
  const tilt = useRef({ pitch: 0, roll: 0 });
  const parked = useRef(false);
  // Jump fires on the press, not while held. Starts true so the Space that closed the loader doesn't jump.
  const jumpHeld = useRef(true);
  const hornHeld = useRef(false);
  // the camera's start-of-intro pose, filled in on the first driving frame
  const introRef = useRef<{ done: boolean; from: THREE.Vector3 | null; look: THREE.Vector3 | null; t0: number }>({ done: false, from: null, look: null, t0: 0 });
  const airTime = useRef(0);
  const drift = useRef(0); // 0..1, how far into a drift the car is
  const driftTime = useRef(0);
  const actor = useRef<Actor>({ x: 0, z: 0, radius: 0 });
  const { rapier, world } = useRapier();
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const viewport = useThree((s) => s.size);
  // Portrait phones see less of the world sideways, so pull the camera back.
  const aspectZoom = viewport.width / viewport.height < 0.8 ? 1.6 : 1;
  const teleport = useStore((s) => s.teleport);
  const started = useStore((s) => s.started);
  const still = useMemo(() => reducedMotion(), []);
  // Velocity before each of the last few physics steps. Collision events are only handed over once per
  // render frame, which can hold several steps on a slow device, so the impact is judged against the
  // fastest recent approach rather than just the latest (already stopped) velocity.
  const velHistory = useRef<{ x: number; y: number; z: number }[]>([]);
  useBeforePhysicsStep(() => {
    const rb = body.current;
    if (!rb) return;
    const v = rb.linvel();
    const h = velHistory.current;
    h.push({ x: v.x, y: v.y, z: v.z });
    if (h.length > VEL_HISTORY) h.shift();
  });
  const lastImpact = useRef(new Map<number, number>());
  const shake = useRef(0);

  const onCollision = (e: CollisionEnterPayload) => {
    const material = ((e.other.rigidBody?.userData as { material?: SurfaceMaterial } | undefined)?.material) ?? 'heavy';
    // Only the part of the velocity going into the surface counts, so driving up the ramp or
    // scraping along a wall is silent while hitting it head-on is loud.
    const n = e.manifold.normal();
    let closing = 0;
    for (const v of velHistory.current) closing = Math.max(closing, Math.abs(v.x * n.x + v.y * n.y + v.z * n.z));
    if (closing < IMPACT_MIN) return;
    const now = performance.now() / 1000;
    const key = e.other.collider.handle;
    if (now - (lastImpact.current.get(key) ?? -Infinity) < IMPACT_COOLDOWN) return;
    lastImpact.current.set(key, now);

    const strength = THREE.MathUtils.clamp((closing - IMPACT_MIN) / (IMPACT_FULL - IMPACT_MIN), 0, 1);
    const p = e.manifold.numSolverContacts() > 0 ? e.manifold.solverContactPoint(0) : e.other.collider.translation();
    impact(material, strength, p);
    emitImpact(p, material, strength);
    // landings shouldn't rattle the camera (or the phone), crashes into things should
    if (material !== 'ground' && strength > 0.35) shake.current = Math.max(shake.current, strength);
    if (material !== 'ground' && strength > 0.2) vibrate(Math.round(15 + strength * 45));
  };

  const place = (x: number, z: number, yaw: number) => {
    const rb = body.current;
    if (!rb) return;
    tmpQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    rb.setTranslation({ x, y: 1.5, z }, true);
    rb.setRotation(tmpQuat, true);
    rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
    rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
  };

  useEffect(() => {
    if (!teleport) return;
    const z = zones[teleport.zone];
    cancelLap();
    place(z.spawn[0], z.spawn[1], z.yaw);
  }, [teleport]);

  useEffect(() => {
    const a = actor.current;
    actors.add(a);
    return () => void actors.delete(a);
  }, []);

  // Scroll to zoom the camera in and out.
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      // scrolling a panel must not zoom the world behind it
      const st = useStore.getState();
      if (st.menuOpen || st.mapOpen) return;
      zoom = THREE.MathUtils.clamp(zoom + e.deltaY * 0.0008, 0.55, 1.6);
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => window.removeEventListener('wheel', onWheel);
  }, []);

  // Drag with the left mouse button on the canvas to orbit the camera. Only the canvas listens, so clicking
  // the HUD never turns the view, and touch is left alone (it has the joystick). Steering stays relative to the car.
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      dragging = true;
      lastDragAt = performance.now();
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      orbit += e.movementX * ORBIT_SPEED;
      lastDragAt = performance.now();
    };
    const up = () => {
      dragging = false;
      lastDragAt = performance.now();
      canvas.style.cursor = '';
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      dragging = false;
      canvas.style.cursor = '';
    };
  }, [canvas]);

  useFrame(({ clock }, rawDt) => {
    const rb = body.current;
    if (!rb) return;
    const dt = Math.min(rawDt, 1 / 30);
    const pos = rb.translation();
    const vel = rb.linvel();
    const yaw = yawFromQuat(rb.rotation());
    carState.x = pos.x;
    carState.z = pos.z;
    carState.yaw = yaw;
    carState.fps = THREE.MathUtils.lerp(carState.fps, 1 / Math.max(rawDt, 1e-3), 0.05);
    const fwd = { x: Math.sin(yaw), z: Math.cos(yaw) };
    const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };
    const fwdSpeed = vel.x * fwd.x + vel.z * fwd.z;
    const latSpeed = vel.x * right.x + vel.z * right.z;
    const mass = rb.mass();

    // Ground check: a small ball dropped straight down. A ray slips through the seams between the 1 m cells of the
    // ground's heightfield, and most teleport spots sit exactly on one: the car then counted as airborne for good.
    const reach = RIDE_HEIGHT + 0.35 - GROUND_PROBE;
    const hit = world.castShape(pos, NO_ROTATION, DOWN, new rapier.Ball(GROUND_PROBE), 0, reach, true, undefined, undefined, undefined, rb);
    const grounded = !!hit;
    carState.grounded = grounded;
    carState.speed = fwdSpeed;
    carState.mass = mass;
    carState.y = pos.y;
    actor.current.x = pos.x;
    actor.current.z = pos.z;
    actor.current.radius = grounded ? CAR_GRASS_RADIUS : 0;

    // Falling off the island or asking for help both land on the closest area's spawn, not always on Home.
    if (pos.y < -10 || input.respawnNearestRequested) {
      if (pos.y < -10) unlock('abyss');
      cancelLap(); // a respawn mid-lap would be a shortcut
      input.respawnNearestRequested = false;
      const zn = nearestZone(pos.x, pos.z);
      place(zn.spawn[0], zn.spawn[1], zn.yaw);
      return;
    }

    // A gamepad keeps reporting while the menu or the map is open, so the car ignores all input then.
    const ui = useStore.getState();
    const drive = started && !ui.menuOpen && !ui.mapOpen ? readDriveInput() : { throttle: 0, steer: 0, brake: false, jump: false, boost: false, horn: false };
    if (input.openLinkRequested) {
      input.openLinkRequested = false;
      openPrimaryLink();
    }
    if (!started) jumpHeld.current = true;
    let jumped = false;
    if (drive.jump && !jumpHeld.current && grounded) {
      // Free the parking brake first, then set the vertical speed directly: an impulse would depend on the mass.
      if (parked.current) {
        parked.current = carState.parked = false;
        rb.setEnabledTranslations(true, true, true, true);
      }
      rb.setLinvel({ x: vel.x, y: JUMP_SPEED, z: vel.z }, true);
      carState.jumps++;
      addJump();
      jumped = true;
    }
    jumpHeld.current = drive.jump;
    if (started) {
      // achievements: cheap checks, each one a no-op once unlocked
      tickPlayTime(dt);
      airTime.current = grounded ? 0 : airTime.current + dt;
      if (airTime.current > AIRTIME_GOAL) unlock('airtime');
      if (fwdSpeed > SPEED_GOAL) unlock('speed');
      driftTime.current = carState.drifting ? driftTime.current + dt : 0;
      if (driftTime.current > DRIFT_GOAL) unlock('drift');
      if (drive.horn && !hornHeld.current) addHonk();
      hornHeld.current = drive.horn;
      for (const id of ZONE_IDS) if (Math.hypot(pos.x - zones[id].spawn[0], pos.z - zones[id].spawn[1]) < ZONE_VISIT_RADIUS) visitZone(id);
    }
    carState.throttle = drive.throttle;
    carState.brake = drive.brake;
    carState.boost = drive.boost && drive.throttle > 0;
    carState.latSpeed = latSpeed;
    carState.vy = vel.y;

    // Parking brake: with no throttle and almost no speed on the ground, pin the car in x/z so it
    // cannot creep down the ramp or keep sliding after a bump. Any throttle or leaving the ground frees it.
    // (not on the frame of a jump: the park branch below would write the old vertical speed back)
    const shouldPark = !jumped && grounded && drive.throttle === 0 && Math.hypot(vel.x, vel.z) < PARK_SPEED;
    if (shouldPark !== parked.current) {
      parked.current = carState.parked = shouldPark;
      rb.setEnabledTranslations(!shouldPark, true, !shouldPark, true);
      if (shouldPark) rb.setLinvel({ x: 0, y: vel.y, z: 0 }, true);
    }

    const wantsDrift = grounded && drive.brake && Math.abs(drive.steer) > 0.25 && fwdSpeed > DRIFT_MIN_SPEED;
    drift.current += ((wantsDrift ? 1 : 0) - drift.current) * (1 - Math.exp(-(wantsDrift ? 10 : 5) * dt));
    carState.drifting = drift.current > 0.5;

    if (grounded) {
      const inWater = inRiver(pos.x, pos.z);
      if (inWater) unlock('wet');
      const wet = pondDistance(pos.x, pos.z) < 1 || inWater;
      const top = (drive.boost ? BOOST_SPEED : MAX_SPEED) * (wet ? WATER_SPEED : 1);
      let push = 0;
      if (drive.throttle > 0 && fwdSpeed < top) push = drive.throttle * ACCEL * (drive.boost ? 1.35 : 1);
      if (drive.throttle < 0 && fwdSpeed > -REVERSE_SPEED) push = drive.throttle * ACCEL * (fwdSpeed > 0.5 ? 1.6 : 0.8);
      // Rolling resistance when coasting (proportional + a constant part so the car actually
      // comes to rest instead of decaying forever), strong damping when braking.
      let drag = 0;
      if (drive.throttle === 0) drag = fwdSpeed * 2.2 + Math.sign(fwdSpeed) * ROLLING_RESISTANCE;
      if (drive.brake) drag = fwdSpeed * THREE.MathUtils.lerp(6, DRIFT_LIGHT_DRAG, drift.current) + Math.sign(fwdSpeed) * ROLLING_RESISTANCE;
      if (wet) drag += fwdSpeed * WATER_DRAG;
      const along = (push - drag) * mass * dt;
      // Kill sideways sliding so the car carves instead of drifting on ice.
      const gripNow = THREE.MathUtils.lerp(GRIP, DRIFT_GRIP, drift.current);
      let grip = -latSpeed * Math.min(1, gripNow * dt) * mass;
      // however hard the drift, the slide stays within a controllable angle
      const slipLimit = Math.max(3, Math.abs(fwdSpeed) * SLIP_LIMIT_RATIO);
      const over = Math.abs(latSpeed) - slipLimit;
      if (over > 0) grip -= Math.sign(latSpeed) * over * 0.6 * mass;
      if (!parked.current) rb.applyImpulse({ x: fwd.x * along + right.x * grip, y: 0, z: fwd.z * along + right.z * grip }, true);

      // Also settles any leftover spin from a bump while parked (turnFactor is 0 at rest).
      const turnFactor = THREE.MathUtils.clamp(fwdSpeed / 3, -1, 1);
      const angY = rb.angvel().y;
      // less steering at high speed (so boost stays controllable), more while drifting
      const speedScale = 1 - STEER_FALLOFF * THREE.MathUtils.clamp((Math.abs(fwdSpeed) - 9) / 10, 0, 1);
      const targetAng = drive.steer * TURN_RATE * turnFactor * speedScale * (1 + DRIFT_TURN_BOOST * drift.current);
      rb.setAngvel({ x: 0, y: THREE.MathUtils.lerp(angY, targetAng, Math.min(1, 12 * dt)), z: 0 }, true);
    }

    // Visuals: wheel spin, steering, body lean.
    const spin = (fwdSpeed * dt) / 0.28;
    wheels.current.forEach((w) => w && (w.rotation.x += spin));
    frontPivots.current.forEach((p) => p && (p.rotation.y = THREE.MathUtils.lerp(p.rotation.y, drive.steer * 0.45, 0.2)));
    const t = tilt.current;
    // the jeep's tall body squats under throttle, dives when braking and leans out of corners
    t.pitch = THREE.MathUtils.lerp(t.pitch, grounded ? -drive.throttle * 0.06 + (drive.brake ? 0.08 : 0) : 0, 0.1);
    t.roll = THREE.MathUtils.lerp(t.roll, grounded ? drive.steer * THREE.MathUtils.clamp(fwdSpeed / MAX_SPEED, -1, 1) * 0.13 : 0, 0.1);
    if (chassis.current) {
      chassis.current.rotation.x = t.pitch;
      chassis.current.rotation.z = t.roll;
    }

    if (!started) {
      // Behind the loader: a slow cinematic orbit around the island (a fixed view with reduced motion).
      // Once driving starts, the follow camera below lerps smoothly from wherever this left it.
      const a = still ? 0.7 : clock.elapsedTime * 0.08 + 0.7;
      // stays under the clouds (y 26+) so none of them drifts through the view
      camera.position.set(Math.sin(a) * 52, 22, 4 + Math.cos(a) * 52);
      lookAt.current.set(0, 0, 2);
      camera.lookAt(lookAt.current);
    } else {
      // Camera: fixed isometric-ish angle that trails the car smoothly.
      if (orbit !== 0 && !dragging && performance.now() - lastDragAt > ORBIT_RETURN_MS) {
        // take the short way round, then glide back to the default angle (instantly with reduced motion)
        orbit = THREE.MathUtils.euclideanModulo(orbit + Math.PI, Math.PI * 2) - Math.PI;
        orbit = still || Math.abs(orbit) < 0.001 ? 0 : THREE.MathUtils.lerp(orbit, 0, 1 - Math.exp(-1.5 * dt));
      }
      carState.orbit = orbit;
      const target = new THREE.Vector3(pos.x, 0, pos.z);
      const intro = introRef.current;
      if (!intro.done) {
        // Intro: ease the camera from the island orbit down to the car over INTRO_SECONDS, starting a bit
        // zoomed out. Driving input is already live. Reduced motion skips straight to the follow position.
        if (!intro.from) {
          intro.from = camera.position.clone();
          intro.look = lookAt.current.clone();
          intro.t0 = clock.elapsedTime;
          if (!still) whoosh();
        }
        const p = still ? 1 : Math.min(1, (clock.elapsedTime - intro.t0) / INTRO_SECONDS);
        const e = easeInOutCubic(p);
        tmpOffset.copy(CAMERA_OFFSET).multiplyScalar(zoom * aspectZoom * (1 + INTRO_EXTRA_ZOOM * (1 - e))).applyAxisAngle(UP, orbit);
        camera.position.lerpVectors(intro.from, target.clone().add(tmpOffset), e);
        lookAt.current.lerpVectors(intro.look!, target, e);
        camera.lookAt(lookAt.current);
        if (p >= 1) intro.done = true;
      } else {
        tmpOffset.copy(CAMERA_OFFSET).multiplyScalar(zoom * aspectZoom).applyAxisAngle(UP, orbit);
        const desired = target.clone().add(tmpOffset);
        // A solid thing (a wall, a tower) between the car and the camera pulls the camera in along the same line.
        const toCam = tmpCam.set(desired.x - pos.x, desired.y - 1.2, desired.z - pos.z);
        const camDist = toCam.length();
        const camHit = world.castRay(
          new rapier.Ray({ x: pos.x, y: 1.2, z: pos.z }, { x: toCam.x / camDist, y: toCam.y / camDist, z: toCam.z / camDist }),
          camDist,
          true,
          rapier.QueryFilterFlags.EXCLUDE_SENSORS,
          undefined,
          undefined,
          rb,
        );
        if (camHit && camHit.timeOfImpact < camDist) {
          const keep = Math.max(CAMERA_MIN_DIST, camHit.timeOfImpact - 0.8) / camDist;
          desired.set(pos.x + toCam.x * keep, 1.2 + toCam.y * keep, pos.z + toCam.z * keep);
        }
        const k = 1 - Math.exp(-(camera.position.distanceTo(desired) > 25 ? 2 : 4) * dt);
        camera.position.lerp(desired, k);
        lookAt.current.lerp(target, k);
        camera.lookAt(lookAt.current);
      }
    }
    // The view widens a little with speed (not with reduced motion).
    const cam = camera as THREE.PerspectiveCamera;
    const fovTarget = still || !started ? BASE_FOV : BASE_FOV + FOV_EXTRA * THREE.MathUtils.clamp((Math.abs(fwdSpeed) - 8) / 11, 0, 1);
    if (Math.abs(cam.fov - fovTarget) > 0.02) {
      cam.fov = THREE.MathUtils.lerp(cam.fov, fovTarget, 1 - Math.exp(-3 * dt));
      cam.updateProjectionMatrix();
    }
    // Short decaying jolt after a hard crash; the follow lerp above pulls the camera back next frame.
    if (shake.current > 0.01 && !still) {
      const a = shake.current * 0.3;
      camera.position.x += (Math.random() - 0.5) * a;
      camera.position.y += (Math.random() - 0.5) * a;
      camera.position.z += (Math.random() - 0.5) * a;
      shake.current *= Math.exp(-9 * dt);
    }

    // Sound: the listener rides on the camera, the engine/horn/tyres sit on the car.
    camera.getWorldDirection(tmpForward);
    tmpUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    updateListener(camera.position, tmpForward, tmpUp);
    updateAmbience(pos.x, pos.z);
    updateCarAudio({
      x: pos.x,
      y: pos.y,
      z: pos.z,
      speed: fwdSpeed,
      throttle: drive.throttle,
      boost: drive.boost,
      brake: drive.brake,
      grounded,
      horn: drive.horn,
      slip: latSpeed,
      dt,
    });
  });

  return (
    <RigidBody
      ref={body}
      colliders={false}
      position={[zones.home.spawn[0], 1.5, zones.home.spawn[1]]}
      rotation={[0, zones.home.yaw, 0]}
      enabledRotations={[false, true, false]}
      linearDamping={0.15}
      angularDamping={2}
      canSleep={false}
      ccd
      userData={{ isCar: true }}
      onCollisionEnter={onCollision}
    >
      <RoundCuboidCollider args={[0.45, 0.2, 0.85, 0.1]} position={[0, -0.1, 0]} friction={0} frictionCombineRule={CoefficientCombineRule.Min} restitution={0.05} density={2} />
      <CarModel chassis={chassis} wheels={wheels} frontPivots={frontPivots} />
    </RigidBody>
  );
}
