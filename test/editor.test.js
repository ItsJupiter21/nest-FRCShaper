// Saved sheets as a person uses them: the panel, the line's Sheet pill, a file uploaded on FRCShaper's settings page.
import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { checkLayout, parseExport, toDxf } from "nest-pack";
import { readFileSync } from "node:fs";
import { worldsOf, withPlates, pressWindow, buttons, until } from "./nest-world.js";

const loadNest = worldsOf(afterEach);
/** The Sheet layouts with no-go zones: V36 takes them as JSON, V35 as rows. */
const V36 = "7e02d774cac3725d376d13a8";
const V35 = "d138e20c9f0faae49cf18c91";
const PC = { format: "nest-sheet 1", name: "PC sheet", width: 1000, height: 600, zones: [{ kind: "strip", side: "right", depth: 200 }] };
const PLAIN = { format: "nest-sheet 1", name: "Offcut", width: 700, height: 500, zones: [] };
const field = (world, id) => world.panel.raw.fields.find((f) => f.id === id);
/** The one name the panel shows: a new sheet's Name (or one being renamed), else the saved one chosen in the list. */
const shownName = (world) => {
  const list = field(world, "which");
  return field(world, "name")?.value ?? list.options.find((o) => o.id === list.value).label;
};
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
    { ...PC, margin: 10, spacing: 10, partsInHoles: true, commonLine: false, zones: [PC.zones[0], { kind: "circle", x: 20, y: 25, diameter: 20, repeat: { count: 4, stepX: 150, stepY: 0 } }] },
  ]);
  await world.select(["hf1"]);
  assert.deepEqual((await pill(world)).options.map((o) => [o.id, o.label]), [["saved:PC sheet", "PC sheet"], ["new:1", "New…"]]);
});

test("one name at a time: a saved sheet's is in the list; ✎ shows its Name to change, and again leaves it as it was", async () => {
  const world = await editor();
  const names = () => world.panel.raw.fields.map((f) => f.id).filter((id) => id === "which" || id === "name");
  assert.deepEqual(names(), ["which", "name"]); // a new one: the list says New…
  await world.press("panel", "save", { name: "PC" });
  assert.deepEqual(names(), ["which"]);
  assert.equal(field(world, "which").button.label, "✎"); // beside the name
  await world.press("panel", "rename");
  assert.deepEqual(names(), ["name"]);
  await world.press("panel", "rename", { name: "Wrong" });
  assert.deepEqual([names(), shownName(world)], [["which"], "PC"]);
  await world.press("panel", "save");
  assert.deepEqual(world.storage.sheets.map((s) => s.name), ["PC"]);
  await world.press("panel", "rename");
  await world.press("panel", "save", { name: "PC 2" });
  assert.deepEqual([names(), shownName(world), world.storage.sheets.map((s) => s.name)], [["which"], "PC 2", ["PC 2"]]);
});

test("the panel's boxes: the sheet's own values, and the no-go zones with their buttons", async () => {
  const world = await editor();
  const boxes = () => {
    const { fields, buttons } = world.panel.raw;
    return [...fields, ...buttons].reduce((all, x) => ({ ...all, [x.group ?? ""]: [...(all[x.group ?? ""] ?? []), x.id] }), {});
  };
  assert.deepEqual(boxes()["No-go zones"], ["add", "remove", "drawing"]);
  await world.press("panel", "add", { name: "A" });
  assert.deepEqual(boxes(), {
    "": ["which", "name", "set", "save", "copy", "drop"],
    Sheet: ["width", "height", "margin", "spacing", "holes", "common"],
    "No-go zones": ["zone", "kind", "side", "depth", "add", "remove", "drawing"],
  });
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
  assert.equal(shownName(world), "PC sheet");
  await world.press("panel", "rename");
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
  assert.equal(shownName(world), "Offcut");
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

test("a sheet with zones goes into V36 as JSON, into V35 as rows when V36 is refused, never into one from before them", async () => {
  const ROWS = [{ zoneKind: "STRIP", zoneSide: "RIGHT", zoneDepth: "200 mm" }];
  const nested = async (refuse, more = {}, linkedRef = "") => {
    const world = await loadNest({ exportText: "", refuse });
    await upload(world, [{ ...PC, ...more }]);
    await world.setSettings({ linkedRef });
    await world.select(["hf1"]);
    await world.clickLine("nest", { sheet: "saved:PC sheet" });
    return world;
  };
  const params = (world) => inserted(world)[0].params;
  let world = await nested(() => false);
  assert.deepEqual([world.refs.length, world.refs[0].includes(V36), "zones" in params(world)], [1, true, false]);
  assert.deepEqual(JSON.parse(params(world).noGoZones), PC.zones);
  world = await nested((ref) => ref.includes(V36));
  assert.deepEqual([world.refs.length, world.refs[1].includes(V35), "noGoZones" in params(world)], [2, true, false]);
  assert.deepEqual(params(world).zones, ROWS);
  world = await nested(() => true);
  assert.equal(world.refs.length, 2); // not the older versions, nor the toolbar's
  assert.equal(inserted(world).length, 0);
  assert.match(world.notes.at(-1), /Couldn't add Sheet layout/);
  // (the person's own copy may be of either: V36 still takes the rows)
  world = await nested(() => false, { partsInHoles: false }, "My sheet layout");
  assert.deepEqual([world.refs, params(world).zones, params(world).partsInHoles], [["My sheet layout"], ROWS, false]);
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

test("a new sheet starts with the size in the old own sheet setting, and in inches with 3/8 in", async () => {
  const world = await loadNest({ exportText: "", units: "in" });
  await world.setSettings({ ownSheet: [{ w: 600, h: 1200 }] });
  await world.select(["hf1"]);
  await world.clickLine("nest");
  assert.deepEqual(["width", "height", "spacing"].map((id) => field(world, id).value), [600, 1200, 9.525]);
  await world.press("panel", "save", { name: "Mine" });
  assert.deepEqual([inserted(world)[0].params.width, inserted(world)[0].params.distance], ["600 mm", "9.525 mm"]);
});

async function fresh(opts = {}, items = [PC]) {
  const world = await loadNest({ exportText: "", ...opts });
  await upload(world, items);
  await world.select(["hf1", "hf2"]);
  await world.clickLine("nest", { sheet: `new:${items.length}` });
  return world;
}
const saveLabel = (world) => world.panel.raw.buttons.find((b) => b.id === "save").label;

test("New…: the panel on a new sheet; Save and nest saves it and puts it in", async () => {
  for (const items of [[PC], []]) {
    const world = await fresh({}, items);
    assert.equal(inserted(world).length, 0);
    assert.deepEqual([field(world, "name").value, field(world, "margin").value, saveLabel(world)], ["", 10, "Save and nest"]);
    await world.press("panel", "save", { name: "Wood", width: 1200, height: 800, spacing: 4.2 });
    assert.deepEqual(world.storage.sheets.map((s) => s.name), [...items.map((s) => s.name), "Wood"]);
    const { params } = inserted(world)[0];
    assert.deepEqual([params.width, params.height, params.distance, params.margin, params.items.length], ["1200 mm", "800 mm", "4.2 mm", "10 mm", 2]);
    assert.equal(world.panel, null);
    // the next time the line starts on it, also for FRCShaper's memory: the New… picked then has another id
    await world.select(["hf2"]);
    const next = await pill(world);
    assert.deepEqual([next.default, next.options.at(-1).id], ["saved:Wood", `new:${items.length + 1}`]);
  }
});

test("New…: what can't be saved is said, and nothing goes in; what couldn't go in is still saved", async () => {
  const world = await fresh({ refuse: () => "a feature dialog is open" });
  await world.press("panel", "save", { name: "Wood", spacing: "" });
  assert.match(world.panel.raw.body, /Not saved: Part gap is empty/);
  assert.equal(world.storage.sheets.length, 1);
  await world.press("panel", "save", { name: "Wood", spacing: 5 });
  assert.match(world.notes.at(-1), /Close the open dialog/);
  assert.equal(world.storage.sheets.length, 2);
  assert.deepEqual([inserted(world).length, saveLabel(world)], [0, "Save and nest"]);
});

test("New…: in another tab, or opened with ▭, Save only saves", async () => {
  const world = await fresh();
  await world.goTo("assembly");
  assert.equal(saveLabel(world), "Save");
  await world.press("panel", "save", { name: "Wood" });
  assert.deepEqual([inserted(world).length, world.storage.sheets.length], [0, 2]);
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
  assert.deepEqual(options.map((o) => o.label), ["PC", "Wood"]);
  for (const o of options) await world.clickLine("nest", { sheet: o.id });
  const got = inserted(world).map((f) => [f.params.width, f.params.noGoZones && JSON.parse(f.params.noGoZones).length]);
  assert.deepEqual(got, [["1000 mm", 1], ["1200 mm", undefined]]);
});

test("a set made in the panel: the same Shared file name puts sheets in one file; Remove this sheet asks once more", async () => {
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
  assert.equal(shownName(world), "PC");
  assert.ok(world.panel.raw.buttons.length <= 6);
});

test("storage is full: said, and what was being changed is still there", async () => {
  const world = await editor();
  world.storage.other = "x".repeat(100 * 1024 - 60);
  await world.press("panel", "save", { name: "PC", set: "Team" });
  assert.match(world.panel.raw.body, /Couldn't save it: .*full/);
  assert.equal(shownName(world), "PC");
});

test("a sheet's own edge margin, spacing and parts in holes go in; one without them gets what a new one starts with", async () => {
  const world = await loadNest({ exportText: "" });
  await upload(world, [{ ...PLAIN, margin: 0, spacing: 9.525, partsInHoles: false }, { ...PLAIN, name: "Plain" }]);
  await world.select(["hf1"]);
  await world.clickLine("nest", { sheet: "saved:Offcut" });
  await world.clickLine("nest", { sheet: "saved:Plain" });
  const got = inserted(world).map((f) => [f.params.margin, f.params.distance, f.params.partsInHoles]);
  assert.deepEqual(got, [["0 mm", "9.525 mm", false], ["10 mm", "10 mm", true]]);
});

test("a saved sheet has all its own values, and an older one gets them when it is saved again", async () => {
  const world = await loadNest(withPlates("", { exportText: "" }));
  await upload(world, [PLAIN]);
  await world.pressKey("nest");
  await world.press("window", "sheets");
  assert.deepEqual(["margin", "spacing", "holes", "common"].map((id) => field(world, id).value), [10, 10, true, false]);
  await world.press("panel", "save", { margin: 0, spacing: 6, holes: false });
  const { margin, spacing, partsInHoles, commonLine } = world.storage.sheets[0];
  assert.deepEqual([margin, spacing, partsInHoles, commonLine], [0, 6, false, false]);
  await world.press("panel", "save", { spacing: "" });
  assert.match(world.panel.raw.body, /Not saved: Part gap is empty/);
});

test("common-line cutting: a sheet's own goes in with its kerf, or the usual one", async () => {
  const world = await loadNest({ exportText: "" });
  await upload(world, [{ ...PLAIN, commonLine: true, kerf: 4 }, { ...PLAIN, name: "B", commonLine: true }, { ...PLAIN, name: "C" }]);
  await world.select(["hf1"]);
  for (const sheet of ["saved:Offcut", "saved:B", "saved:C"]) await world.clickLine("nest", { sheet });
  assert.deepEqual(inserted(world).map((f) => [f.params.commonLine, f.params.kerf]), [
    [true, "4 mm"], [true, "0.2 mm"], [false, undefined],
  ]);
});

test("common-line cutting in the panel: its Kerf shows while it is on, and goes with it", async () => {
  const world = await editor();
  await world.type("panel", { name: "A", common: true });
  assert.equal(field(world, "kerf").value, 0.2);
  await world.press("panel", "save", { kerf: 4 });
  assert.deepEqual([world.storage.sheets[0].commonLine, world.storage.sheets[0].kerf], [true, 4]);
  await world.type("panel", { common: false });
  assert.equal(field(world, "kerf"), undefined);
  await world.press("panel", "save");
  assert.deepEqual([world.storage.sheets[0].commonLine, world.storage.sheets[0].kerf], [false, undefined]);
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
  assert.equal(shownName(world), "PC job");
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
  assert.match(world.panel.raw.body, /"clamps\.dxf": replace the no-go zones here, or add to them\?/);
  const ids = () => world.panel.raw.buttons.filter((b) => b.group === "No-go zones").map((b) => b.id);
  assert.deepEqual(ids(), ["replace", "addto", "dontadd"]);
  assert.equal(world.panel.raw.buttons.find((b) => b.id === "save").disabled, true);
  await world.type("panel", { depth: 90 }); // (the question stays)
  assert.match(world.panel.raw.body, /replace the no-go zones/);
  await world.press("panel", "addto");
  assert.deepEqual(ids(), ["add", "remove", "drawing"]);
  assert.match(world.panel.raw.body, /Added "clamps\.dxf": 1 zone/);
  assert.equal(field(world, "diameter").value, 25);
  assert.equal(world.storage.sheets, undefined, "not saved until Save");
  await world.press("panel", "save");
  assert.deepEqual(world.storage.sheets[0].zones.map((z) => z.kind), ["strip", "circle"]);
  world.nextPick = { file: { name: "x.dxf", data: "hello" } };
  await world.press("panel", "drawing");
  assert.match(world.panel.raw.body, /"x\.dxf" wasn't added\./);
  // Cancel leaves the zones, Replace takes the old ones out
  const pressed = async (id) => {
    world.nextPick = { file: { name: "clamps.dxf", data: dxf } };
    await world.press("panel", "drawing");
    await world.press("panel", id);
    await world.press("panel", "save");
    return world.storage.sheets[0].zones.map((z) => z.kind);
  };
  assert.deepEqual(await pressed("dontadd"), ["strip", "circle"]);
  assert.deepEqual(await pressed("replace"), ["circle"]);
});

test("From a drawing…: a sheet without zones gets them without a question; a drawing waiting goes when another sheet is chosen", async () => {
  const world = await editor();
  const dxf = ["0", "SECTION", "2", "ENTITIES", "0", "CIRCLE", "8", "0", "10", "50", "20", "20", "40", "12.5", "0", "ENDSEC", "0", "EOF"].join("\n");
  world.nextPick = { file: { name: "clamps.dxf", data: dxf } };
  await world.press("panel", "drawing", { name: "A" });
  assert.equal(field(world, "diameter").value, 25);
  await world.press("panel", "save");
  world.nextPick = { file: { name: "clamps.dxf", data: dxf } };
  await world.press("panel", "drawing");
  await world.type("panel", { which: "new" });
  assert.deepEqual(world.panel.raw.buttons.filter((b) => b.group).map((b) => b.id), ["add", "remove", "drawing"]);
  assert.deepEqual(world.storage.sheets[0].zones.length, 1);
});
