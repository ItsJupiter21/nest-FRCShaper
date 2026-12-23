// Window updates FRCShaper refuses: the packing goes on, and what wasn't refused still shows. Only onClose is a closed window.
// The packing workers are stand-ins (nest-world.js); the check worker is the real one.
import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { body, buttons, pressWindow, SAMPLE, SAMPLE_LAYOUT, section, until, withPlates, worldsOf } from "./nest-world.js";

const loadNest = worldsOf(afterEach);
const open = async () => {
  const world = await loadNest(withPlates(SAMPLE, { packer: "stub" }));
  await world.pressKey("nest");
  return world;
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const refusals = (world) => world.notes.filter((n) => /no such thing/.test(n)).length;
const layout = async (world) => {
  world.packing().best(SAMPLE_LAYOUT);
  await until(() => buttons(world).includes("apply"), 10_000, "the text and buttons");
};

test("the drawing refused: the text, buttons and Debug still show, the text says so, and it isn't sent again", async () => {
  const world = await open();
  world.refuse = (c) => (c.drawing?.shapes.length ? "no such thing" : null);
  await layout(world);
  await until(() => /The drawing couldn't be shown here\./.test(body(world)), 5000, "the text to say so");
  await until(() => section(world, "output").body !== "No layout yet.", 5000, "Debug");
  assert.equal(world.window.raw.drawing.shapes.length, 0); // not an older layout's
  await pause(700); // (a few ticks)
  assert.equal(refusals(world), 1);
  assert.ok(world.live("pack").length >= 2, "still packing");
  assert.ok(world.log.some((l) => /drawing was refused/.test(l)));
  // the next layout's drawing goes through
  world.refuse = null;
  world.packing().best(SAMPLE_LAYOUT, { tries: 5 });
  await until(() => world.window.raw.drawing.shapes.length > 0, 10_000, "the drawing");
  await until(() => !/couldn't be shown/.test(body(world)), 5000, "the text without it");
  await pressWindow(world, "apply");
  assert.deepEqual(JSON.parse(world.features[0].params.layout), SAMPLE_LAYOUT);
});

test("Debug refused: the text, buttons and drawing still show, and Copy still copies", async () => {
  const world = await open();
  world.refuse = (c) => (c.sections?.length ? "no such thing" : null);
  await layout(world);
  await until(() => world.window.raw.drawing.shapes.length > 0, 5000, "the drawing");
  await until(() => /Debug couldn't be shown here\./.test(body(world)), 5000, "the text to say so");
  await pressWindow(world, "copyInput");
  assert.equal(world.clipboard, SAMPLE);
  assert.ok(world.live("pack").length >= 2, "still packing");
});

test("every update refused for a while: it packs on, asks seldom, and catches up; a button press shows at once", { timeout: 20_000 }, async () => {
  const world = await open();
  world.refuse = () => "no such thing";
  world.packing().best(SAMPLE_LAYOUT);
  await pause(1500);
  assert.equal(refusals(world), 1, "one try, not one every tick");
  assert.ok(world.live("pack").length >= 2, "still packing");
  assert.equal(world.live("check").length, 1);
  assert.ok(world.log.some((l) => /text was refused/.test(l)));
  world.refuse = null;
  await until(() => buttons(world).includes("apply"), 5000, "the window to catch up by itself");
  await until(() => world.window.raw.drawing.shapes.length > 0, 5000, "the drawing");

  world.refuse = () => "no such thing";
  await until(() => refusals(world) === 2, 2000, "another refusal");
  world.refuse = null;
  await pressWindow(world, "stop");
  await until(() => /Stopped\./.test(body(world)), 1000, "Stopped.");
});

test("the window itself refused: nothing packs or checks unseen, and the key opens it later", async () => {
  const world = await loadNest(withPlates(SAMPLE, { packer: "stub" }));
  world.refuse = () => "no such thing";
  await world.pressKey("nest");
  assert.equal(world.window, null);
  assert.deepEqual(world.live(), []);
  world.refuse = null;
  await world.pressKey("nest");
  await layout(world);
});

test("closed while an update is on its way: it stays closed, and nothing runs on", async () => {
  const world = await open();
  world.packing().best(SAMPLE_LAYOUT);
  await until(() => buttons(world).includes("apply"), 10_000, "a layout");
  world.packing().best(SAMPLE_LAYOUT, { tries: 3 });
  const n = world.updates.length;
  await world.close("window");
  await pause(600);
  assert.equal(world.window, null);
  assert.deepEqual(world.live(), []);
  assert.ok(world.updates.length <= n + 1, "no more updates");
});
