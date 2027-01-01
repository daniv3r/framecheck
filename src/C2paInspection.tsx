import { useEffect, useRef, useState } from 'react';
import wasmSrc from '@contentauth/c2pa-web/resources/c2pa.wasm?url';
import { summarizeC2pa } from './c2pa-status';
import type { C2pa } from '@contentauth/c2pa-web';

type State = 'idle' | 'running' | 'absent' | 'valid' | 'invalid' | 'unknown' | 'remote' | 'unsupported' | 'error';

export default function C2paInspection({ file }: { file: File }) {
  const [state, setState] = useState<State>('idle');
  const generation = useRef(0);
  const running = useRef<C2pa | null>(null);
  useEffect(() => () => { generation.current++; running.current?.dispose(); running.current = null; }, []);

  async function check() {
    if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined' || typeof WebAssembly.compile !== 'function' || typeof FinalizationRegistry === 'undefined') { setState('unsupported'); return; }
    const request = ++generation.current;
    setState('running');
    let sdk: C2pa | null = null;
    let reader: import('@contentauth/c2pa-web').Reader | null = null;
    let next: State = 'error';
    try {
      const { createC2pa, Reader, Context } = await import('@contentauth/c2pa-web');
      sdk = await createC2pa({wasmSrc});
      if (request !== generation.current) return;
      running.current = sdk;
      const context = new Context({verify: {verifyAfterReading: true, verifyTrust: false, verifyTimestampTrust: false, ocspFetch: false, remoteManifestFetch: false}});
      reader = await Reader.fromBlob(sdk, file.type, file, context);
      next = reader ? summarizeC2pa(await reader.manifestStore()) : 'absent';
    } catch (error) {
      next = error instanceof Error && error.message.startsWith('C2pa(RemoteManifestUrl(') ? 'remote' : 'error';
    } finally {
      if (reader && request === generation.current) await reader.free().catch(() => {});
      if (sdk && running.current === sdk) { sdk.dispose(); running.current = null; }
      else if (sdk && request !== generation.current) sdk.dispose();
      if (request === generation.current) setState(next);
    }
  }

  return <section aria-label="Content Credentials">
    <h3>Content Credentials (C2PA)</h3>
    <p>Check embedded credentials locally. The first check loads a 9.3 MB runtime from this site. Remote manifests and certificate status are not fetched. A signature does not establish that the image depicts real events.</p>
    <button aria-disabled={state === 'running'} onClick={() => {if (state !== 'running') void check();}}>{state === 'running' ? 'Checking Content Credentials…' : state === 'idle' ? 'Check Content Credentials' : 'Check again'}</button>
    {state === 'running' && <p role="status">Checking Content Credentials…</p>}
    {state === 'absent' && <p role="status">No embedded manifest found. Remote manifests were not checked.</p>}
    {state === 'remote' && <p role="status">A remote manifest was referenced but not fetched. Integrity and signer trust are unknown.</p>}
    {state === 'valid' && <p role="status">Manifest present. Signature and content binding passed the local integrity check. Signer trust is unknown.</p>}
    {state === 'invalid' && <p role="status">Manifest present. Signature or content binding failed the local integrity check. Signer trust is unknown.</p>}
    {state === 'unknown' && <p role="status">Manifest present, but integrity could not be determined. Signer trust is unknown.</p>}
    {state === 'unsupported' && <p role="alert">Content Credentials checking is unsupported in this browser.</p>}
    {state === 'error' && <p role="alert">Content Credentials could not be read or verified. Try again or use a supported browser.</p>}
  </section>;
}
