// A made-up Part Studio for Nest, on the test kit's fake frcshaper (kit/, copied from the mod examples), with what the fake
// doesn't have filled in here:
// - compute.worker: a real worker thread (web-worker.js), so the window packs with nest-pack's engine and checks off the page;
//   with `packer: "stub"` the packing workers are stand-ins, and the test says which layouts they find (world.packing());
// - the documented limits, which the fake doesn't check: 16 workers at once, and what a window may hold (LIMITS). A window
//   update past them is refused with a note, as FRCShaper does; world.refuse(changes) refuses more;
// - Sheet layout: inserting it (ps.featureScript) also sets its variable to `exportText`, as the real feature does on its
//   rebuild; writing a layout into it empties the variable (its layout fits), and emptying the layout brings the export back.
import { readFileSync } from "node:fs";
import { createWorld } from "./kit/frcshaper-fake.js";
import { webWorker } from "./web-worker.js";

const MOD = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

/** What a window may hold (the docs' "Cards, panels and notes", and frcshaper.d.ts). */
export const LIMITS = { workers: 16, body: 200_000, box: 2_000_000, title: 80, label: 40, buttons: 6, titleButtons: 3, sections: 20, shapes: 5_000, points: 500_000 };

export const pointsIn = (drawing) => {
  const n = (pts) => (typeof pts[0] === "number" ? pts.length / 2 : pts.length);
  return drawing.shapes.reduce((sum, s) => sum + (s.points ? n(s.points) : 0) + (s.holes ?? []).reduce((m, h) => m + n(h), 0), 0);
};

/** Why FRCShaper would refuse this window or update, or null. */
export function overLimit(spec) {
  const { body = "", title = "", buttons = [], titleButtons = [], sections = [], drawing } = spec;
  if (body.length > LIMITS.body) return `the body is ${body.length} characters`;
  if (title.length > LIMITS.title) return "the title is too long";
  if (buttons.length > LIMITS.buttons || titleButtons.length > LIMITS.titleButtons) return "too many buttons";
  if (buttons.some((b) => b.label.length > LIMITS.label)) return "a button's label is too long";
  if (sections.length > LIMITS.sections) return "too many sections";
  for (const x of sections) {
    if ((x.body ?? "").length > LIMITS.body) return `a section is ${x.body.length} characters`;
    for (const b of x.boxes ?? []) if (b.text.length > LIMITS.box) return `a box is ${b.text.length} characters`;
    if (x.title.length > LIMITS.title) return "a section's title is too long";
  }
  if (drawing?.shapes.length > LIMITS.shapes) return `${drawing.shapes.length} shapes`;
  if (drawing && pointsIn(drawing) > LIMITS.points) return `${pointsIn(drawing)} points`;
  return null;
}

/** nest-pack's 171-plate job (342 copies on 3000 × 1500 sheets) and a layout of it: 227,052 points, a 1,038 KB export. */
export const bigExport = () => read("../node_modules/nest-pack/site/demo-laser.json");
export const bigLayout = () => JSON.parse(read("./fixtures/big-layout.json"));
export const SAMPLE_LAYOUT = JSON.parse(read("./fixtures/sample-layout.json"));

/** A stand-in for a packing worker: it finds what the test says (nest-pack's worker.js messages). */
function stubPacker(world) {
  const w = {
    onmessage: null,
    onerror: null,
    postMessage(m) {
      if (m.role !== "main") return;
      const say = (data) => w.terminated || w.onmessage?.({ data: structuredClone(data) });
      world.packs.push({
        data: m.data,
        seed: m.seed,
        best: (layout, { sheets = 1, tries = 1, tooBig = [] } = {}) => say({ type: "best", layout, sheets, tries, tooBig }),
        done: () => say({ type: "done", tries: 9, tooBig: [], none: false }),
        fail: () => w.terminated || w.onerror?.({ message: "it broke" }),
      });
    },
    terminate() {},
  };
  return w;
}
export const SAMPLE = readFileSync(new URL("./fixtures/sample-export.json", import.meta.url), "utf8");

const box = (min, max) => ({ min, max });
const flat = (t, w, h) => ({ thickness: t, normal: [0, 0, 1], origin: [0, 0, 0], xAxis: [1, 0, 0], yAxis: [0, 1, 0], loops: [], area: w * h, box: [0, 0, w, h] });

/** Plates hp1, hp2 (6.35 mm), hp4 (3.18 mm); a block hp3 (not flat). Faces: hf1 on hp1, hf2 on hp2, hf3 on hp3, hf4 on hp4. */
export function partStudio() {
  return {
    parts: [
      { handle: "hp1", name: "Side plate", configuration: {}, folder: null, material: null, grams: 1, bounds: box([0, 0, 0], [300, 200, 6.35]) },
      { handle: "hp2", name: "Gusset", configuration: {}, folder: null, material: null, grams: 1, bounds: box([0, 0, 0], [100, 100, 6.35]) },
      { handle: "hp3", name: "Block", configuration: {}, folder: null, material: null, grams: 1, bounds: box([0, 0, 0], [50, 50, 50]) },
      { handle: "hp4", name: "Cover", configuration: {}, folder: null, material: null, grams: 1, bounds: box([0, 0, 0], [200, 100, 3.18]) },
    ],
    mates: [],
    entities: ["hp1", "hp2", "hp3", "hp4"].map((p, i) => ({ handle: `hf${i + 1}`, kind: "face", shape: "plane", part: p })),
  };
}

export const OUTLINES = { hp1: flat(6.35, 300, 200), hp2: flat(6.35, 100, 100), hp4: flat(3.18, 200, 100) };

/**
 * Loads the mod (its built main.js) into a fake Part Studio. Options: units, tab, features (already in the Part Studio),
 * variables, exportText (what an inserted Sheet layout exports; "" for none), refuse(ref) (ps.featureScript refuses it:
 * true, or the error's text), sheets (saved ones), threads, packer: "stub".
 */
export async function loadNest(opts = {}) {
  const manifest = JSON.parse(readFileSync(new URL("mod.json", MOD), "utf8"));
  const code = readFileSync(new URL("main.js", MOD), "utf8");
  const world = createWorld(manifest, { tab: opts.tab ?? "partStudio", units: opts.units ?? "mm", assembly: partStudio(), outlines: OUTLINES });
  world.features = opts.features ?? [];
  world.variables = opts.variables ?? [];
  if (opts.sheets) world.storage.sheets = opts.sheets;
  const api = world.api;
  world.workers = [];
  world.packs = [];
  world.packing = () => world.packs.at(-1);
  world.live = (kind) => world.workers.filter((w) => !w.terminated && (!kind || w.kind === kind));
  api.compute.worker = (fn) => {
    if (world.live().length >= LIMITS.workers) throw new Error(`${manifest.name}: at most ${LIMITS.workers} workers at once.`);
    const w = opts.packer === "stub" && fn.name === "packWorker" ? stubPacker(world) : webWorker(fn);
    w.kind = fn.name === "checkWorker" ? "check" : "pack";
    w.asked = []; // the types of the messages it got
    const post = w.postMessage;
    w.postMessage = (m, transfer) => (w.asked.push(m.type ?? m.role ?? "engine"), post(m, transfer));
    const terminate = w.terminate;
    w.terminated = false;
    w.terminate = () => ((w.terminated = true), terminate());
    world.workers.push(w);
    return w;
  };
  api.compute.threads = opts.threads ?? 2;
  world.updates = []; // what each window update held (its keys)
  world.refuse = null;
  const refusal = (changes) => {
    const why = overLimit(changes) ?? world.refuse?.(changes);
    if (!why) return;
    const text = `${manifest.name}: ui.window: ${why}`;
    world.notes.push(text);
    throw new Error(text);
  };
  const openWindow = api.ui.window;
  api.ui.window = async (spec) => {
    refusal(spec);
    const win = await openWindow(spec);
    return {
      update: async (changes) => {
        world.updates.push(Object.keys(changes));
        refusal(changes);
        await win.update(changes);
      },
      close: () => win.close(),
    };
  };
  world.refs = [];
  const featureScript = api.ps.featureScript;
  api.ps.featureScript = async (ref, params) => {
    world.refs.push(ref);
    const refused = opts.refuse?.(ref);
    if (refused) throw new Error(`${manifest.name}: ${refused === true ? "Feature has invalid type" : refused}`);
    const handle = await featureScript(ref, params);
    const f = world.features.find((x) => x.handle === handle);
    f.name = `Sheet layout ${world.features.filter((x) => x.name.startsWith("Sheet layout")).length + 1}`;
    f.type = "sheetLayout";
    const text = opts.exportText ?? SAMPLE;
    if (text) world.variables.push({ handle, name: "sheetLayout", where: "partStudio", value: text, unit: "", expression: "", description: "" });
    else f.status = "error"; // no parts: the feature fails and sets no variable
    return handle;
  };
  const update = api.ps.update;
  api.ps.update = async (feature, params) => {
    const r = await update(feature, params);
    const v = world.variables.find((x) => x.handle === (feature.handle ?? feature));
    if (v && "layout" in params) v.value = params.layout ? "" : (opts.exportText ?? SAMPLE);
    return r;
  };
  new Function("frcshaper", code)(api);
  await world.settle();
  return world;
}

/** The test file's loadNest: every world's window is closed after its test, passed or not, so nothing runs on after it. */
export function worldsOf(afterEach) {
  const worlds = [];
  afterEach(async () => {
    for (const w of worlds.splice(0)) if (w.window) await w.close("window");
  });
  return async (opts) => {
    const w = await loadNest(opts);
    worlds.push(w);
    return w;
  };
}

/** A saved sheet as older ones are: without its own margin, spacing, parts in holes and common-line cutting. */
export const SHEET = { format: "nest-sheet 1", name: "Usual", width: 1000, height: 600, zones: [] };

/** A Part Studio with one Sheet layout, "Plates", that exports `text`. */
export const withPlates = (text = SAMPLE, more = {}) => ({
  features: [sheetLayoutFeature("hs1", "Plates", "")],
  variables: [{ handle: "hs1", name: "sheetLayout", value: text }],
  ...more,
});

/** Presses a button (or title bar button) on the mod's window: an off one throws. */
export const pressWindow = (world, id, values = {}) => world.press("window", id, values);

export const body = (world) => (world.window?.raw.rows ?? []).flatMap((r) => [r.title, r.text, ...(r.items ?? [])]).filter(Boolean).join("\n");
/** The window's buttons that are on. */
export const buttons = (world) => (world.window?.raw.buttons ?? []).filter((b) => !b.disabled).map((b) => b.id);
export const section = (world, id) => world.window?.raw.sections?.find((x) => x.id === id);
/** Debug's two boxes: the export, and the best layout so far ("" before the first). */
export const input = (world) => section(world, "debug")?.boxes[0].text;
export const output = (world) => section(world, "debug")?.boxes[1].text;
/** Whether the drawing has a layout's parts on it (not just the empty sheet). */
export const drawn = (world) => world.window.raw.drawing.shapes.some((s) => s.kind === "polygon");

/** Waits until `fn()` is true (ms at most). */
export async function until(fn, ms = 30_000, what = "it") {
  const end = Date.now() + ms;
  while (!(await fn())) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** A Sheet layout already in the Part Studio, as ps.features gives it. */
export const sheetLayoutFeature = (handle, name, layout = "", status = "ok") => ({
  handle,
  name,
  type: "sheetLayout",
  suppressed: false,
  status,
  params: { pick: "PICK", items: [], distance: "10 mm", width: "1000 mm", height: "600 mm", margin: "10 mm", layout },
});
