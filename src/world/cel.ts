import {
  DoubleSide,
  GLSL3,
  Matrix4,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type ShaderMaterialParameters,
  type Texture,
} from 'three';
import { HEAD, LAMPS } from './glsl';
import { lightAt } from './palette';

/**
 * The uniforms every material shares by reference: the world sets a value once a
 * frame and all shaders see it. What each one means is written in glsl.ts.
 */
export const shared = {
  uTime: { value: 0 },
  uAt: { value: 0 },
  uEye: { value: new Vector3() },
  uViewProj: { value: new Matrix4() },
  uSun: { value: new Vector3(0, 1, 0) },
  uNight: { value: 0 },
  uWind: { value: new Vector3(0.86, 0.5, 1) },
  uMage: { value: new Vector3() },
  uPace: { value: 0 },
  uScreen: { value: new Vector2(1, 1) },
  uRatio: { value: 1 },
  uPicture: { value: new Vector2(1, 1) },
  uAhead: { value: new Vector2(0, -1) },
  uRim: { value: 1 },
  uFlight: { value: 0 },
  uPeek: { value: 0 },
  uQuality: { value: 1 },
  /* the palette's colors at this moment, four numbers each */
  uCol: { value: lightAt(0, 0).colors },
  uLamp: { value: Array.from({ length: LAMPS }, () => new Vector4()) },
  uField: { value: null as Texture | null },
  uNoise: { value: null as Texture | null },
  uShadowMatrix: { value: new Matrix4() },
  uShadowMap: { value: null as Texture | null },
};

const fragment = (body: string) =>
  `#define FRAGMENT\n${HEAD}\nout vec4 outColor;\n${body}`;

/**
 * A flat, hard-edged paint: a ShaderMaterial whose GLSL3 shaders start with
 * HEAD. The fragment shader writes `outColor`, for solid things with finish().
 */
export const celMaterial = ({
  vertexShader = '',
  fragmentShader = '',
  uniforms,
  ...rest
}: ShaderMaterialParameters) =>
  new ShaderMaterial({
    glslVersion: GLSL3,
    /* three would cast from back faces only, and cards have none */
    shadowSide: DoubleSide,
    uniforms: { ...shared, ...uniforms },
    vertexShader: HEAD + vertexShader,
    fragmentShader: fragment(fragmentShader),
    ...rest,
  });

/**
 * The customDepthMaterial of a mesh painted with `paint`: the same vertices, seen
 * from the light. The fragment shader is only needed to discard.
 */
export const casterMaterial = (
  paint: ShaderMaterial,
  fragmentShader = 'void main() {}',
) =>
  new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: paint.uniforms,
    vertexShader: paint.vertexShader,
    fragmentShader: fragment(fragmentShader),
    extensions: paint.extensions,
    colorWrite: false,
  });
