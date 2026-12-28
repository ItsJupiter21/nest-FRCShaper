// Saved sheets as a person uses them: the panel, the line's Sheet pill, a file uploaded on FRCShaper's settings page.
import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { checkLayout, parseExport, toDxf } from "nest-pack";
import { readFileSync } from "node:fs";
import { worldsOf, withPlates, pressWindow, buttons, until } from "./nest-world.js";

const loadNest = worldsOf(afterEach);
/** The newest Sheet layout: the one with no-go zones. */
const V35 = "d138e20c9f0faae49cf18c91";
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
  assert.deepEqual(world.panel.raw.fields.map((f) => f.id), ["which", "name", "set", "width", "height", "margin", "spacing", "holes", "common"]);
  await world.type("panel", { name: "PC sheet" });
  await world.press("panel", "add", { name: "PC sheet" });
  assert.equal(field(world, "depth").value, 100);
  await world.type("panel", { depth: 200 });
  await world.press("panel", "add", { depth: 200 });
  await world.type("panel", { kind: "circle" });
  assert.deepEqual(world.panel.raw.fields.slice(9).map((f) => f.id), ["zone", "kind", "x", "y", "diameter", "repeat"]);
  await world.type("panel", { repeat: true });
  await world.press("panel", "save", { x: 20, count: 4, stepX: 150 });
  assert.match(world.panel.raw.body, /Saved\./);
  assert.deepEqual(world.storage.sheets, [
    { ...PC, zones: [PC.zones[0], { kind: "circle", x: 20, y: 25, diameter: 20, repeat: { count: 4, stepX: 150, stepY: 0 } }] },
  ]);
  await world.select(["hf1"]);
  assert.deepEqual((await pill(world)).options.map((o) => [o.id, o.label]), [["saved:PC sheet", "PC sheet · 1000 × 600, 2 no-go zones"], ["custom", "Custom…"]]);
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

test("a sheet with zones goes into the newest Sheet layout as rows, never into one from before them", async () => {
  let world = await loadNest({ exportText: "", refuse: (ref) => ref.includes(V35) });
  await upload(world, [PC]);
  await world.select(["hf1"]);
  await world.clickLine("nest", { sheet: "saved:PC sheet" });
  assert.equal(world.refs.length, 1); // not the older versions, nor the toolbar's
  assert.equal(inserted(world).length, 0);
  assert.match(world.notes.at(-1), /Couldn't add Sheet layout/);
  world = await loadNest({ exportText: "" });
  await upload(world, [PC]);
  await world.select(["hf1"]);
  await world.clickLine("nest", { sheet: "saved:PC sheet" });
  await world.setSettings({ linkedRef: "My sheet layout", partsInHoles: false });
  await world.clickLine("nest", { sheet: "saved:PC sheet" });
  assert.deepEqual(world.refs.map((ref) => ref.includes(V35)), [true, false]);
  for (const f of inserted(world)) assert.deepEqual(f.params.zones, [{ zoneKind: "STRIP", zoneSide: "RIGHT", zoneDepth: "200 mm" }]);
  assert.deepEqual(inserted(world).map((f) => f.params.partsInHoles), [true, false]);
});

test("Sheet layout went in but exports no zones: nothing is packed", async () => {
  const world = await loadNest(); // its export (SAMPLE) has none
  await upload(world, [PC]);
  await world.select(["hf1"]);
  await world.clickLine("nest", { sheet: "saved:PC sheet" });
  assert.match(world.notes.at(-1), /without all of "PC sheet"'s no-go zones/);
  assert.equal(world.window, null);
  assert.equal(world.live("pack").length, 0);
});

test("the person's own sheet and their default stay: in the pill without saved sheets, else in Custom…", async () => {
  const world = await loadNest();
  await world.setSettings({ ownSheet: [{ w: 600, h: 1200 }], sheet: "own" });
  await world.select(["hf1"]);
  assert.equal((await pill(world)).default, "own");
  await upload(world, [PC]);
  await world.select(["hf2"]);
  await world.clickLine("nest", { sheet: "custom" });
  const f = card(world).raw.fields.find((x) => x.id === "sheet");
  assert.equal(f.value, "own");
  assert.equal(f.options.length, 9);
  assert.ok(!f.options.some((o) => o.id.startsWith("saved:")));
});

const card = (world) => world.cards.at(-1);
const inCard = (world) => Object.fromEntries(card(world).raw.fields.map((f) => [f.id, f.value]));
async function custom(opts = {}) {
  const world = await loadNest({ exportText: "", ...opts });
  await upload(world, [PC]);
  await world.setSettings({ margin: 7 });
  await world.select(["hf1", "hf2"]);
  await world.clickLine("nest", { sheet: "custom" });
  return world;
}

test("Custom…: Enter on the line puts nothing in yet; the card's Enter does, with all four", async () => {
  const world = await custom();
  assert.equal(inserted(world).length, 0);
  assert.deepEqual(inCard(world), { sheet: "1000x600", spacing: 10, margin: 7, partsInHoles: true, commonLine: false, kerf: 0.2 });
  const { title } = card(world).raw;
  await world.pressEnter(title, { sheet: "4x8ft", spacing: 4.2, margin: 0 });
  const { params } = inserted(world)[0];
  assert.deepEqual([params.width, params.height, params.distance, params.margin, params.items.length], ["96 in", "48 in", "4.2 mm", "0 mm", 2]);
  assert.equal("zones" in params, false);
  assert.equal(world.cards.length, 0);
  // the next time: that sheet and spacing, and the settings' margin
  await world.clickLine("nest", { sheet: "custom" });
  assert.deepEqual(inCard(world), { sheet: "4x8ft", spacing: 4.2, margin: 7, partsInHoles: true, commonLine: false, kerf: 0.2 });
});

test("Custom… in inches: 3/8 in, exactly", async () => {
  const world = await custom({ units: "in" });
  await world.press(card(world).raw.title, "nest");
  assert.equal(inserted(world)[0].params.distance, "9.525 mm");
});

test("Custom…: a number left empty is said, and nothing goes in", async () => {
  const world = await custom();
  await world.press(card(world).raw.title, "nest", { spacing: "", margin: "" });
  assert.match(card(world).raw.body, /Part gap and Margin are empty or out of range/);
  assert.equal(inserted(world).length, 0);
});

test("Custom…: when nothing could go in, the card is back with what was filled in", async () => {
  const world = await custom({ refuse: () => "a feature dialog is open" });
  await world.press(card(world).raw.title, "nest", { sheet: "2x4ft", spacing: 3, margin: 1 });
  assert.match(world.notes.at(-1), /Close the open dialog/);
  assert.deepEqual(inCard(world), { sheet: "2x4ft", spacing: 3, margin: 1, partsInHoles: true, commonLine: false, kerf: 0.2 });
  assert.equal(world.cards.length, 1);
  await world.press(card(world).raw.title, "nest", { partsInHoles: false });
  assert.equal(inserted(world).length, 0);
  assert.equal(inCard(world).partsInHoles, false);
});

test("Custom…: one card at a time, and what storage has is checked", async () => {
  const world = await custom();
  world.storage.custom = { sheet: "gone", spacing: "wide" };
  await world.clickLine("nest", { sheet: "custom" });
  assert.equal(world.cards.length, 1);
  assert.deepEqual(inCard(world), { sheet: "1000x600", spacing: 10, margin: 7, partsInHoles: true, commonLine: false, kerf: 0.2 });
});

test("all the way: a saved sheet with a blocked side and four clamps is packed clear of them, and applied", { timeout: 60_000 }, async () => {
  // Sheet layout's own export for these zones (nest-pack's featurescript, run by a local FeatureScript interpreter)
  const exportText = readFileSync(new URL("./fixtures/zones-export.json", import.meta.url), "utf8");
  const world = await loadNest({ exportText });
  const clamps = { kind: "circle", x: 60, y: 20, diameter: 8, repeat: { count: 4, stepX: 220, stepY: 0 } };
  await upload(world, [{ ...PC, zones: [...PC.zones, clamps] }]);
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
  await world.select(["hf1"]);
  const options = (await pill(world)).options.slice(0, 2);
  assert.deepEqual(options.map((o) => o.label), ["PC · 1000 × 600, 1 no-go zone", "Wood · 1200 × 800"]);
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

test("a sheet's own edge margin, spacing and parts in holes go in; one without them takes the settings and the usual spacing", async () => {
  const world = await loadNest({ exportText: "" });
  await upload(world, [{ ...PLAIN, margin: 0, spacing: 9.525, partsInHoles: false }, { ...PLAIN, name: "Plain" }]);
  await world.setSettings({ margin: 7, partsInHoles: true });
  await world.select(["hf1"]);
  await world.clickLine("nest", { sheet: "saved:Offcut" });
  await world.clickLine("nest", { sheet: "saved:Plain" });
  const got = inserted(world).map((f) => [f.params.margin, f.params.distance, f.params.partsInHoles]);
  assert.deepEqual(got, [["0 mm", "9.525 mm", false], ["7 mm", "10 mm", true]]);
});

test("the panel shows the margin and part gap a new layout gets; they are the sheet's own once changed", async () => {
  const world = await editor();
  assert.deepEqual([field(world, "margin").value, field(world, "spacing").value], [10, 10]);
  await world.press("panel", "save", { name: "A", margin: 10, spacing: 10 });
  assert.deepEqual(Object.keys(world.storage.sheets[0]), ["format", "name", "width", "height", "zones"]);
  await world.press("panel", "save", { margin: 0, spacing: 6, holes: "no" });
  const { margin, spacing, partsInHoles } = world.storage.sheets[0];
  assert.deepEqual([margin, spacing, partsInHoles], [0, 6, false]);
  await world.press("panel", "save", { spacing: "" });
  assert.match(world.panel.raw.body, /Not saved: Part gap is empty/);
  // back at the usual ones, they stay its own
  await world.press("panel", "save", { margin: 10, spacing: 10, holes: "setting" });
  const again = world.storage.sheets[0];
  assert.deepEqual([again.margin, again.spacing, "partsInHoles" in again], [10, 10, false]);
});

test("Custom…: the card goes when the person goes to another tab", async () => {
  const world = await custom();
  await world.goTo("assembly");
  assert.equal(world.cards.length, 0);
});

test("common-line cutting: a sheet's own goes in with its kerf, or the setting's; Custom… has it too", async () => {
  const world = await loadNest({ exportText: "" });
  await upload(world, [{ ...PLAIN, commonLine: true, kerf: 4 }, { ...PLAIN, name: "B", commonLine: true }, { ...PLAIN, name: "C" }]);
  await world.select(["hf1"]);
  await world.setSettings({ kerf: 3 });
  for (const sheet of ["saved:Offcut", "saved:B", "saved:C"]) await world.clickLine("nest", { sheet });
  await world.clickLine("nest", { sheet: "custom" });
  await world.press(card(world).raw.title, "nest", { commonLine: true, kerf: "" });
  assert.match(card(world).raw.body, /Kerf .*empty/);
  await world.press(card(world).raw.title, "nest", { commonLine: true, kerf: 6 });
  await world.clickLine("nest", { sheet: "custom" });
  await world.press(card(world).raw.title, "nest", { kerf: "" }); // (off: its kerf doesn't count)
  assert.deepEqual(inserted(world).map((f) => [f.params.commonLine, f.params.kerf]), [
    [true, "4 mm"], [true, "3 mm"], [false, undefined], [true, "6 mm"], [false, undefined],
  ]);
});

test("common-line cutting in the panel: Yes starts at the setting's kerf; back to the settings takes both off", async () => {
  const world = await editor();
  await world.setSettings({ kerf: 3 });
  await world.type("panel", { name: "A", common: "yes" });
  assert.equal(field(world, "kerf").value, 3);
  await world.press("panel", "save", { kerf: 4 });
  assert.deepEqual([world.storage.sheets[0].commonLine, world.storage.sheets[0].kerf], [true, 4]);
  await world.type("panel", { common: "setting" });
  await world.press("panel", "save");
  assert.deepEqual(Object.keys(world.storage.sheets[0]), ["format", "name", "width", "height", "zones"]);
});

test("common-line cutting all the way, beside a blocked side: shared cuts drawn, counted, in the DXF, and applied", { timeout: 60_000 }, async () => {
  const data = JSON.parse(readFileSync(new URL("./fixtures/zones-export.json", import.meta.url), "utf8"));
  Object.assign(data.settings, { commonLine: true, kerf: 0.2, check: `common 200;${data.settings.check}` });
  const exportText = JSON.stringify(data);
  const world = await loadNest(withPlates(exportText, { exportText }));
  await world.pressKey("nest");
  const cuts = () => world.window.raw.drawing.shapes.filter((s) => s.kind === "polyline");
  await until(() => buttons(world).includes("apply") && cuts().length, 40_000, "a layout with shared cuts");
  assert.match(JSON.stringify(world.window.raw.rows), /Shared cuts: \d+% less cutting/);
  await pressWindow(world, "apply");
  const layout = JSON.parse(world.features[0].params.layout);
  const parsed = parseExport(exportText).data;
  assert.deepEqual(checkLayout(parsed, layout).problems, []);
  assert.equal(layout.settings.check, data.settings.check);
  assert.match(toDxf(parsed, layout), /COMMON/);
});

test("Upload a sheet or job…: a nest-bench job's sheet is saved at once and shown; a bad file is said and nothing changes", async () => {
  const world = await editor();
  const job = { job: { name: "PC job" }, format: "nest-layout 4", units: "mm", parts: [{ id: "A" }],
    settings: { sheet: { width: 1000, height: 600, margin: 5 }, distance: 2, keepOut: [{ outline: [800, 600, 0, 800, 0, 0, 1000, 0, 0, 1000, 600, 0] }] } };
  world.nextPick = { file: { name: "job.json", data: JSON.stringify(job) } };
  await world.press("panel", "open");
  assert.match(world.panel.raw.body, /Added "PC job"/);
  assert.equal(field(world, "name").value, "PC job");
  assert.deepEqual(world.storage.sheets, [{ ...PC, name: "PC job", margin: 5, spacing: 2 }]);
  await world.select(["hf1"]);
  assert.equal((await pill(world)).options[0].id, "saved:PC job");
  world.nextPick = { file: { name: "x.json", data: "{}" } };
  await world.press("panel", "open");
  assert.match(world.panel.raw.body, /"x\.json" wasn't added\. It isn't a saved sheet or a nest-bench job/);
  assert.equal(world.storage.sheets.length, 1);
  world.nextPick = null; // closed
  await world.press("panel", "open");
  assert.equal(world.storage.sheets.length, 1);
});

test("a nest-bench job uploaded on the settings page is a sheet in the pill, and stored as one", async () => {
  const world = await loadNest(withPlates("", { exportText: "" }));
  await upload(world, [PLAIN, { format: "nest-layout 4", name: "PC job", job: { name: "PC job" }, units: "mm",
    settings: { sheet: { width: 1000, height: 600, margin: 5 }, distance: 2, keepOut: [{ outline: [800, 600, 0, 800, 0, 0, 1000, 0, 0, 1000, 600, 0] }] } }]);
  assert.deepEqual(world.storage.sheets, [PLAIN, { ...PC, name: "PC job", margin: 5, spacing: 2 }]);
  await world.select(["hf1"]);
  assert.deepEqual((await pill(world)).options.slice(0, 2).map((o) => o.id), ["saved:Offcut", "saved:PC job"]);
});

test("From a drawing…: a DXF's shapes are added to the sheet shown, and saved with it", async () => {
  const world = await editor();
  const dxf = ["0", "SECTION", "2", "ENTITIES", "0", "CIRCLE", "8", "0", "10", "50", "20", "20", "40", "12.5", "0", "ENDSEC", "0", "EOF"].join("\n");
  await world.press("panel", "add", { name: "PC" });
  world.nextPick = { file: { name: "clamps.dxf", data: dxf } };
  await world.press("panel", "drawing");
  assert.match(world.panel.raw.body, /Added "clamps\.dxf": 1 zone/);
  assert.equal(field(world, "diameter").value, 25);
  assert.equal(world.storage.sheets, undefined, "not saved until Save");
  await world.press("panel", "save");
  assert.deepEqual(world.storage.sheets[0].zones.map((z) => z.kind), ["strip", "circle"]);
  world.nextPick = { file: { name: "x.dxf", data: "hello" } };
  await world.press("panel", "drawing");
  assert.match(world.panel.raw.body, /"x\.dxf" wasn't added\./);
});
