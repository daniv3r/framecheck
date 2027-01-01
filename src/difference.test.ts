import { describe, expect, it } from 'vitest';
import { difference } from './difference';

describe('pixel difference', () => {
  it('is black for identical pixels and shows only changes above the threshold', () => {
    expect([...difference(new Uint8ClampedArray([10, 20, 30, 255, 0, 0, 0, 255]), new Uint8ClampedArray([10, 20, 30, 255, 30, 4, 0, 255]), 10)]).toEqual([0, 0, 0, 255, 30, 0, 0, 255]);
  });
  it('ignores hidden RGB and makes a transparency change visible', () => {
    expect([...difference(new Uint8ClampedArray([255, 0, 0, 0, 0, 0, 0, 255]), new Uint8ClampedArray([0, 255, 0, 0, 0, 0, 0, 0]), 0)]).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
  });
});
