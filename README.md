# FrameCheck

Choose a shot, compare edits, and inspect evidence locally in your browser. FrameCheck is a working name; availability has not been checked.

## Run and deploy

Requires Node 24 or later. Run `npm ci`, `npm run dev`, and open the printed address. `npm test` runs the focused tests; `npm run build` type-checks and builds; `npx vite preview` serves the production build. Generate the original synthetic fixtures again with `python3 tests/fixtures/generate.py`.

The static build uses relative asset URLs, including its worker and WASM, so it can be served under a GitHub Pages repository path. The included Pages workflow builds on pushes to `main` and uploads `dist`; enable GitHub Actions as the Pages source in repository settings before an authorized deployment. Nothing has been deployed by this change. There is no backend or database and no data migration; rollback is to deploy the previous static build. Sessions live in memory and disappear on reload.

## Use and privacy

Import JPEG, PNG or WebP files (HEIC is unsupported); save a shortlist and choose a winner to download the unchanged original bytes. Assign any two photos A and B, then use the slider, side-by-side, toggle or difference views. Zoom and pan are shared across the first three views. Previews are bounded to 2048 pixels on their longest edge; the original remains untouched. Browser image decoding handles orientation. Decode and unsupported-format errors are shown. Very large images still require a full decode and can exceed device memory.

Photos are never intentionally sent to a server, written to storage, or logged. Analysis is optional and happens in a worker on the device. The first detector run downloads model files from Hugging Face and its CDN; browser caching may help later runs but offline use is not guaranteed. The server hosting the app receives ordinary asset requests, and Hugging Face can see ordinary model download request information. On a production build, a browser network check of a synthetic fixture showed only GET requests for model assets and local runtime assets during analysis, with no photo upload observed; this is a focused observation, not an independent security audit.

Difference uses absolute RGB channel deltas in a shared canvas up to 1000 pixels on the longest side, using the bounded previews. Different dimensions are rejected and equal dimensions do not guarantee alignment. Threshold suppresses small per-channel changes; opacity blends the difference over B. Lighting, compression, cropping, conventional editing, or AI can cause differences. The visualization is not an AI manipulation mask.

Inspect displays fields read from the original bytes by exifr, grouped by source where the parser supplies a group, including available EXIF, XMP, IPTC and container fields, with separate missing and parse-error states. Values are not translated into human-readable labels. GPS parsing is disabled. A missing field is not evidence of AI. Content Credentials (C2PA) are **unavailable**, not absent: the official [c2pa-web browser SDK](https://github.com/contentauth/c2pa-js/tree/main/packages/c2pa-web) was identified but integration and trust validation were not completed. Even a valid signature would not prove depicted events are real.

## Detector and limitations

The optional detector is [onnx-community/ai-image-detect-distilled-ONNX](https://huggingface.co/onnx-community/ai-image-detect-distilled-ONNX), pinned to `7f067e23521eeb6d6525221af82c613fb746aaff`; its model card and [upstream weights](https://huggingface.co/jacoballessio/ai-image-detect-distilled) are MIT-tagged. Transformers.js and ONNX Runtime Web are Apache-2.0 and MIT respectively. The quantized weight file is 15,258,532 bytes, downloaded rather than redistributed here. The config labels index 0 `fake` and 1 `real`; preprocessing resizes to 224×224, scales by 1/255, then normalizes each channel with mean and standard deviation 0.5. This implementation uses WASM, including when WebGPU exists, for a single predictable browser path. Model files are revision-pinned; runtime files are bundled. Cancellation terminates the worker and retry starts a new one.

The model card describes distilled Midjourney and Stable Diffusion training and reports unverified metrics, with internally inconsistent comparisons. Scores are raw model outputs, **not calibrated probabilities** or proof that an image is authentic or AI-generated. The model cannot identify what changed or validate provenance. Unknown image distributions, edits and compression can mislead it. No thresholds, accuracy claims or localization claims are made here.

Two generated 64×48 graphic fixtures were smoke-tested in Chromium on the local machine: original returned `real 0.8435 / fake 0.1565`, and altered returned `real 0.7923 / fake 0.2077`. These are neither photographs nor a benchmark; no false-positive/negative or performance claims follow. A broader, appropriately licensed evaluation across authentic photos, generated images, partial edits, conventional adjustments, and recompressed/resized images is still needed.

Other candidates checked: [CommunityForensics ONNX](https://huggingface.co/onnx-community/CommunityForensics-DeepfakeDet-ViT-ONNX) revision `f9fc6516b37cd7d1bec3b94847b3682ce97249f0` is MIT-tagged and has a 36,969,938-byte quantized model, 440×440 resizing and 384 crop settings; its config exposes one class without an explicit label map, so output interpretation was not verified. [UniversalFakeDetect](https://github.com/WisconsinAIVision/UniversalFakeDetect) has MIT-licensed repository code and uses a CLIP ViT-L/14 backbone plus classifier; separate weight terms, complete size, browser conversion, preprocessing and output mapping were not verified, so it was not integrated. No third-party weights are committed.

Photo Battle, C2PA verification, manual/automatic alignment, WebGPU acceleration, broader fixtures and research extensions are deferred. The project code is MIT licensed; third-party dependencies and weights retain their own licenses.
