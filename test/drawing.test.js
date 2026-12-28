// The drawing (src/drawing.js), as the check worker makes it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { parseExport, checkLayout } from "nest-pack";
import { drawingOf, loopPoints, simplify, MAX_POINTS } from "../src/drawing.js";
import { bigExport, bigLayout, LIMITS, pointsIn } from "./nest-world.js";

test("arcs: a bulge of 1 is a half circle", () => {
  const pts = loopPoints([{ x: 0, y: 0, b: 1 }, { x: 10, y: 0, b: 1 }]);
  for (let i = 0; i < pts.length; i += 2) assert.ok(Math.abs(Math.hypot(pts[i] - 5, pts[i + 1]) - 5) < 1e-9);
  // positive bulge: counterclockwise from (0,0) to (10,0), so the first half goes below the chord
  assert.ok(pts[3] < 0);
});

test("the drawing: a page a sheet, a tall sheet lying, the margin dashed, the parts named", () => {
  const text = readFileSync(new URL("./fixtures/sample-export.json", import.meta.url), "utf8");
  const layout = JSON.parse(readFileSync(new URL("./fixtures/sample-layout.json", import.meta.url), "utf8"));
  const { data } = parseExport(text);
  const { placed } = checkLayout(data, layout);
  const sheets = Math.max(...placed.map((c) => c.sheet)) + 1;
  const d = drawingOf(data, placed, sheets);
  assert.equal(d.shapes.filter((s) => s.kind === "polygon").length, placed.length);
  assert.equal(d.shapes.filter((s) => s.dashed).length, sheets);
  const rects = d.shapes.filter((s) => s.kind === "rect" && !s.dashed);
  assert.deepEqual([rects[0].w, rects[0].h], [1000, 600]);
  const tall = { ...data, settings: { ...data.settings, sheet: { width: 600, height: 1000, margin: 10 } } };
  const t = drawingOf(tall, [], 2).shapes.filter((s) => s.kind === "rect" && !s.dashed);
  assert.deepEqual([t[0].w, t[0].h], [1000, 600]); // lying
  assert.deepEqual(t.map((s) => s.page), [0, 1]);
  assert.equal(d.pages.length, sheets);
  assert.deepEqual(d.shapes.filter((s) => /^Sheet /.test(s.text ?? "")).map((s) => s.text), Array.from({ length: sheets }, (_, i) => `Sheet ${i + 1}`));
  const ids = new Set(data.parts.map((p) => String(p.id)));
  const names = d.shapes.filter((s) => s.kind === "text" && !/^Sheet /.test(s.text));
  assert.ok(names.length > 0 && names.every((s) => ids.has(s.text) && s.size >= 9 && s.size <= 24));
  // an empty sheet, before the first layout
  const empty = drawingOf(data, [], 1);
  assert.deepEqual([empty.pages.length, empty.shapes.length], [1, 3]);
});

/** How far `p` is from the closed polyline `pts`. */
function off(px, py, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    const j = (i + 2) % pts.length;
    const dx = pts[j] - pts[i], dy = pts[j + 1] - pts[i + 1], len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((px - pts[i]) * dx + (py - pts[i + 1]) * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(px - pts[i] - t * dx, py - pts[i + 1] - t * dy));
  }
  return best;
}

test("simplify: far fewer points, none of the loop farther off than the tolerance, never under three", () => {
  const circle = Array.from({ length: 2000 }, (_, i) => [50 * Math.cos((i * Math.PI) / 1000), 50 * Math.sin((i * Math.PI) / 1000)]).flat();
  const few = simplify(circle, 0.1);
  assert.ok(few.length / 2 < 100, `${few.length / 2} points`);
  for (let i = 0; i < circle.length; i += 2) assert.ok(off(circle[i], circle[i + 1], few) <= 0.1 + 1e-9);
  assert.ok(simplify(circle, 1000).length / 2 >= 3);
  assert.deepEqual(simplify([0, 0, 10, 0, 10, 10, 0, 10], 0.1), [0, 0, 10, 0, 10, 10, 0, 10]);
  // points along a straight side go, its corners stay
  assert.deepEqual(simplify([0, 0, 5, 0, 10, 0, 10, 10, 5, 10, 0, 10], 0.1), [0, 0, 10, 0, 10, 10, 0, 10]);
});

test("the 171-plate job: every copy drawn, with far fewer points than the limit; a smaller budget still keeps every copy", () => {
  const { data } = parseExport(bigExport());
  const layout = bigLayout();
  const { placed, problems } = checkLayout(data, layout);
  assert.deepEqual(problems, []);
  const sheets = Math.max(...placed.map((c) => c.sheet)) + 1;
  const d = drawingOf(data, placed, sheets);
  const polygons = (x) => x.shapes.filter((s) => s.kind === "polygon");
  assert.equal(polygons(d).length, 342);
  assert.ok(pointsIn(d) <= MAX_POINTS && MAX_POINTS <= LIMITS.points / 2, `${pointsIn(d)} points`);
  assert.ok(d.shapes.length < LIMITS.shapes / 2);
  const small = drawingOf(data, placed, sheets, { maxPoints: 5000 });
  assert.ok(pointsIn(small) <= 5000, `${pointsIn(small)} points`);
  assert.equal(polygons(small).length, 342);
});
