import assert from "node:assert/strict";
import { test } from "node:test";
import * as L from "../src/logic.js";

const plate = (t, w = 300, h = 200) => ({ thickness: t, box: [0, 0, w, h] });

test("flat: at most 20.6 mm thick and at least 4 times wider than thick", () => {
  assert.equal(L.isFlat(plate(6.35)), true);
  assert.equal(L.isFlat(plate(20.6, 90, 10)), true);
  assert.equal(L.isFlat(plate(20.7)), false);
  assert.equal(L.isFlat(plate(10, 39, 39)), false);
  assert.equal(L.isFlat(plate(10, 40, 5)), true); // a strip: its larger side counts
  assert.equal(L.isFlat(null), false);
});

test("the line's title and what it refuses", () => {
  const p = (name, t, part = name) => ({ part, name, outline: t === null ? null : plate(t) });
  assert.equal(L.judgePicks([p("A", 6.35)], "mm").label, "Nest every 6.35 mm part on sheets");
  assert.equal(L.judgePicks([p("A", 6.35)], "in").label, "Nest every 0.25 in part on sheets");
  assert.equal(L.judgePicks([p("A", 6.35), p("B", 6.355)], "mm").label, "Nest on sheets");
  assert.equal(L.judgePicks([p("A", 6.35), p("B", 3.18)], "mm").why, "the parts aren't all the same thickness");
  assert.equal(L.judgePicks([p("A", 6.35), p("Gear", null)], "mm").why, "Gear isn't flat");
  const many = Array.from({ length: 250 }, (_, i) => p(`P${i}`, 6.35));
  assert.equal(L.judgePicks(many, "mm").why, "Can't nest these: Nest takes up to 200 parts at a time, and 250 are picked.");
});

test("where the line comes up: the feature limit and the Origin Cube", () => {
  const ex = (n) => Array.from({ length: n }, (_, i) => ({ name: `Extrude ${i + 1}`, type: "extrude" }));
  assert.equal(L.placeAllows(ex(9)), true);
  assert.equal(L.placeAllows(ex(10)), false);
  assert.equal(L.placeAllows(ex(10), { featureLimit: "under20" }), true);
  assert.equal(L.placeAllows(ex(4), { featureLimit: "under5" }), true);
  assert.equal(L.placeAllows(ex(5), { featureLimit: "under5" }), false);
  assert.equal(L.placeAllows(ex(500), { featureLimit: "any" }), true);
  assert.equal(L.placeAllows([{ name: "Origin Cube 1", type: "originCube" }]), false);
  assert.equal(L.placeAllows([{ name: "Origin Cube 1", type: "originCube" }], { noOriginCube: false }), true);
});

test("sheets: mm ones in the person's units, ft ones by name, the person's own added", () => {
  assert.equal(L.sheetLabel(L.SHEETS[0], "mm"), "1000 × 600");
  assert.equal(L.sheetLabel(L.SHEETS[0], "in"), "39.4 × 23.6 in");
  assert.equal(L.sheetLabel(L.SHEETS[1], "in"), "2 × 4 ft");
  // long side along X: "2 × 4 ft" is 4 ft wide and 2 ft high
  for (const s of L.SHEETS) assert.ok(s.w >= s.h, s.id);
  const ft = (id) => L.SHEETS.filter((s) => s.id === id).map((s) => [s.label, Math.round(s.w / 3.048) / 100, Math.round(s.h / 3.048) / 100, ...s.inches])[0];
  assert.deepEqual(ft("2x4ft"), ["2 × 4 ft", 4, 2, 48, 24]);
  assert.deepEqual(ft("2x3ft"), ["2 × 3 ft", 3, 2, 36, 24]);
  assert.deepEqual(ft("4x8ft"), ["4 × 8 ft", 8, 4, 96, 48]);
  // the person's own stays as they typed it
  assert.deepEqual(L.sheetsOnOffer([{ w: 600, h: 1200 }]).at(-1), { id: "own", w: 600, h: 1200 });
  assert.equal(L.sheetsOnOffer([]).length, 8);
  assert.equal(L.sheetsOnOffer([{ w: 1200, h: 800 }]).at(-1).id, "own");
  assert.equal(L.sheetsOnOffer([{ w: 20, h: 800 }]).length, 8); // under 50 mm: not a sheet
});

test("spacing: metric and imperial lists, their defaults, exact expressions", () => {
  assert.deepEqual(L.spacingOptions("mm").map((o) => o.label), ["2 mm", "3 mm", "5 mm", "7 mm", "10 mm", "12 mm", "15 mm", "20 mm", "Custom…"]);
  assert.deepEqual(L.spacingOptions("in").map((o) => o.label), ['1/16"', '1/8"', '3/16"', '1/4"', '3/8"', '1/2"', '5/8"', '3/4"', "Custom…"]);
  assert.equal(L.defaultSpacing("mm"), "mm:10");
  assert.equal(L.defaultSpacing("in"), "in:3/8");
  assert.deepEqual(L.spacingOf("in:3/8"), { mm: 9.525, expr: "(3/8) in" });
  assert.deepEqual(L.spacingOf("mm:7"), { mm: 7, expr: "7 mm" });
  assert.equal(L.spacingOf("custom"), null);
});

test("the pills: Parts only with 2+ picked, the Sheet pill starts on the setting", () => {
  const one = L.linePills({ picks: 1, thickness: 6.35, units: "mm", sheets: L.SHEETS, sheetDefault: "4x8ft" });
  assert.deepEqual(one.map((p) => p.id), ["sheet", "spacing"]);
  assert.equal(one[0].default, "4x8ft");
  const two = L.linePills({ picks: 2, thickness: 6.35, units: "in", sheets: L.SHEETS, sheetDefault: "own" });
  assert.deepEqual(two[0].options.map((o) => o.label), ["These 2 parts", "All 0.25 in thick"]);
  assert.equal(two[1].default, "1000x600"); // no own sheet set: the first
});

test("Sheet layout's parameters", () => {
  const every = L.sheetLayoutParams({ every: true, thickness: 6.35, parts: ["p1"], sheet: L.SHEETS[0], spacingExpr: "10 mm", margin: 10 });
  assert.deepEqual(every, { pick: "THICKNESS", thickness: "6.35 mm", width: "1000 mm", height: "600 mm", margin: "10 mm", distance: "10 mm", layout: "" });
  const picked = L.sheetLayoutParams({ every: false, thickness: 6.35, parts: ["p1", "p2"], sheet: L.SHEETS[5], spacingExpr: "(3/8) in", margin: 12.7 });
  assert.deepEqual(picked.items, [{ part: "p1", copies: 1 }, { part: "p2", copies: 1 }]);
  assert.equal(picked.width, "96 in");
  assert.equal(picked.height, "48 in");
  assert.equal(picked.margin, "12.7 mm");
  assert.equal(picked.thickness, undefined);
});

test("export states: an export, laid out, no parts, building", () => {
  const f = (layout, status = "ok") => ({ status, params: { layout } });
  assert.deepEqual(L.exportState(f(""), { value: '{"format":1}' }), { kind: "ok", text: '{"format":1}' });
  assert.equal(L.exportState(f('{"placements":[]}'), { value: "" }).kind, "laidOut");
  assert.equal(L.exportState(f("", "error"), undefined).kind, "noParts");
  assert.equal(L.exportState(f("", null), undefined).kind, "building");
});

test("Sheet layout features are told by their type", () => {
  assert.equal(L.isSheetLayout({ type: "sheetLayout", params: {} }), true);
  assert.equal(L.isSheetLayout({ type: "extrude", params: { depth: "1 mm" } }), false);
});

test("parts in holes: the export's own setting wins; otherwise the setting, as nest-layout 4", () => {
  const v3 = JSON.stringify({ format: "nest-layout 3", settings: { sheet: {}, distance: 1 }, parts: [] });
  assert.equal(L.withSettings(v3, { partsInHoles: false }).settings.partsInHoles, false);
  const v4 = JSON.stringify({ format: "nest-layout 4", settings: { sheet: {}, distance: 1, partsInHoles: false }, parts: [] });
  assert.equal(L.withSettings(v4, { partsInHoles: true }).settings.partsInHoles, false);
  assert.equal(L.withSettings("not json", { partsInHoles: true }), "not json");
});

test("the card's texts", () => {
  assert.equal(L.headline({ placedCount: undefined, total: 19, sheets: 0, ended: false }), "Laying out…");
  assert.equal(L.headline({ placedCount: undefined, total: 19, sheets: 0, ended: true }), "No layout");
  assert.equal(L.headline({ placedCount: 19, total: 19, sheets: 2 }), "All 19 parts on 2 sheets");
  assert.equal(L.headline({ placedCount: 17, total: 19, sheets: 2 }), "17 of 19 parts on 2 sheets");
  assert.equal(
    L.statusLine({ use: { efficiency: 0.712, free: 120.4 }, sheets: 2, tries: 1234, ms: 12_300, units: "mm" }),
    "71% packed, 120 mm free on the last sheet. 1,234 tries in 12 s.",
  );
  assert.equal(L.statusLine({ use: { efficiency: 0.5, free: 120 }, sheets: 1, tries: 3, ms: 900, units: "in" }), "50% packed, 4.7 in free on the sheet. 3 tries in 0 s.");
  assert.deepEqual(L.missingLines([{ id: "3", count: 2 }, { id: "4", count: 1 }], ["3"]), ["Part 3 (2 copies) is too big for the sheet.", "Part 4 (1 copy) didn't fit."]);
  assert.equal(L.dxfName("Sheet layout 1", 2), "Sheet layout 1 - 2 sheets.dxf");
  assert.equal(L.dxfName("Sheet layout 1", 1), "Sheet layout 1 - 1 sheet.dxf");
  assert.equal(L.dxfName("3/16 plates", 1), "3 16 plates - 1 sheet.dxf");
});


test("common-line cutting: the export's own wins; otherwise the setting with its kerf; and what it saves", () => {
  const v3 = JSON.stringify({ format: "nest-layout 3", settings: { sheet: {}, distance: 1 }, parts: [] });
  const on = { partsInHoles: true, commonLine: true, kerf: 4 };
  const got = L.withSettings(v3, on);
  assert.deepEqual([got.format, got.settings.commonLine, got.settings.kerf], ["nest-layout 4", true, 4]);
  const off = L.withSettings(v3, { ...on, commonLine: false }).settings;
  assert.deepEqual([off.commonLine, "kerf" in off], [false, false]);
  const own = (s) => L.withSettings(JSON.stringify({ format: "nest-layout 4", settings: { distance: 1, partsInHoles: false, ...s }, parts: [] }), on).settings;
  assert.deepEqual(own({ commonLine: false }), { distance: 1, partsInHoles: false, commonLine: false });
  assert.deepEqual(own({ commonLine: true, kerf: 0.2 }), { distance: 1, partsInHoles: false, commonLine: true, kerf: 0.2 });
  assert.match(L.statusLine({ common: { saved: 120, total: 1000 }, sheets: 1, tries: 1, ms: 0, units: "mm" }), /^Shared cuts: 12% less cutting\. 1 try/);
});

test("no-go zones go to Sheet layout as V35's rows or as JSON", () => {
  const of = (more) => L.sheetLayoutParams({ every: true, thickness: 5, parts: [], sheet: { w: 1000, h: 600 }, spacingExpr: "5 mm", margin: 5, ...more });
  assert.deepEqual([of({ zones: [{}] }).zones, of({ noGoZones: "[]" }).noGoZones], [[{}], "[]"]);
  assert.equal("zones" in of({}) || "noGoZones" in of({}), false);
});
