// The check worker in the window: only a layout that passed is shown and applied, the newest first, and it ends with the window.
// The packing workers are stand-ins (nest-world.js); the check worker is the real one.
import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { body, buttons, LIMITS, pressWindow, SAMPLE, SAMPLE_LAYOUT, section, until, withPlates, worldsOf } from "./nest-world.js";

const loadNest = worldsOf(afterEach);
const COPIES = JSON.parse(SAMPLE).parts.reduce((n, p) => n + p.copies, 0);
const without = (n) => ({ ...SAMPLE_LAYOUT, placements: SAMPLE_LAYOUT.placements.slice(n) });
// (a part 5 m to the right: off the sheet)
const wrong = { ...SAMPLE_LAYOUT, placements: SAMPLE_LAYOUT.placements.map((p, i) => (i ? p : { ...p, x: p.x + 5000 })) };
const open = async (more = {}) => {
  const world = await loadNest(withPlates(SAMPLE, { packer: "stub", ...more }));
  await world.pressKey("nest");
  return world;
};
const shown = (world) => buttons(world).includes("apply");
const checks = (world) => world.workers.filter((w) => w.kind === "check").flatMap((w) => w.asked.filter((t) => t === "check")).length;

test("a burst of layouts: the first and the newest are checked, and the newest is shown", async () => {
  const world = await open();
  for (let n = 1; n <= 8; n++) world.packing().best(without(n % 2), { tries: n });
  world.packing().best(SAMPLE_LAYOUT, { tries: 9 });
  await until(() => body(world).startsWith(`All ${COPIES} parts`), 10_000, "the newest");
  assert.equal(checks(world), 2);
});

test("a layout that fails the check is never shown or applied: the one before stays", async () => {
  const world = await open();
  world.packing().best(wrong);
  await until(() => /The layout can't be used: /.test(body(world)), 10_000, "why it isn't shown");
  assert.match(body(world), /^Laying out…/);
  assert.ok(!shown(world));
  await assert.rejects(pressWindow(world, "apply"), /off/);
  assert.equal(world.window.raw.drawing.shapes.length, 0);

  world.packing().best(SAMPLE_LAYOUT);
  await until(() => shown(world), 10_000, "a good one");
  assert.doesNotMatch(body(world), /can't be used/);
  world.packing().best(wrong);
  await until(() => /A newer layout isn't shown: /.test(body(world)), 10_000, "why the newer isn't shown");
  assert.ok(shown(world));
  await pressWindow(world, "apply");
  assert.deepEqual(JSON.parse(world.features[0].params.layout), SAMPLE_LAYOUT);
});

test("Stop with a layout still being checked: not \"No layout\", and it is shown once it passed", async () => {
  const world = await open();
  world.packing().best(SAMPLE_LAYOUT);
  await pressWindow(world, "stop");
  assert.doesNotMatch(body(world), /No layout/);
  await until(() => shown(world), 10_000, "the layout");
  assert.match(body(world), /^All .*\n.* Stopped\./);
});

test("a better layout after Apply says so; Lay out again starts without the old one", async () => {
  const world = await open();
  world.packing().best(without(1));
  await until(() => shown(world), 10_000, "a layout");
  // (one that is being checked when Apply is pressed comes back after it)
  world.packing().best(SAMPLE_LAYOUT);
  await pressWindow(world, "apply");
  assert.deepEqual(JSON.parse(world.features[0].params.layout), without(1));
  await until(() => /\nApplied\. A better layout came in\. Apply again to use it\.(\n|$)/.test(body(world)), 10_000, "the better one");
  assert.match(body(world), new RegExp(`^All ${COPIES} parts`));
  await pressWindow(world, "again");
  assert.match(body(world), /^Laying out…/);
  assert.doesNotMatch(body(world), /better/);
  assert.ok(!shown(world));
  await until(() => world.window.raw.drawing.shapes.length === 0 && section(world, "output").body === "No layout yet.", 5000, "an empty drawing");
});

test("closing the window ends the check worker too, also in the middle of a check; opened again it works", async () => {
  const world = await open();
  world.packing().best(SAMPLE_LAYOUT);
  assert.equal(world.live("check").length, 1);
  await world.close("window");
  assert.deepEqual(world.live(), []);
  await world.pressKey("nest");
  world.packing().best(SAMPLE_LAYOUT);
  await until(() => shown(world), 10_000, "a layout");
});

test("closing the window while a DXF is made: nothing is saved and nothing hangs", async () => {
  const world = await open();
  world.packing().best(SAMPLE_LAYOUT);
  await until(() => shown(world), 10_000, "a layout");
  const pressed = pressWindow(world, "dxf");
  await world.close("window");
  await pressed;
  assert.deepEqual(world.downloads, []);
  assert.deepEqual(world.live(), []);
});

test("with 16 threads, the packing and the check stay within 16 workers, run after run", async () => {
  const world = await open({ threads: 16 });
  for (let run = 0; run < 3; run++) {
    world.packing().best(SAMPLE_LAYOUT);
    await until(() => shown(world), 10_000, "a layout");
    assert.equal(world.live("pack").length, LIMITS.workers - 1);
    assert.equal(world.live("check").length, 1);
    await pressWindow(world, "stop");
    await until(() => buttons(world).includes("again"), 5000, "Lay out again");
    await pressWindow(world, "again");
  }
});

test("closed while ↻ still reads the Part Studio: it stays closed, and nothing packs", async () => {
  const world = await open();
  const features = world.api.ps.features;
  let go;
  const held = new Promise((r) => (go = r));
  world.api.ps.features = async () => (await held, features());
  const pressed = pressWindow(world, "read");
  await world.close("window");
  go();
  await pressed;
  await world.settle();
  assert.equal(world.window, null);
  assert.deepEqual(world.live(), []);
  world.api.ps.features = features;
  await world.pressKey("nest"); // the key still opens it
  assert.ok(world.window);
});

test("Lay out again while Apply is still out: the new run's first layout isn't \"a better one\"", async () => {
  const world = await open();
  world.packing().best(SAMPLE_LAYOUT);
  await until(() => shown(world), 10_000, "a layout");
  const update = world.api.ps.update;
  let go;
  const held = new Promise((r) => (go = r));
  world.api.ps.update = async (...args) => (await held, update(...args));
  const pressed = pressWindow(world, "apply");
  await until(() => buttons(world).includes("again"), 5000, "Lay out again");
  await pressWindow(world, "again");
  go();
  await pressed;
  assert.match(body(world), /^Laying out…[^]*\nApplied\.$/);
  world.packing().best(without(1));
  await until(() => shown(world), 10_000, "the new run's layout");
  assert.doesNotMatch(body(world), /better/);
  // what was applied is what was shown when Apply was pressed
  assert.deepEqual(JSON.parse(world.features[0].params.layout), SAMPLE_LAYOUT);
});
