// The packing worker: nest-pack's worker.js (with the sparrow engine), plus one message before nest-pack's own:
// { nestWasm: Uint8Array }, the engine's WebAssembly, which the mod sends each worker it starts.
//
// sparrow.ready() (nest-pack) instantiates the engine from its WASM text; here that text is empty (wasm-none.js), so the
// engine is instantiated first, from the bytes, with the same glue (initSync keeps the first instance it made). If
// WebAssembly can't run in the worker, nest-pack would fall back to its older SVGnest engine: Nest doesn't want that, so
// the run fails instead ("The nesting couldn't run in this browser.").
import { initSync } from "../node_modules/nest-pack/src/sparrow/glue.js";
import "nest-pack/worker";

const nestPack = self.onmessage;
let engine = null; // null: no bytes yet; true: instantiated; an Error: it couldn't be
self.onmessage = (event) => {
  const m = event.data;
  if (m && m.nestWasm) {
    try {
      initSync({ module: m.nestWasm });
      engine = true;
    } catch (error) {
      engine = error instanceof Error ? error : new Error(String(error));
    }
    return;
  }
  if (m && m.role && engine !== true) {
    const why = engine ? `WebAssembly can't run in this worker: ${engine.message}` : "The worker didn't get the engine.";
    // (thrown outside the handler, so it reaches the Worker's onerror on the page and nest-pack's done rejects)
    setTimeout(() => {
      throw new Error(why);
    });
    return;
  }
  return nestPack(event);
};
