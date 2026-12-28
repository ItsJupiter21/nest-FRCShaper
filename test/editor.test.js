// Saved sheets as a person uses them: the panel, the line's Sheet pill, a file uploaded on FRCShaper's settings page.
import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { checkLayout, parseExport } from "nest-pack";
import { readFileSync } from "node:fs";
import { worldsOf, withPlates, pressWindow, buttons, until } from "./nest-world.js";

const loadNest = worldsOf(afterEach);
const PC = { format: "nest-sheet 1", name: "PC sheet", width: 1000, height: 600, zones: [{ kind: "strip", side: "right", depth: 200 }] };
const PLAIN = { format: "nest-sheet 1", name: "Offcut", width: 700, height: 500, zones: [] };
const field = (world, id) => world.panel.raw.fields.find((f) => f.id === id);
const pill = async (world) => (await world.visibleLines())[0].pills.find((p) => p.id === "sheet");
const inserted = (world) => world.features.filter((f) => f.type === "sheetLayout");
/** As FRCShaper's settings page puts them in. */
async function upload(world, items) {
  world.storage.sheets = items;
  await world.setSettings({});
}
async function editor() {
  const world = await loadNest(withPlates("", { exportText: "" }));
  await world.pressKey("nest");
  await world.press("window", "sheets");
  return world;
}

test("making a sheet with zones: the panel's fields follow the zone, Save puts it in storage and in the pill", async () => {
  const world = await editor();
  assert.deepEqual(world.panel.raw.fields.map((f) => f.id), ["which", "name", "set", "width", "height", "ownMargin", "ownSpacing", "holes"]);
  await world.type("panel", { name: "PC sheet" });
  await world.press("panel", "add", { name: "PC sheet" });
  assert.equal(field(world, "depth").value, 100);
  await world.type("panel", { depth: 200 });
  await world.press("panel", "add", { depth: 200 });
  await world.type("panel", { kind: "circle" });
  assert.deepEqual(world.panel.raw.fields.slice(8).map((f) => f.id), ["zone", "kind", "x", "y", "diameter", "repeat"]);
  await world.type("panel", { repeat: true });
  await world.press("panel", "save", { x: 20, count: 4, stepX: 150 });
  assert.match(world.panel.raw.body, /Saved\./);
  assert.deepEqual(world.storage.sheets, [
    { ...PC, zones: [PC.zones[0], { kind: "circle", x: 20, y: 25, diameter: 20, repeat: { count: 4, stepX: 150, stepY: 0 } }] },
  ]);
  await world.select(["hf1"]);
  assert.deepEqual((await pill(world)).options.at(-1), { id: "saved:PC sheet", label: "PC sheet" });
});

test("choosing another zone shows its own numbers, and doesn't put the last one's in it", async () => {
  const world = await editor();
  await world.press("panel", "add", { name: "A" });
  await world.press("panel", "add", { depth: 200 });
  await world.type("panel", { depth: 30 });
  await world.type("panel", { zone: "z0", depth: 30 });
  assert.equal(field(world, "depth").value, 200);
  await world.type("panel", { zone: "z1", depth: 200 });
  assert.equal(field(world, "depth").value, 30);
});

test("a number left empty isn't saved as what it was", async () => {
  const world = await editor();
  await world.press("panel", "save", { name: "A", width: "" });
  assert.match(world.panel.raw.body, /Not saved: Width is empty or out of range/);
  assert.equal(world.storage.sheets, undefined);
});

test("rename, duplicate, remove a zone; a taken name is refused", async () => {
  const world = await loadNest(withPlates("", { exportText: "" }));
  await upload(world, [PC, PLAIN]);
  await world.pressKey("nest");
  await world.press("window", "sheets");
  assert.equal(field(world, "name").value, "PC sheet");
  await world.press("panel", "save", { name: "Offcut" });
  assert.match(world.panel.raw.body, /already have/);
  await world.press("panel", "save", { name: "PC" });
  assert.deepEqual(world.storage.sheets.map((s) => s.name), ["PC", "Offcut"]);
  await world.press("panel", "copy");
  await world.press("panel", "remove");
  await world.press("panel", "save");
  assert.deepEqual(world.storage.sheets.map((s) => [s.name, s.zones.length]), [["PC", 1], ["Offcut", 0], ["PC copy", 0]]);
  await world.press("panel", "files");
  assert.equal(world.settingsOpened, 1);
});

test("changes that aren't saved wait: over another sheet chosen, and over the panel closed", async () => {
  const world = await editor();
  await world.press("panel", "add"); // a new one, without a name yet
  await world.close("panel");
  await upload(world, [PC, PLAIN]);
  await world.press("window", "sheets");
  assert.equal(field(world, "which").value, "new");
  assert.equal(field(world, "depth").value, 100);
  await world.type("panel", { which: "s0" });
  await world.type("panel", { depth: 250 });
  await world.type("panel", { which: "s1" });
  assert.equal(field(world, "name").value, "Offcut");
  await world.type("panel", { which: "s0" });
  assert.equal(field(world, "depth").value, 250);
  assert.match(world.panel.raw.body, /aren't saved yet/);
  await world.press("panel", "copy");
  assert.match(world.panel.raw.body, /Save your new sheet first/);
  await world.type("panel", { which: "new" });
  assert.equal(field(world, "depth").value, 100);
  assert.deepEqual(world.storage.sheets, [PC, PLAIN]);
});

test("the settings page changes or removes the sheet shown: shown as it is now; removed, a new one", async () => {
  const world = await editor();
  await upload(world, [PC]);
  await world.type("panel", { which: "s0" });
  await upload(world, [{ ...PC, width: 1500 }]);
  assert.equal(field(world, "width").value, 1500);
  await upload(world, []);
  assert.deepEqual([field(world, "which").value, field(world, "name").value], ["new", ""]);
});

test("a sheet changed in another tab goes in with its zones as they are now", async () => {
  const world = await loadNest({ exportText: "" });
  await upload(world, [PC]);
  await world.setSettings({ linkedRef: "My sheet layout" });
  await world.select(["hf1"]);
  world.storage.sheets = [{ ...PC, zones: [{ ...PC.zones[0], depth: 300 }] }]; // (no on("settings") here)
  await world.clickLine("nest", { sheet: "saved:PC sheet" });
  assert.equal(inserted(world)[0].params.zones[0].zoneDepth, "300 mm");
});

test("an uploaded file that isn't right is told and not offered; the right ones are, and nothing stored is changed", async () => {
  const world = await loadNest();
  const items = [{ ...PC, width: 5 }, PLAIN];
  await upload(world, structuredClone(items));
  assert.match(world.notes.at(-1), /"PC sheet" can't be used as a sheet: Its width and height/);
  await world.select(["hf1"]);
  assert.deepEqual((await pill(world)).options.map((o) => o.id).filter((id) => id.startsWith("saved:")), ["saved:Offcut"]);
  assert.deepEqual(world.storage.sheets, items);
});

test("a saved sheet without zones goes in as before; one that is gone puts nothing in", async () => {
  const world = await loadNest({ exportText: "" });
  await upload(world, [PLAIN]);
  await world.select(["hf1"]);
  await world.clickLine("nest", { sheet: "saved:Offcut" });
  const { params } = inserted(world)[0];
  assert.deepEqual([params.width, params.height, "zones" in params], ["700 mm", "500 mm", false]);
  await world.clickLine("nest", { sheet: "saved:Gone" });
  assert.equal(inserted(world).length, 1);
});

test("a sheet with zones: refused while no released Sheet layout has them; into the person's own copy as rows", async () => {
  const world = await loadNest({ exportText: "" });
  await upload(world, [PC]);
  await world.select(["hf1"]);
  await world.clickLine("nest", { sheet: "saved:PC sheet" });
  assert.equal(world.refs.length, 0);
  assert.match(world.notes.at(-1), /need a newer Sheet layout/);
  await world.setSettings({ linkedRef: "My sheet layout", partsInHoles: false });
  await world.clickLine("nest", { sheet: "saved:PC sheet" });
  assert.deepEqual(inserted(world)[0].params.zones, [{ zoneKind: "STRIP", zoneSide: "RIGHT", zoneDepth: "200 mm" }]);
  assert.equal(inserted(world)[0].params.partsInHoles, false);
});

test("Sheet layout went in but exports no zones: nothing is packed", async () => {
  const world = await loadNest(); // its export (SAMPLE) has none
  await upload(world, [PC]);
  await world.setSettings({ linkedRef: "My sheet layout" });
  await world.select(["hf1"]);
  await world.clickLine("nest", { sheet: "saved:PC sheet" });
  assert.match(world.notes.at(-1), /without all of "PC sheet"'s no-go zones/);
  assert.equal(world.window, null);
  assert.equal(world.live("pack").length, 0);
});

test("the person's own sheet and their default stay as they were", async () => {
  const world = await loadNest();
  await world.setSettings({ ownSheet: [{ w: 600, h: 1200 }], sheet: "own" });
  await upload(world, [PC]);
  await world.select(["hf1"]);
  const p = await pill(world);
  assert.equal(p.default, "own");
  assert.deepEqual(p.options.slice(-2).map((o) => o.id), ["own", "saved:PC sheet"]);
});

test("all the way: a saved sheet with a blocked side and four clamps is packed clear of them, and applied", { timeout: 60_000 }, async () => {
  // Sheet layout's own export for these zones (nest-pack's featurescript, run by a local FeatureScript interpreter)
  const exportText = readFileSync(new URL("./fixtures/zones-export.json", import.meta.url), "utf8");
  const world = await loadNest({ exportText });
  const clamps = { kind: "circle", x: 60, y: 20, diameter: 8, repeat: { count: 4, stepX: 220, stepY: 0 } };
  await upload(world, [{ ...PC, zones: [...PC.zones, clamps] }]);
  await world.setSettings({ linkedRef: "My sheet layout" });
  await world.select(["hf1"]);
  await world.clickLine("nest", { sheet: "saved:PC sheet" });
  await until(() => buttons(world).includes("apply"), 40_000, "a layout");
  assert.ok(world.window.raw.drawing.shapes.some((s) => s.label === "No-go zone"));
  await pressWindow(world, "apply");
  const layout = JSON.parse(inserted(world)[0].params.layout);
  const { data } = parseExport(exportText);
  assert.deepEqual(checkLayout(data, layout).problems, []);
  // the feature tells by these that it was made for these zones
  assert.equal(layout.settings.check, JSON.parse(exportText).settings.check);
});

test("a set in one uploaded file: PC and Wood are each a choice, and go in with their own size and zones", async () => {
  const world = await loadNest({ exportText: "" });
  const { format, ...pc } = PC;
  await upload(world, [{ format, name: "Team sheets", sheets: [{ ...pc, name: "PC" }, { name: "Wood", width: 1200, height: 800, zones: [] }, { name: "Bad" }] }]);
  assert.match(world.notes.at(-1), /"Bad \(in Team sheets\)" can't be used/);
  await world.setSettings({ linkedRef: "My sheet layout" });
  await world.select(["hf1"]);
  const options = (await pill(world)).options.slice(-2);
  assert.deepEqual(options.map((o) => o.label), ["PC", "Wood"]);
  for (const o of options) await world.clickLine("nest", { sheet: o.id });
  const got = inserted(world).map((f) => [f.params.width, f.params.zones?.length]);
  assert.deepEqual(got, [["1000 mm", 1], ["1200 mm", undefined]]);
});

test("a set made in the panel: the same Set name puts sheets in one file; Remove this sheet asks once more", async () => {
  const world = await editor();
  await world.press("panel", "save", { name: "PC", set: "Team" });
  await world.press("panel", "copy");
  assert.equal(field(world, "set").value, "Team");
  await world.press("panel", "save", { name: "Wood", width: 1200 });
  assert.deepEqual(world.storage.sheets.map((x) => [x.name, x.sheets.map((s) => [s.name, s.width])]), [["Team", [["PC", 1000], ["Wood", 1200]]]]);
  await world.press("panel", "drop");
  assert.equal(world.storage.sheets[0].sheets.length, 2);
  await world.type("panel", { width: 1300 }); // anything else: asked again
  await world.press("panel", "drop");
  assert.equal(world.storage.sheets[0].sheets.length, 2);
  await world.press("panel", "drop");
  assert.deepEqual(world.storage.sheets[0].sheets.map((s) => s.name), ["PC"]);
  assert.equal(field(world, "name").value, "PC");
  assert.ok(world.panel.raw.buttons.length <= 6);
});

test("storage is full: said, and what was being changed is still there", async () => {
  const world = await editor();
  world.storage.other = "x".repeat(100 * 1024 - 60);
  await world.press("panel", "save", { name: "PC", set: "Team" });
  assert.match(world.panel.raw.body, /Couldn't save it: .*full/);
  assert.equal(field(world, "name").value, "PC");
});

test("a sheet's own edge margin, spacing and parts in holes go in; one without them takes the settings and the pill", async () => {
  const world = await loadNest({ exportText: "" });
  await upload(world, [{ ...PLAIN, margin: 0, spacing: 9.525, partsInHoles: false }, { ...PLAIN, name: "Plain" }]);
  await world.setSettings({ margin: 7, partsInHoles: true });
  await world.select(["hf1"]);
  // without the feature's Parts in holes box it can't be kept: not put in
  await world.clickLine("nest", { sheet: "saved:Offcut", spacing: "mm:3" });
  assert.match(world.notes.at(-1), /has its own Parts in holes, which needs a newer/);
  assert.equal(inserted(world).length, 0);
  await world.setSettings({ linkedRef: "My sheet layout" });
  await world.clickLine("nest", { sheet: "saved:Offcut", spacing: "mm:3" });
  await world.clickLine("nest", { sheet: "saved:Plain", spacing: "mm:3" });
  const got = inserted(world).map((f) => [f.params.margin, f.params.distance, f.params.partsInHoles]);
  assert.deepEqual(got, [["0 mm", "9.525 mm", false], ["7 mm", "3 mm", undefined]]);
});

test("they are set in the panel, and taken off again", async () => {
  const world = await editor();
  await world.type("panel", { ownMargin: true });
  assert.equal(field(world, "margin").value, 10);
  await world.type("panel", { ownSpacing: true });
  await world.press("panel", "save", { name: "A", margin: 0, spacing: 6, holes: "no" });
  const { margin, spacing, partsInHoles } = world.storage.sheets[0];
  assert.deepEqual([margin, spacing, partsInHoles], [0, 6, false]);
  await world.press("panel", "save", { spacing: "" });
  assert.match(world.panel.raw.body, /Not saved: Spacing is empty/);
  await world.type("panel", { ownMargin: false });
  await world.type("panel", { ownSpacing: false });
  await world.press("panel", "save", { holes: "setting" });
  assert.deepEqual(Object.keys(world.storage.sheets[0]), ["format", "name", "width", "height", "zones"]);
});
