// Organic stones: a lumpy icosphere and a material that grows moss on whatever faces up.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { shade } from './shading';

/** Lumpy smooth stone: an icosphere pushed in and out by a few sines, so no two sides look alike. `worn` rounds off the facets, like a stone water has run over. */
export function rockGeometry(seed: number, detail = 2, worn = false) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  if (worn) {
    // shared corners give smooth normals; they only merge once the per-face normals and uvs are gone
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    g = mergeVertices(g);
  }
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.14 * Math.sin(v.x * 3.1 + seed) * Math.sin(v.y * 2.7 + seed * 2) + 0.08 * Math.sin(v.z * 5.3 + seed * 3);
    v.multiplyScalar(k);
    // flatter underneath so stones sit on the ground instead of balancing on a point
    if (v.y < 0) v.y *= 0.55;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Stone material with a mossy green tint on upward faces; for instanced meshes. `waterline` (world height) makes the
 * stone dark and shiny below and just above it, where the water keeps it wet.
 */
export function mossyStoneMaterial(moss = 0.6, waterline?: number) {
  const material = shade(new THREE.MeshStandardMaterial({ roughness: 0.9 }), { detail: [6, 0.045], rim: 0.3 });
  material.onBeforeCompile = (shader) => {
    if (waterline !== undefined) wetStone(shader, waterline);
    shader.vertexShader = 'varying float vUp;\n' + shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      '#include <beginnormal_vertex>\n#ifdef USE_INSTANCING\nvUp = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal).y;\n#else\nvUp = normalize(mat3(modelMatrix) * objectNormal).y;\n#endif',
    );
    shader.fragmentShader = 'varying float vUp;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.52, 0.27), smoothstep(0.55, 0.95, vUp) * ${moss.toFixed(2)});`,
    );
  };
  return material;
}

function wetStone(shader: THREE.WebGLProgramParametersWithUniforms, waterline: number) {
  shader.vertexShader = 'varying vec3 vStone;\n' + shader.vertexShader.replace(
    '#include <project_vertex>',
    '#include <project_vertex>\n#ifdef USE_INSTANCING\nvStone = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvStone = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif',
  );
  shader.fragmentShader = 'varying vec3 vStone;\n' + shader.fragmentShader
    .replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
float mottle = sin(vStone.x * 9.0 + sin(vStone.z * 13.0) * 1.7) * sin(vStone.y * 17.0 + sin(vStone.x * 11.0) * 1.3);
float speck = sin(vStone.x * 41.0 + vStone.y * 23.0) * sin(vStone.z * 37.0 - vStone.y * 31.0);
diffuseColor.rgb *= 1.0 + mottle * 0.12 + speck * 0.05;
float wet = 1.0 - smoothstep(0.03, 0.14, vStone.y - (${waterline.toFixed(3)}) + mottle * 0.03);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.52, 0.48), wet);
roughnessFactor = mix(roughnessFactor, 0.3, wet);`,
    );
}
