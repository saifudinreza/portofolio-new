import * as THREE from 'three';

/**
 * Extra shading for three's standard and physical materials: fine procedural noise (colour, roughness and bump), a
 * Fresnel rim and light scattering under the surface. It is added to the shader chunks once, and every material
 * switches on what it wants with `shade()`. That works through defines, which are part of three's program cache key,
 * so it mixes safely with the `onBeforeCompile` patches some materials carry. Imported first in Scene.tsx, before
 * any shader is built.
 */
type Shading = {
  /** Noise fixed in the world, for things that never move: bumps per metre and how deep they look, in metres. */
  detail?: [scale: number, depth: number];
  /** Strength of the sky's glow along the silhouette. */
  rim?: number;
  /** Sunlight bleeding through skin, petals and cloth: a strength, or a GLSL expression for one that varies. */
  scatter?: number | string;
  /** Colour the light takes on inside; white keeps the surface's own colour. */
  tint?: string;
};

const float = (v: number) => v.toFixed(4);

export function shadingDefines({ detail, rim, scatter, tint }: Shading) {
  const d: Record<string, string> = {};
  if (detail) [d.DETAIL_SCALE, d.DETAIL_DEPTH] = detail.map(float);
  if (rim) d.RIM_LIGHT = float(rim);
  if (scatter) d.SCATTER = typeof scatter === 'number' ? float(scatter) : scatter;
  if (tint) d.SCATTER_TINT = `vec3(${new THREE.Color(tint).toArray().map(float).join(', ')})`;
  return d;
}

export function shade<T extends THREE.MeshStandardMaterial>(material: T, shading: Shading): T {
  material.defines = { ...material.defines, ...shadingDefines(shading) };
  return material;
}

const chunks = THREE.ShaderChunk as Record<string, string>;
const append = (chunk: string, glsl: string) => (chunks[chunk] += glsl);

// The noise needs up to 16 hashes a pixel, so Low goes without: USE_ENVMAP is only defined where the sky reflections
// are on, which is Medium and up.
append('roughnessmap_pars_fragment', /* glsl */ `
#if defined( DETAIL_SCALE ) && defined( USE_ENVMAP )
  #define USE_DETAIL
  float detailHash( vec3 p ) {
    p = fract( p * 0.1031 );
    p += dot( p, p.zyx + 31.32 );
    return fract( ( p.x + p.y ) * p.z );
  }
  float detailNoise( vec3 x ) {
    vec3 i = floor( x );
    vec3 f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix(
      mix( mix( detailHash( i ), detailHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( detailHash( i + vec3( 0, 1, 0 ) ), detailHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
      mix( mix( detailHash( i + vec3( 0, 0, 1 ) ), detailHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( detailHash( i + vec3( 0, 1, 1 ) ), detailHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ),
      f.z );
  }
  // As three's perturbNormalArb, but it gives the plain normal back where a triangle has no area on screen, instead
  // of dividing by zero: one broken pixel is enough for the bloom to black out the frame (#73).
  vec3 detailBump( vec3 at, vec3 n, float height, float facing ) {
    vec3 sx = dFdx( at );
    vec3 sy = dFdy( at );
    vec3 r1 = cross( sy, n );
    vec3 r2 = cross( n, sx );
    float det = dot( sx, r1 ) * facing;
    vec3 bent = abs( det ) * n - sign( det ) * ( dFdx( height ) * r1 + dFdy( height ) * r2 );
    float len = dot( bent, bent );
    return len > 1e-20 ? bent * inversesqrt( len ) : n;
  }
#endif
`);

append('roughnessmap_fragment', /* glsl */ `
#ifdef USE_DETAIL
  // the view rotation undone: a row vector times the matrix is the transposed matrix times the vector
  vec3 detailAt = ( cameraPosition - vViewPosition * mat3( viewMatrix ) ) * DETAIL_SCALE;
  // gone before the grain gets smaller than a pixel, where it would only shimmer
  float detailFade = 1.0 - smoothstep( 8.0, 20.0, length( vViewPosition ) );
  float detail = 0.0;
  if ( detailFade > 0.0 ) detail = ( detailNoise( detailAt ) * 0.62 + detailNoise( detailAt * 2.7 ) * 0.38 - 0.5 ) * detailFade;
  diffuseColor.rgb *= 1.0 + detail * 0.36;
  roughnessFactor = clamp( roughnessFactor * ( 1.0 - detail * 0.5 ), 0.04, 1.0 );
#endif
`);

append('normal_fragment_maps', /* glsl */ `
#ifdef USE_DETAIL
  normal = detailBump( - vViewPosition, normal, detail * DETAIL_DEPTH, faceDirection );
#endif
`);

// After ambient occlusion, which should not dim either of them.
append('aomap_fragment', /* glsl */ `
#if defined( RIM_LIGHT ) && NUM_HEMI_LIGHTS > 0
  {
    float edge = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 3.0 );
    // the sky is above, so edges that face down get little of it
    float open = 0.25 + 0.75 * saturate( dot( geometryNormal, hemisphereLights[ 0 ].direction ) * 0.5 + 0.5 );
    vec3 rim = hemisphereLights[ 0 ].skyColor * open;
    #if NUM_DIR_LIGHTS > 0
      // stronger against the sun
      rim += directionalLights[ 0 ].color * 0.4 * saturate( - dot( geometryViewDir, directionalLights[ 0 ].direction ) );
    #endif
    reflectedLight.indirectSpecular += rim * edge * RIM_LIGHT;
  }
#endif
#if defined( SCATTER ) && NUM_DIR_LIGHTS > 0
  {
    #ifndef SCATTER_TINT
      #define SCATTER_TINT vec3( 1.0 )
    #endif
    vec3 sun = directionalLights[ 0 ].direction;
    float facing = dot( geometryNormal, sun );
    // light creeps past the edge of the shaded side...
    float creep = max( saturate( ( facing + 0.6 ) / 1.6 ) - saturate( facing ), 0.0 );
    // ...and shines through when the sun is behind
    float through = pow( saturate( - dot( geometryViewDir, normalize( sun + geometryNormal * 0.35 ) ) ), 3.0 );
    reflectedLight.directDiffuse += directionalLights[ 0 ].color * SCATTER_TINT * diffuseColor.rgb * RECIPROCAL_PI * ( creep + through ) * ( SCATTER );
  }
#endif
`);
