// The sparrow engine's WebAssembly (nest-pack's src/sparrow/wasm.js: base64, MIT for sparrow, MPL-2.0 for jagua-rs; see
// THIRD-PARTY.md), decoded once, for the workers: each gets a copy in its first message (pack-worker.js).
// (by its path: nest-pack's package exports only its API and its worker)
import { WASM } from "../node_modules/nest-pack/src/sparrow/wasm.js";

let bytes = null;
export function engineBytes() {
  if (!bytes) {
    const text = atob(WASM);
    bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  }
  return bytes;
}
