// The "Nest on sheets" line as a person uses it, on the test kit's fake (nest-world.js).
import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { worldsOf, body, SHEET } from "./nest-world.js";

const load = worldsOf(afterEach);
const loadNest = (opts) => load({ sheets: [SHEET], ...opts });
const labels = async (world) => (await world.visibleLines()).map((l) => l.label);
const sheetLayouts = (world) => world.features.filter((f) => f.type === "sheetLayout");
const SHEET_LAYOUT_REF = `dc45956bd159c37926df1355b::v7e02d774cac3725d376d13a8::e8a49a6a50e89a4b2bb7633dc::m${"0".repeat(24)}#sheetLayout`;
const V35_REF = SHEET_LAYOUT_REF.replace("7e02d774cac3725d376d13a8", "d138e20c9f0faae49cf18c91");
const OLDER_REF = SHEET_LAYOUT_REF.replace("7e02d774cac3725d376d13a8", "250ce61dd52d8d20a03ae2b0");
const OLDEST_REF = SHEET_LAYOUT_REF.replace("7e02d774cac3725d376d13a8", "7f27235ec38971792cdf279d");

test("the line: its title follows the picked part's thickness, in the person's units", async () => {
  let world = await loadNest({ units: "mm" });
  await world.select(["hf1"]);
  assert.deepEqual(await labels(world), ["Nest every 6.35 mm part on sheets"]);
  world = await loadNest({ units: "in" });
  await world.select(["hf1"]);
  assert.deepEqual(await labels(world), ["Nest every 0.25 in part on sheets"]);
  const [line] = await world.visibleLines();
  assert.deepEqual(line.pills.map((p) => p.id), ["sheet"]);
  assert.equal(line.pills[0].options[0].label, "Usual");
});

test("the line with several picks, a part that isn't flat, and different thicknesses", async () => {
  const world = await loadNest();
  await world.select(["hf1", "hp2"]);
  const [line] = await world.visibleLines();
  assert.equal(line.label, "Nest on sheets");
  assert.deepEqual(line.pills[0].options.map((o) => o.label), ["These 2 parts", "All 6.35 mm thick"]);
  await world.select(["hf1", "hf3"]);
  assert.deepEqual(await labels(world), ["Nest on sheets: Block isn't flat"]);
  await world.select(["hf1", "hf4"]);
  assert.deepEqual(await labels(world), ["Nest on sheets: the parts aren't all the same thickness"]);
  await world.clickLine("nest");
  assert.match(world.notes.at(-1), /The parts aren't all the same thickness\./);
  assert.equal(world.features.length, 0);
});

test("the line only comes up in Part Studios for laying out, and follows its switches", async () => {
  const extrudes = Array.from({ length: 10 }, (_, i) => ({ handle: `hx${i}`, name: `Extrude ${i + 1}`, type: "extrude", suppressed: false, params: {} }));
  let world = await loadNest({ features: extrudes });
  await world.select(["hf1"]);
  assert.deepEqual(await labels(world), []);
  await world.setSettings({ featureLimit: "under20" });
  assert.deepEqual(await labels(world), ["Nest every 6.35 mm part on sheets"]);
  world = await loadNest({ features: [{ handle: "hc", name: "Origin Cube", type: "originCube", suppressed: false, params: {} }] });
  await world.select(["hf1"]);
  assert.deepEqual(await labels(world), []);
  await world.setSettings({ noOriginCube: false });
  assert.equal((await labels(world)).length, 1);
  await world.setSettings({ line: false });
  assert.deepEqual(await labels(world), []);
});

test("several picked parts go in as Sheet layout's parts; 'All … thick' as a thickness", async () => {
  const world = await loadNest({ exportText: "" });
  await world.select(["hf1", "hf2"]);
  await world.clickLine("nest");
  assert.deepEqual(sheetLayouts(world)[0].params.items, [{ part: "hp1", copies: 1 }, { part: "hp2", copies: 1 }]);
  assert.equal(sheetLayouts(world)[0].params.pick, "PICK");
  // no parts listed: the window says why
  assert.match(body(world), /^Sheet layout 1 has no parts yet\. Pick some, then press ↻\./);
  await world.clickLine("nest", { parts: "all" });
  assert.equal(sheetLayouts(world)[1].params.pick, "THICKNESS");
});

test("no saved sheets yet: Enter opens the panel on a new one", async () => {
  const world = await load({ exportText: "" });
  await world.select(["hf1"]);
  const [line] = await world.visibleLines();
  assert.deepEqual(line.pills.map((p) => [p.id, p.options.map((o) => o.label)]), [["sheet", ["New…"]]]);
  await world.clickLine("nest");
  assert.equal(sheetLayouts(world).length, 0);
  assert.equal(world.panel.raw.title, "Saved sheets");
});

test("Onshape refuses Nest's reference: the toolbar's Sheet layout; refused too: the message", async () => {
  let world = await loadNest({ exportText: "", refuse: (ref) => ref.includes("::") });
  await world.select(["hf1"]);
  await world.clickLine("nest");
  assert.deepEqual(world.refs, [SHEET_LAYOUT_REF, V35_REF, OLDER_REF, OLDEST_REF, "Sheet layout"]);
  assert.equal(sheetLayouts(world).length, 1);
  world = await loadNest({ refuse: () => true });
  await world.select(["hf1"]);
  await world.clickLine("nest");
  assert.equal(world.notes.at(-1), "Couldn't add Sheet layout: Feature has invalid type. You can insert Sheet layout yourself and press Shift+M.");
  world = await loadNest({ exportText: "" });
  await world.setSettings({ linkedRef: "My sheet layout" });
  await world.select(["hf1"]);
  await world.clickLine("nest");
  assert.deepEqual(world.refs, ["My sheet layout"]);
});

test("the line shows even when FRCShaper asks `when` before on(\"selection\") came (the docs don't order them)", async () => {
  const world = await loadNest();
  world.selection = ["hf2"]; // no on("selection") yet
  // the line shows at once (its first title), and is drawn again with its title once worked out
  assert.deepEqual(await labels(world), ["Nest on sheets"]);
  assert.deepEqual(await labels(world), ["Nest every 6.35 mm part on sheets"]);
});

test("Nest's references are full ones, as ps.addTool takes them; an older version is tried when the newest is refused", async () => {
  const world = await loadNest({ exportText: "", refuse: (ref) => ref !== OLDER_REF });
  await world.select(["hf1"]);
  await world.clickLine("nest");
  assert.deepEqual(world.refs, [SHEET_LAYOUT_REF, V35_REF, OLDER_REF]);
  // (one from before Parts in holes and Common-line cutting would refuse them)
  const { params } = sheetLayouts(world)[0];
  assert.deepEqual(["partsInHoles", "commonLine", "zones", "noGoZones"].filter((k) => k in params), []);
  for (const ref of [SHEET_LAYOUT_REF, V35_REF, OLDER_REF, OLDEST_REF]) assert.match(ref, /^d[0-9a-f]{24}::v[0-9a-f]{24}::e[0-9a-f]{24}::m[0-9a-f]{24}#sheetLayout$/);
  assert.equal(sheetLayouts(world).length, 1);
});

test("an older version is tried too when FRCShaper couldn't add the newest at all", async () => {
  const world = await loadNest({ refuse: (ref) => ref !== OLDER_REF && "Onshape didn't take that version of the feature: it wasn't found" });
  await world.select(["hf1"]);
  await world.clickLine("nest");
  assert.deepEqual(world.refs, [SHEET_LAYOUT_REF, V35_REF, OLDER_REF]);
  assert.equal(sheetLayouts(world).length, 1);
});

test("an insert that fails for another reason isn't tried again with another reference", async () => {
  let world = await loadNest({ refuse: () => "a feature dialog is open" });
  await world.select(["hf1"]);
  await world.clickLine("nest");
  assert.equal(world.refs.length, 1);
  assert.equal(world.notes.at(-1), "Close the open dialog or sketch in Onshape, then try again.");
  world = await loadNest({ refuse: () => "Onshape took too long" });
  await world.select(["hf1"]);
  await world.clickLine("nest");
  assert.equal(world.refs.length, 1);
  assert.match(world.notes.at(-1), /^Couldn't add Sheet layout: Onshape took too long\./);
  world = await loadNest({ refuse: (ref) => ref.includes("::") || "a sketch is open" });
  await world.select(["hf1"]);
  await world.clickLine("nest");
  assert.equal(world.refs.length, 5); // the toolbar's is the last, whatever it says
  assert.equal(world.notes.at(-1), "Close the open dialog or sketch in Onshape, then try again.");
});

test("the person changes their units: the next selection's line is in them", async () => {
  const world = await loadNest({ units: "mm" });
  await world.select(["hf1"]);
  world.units = "in";
  await world.select(["hf2"]);
  assert.deepEqual(await labels(world), ["Nest every 0.25 in part on sheets"]);
});

test("a Sheet layout built before its export can be read: it is waited for", async () => {
  const world = await loadNest();
  const list = world.api.vars.list;
  let reads = 0;
  world.api.vars.list = async () => (++reads < 3 ? [] : list());
  await world.select(["hf1"]);
  await world.clickLine("nest");
  assert.ok(reads >= 3);
  assert.match(body(world), /^Laying out…|^All /);
});

test("a read of the Part Studio that fails is tried again; when it keeps failing the window says why", async () => {
  const world = await loadNest();
  const list = world.api.vars.list;
  let reads = 0;
  world.api.vars.list = async () => {
    if (++reads < 3) throw new Error("vars.list: no answer");
    return list();
  };
  await world.pressKey("nest");
  assert.equal(reads, 3);
  assert.doesNotMatch(body(world), /Couldn't read/);
  world.api.vars.list = async () => {
    throw new Error("vars.list: no answer");
  };
  await world.pressKey("nest");
  assert.match(body(world), /Couldn't read .* from Onshape \(variables: no answer\)/);
});

test("a part whose shape can't be read yet isn't called \"not flat\", and is read again", async () => {
  const world = await loadNest();
  const real = world.outlines;
  let fails = 2;
  let calls = 0;
  world.outlines = new Proxy(real, {
    get(o, k) {
      calls++;
      if (fails-- > 0) throw new Error("its buffers aren't uploaded yet");
      return o[k];
    },
  });
  await world.select(["hf1"]);
  await new Promise((r) => setTimeout(r, 1300));
  assert.deepEqual(await labels(world), ["Nest every 6.35 mm part on sheets"]);
  assert.equal(calls, 3);
});

test("a shape that stays unreadable says why, and the next pick asks again", async () => {
  const world = await loadNest();
  const real = world.outlines;
  world.outlines = new Proxy(real, {
    get() {
      throw new Error("its buffers aren't uploaded yet");
    },
  });
  await world.select(["hf1"]);
  await new Promise((r) => setTimeout(r, 2800));
  const [label] = await labels(world);
  assert.match(label, /couldn't read .*shape \(.*buffers aren't uploaded yet/);
  world.outlines = real;
  await world.select([]);
  await world.select(["hf1"]);
  assert.deepEqual(await labels(world), ["Nest every 6.35 mm part on sheets"]);
});
