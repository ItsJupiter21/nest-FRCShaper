// The big job (nest-pack's 171-plate demo, 342 copies on 3000 × 1500 sheets: a 1,038 KB export and 227,052 points as checked)
// in the window, with the real check worker. Its layout is a fixture: packing it takes half a minute.
import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { bigExport, bigLayout, body, buttons, LIMITS, overLimit, pointsIn, pressWindow, input, output, until, withPlates, worldsOf } from "./nest-world.js";

const loadNest = worldsOf(afterEach);

test("a 171-plate job: all of it within the documented limits, checked off the page; Debug, DXF and Apply have all of it", { timeout: 60_000 }, async () => {
  const text = bigExport();
  const layout = bigLayout();
  assert.ok(text.length > 1_000_000);
  const world = await loadNest(withPlates(text, { packer: "stub" }));
  await world.pressKey("nest");
  world.packing().best(layout, { sheets: 3, tries: 12 });
  // (the longest stretch the page's thread was held while the layout was checked and drawn)
  let held = 0, last = performance.now();
  const beat = setInterval(() => {
    held = Math.max(held, performance.now() - last);
    last = performance.now();
  }, 5);
  await until(() => buttons(world).includes("apply"), 30_000, "the checked layout");
  clearInterval(beat);
  assert.ok(held < 250, `the page was held for ${held.toFixed(0)} ms`);
  assert.match(body(world), /^All 342 parts on 3 sheets\n\d+% packed, \d+ mm free on the last sheet\. /);

  await until(() => output(world), 5000, "Debug");
  const spec = world.window.raw;
  assert.equal(overLimit(spec), null);
  assert.ok(pointsIn(spec.drawing) < LIMITS.points / 2);
  assert.equal(spec.drawing.shapes.filter((s) => s.kind === "polygon").length, 342);
  assert.equal(input(world), text); // all of it, to copy
  assert.deepEqual(JSON.parse(output(world)), layout);
  assert.deepEqual(world.notes, []); // nothing was refused

  await pressWindow(world, "dxf");
  assert.equal(world.downloads[0].name, "Plates - 3 sheets.dxf");
  assert.match(world.downloads[0].data, /AC1015/);
  assert.ok(world.workers.some((w) => w.kind === "check" && w.asked.includes("dxf")));
  await pressWindow(world, "apply");
  assert.deepEqual(JSON.parse(world.features[0].params.layout), layout);
});
