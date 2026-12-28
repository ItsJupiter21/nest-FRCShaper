// Copied from nest-bench (src/import/, MIT, the same author), with only DXF and SVG: a drawing read, its layers scaled to mm, its
// pieces joined into contours, and the closed ones into shapes. chain, dxf, geom, parts and svg beside this are its files too.
import { type ChainResult, type Contour, chain } from "./chain.ts";
import { type Drawing, readDxf } from "./dxf.ts";
import { type Mat, scale, transformPiece } from "./geom.ts";
import { type Shape, shapes } from "./parts.ts";
import { readSvg } from "./svg.ts";

export type Kind = "dxf" | "svg";

export function kindOf(name: string, text: string): Kind | null {
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "dxf" || ext === "svg") return ext;
  const head = text.slice(0, 2000).trimStart();
  if (/^0\s*\r?\n\s*SECTION/.test(head)) return "dxf";
  if (head.startsWith("<") && /<svg[\s>]/.test(head)) return "svg";
  return null;
}

export const readDrawing = (text: string, kind: Kind): Drawing => (kind === "dxf" ? readDxf(text) : readSvg(text));

export interface ImportOptions {
  /** mm in one of the drawing's units. */
  mmPerUnit: number;
  /** The layers to take; every layer that isn't off when left out. */
  layers?: string[];
  /** mm: ends this close are joined. 0.005 by default (5 µm). */
  join?: number;
  /** Close each open contour with a straight line from its end to its start. */
  closeOpen?: boolean;
}

export const JOIN = 0.005;

/**
 * What a layer's name says its closed contours are, as CAM layouts name them (nest-pack's own DXF: CUT-OUTSIDE,
 * CUT-INSIDE, SHEET): parts' outlines, holes, or the sheet's edge (left out unless chosen). Others: by nesting depth.
 */
export function layerRole(name: string): "outline" | "hole" | "sheet" | undefined {
  const n = name.trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (/^(cut-?)?(outside|outer|exterior|external|profile)(-?(cut|contour|profile|line))?$/.test(n)) return "outline";
  if (/^(cut-?)?(inside|inner|interior|internal|holes?)(-?(cut|contour|profile|line))?$/.test(n)) return "hole";
  if (/^(sheets?|sheet-?edges?|stock|material|border|no-?go|keep-?out)$/.test(n)) return "sheet";
  return undefined;
}

export function defaultOptions(d: Drawing, kind: Kind): ImportOptions {
  return {
    mmPerUnit: d.units.mmPerUnit ?? (kind === "svg" ? 25.4 / 96 : 1),
    layers: d.layers.filter((l) => !l.off && layerRole(l.name) !== "sheet").map((l) => l.name), join: JOIN,
  };
}

export interface ImportResult extends Omit<ChainResult, "contours"> {
  shapes: Shape[];
  /** Contours that don't close (mm), after joining, and the ones closed by a line when asked. */
  open: Contour[];
  closedByLine: number;
  /** Loops of no area, dropped. */
  tiny: number;
  /** Loops that cross another (neither inside nor outside it): the parts made of them are likely wrong. */
  crossing: number;
}

export function importDrawing(d: Drawing, o: ImportOptions): ImportResult {
  const layers = new Set(o.layers ?? d.layers.filter((l) => !l.off).map((l) => l.name));
  const m: Mat = scale(o.mmPerUnit);
  const drawn = d.drawn.filter((x) => layers.has(x.layer)).map((x) => ({ piece: transformPiece(x.piece, m), layer: x.layer, block: x.block }));
  const c = chain(drawn, o.join ?? JOIN);
  const closed = c.contours.filter((k) => k.closed);
  const open = c.contours.filter((k) => !k.closed);
  let closedByLine = 0;
  if (o.closeOpen) {
    for (const k of open) {
      const a = k.pieces[k.pieces.length - 1].b, b = k.pieces[0].a;
      closed.push({ ...k, pieces: [...k.pieces, { kind: "line", a, b }], closed: true });
      closedByLine++;
    }
  }
  const s = shapes(closed.map((k) => {
    const roles = new Set(k.layers.map(layerRole));
    const role = roles.size === 1 ? [...roles][0] : undefined;
    return { ...k, role: role === "outline" || role === "hole" ? role : undefined };
  }));
  return {
    shapes: s.shapes, open: o.closeOpen ? [] : open, closedByLine, tiny: s.tiny, crossing: s.crossing,
    duplicates: c.duplicates, branches: c.branches, widestJoin: c.widestJoin,
  };
}
