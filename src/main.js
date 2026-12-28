// Nest, as a mod: the "Nest on sheets" line on flat parts in a Part Studio inserts Sheet layout (nest-pack's public
// FeatureScript); the Nest window reads Sheet layout's export, packs it with nest-pack in workers, checks and draws the best
// layout in another, and Apply writes it into Sheet layout's `layout` parameter. The key (mod.json) opens the window.
//
// The parts: logic.js (pure: units, pills, texts), window.js (draws the window again as things change), checker.js and its
// worker check-worker.js (nest-pack's check and DXF, and drawing.js), nest-pack (parseExport, startNesting) with its worker
// pack-worker.js, and engine-bytes.js (the engine's WebAssembly, sent to each packing worker). gen/ is written by build.mjs.
import { parseExport, startNesting } from "nest-pack";
import { keys } from "../mod.json";
import * as L from "./logic.js";
import { createChecker } from "./checker.js";
import { createWindow } from "./window.js";
import { createEditor } from "./editor.js";
import { KERF, MARGIN, SPACING, exportedZones, offered, readSheets, withoutJobs, zoneRows } from "./sheets.js";
import { drawingOf } from "./drawing.js";
import { engineBytes } from "./engine-bytes.js";
import { packWorker } from "./gen/pack-worker.js";
import { checkWorker } from "./gen/check-worker.js";

/** The key's name in messages, from mod.json. (A person can change the key, and the API doesn't say to what: GAPS.md.) */
const KEY = keys.find((k) => k.id === "nest").default;

/**
 * Sheet layout in Nest's public document: its document, version and Feature Studio (nest-pack's featurescript/README.md and
 * fsrun-imports.json). The microversion has to be there, but any 24 hex digits do (the docs' Part Studio page). V35 is the
 * newest (2026-12-28: no-go zones, parts in holes and common-line cutting); V32 and V24 are for a document that has loaded one
 * of those and refuses V35.
 */
const sheetLayoutRef = (version) => `dc45956bd159c37926df1355b::v${version}::e8a49a6a50e89a4b2bb7633dc::m${"0".repeat(24)}#sheetLayout`;
export const SHEET_LAYOUT_REF = sheetLayoutRef("d138e20c9f0faae49cf18c91");
export const SHEET_LAYOUT_OLDER = [sheetLayoutRef("250ce61dd52d8d20a03ae2b0"), sheetLayoutRef("7f27235ec38971792cdf279d")];
export const SHEET_LAYOUT_NAME = "Sheet layout";
/** Newest first. `zones`: how it takes no-go zones (logic.js layoutRefs); if it does, it has Parts in holes and Common-line cutting too. */
const RELEASED = [
  { ref: SHEET_LAYOUT_REF, zones: "rows" },
  ...SHEET_LAYOUT_OLDER.map((ref) => ({ ref, zones: false })),
];

const INSERT_WAIT = 30_000; // for a new Sheet layout to build and write its export
const APPLY_WAIT = 120_000; // for Onshape to rebuild after Apply (a big Part Studio is slow)
const TICK = 250; // the card's time and tries
const MAX_WORKERS = 16; // a mod's workers at once: the packing's and the check's

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TIMEOUT = Symbol("timeout");
/** `promise`, or TIMEOUT once `ms` pass (its timer cleared when the promise settles). */
function within(promise, ms) {
  let timer;
  const late = new Promise((r) => (timer = setTimeout(() => r(TIMEOUT), ms)));
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}
const why = (e) => String(e?.message ?? e).replace(/^[^:]*?: /, ""); // a refused call's message, without the mod's name
const dialogOpen = (e) => /dialog|sketch/i.test(why(e));
const busy = (e) => /busy/i.test(why(e));
const refRefused = (e) => /invalid type|didn't take that version/i.test(why(e)); // Onshape's words, or FRCShaper's when it couldn't be added at all

// ── Settings and where we are ─────────────────────────────────────────────────────────────────────────────────────────

const SETTING_IDS = ["line", "sheet", "ownSheet", "margin", "partsInHoles", "commonLine", "kerf", "featureLimit", "noOriginCube", "linkedRef"];
const settings = {};
let units = "in";

async function loadSettings() {
  for (const id of SETTING_IDS) settings[id] = await frcshaper.settings.get(id);
}

// The person's saved sheets (mod.json's `saved` setting "sheets": in the mod's storage, under that id)
/** What storage has, the jobs uploaded on the settings page made sheets there first. */
async function storedSheets() {
  const had = await frcshaper.storage.get("sheets");
  const items = withoutJobs(had);
  if (!items) return had;
  await frcshaper.storage.set("sheets", items);
  return items;
}
let savedSheets = [];
let toldBroken = "";
async function loadSheets() {
  try {
    const { sheets, broken } = readSheets(await storedSheets());
    savedSheets = offered(sheets);
    // (an uploaded file is only checked here: said once)
    const text = broken.map((b) => `"${b.name}" can't be used as a sheet: ${b.problem}`).join("\n");
    if (text && text !== toldBroken) await frcshaper.ui.note(text);
    toldBroken = text;
  } catch (e) {
    frcshaper.log("Nest: couldn't read the saved sheets", why(e));
  }
}
/** What Settings says about packing, for what a sheet or a Sheet layout doesn't say itself. */
const ownSettings = () => ({ partsInHoles: settings.partsInHoles !== false, commonLine: settings.commonLine === true, kerf: Number(settings.kerf ?? 0.2) });
const sheetsNow = () => L.sheetsOnOffer(settings.ownSheet);

const editor = createEditor({
  api: frcshaper,
  kerf: () => ownSettings().kerf,
  usual: () => ({ margin: Number(settings.margin ?? 10), spacing: L.spacingOf(L.defaultSpacing(units)).mm }),
  read: storedSheets,
  write: (items) => frcshaper.storage.set("sheets", items),
  saved: async () => {
    await loadSheets();
    rejudge(await frcshaper.selection.get());
  },
});

// ps.features(), read once and again after a change of features or tab
let featuresRead = null;
function features() {
  featuresRead ??= frcshaper.ps.features().catch((e) => {
    featuresRead = null;
    throw e;
  });
  return featuresRead;
}
// geometry.outline per part handle (handles last for the page), forgotten when features change
const outlines = new Map();
function outlineOf(part) {
  if (!outlines.has(part)) {
    const read = readOutline(part).then((o) => {
      // (a shape that couldn't be read is asked for again the next time)
      if (o?.unread && outlines.get(part) === read) outlines.delete(part);
      return o;
    });
    outlines.set(part, read);
  }
  return outlines.get(part);
}
/** The outline; null for a part that isn't a plate; { unread: why } when its shape couldn't be read, as just after a rebuild. */
async function readOutline(part) {
  let why = "";
  for (const wait of [0, 250, 750, 1500]) {
    if (wait) await sleep(wait);
    try {
      return await frcshaper.geometry.outline(part);
    } catch (e) {
      why = String(e?.message ?? e);
      if (/no flat outline/i.test(why)) return null;
    }
  }
  return { unread: why };
}

// ── The line ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What the line says for the selection it was worked out for: { key, result }. */
let judged = { key: null, result: { hide: true } };
let judging = null;
let judgingKey = null;
const keyOf = (items) => items.map((i) => i.handle).join(" ");

/** The picked parts' handles (a part, or a face or edge of one), or null when something else is picked. */
function partsOf(items) {
  const parts = [];
  for (const it of items) {
    const part = it.kind === "part" ? it.handle : it.part;
    if (!part) return null;
    if (!parts.some((p) => p.part === part)) parts.push({ part, name: it.name });
  }
  return parts.length ? parts : null;
}

async function judge(items) {
  if (!settings.line) return { hide: true };
  const ctx = await frcshaper.context();
  units = ctx.units; // (no event says it when the person changes them)
  if (ctx.tab !== "partStudio") return { hide: true };
  const picks = partsOf(items);
  if (!picks) return { hide: true };
  if (!L.placeAllows(await features(), settings)) return { hide: true };
  if (picks.length > L.MAX_PICKS) return L.judgePicks(picks, units);
  const withOutlines = await Promise.all(picks.map(async (p) => ({ ...p, outline: await outlineOf(p.part) })));
  return L.judgePicks(withOutlines, units);
}

/** Works out the line for this selection, then draws the line again with its title and pills. */
function rejudge(items) {
  const key = keyOf(items);
  judgingKey = key;
  const mine = (judging = judge(items)
    .catch(() => ({ hide: true }))
    .then(async (result) => {
      if (judging !== mine) return; // a newer selection is being worked out
      judged = { key, result };
      if (!result.hide) await addLine(result);
    }));
  return mine;
}

async function addLine(result) {
  const pills = result.ok
    ? L.linePills({
        picks: result.parts.length,
        thickness: result.thickness,
        units,
        sheets: sheetsNow(),
        sheetDefault: settings.sheet,
        saved: savedSheets,
      })
    : [];
  await frcshaper.prompts.add({
    id: "nest",
    label: result.ok ? result.label : result.why ? `Nest on sheets: ${result.why}` : "Nest on sheets",
    detail: result.ok
      ? "Adds a Sheet layout feature and opens Nest. Nothing moves until you press Apply in Nest."
      : "Nest lays out flat parts of one thickness, in a Part Studio for laying out.",
    // FRCShaper checks this; `when` says the rest (flat, same thickness, the Part Studio's features)
    match: { items: [{ kind: "any", count: "many" }], tab: "partStudio" },
    when: async (selection) => {
      const key = keyOf(selection);
      // (asked within 200 ms: the outlines may still be coming, so it waits a little for them; and when FRCShaper asks
      // before on("selection") came, which the docs don't order, it starts working them out itself)
      if (judged.key !== key && judgingKey !== key) rejudge(selection);
      if (judged.key !== key && judging) await within(judging, 150);
      return judged.key === key && !judged.result.hide;
    },
    pills,
    run: (selection, values) => runLine(selection, values),
  });
}

async function runLine(selection, values) {
  let result = judged.key === keyOf(selection) ? judged.result : await judge(selection);
  if (result.hide) return;
  if (!result.ok) {
    await frcshaper.ui.note(result.why.replace(/^\w/, (c) => c.toUpperCase()) + (/[.!]$/.test(result.why) ? "" : "."));
    return;
  }
  await loadSheets(); // (another tab may have changed one: its zones as they are now)
  const every = result.parts.length === 1 || values.parts === "all";
  const what = { every, thickness: result.thickness, parts: result.parts };
  if (values.sheet === L.CUSTOM) return askCustom(what, result.label);
  const sheet = [...savedSheets, ...sheetsNow()].find((s) => s.id === values.sheet);
  if (!sheet) {
    await frcshaper.ui.note("That sheet isn't among your saved sheets any more. Pick another one.");
    return;
  }
  const spacing = L.spacingOf(values.spacing) ?? L.spacingOf(L.defaultSpacing(units));
  return insert({ ...what, sheet, spacingExpr: sheet.spacing === undefined ? spacing.expr : L.lengthExpr(sheet.spacing) });
}

let customCard = null;
function closeCustom() {
  const card = customCard;
  customCard = null;
  return card?.close();
}

/**
 * Custom… in the Sheet pill: a card with the usual sheets, the part gap, the margin, parts in holes and common-line cutting. The sheet
 * and the spacing start as they were last used here, the others as in the settings; `start`: what the person had, when it is shown again.
 */
async function askCustom(what, title, start = null) {
  await closeCustom();
  const mine = ownSettings();
  const last = start ?? (await frcshaper.storage.get("custom").catch(() => null)) ?? {};
  const sheets = sheetsNow();
  const known = (id) => sheets.some((s) => s.id === id);
  const number = (v, { min, max }, otherwise) => (typeof v === "number" && v >= min && v <= max ? v : otherwise);
  const fields = [
    {
      id: "sheet", type: "pick", label: "Sheet",
      options: sheets.map((s) => ({ id: s.id, label: L.sheetLabel(s, units) })),
      value: known(last.sheet) ? last.sheet : known(settings.sheet) ? settings.sheet : sheets[0].id,
    },
    { id: "spacing", type: "number", unit: "mm", label: "Part gap", ...SPACING, value: number(last.spacing, SPACING, L.spacingOf(L.defaultSpacing(units)).mm) },
    { id: "margin", type: "number", unit: "mm", label: "Margin", ...MARGIN, value: number(start?.margin, MARGIN, Number(settings.margin ?? 10)) },
    { id: "partsInHoles", type: "switch", label: "Parts in holes", value: start?.partsInHoles ?? mine.partsInHoles },
    { id: "commonLine", type: "switch", label: "Common-line cutting", value: start?.commonLine ?? mine.commonLine },
    { id: "kerf", type: "number", unit: "mm", label: "Kerf", ...KERF, value: number(start?.kerf, KERF, mine.kerf) },
  ];
  let going = false;
  const nest = async (v) => {
    if (going) return;
    const bad = fields.filter((f) => f.type === "number" && (f.id !== "kerf" || v.commonLine) && typeof v[f.id] !== "number").map((f) => f.label);
    if (bad.length) return customCard?.update({ body: `${bad.join(" and ")} ${bad.length > 1 ? "are" : "is"} empty or out of range.` });
    const sheet = sheets.find((s) => s.id === v.sheet);
    if (!sheet) return;
    going = true;
    await closeCustom();
    // (not waited for: the click is for the insert)
    frcshaper.storage.set("custom", { sheet: v.sheet, spacing: v.spacing }).catch((e) => frcshaper.log("Nest: couldn't keep the custom sheet", why(e)));
    const done = await insert({ ...what, sheet: { ...sheet, margin: v.margin, partsInHoles: v.partsInHoles, commonLine: v.commonLine, kerf: v.kerf }, spacingExpr: L.lengthExpr(v.spacing) });
    if (done === false) await askCustom(what, title, v); // (nothing went in: what was filled in is still there)
  };
  customCard = await frcshaper.ui.card({
    title,
    fields,
    buttons: [{ id: "nest", label: "Nest", key: "Enter", onClick: nest }],
    onClose: () => (customCard = null),
  });
}

/** Inserts Sheet layout (inside the person's click), waits for its export, and opens the window on it. false: nothing went in. */
async function insert({ every, thickness, parts, sheet, spacingExpr }) {
  const zones = sheet.zones?.length ? sheet.zones : null;
  const mine = ownSettings();
  const partsInHoles = sheet.partsInHoles ?? mine.partsInHoles;
  const commonLine = sheet.commonLine ?? mine.commonLine;
  const kerf = sheet.kerf ?? mine.kerf;
  // (without the feature's own boxes, the window goes by the settings)
  const newer = !!zones || partsInHoles !== mine.partsInHoles || commonLine !== mine.commonLine || (commonLine && kerf !== mine.kerf);
  const refs = L.layoutRefs({ released: RELEASED, linked: String(settings.linkedRef ?? "").trim(), byName: SHEET_LAYOUT_NAME, zones: newer });
  if (!refs.length) {
    await frcshaper.ui.note(
      zones
        ? `"${sheet.label}" has no-go zones, which need a newer Sheet layout than this Nest has.`
        : "Parts in holes or common-line cutting other than in Nest's settings needs a newer Sheet layout than this Nest has. Change it in the settings instead.",
    );
    return false;
  }
  await frcshaper.nameStep("Nest");
  let feature = null, error = null;
  for (const { ref, zones: has } of refs) {
    const params = L.sheetLayoutParams({
      every, thickness, parts, sheet, spacingExpr,
      margin: Number(sheet.margin ?? settings.margin ?? 10),
      ...(zones ? (has === "text" ? { noGoZones: JSON.stringify(zones) } : { zones: zoneRows(zones) }) : {}),
      ...(has ? { partsInHoles, commonLine, kerf } : {}),
    });
    try {
      feature = await frcshaper.ps.featureScript(ref, params);
      break;
    } catch (e) {
      // (only a refused version goes on to the next: anything else may have put it in after all, and it mustn't go in twice)
      const notOnToolbar = error && ref === SHEET_LAYOUT_NAME && !dialogOpen(e) && !busy(e);
      if (!notOnToolbar) error = e; // (else what refused the versions says more)
      if (!refRefused(e)) break;
    }
  }
  if (!feature) {
    await frcshaper.ui.note(
      dialogOpen(error)
        ? "Close the open dialog or sketch in Onshape, then try again."
        : `Couldn't add Sheet layout: ${why(error)}. You can insert Sheet layout yourself and press ${KEY}.`,
    );
    return false;
  }
  featuresRead = null;
  const state = await waitForExport(feature, INSERT_WAIT);
  // (packed without them, parts would land on a clamp)
  if (zones && state.kind === "ok" && L.zonesIn(state.text) !== exportedZones(zones)) {
    await frcshaper.ui.note(`Sheet layout went in without all of "${sheet.label}"'s no-go zones, so Nest didn't start. Check its No-go zones, then press ${KEY}.`);
    return;
  }
  await openWindow({ prefer: feature });
}

/**
 * Reads one Sheet layout until Onshape has built it and its export is there (or `ms` pass): its export state (logic.js
 * exportState). Without parts it fails, so while it hasn't, no parts means the export is still to come.
 */
async function waitForExport(feature, ms) {
  const until = Date.now() + ms;
  for (;;) {
    let state = { kind: "building" };
    let failed = false;
    try {
      const f = (await frcshaper.ps.features()).find((x) => x.handle === feature);
      const v = (await frcshaper.vars.list()).find((x) => x.handle === feature);
      if (f) state = L.exportState(f, v);
      failed = f?.status === "error";
    } catch {
      // (read again)
    }
    const waiting = state.kind === "building" || (state.kind === "noParts" && !failed);
    if (!waiting || Date.now() > until) return state;
    await sleep(500);
  }
}

// ── The Nest window ───────────────────────────────────────────────────────────────────────────────────────────────────

const W = {
  tabId: null,
  features: [], // the Sheet layout features, not suppressed, in order
  reads: new Map(), // feature handle → export state
  readFailed: null, // why the Part Studio couldn't be read
  current: null, // the feature shown
  note: null, // { text, relayout } instead of the card
  text: null, // the export (as Sheet layout wrote it)
  data: null, // parsed, for nest-pack
  runFor: null, // the feature it is of
  run: null,
  runId: 0,
  started: 0,
  took: null, // ms, once the run ended
  tries: 0,
  // the layout shown: the last one that passed the check, with all that is shown of it: { layout, text, sheets, tooBig,
  // placed, missing, use, drawing }. The window shows, applies and saves only this one.
  shown: null,
  shownId: 0, // another one each time `shown` changes
  problem: null, // why the newest layout isn't shown
  ended: null, // why the run ended: a key of L.ENDED
  stopReason: null,
  result: "",
  dxfNote: "", // why the DXF couldn't be made
  emptying: false, // Lay out again is emptying the feature's layout
  applying: false,
  applied: null, // the `shown` last applied
  timer: null,
};

const nameOf = (handle) => W.features.find((f) => f.handle === handle)?.name ?? "Sheet layout";

const checker = createChecker({ start: () => frcshaper.compute.worker(checkWorker), log: (...a) => frcshaper.log(...a) });

const NO_DRAWING = { shapes: [] };
/** The sheet with nothing on it yet, until the first layout. */
let emptySheet = NO_DRAWING;
const nestWindow = createWindow({
  ui: frcshaper.ui,
  text: spec,
  pieces: {
    drawing: () => ({ key: `${W.runId} ${W.shownId}`, value: W.shown?.drawing ?? (W.data ? emptySheet : NO_DRAWING) }),
    sections: () => ({ key: W.note ? "note" : `${W.runId} ${W.shownId}`, value: sections() }),
  },
  empty: { drawing: NO_DRAWING, sections: [] },
  // the person closed it (× or Esc): nothing packs or checks while it is closed
  onClosed: () => {
    stopRun("stopped");
    checker.close();
    clearInterval(W.timer);
    W.timer = null;
  },
  log: (...a) => frcshaper.log(...a),
});
const render = (options) => nestWindow.render(options);

function show(layout) {
  W.shown = layout;
  W.shownId++;
  W.dxfNote = "";
}

/** Reads the Part Studio's Sheet layout features and their exports; one that fails is tried again for about 3 s. */
async function readAll() {
  for (const wait of [0, 300, 900, 2000]) {
    if (wait) await sleep(wait);
    featuresRead = null;
    let what = "features";
    try {
      const all = await features();
      what = "variables";
      const vars = await frcshaper.vars.list();
      W.features = all.filter((f) => L.isSheetLayout(f) && !f.suppressed);
      W.reads = new Map(W.features.map((f) => [f.handle, L.exportState(f, vars.find((v) => v.handle === f.handle))]));
      W.readFailed = null;
      return;
    } catch (e) {
      W.readFailed = `${what}: ${why(e)}`;
    }
  }
  frcshaper.log("Nest: couldn't read the Part Studio's", W.readFailed);
}

/**
 * Opens the window (or reads again when it is open): every time it opens it reads the Part Studio. `within`: only while this
 * opening of the window is still there (a button in it: the person may close it during the reads).
 */
async function openWindow({ prefer = null, within: opening = null } = {}) {
  const ctx = await frcshaper.context();
  units = ctx.units;
  await readAll();
  if (opening !== null && opening !== nestWindow.opening) return;
  W.tabId = ctx.tabId;
  const has = (h) => W.features.some((f) => f.handle === h);
  W.current = has(prefer)
    ? prefer
    : has(W.current)
      ? W.current
      : (W.features.find((f) => W.reads.get(f.handle)?.kind === "ok") ?? W.features[0])?.handle ?? null;
  startForCurrent();
  await nestWindow.open();
}

/** Packs the feature shown, or says why there's nothing to pack. */
function startForCurrent() {
  const name = nameOf(W.current);
  const state = W.reads.get(W.current);
  W.note = null;
  // What's shown stays for a feature that is as it was: its export is the same, or its layout (Apply's) fits every part, so it
  // wrote none.
  const mine = W.data && W.runFor === W.current;
  if (mine && !W.readFailed && (W.shown || (W.run && !W.ended)) && (state?.kind === "laidOut" || (state?.kind === "ok" && state.text === W.text))) return;
  if (W.readFailed) W.note = { text: `Couldn't read ${name} from Onshape (${W.readFailed}). Press ↻ to read it again.` };
  else if (!W.current) W.note = { text: "Add a Sheet layout feature to this Part Studio, then press ↻." };
  else if (state.kind === "building") W.note = { text: `Onshape is still building ${name}. Press ↻ in a moment.` };
  else if (state.kind === "noParts") W.note = { text: `${name} has no parts yet. Pick some, then press ↻.` };
  else if (state.kind === "laidOut")
    W.note = { text: `${name} is laid out, and every part is as it was laid out.`, relayout: true };
  if (W.note) {
    stopRun("stopped");
    clearRun();
    return;
  }
  const parsed = parseExport(L.withSettings(state.text, ownSettings()));
  if (parsed.error) {
    stopRun("stopped");
    clearRun();
    W.note = { text: `${name}'s export can't be read: ${parsed.error}` };
    return;
  }
  W.text = state.text;
  W.data = parsed.data;
  emptySheet = drawingOf(parsed.data, [], 1);
  W.runFor = W.current;
  startRun(state.text);
}

function clearRun() {
  W.runId++; // (what is still to come of the last run isn't shown any more)
  checker.begin(null, () => {});
  clearInterval(W.timer);
  W.run = W.text = W.data = W.runFor = W.timer = W.ended = W.problem = W.applied = null;
  W.result = ""; // (a note is shown instead)
  show(null);
}

/** A new run: the seed is the export text (the same parts run the same tries); Lay out again adds the time. */
function startRun(seed) {
  stopRun("stopped");
  const id = ++W.runId;
  Object.assign(W, { problem: null, tries: 0, started: Date.now(), took: null, ended: null, stopReason: null, applied: null });
  W.result = W.applying ? "Applying…" : "";
  show(null);
  checker.begin(W.data, gotChecked);
  const bytes = engineBytes();
  const run = startNesting(W.data, {
    seed,
    // the browser's threads minus one (compute.threads is already "but one"), at least 2, and one left for the check
    workers: Math.max(2, Math.min(MAX_WORKERS - 1, frcshaper.compute.threads)),
    createWorker: () => {
      const worker = frcshaper.compute.worker(packWorker);
      worker.postMessage({ nestWasm: bytes });
      return worker;
    },
    onBest: (best) => id === W.runId && checker.check(best),
    onProgress: (p) => {
      if (id === W.runId) W.tries = p.tries;
    },
  });
  W.run = run;
  clearInterval(W.timer);
  W.timer = setInterval(() => render(), TICK);
  const end = (reason) => {
    W.ended = reason;
    W.took = Date.now() - W.started;
    clearInterval(W.timer);
    W.timer = null;
    render();
  };
  run.done.then(
    (r) => {
      if (id !== W.runId) return;
      W.tries = r.tries ?? W.tries;
      end(W.stopReason ?? (r.none ? "none" : r.stopped ? "stopped" : "quiet"));
    },
    (e) => {
      if (id !== W.runId) return;
      frcshaper.log("Nest: the packing failed", String(e?.message ?? e));
      end("failed");
    },
  );
}

function stopRun(reason) {
  if (W.run && !W.ended) {
    W.stopReason = reason;
    W.run.stop();
  }
}

/** A layout of this run came back from the check: shown when it passed; the one before stays when it didn't. */
function gotChecked(best, answer) {
  W.problem = answer.error ? `it couldn't be checked (${answer.error})` : (answer.problems[0] ?? null);
  if (W.problem) frcshaper.log("Nest: a layout that didn't pass the check isn't shown:", W.problem);
  else {
    const { placed, missing, use, common, drawing } = answer;
    show({ layout: best.layout, text: JSON.stringify(best.layout), sheets: best.sheets, tooBig: best.tooBig, placed, missing, use, common, drawing });
    if (W.applied && !W.applying && !W.result.endsWith(BETTER)) W.result = `${W.result} ${BETTER}`.trim(); // "Applied. A better…"
  }
  render();
}
const BETTER = "A better layout came in. Apply again to use it.";

/** The window's rows (top to bottom), fields and buttons, from W. `refused`: the pieces FRCShaper wouldn't show. */
function spec(refused) {
  const buttons = [], fields = [], rows = [];
  const shown = W.shown;
  const small = (text) => text && rows.push({ kind: "text", text, small: true });
  if (W.features.length >= 2) {
    fields.push({
      id: "feature",
      type: "pick",
      label: "Sheet layout feature",
      value: W.current,
      options: W.features.map((f) => ({ id: f.handle, label: f.name })),
      keepsEnter: true, // (Enter there picks the feature)
    });
    rows.push({ kind: "field", id: "feature" });
  }
  if (W.note) {
    rows.push({ kind: "text", text: W.result || W.note.text, tone: "dim" });
    if (W.note.relayout) {
      buttons.push({ id: "relayout", label: "Lay out again", main: false, disabled: W.emptying, onClick: () => relayout() });
      rows.push({ kind: "buttons", buttons: ["relayout"], wide: true });
    }
  } else {
    // (stopped with a layout still being checked: it isn't "No layout" yet)
    const ended = !!W.ended && !checker.checking;
    const status = L.statusLine({ use: shown?.use, common: shown?.common, sheets: shown?.sheets ?? 0, tries: W.tries, ms: W.took ?? Date.now() - W.started, units });
    // Apply is the main button, and Enter presses it (in the window: Esc, with no Escape button, closes it)
    buttons.push({ id: "apply", label: "Apply", key: "Enter", disabled: !shown || W.applying, onClick: () => apply() });
    const stop = () => {
      stopRun("stopped");
      return render({ now: true });
    };
    const again = () => {
      startRun(`${W.text}${Date.now()}`); // another seed: another run
      return render({ now: true });
    };
    if (!W.ended) buttons.push({ id: "stop", label: "Stop", onClick: stop });
    else buttons.push({ id: "again", label: "Lay out again", onClick: again });
    buttons.push({ id: "dxf", label: "Download DXF", disabled: !shown, onClick: () => downloadDxf() });
    rows.push({
      kind: "head",
      title: L.headline({ placedCount: shown?.placed, total: L.totalCopies(W.data), sheets: shown?.sheets ?? 0, ended }),
      text: W.ended ? `${status} ${L.ENDED[W.ended]}` : status,
      buttons: [W.ended ? "again" : "stop", "apply"],
    });
    if (W.problem) small(`${shown ? "A newer layout isn't shown" : "The layout can't be used"}: ${W.problem}`);
    small(W.result);
    if (refused.drawing) small("The drawing couldn't be shown here. The layout is fine: Apply and Download DXF work.");
    if (refused.sections) small("Debug couldn't be shown here.");
    if (shown?.missing.length) rows.push({ kind: "list", items: L.missingLines(shown.missing, shown.tooBig), tone: "warn" });
    rows.push({ kind: "drawing" });
    rows.push({ kind: "buttons", buttons: ["dxf"], text: W.dxfNote, tone: "warn" });
    rows.push({ kind: "section", id: "debug" });
  }
  return {
    title: "Nest",
    titleButtons: [
      { id: "sheets", label: "▭", title: "Saved sheets and their no-go zones", onClick: () => editor.open() },
      { id: "read", label: "↻", title: "Read the Part Studio again", onClick: () => openWindow({ within: nestWindow.opening }) },
    ],
    rows,
    fields,
    buttons,
    onChange: (values) => {
      if (values.feature && values.feature !== W.current) {
        W.current = values.feature;
        W.result = "";
        startForCurrent();
        render({ now: true });
      }
    },
  };
}

/** Debug: the export and the best layout so far, to copy into a bug report or nest-pack's page. Closed at first. */
function sections() {
  if (W.note) return [];
  return [
    {
      id: "debug",
      title: "Debug",
      boxes: [
        { label: "Input (the export)", text: W.text ?? "" },
        { label: "Output (the best layout so far)", text: W.shown?.text ?? "" },
      ],
    },
  ];
}

function result(text) {
  W.result = text;
  return render({ now: true });
}

/** Apply (the person's click): stops the run and writes the layout shown into Sheet layout's `layout`, one Ctrl+Z. */
async function apply() {
  if (W.applying) return result("Wait for the last layout to finish first.");
  const shown = W.shown; // what the person saw when they pressed it
  const feature = W.current;
  const run = W.runId;
  if (!shown) return result("There's no layout to apply yet.");
  W.applying = true;
  let said = "";
  try {
    const ctx = await frcshaper.context();
    if (ctx.tab !== "partStudio" || ctx.tabId !== W.tabId) {
      said = "Go back to the Part Studio with the Sheet layout to apply.";
      return;
    }
    stopRun("apply");
    result("Applying…"); // (not waited for: the click's 30 seconds are for the edit)
    await frcshaper.nameStep("Nest");
    const update = frcshaper.ps.update(feature, { layout: shown.text });
    const r = await within(update, APPLY_WAIT);
    // (Onshape can take a minute: by now it may be another run, or another feature, that is shown)
    if (run === W.runId) W.applied = shown;
    if (r === TIMEOUT) {
      update.then(() => frcshaper.track("apply")).catch(() => {});
      said = "Onshape is still saving the layout. Check Sheet layout before applying again.";
      return;
    }
    frcshaper.track("apply");
    // (only the build state can be read: not the warning's text)
    said =
      r.status === "warning"
        ? "Applied, with a warning: Sheet layout shows it in the feature list."
        : r.status === "error"
          ? "Sheet layout failed with this layout: see its error in the feature list."
          : r.status
            ? "Applied."
            : "Applied, but Onshape is still building it. Check Sheet layout in the feature list.";
    // (one that was still being checked when Apply was pressed)
    if (run === W.runId && W.shown !== shown) said += ` ${BETTER}`;
  } catch (e) {
    said = dialogOpen(e)
      ? "Close the open dialog or sketch in Onshape, then Apply again."
      : busy(e)
        ? "FRCShaper is busy. Apply again when it's done."
        : `Couldn't apply: ${why(e)}`;
  } finally {
    W.applying = false;
    await result(W.current === feature ? said : `${nameOf(feature)}: ${said}`);
  }
}

/** Lay out again on a feature that is laid out (the person's click): empty its layout so it exports, then pack. */
async function relayout() {
  const feature = W.current;
  const opening = nestWindow.opening;
  W.emptying = true;
  await result(`Emptying ${nameOf(feature)}'s layout, so it lists its parts again…`);
  try {
    await frcshaper.nameStep("Nest");
    if ((await within(frcshaper.ps.update(feature, { layout: "" }), APPLY_WAIT)) === TIMEOUT)
      return await result("Onshape is still saving. Press ↻ in a moment.");
  } catch (e) {
    return await result(dialogOpen(e) ? "Close the open dialog or sketch in Onshape, then try again." : `Couldn't empty the layout: ${why(e)}`);
  } finally {
    W.emptying = false;
  }
  await waitForExport(feature, INSERT_WAIT);
  W.result = "";
  await openWindow({ prefer: feature, within: opening });
}

async function downloadDxf() {
  const shown = W.shown;
  if (!shown) return;
  const name = L.dxfName(nameOf(W.current), shown.sheets);
  try {
    const text = await checker.dxf(shown.layout);
    await frcshaper.files.save(name, text);
    frcshaper.track("dxf");
  } catch (e) {
    W.dxfNote = `Couldn't make the DXF: ${why(e)}`;
    await render({ now: true }); // (nothing to say it in when the window was closed)
  }
}

// ── Start ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

(async () => {
  await loadSettings();
  await loadSheets();
  units = (await frcshaper.context()).units;
  // the line is there from the start (FRCShaper checks its match); its title and pills follow the selection
  await addLine({ ok: false, why: "", hide: true });

  frcshaper.on("selection", (items) => {
    rejudge(items);
  });
  frcshaper.on("settings", async (values) => {
    Object.assign(settings, values);
    // (it also comes when a saved sheet is uploaded or removed)
    await loadSheets();
    await editor.changed();
    rejudge(await frcshaper.selection.get());
  });
  frcshaper.on("tab", (ctx) => {
    units = ctx.units;
    closeCustom(); // (its parts are the other tab's)
    featuresRead = null;
    outlines.clear();
  });
  frcshaper.on("change", (c) => {
    if (c.features.added.length || c.features.changed.length || c.features.removed.length) {
      featuresRead = null;
      outlines.clear();
      // (what the line says against the picked parts may be out of date now)
      if (judged.result.why) frcshaper.selection.get().then(rejudge).catch(() => {});
    }
  });
  frcshaper.on("key", async (id) => {
    if (id === "nest") {
      const ctx = await frcshaper.context();
      if (ctx.tab !== "partStudio") {
        await frcshaper.ui.note("Open a Part Studio with a Sheet layout feature to nest its parts.");
        return;
      }
      await openWindow();
    }
  });
})();
