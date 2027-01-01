import { describe, expect, it } from 'vitest';
import { summarizeC2pa } from './c2pa-status';

const valid = { validation_state: 'Valid', validation_results: { activeManifest: { success: [{code:'claimSignature.validated'}, {code:'assertion.dataHash.match'}], failure: [] } } };

describe('local C2PA integrity', () => {
  it('requires both the active signature and content binding to pass before reporting valid integrity', () => {
    expect(summarizeC2pa(valid)).toBe('valid');
    expect(summarizeC2pa({validation_state:'Valid', validation_results:{activeManifest:{success:[{code:'claimSignature.validated'}],failure:[]}}})).toBe('unknown');
    expect(summarizeC2pa({validation_state:'Valid'})).toBe('unknown');
  });
  it('reports a known mismatch as invalid but does not confuse unsupported or trust failures with integrity failure', () => {
    const result = (code:string) => ({validation_state:'Invalid', validation_results:{activeManifest:{success:[],failure:[{code}]}}});
    expect(summarizeC2pa(result('assertion.dataHash.mismatch'))).toBe('invalid');
    expect(summarizeC2pa(result('claimSignature.mismatch'))).toBe('invalid');
    expect(summarizeC2pa({validation_state:'Invalid', validation_results:{activeManifest:{failure:[{code:'claimSignature.mismatch'}]}}})).toBe('invalid');
    expect(summarizeC2pa(result('signingCredential.untrusted'))).toBe('unknown');
    expect(summarizeC2pa(result('algorithm.unsupported'))).toBe('unknown');
  });
});
