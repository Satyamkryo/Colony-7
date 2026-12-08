// Visual pass Parts B+C: shared surface-detail GLSL chunk (world-space).
// One injector for all ground materials: kinds bake their params as
// literals and set a distinct customProgramCacheKey (0 extra draw calls).

import * as THREE from 'three';
import { MARS_CRATERS } from './town';

export type SurfKind =
  | 'asphalt'
  | 'sidewalk'
  | 'plaza'
  | 'lawn'
  | 'dashes'
  | 'mars'
  | 'track';

const NOISE_GLSL = `
float c7hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float c7vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(c7hash(i), c7hash(i + vec2(1.0, 0.0)), u.x),
    mix(c7hash(i + vec2(0.0, 1.0)), c7hash(i + vec2(1.0, 1.0)), u.x),
    u.y);
}
`;

const VERT_BODY = `
#include <begin_vertex>
{
  vec4 c7wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    c7wp = instanceMatrix * c7wp;
  #endif
  c7wp = modelMatrix * c7wp;
  vSurfXZ = c7wp.xz;
}
{
  // objectNormal already exists (beginnormal_vertex runs before this).
  vec3 c7on = objectNormal;
  #ifdef USE_INSTANCING
    c7on = mat3(instanceMatrix) * c7on;
  #endif
  vSurfN = normalize(mat3(modelMatrix) * c7on);
  vSurfV = uv.y;
}
`;

/** ±amt around 1.0 driven by value noise at world period p (metres). */
function grain(p: number, amt: string): string {
  return `diffuseColor.rgb *= 1.0 + (c7vnoise(vSurfXZ / ${p.toFixed(2)}) - 0.5) * ${amt};`;
}

/** Concrete slab grid: period p metres, 0.05 m seams darkened 10%. */
function slabs(p: string, brick: boolean): string {
  return `
  {
    vec2 c7g = vSurfXZ / ${p};
    ${brick ? 'c7g.x += 0.5 * step(1.0, mod(c7g.y, 2.0));' : ''}
    vec2 c7f = abs(fract(c7g) - 0.5);
    vec2 c7d = (0.5 - c7f) * ${p};
    float c7seam = 1.0 - smoothstep(0.0, 0.05, min(c7d.x, c7d.y));
    diffuseColor.rgb *= 1.0 - 0.10 * c7seam;
  }`;
}

/** Hex token to linear-space vec3 literal (matches diffuseColor space). */
function lin(hex: number): string {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
}

function fragmentBody(kind: SurfKind): string {
  switch (kind) {
    case 'asphalt':
      return `${grain(0.4, '0.12')}\n${grain(9, '0.08')}`;
    case 'sidewalk':
      return `${slabs('2.0', false)}\n${grain(0.5, '0.08')}`;
    case 'plaza':
      // Spec gives no plaza grain period; 0.5 m like the sidewalk.
      return `${slabs('1.5', true)}\n${grain(0.5, '0.08')}`;
    case 'lawn':
      // Halved patch amplitude: full dark↔light mottles at follow zoom.
      return (
        `diffuseColor.rgb = mix(${lin(0x5e8f3e)}, mix(${lin(0x4e7a34)}, ${lin(0x6fa24a)}, ` +
        `c7vnoise(vSurfXZ / 6.0)), 0.5);\n${grain(0.3, '0.10')}`
      );
    case 'dashes':
      // Spec gives no dash grain period; 0.4 m like asphalt grain.
      return grain(0.4, '0.08');
    case 'mars':
      return marsBody();
    case 'track':
      return `
  {
    float c7f = fract(vSurfV / 0.25);
    float c7tread = smoothstep(0.30, 0.45, c7f) - smoothstep(0.55, 0.70, c7f);
    diffuseColor.rgb *= 1.0 + (c7tread - 0.5) * 0.16;
  }`;
  }
}

/** Part C3: Mars zones, apron, slope, craters (world-space, shader-only). */
function marsBody(): string {
  const dust = lin(0xb97e52);
  const dark = lin(0x6e4530);
  const craters = MARS_CRATERS.map(
    (c) => `vec3(${c.x.toFixed(1)}, ${c.z.toFixed(1)}, ${c.r.toFixed(1)})`
  ).join(', ');
  return `
  {
    float c7r = length(vSurfXZ);
    vec3 c7alb = diffuseColor.rgb;
    // Anti-tiling: low-frequency multiply, ±12%.
    c7alb *= 1.0 + (c7vnoise(vSurfXZ / 70.0) - 0.5) * 0.24;
    // Macro colour zones: dust up to 35%, basalt up to 25%.
    c7alb = mix(c7alb, ${dust}, c7vnoise(vSurfXZ / 80.0) * 0.35);
    c7alb = mix(c7alb, ${dark}, c7vnoise(vSurfXZ / 25.0) * 0.25);
    // Slope darkening: -15% where the world normal dips below 0.92.
    c7alb *= 1.0 - 0.15 * (1.0 - step(0.92, vSurfN.y));
    // Dust apron r 104–115: wind-blown dust piled at the ring wall.
    float c7apron = smoothstep(104.0, 108.0, c7r) * (1.0 - smoothstep(111.0, 115.0, c7r));
    c7alb = mix(c7alb, ${dust}, c7apron * 0.40);
    // 12 fixed craters: floor -12%, rim +10% at 0.85–1.0 of radius.
    vec3 c7craters[12] = vec3[12](${craters});
    for (int c7i = 0; c7i < 12; c7i++) {
      vec3 c7c = c7craters[c7i];
      float c7d = distance(vSurfXZ, c7c.xy) / c7c.z;
      if (c7d < 1.0) {
        float c7f = c7d < 0.85 ? -0.12 : mix(-0.12, 0.10, (c7d - 0.85) / 0.15);
        c7alb *= 1.0 + c7f;
      }
    }
    diffuseColor.rgb = c7alb;
  }`;
}

/** Inject world-space surface detail into a ground material. */
export function applySurfaceDetail(mat: THREE.Material, kind: SurfKind): void {
  const varyings =
    'varying vec2 vSurfXZ;\nvarying vec3 vSurfN;\nvarying float vSurfV;\n';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${varyings}`)
      .replace('#include <begin_vertex>', VERT_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${varyings}${NOISE_GLSL}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>\n${fragmentBody(kind)}`
      );
  };
  // Same injector source for every kind: key the program cache by kind
  // so baked params don't leak across materials.
  mat.customProgramCacheKey = () => `c7surf-${kind}`;
}
