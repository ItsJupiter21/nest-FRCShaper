// The layout as shapes for a frcshaper drawing. Runs in the check worker (check-worker.js). No frcshaper calls, so it runs in
// Node as it is.

const COLOURS = ["#f4a259", "#5b8e7d", "#8cb369", "#bc4b51", "#6a8eae", "#c39bd3"];
const GAP = 0.08; // between sheets, as a share of the sheet's height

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
 * The best layout as shapes for a frcshaper drawing (y up, mm): every sheet one above the other, sheet 1 at the top, its
 * edge margin dashed, parts coloured by part. A sheet taller than wide is drawn lying: a quarter turn clockwise, its bottom
 * edge on the left (as nest-pack's svg() with `lying`). `placed`: checkLayout's.
 */
export function drawingOf(data, placed, sheets, maxPoints = MAX_POINTS) {
  const { width: W, height: H, margin: M } = data.settings.sheet;
  const lying = H > W;
  const dw = lying ? H : W, dh = lying ? W : H;
  const turn = lying ? (x, y) => [y, W - x] : (x, y) => [x, y];
  const shapes = [];
  const pitch = dh * (1 + GAP);
  const at = (s) => -s * pitch; // sheet s's bottom edge
  const flat = (pts, s) => {
    const out = [];
    for (let i = 0; i < pts.length; i += 2) {
      const [x, y] = turn(pts[i], pts[i + 1]);
      out.push(round(x), round(y + at(s)));
    }
    return out;
  };
  const kinds = new Map(data.parts.map((p, i) => [p.id, { colour: COLOURS[i % COLOURS.length], copies: p.copies }]));
  for (let s = 0; s < sheets; s++) {
    shapes.push({ kind: "rect", x: 0, y: at(s), w: dw, h: dh, stroke: "border", fill: "panel" });
    if (M > 0) shapes.push({ kind: "rect", x: M, y: at(s) + M, w: dw - 2 * M, h: dh - 2 * M, stroke: "dim", dashed: true });
    shapes.push({ kind: "text", x: 0, y: at(s) + dh + dh * GAP * 0.25, text: `Sheet ${s + 1}`, size: Math.max(dh * GAP * 0.5, 1) });
  }
  for (const { c, outline, holes } of outlinesOf(placed, maxPoints)) {
    const { colour, copies } = kinds.get(c.id);
    shapes.push({
      kind: "polygon",
      points: flat(outline, c.sheet),
      holes: holes.map((h) => flat(h, c.sheet)),
      fill: colour,
      stroke: "text",
      label: `Part ${c.id}${copies > 1 ? `, copy ${c.copy + 1}` : ""}`,
    });
  }
  return { shapes, view: [0, at(Math.max(sheets, 1) - 1), dw, (Math.max(sheets, 1) - 1) * pitch + dh] };
}
const round = (v) => Math.round(v * 100) / 100;
