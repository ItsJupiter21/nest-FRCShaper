// The person's own sheets, each with its no-go zones: what a saved one (a .nestsheet.json file) holds, whether it is right, and
// what Sheet layout gets for it. No frcshaper calls. Lengths are mm; places are from the sheet's lower left corner.
//
//   { format: "nest-sheet 1", name, width, height, zones: [
//       { kind: "strip", side: "left" | "right" | "top" | "bottom", depth },
//       { kind: "rectangle", x, y, width, height, repeat? },     x, y: its lower left corner
//       { kind: "circle", x, y, diameter, repeat? } ] }           x, y: its middle
//   repeat: { count, stepX, stepY }: that many in a row
//
// FRCShaper checks only a file's name and format when it is uploaded, so all of it is checked here, whenever it is read.

export const SHEET_FORMAT = "nest-sheet 1";
/** The most sheets kept (mod.json's `max`): FRCShaper shows a pill's first 30 choices, and the usual sheets are among them. */
export const MAX_SHEETS = 20;
/** The most zones on one: FRCShaper shows a field's first 50 choices. */
export const MAX_ZONES = 50;
/** mm: a sheet's sides, as the "Your own sheet" setting has them. */
export const SIDE = { min: 50, max: 10_000 };
/** mm: how big a zone may be, and how far from the corner. */
export const ZONE = { min: 0.1, max: 10_000 };
export const REPEAT = { min: 2, max: 100 };
/** A sheet's id in the pill is "saved:" and its name, and FRCShaper cuts ids to 40 characters. */
const NAME_MAX = 34;

export const KINDS = { strip: "Side strip", rectangle: "Rectangle", circle: "Circle" };
export const SIDES = { right: "Right", left: "Left", top: "Top", bottom: "Bottom" };

const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const inside = (v, { min, max }) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const own = (o, k) => typeof k === "string" && Object.hasOwn(o, k);
const PLACE = { min: -ZONE.max, max: ZONE.max };

/** A zone with only what it needs, or a text: what is wrong with it. */
function readZone(z) {
  if (!isObject(z) || !own(KINDS, z.kind)) return "its kind isn't strip, rectangle or circle";
  if (z.kind === "strip") {
    if (!own(SIDES, z.side)) return "its side isn't left, right, top or bottom";
    return inside(z.depth, ZONE) ? { kind: "strip", side: z.side, depth: z.depth } : "its depth isn't right";
  }
  if (!inside(z.x, PLACE) || !inside(z.y, PLACE)) return "its place (x, y) isn't right";
  const zone = { kind: z.kind, x: z.x, y: z.y };
  for (const k of z.kind === "circle" ? ["diameter"] : ["width", "height"]) {
    if (!inside(z[k], ZONE)) return `its ${k} isn't right`;
    zone[k] = z[k];
  }
  if (z.repeat !== undefined) {
    const r = z.repeat;
    if (!isObject(r) || !Number.isInteger(r.count) || !inside(r.count, REPEAT)) return `its repeat count isn't ${REPEAT.min} to ${REPEAT.max}`;
    if (!inside(r.stepX, PLACE) || !inside(r.stepY, PLACE)) return "its repeat steps aren't right";
    zone.repeat = { count: r.count, stepX: r.stepX, stepY: r.stepY };
  }
  return zone;
}

/** What the strips take off each side (the deepest on a side counts). */
export function stripsOf(zones) {
  const s = { left: 0, right: 0, top: 0, bottom: 0 };
  for (const z of zones) if (z.kind === "strip") s[z.side] = Math.max(s[z.side], z.depth);
  return s;
}

/** A saved sheet, checked: { sheet } with only what belongs in it, or { problem }: a sentence. */
export function readSheet(v) {
  if (!isObject(v) || v.format !== SHEET_FORMAT) return { problem: "It isn't a sheet of this version of Nest." };
  const name = typeof v.name === "string" ? v.name.trim() : "";
  if (!name || name.length > NAME_MAX) return { problem: `Give it a name of at most ${NAME_MAX} characters.` };
  if (!inside(v.width, SIDE) || !inside(v.height, SIDE)) return { problem: `Its width and height have to be ${SIDE.min} to ${SIDE.max} mm.` };
  const list = v.zones ?? [];
  if (!Array.isArray(list)) return { problem: "Its no-go zones aren't a list." };
  if (list.length > MAX_ZONES) return { problem: `It has more than ${MAX_ZONES} no-go zones.` };
  const zones = list.map(readZone);
  const bad = zones.findIndex((z) => typeof z === "string");
  if (bad >= 0) return { problem: `No-go zone ${bad + 1}: ${zones[bad]}.` };
  const s = stripsOf(zones);
  if (s.left + s.right >= v.width || s.top + s.bottom >= v.height) return { problem: "Its side strips cover the whole sheet." };
  return { sheet: { format: SHEET_FORMAT, name, width: v.width, height: v.height, zones } };
}

/** What storage holds: { sheets, broken: [{ name, problem }] }. A broken one is left where it is, and not offered. */
export function readSheets(stored) {
  const sheets = [], broken = [], names = new Set();
  for (const item of Array.isArray(stored) ? stored : []) {
    const { sheet, problem } = readSheet(item);
    const name = sheet?.name ?? String(item?.name ?? "A sheet without a name").slice(0, NAME_MAX);
    if (problem) broken.push({ name, problem });
    else if (names.has(name)) broken.push({ name, problem: "Another sheet has this name." });
    else names.add(name) && sheets.push(sheet);
  }
  return { sheets, broken };
}

/**
 * The stored list with `draft` in it, in the place of the one called `was` (null: a new one): { items, sheet }, or { problem }.
 * Everything else in the list stays as it is, broken ones too.
 */
export function putSheet(stored, draft, was = null) {
  const { sheet, problem } = readSheet({ ...draft, format: SHEET_FORMAT });
  if (problem) return { problem };
  const items = Array.isArray(stored) ? stored : [];
  const nameOf = (x) => (typeof x?.name === "string" ? x.name.trim() : null);
  const at = was === null ? -1 : items.findIndex((x) => nameOf(x) === was);
  if (items.some((x, i) => i !== at && nameOf(x) === sheet.name)) return { problem: `You already have a sheet called "${sheet.name}".` };
  if (at < 0 && items.length >= MAX_SHEETS) return { problem: `There's room for ${MAX_SHEETS} sheets. Remove one first.` };
  return { sheet, items: at < 0 ? [...items, sheet] : items.map((x, i) => (i === at ? sheet : x)) };
}

/** A saved sheet as the line offers it (logic.js SHEETS' shape). */
export const offered = (sheet) => ({ id: `saved:${sheet.name}`, label: sheet.name, w: sheet.width, h: sheet.height, zones: sheet.zones });

const mm = (v) => `${Number(v.toFixed(6))} mm`;
/** Zones as Sheet layout's `zones` rows (its parameters' ids and choices: nest-pack's featurescript/nestCommon.fs). */
export const zoneRows = (zones) =>
  zones.map((z) => {
    if (z.kind === "strip") return { zoneKind: "STRIP", zoneSide: z.side.toUpperCase(), zoneDepth: mm(z.depth) };
    return {
      zoneKind: z.kind.toUpperCase(),
      zoneX: mm(z.x),
      zoneY: mm(z.y),
      ...(z.kind === "circle" ? { zoneDiameter: mm(z.diameter) } : { zoneWidth: mm(z.width), zoneHeight: mm(z.height) }),
      zoneRepeat: !!z.repeat,
      ...(z.repeat ? { zoneCount: String(z.repeat.count), zoneStepX: mm(z.repeat.stepX), zoneStepY: mm(z.repeat.stepY) } : {}),
    };
  });

/** How many zones Sheet layout exports for these: one per side with strips, and every repeat on its own. */
export const exportedZones = (zones) =>
  Object.values(stripsOf(zones)).filter((d) => d > 0).length + zones.reduce((n, z) => n + (z.kind === "strip" ? 0 : (z.repeat?.count ?? 1)), 0);

/** The sheet with its zones, for a drawing (y up, mm). `chosen`: the zone the person is changing, in the theme's accent. */
export function sheetDrawing({ width: W, height: H, zones }, chosen = -1) {
  const shapes = [{ kind: "rect", x: 0, y: 0, w: W, h: H, fill: "subtle", stroke: "border", width: 2, scale: true }];
  zones.forEach((z, i) => {
    const look = { fill: i === chosen ? "accent" : "text", fillOpacity: i === chosen ? 0.45 : 0.2, id: `zone${i}`, label: zoneName(z, i) };
    const rect = (x, y, w, h) => shapes.push({ kind: "polygon", points: [x, y, x + w, y, x + w, y + h, x, y + h], ...look });
    if (z.kind === "strip") {
      const d = z.depth;
      if (z.side === "left") rect(0, 0, d, H);
      else if (z.side === "right") rect(W - d, 0, d, H);
      else if (z.side === "bottom") rect(0, 0, W, d);
      else rect(0, H - d, W, d);
      return;
    }
    for (let k = 0; k < (z.repeat?.count ?? 1); k++) {
      const x = z.x + k * (z.repeat?.stepX ?? 0), y = z.y + k * (z.repeat?.stepY ?? 0);
      if (z.kind === "rectangle") rect(x, y, z.width, z.height);
      else {
        const r = z.diameter / 2, points = [];
        for (let a = 0; a < 24; a++) points.push(x + r * Math.cos((a * Math.PI) / 12), y + r * Math.sin((a * Math.PI) / 12));
        shapes.push({ kind: "polygon", points, ...look });
      }
    }
  });
  return { shapes, view: [-0.03 * W, -0.03 * W, 1.06 * W, H + 0.06 * W], height: 260 };
}

const short = (v) => String(Number(v.toFixed(1)));
/** "2. Right side strip", "3. Circle, 4 in a row" */
export const zoneName = (z, i) =>
  `${i + 1}. ${z.kind === "strip" ? `${SIDES[z.side]} side strip` : KINDS[z.kind]}${z.repeat ? `, ${short(z.repeat.count)} in a row` : ""}`;
