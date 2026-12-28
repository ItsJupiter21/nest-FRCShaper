// No-go zones from a drawing (DXF or SVG), as nest-bench's workholding reads them (its src/holding.ts, MIT, the same author): each
// closed shape, measured from the drawing's origin, or from the lower left corner of the sheet when it is drawn too.
import { pieceBox, transformPiece, translate, type Piece } from "./geom.ts";
import { defaultOptions, importDrawing, kindOf, readDrawing } from "./index.ts";
import { toLoop } from "./parts.ts";

/** A layer that is the sheet itself: the drawing's zones are measured from its corner. */
const isSheetLayer = (name: string) => /^(sheets?|sheet-?edges?|stock|border|bed)$/.test(name.trim().toLowerCase().replace(/[\s_]+/g, "-"));

export interface DrawnZone {
  /** x, y, bulge triples; a spline is an object in the bulge's place. */
  outline: unknown[];
  box: { x: number; y: number; width: number; height: number };
}

function zoneAt(pieces: Piece[], dx: number, dy: number): DrawnZone {
  const boxes = pieces.map(pieceBox);
  const x0 = Math.min(...boxes.map((b) => b.x0)), y0 = Math.min(...boxes.map((b) => b.y0));
  const x1 = Math.max(...boxes.map((b) => b.x1)), y1 = Math.max(...boxes.map((b) => b.y1));
  return { outline: toLoop(pieces.map((p) => transformPiece(p, translate(dx, dy)))), box: { x: x0 + dx, y: y0 + dy, width: x1 - x0, height: y1 - y0 } };
}

/** The zones of a drawing for a sheet of this size (mm). Throws a sentence for the person. */
export function zonesFromDrawing(name: string, text: string, sheetSize: { width: number; height: number }): { zones: DrawnZone[]; origin: "sheet" | "drawing"; open: number } {
  const kind = kindOf(name, text);
  if (!kind) throw new Error("It isn't a DXF or SVG drawing.");
  const d = readDrawing(text, kind);
  const o = defaultOptions(d, kind);
  const shown = d.layers.filter((l) => !l.off).map((l) => l.name);
  // (apart: drawn with the rest, everything inside the sheet would be its holes)
  const sheetLayers = shown.filter(isSheetLayer);
  const sheet = sheetLayers.length ? importDrawing(d, { ...o, layers: sheetLayers }).shapes.sort((a, b) => b.area - a.area)[0] : undefined;
  const { shapes, open } = importDrawing(d, { ...o, layers: shown.filter((l) => !isSheetLayer(l)) });
  // (drawn on the zones' own layer: a rectangle of the sheet's size, what is in it being its holes)
  const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
  const frame = sheet ? undefined : shapes.find((s) => near(s.w, sheetSize.width) && near(s.h, sheetSize.height));
  const from = sheet?.at ?? frame?.at ?? { x: 0, y: 0 };
  const zones = shapes.flatMap((s) => {
    const dx = s.at.x - from.x, dy = s.at.y - from.y;
    return (s === frame ? s.holes : [s.outline]).map((loop) => zoneAt(loop, dx, dy));
  });
  if (!zones.length) throw new Error(`It has no closed shapes${sheet || frame ? " besides the sheet" : ""}.`);
  return { zones, origin: sheet || frame ? "sheet" : "drawing", open: open.length };
}
