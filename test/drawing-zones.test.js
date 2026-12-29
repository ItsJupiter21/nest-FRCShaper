// No-go zones from a DXF or SVG (sheets.js zonesOfDrawing; the reader is nest-bench's).
import assert from "node:assert/strict";
import { test } from "node:test";
import { zonesOfDrawing } from "../src/sheets.js";

const SHEET = { width: 1000, height: 600 };
const pairs = (...list) => list.join("\n");
const line = (layer, x1, y1, x2, y2) => pairs(0, "LINE", 8, layer, 10, x1, 20, y1, 11, x2, 21, y2);
const circle = (layer, x, y, r) => pairs(0, "CIRCLE", 8, layer, 10, x, 20, y, 40, r);
const poly = (layer, points, closed = 1) => pairs(0, "LWPOLYLINE", 8, layer, 90, points.length, 70, closed, ...points.flatMap(([x, y, b = 0]) => [10, x, 20, y, 42, b]));
const box = (layer, x, y, w, h) => poly(layer, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
const dxf = (units, ...entities) => pairs(0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, units, 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES", ...entities, 0, "ENDSEC", 0, "EOF");
const zones = (text, name = "a.dxf") => zonesOfDrawing(name, text, SHEET);

test("circles and rectangles, from the drawing's origin; one over a whole side is a strip; lines are joined", () => {
  const r = zones(dxf(4, circle("0", 50, 20, 12.5), box("0", 100, 100, 60, 40), box("0", 800, 0, 200, 600),
    line("0", 300, 300, 350, 300), line("0", 350, 300, 350, 330), line("0", 350, 330, 300, 330), line("0", 300, 330, 300, 300)));
  assert.deepEqual(new Set(r.zones.map((z) => JSON.stringify(z))), new Set([
    { kind: "circle", x: 50, y: 20, diameter: 25 },
    { kind: "rectangle", x: 100, y: 100, width: 60, height: 40 },
    { kind: "strip", side: "right", depth: 200 },
    { kind: "rectangle", x: 300, y: 300, width: 50, height: 30 },
  ].map((z) => JSON.stringify(z))));
  assert.equal(r.said, `Added "a.dxf": 4 zones, from the drawing's origin.`);
});

test("inches are read as inches", () => {
  assert.deepEqual(zones(dxf(1, circle("0", 2, 1, 0.5))).zones, [{ kind: "circle", x: 50.8, y: 25.4, diameter: 25.4 }]);
});

test("the sheet drawn too, on its own layer or not, sets the corner and is no zone", () => {
  for (const layer of ["sheet", "0"]) {
    const r = zones(dxf(4, box(layer, 500, 500, 1000, 600), circle("0", 550, 520, 10)));
    assert.deepEqual(r.zones, [{ kind: "circle", x: 50, y: 20, diameter: 20 }], layer);
    assert.match(r.said, /1 zone, from the corner of its sheet/);
  }
});

test("another shape is its whole box, and it is said; so are open ones and those off the sheet", () => {
  const r = zones(dxf(4, poly("0", [[10, 10], [60, 10], [10, 90]]), poly("0", [[200, 200], [240, 200, 0.5], [240, 220], [200, 220]]),
    circle("0", -500, 0, 5), line("0", 400, 400, 450, 450)));
  assert.deepEqual(r.zones, [{ kind: "rectangle", x: 10, y: 10, width: 50, height: 80 }, { kind: "rectangle", x: 200, y: 200, width: 45, height: 20 }]);
  assert.match(r.said, /2 shapes taken as a whole rectangle\.\n1 shape outside the sheet left out\.\n1 open shape left out/);
});

test("a slot is a rectangle and a circle for each round end, whichever way it is drawn", () => {
  const one = [{ kind: "rectangle", x: 190, y: 0, width: 40, height: 20 }, { kind: "circle", x: 210, y: 20, diameter: 40 }];
  const r = zones(dxf(4, line("0", 190, 0, 230, 0), line("0", 230, 0, 230, 20), line("0", 190, 20, 190, 0), pairs(0, "ARC", 8, "0", 10, 210, 20, 20, 40, 20, 50, 0, 51, 180)));
  assert.deepEqual(r.zones, one);
  assert.match(r.said, /2 zones, from the drawing's origin\.\n1 slot made of a rectangle and its round ends\.$/);
  assert.deepEqual(zones(dxf(4, poly("0", [[190, 0], [190, 20, -1], [230, 20], [230, 0]]))).zones, one, "clockwise");
  assert.deepEqual(zones(dxf(4, poly("0", [[200, 200], [240, 200, 1], [240, 220], [200, 220, 1]]))).zones,
    [{ kind: "rectangle", x: 200, y: 200, width: 40, height: 20 }, { kind: "circle", x: 240, y: 210, diameter: 20 }, { kind: "circle", x: 200, y: 210, diameter: 20 }]);
});

test("a round end longer than its slot: its circle may come out past the sheet's edge, else it is the whole box; so is one going in", () => {
  const short = (y) => zones(dxf(4, poly("0", [[100, y], [140, y], [140, y + 5, 1], [100, y + 5]]))).zones;
  assert.deepEqual(short(0).map((z) => z.kind), ["rectangle", "circle"]);
  assert.deepEqual(short(100), [{ kind: "rectangle", x: 100, y: 100, width: 40, height: 25 }]);
  assert.deepEqual(zones(dxf(4, poly("0", [[100, 100], [140, 100], [140, 140, -1], [100, 140]]))).zones, [{ kind: "rectangle", x: 100, y: 100, width: 40, height: 40 }]);
});

test("an SVG too; nothing usable is said", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100"><circle cx="50" cy="80" r="10"/></svg>';
  assert.deepEqual(zones(svg, "a.svg").zones, [{ kind: "circle", x: 50, y: 20, diameter: 20 }], "y up from the page's lower edge");
  const px = '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="960"><rect x="96" y="768" width="96" height="96"/></svg>';
  assert.deepEqual(zones(px, "a.svg").zones, [{ kind: "rectangle", x: 25.4, y: 25.4, width: 25.4, height: 25.4 }]);
  assert.match(zones(dxf(4, line("0", 0, 0, 5, 5))).problem, /no closed shapes/);
  assert.match(zones(dxf(4, circle("0", 5000, 0, 5))).problem, /all outside the sheet/);
  assert.match(zones("hello", "a.txt").problem, /isn't a DXF or SVG/);
});
