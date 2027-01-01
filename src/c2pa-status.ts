type Status = { code?: string | null };
type Store = { validation_state?: string | null; validation_results?: { activeManifest?: { success?: Status[] | null; failure?: Status[] | null } | null } | null };

const matches = new Set(['assertion.dataHash.match', 'assertion.boxesHash.match', 'assertion.bmffHash.match']);
const mismatches = new Set(['assertion.dataHash.mismatch', 'assertion.boxesHash.mismatch', 'assertion.bmffHash.mismatch', 'assertion.hashedURI.mismatch', 'hashedURI.mismatch', 'claimSignature.mismatch']);

export function summarizeC2pa(store: Store): 'valid' | 'invalid' | 'unknown' {
  const result = store.validation_results?.activeManifest;
  if (!result || !Array.isArray(result.failure)) return 'unknown';
  const failure = result.failure.map(status => status.code);
  if (failure.some(code => code && mismatches.has(code))) return 'invalid';
  if (!Array.isArray(result.success)) return 'unknown';
  const success = result.success.map(status => status.code);
  if ((store.validation_state === 'Valid' || store.validation_state === 'Trusted') && failure.length === 0 && success.includes('claimSignature.validated') && success.some(code => code && matches.has(code))) return 'valid';
  return 'unknown';
}
