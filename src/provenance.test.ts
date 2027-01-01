import { describe, expect, it } from 'vitest';
import { interpretSourceTypes } from './provenance';

describe('IPTC digital source declarations', () => {
  it('distinguishes generation from editing and preserves the exact source value', () => {
    expect(interpretSourceTypes([
      'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia',
      'http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia',
    ])).toEqual([
      { kind: 'Declared generative AI creation', source: 'XMP Iptc4xmpExt:DigitalSourceType', value: 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia' },
      { kind: 'Declared generative AI editing', source: 'XMP Iptc4xmpExt:DigitalSourceType', value: 'http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia' },
    ]);
  });
  it('does not infer AI from other values or deceptive lookalike URLs', () => {
    expect(interpretSourceTypes(['http://example.com/trainedAlgorithmicMedia', 'http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture'])).toEqual([]);
  });
});
