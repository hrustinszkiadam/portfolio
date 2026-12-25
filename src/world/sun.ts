import {
  DepthTexture,
  DirectionalLight,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  RedFormat,
  UnsignedIntType,
  Vector3,
  WebGLRenderTarget,
} from 'three';

/* metres either side of him, and along the light, that cast shadows */
const REACH = 34;
const DEPTH = 180;

const ORIGIN = new Vector3();
const UP = new Vector3(0, 1, 0);

/** The one light, with a shadow map that sunlit() in glsl.ts reads. */
export function createSun(size: number) {
  const light = new DirectionalLight();
  const { shadow } = light;
  light.castShadow = true;
  shadow.mapSize.setScalar(size);

  /* made here rather than by three, whose own has a colour buffer four times
     this size (64 MB at 4096) that nobody reads */
  const depthTexture = new DepthTexture(size, size, UnsignedIntType);
  depthTexture.compareFunction = LessEqualCompare;
  depthTexture.minFilter = depthTexture.magFilter = LinearFilter;
  shadow.map = new WebGLRenderTarget(size, size, {
    format: RedFormat,
    depthTexture,
  });

  const box = shadow.camera;
  box.left = box.bottom = -REACH;
  box.right = box.top = REACH;
  box.near = 0;
  box.far = DEPTH;
  box.updateProjectionMatrix();

  const toWorld = new Matrix4();
  const toLight = new Matrix4();
  /** Shines from `way` on what is round `middle`. */
  const follow = (way: Vector3, middle: Vector3) => {
    toWorld.lookAt(way, ORIGIN, UP);
    toLight.copy(toWorld).transpose();
    /* moves by whole texels, so the edges of the shadows hold still */
    const texel = (2 * REACH) / shadow.mapSize.x;
    const place = light.position.copy(middle).applyMatrix4(toLight);
    place.x = Math.round(place.x / texel) * texel;
    place.y = Math.round(place.y / texel) * texel;
    place.z += DEPTH / 2;
    place.applyMatrix4(toWorld);
    light.target.position.copy(place).sub(way);
  };

  return { light, shadow, depthTexture, follow };
}
