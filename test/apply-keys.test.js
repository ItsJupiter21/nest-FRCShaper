// Apply's button, its key and what stops it, on the test kit's fake (nest-world.js), packing for real.
import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { worldsOf, pressWindow, body, buttons, until, sheetLayoutFeature, SAMPLE } from "./nest-world.js";

const loadNest = worldsOf(afterEach);

test("the person's edit while Apply waits: Onshape refuses, and the window says why", { timeout: 90_000 }, async () => {
  const world = await loadNest({ features: [sheetLayoutFeature("hs1", "Plates", "")], variables: [{ handle: "hs1", name: "sheetLayout", value: SAMPLE }] });
  await world.pressKey("nest");
  await until(() => buttons(world).includes("apply"), 60_000, "a layout");
  const update = world.api.ps.update;
  world.api.ps.update = async () => {
    throw new Error("Nest: a feature dialog is open");
  };
  await pressWindow(world, "apply");
  assert.match(body(world), /Close the open dialog or sketch in Onshape, then Apply again\./);
  world.api.ps.update = update;
});

test("Apply is off until there's a layout, and Enter presses it; ↻ in the title bar reads again", { timeout: 90_000 }, async () => {
  const world = await loadNest({ features: [sheetLayoutFeature("hs1", "Plates", "")], variables: [{ handle: "hs1", name: "sheetLayout", value: SAMPLE }] });
  await world.pressKey("nest");
  const apply = () => world.window.raw.buttons.find((b) => b.id === "apply");
  assert.equal(apply().key, "Enter");
  assert.equal(world.window.raw.buttons[0].id, "apply"); // the main button
  if (!buttons(world).includes("apply")) {
    await assert.rejects(pressWindow(world, "apply"), /off/);
    assert.equal(world.window.raw.buttons.find((b) => b.id === "dxf").disabled, true);
  }
  await until(() => buttons(world).includes("apply"), 60_000, "a layout");
  await pressWindow(world, "apply"); // what Enter does: the button with key "Enter", as the person's click
  assert.ok(JSON.parse(world.features[0].params.layout).placements.length);
  assert.match(body(world), /\nApplied\./);
  assert.deepEqual(world.window.raw.titleButtons.map((b) => [b.id, b.label]), [["sheets", "▭"], ["read", "↻"]]);
  world.variables[0].value = "{ not json";
  await pressWindow(world, "read");
  assert.match(body(world), /^Plates's export can't be read: /);
});
