// The Nest window as a person uses it, on the test kit's fake (nest-world.js), with real packing and check workers.
import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { worldsOf, pressWindow, body, buttons, until, sheetLayoutFeature, SAMPLE, SAMPLE_LAYOUT, withPlates } from "./nest-world.js";

const loadNest = worldsOf(afterEach);

test("Shift+M: a warning outside a Part Studio; the window's notes when there's nothing to pack", async () => {
  let world = await loadNest({ tab: "assembly" });
  await world.pressKey("nest");
  assert.equal(world.notes.at(-1), "Open a Part Studio with a Sheet layout feature to nest its parts.");
  assert.equal(world.window, null);

  world = await loadNest();
  await world.pressKey("nest");
  assert.match(body(world), /^Add a Sheet layout feature to this Part Studio, then press ↻\./);

  world = await loadNest({
    features: [sheetLayoutFeature("hs1", "Sheet layout 1", "")],
    variables: [{ handle: "hs1", name: "sheetLayout", value: "{ not json" }],
  });
  await world.pressKey("nest");
  assert.match(body(world), /^Sheet layout 1's export can't be read: /);
});

test("a Sheet layout that is laid out: Lay out again empties its layout (one Ctrl+Z) and packs its export", { timeout: 60_000 }, async () => {
  const world = await loadNest({
    features: [sheetLayoutFeature("hs1", "Sheet layout 1", '{"placements":[]}')],
    variables: [{ handle: "hs1", name: "sheetLayout", value: "" }],
  });
  await world.pressKey("nest");
  assert.match(body(world), /^Sheet layout 1 is laid out, and every part is as it was laid out\./);
  assert.ok(buttons(world).includes("relayout"));
  const undo = world.undoSteps;
  await pressWindow(world, "relayout");
  assert.equal(world.features[0].params.layout, "");
  assert.equal(world.undoSteps, undo + 1);
  assert.match(body(world), /^Laying out…|^All /);
  await until(() => buttons(world).includes("apply"), 30_000, "a layout");
});

test("two Sheet layouts: a picker, starting on the one with an export; suppressed ones left out", { timeout: 60_000 }, async () => {
  const world = await loadNest({
    features: [
      sheetLayoutFeature("hs1", "Sheet layout 1", '{"placements":[]}'),
      sheetLayoutFeature("hs2", "Sheet layout 2", ""),
      { ...sheetLayoutFeature("hs3", "Sheet layout 3", ""), suppressed: true },
    ],
    variables: [
      { handle: "hs1", name: "sheetLayout", value: "" },
      { handle: "hs2", name: "sheetLayout2", value: SAMPLE },
    ],
  });
  await world.pressKey("nest");
  const [picker] = world.window.raw.fields;
  assert.deepEqual(picker.options.map((o) => o.label), ["Sheet layout 1", "Sheet layout 2"]);
  assert.equal(picker.value, "hs2");
  await world.window.raw.onChange({ feature: "hs1" });
  assert.match(body(world), /^Sheet layout 1 is laid out/);
});

test("closing the window (× or Esc) stops the packing: onClose", { timeout: 60_000 }, async () => {
  const world = await loadNest({ features: [sheetLayoutFeature("hs1", "Plates", "")], variables: [{ handle: "hs1", name: "sheetLayout", value: SAMPLE }] });
  await world.pressKey("nest");
  await until(() => world.workers.length >= 2, 5000, "the workers");
  assert.ok(world.workers.every((w) => !w.terminated));
  await world.close("window");
  assert.equal(world.window, null);
  assert.ok(world.workers.every((w) => w.terminated));
  // opened again: it reads again and packs again
  await world.pressKey("nest");
  assert.match(body(world), /^Laying out…|^All /);
});

test("closed and opened again, or ↻, with the same export: the layout found stays, stopped", async () => {
  const world = await loadNest(withPlates(SAMPLE, { packer: "stub" }));
  await world.pressKey("nest");
  world.packing().best(SAMPLE_LAYOUT);
  await until(() => buttons(world).includes("apply"), 10_000, "a layout");
  await world.close("window");
  await world.pressKey("nest");
  assert.ok(buttons(world).includes("apply") && buttons(world).includes("again"));
  assert.match(body(world), / Stopped\./);
  await pressWindow(world, "read");
  assert.ok(buttons(world).includes("apply"));
  await pressWindow(world, "dxf"); // (its check worker starts again)
  assert.equal(world.downloads.length, 1);
});
