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

test("a sheet's size, in the person's units", () => {
  assert.equal(L.sheetLabel({ w: 1000, h: 600 }, "mm"), "1000 × 600");
  assert.equal(L.sheetLabel({ w: 1000, h: 600 }, "in"), "39.4 × 23.6 in");
});

test("the pills: Parts only with 2+ picked; without saved sheets only new settings", () => {
  const saved = [{ id: "saved:A", label: "A", w: 1000, h: 600 }];
  assert.deepEqual(L.linePills({ picks: 1, thickness: 6.35, units: "mm", saved }).map((p) => p.id), ["use", "sheet"]);
  const two = L.linePills({ picks: 2, thickness: 6.35, units: "in" });
  assert.deepEqual(two.map((p) => [p.id, p.default]), [["parts", "these"], ["use", "new"]]);
  assert.deepEqual(two[0].options.map((o) => o.label), ["These 2 parts", "All 0.25 in thick"]);
});

test("Sheet layout's parameters", () => {
  const every = L.sheetLayoutParams({ every: true, thickness: 6.35, parts: ["p1"], sheet: { w: 1000, h: 600 }, spacingExpr: "10 mm", margin: 10 });
  assert.deepEqual(every, { pick: "THICKNESS", thickness: "6.35 mm", width: "1000 mm", height: "600 mm", margin: "10 mm", distance: "10 mm", layout: "" });
  const picked = L.sheetLayoutParams({ every: false, thickness: 6.35, parts: ["p1", "p2"], sheet: { w: 2438.4, h: 1219.2 }, spacingExpr: "9.525 mm", margin: 12.7 });
  assert.deepEqual(picked.items, [{ part: "p1", copies: 1 }, { part: "p2", copies: 1 }]);
  assert.equal(picked.width, "2438.4 mm");
  assert.equal(picked.height, "1219.2 mm");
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
