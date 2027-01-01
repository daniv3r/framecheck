import { env, pipeline, RawImage } from '@huggingface/transformers';
import wasmURL from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';
import wasmModuleURL from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url';

env.allowLocalModels = false;
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.wasmPaths = { wasm: wasmURL, mjs: wasmModuleURL };
  env.backends.onnx.wasm.numThreads = 1;
}

self.onmessage = async (event: MessageEvent<File>) => {
  try {
    const classifier = await pipeline('image-classification', 'onnx-community/ai-image-detect-distilled-ONNX', {
      revision: '7f067e23521eeb6d6525221af82c613fb746aaff', dtype: 'q8', device: 'wasm',
      progress_callback: (progress) => self.postMessage({ type: 'progress', progress }),
    });
    self.postMessage({ type: 'status', message: 'Running local inference…' });
    const image = await RawImage.fromBlob(event.data);
    const result = await classifier(image, { top_k: 2 });
    self.postMessage({ type: 'result', result });
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
