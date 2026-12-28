// Packing for real, then Apply and the DXF, on the test kit's fake (nest-world.js).
import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { worldsOf, pressWindow, body, buttons, input, output, section, until, sheetLayoutFeature, SAMPLE, SHEET } from "./nest-world.js";

const loadNest = worldsOf(afterEach);
const sheetLayouts = (world) => world.features.filter((f) => f.type === "sheetLayout");
const SHEET_LAYOUT_REF = `dc45956bd159c37926df1355b::v7e02d774cac3725d376d13a8::e8a49a6a50e89a4b2bb7633dc::m${"0".repeat(24)}#sheetLayout`;
const SAMPLE_COPIES = JSON.parse(SAMPLE).parts.reduce((n, p) => n + p.copies, 0);

test("Enter on the line inserts Sheet layout (one Ctrl+Z, named Nest), opens Nest, and Apply writes the layout", { timeout: 90_000 }, async () => {
  const world = await loadNest({ sheets: [{ ...SHEET, width: 2438.4, height: 1219.2, spacing: 5 }] });
  await world.select(["hf1"]);
  await world.clickLine("nest");
  const [f] = sheetLayouts(world);
  assert.equal(world.refs[0], SHEET_LAYOUT_REF);
  assert.deepEqual(f.params, { pick: "THICKNESS", thickness: "6.35 mm", width: "2438.4 mm", height: "1219.2 mm", margin: "10 mm", distance: "5 mm", partsInHoles: true, commonLine: false, layout: "" });
  assert.equal(world.undoSteps, 1);
  assert.deepEqual(world.stepNames, ["Nest"]);
  assert.equal(world.window.raw.title, "Nest");
  // it packs at once
  await until(() => buttons(world).includes("apply"), 60_000, "a layout");
  assert.match(body(world), new RegExp(`^All ${SAMPLE_COPIES} parts on 1 sheet\\n\\d+% packed, \\d+ mm free on the sheet\\. [\\d,]+ tr(y|ies) in \\d+ s\\.`));
  assert.ok(world.window.raw.drawing.shapes.some((s) => s.kind === "polygon"));
  await pressWindow(world, "apply");
  const layout = JSON.parse(sheetLayouts(world)[0].params.layout);
  assert.equal(layout.placements.length, SAMPLE_COPIES);
  assert.equal(world.undoSteps, 2);
  assert.deepEqual(world.stepNames, ["Nest", "Nest"]);
  assert.deepEqual(world.tracked, { apply: 1 });
  await until(() => /Stopped at Apply\./.test(body(world)), 5000, "the run to end");
  // (a better layout may come in while Apply writes this one: check-worker.test.js)
  assert.match(body(world), /\nApplied\.( A better layout came in\. Apply again to use it\.)?(\n|$)/);
  assert.ok(buttons(world).includes("again"));
});

test("Stop, Lay out again, Download DXF, Debug; Apply refused on another tab", { timeout: 90_000 }, async () => {
  const world = await loadNest({ features: [sheetLayoutFeature("hs1", "Plates", "")], variables: [{ handle: "hs1", name: "sheetLayout", value: SAMPLE }] });
  await world.pressKey("nest");
  await until(() => buttons(world).includes("apply"), 60_000, "a layout");
  await pressWindow(world, "stop");
  await until(() => /Stopped\.$/m.test(body(world)), 5000, "Stopped.");
  await pressWindow(world, "dxf");
  assert.equal(world.downloads[0].name, "Plates - 1 sheet.dxf");
  assert.match(world.downloads[0].data, /AC1015/);
  assert.deepEqual(world.tracked, { dxf: 1 });
  assert.equal(section(world, "debug").title, "Debug");
  assert.deepEqual(section(world, "debug").boxes.map((b) => b.label), ["Input (the export)", "Output (the best layout so far)"]);
  assert.ok(!section(world, "debug").open); // starts closed
  assert.equal(input(world), SAMPLE);
  assert.ok(JSON.parse(output(world)).placements.length);
  await world.goTo("assembly");
  await pressWindow(world, "apply");
  assert.match(body(world), /Go back to the Part Studio with the Sheet layout to apply\./);
  assert.equal(world.features[0].params.layout, "");
  await world.goTo("partStudio");
  await pressWindow(world, "again");
  assert.match(body(world), /^Laying out…/);
});

test("Apply says so when Onshape is still building after the wait", { timeout: 90_000 }, async () => {
  const world = await loadNest({ features: [sheetLayoutFeature("hs1", "Plates", "")], variables: [{ handle: "hs1", name: "sheetLayout", value: SAMPLE }] });
  await world.pressKey("nest");
  await until(() => buttons(world).includes("apply"), 60_000, "a layout");
  const update = world.api.ps.update;
  world.api.ps.update = async (...a) => ({ ...(await update(...a)), status: null });
  await pressWindow(world, "apply");
  assert.match(body(world), /Applied, but Onshape is still building it\./);
});
