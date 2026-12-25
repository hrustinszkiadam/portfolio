import {
  type BufferGeometry,
  Camera,
  Matrix4,
  Mesh,
  type PerspectiveCamera,
  Scene,
  type ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { shared } from './cel';
import type { Frame } from './layer';

/*
 * The sky is the dearest paint in the picture and hardly changes from one frame
 * to the next. So it is painted ahead, a strip a frame, on a cloth a little
 * wider than the view; the last two cloths are laid over the sky by direction,
 * one fading into the other, which hides that they are a few frames old.
 */

/* how much wider and taller than the view a cloth is */
const WIDER = 1.18;

/** The value of a uniform, kept as it is now. */
const copyOf = (value: unknown): unknown => {
  if (value instanceof Float32Array) return value.slice();
  if (Array.isArray(value)) return value.map(copyOf);
  if (value instanceof Vector3 || value instanceof Vector4)
    return value.clone();
  return value;
};

type Cloth = { target: WebGLRenderTarget; view: Matrix4; at: number };

const cloth = (): Cloth => ({
  target: new WebGLRenderTarget(1, 1, { depthBuffer: false }),
  view: new Matrix4(),
  at: 0,
});

/** `frozen` names the uniforms of `paint` that must hold still over a cloth. */
export function backcloth(
  renderer: WebGLRenderer,
  shape: BufferGeometry,
  paint: ShaderMaterial,
  live: ShaderMaterial['uniforms'],
  frozen: string[],
) {
  const scene = new Scene();
  const mesh = new Mesh(shape, paint);
  mesh.frustumCulled = false;
  scene.add(mesh);
  /* fading out, fading in, being painted */
  let cloths = [cloth(), cloth(), cloth()];
  let strip = 0;
  let ready = 0;

  const size = new Vector2();
  const wider = new Matrix4().makeScale(1 / WIDER, 1 / WIDER, 1);
  const corner = new Vector4();
  const inverse = new Matrix4();

  /** Whether all four corners of the view fall on the cloth. */
  const covers = ({ view }: Cloth) => {
    inverse.copy(shared.uViewProj.value).invert();
    return [-1, 1].every((x) =>
      [-1, 1].every((y) => {
        corner.set(x, y, 0, 1).applyMatrix4(inverse).divideScalar(corner.w);
        const eye = shared.uEye.value;
        corner.set(corner.x - eye.x, corner.y - eye.y, corner.z - eye.z, 0);
        corner.applyMatrix4(view);
        const { x: u, y: v, w } = corner;
        return w > 0 && Math.abs(u) < w && Math.abs(v) < w;
      }),
    );
  };

  const begin = ({ at }: Frame) => {
    const { target, view } = cloths[2];
    renderer.getDrawingBufferSize(size);
    size.multiplyScalar(WIDER).ceil();
    target.setSize(size.x, size.y);
    for (const name of frozen)
      paint.uniforms[name].value = copyOf(live[name].value);
    view.copy(shared.uViewProj.value);
    /* directions only: where the eye is does not matter to the sky */
    view.premultiply(wider);
    paint.uniforms.uViewProj.value = view.clone();
    paint.uniforms.uScreen.value = size.clone();
    cloths[2].at = at;
  };

  const paintStrip = (strips: number, camera: PerspectiveCamera) => {
    const { target } = cloths[2];
    const from = Math.floor((target.height * strip) / strips);
    const to = Math.floor((target.height * (strip + 1)) / strips);
    target.scissorTest = true;
    target.scissor.set(0, from, target.width, to - from);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
  };

  return {
    compile: () => {
      /* a program is made for what it draws into, so for a cloth here too */
      renderer.setRenderTarget(cloths[2].target);
      const compiled = renderer.compileAsync(scene, new Camera());
      renderer.setRenderTarget(null);
      return compiled;
    },
    /**
     * Paints the next of `strips` strips. The two cloths to show and how far the
     * second has faded in, or null while the sky must be painted in full.
     */
    step: (f: Frame, strips: number) => {
      if (strip === 0) begin(f);
      paintStrip(strips, f.camera);
      if (++strip === strips) {
        strip = 0;
        cloths = [cloths[1], cloths[2], cloths[0]];
        ready++;
      }
      const [from, to] = cloths;
      const fits =
        ready >= 2 &&
        [from, to].every((c) => Math.abs(c.at - f.at) < 0.4 && covers(c));
      return fits ? { from, to, share: strip / strips } : null;
    },
    /** Forgets the cloths, as after a leap or a turn. */
    drop: () => {
      ready = strip = 0;
    },
    dispose: () => {
      for (const { target } of cloths) target.dispose();
      paint.dispose();
    },
  };
}
