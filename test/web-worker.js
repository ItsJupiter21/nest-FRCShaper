// A browser-like Worker in Node (worker_threads) for one function's body, as frcshaper.compute.worker(fn) gives one:
// the test kit runs its compute.worker in the test's own thread, so these tests use this. The body runs as a classic script with `self`,
// `self.onmessage` and `postMessage`, as in a browser's worker.
import { Worker as NodeWorker } from "node:worker_threads";

export function webWorker(fn) {
  const source = `
    const { parentPort } = require("node:worker_threads");
    globalThis.self = globalThis;
    globalThis.postMessage = (m, transfer) => parentPort.postMessage(m, transfer);
    let handler = null;
    Object.defineProperty(globalThis, "onmessage", { get: () => handler, set: (f) => { handler = f; }, configurable: true });
    parentPort.on("message", (data) => handler && handler({ data }));
    (${fn.toString()})();
  `;
  const w = new NodeWorker(source, { eval: true });
  const web = {
    onmessage: null,
    onerror: null,
    postMessage: (m, transfer) => w.postMessage(m, transfer),
    terminate: () => void w.terminate(),
  };
  w.on("message", (data) => web.onmessage?.({ data }));
  w.on("error", (e) => web.onerror?.({ message: e.message }));
  w.unref();
  return web;
}
