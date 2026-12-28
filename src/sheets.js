// The person's own sheets, each with its no-go zones: what a saved one (a .nestsheet.json file) holds, whether it is right, and
// what Sheet layout gets for it. No frcshaper calls. Lengths are mm; places are from the sheet's lower left corner.
//
//   { format: "nest-sheet 1", name, width, height, zones: [
//       { kind: "strip", side: "left" | "right" | "top" | "bottom", depth },
//       { kind: "rectangle", x, y, width, height, repeat? },     x, y: its lower left corner
//       { kind: "circle", x, y, diameter, repeat? } ] }           x, y: its middle
//   repeat: { count, stepX, stepY }: that many in a row
//   and, each only if the sheet has its own (else Nest's setting, or the Spacing pill, counts):
//     margin, spacing (mm), partsInHoles (true or false), commonLine (true or false; true may have its kerf, mm)
//
// or a set, several sheets in one file: { format: "nest-sheet 1", name, sheets: [ { name, width, height, zones }, … ] }
//
// FRCShaper checks only a file's name and format when it is uploaded, so all of it is checked here, whenever it is read.

export const SHEET_FORMAT = "nest-sheet 1";
/** The most sheets kept (and items: mod.json's `max`), those in sets counted: FRCShaper shows a pill's first 30 choices, and the usual sheets are among them. */
export const MAX_SHEETS = 20;
/** The most zones on one: FRCShaper shows a field's first 50 choices. */
export const MAX_ZONES = 50;
/** mm: a sheet's sides, as the "Your own sheet" setting has them. */
export const SIDE = { min: 50, max: 10_000 };
/** mm: how big a zone may be, and how far from the corner. */
export const ZONE = { min: 0.1, max: 10_000 };
/** mm: a sheet's own edge margin (as the setting has it) and spacing (as the pill takes it). */
export const MARGIN = { min: 0, max: 200 };
export const SPACING = { min: 0.1, max: 100 };
export const KERF = { min: 0, max: 20 };
export const REPEAT = { min: 2, max: 100 };
/** A sheet's id in the pill is "saved:" and its name, and FRCShaper cuts ids to 40 characters. */
const NAME_MAX = 34;
const SET_MAX = 60;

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
  const own = {};
  for (const [key, range, what] of [["margin", MARGIN, "edge margin"], ["spacing", SPACING, "spacing"]]) {
    if (v[key] === undefined) continue;
    if (!inside(v[key], range)) return { problem: `Its ${what} has to be ${range.min} to ${range.max} mm.` };
    own[key] = v[key];
  }
  for (const [key, what] of [["partsInHoles", "parts in holes"], ["commonLine", "common-line cutting"]]) {
    if (v[key] === undefined) continue;
    if (typeof v[key] !== "boolean") return { problem: `Its ${what} has to be true or false.` };
    own[key] = v[key];
  }
  if (own.commonLine && v.kerf !== undefined) {
    if (!inside(v.kerf, KERF)) return { problem: `Its kerf has to be ${KERF.min} to ${KERF.max} mm.` };
    own.kerf = v.kerf;
  }
  return { sheet: { format: SHEET_FORMAT, name, width: v.width, height: v.height, zones, ...own } };
}

/** A set: one item (one file) with several sheets in it. */
const isSet = (item) => isObject(item) && item.sheets !== undefined;
const nameOf = (x) => (typeof x?.name === "string" ? x.name.trim() : "");
/** A sheet of a set: the set has the format; one of its own (a sheet's file put in a set) has to be right too. */
const readIn = (s) => readSheet(isObject(s) ? { format: SHEET_FORMAT, ...s } : s);

/** What tells a sheet from every other: its set and its name. A sheet in a file of its own has no set. */
export const keyOf = (sheet) => JSON.stringify([sheet.set ?? "", sheet.name]);

/**
 * What storage holds: { sheets, broken: [{ name, problem }] }, the sheets of sets among them, each with its `set`. A broken one is
 * left where it is and not offered; the others of its set are.
 */
export function readSheets(stored) {
  const sheets = [], broken = [], items = new Set(), keys = new Set();
  const add = ({ sheet, problem }, raw, set) => {
    const own = nameOf(sheet ?? raw).slice(0, NAME_MAX) || "A sheet without a name";
    const name = set ? `${own} (in ${set})` : own;
    if (sheet && set) sheet.set = set;
    if (problem) broken.push({ name, problem });
    else if (keys.has(keyOf(sheet))) broken.push({ name, problem: "Another sheet has this name." });
    else if (sheets.length >= MAX_SHEETS) broken.push({ name, problem: `Nest offers ${MAX_SHEETS} sheets at most.` });
    else keys.add(keyOf(sheet)) && sheets.push(sheet);
  };
  for (const item of Array.isArray(stored) ? stored : []) {
    const set = nameOf(item);
    if (!isSet(item)) {
      add(readSheet(item), item);
      continue;
    }
    const problem =
      item.format !== SHEET_FORMAT ? "It isn't a set of this version of Nest."
      : !set || set.length > SET_MAX ? `A set needs a name of at most ${SET_MAX} characters.`
      : items.has(set) ? "Another set has this name."
      : !Array.isArray(item.sheets) || !item.sheets.length ? "There are no sheets in it."
      : null;
    if (problem) {
      broken.push({ name: set.slice(0, SET_MAX) || "A set without a name", problem });
      continue;
    }
    items.add(set);
    for (const s of item.sheets) add(readIn(s), s, set);
  }
  return { sheets, broken };
}

/** Where storage has a sheet (its keyOf): [item, place in the set or -1], or null. */
function find(items, key) {
  if (key === null) return null;
  const [set, name] = JSON.parse(key);
  const i = items.findIndex((x) => nameOf(x) === (set || name) && isSet(x) === !!set);
  if (i < 0 || !set) return i < 0 ? null : [i, -1];
  const j = Array.isArray(items[i].sheets) ? items[i].sheets.findIndex((s) => nameOf(s) === name) : -1;
  return j < 0 ? null : [i, j];
}

/** The items without the sheet at `at`; a set goes with its last sheet. */
const without = (items, [i, j]) =>
  items.flatMap((x, k) => {
    if (k !== i) return [x];
    const sheets = j < 0 ? [] : x.sheets.filter((_, n) => n !== j);
    return sheets.length ? [{ ...x, sheets }] : [];
  });

/** The stored list without the sheet `was` (its keyOf). */
export function removeSheet(stored, was) {
  const items = Array.isArray(stored) ? stored : [];
  const at = find(items, was);
  return at ? without(items, at) : items;
}

/**
 * The stored list with `draft` in it, in the place of the one that was `was` (its keyOf; null: a new one): { items, sheet }, or
 * { problem }. `draft.set`: the name of the set it goes in, made if there is none; "" for a file of its own. Everything else in the
 * list stays as it is, broken ones too.
 */
export function putSheet(stored, draft, was = null) {
  const { sheet, problem } = readSheet({ ...draft, format: SHEET_FORMAT });
  if (problem) return { problem };
  const set = typeof draft.set === "string" ? draft.set.trim() : "";
  if (set.length > SET_MAX) return { problem: `Give its set a name of at most ${SET_MAX} characters.` };
  const items = Array.isArray(stored) ? stored : [];
  const at = find(items, was);
  if (!at && items.reduce((n, x) => n + (Array.isArray(x?.sheets) ? x.sheets.length : 1), 0) >= MAX_SHEETS)
    return { problem: `There's room for ${MAX_SHEETS} sheets, those in sets counted. Remove one first.` };
  const taken = { problem: `You already have a sheet called "${sheet.name}"${set ? ` in "${set}"` : ""}.` };
  const one = `FRCShaper keeps one file by a name. Pick another name.`;
  if (!set) {
    const other = items.findIndex((x, i) => nameOf(x) === sheet.name && !(at?.[0] === i && (at[1] < 0 || x.sheets.length === 1)));
    if (other >= 0) return isSet(items[other]) ? { problem: `You already have a set called "${sheet.name}", and ${one}` } : taken;
    if (at && at[1] < 0) return { sheet, items: items.map((x, i) => (i === at[0] ? sheet : x)) };
    return { sheet, items: [...(at ? without(items, at) : items), sheet] };
  }
  const { format, ...inSet } = sheet;
  const i = items.findIndex((x, k) => nameOf(x) === set && !(at?.[0] === k && at[1] < 0));
  const made = { sheet: { ...sheet, set } };
  if (i < 0) return { ...made, items: [...(at ? without(items, at) : items), { format: SHEET_FORMAT, name: set, sheets: [inSet] }] };
  if (!isSet(items[i])) return { problem: `You already have a sheet called "${set}", and ${one}` };
  if (!Array.isArray(items[i].sheets) || items[i].format !== SHEET_FORMAT) return { problem: `The set "${set}" can't be used. Remove it, or pick another name.` };
  const here = at?.[0] === i ? at[1] : -1;
  if (items[i].sheets.some((s, k) => k !== here && nameOf(s) === sheet.name)) return taken;
  const sheets = here < 0 ? [...items[i].sheets, inSet] : items[i].sheets.map((s, k) => (k === here ? inSet : s));
  const next = items.map((x, k) => (k === i ? { ...x, sheets } : x));
  return { ...made, items: at && here < 0 ? without(next, at) : next };
}

/** Each sheet's name as a choice: with its set where another has the same name. (FRCShaper cuts a choice to 60 characters.) */
export const labelsOf = (sheets) =>
  sheets.map((s) => {
    if (!s.set || sheets.filter((x) => x.name === s.name).length < 2) return s.name;
    const room = 60 - s.name.length - 3;
    return `${s.name} (${s.set.length > room ? `${s.set.slice(0, room - 1)}…` : s.set})`;
  });

/** 53 bits of a text as letters and digits (cyrb53): a set's and a sheet's names together are too long for an id. */
function hash(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** The saved sheets as the line offers them (logic.js SHEETS' shape). The ids stay the same, so FRCShaper remembers the choice. */
export const offered = (sheets) => {
  const labels = labelsOf(sheets);
  return sheets.map((s, i) => ({ id: s.set ? `set:${hash(keyOf(s))}` : `saved:${s.name}`, label: labels[i], w: s.width, h: s.height, zones: s.zones, margin: s.margin, spacing: s.spacing, partsInHoles: s.partsInHoles, commonLine: s.commonLine, kerf: s.kerf }));
};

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
