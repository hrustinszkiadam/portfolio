import {
  BackSide,
  BatchedMesh,
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  Object3D,
  Vector3,
  Vector4,
  type ShaderMaterial,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import props from '../assets/road/props.glb?url';
import { model } from './assets';
import { casterMaterial, celMaterial } from './cel';
import type { MakeLayer } from './layer';
import { PLACES, type Place } from './layout';
import { createChest } from './mimic';
import meta from './models.json';
import { headingAt, spot } from './route';

/*
 * Every built thing, from blender/road.py. All of it is one BatchedMesh, drawn a
 * second time from behind for the ink; the moving pieces (sails, the chest) are
 * instances whose matrices change. Only the tongue bends, so it is a mesh apart.
 */

const MATERIALS = Object.entries(meta.materials);
/* eyes and embers burn at all hours, other glowing things only as it gets dark */
const BURNING = ['eye', 'ember'];

const VERTEX = `
#include <batching_pars_vertex>
in float _tone;
in float _ink;
in vec3 _hull;
uniform vec4 uTone[${MATERIALS.length * 4}];
out vec3 wp;
out vec3 nn;
out vec3 rel;
flat out vec3 lit;
flat out vec3 shade;
flat out float glow;
void main() {
  #include <batching_vertex>
  mat4 place = modelMatrix;
  #ifdef USE_BATCHING
  place = place * batchingMatrix;
  #endif
  mat3 turn = mat3(place);
  wp = (place * vec4(position, 1.0)).xyz;
  /* from the eye, where float32 is fine enough to take flat normals from */
  rel = (place[3].xyz - uEye) + turn * position;
  nn = turn * normal;
  int tone = int(_tone * 255.0 + 0.5) * 4;
  lit = mix(uTone[tone].rgb, uTone[tone + 2].rgb, uNight);
  shade = mix(uTone[tone + 1].rgb, uTone[tone + 3].rgb, uNight);
  glow = uTone[tone].a;
  gl_Position = project(wp);
#ifdef INKED
  /* the hull is pushed out by a width in pixels, so lines stay even */
  vec4 n = uViewProj * vec4(turn * _hull, 0.0);
  vec2 way = (n.xy * gl_Position.w - gl_Position.xy * n.w) * uScreen;
  float len = length(way);
  float px = 1.5 * uRatio * _ink * (1.0 - smoothstep(14.0, 34.0, distance(wp, uEye)));
  /* nor wider than about a centimeter, or small far things clot */
  px = min(px, 0.012 * uPicture.y / gl_Position.w);
  if (len > 1e-6) gl_Position.xy += way / len * px * 2.0 / uScreen * gl_Position.w;
#endif
}`;

const FRAGMENT = `
in vec3 wp;
in vec3 nn;
in vec3 rel;
flat in vec3 lit;
flat in vec3 shade;
flat in float glow;
void main() {
#ifdef INKED
  if (uPeek > 0.0 && gl_FragCoord.x > uPeek) discard;
  outColor = finish(INK, wp);
#else
  /* a primitive without normals is flat */
  vec3 face = normalize(cross(dFdx(rel), dFdy(rel)));
  vec3 n = dot(nn, nn) > 0.25 ? normalize(nn) : face;
  /* faces the light only grazes stay in shade, or the shadow map speckles them */
  float l = cut(0.17, dot(n, uSun)) * sunlit(wp + n * 0.12 + uSun * 0.1) * cloudless(wp.xz);
  vec3 c = mix(shade * TINT_SHADE, lit * TINT_LIT, l);
  float warm = lamplight(wp);
  if (warm > 0.0) {
    vec3 way = vec3(0.0, 1.0, 0.0);
    float near = 1e9;
    for (int i = 0; i < uLamp.length(); i++) {
      float d = distance(uLamp[i].xyz, wp) / max(uLamp[i].w, 1e-3);
      if (uLamp[i].w > 0.0 && d < near) { near = d; way = uLamp[i].xyz - wp; }
    }
    vec3 fire = mix(shade, lit, cut(0.1, dot(n, normalize(way)))) * mix(LAMP, vec3(1.0), 0.3) * 1.1;
    c = mix(c, fire, warm * min(1.0, uNight * 1.6));
  }
  c = mix(c, lit, glow > 1.5 ? 1.0 : glow * smoothstep(0.2, 0.8, uNight));
  outColor = finish(c, wp);
#endif
}`;

const channel = (hex: string, i: number) =>
  parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;

const tones = () =>
  MATERIALS.flatMap(([name, hexes]) =>
    hexes.map(
      (hex) =>
        new Vector4(
          channel(hex, 0),
          channel(hex, 1),
          channel(hex, 2),
          meta.glow.includes(name) ? (BURNING.includes(name) ? 2 : 1) : 0,
        ),
    ),
  );

/* one material each for the batch and the plain mesh: three compiles them apart */
function materials() {
  const uniforms = { uTone: { value: tones() } };
  const paint = celMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    extensions: { clipCullDistance: false, multiDraw: true },
  });
  const ink = celMaterial({
    uniforms,
    defines: { INKED: '' },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: BackSide,
    extensions: { clipCullDistance: false, multiDraw: true },
  });
  return { paint, ink, caster: casterMaterial(paint) };
}

/** A node's own triangles as floats, about its pivot (the pieces of a model are
    nodes of their own, and are left out). */
function shape(node: Object3D) {
  const [x, y, z] = (node.userData.about as number[] | undefined) ?? [0, 0, 0];
  const about = new Matrix4().makeTranslation(-x, -y, -z);
  const parts: BufferGeometry[] = [];
  const matrix = new Matrix4();
  const visit = (object: Object3D) => {
    if (object !== node && object.userData.part) return;
    if (object instanceof Mesh) {
      const from = object.geometry as BufferGeometry;
      const count = from.getAttribute('position').count;
      const read = (name: string, size: number) => {
        const source = from.getAttribute(name);
        const out = new Float32Array(count * size);
        if (source)
          for (let i = 0; i < count; i++)
            for (let k = 0; k < size; k++)
              out[i * size + k] = source.getComponent(i, k);
        return new BufferAttribute(out, size);
      };
      const part = new BufferGeometry();
      /* the positions are quantized: the node's matrix unpacks them */
      part.setAttribute(
        'position',
        read('position', 3).applyMatrix4(
          matrix.multiplyMatrices(about, object.matrixWorld),
        ),
      );
      part.setAttribute('normal', read('normal', 3));
      part.setAttribute('_tone', read('_tone', 1));
      part.setAttribute('_hull', read('_hull', 3));
      part.setAttribute('_ink', read('_ink', 1));
      part.setIndex(Array.from(from.index!.array));
      parts.push(part);
    }
    object.children.forEach(visit);
  };
  visit(node);
  return mergeGeometries(parts);
}

/** Where a place puts its model: turned with the road, then scaled. */
function stand<T extends Object3D>(
  object: T,
  { d, side, turn = 0, scale = 1 }: Place,
) {
  object.position.set(...spot(d, side));
  object.rotation.set(0, -(headingAt(d) + (turn * Math.PI) / 180), 0, 'YXZ');
  object.scale.setScalar(scale);
  return object;
}

let wanted = false;
/** An open chest turns out to be the mimic. */
export const openChest = (open: boolean) => {
  wanted = open;
};

export const models: MakeLayer = async () => {
  const { scene } = await model(props);
  scene.updateMatrixWorld();
  const shapes = new Map<string, BufferGeometry>();
  const pivots = new Map<string, Vector3>();
  const extras = new Map<string, Record<string, unknown>>();
  scene.traverse((node) => {
    if (!node.userData.part) return;
    shapes.set(node.name, shape(node));
    pivots.set(
      node.name,
      new Vector3().fromArray((node.userData.about as number[]) ?? [0, 0, 0]),
    );
    extras.set(node.name, node.userData);
  });
  scene.traverse((node) => {
    if (node instanceof Mesh) node.geometry.dispose();
  });

  const known = PLACES.filter((place) => shapes.has(place.model));
  const batched = [...shapes].filter(([name]) => name !== 'chest-tongue');
  const sum = (count: (g: BufferGeometry) => number) =>
    batched.reduce((n, [, geometry]) => n + count(geometry), 0);
  const material = materials();
  const tongueMaterial = materials();

  /* the places, the sails on each mill and the chest's pieces and dust */
  const instances = known.length + batched.length + 4;
  const batch = (paint: ShaderMaterial) => {
    const mesh = new BatchedMesh(
      instances,
      sum((g) => g.getAttribute('position').count),
      sum((g) => g.index!.count),
      paint,
    );
    /* sails and lid move, so the bounds of the whole would go stale */
    mesh.frustumCulled = false;
    return mesh;
  };
  const paint = batch(material.paint);
  const ink = batch(material.ink);
  paint.customDepthMaterial = material.caster;
  paint.castShadow = true;

  const ids = new Map<string, number>();
  for (const [name, geometry] of batched) {
    ids.set(name, paint.addGeometry(geometry));
    ink.addGeometry(geometry);
  }
  /* the ink draws the very same vertices */
  ink.geometry = paint.geometry;

  const add = (name: string) => {
    const id = paint.addInstance(ids.get(name)!);
    ink.addInstance(ids.get(name)!);
    return id;
  };
  const move = (id: number, matrix: Matrix4) => {
    paint.setMatrixAt(id, matrix);
    ink.setMatrixAt(id, matrix);
  };
  const show = (id: number, visible: boolean, inked = visible) => {
    paint.setVisibleAt(id, visible);
    ink.setVisibleAt(id, inked);
  };

  const holder = new Object3D();
  const standing = known
    .filter(({ model: name }) => name !== 'chest')
    .map((place) => {
      const id = add(place.model);
      stand(holder, place).updateMatrix();
      move(id, holder.matrix);
      return { id, d: place.d };
    });

  const mills = known
    .filter(({ model: name }) => name === 'windmill')
    .map((place, i) => {
      const [x, y, z] = meta.models.windmill.anchors.hub[0];
      stand(holder, place).updateMatrix();
      const sails = stand(new Object3D(), place);
      sails.position.set(x, y, z).applyMatrix4(holder.matrix);
      return { id: add('sails'), d: place.d, sails, roll: i * 0.7 };
    });

  const tongue = new Mesh(shapes.get('chest-tongue'), tongueMaterial.paint);
  const tongueInk = new Mesh(tongue.geometry, tongueMaterial.ink);
  tongue.customDepthMaterial = tongueMaterial.caster;
  tongue.castShadow = true;
  for (const name of ['position', 'normal', '_hull'])
    (tongue.geometry.getAttribute(name) as Float32BufferAttribute).setUsage(
      DynamicDrawUsage,
    );
  tongue.frustumCulled = tongueInk.frustumCulled = false;
  tongue.add(tongueInk);

  wanted = false;
  const chest = createChest({
    place: stand(
      new Group(),
      PLACES.find((p) => p.model === 'chest')!,
    ),
    pivots,
    path: extras.get('chest-tongue')!.path as number[],
    tongue,
    add,
    move,
    show,
  });

  const object = new Group().add(paint, ink, chest.object);
  return {
    object,
    update: (f) => {
      for (const { id, d } of standing) {
        const near = d >= f.d - 30;
        show(id, near && d <= f.d + 190, near && d <= f.d + 45);
      }
      for (const { id, d, sails, roll } of mills) {
        sails.rotation.z = roll - f.time * 0.35;
        sails.updateMatrix();
        move(id, sails.matrix);
        show(id, d <= f.d + 190, d <= f.d + 45);
      }
      chest.update(f, wanted);
    },
    dispose: () => {
      paint.dispose();
      ink.dispose();
      for (const [name, geometry] of shapes)
        if (name !== 'chest-tongue') geometry.dispose();
    },
  };
};
