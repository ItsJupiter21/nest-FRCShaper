// Stands in for nest-pack's src/sparrow/wasm.js (the sparrow engine's WebAssembly, as base64) in the worker's bundle only.
// The worker gets the engine's bytes from the mod in its first message instead (pack-worker.js): its function body is
// copied into each worker, so 1.5 MB in it would be copied up to 16 times, and there is no import.meta.url to load a file by.
export const WASM = "";
