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
  const renamed = S.putSheet(list, { ...PC, name: "PC 2" }, "PC sheet").items;
  assert.deepEqual([renamed.map((x) => x.name), renamed[1]], [["PC 2", "Old"], broken]);
  assert.match(S.putSheet(list, PC).problem, /already have/);
  assert.match(S.putSheet(list, { ...PC, name: "Old" }, "PC sheet").problem, /already have/);
  assert.match(S.putSheet(list, { ...PC, width: 1 }).problem, /width/);
  const full = Array.from({ length: S.MAX_SHEETS }, (_, i) => ({ ...PC, name: `S${i}` }));
  assert.match(S.putSheet(full, PC).problem, /room for 20/);
  assert.ok(S.putSheet(full, { ...PC, name: "S3" }, "S3").items);
  assert.deepEqual(list, [PC, broken]);
});

test("the Sheet pill holds all of them, with their whole ids (FRCShaper: 30 choices, ids of 40, labels of 60)", () => {
  const most = Array.from({ length: S.MAX_SHEETS }, (_, i) => S.offered({ ...PC, name: String(i).padStart(34, "x") }));
  const sheets = sheetsOnOffer([{ w: 700, h: 500 }], most);
  const [pill] = linePills({ picks: 1, thickness: 5, units: "in", sheets, sheetDefault: "own" });
  assert.ok(pill.options.length <= 30);
  for (const o of pill.options) assert.ok(o.id.length <= 40 && o.label.length <= 60);
  assert.equal(pill.default, "own");
  assert.equal(pill.options.at(-1).label, most.at(-1).label);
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
