// The person's own sheets with no-go zones: what a file may hold, and what Sheet layout gets for it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import * as S from "../src/sheets.js";
import { layoutRefs, linePills, sheetsOnOffer } from "../src/logic.js";

const PC = {
  format: S.SHEET_FORMAT,
  name: "PC sheet",
  width: 1000,
  height: 600,
  zones: [
    { kind: "strip", side: "right", depth: 200 },
    { kind: "circle", x: 20, y: 20, diameter: 16, repeat: { count: 4, stepX: 150, stepY: 0 } },
    { kind: "rectangle", x: 0, y: 550, width: 60, height: 50 },
  ],
};
const without = (key) => Object.fromEntries(Object.entries(PC).filter(([k]) => k !== key));

test("a right sheet is read as it is, without anything that doesn't belong in it", () => {
  assert.deepEqual(S.readSheet(PC), { sheet: PC });
  assert.deepEqual(S.readSheet({ ...PC, extra: 1, zones: [{ ...PC.zones[0], x: 5 }] }).sheet.zones, [PC.zones[0]]);
  assert.deepEqual(S.readSheet(without("zones")).sheet.zones, []);
});

test("every rule: a sheet that breaks one is refused, with what is wrong", () => {
  const zone = (z) => ({ ...PC, zones: [z] });
  const circle = { kind: "circle", x: 0, y: 0, diameter: 10 };
  const bad = [
    [null, /isn't a sheet/],
    [[], /isn't a sheet/],
    [{ ...PC, format: "nest-sheet 2" }, /isn't a sheet/],
    [without("name"), /name/],
    [{ ...PC, name: "  " }, /name/],
    [{ ...PC, name: "x".repeat(35) }, /name/],
    [{ ...PC, width: "1000" }, /width and height/],
    [{ ...PC, width: 49 }, /width and height/],
    [{ ...PC, height: 10_001 }, /width and height/],
    [{ ...PC, height: null }, /width and height/],
    [{ ...PC, zones: {} }, /aren't a list/],
    [{ ...PC, zones: Array(51).fill(circle) }, /more than 50/],
    [zone(null), /No-go zone 1: its kind/],
    [zone({ kind: "constructor" }), /its kind/],
    [zone({ kind: "strip", side: "middle", depth: 5 }), /its side/],
    [zone({ kind: "strip", side: "left", depth: 0 }), /its depth/],
    [zone({ kind: "circle", x: 0, y: 0 }), /its diameter/],
    [zone({ kind: "circle", y: 0, diameter: 5 }), /its place/],
    [zone({ kind: "rectangle", x: 0, y: 0, width: 5, height: -5 }), /its height/],
    [zone({ ...circle, repeat: 3 }), /repeat count/],
    [zone({ ...circle, repeat: { count: 2.5, stepX: 1, stepY: 0 } }), /repeat count/],
    [zone({ ...circle, repeat: { count: 101, stepX: 1, stepY: 0 } }), /repeat count/],
    [zone({ ...circle, repeat: { count: 2, stepX: 1 } }), /repeat steps/],
    [{ ...PC, zones: [circle, { kind: "strip", side: "up", depth: 5 }] }, /No-go zone 2/],
    [{ ...PC, zones: [{ kind: "strip", side: "left", depth: 800 }, PC.zones[0]] }, /cover the whole sheet/],
  ];
  for (const [v, why] of bad) {
    const r = S.readSheet(v);
    assert.equal(r.sheet, undefined, JSON.stringify(v)?.slice(0, 80));
    assert.match(r.problem, why);
  }
});

test("the stored list: a broken one or a second of the same name is told, the others stay", () => {
  const { sheets, broken } = S.readSheets([PC, { name: "Old", format: S.SHEET_FORMAT }, { ...PC, name: " PC sheet " }, 7]);
  assert.deepEqual(sheets, [PC]);
  assert.deepEqual(broken.map((b) => b.name), ["Old", "PC sheet", "A sheet without a name"]);
  assert.deepEqual(S.readSheets(null), { sheets: [], broken: [] });
});

test("putting one in: new, changed, renamed; a bad one or a taken name changes nothing", () => {
  const broken = { name: "Old" };
  const list = [PC, broken];
  assert.deepEqual(S.putSheet(list, { ...PC, name: "Alu" }).items.map((x) => x.name), ["PC sheet", "Old", "Alu"]);
  const renamed = S.putSheet(list, { ...PC, name: "PC 2" }, S.keyOf(PC)).items;
  assert.deepEqual([renamed.map((x) => x.name), renamed[1]], [["PC 2", "Old"], broken]);
  assert.match(S.putSheet(list, PC).problem, /already have/);
  assert.match(S.putSheet(list, { ...PC, name: "Old" }, S.keyOf(PC)).problem, /already have/);
  assert.match(S.putSheet(list, { ...PC, width: 1 }).problem, /width/);
  const full = Array.from({ length: S.MAX_SHEETS }, (_, i) => ({ ...PC, name: `S${i}` }));
  assert.match(S.putSheet(full, PC).problem, /room for 20/);
  assert.ok(S.putSheet(full, { ...PC, name: "S3" }, S.keyOf({ name: "S3" })).items);
  assert.deepEqual(list, [PC, broken]);
});

test("the Sheet pill holds all of them, with their whole ids (FRCShaper: 30 choices, ids of 40, labels of 60)", () => {
  const most = S.offered(Array.from({ length: S.MAX_SHEETS }, (_, i) => ({ ...PC, name: String(i >> 1).padStart(34, "x"), ...(i % 2 ? { set: "s".repeat(60) } : {}) })));
  assert.equal(new Set(most.map((o) => o.id)).size, S.MAX_SHEETS);
  assert.equal(new Set(most.map((o) => o.label)).size, S.MAX_SHEETS);
  const [pill] = linePills({ picks: 1, thickness: 5, units: "in", sheets: sheetsOnOffer([]), sheetDefault: "own", saved: most });
  assert.equal(pill.options.length, S.MAX_SHEETS + 1);
  assert.ok(pill.options.length <= 30);
  for (const o of pill.options) assert.ok(o.id.length <= 40 && o.label.length <= 60);
  assert.equal(pill.options.at(-1).id, "custom");
});

test("as Sheet layout's rows, and how many zones it exports for them", () => {
  assert.deepEqual(S.zoneRows(PC.zones), [
    { zoneKind: "STRIP", zoneSide: "RIGHT", zoneDepth: "200 mm" },
    { zoneKind: "CIRCLE", zoneX: "20 mm", zoneY: "20 mm", zoneDiameter: "16 mm", zoneRepeat: true, zoneCount: "4", zoneStepX: "150 mm", zoneStepY: "0 mm" },
    { zoneKind: "RECTANGLE", zoneX: "0 mm", zoneY: "550 mm", zoneWidth: "60 mm", zoneHeight: "50 mm", zoneRepeat: false },
  ]);
  assert.equal(S.exportedZones(PC.zones), 6);
  assert.equal(S.exportedZones([PC.zones[0], { ...PC.zones[0], depth: 50 }]), 1); // one per side
});

const common = readFileSync(new URL("../node_modules/nest-pack/featurescript/nestCommon.fs", import.meta.url), "utf8");
test("the rows' names are the FeatureScript's", { skip: !common.includes("NestZoneKind") && "this nest-pack is from before the no-go zones" }, () => {
  for (const row of S.zoneRows(PC.zones)) for (const id of Object.keys(row)) assert.match(common, new RegExp(`zone\\.${id} is|\\(zone\\.${id}, NEST_`), id);
  for (const k of [...Object.keys(S.KINDS), ...Object.keys(S.SIDES)]) assert.match(common, new RegExp(`^    ${k.toUpperCase()},?$`, "m"));
});

test("which Sheet layout: with zones only one that has them, never an older one or the toolbar's", () => {
  const released = [{ ref: "new", zones: true }, { ref: "old", zones: false }];
  const refs = (o) => layoutRefs({ released, linked: "", byName: "Sheet layout", zones: false, ...o }).map((r) => r.ref);
  assert.deepEqual(refs({}), ["new", "old", "Sheet layout"]);
  assert.deepEqual(refs({ zones: true }), ["new"]);
  assert.deepEqual(refs({ zones: true, released: [released[1]] }), []);
  assert.deepEqual(refs({ zones: true, linked: "mine" }), ["mine"]);
});

test("the drawing: the sheet, and every zone where it is", () => {
  const { shapes } = S.sheetDrawing(PC, 1);
  assert.equal(shapes.length, 1 + 1 + 4 + 1);
  assert.deepEqual(shapes[1].points, [800, 0, 1000, 0, 1000, 600, 800, 600]);
  assert.deepEqual(shapes.filter((s) => s.fill === "accent").map((s) => s.id), Array(4).fill("zone1"));
});

const { format, ...IN } = PC;
const WOOD = { name: "Wood", width: 1200, height: 800, zones: [] };
const TEAM = { format, name: "Team sheets", sheets: [IN, WOOD] };
const inTeam = (s) => S.keyOf({ ...s, set: "Team sheets" });
const names = (items) => items.map((x) => (x.sheets ? [x.name, ...x.sheets.map((s) => s.name)] : x.name));

test("a set: one item, every sheet in it a choice of its own, beside sheets in files of their own", () => {
  const { sheets, broken } = S.readSheets([TEAM, { ...PC, name: "Alu" }]);
  assert.deepEqual(broken, []);
  assert.deepEqual(sheets.map((s) => [s.set, s.name]), [["Team sheets", "PC sheet"], ["Team sheets", "Wood"], [undefined, "Alu"]]);
  assert.deepEqual(sheets[0].zones, PC.zones);
  assert.deepEqual(S.labelsOf(sheets), ["PC sheet", "Wood", "Alu"]);
});

test("a bad sheet in a set is told with the set's name, and the others of it stay", () => {
  const { sheets, broken } = S.readSheets([{ ...TEAM, sheets: [{ ...IN, width: 5 }, WOOD, 7, { ...WOOD, height: 700 }, { ...WOOD, name: "B", format: "nest-sheet 2" }] }]);
  assert.deepEqual(sheets.map((s) => [s.name, s.height]), [["Wood", 800]]);
  assert.deepEqual(broken.map((b) => b.name), ["PC sheet (in Team sheets)", "A sheet without a name (in Team sheets)", "Wood (in Team sheets)", "B (in Team sheets)"]);
  assert.match(broken[0].problem, /width and height/);
});

test("a set that isn't right: told, nothing of it offered", () => {
  for (const [set, why] of [
    [{ ...TEAM, format: "nest-sheet 2" }, /isn't a set of this version/],
    [{ ...TEAM, name: "" }, /needs a name/],
    [{ ...TEAM, name: "x".repeat(61) }, /needs a name/],
    [{ ...TEAM, sheets: [] }, /no sheets/],
    [{ ...TEAM, sheets: { 0: IN } }, /no sheets/],
    [{ ...TEAM, sheets: null }, /no sheets/],
  ]) {
    const r = S.readSheets([set, PC]);
    assert.deepEqual(r.sheets, [PC]);
    assert.match(r.broken[0].problem, why);
  }
  assert.match(S.readSheets([TEAM, { ...TEAM }]).broken[0].problem, /Another set/);
});

test("the same name in two places: both offered, with their set, and told apart", () => {
  const { sheets, broken } = S.readSheets([PC, TEAM, { ...TEAM, name: "Lab" }]);
  assert.deepEqual(broken, []);
  const o = S.offered(sheets);
  assert.deepEqual(o.map((x) => x.label), ["PC sheet", "PC sheet (Team sheets)", "Wood (Team sheets)", "PC sheet (Lab)", "Wood (Lab)"]);
  assert.equal(new Set(o.map((x) => x.id)).size, 5);
  assert.equal(S.offered(S.readSheets([{ ...TEAM, sheets: [WOOD, IN] }]).sheets)[1].id, o[1].id); // wherever it is in the set
});

test("20 sheets at most, those in sets counted: the ones past it are told", () => {
  const big = { ...TEAM, sheets: Array.from({ length: 15 }, (_, i) => ({ ...WOOD, name: `W${i}` })) };
  const { sheets, broken } = S.readSheets([big, { ...big, name: "Two" }]);
  assert.equal(sheets.length, 20);
  assert.equal(broken.length, 10);
  assert.match(broken[0].problem, /20 sheets at most/);
  assert.match(S.putSheet([big, { ...big, name: "Two" }], PC).problem, /room for 20/);
  assert.ok(S.putSheet([big, { ...big, name: "Two" }], { ...WOOD, name: "New name", set: "Two" }, S.keyOf({ set: "Two", name: "W3" })).items);
});

test("saving into sets: a new set, one more in it, changed in place, moved out and in; an empty set goes", () => {
  let { items } = S.putSheet([], { ...PC, set: "Team sheets" });
  assert.deepEqual(items, [{ ...TEAM, sheets: [IN] }]);
  ({ items } = S.putSheet(items, { ...WOOD, set: " Team sheets " }));
  assert.deepEqual(items, [TEAM]);
  ({ items } = S.putSheet(items, { ...IN, name: "PC 2", set: "Team sheets" }, inTeam(PC)));
  assert.deepEqual(names(items), [["Team sheets", "PC 2", "Wood"]]);
  ({ items } = S.putSheet(items, { ...WOOD, set: "" }, inTeam(WOOD)));
  assert.deepEqual(names(items), [["Team sheets", "PC 2"], "Wood"]);
  assert.deepEqual(items[1], { format, ...WOOD });
  ({ items } = S.putSheet(items, { ...IN, name: "PC 2", set: "Lab" }, inTeam({ name: "PC 2" })));
  assert.deepEqual(names(items), ["Wood", ["Lab", "PC 2"]]);
  ({ items } = S.putSheet(items, { ...WOOD, set: "Lab" }, S.keyOf(WOOD)));
  assert.deepEqual(names(items), [["Lab", "PC 2", "Wood"]]);
  // a sheet may take its own old name as its set's, and the only sheet of a set the set's
  assert.deepEqual(names(S.putSheet([PC], { ...PC, set: "PC sheet" }, S.keyOf(PC)).items), [["PC sheet", "PC sheet"]]);
  assert.deepEqual(names(S.putSheet([{ ...TEAM, sheets: [IN] }], { ...IN, name: "Team sheets", set: "" }, inTeam(PC)).items), ["Team sheets"]);
});

test("names in sets: two files can't have one name; a refusal changes nothing", () => {
  const list = [TEAM, { ...PC, name: "Alu" }];
  const before = structuredClone(list);
  assert.match(S.putSheet(list, { ...WOOD, set: "Team sheets" }).problem, /already have a sheet called "Wood" in "Team sheets"/);
  assert.match(S.putSheet(list, { ...WOOD, set: "Alu" }).problem, /already have a sheet called "Alu", and/);
  assert.match(S.putSheet(list, { ...WOOD, name: "Team sheets" }).problem, /already have a set/);
  assert.match(S.putSheet(list, { ...WOOD, name: "Team sheets", set: "" }, inTeam(WOOD)).problem, /already have a set/);
  assert.match(S.putSheet(list, { ...WOOD, set: "x".repeat(61) }).problem, /at most 60/);
  assert.match(S.putSheet([{ ...TEAM, sheets: 3 }], { ...WOOD, set: "Team sheets" }).problem, /can't be used/);
  assert.deepEqual(list, before);
});

test("changing or removing one sheet leaves the rest of its set as it is, bad ones too", () => {
  const bad = { name: "Bad", width: 1, note: "mine" };
  const set = { ...TEAM, sheets: [bad, IN, WOOD] };
  assert.deepEqual(S.putSheet([set], { ...WOOD, height: 700, set: set.name }, inTeam(WOOD)).items, [{ ...set, sheets: [bad, IN, { ...WOOD, height: 700 }] }]);
  assert.deepEqual(S.removeSheet([set, PC], inTeam(PC)), [{ ...set, sheets: [bad, WOOD] }, PC]);
  assert.deepEqual(S.removeSheet([set, PC], S.keyOf(PC)), [set]);
  assert.deepEqual(S.removeSheet([{ ...TEAM, sheets: [IN] }], inTeam(PC)), []);
  assert.deepEqual(S.removeSheet([set], S.keyOf({ name: "Gone" })), [set]);
});

test("a sheet's own edge margin, spacing and parts in holes: each may be left out, and is checked", () => {
  const own = { margin: 0, spacing: 9.525, partsInHoles: false };
  assert.deepEqual(S.readSheet({ ...PC, ...own }).sheet, { ...PC, ...own });
  assert.deepEqual(S.readSheet({ ...PC, spacing: 5 }).sheet, { ...PC, spacing: 5 });
  for (const [bad, why] of [
    [{ margin: -1 }, /edge margin/], [{ margin: "5" }, /edge margin/], [{ margin: 201 }, /edge margin/], [{ margin: null }, /edge margin/],
    [{ spacing: 0 }, /spacing/], [{ spacing: 101 }, /spacing/], [{ partsInHoles: "no" }, /parts in holes/], [{ partsInHoles: null }, /parts in holes/],
  ]) assert.match(S.readSheet({ ...PC, ...bad }).problem, why);
  const [set] = S.putSheet([], { ...PC, ...own, set: "Team" }).items;
  assert.deepEqual(set.sheets, [{ ...IN, ...own }]);
});

test("the pills with saved sheets: only those, with what they give, then Custom…; without any, as before", () => {
  const saved = S.offered([{ ...PC, name: "TR PC" }, { ...WOOD, name: "TR wood" }, { ...PC, name: "One", zones: PC.zones.slice(0, 1) }]);
  const pills = (o) => linePills({ picks: 1, thickness: 5, units: "mm", sheets: sheetsOnOffer([]), sheetDefault: "4x8ft", ...o });
  const [pill, ...more] = pills({ saved });
  assert.deepEqual(more, []);
  assert.equal(pill.label, "Select sheet");
  assert.deepEqual(pill.options.map((o) => o.label), ["TR PC · 1000 × 600, 3 no-go zones", "TR wood · 1200 × 800", "One · 1000 × 600, 1 no-go zone", "Custom…"]);
  assert.equal(pill.default, "saved:TR PC");
  assert.deepEqual(pills({ picks: 2, saved }).map((p) => p.id), ["parts", "sheet"]);
  assert.deepEqual(pills({ saved: [] }).map((p) => [p.id, p.label, p.default]), [["sheet", "Sheet", "4x8ft"], ["spacing", "Spacing", "mm:10"]]);
});

test("a sheet's own common-line cutting, with or without its kerf; a kerf without it is left out", () => {
  const read = (own) => S.readSheet({ ...PC, ...own });
  assert.deepEqual(read({ commonLine: true, kerf: 4 }).sheet, { ...PC, commonLine: true, kerf: 4 });
  assert.deepEqual(read({ commonLine: true }).sheet, { ...PC, commonLine: true });
  assert.deepEqual(read({ commonLine: false, kerf: 4 }).sheet, { ...PC, commonLine: false });
  assert.deepEqual(read({ kerf: 4 }).sheet, PC);
  assert.match(read({ commonLine: "yes" }).problem, /common-line cutting/);
  for (const kerf of [-1, 21, "4", null]) assert.match(read({ commonLine: true, kerf }).problem, /kerf/);
});
