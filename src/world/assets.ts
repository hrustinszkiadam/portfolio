import { ImageBitmapLoader, LinearMipmapLinearFilter, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** A picture as a mipmapped texture: premultiplied, its first row at v = 0. */
export async function picture(url: string) {
  const bitmap = await new ImageBitmapLoader()
    .setOptions({ premultiplyAlpha: 'premultiply' })
    .loadAsync(url);
  const texture = new Texture(bitmap);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.onUpdate = () => bitmap.close();
  texture.needsUpdate = true;
  return texture;
}

/** A .glb as exported by the scripts in blender/. */
export const model = (url: string) =>
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
