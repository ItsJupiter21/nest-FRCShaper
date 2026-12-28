// Nest's pure logic: no frcshaper calls, so it runs in Node as it is (test/logic.test.js).
// Lengths are mm everywhere, as in the API; `units` ("mm" | "in") is only for what the person reads.

export const IN = 25.4;
const FT = 12 * IN;

// ── Where the line comes up ────────────────────────────────────────────────────────────────────────────────────────────

/** A plate: at most this thick (mm) … */
export const MAX_THICKNESS = 20.6;
/** … and at least this many times wider than thick. */
export const MIN_WIDTH_RATIO = 4;
/** Picks of the same thickness: within this (mm). */
export const SAME_THICKNESS = 0.01;
/** At most this many picked parts. */
export const MAX_PICKS = 200;

/**
 * Whether a part is flat, from `geometry.outline` (its thickness across the plate and its box in the plate's plane).
 * "Wider" is the part's larger side in the plate's plane: a strip 20 × 500 mm
 * of 6 mm plate is a plate to nest.
 */
export function isFlat(outline) {
  if (!outline || !(outline.thickness > 0)) return false;
  const [u0, v0, u1, v1] = outline.box;
  const wide = Math.max(u1 - u0, v1 - v0);
  return outline.thickness <= MAX_THICKNESS + 1e-9 && wide >= MIN_WIDTH_RATIO * outline.thickness - 1e-9;
}

/** An Origin Cube: FRCShaper's own feature. Its type isn't documented, so it goes by its type or its name. */
export const isOriginCube = (f) => /origin\s*-?\s*cube/i.test(`${f.type ?? ""} ${f.name ?? ""}`);

/** The feature limit setting: a Part Studio for the line has fewer features than this (ps.features leaves out the origin and planes). */
export const FEATURE_LIMITS = { under5: 5, under10: 10, under20: 20, any: Infinity };

/** Whether this Part Studio is one meant for laying out. */
export function placeAllows(features, { featureLimit = "under10", noOriginCube = true } = {}) {
  const limit = FEATURE_LIMITS[featureLimit] ?? 10;
  if (features.length >= limit) return false;
  if (noOriginCube && features.some(isOriginCube)) return false;
  return true;
}

/**
 * What the line says for the picked parts, from their outlines: { ok, thickness, parts } or { ok: false, why }.
 * `picks`: [{ part, name, outline }] (outline null: geometry.outline says it is no plate; { unread }: it couldn't be read).
 */
export function judgePicks(picks, units) {
  if (picks.length > MAX_PICKS)
    return { ok: false, why: `Can't nest these: Nest takes up to ${MAX_PICKS} parts at a time, and ${picks.length} are picked.` };
  const unread = picks.find((p) => p.outline?.unread);
  if (unread) return { ok: false, why: `couldn't read ${unread.name || "this part"}'s shape (${unread.outline.unread})` };
  for (const p of picks) if (!isFlat(p.outline)) return { ok: false, why: `${p.name || "This part"} isn't flat` };
  const t = picks[0].outline.thickness;
  if (picks.some((p) => Math.abs(p.outline.thickness - t) > SAME_THICKNESS)) return { ok: false, why: "the parts aren't all the same thickness" };
  return { ok: true, thickness: t, parts: picks.map((p) => p.part), label: picks.length === 1 ? `Nest every ${length(t, units, 3)} part on sheets` : "Nest on sheets" };
}

// ── Showing lengths ────────────────────────────────────────────────────────────────────────────────────────────────────

const trim = (n, places) => String(Number(n.toFixed(places)));

/** A length in the person's units: "6.35 mm", "0.25 in". */
export function length(mm, units, places = units === "in" ? 3 : 2) {
  return units === "in" ? `${trim(mm / IN, places)} in` : `${trim(mm, places)} mm`;
}

/** 1,234 */
export const count = (n) => Math.round(n).toLocaleString("en-US");

// ── The pills ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The line's sheets: width along X, height along Y, mm. They all lie with their long side along X, the ft ones too: "2 × 4 ft"
 * is 4 ft wide and 2 ft high. `inches`: what goes into Sheet layout for the ft ones.
 */
export const SHEETS = [
  { id: "1000x600", w: 1000, h: 600 },
  { id: "2x4ft", label: "2 × 4 ft", w: 4 * FT, h: 2 * FT, inches: [48, 24] },
  { id: "2x2ft", label: "2 × 2 ft", w: 2 * FT, h: 2 * FT, inches: [24, 24] },
  { id: "2x3ft", label: "2 × 3 ft", w: 3 * FT, h: 2 * FT, inches: [36, 24] },
  { id: "4x4ft", label: "4 × 4 ft", w: 4 * FT, h: 4 * FT, inches: [48, 48] },
  { id: "4x8ft", label: "4 × 8 ft", w: 8 * FT, h: 4 * FT, inches: [96, 48] },
  { id: "2000x1000", w: 2000, h: 1000 },
  { id: "2500x1250", w: 2500, h: 1250 },
];

/** A sheet's name: the ft ones keep theirs; mm ones in the person's units ("1000 × 600", "39.4 × 23.6 in"). */
export function sheetLabel(sheet, units) {
  if (sheet.label) return sheet.label;
  return units === "in" ? `${trim(sheet.w / IN, 1)} × ${trim(sheet.h / IN, 1)} in` : `${trim(sheet.w, 1)} × ${trim(sheet.h, 1)}`;
}

/** The sheets on offer beside the saved ones: the fixed ones and the person's own (Settings), if any. */
export function sheetsOnOffer(own) {
  const row = Array.isArray(own) ? own[0] : null;
  const w = Number(row?.w), h = Number(row?.h);
  const ok = w >= 50 && w <= 10000 && h >= 50 && h <= 10000;
  return [...SHEETS, ...(ok ? [{ id: "own", w, h }] : [])];
}

/**
 * The references to try for Sheet layout. `released`: Nest's own, newest first, each { ref, zones: false for one from before no-go
 * zones and parts in holes, "rows" for V35's list, "text" for JSON }. `linked`: the person's own copy (Settings), used alone. `byName`: the toolbar's, whichever version that is. With
 * `zones` wanted, only those that have them: another would lay parts on them.
 */
export function layoutRefs({ released, linked, byName, zones }) {
  if (linked) return [{ ref: linked, zones: zones ? "rows" : false }];
  const own = released.filter((r) => r.zones || !zones);
  return zones ? own : [...own, { ref: byName, zones: false }];
}

/** How many no-go zones an export has. */
export function zonesIn(text) {
  try {
    return JSON.parse(text).settings.keepOut?.length ?? 0;
  } catch {
    return 0;
  }
}

/** Spacing: metric in mm, imperial in inches (shown as fractions). */
export const SPACING_MM = [2, 3, 5, 7, 10, 12, 15, 20];
export const SPACING_IN = [
  [1, 16],
  [1, 8],
  [3, 16],
  [1, 4],
  [3, 8],
  [1, 2],
  [5, 8],
  [3, 4],
];
export const MAX_CUSTOM_SPACING = 100;

export function spacingOptions(units) {
  const opts =
    units === "in"
      ? SPACING_IN.map(([n, d]) => ({ id: `in:${n}/${d}`, label: `${n}/${d}"` }))
      : SPACING_MM.map((n) => ({ id: `mm:${n}`, label: `${n} mm` }));
  return [...opts, { id: "custom", label: "Custom…", typed: true }];
}
export const defaultSpacing = (units) => (units === "in" ? "in:3/8" : "mm:10");

/** A spacing pill's value as mm and as the expression Sheet layout gets: { mm, expr }, or null for anything else. */
export function spacingOf(id) {
  let m = /^mm:([\d.]+)$/.exec(id ?? ""); // (one of the pill's, or a length typed into it)
  if (m && Number(m[1]) <= MAX_CUSTOM_SPACING) return { mm: Number(m[1]), expr: `${m[1]} mm` };
  m = /^in:(\d+)\/(\d+)$/.exec(id ?? "");
  if (m) return { mm: (Number(m[1]) * 254) / (Number(m[2]) * 10), expr: `(${m[1]}/${m[2]}) in` };
  return null;
}

/** A length in mm as an expression for Onshape ("12.7 mm"): to the nanometre, so inch values stay exact. */
export const lengthExpr = (mm) => `${trim(mm, 6)} mm`;

/** The choice that opens the Saved sheets panel on a new one; saved there, it is used (main.js runLine). */
export const NEW_SETTINGS = "new";

/** A saved sheet as a choice, with what it gives: "TR PC · 1000 × 600, 3 no-go zones", as far as it fits in the 60 characters. */
export function savedLabel(sheet, units) {
  const size = sheetLabel({ w: sheet.w, h: sheet.h }, units);
  const n = sheet.zones?.length ?? 0;
  const all = [`${sheet.label} · ${size}${n ? `, ${n} no-go zone${n > 1 ? "s" : ""}` : ""}`, `${sheet.label} · ${size}`, sheet.label];
  return all.find((s) => s.length <= 60) ?? sheet.label;
}

/**
 * The pills for the picked parts (Parts only with 2+ picked). With `saved` sheets: saved settings or
 * new ones, and which saved sheet; no Part gap pill, as a sheet has its own. Without: `sheets`, with new settings last, and the spacing.
 */
export function linePills({ picks, thickness, units, sheets, sheetDefault, saved = [] }) {
  const pills = [];
  if (picks >= 2)
    pills.push({
      id: "parts",
      label: "Parts",
      options: [
        { id: "these", label: `These ${picks} parts` },
        { id: "all", label: `All ${length(thickness, units, 3)} thick` },
      ],
      default: "these",
    });
  if (saved.length) {
    const use = [{ id: "saved", label: "Use saved settings" }, { id: NEW_SETTINGS, label: "New settings…" }];
    const options = saved.map((s) => ({ id: s.id, label: savedLabel(s, units) }));
    return [...pills, { id: "use", label: "Settings", options: use, default: "saved" }, { id: "sheet", label: "Select sheet", options, default: options[0].id }];
  }
  pills.push({
    id: "sheet",
    label: "Sheet",
    options: [...sheets.map((s) => ({ id: s.id, label: sheetLabel(s, units) })), { id: NEW_SETTINGS, label: "New settings…" }],
    default: sheets.some((s) => s.id === sheetDefault) ? sheetDefault : sheets[0].id,
  });
  pills.push({ id: "spacing", label: "Part gap", options: spacingOptions(units), default: defaultSpacing(units), max: MAX_CUSTOM_SPACING });
  return pills;
}

/**
 * Sheet layout's parameters for an insert (by Onshape's own ids, as sheetLayout.fs names them).
 * `every`: every part of this thickness (one pick, or "All … thick"); else the picked parts. `zones` (rows) or `noGoZones` (JSON), `partsInHoles`
 * and `commonLine` (with its `kerf`, mm) only when given: versions of Sheet layout before them refuse them.
 */
export function sheetLayoutParams({ every, thickness, parts, sheet, spacingExpr, margin, zones, noGoZones, partsInHoles, commonLine, kerf }) {
  const params = {
    pick: every ? "THICKNESS" : "PICK",
    width: sheet.inches ? `${sheet.inches[0]} in` : lengthExpr(sheet.w),
    height: sheet.inches ? `${sheet.inches[1]} in` : lengthExpr(sheet.h),
    margin: lengthExpr(margin),
    distance: spacingExpr,
    layout: "",
  };
  if (every) params.thickness = lengthExpr(thickness);
  else params.items = parts.map((part) => ({ part, copies: 1 }));
  if (zones?.length) params.zones = zones;
  if (noGoZones) params.noGoZones = noGoZones;
  if (partsInHoles !== undefined) params.partsInHoles = partsInHoles;
  if (commonLine !== undefined) params.commonLine = commonLine;
  if (commonLine) params.kerf = lengthExpr(kerf);
  return params;
}

// ── Sheet layout features and their exports ──────────────────────────────────────────────────────────────────────────

/** A Sheet layout feature in `ps.features()`: a custom feature's `type` is the name its FeatureScript exports. */
export const isSheetLayout = (f) => f.type === "sheetLayout";

/**
 * What a Sheet layout gives to pack:
 *   { kind: "ok", text }            its export
 *   { kind: "laidOut" }             a layout that still fits every part: no export
 *   { kind: "noParts" }             it lists no parts (it fails, and sets no variable)
 *   { kind: "building" }            Onshape hasn't built it yet
 * `variable`: its variable from vars.list (the one whose handle is the feature's), or undefined.
 */
export function exportState(feature, variable) {
  if (feature.status === null) return { kind: "building" };
  if (typeof variable?.value !== "string") return { kind: "noParts" };
  if (variable.value) return { kind: "ok", text: variable.value };
  return { kind: feature.params?.layout ? "laidOut" : "noParts" };
}

/**
 * The export as nest-pack gets it: its own `partsInHoles` and `commonLine` (with its `kerf`) where it has them; otherwise the
 * settings', the export then passed on as `nest-layout 4`. Gives an object for parseExport, or the text as it was when it isn't JSON (parseExport says why).
 */
export function withSettings(text, { partsInHoles, commonLine, kerf }) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return text;
  }
  if (!data || typeof data !== "object" || !data.settings) return data;
  const s = data.settings;
  if ("partsInHoles" in s && "commonLine" in s) return data;
  if (data.format === "nest-layout 3") data.format = "nest-layout 4";
  if (!("partsInHoles" in s)) s.partsInHoles = !!partsInHoles;
  if (!("commonLine" in s)) {
    s.commonLine = !!commonLine;
    if (commonLine) s.kerf = kerf;
  }
  return data;
}

/** All copies in an export. */
export const totalCopies = (data) => (data?.parts ?? []).reduce((n, p) => n + (Number(p.copies) || 0), 0);

// ── The card ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The headline: "Laying out…", "All 19 parts on 2 sheets", "17 of 19 parts on 2 sheets", "No layout". */
export function headline({ placedCount, total, sheets, ended }) {
  if (placedCount === undefined) return ended ? "No layout" : "Laying out…";
  const s = `${count(sheets)} ${sheets === 1 ? "sheet" : "sheets"}`;
  return placedCount >= total ? `All ${count(total)} ${total === 1 ? "part" : "parts"} on ${s}` : `${count(placedCount)} of ${count(total)} ${total === 1 ? "part" : "parts"} on ${s}`;
}

/** "71% packed, 120 mm free on the last sheet. Shared cuts: 12% less cutting. 1,234 tries in 12 s." `common`: nest-pack's commonLines. */
export function statusLine({ use, common, sheets, tries, ms, units }) {
  const parts = [];
  if (use) parts.push(`${Math.round(use.efficiency * 100)}% packed, ${length(use.free, units, units === "in" ? 1 : 0)} free ${sheets === 1 ? "on the sheet" : "on the last sheet"}.`);
  if (common?.total > 0) parts.push(`Shared cuts: ${Math.round((100 * common.saved) / common.total)}% less cutting.`);
  parts.push(`${count(tries)} ${tries === 1 ? "try" : "tries"} in ${Math.floor(ms / 1000)} s.`);
  return parts.join(" ");
}

/** Why a run ended. */
export const ENDED = {
  stopped: "Stopped.",
  quiet: "Stopped: nothing better in the last minute.",
  none: "No part fits on the sheet.",
  apply: "Stopped at Apply.",
  failed: "The nesting couldn't run in this browser.",
};

/** The parts that didn't make it: "Part 3 (2 copies) is too big for the sheet." / "Part 4 (1 copy) didn't fit." */
export function missingLines(missing, tooBig = []) {
  const big = new Set(tooBig.map(String));
  return missing.map(({ id, count: n }) => `Part ${id} (${count(n)} ${n === 1 ? "copy" : "copies"}) ${big.has(String(id)) ? "is too big for the sheet." : "didn't fit."}`);
}

/** "<feature name> - 2 sheets.dxf" (without what a file's name can't have) */
export const dxfName = (feature, sheets) =>
  `${feature.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Sheet layout"} - ${sheets} ${sheets === 1 ? "sheet" : "sheets"}.dxf`;
