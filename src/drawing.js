// The layout as shapes for a frcshaper drawing. Runs in the check worker (check-worker.js). No frcshaper calls, so it runs in
// Node as it is.

import { TITLE } from "../node_modules/nest-pack/src/draw.js";
import { isTall, placedTurned, turnData } from "../node_modules/nest-pack/src/turn.js";
import { zoneLoops } from "../node_modules/nest-pack/src/zones.js";

/** The parts' fills, by part, see-through: the theme's accent, blue, green, yellow, purple, teal. */
const COLOURS = [
  { fill: "accent", fillOpacity: 0.35 },
  { fill: "#60a5fa", fillOpacity: 0.35 },
  { fill: "#4ade80", fillOpacity: 0.32 },
  { fill: "#fbbf24", fillOpacity: 0.32 },
  { fill: "#c084fc", fillOpacity: 0.32 },
  { fill: "#2dd4bf", fillOpacity: 0.32 },
];
/** How far a text's middle, where a drawing puts it, is above its baseline (a share of its size). */
const MIDDLE = 0.375;

/** mm: how far a drawn outline may be from the part's, unless that takes too many points. */
const TOLERANCE = 0.1;
/**
 * At most this many points: under a third of the 500,000 a drawing may have, as Onshape's page draws them. (Shapes stay well under
 * their 5,000: nest-pack takes at most 1000 copies, and a sheet has at least one of them and three shapes of its own.)
 */
export const MAX_POINTS = 150_000;

/** A loop of {x, y, b} (b: the bulge of the piece starting there) as flat points, arcs as short pieces within `tol` mm. */
export function loopPoints(loop, tol = TOLERANCE) {
  const pts = [];
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], z = loop[(i + 1) % loop.length];
    pts.push(a.x, a.y);
    const b = a.b || 0;
    if (!b) continue;
    const theta = 4 * Math.atan(b);
    const chord = Math.hypot(z.x - a.x, z.y - a.y);
    if (chord < 1e-9) continue;
    const r = Math.abs(chord / (2 * Math.sin(theta / 2)));
    const steps = Math.min(64, Math.max(2, Math.ceil(Math.abs(theta) / (2 * Math.acos(Math.max(-1, 1 - tol / r))))));
    // the centre: from the chord's middle, along its normal (left for a positive bulge, as DXF's)
    const mx = (a.x + z.x) / 2, my = (a.y + z.y) / 2;
    const d = (chord / 2) / Math.tan(theta / 2);
    const nx = -(z.y - a.y) / chord, ny = (z.x - a.x) / chord;
    const cx = mx + nx * d, cy = my + ny * d;
    const start = Math.atan2(a.y - cy, a.x - cx);
    for (let k = 1; k < steps; k++) {
      const t = start + (theta * k) / steps;
      pts.push(cx + r * Math.cos(t), cy + r * Math.sin(t));
    }
  }
  return pts;
}

/**
 * A closed loop of flat points with fewer of them, none left out farther than `tol` mm from what is drawn (Douglas-Peucker).
 * checkLayout gives splines as short lines within 0.001 mm: a thousand points where a drawing needs twenty.
 */
export function simplify(pts, tol) {
  const n = pts.length / 2;
  if (n <= 4) return pts;
  // from the first point to the one farthest from it, and back
  const x = (i) => pts[2 * (i % n)], y = (i) => pts[2 * (i % n) + 1];
  let far = 0, most = -1;
  for (let i = 1; i < n; i++) {
    const d = (x(i) - x(0)) ** 2 + (y(i) - y(0)) ** 2;
    if (d > most) [far, most] = [i, d];
  }
  const keep = new Uint8Array(n);
  keep[0] = keep[far] = 1;
  let off = -1, offMost = 0; // the point farthest off the line between those two, for a loop that would become that line
  const spans = [[0, far], [far, n]];
  while (spans.length) {
    const [a, b] = spans.pop();
    const dx = x(b) - x(a), dy = y(b) - y(a), len = dx * dx + dy * dy;
    let at = -1, worst = 0;
    for (let i = a + 1; i < b; i++) {
      const t = len ? Math.max(0, Math.min(1, ((x(i) - x(a)) * dx + (y(i) - y(a)) * dy) / len)) : 0;
      const d = Math.hypot(x(i) - x(a) - t * dx, y(i) - y(a) - t * dy);
      if (d > worst) [at, worst] = [i, d];
    }
    if (worst > offMost) [off, offMost] = [at, worst];
    if (worst <= tol) continue;
    keep[at] = 1;
    spans.push([a, at], [at, b]);
  }
  if (off >= 0) keep[off] = 1; // never fewer than three
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(x(i), y(i));
  return out;
}

const sizeOf = (pts) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    x0 = Math.min(x0, pts[i]);
    x1 = Math.max(x1, pts[i]);
    y0 = Math.min(y0, pts[i + 1]);
    y1 = Math.max(y1, pts[i + 1]);
  }
  return Math.max(x1 - x0, y1 - y0);
};

/** The placed copies' outlines and holes as points, at most `max` in all: coarser, and without the smallest holes, if they'd be more. */
function outlinesOf(placed, max) {
  const fine = placed.map((c) => ({ c, outline: loopPoints(c.outline), holes: (c.holes ?? []).map((h) => loopPoints(h)) }));
  for (let tol = TOLERANCE; ; tol *= 2) {
    let points = 0;
    const count = (pts) => ((points += pts.length / 2), pts);
    const parts = fine.map(({ c, outline, holes }) => ({
      c,
      outline: count(simplify(outline, tol)),
      holes: holes.filter((h) => tol === TOLERANCE || sizeOf(h) > 4 * tol).map((h) => count(simplify(h, tol))),
    }));
    if (points <= max || tol > 1000) return parts;
  }
}

/**
 * The best layout as shapes for a frcshaper drawing (y up, mm), as nest-pack's svg() with `lying` draws it: a page per sheet with its
 * name, edge margin and no-go zones, the parts coloured by part with their ids on them. A sheet taller than wide is drawn lying: a
 * quarter turn clockwise, its bottom edge on the left. `placed`: checkLayout's. `shared`: the cuts two parts share (commonLines' sheets).
 */
export function drawingOf(data, placed, sheets, { maxPoints = MAX_POINTS, shared = [] } = {}) {
  if (isTall(data)) {
    const W = data.settings.sheet.width;
    const turned = shared.map((s) => ({ ...s, paths: s.paths.map((path) => path.map((p) => ({ x: p.y, y: W - p.x }))) }));
    return drawingOf(turnData(data), placedTurned(placed, data), sheets, { maxPoints, shared: turned });
  }
  const { width: W, height: H, margin: M } = data.settings.sheet;
  const count = placed.reduce((n, p) => Math.max(n, p.sheet + 1), sheets || 1);
  const shapes = [];
  const flat = (pts) => pts.map(round);
  const inUnits = { scale: true };
  for (let page = 0; page < count; page++) {
    shapes.push({ kind: "text", x: 0, y: H + 10 + 22 * MIDDLE, text: `Sheet ${page + 1}`, size: 22, anchor: "start", fill: "dim", page });
    shapes.push({ kind: "rect", x: 0, y: 0, w: W, h: H, fill: "subtle", stroke: "border", width: 2, ...inUnits, page });
    shapes.push({ kind: "rect", x: M, y: M, w: Math.max(0, W - 2 * M), h: Math.max(0, H - 2 * M), stroke: "line", dashed: 6, ...inUnits, page });
    const [zone, ...more] = zoneLoops(data, page).map((loop) => flat(loop.flatMap((p) => [p.x, p.y])));
    if (zone) shapes.push({ kind: "polygon", points: zone, holes: more, fill: "text", fillOpacity: 0.15, label: "No-go zone", page });
  }
  const kinds = new Map(data.parts.map((p, i) => [p.id, i % COLOURS.length]));
  for (const { c, outline, holes } of outlinesOf(placed, maxPoints)) {
    shapes.push({
      kind: "polygon",
      points: flat(outline),
      holes: holes.map(flat),
      ...COLOURS[kinds.get(c.id)],
      stroke: "text",
      strokeOpacity: 0.6,
      width: 1.2,
      ...inUnits,
      label: `${c.id}, copy ${c.copy}, ${round(c.angle)}°${c.flip ? ", turned over" : ""}`,
      page: c.sheet,
    });
    const { x0, x1, y0, y1 } = c.box;
    const id = String(c.id);
    const size = Math.min(24, (y1 - y0) * 0.3, ((x1 - x0) * 1.6) / Math.max(id.length, 1));
    if (size >= 9)
      shapes.push({ kind: "text", x: round((x0 + x1) / 2), y: round((y0 + y1) / 2 + size * (MIDDLE - 0.35)), text: id, size: round(size), page: c.sheet });
  }
  // (as many as a drawing still takes: it holds 5,000 shapes)
  const cuts = shared.flatMap(({ sheet, paths }) => paths.map((path) => ({ sheet, path }))).slice(0, 5000 - shapes.length);
  for (const { sheet, path } of cuts)
    shapes.push({ kind: "polyline", points: flat(path.flatMap((p) => [p.x, p.y])), stroke: "warn", width: 2, label: "One cut for two parts", page: sheet });
  return { shapes, pages: Array.from({ length: count }, () => [-4, -4, W + 8, TITLE + H + 8]), zoom: false };
}
const round = (v) => Math.round(v * 100) / 100;
