import { useTexture } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { palette } from './layout';
import { Merged } from './Merged';

const W = 3.6;
const H = (W * 9) / 16;

/** A big screen behind a project pad showing the project's front page; lit from within, so it reads at night too. */
export function ProjectBoard({ image, color, position }: { image: string; color: string; position: [number, number, number] }) {
  // the board is small on screen, so it uses the small copy of the picture
  const map = useTexture(image.replace('.webp', '-sm.webp'), (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
  });
  return (
    <group position={position}>
      <RigidBody type="fixed" colliders={false} userData={{ material: 'metal' }}>
        <CuboidCollider args={[W / 2, 1.4, 0.15]} position={[0, 1.4, 0]} />
      </RigidBody>
      <Merged>
        {[-1.2, 1.2].map((x) => (
          <mesh key={x} position={[x, 0.45, -0.12]} castShadow>
            <boxGeometry args={[0.16, 0.9, 0.16]} />
            <meshStandardMaterial color={palette.navy} roughness={0.7} />
          </mesh>
        ))}
      </Merged>
      {/* leaning back a little, towards the camera above */}
      <group position={[0, 0.7 + H / 2, 0]} rotation={[-0.22, 0, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[W + 0.24, H + 0.24, 0.12]} />
          <meshStandardMaterial color={color} roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.065]}>
          <planeGeometry args={[W, H]} />
          <meshStandardMaterial map={map} emissiveMap={map} emissive="#FFFFFF" emissiveIntensity={0.45} color="#9A9A9A" roughness={0.35} />
        </mesh>
      </group>
    </group>
  );
}
