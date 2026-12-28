// The packing as the mod runs it: nest-pack's startNesting with the mod's worker (src/gen/pack-worker.js, as compute.worker
// would run it) and the engine's WebAssembly passed in its first message. Real threads, in Node.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { parseExport, startNesting, checkLayout } from "nest-pack";
import { packWorker } from "../src/gen/pack-worker.js";
import { engineBytes } from "../src/engine-bytes.js";
import { withSettings } from "../src/logic.js";
import { webWorker } from "./web-worker.js";

const SAMPLE = readFileSync(new URL("./fixtures/sample-export.json", import.meta.url), "utf8");

function nest(text, { bytes = engineBytes(), quietMs = 1500 } = {}) {
  const { data, error } = parseExport(withSettings(text, { partsInHoles: true }));
  assert.equal(error, undefined);
  const bests = [];
  const run = startNesting(data, {
    seed: text,
    quietMs,
    workers: 2,
    createWorker: () => {
      const w = webWorker(packWorker);
      if (bytes) w.postMessage({ nestWasm: bytes });
      return w;
    },
    onBest: (b) => bests.push(b),
  });
  return { data, run, bests };
}

test("the workers pack with the sparrow engine, from the bytes the mod passes in", { timeout: 60_000 }, async () => {
  const { data, run, bests } = nest(SAMPLE);
  const r = await run.done;
  assert.ok(r.layout, "a layout");
  assert.ok(bests.length >= 1);
  assert.equal(bests.at(-1).engine, "sparrow");
  assert.deepEqual(checkLayout(data, r.layout).problems, []);
  assert.equal(r.stopped, false); // ended by itself: nothing better within quietMs
});

test("parts in holes reach the engine (the export didn't say, so the setting is added as nest-layout 4)", () => {
  const data = withSettings(SAMPLE, { partsInHoles: true });
  assert.equal(data.format, "nest-layout 4");
  assert.equal(data.settings.partsInHoles, true);
  assert.equal(parseExport(data).error, undefined);
});

test("a worker without the engine fails the run instead of falling back to SVGnest", { timeout: 30_000 }, async () => {
  const { run } = nest(SAMPLE, { bytes: null });
  await assert.rejects(run.done, /engine|WebAssembly/);
});

test("broken bytes: WebAssembly can't be made, and the run fails", { timeout: 30_000 }, async () => {
  const { run } = nest(SAMPLE, { bytes: new Uint8Array([0, 97, 115, 109, 9, 9]) });
  await assert.rejects(run.done, /WebAssembly can't run/);
});
