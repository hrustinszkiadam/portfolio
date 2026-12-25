import {
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  type BufferGeometry,
} from 'three';

export type Along = { d: number; data: number[] };

/**
 * Copies of `shape` standing along the road, of which only a stretch is drawn.
 * Each item's data is dealt out to the attributes in `sizes`, in their order.
 */
export function stretchOf(
  shape: BufferGeometry,
  items: Along[],
  sizes: Record<string, number>,
) {
  const sorted = items.toSorted((a, b) => a.d - b.d);
  const stride = Object.values(sizes).reduce((sum, size) => sum + size);
  const buffer = new InstancedInterleavedBuffer(
    new Float32Array(sorted.flatMap(({ data }) => data)),
    stride,
  );
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(shape.index);
  for (const [name, attribute] of Object.entries(shape.attributes))
    geometry.setAttribute(name, attribute);

  /* the first item at least d meters along */
  const from = (d: number) => {
    let low = 0;
    let high = sorted.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sorted[middle].d < d) low = middle + 1;
      else high = middle;
    }
    return low;
  };

  let shown = -1;
  /* the attributes start at the first item shown, so nothing is uploaded again */
  const show = (back: number, ahead: number) => {
    const first = from(back);
    geometry.instanceCount = from(ahead) - first;
    if (first === shown) return;
    shown = first;
    let offset = first * stride;
    for (const [name, size] of Object.entries(sizes)) {
      geometry.setAttribute(
        name,
        new InterleavedBufferAttribute(buffer, size, offset),
      );
      offset += size;
    }
  };
  show(-Infinity, Infinity);
  return { geometry, show };
}
