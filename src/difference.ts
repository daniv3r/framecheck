export function difference(a: Uint8ClampedArray, b: Uint8ClampedArray, threshold: number) {
  if (a.length !== b.length || a.length % 4) throw new Error('Pixel buffers do not match');
  const out = new Uint8ClampedArray(a.length);
  for (let i = 0; i < a.length; i += 4) {
    const alphaDelta = Math.abs(a[i + 3] - b[i + 3]);
    for (let c = 0; c < 3; c++) {
      const colorDelta = Math.abs(a[i + c] * a[i + 3] / 255 - b[i + c] * b[i + 3] / 255);
      const delta = Math.max(colorDelta, alphaDelta);
      out[i + c] = delta > threshold ? delta : 0;
    }
    out[i + 3] = 255;
  }
  return out;
}
