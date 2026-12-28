// A fake `frcshaper` for testing a mod in Node: no Onshape, no browser, no dependencies.
//
// It follows the public `frcshaper.d.ts` (apiVersion 1): the same calls, the same permissions, and the same click rule. A call
// that changes the document only works from the person's click (a line's `run`, a card or panel button, a key). Everything one
// click changes is one Ctrl+Z, up to 200 changes in the 30 s after it, until the person edits the document themselves
// (\`world.personEdits()\`). The document is a made-up Assembly (or Part Studio) you can change in your test.
//
//   import { loadMod } from "../frcshaper-fake.js";
//   const world = await loadMod(new URL("../../bolt-rule/", import.meta.url));
//   world.select(["he1", "he2"]);
//   await world.clickLine("bolt");
//
// MIT licence (see ../LICENSE).

import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Every call: its permission (any one of them) and whether it needs a click. Written from frcshaper.d.ts. */
export const CALLS = {
  context: { permission: [] },
  "selection.get": { permission: ["selection"] },
  "selection.set": { permission: ["selection"] },
  "view.zoomTo": { permission: ["selection"] },
  "view.highlight": { permission: ["selection"] },
  "view.label": { permission: ["selection"] },
  "view.clear": { permission: ["selection"] },
  "prompts.add": { permission: ["prompts"] },
  "prompts.remove": { permission: ["prompts"] },
  "parts.search": { permission: ["insert", "read"] },
  "parts.configurations": { permission: ["insert", "read"] },
  "parts.fromDocument": { permission: ["insert"], click: true },
  "parts.insert": { permission: ["insert"], click: true },
  "parts.rename": { permission: ["rename"], click: true },
  "parts.hide": { permission: ["hide"], click: true },
  "parts.show": { permission: ["hide"], click: true },
  "parts.moveToFolder": { permission: ["folders"], click: true },
  "parts.configuration": { permission: ["read"] },
  "parts.setConfiguration": { permission: ["change"], click: true },
  "parts.replace": { permission: ["change"], click: true },
  "parts.delete": { permission: ["change"], click: true },
  "parts.move": { permission: ["change"], click: true },
  "parts.properties": { permission: ["read"] },
  "parts.setProperties": { permission: ["properties"], click: true },
  "parts.setAppearance": { permission: ["appearance"], click: true },
  "parts.list": { permission: ["read"] },
  "parts.mass": { permission: ["read"] },
  "parts.bounds": { permission: ["read"] },
  "parts.interference": { permission: ["read"] },
  "mates.add": { permission: ["mate"], click: true },
  "mates.list": { permission: ["read"] },
  "mates.status": { permission: ["read"] },
  "mates.update": { permission: ["mate"], click: true },
  "mates.setPosition": { permission: ["mate"], click: true },
  "mates.remove": { permission: ["mate"], click: true },
  "mates.relation": { permission: ["mate"], click: true },
  "vars.list": { permission: ["read"] },
  "vars.set": { permission: ["variables"], click: true },
  "vars.add": { permission: ["variables"], click: true },
  "measure.distance": { permission: ["read"] },
  "measure.clearance": { permission: ["read"] },
  "versions.list": { permission: ["read"] },
  "versions.create": { permission: ["versions"], click: true },
  "ours.addParts": { permission: ["addParts"] },
  "ps.features": { permission: ["partStudio"] },
  "ps.parts": { permission: ["partStudio"] },
  "ps.sketch": { permission: ["partStudioEdit"], click: true },
  "ps.sketchAdd": { permission: ["partStudioEdit"], click: true },
  "ps.feature": { permission: ["partStudioEdit"], click: true },
  "ps.featureScript": { permission: ["partStudioEdit"], click: true },
  "ps.update": { permission: ["partStudioEdit"], click: true },
  "ps.suppress": { permission: ["partStudioEdit"], click: true },
  "ps.rename": { permission: ["partStudioEdit"], click: true },
  "ps.delete": { permission: ["partStudioEdit"], click: true },
  "ps.moveToFolder": { permission: ["partStudioEdit"], click: true },
  "ps.addTool": { permission: ["partStudioEdit"], click: true },
  "ps.status": { permission: ["partStudio"] },
  "cam.parts": { permission: ["cam"] },
  "cam.picked": { permission: ["cam"] },
  "cam.shape": { permission: ["cam"] },
  "cam.jobs": { permission: ["cam"] },
  "cam.job": { permission: ["cam"] },
  "cam.addJob": { permission: ["cam"], click: true },
  "cam.addTo": { permission: ["cam"], click: true },
  "cam.repick": { permission: ["cam"], click: true },
  "cam.stop": { permission: ["cam"] },
  "cam.calculate": { permission: ["cam"] },
  "cam.watch": { permission: ["cam"] },
  "files.export": { permission: ["download", "exportData"], click: true },
  "files.save": { permission: ["download"], click: true },
  "files.pick": { permission: ["download"], click: true },
  "net.fetch": { permission: ["network"] },
  "net.socket": { permission: ["network"] },
  "mods.provide": { permission: [] },
  "mods.call": { permission: [] },
  "commands.run": { permission: ["commands"], click: true },
  "ui.note": { permission: [] },
  "ui.card": { permission: [] },
  "ui.panel": { permission: [] },
  "ui.window": { permission: [] },
  "ui.pills": { permission: ["prompts"] },
  "ui.copy": { permission: ["clipboard"], click: true },
  "settings.get": { permission: [] },
  "storage.get": { permission: ["storage"] },
  "storage.set": { permission: ["storage"] },
  "storage.doc.get": { permission: ["storage"] },
  "storage.doc.set": { permission: ["storage"] },
  track: { permission: [] },
  "view.preview": { permission: ["selection"] },
  "view.clearPreview": { permission: ["selection"] },
  "view.screenshot": { permission: ["exportData"] },
  "geometry.of": { permission: ["selection"] },
  "geometry.outline": { permission: ["exportData"] },
  "geometry.mesh": { permission: ["exportData"] },
  "tabs.list": { permission: ["tabs"] },
  "tabs.open": { permission: ["tabs"] },
  "tabs.create": { permission: ["tabs"], click: true },
  "tabs.group": { permission: ["tabs"], click: true },
  "docData.get": { permission: ["variables"] },
  "docData.set": { permission: ["variables"], click: true },
  "ps.readSketch": { permission: ["partStudio"] },
  "ps.constrain": { permission: ["partStudioEdit"], click: true },
  "ps.configuration": { permission: ["partStudio"] },
  "ps.configure": { permission: ["partStudioEdit"], click: true },
  "parts.sources": { permission: ["read"] },
  "assembly.read": { permission: ["exportData"] },
  "files.cancelExports": { permission: [] },
  "files.create": { permission: ["download"], click: true },
  "files.createFolder": { permission: ["download"], click: true },
  "ui.addPopupButton": { permission: ["menus"] },
  "ui.removePopupButton": { permission: ["menus"] },
  "settings.open": { permission: [], click: true },
  "versions.compare": { permission: ["read"] },
  "versions.clearCompare": { permission: ["read"] },
  "ui.addMenuItem": { permission: ["menus"] },
  "ui.removeMenuItem": { permission: ["menus"] },
  "ui.addToolbarButton": { permission: ["menus"] },
  "ui.removeToolbarButton": { permission: ["menus"] },
  "auth.redirectUrl": { permission: ["network"] },
  "auth.signIn": { permission: ["network"], click: true },
  nameStep: { permission: [] },
  log: { permission: [] },
};

/** The limits of a click's changes (as the real ones: 30 s from the click, 200 changes). */
export const EDIT_LIMITS = { ms: 30_000, calls: 200 };
/** A follow-up edit (`later()`): used once, within 15 minutes, 5 held at most. */
export const LATER_LIMITS = { ms: 15 * 60_000, held: 5 };
const STORAGE_MAX = 100 * 1024;

/** A made-up robot: two motors driving an intake roller and a flywheel, side plates with holes, a bellypan, a bumper block. */
export function sampleAssembly() {
  const box = (min, max) => ({ min, max });
  return {
    parts: [
      {
        handle: "hp1",
        name: "Kraken X60 <1>",
        libraryId: "lib-kraken-x60",
        configuration: {},
        folder: null,
        material: "Aluminum 6061",
        grams: 545,
        bounds: box([0, 0, 0], [60, 60, 90]),
      },
      {
        handle: "hp2",
        name: "Kraken X60 <2>",
        libraryId: "lib-kraken-x60",
        configuration: {},
        folder: null,
        material: "Aluminum 6061",
        grams: 545,
        bounds: box([200, 0, 0], [260, 60, 90]),
      },
      {
        handle: "hp3",
        name: "Intake roller",
        libraryId: "lib-roller",
        configuration: { length: "12 in" },
        folder: "Intake",
        material: "Polycarbonate",
        grams: 180,
        bounds: box([0, 100, 0], [305, 140, 40]),
      },
      {
        handle: "hp4",
        name: "Shooter flywheel",
        libraryId: "lib-flywheel",
        configuration: {},
        folder: "Shooter",
        material: "Steel",
        grams: 900,
        bounds: box([200, 100, 0], [300, 200, 50]),
      },
      {
        handle: "hp5",
        name: "Side plate left",
        configuration: {},
        folder: null,
        material: "Aluminum 6061",
        grams: 640,
        bounds: box([-10, 0, 0], [-3.65, 400, 300]),
      },
      {
        handle: "hp6",
        name: "Side plate right",
        configuration: {},
        folder: null,
        material: "Aluminum 6061",
        grams: 640,
        bounds: box([310, 0, 0], [316.35, 400, 300]),
      },
      {
        handle: "hp7",
        name: "Bellypan",
        configuration: {},
        folder: null,
        material: "Aluminum 5052",
        grams: 1200,
        bounds: box([0, 0, -3.18], [300, 400, 0]),
      },
      {
        handle: "hp8",
        name: "Bumper block",
        configuration: {},
        folder: null,
        material: null,
        grams: null,
        bounds: box([-40, -40, 0], [0, 0, 120]),
      },
    ],
    mates: [
      { handle: "hm1", type: "revolute", a: "hp1", b: "hp3", offset: 0, flip: false },
      { handle: "hm2", type: "revolute", a: "hp2", b: "hp4", offset: 0, flip: false },
      { handle: "hm3", type: "fastened", a: "hp5", b: "hp7", offset: 0, flip: false },
    ],
    /** Edges and faces you can select (`world.select`). */
    entities: [
      {
        handle: "he1",
        kind: "edge",
        shape: "circle",
        diameter: 5,
        center: [-3.65, 50, 50],
        axis: [1, 0, 0],
        part: "hp5",
      },
      {
        handle: "he2",
        kind: "edge",
        shape: "circle",
        diameter: 5,
        center: [-10, 50, 50],
        axis: [1, 0, 0],
        part: "hp5",
      },
      {
        handle: "he3",
        kind: "edge",
        shape: "circle",
        diameter: 28.575,
        center: [310, 120, 20],
        axis: [1, 0, 0],
        part: "hp6",
      },
      { handle: "hf1", kind: "face", shape: "plane", center: [150, 200, 0], axis: [0, 0, 1], part: "hp7" },
    ],
  };
}

/** A made-up parts library (what `parts.search` finds). */
export function sampleLibrary() {
  return [
    { libraryId: "lib-m5-16-shcs", name: "M5 x 16 mm socket head cap screw", library: "Fasteners", preview: true },
    { libraryId: "lib-m5-nylock", name: "M5 nylock nut", library: "Fasteners", preview: true },
    {
      libraryId: "lib-bearing-hex-1125",
      name: "1/2 hex flanged bearing (1.125 in OD)",
      library: "Bearings",
      preview: true,
    },
    { libraryId: "lib-kraken-x60", name: "Kraken X60", library: "Motors", preview: true },
    { libraryId: "lib-acme-r8", name: "Acme R8 bearing (0.375 in bore)", library: "Acme Robotics", preview: true },
    { libraryId: "lib-acme-r6", name: "Acme R6 bearing (0.375 in bore)", library: "Acme Robotics", preview: true },
    { libraryId: "lib-acme-hex", name: "Acme 1/2 hex bearing", library: "Acme Robotics", preview: true },
  ];
}

const clone = (v) => (v === undefined ? undefined : structuredClone(v));
const handleOf = (r) => (typeof r === "string" ? r : r && typeof r === "object" ? r.handle : undefined);
const COLOURS = new Set(["red", "green", "blue", "yellow", "orange", "purple", "grey", "gray"]);
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

/** Whether `item` is what a match item asks for. */
function fits(item, m) {
  if (m.kind !== "any" && item.kind !== m.kind) return false;
  if (m.shape && item.shape !== m.shape) return false;
  if (m.diameter !== undefined) {
    if (typeof item.diameter !== "number") return false;
    const [lo, hi] = Array.isArray(m.diameter) ? m.diameter : [m.diameter - 0.05, m.diameter + 0.05];
    if (item.diameter < lo || item.diameter > hi) return false;
  }
  return true;
}

/** Whether a selection meets a line's `match` (its items, how many, league and tab). */
export function matches(match, selection, where = {}) {
  if (match.league && where.league && match.league !== where.league) return false;
  if (match.tab && where.tab && match.tab !== where.tab) return false;
  let left = selection.slice();
  for (const m of match.items) {
    const want = m.count ?? 1;
    if (match.ordered) {
      let n = 0;
      while (left.length && fits(left[0], m) && (want === "many" || n < want)) {
        left.shift();
        n++;
      }
      if (want === "many" ? n < 1 : n !== want) return false;
    } else {
      const took = left.filter((it) => fits(it, m));
      const n = want === "many" ? took.length : want;
      if (want === "many" ? n < 1 : took.length < n) return false;
      const used = new Set(took.slice(0, n));
      left = left.filter((it) => !used.has(it));
    }
  }
  return left.length === 0;
}

/**
 * A world: the document, the person, and the `frcshaper` the mod sees. `manifest` is the mod's mod.json (its permissions are
 * enforced). Options: `tab` ("assembly" | "partStudio"), `league`, `units`, `assembly`, `library`, `fetch` (a handler for
 * `net.fetch`).
 */
export function createWorld(manifest, opts = {}) {
  const doc = clone(opts.assembly ?? sampleAssembly());
  const clicks = new AsyncLocalStorage();
  let next = 100;
  const newHandle = (p) => `h${p}${next++}`;
  const handlers = {
    selection: [],
    tab: [],
    settings: [],
    change: [],
    key: [],
    "cam-saved": [],
    "cam-picked": [],
    "cam-progress": [],
  };
  const settingValues = {};
  for (const s of manifest.settings ?? [])
    settingValues[s.id] =
      s.type === "secret" || s.type === "saved" ? null : s.type === "list" ? (s.default ?? []) : s.default;
  /** Follow-up edits handed out and not yet used (`later()`). */
  const laters = new Set();

  const world = {
    manifest,
    tab: opts.tab ?? (manifest.where?.includes("assembly") === false ? manifest.where[0] : "assembly"),
    league: opts.league ?? manifest.league?.[0] ?? "frc",
    units: opts.units ?? "in",
    document: { id: "doc1", name: "Robot 2026" },
    parts: doc.parts,
    mates: doc.mates,
    entities: doc.entities ?? [],
    library: opts.library ?? sampleLibrary(),
    features: [],
    variables: [],
    versions: [{ name: "Week 1", description: "", created: "2026-01-10", by: "Pat" }],
    selection: [],
    /** Everything the mod drew or did that the person would see. */
    lines: [],
    cards: [],
    panel: null,
    window: null,
    notes: [],
    /** Tools `ps.addTool` put on the person's toolbar. */
    tools: [],
    highlights: [],
    labels: [],
    clipboard: null,
    downloads: [],
    ourParts: {},
    /** The package's parts.json (`{ meshes, parts }`), or null. */
    partsFile: opts.partsFile ?? null,
    tracked: {},
    storage: {},
    docStorage: {},
    provided: {},
    commands: [],
    /** Every change made to the document, in order (`{ call, args }`), and the undo steps (one per click or `edit()`). */
    edits: [],
    undoSteps: 0,
    /** The file `files.pick` hands over next (`{ name, data }`), or null. */
    nextPick: null,
    fetch: opts.fetch ?? null,
    /** 0.461.0's calls: the preview up, the document's tabs, data kept in it, sketches, outlines and meshes by handle. */
    preview: null,
    tabs: opts.tabs ?? [
      { id: "t1", name: "Robot", kind: "assembly", folder: null },
      { id: "t2", name: "Plates", kind: "partStudio", folder: null },
    ],
    openTab: null,
    docData: {},
    sketches: opts.sketches ?? {},
    outlines: opts.outlines ?? {},
    meshes: opts.meshes ?? {},
    configuration: opts.configuration ?? [],
    versionChanges: opts.versionChanges ?? {},
    /** A CAM Studio's plates (`[{ handle, name, shape }]`), the jobs `cam.addJob` made in it, and whether a mod watches it. */
    camParts: opts.camParts ?? [],
    camJobs: [],
    camWatched: false,
    camStopping: false,
    /** The handles of the parts picked in CAM Studio's 3D view (`world.camPicks`); null: it can't be read. */
    camPicked: opts.camPicked === undefined ? [] : opts.camPicked,
    camPicking: false,
    menu: {},
    toolbar: {},
    /** The mod's buttons in FRCShaper's popup, by id (`world.pressPopup`). */
    popup: {},
    /** What `parts.sources` answers for the selection: `(selection) => sources`, and `assembly.read`'s answer. */
    sources: opts.sources ?? null,
    assemblyData: opts.assemblyData ?? null,
    /** The folder picker the person closes (`files.createFolder` answers null). */
    closesPicker: false,
    /** How many times the mod opened its settings. */
    settingsOpened: 0,
    noteButtons: [],
    /** What `ui.confirm` is answered with (true: OK). */
    confirmAnswer: true,
    asking: null,
    stepNames: [],
    log: [],
    /** `auth.signIn`'s answer for a sign-in page: (url) => the address the service returns to. */
    signIn: opts.signIn ?? null,
  };

  const refuse = (text) => {
    const msg = `${manifest.name ?? manifest.id}: ${text}`;
    world.notes.push(msg);
    return Promise.reject(new Error(msg));
  };
  const itemOf = (h) => {
    const p = world.parts.find((x) => x.handle === h);
    if (p) return { handle: p.handle, kind: "part", name: p.name, ...(p.libraryId ? { libraryId: p.libraryId } : {}) };
    const e = world.entities.find((x) => x.handle === h);
    if (e) {
      const part = world.parts.find((x) => x.handle === e.part);
      return { ...clone(e), ...(part ? { name: part.name } : {}) };
    }
    return undefined;
  };
  const known = (r) => {
    const h = handleOf(r);
    return (
      !!h &&
      (world.parts.some((p) => p.handle === h) ||
        world.entities.some((e) => e.handle === h) ||
        world.mates.some((m) => m.handle === h) ||
        world.features.some((f) => f.handle === h) ||
        world.variables.some((v) => v.handle === h))
    );
  };
  const partOf = (r) => world.parts.find((p) => p.handle === handleOf(r));
  /** A part, or the part of an edge, face or hole. */
  const shownPart = (h) => partOf(h) ?? partOf(world.entities.find((e) => e.handle === h)?.part);

  /** Runs a call: its permission, the click rule, then `fn`. */
  function call(name, fn, permissionFor) {
    return (...args) => {
      const spec = CALLS[name];
      const granted = manifest.permissions ?? [];
      const need = permissionFor ? [permissionFor(...args)] : spec.permission;
      if (need.length && !need.some((p) => granted.includes(p)))
        return refuse(`${name} needs the "${need.join('" or "')}" permission in mod.json.`);
      if (spec.click) {
        const click = clicks.getStore();
        if (!click) return refuse(`${name} only works from the person's click (a line, a button or a key).`);
        if (click.closed)
          return refuse(`${name}: you edited the document yourself after the click, so its changes stopped there.`);
        if (Date.now() > click.until) return refuse(`${name}: the click's changes ended (30 s after the click).`);
        if (++click.calls > EDIT_LIMITS.calls) return refuse(`${name}: the click's changes ended (200 changes).`);
        if (!click.used) {
          click.used = true;
          world.undoSteps++;
        }
        world.edits.push({ call: name, args: clone(args.filter((a) => typeof a !== "function")) });
      }
      try {
        // (plain data comes back as a copy, as it would over the real API; a card or panel keeps its functions)
        return Promise.resolve(fn(...args)).then((v) => {
          try {
            return clone(v);
          } catch {
            return v;
          }
        });
      } catch (e) {
        return refuse(e.message);
      }
    };
  }
  /** Runs a handler as the person's click. */
  const open = new Set();
  const asClick = async (fn) => {
    const click = { used: false, calls: 0, until: Date.now() + EDIT_LIMITS.ms, closed: false };
    open.add(click);
    try {
      return await clicks.run(click, fn);
    } finally {
      open.delete(click);
    }
  };

  const needItems = (items, what = "items") => {
    const list = Array.isArray(items) ? items : [items];
    for (const r of list) if (!known(r)) throw new Error(`${what} must be things FRCShaper gave this mod.`);
    return list.map(handleOf);
  };
  const storageSize = () => JSON.stringify(world.storage).length + JSON.stringify(world.docStorage).length;
  const box = (handles) => {
    const ps = handles ? world.parts.filter((p) => handles.includes(p.handle)) : world.parts;
    const min = [0, 1, 2].map((i) => Math.min(...ps.map((p) => p.bounds?.min[i] ?? 0)));
    const max = [0, 1, 2].map((i) => Math.max(...ps.map((p) => p.bounds?.max[i] ?? 0)));
    return { min, max, size: max.map((v, i) => v - min[i]) };
  };
  const card = (spec, kind) => {
    const data = (b) => ({
      id: b.id,
      label: b.label,
      ...(b.disabled ? { disabled: true } : {}),
      ...(b.key ? { key: b.key } : {}),
      ...(b.title ? { title: b.title } : {}),
    });
    const entry = {
      id: newHandle("c"),
      kind,
      spec: clone({
        ...spec,
        buttons: undefined,
        titleButtons: undefined,
        fields: spec.fields?.map((f) => (f.button ? { ...f, button: data(f.button) } : f)),
        onChange: undefined,
        onClose: undefined,
        tree: spec.tree?.map((r) => ({ ...r, buttons: (r.buttons ?? []).map(({ onClick: _, ...b }) => b) })),
        drawing: spec.drawing ? { ...spec.drawing, onPick: undefined, onPickBox: undefined } : undefined,
      }),
      raw: spec,
    };
    entry.spec.buttons = (spec.buttons ?? []).map(data);
    entry.spec.titleButtons = (spec.titleButtons ?? []).map(data);
    return entry;
  };

  /** A file or folder being written: it lands in `world.downloads` when it is saved. */
  const writing = (kind, name) => {
    const files = {};
    let done = false;
    const once = () => {
      if (done) throw new Error("that file was saved or cancelled already");
    };
    const text = (d) => (typeof d === "string" ? d : clone(d));
    return {
      write: async (...args) => {
        once();
        const [path, data] = kind === "file" ? ["", args[0]] : args;
        if (data === undefined) throw new Error("a file takes text or bytes");
        if (kind === "file") files[""] = [...(files[""] ?? []), text(data)];
        else files[path] = text(data);
      },
      save: async (as) => {
        once();
        done = true;
        if (kind === "file") world.downloads.push({ kind, name: as ?? name, data: files[""] ?? [] });
        else world.downloads.push({ kind, name, files });
      },
      cancel: async () => {
        done = true;
      },
    };
  };

  const camPart = ({ handle, name, group = null }) => ({ handle, name, group });
  const camStep = (s) => ({ ...s, outlines: s.outlines ?? [], holes: s.holes ?? [], picked: [], problem: null });
  /** One after another, until `cam.stop` is called (in "cam-progress", say): true when that was before the last. */
  const camSteps = async (steps, put) => {
    world.camStopping = false;
    for (const [i, s] of steps.entries()) {
      put(s, i);
      for (const fn of handlers["cam-progress"]) await fn({ done: i + 1, of: steps.length, name: s.name });
      if (world.camStopping && i + 1 < steps.length) return true;
    }
    return false;
  };
  const camPickedNow = () => world.camParts.filter((p) => world.camPicked.includes(p.handle)).map(camPart);

  const api = {
    context: call("context", () => ({
      tab: world.tab,
      league: world.league,
      units: world.units,
      document: world.document,
      tabId: `${world.document.id}-${world.tab}`,
    })),
    selection: {
      get: call("selection.get", () => world.selection.map(itemOf)),
      set: call("selection.set", (items) => {
        world.selection = needItems(items);
      }),
      ask: (o = {}) => {
        if (!(manifest.permissions ?? []).includes("selection"))
          return refuse('selection.ask needs the "selection" permission in mod.json.');
        const count = Math.max(1, Math.floor(o.count ?? 1));
        const fit = (it) => (!o.kinds || o.kinds.includes(it.kind)) && (!o.shapes || o.shapes.includes(it.shape));
        const now = world.selection.map(itemOf).filter((x) => x && fit(x));
        if (now.length >= count) return Promise.resolve(clone(now.slice(0, count)));
        return new Promise((resolve) => {
          world.asking = { prompt: String(o.prompt ?? ""), resolve, fit, count };
        });
      },
    },
    geometry: {
      of: call("geometry.of", (item) => {
        const it = itemOf(handleOf(item));
        if (!it) throw new Error("geometry.of: that isn't something this mod was given.");
        return { kind: it.kind, shape: it.shape ?? null, ...(it.diameter ? { diameter: it.diameter } : {}) };
      }),
      outline: call("geometry.outline", (item) => {
        const o = world.outlines[handleOf(item)];
        if (!o) throw new Error("no flat outline: it has no flat face across it");
        return o;
      }),
      mesh: call("geometry.mesh", (item) => {
        const m = world.meshes[handleOf(item)];
        if (!m) throw new Error("none of it is drawn");
        return m;
      }),
    },
    tabs: {
      list: call("tabs.list", () => world.tabs),
      open: call("tabs.open", (id) => {
        if (!world.tabs.some((t) => t.id === id)) throw new Error("no such tab (an id from tabs.list)");
        world.openTab = id;
      }),
      create: call("tabs.create", (kind) => {
        if (kind !== "partStudio" && kind !== "assembly") throw new Error('tabs.create: "partStudio" or "assembly".');
        const id = `t${world.tabs.length + 1}`;
        world.tabs.push({ id, name: kind === "assembly" ? "Assembly" : "Part Studio", kind, folder: null });
        world.openTab = id;
        return id;
      }),
      group: call("tabs.group", (ids, name) => {
        for (const id of ids) {
          const t = world.tabs.find((x) => x.id === id);
          if (!t) throw new Error("no such tab (an id from tabs.list)");
          t.folder = String(name);
        }
      }),
    },
    docData: {
      get: call("docData.get", (key) => (key in world.docData ? clone(world.docData[key]) : null)),
      set: call("docData.set", (key, value) => {
        if (!/^[A-Za-z0-9_]{1,40}$/.test(key)) throw new Error("a key is 1–40 letters, digits and _");
        if (JSON.stringify(value ?? null).length > 50_000) throw new Error("at most 50,000 characters of data per key");
        world.docData[key] = clone(value ?? null);
      }),
    },
    units: {
      format: async (mm, o = {}) => {
        const unit = o.unit ?? (world.units === "mm" ? "mm" : "in");
        const tail = o.bare ? "" : ` ${unit}`;
        if (unit === "mm") return `${Number(Number(mm).toFixed(o.digits ?? 2))}${tail}`;
        const inches = mm / 25.4;
        if (o.fractions) {
          const steps = Math.round(inches * 64);
          if (Math.abs(steps / 64 - inches) <= 0.0005) {
            const whole = Math.trunc(steps / 64);
            let n = steps - whole * 64;
            let d = 64;
            while (n && n % 2 === 0) {
              n /= 2;
              d /= 2;
            }
            return `${n ? (whole ? `${whole} ${n}/${d}` : `${n}/${d}`) : whole}${tail}`;
          }
        }
        return `${Number(inches.toFixed(o.digits ?? 3))}${tail}`;
      },
      parse: async (text, o = {}) => {
        const unit = o.unit ?? (world.units === "mm" ? "mm" : "in");
        const m =
          /^\s*(-)?\s*(\d+(?:\.\d+)?|\.\d+)(?:[\s-]+(\d+)\/(\d+)|\/(\d+))?\s*(mm|cm|m|in|inch|inches|"|ft|')?\s*$/i.exec(
            String(text),
          );
        if (!m) return null;
        let n = Number(m[2]);
        if (m[5]) n /= Number(m[5]);
        else if (m[3]) n += Number(m[3]) / Number(m[4]);
        const u = (m[6] ?? unit).toLowerCase();
        const per = { mm: 1, cm: 10, m: 1000, in: 25.4, inch: 25.4, inches: 25.4, '"': 25.4, ft: 304.8, "'": 304.8 }[u];
        return Math.round((m[1] ? -1 : 1) * n * per * 1e6) / 1e6;
      },
      now: async () => (world.units === "mm" ? "mm" : "in"),
    },
    auth: {
      redirectUrl: call("auth.redirectUrl", () => `https://test.chromiumapp.org/mod-${manifest.id}`),
      signIn: call("auth.signIn", (url) => {
        if (!world.signIn)
          throw new Error("the test has no sign-in page (createWorld({ signIn: (url) => returnUrl }))");
        return { url: world.signIn(url), redirectUrl: `https://test.chromiumapp.org/mod-${manifest.id}` };
      }),
      oauth: async (o) => {
        const r = await api.auth.signIn(`${o.authorizeUrl}?client_id=${encodeURIComponent(o.clientId)}`);
        const q = new URL(r.url).searchParams;
        if (!q.get("code")) throw new Error("the sign-in gave no code");
        return { code: q.get("code"), verifier: "test-verifier", redirectUrl: r.redirectUrl };
      },
    },
    nameStep: call("nameStep", (text) => {
      if (!clicks.getStore()) throw new Error("nameStep() works inside the person's click");
      world.stepNames.push(String(text));
    }),
    log: (...parts) => {
      world.log.push(parts.map((p) => (typeof p === "string" ? p : JSON.stringify(p))).join(" "));
    },
    view: {
      zoomTo: call("view.zoomTo", (items) => {
        needItems(items);
      }),
      preview: call("view.preview", (shapes) => {
        const list = Array.isArray(shapes) ? shapes : [shapes];
        if (list.length > 200) throw new Error("at most 200 preview shapes");
        for (const x of list)
          if (!x || !(x.cylinder || x.box || x.mesh)) throw new Error("a preview shape is a cylinder, box or mesh");
        world.preview = clone(list);
        return true;
      }),
      clearPreview: call("view.clearPreview", () => {
        world.preview = null;
      }),
      screenshot: call("view.screenshot", (o = {}) => ({
        png: new ArrayBuffer(8),
        width: o.width ?? 1600,
        height: 900,
      })),
      highlight: call("view.highlight", (items, colour) => {
        const c = typeof colour === "string" ? colour.trim().toLowerCase() : "";
        if (!(COLOURS.has(c) || /^#[0-9a-f]{6}$/.test(c) || /^#[0-9a-f]{3}$/.test(c)))
          throw new Error(`"${colour}" isn't a colour.`);
        for (const h of needItems(items)) {
          world.highlights = world.highlights.filter((x) => x.handle !== h);
          world.highlights.push({ handle: h, colour: c });
        }
        if (world.highlights.length > 500) throw new Error("At most 500 highlighted parts per mod.");
      }),
      label: call("view.label", (item, text) => {
        const h = needItems(item)[0];
        if (shownPart(h)?.hidden) throw new Error("that part isn't drawn");
        if (!world.labels.some((l) => l.handle === h) && world.labels.length >= 100)
          throw new Error("At most 100 labels per mod.");
        world.labels = world.labels.filter((l) => l.handle !== h);
        world.labels.push({ handle: h, text: String(text).slice(0, 80) });
      }),
      clear: call("view.clear", () => {
        world.highlights = [];
        world.labels = [];
      }),
    },
    prompts: {
      add: call("prompts.add", (line) => {
        if (!line || typeof line.id !== "string" || typeof line.label !== "string" || typeof line.run !== "function")
          throw new Error("A line needs an id, a label and a run function.");
        if (!line.match || !Array.isArray(line.match.items) || !line.match.items.length)
          throw new Error("A line needs a match with items.");
        world.lines = world.lines.filter((l) => l.id !== line.id);
        world.lines.push(line);
      }),
      remove: call("prompts.remove", (id) => {
        world.lines = world.lines.filter((l) => l.id !== id);
      }),
    },
    parts: {
      search: call("parts.search", (text) => {
        const words = String(text).toLowerCase().split(/\s+/).filter(Boolean);
        return world.library.filter((p) => words.every((w) => p.name.toLowerCase().includes(w)));
      }),
      configurations: call(
        "parts.configurations",
        (libraryId) => world.library.find((p) => p.libraryId === libraryId)?.inputs ?? [],
      ),
      fromDocument: call("parts.fromDocument", () => world.nextPick?.part ?? null),
      insert: call("parts.insert", (spec) => {
        const lib = world.library.find((p) => p.libraryId === spec?.libraryId);
        if (!lib) throw new Error(`No part ${spec?.libraryId} in the library.`);
        const handle = newHandle("p");
        world.parts.push({
          handle,
          name: lib.name,
          libraryId: lib.libraryId,
          configuration: clone(spec.configuration ?? {}),
          folder: null,
          material: lib.material ?? "Steel",
          grams: lib.grams ?? 10,
          bounds: { min: [0, 0, 0], max: [10, 10, 10] },
        });
        if (spec.mateTo !== undefined) {
          const to = needItems(spec.mateTo, "mateTo")[0];
          const toPart = world.entities.find((e) => e.handle === to)?.part ?? to;
          world.mates.push({
            handle: newHandle("m"),
            type: spec.mate ?? "fastened",
            a: handle,
            b: toPart,
            offset: spec.offset ?? 0,
            flip: !!spec.flip,
          });
        }
        return handle;
      }),
      rename: call("parts.rename", (item, name) => {
        const p = partOf(item);
        if (!p) throw new Error("rename: that isn't a part.");
        if (typeof name !== "string" || !name.trim()) throw new Error("rename: the name is empty.");
        // (Onshape names parts, not copies: every copy gets the name; a library's part belongs to another document)
        if (p.libraryId)
          throw new Error("rename: that part is from another document (a library's), so it can't be renamed here.");
        for (const x of world.parts) if (x === p || (x.partKey && x.partKey === p.partKey)) x.name = name;
      }),
      hide: call("parts.hide", (items) => {
        for (const h of needItems(items)) partOf(h).hidden = true;
      }),
      show: call("parts.show", (items) => {
        for (const h of needItems(items)) partOf(h).hidden = false;
      }),
      moveToFolder: call("parts.moveToFolder", (items, folder) => {
        for (const h of needItems(items)) partOf(h).folder = folder;
      }),
      // (the made-up parts have no Part Studio behind them: a part's settings are the ones it was given)
      configuration: call("parts.configuration", (item) =>
        Object.entries(partOf(needItems(item)[0]).configuration ?? {}).map(([label, value]) => ({
          id: label,
          label,
          type: typeof value === "number" ? "number" : typeof value === "boolean" ? "switch" : "list",
          value,
          ...(typeof value === "string" ? { options: [{ id: value, label: value }] } : {}),
          ...(typeof value === "number" ? { unit: "mm", text: `${value} mm` } : {}),
        })),
      ),
      setConfiguration: call("parts.setConfiguration", (item, configuration) => {
        const p = partOf(needItems(item)[0]);
        p.configuration = { ...p.configuration, ...clone(configuration) };
      }),
      replace: call("parts.replace", (item, libraryId, configuration) => {
        const p = partOf(needItems(item)[0]);
        p.libraryId = libraryId;
        p.configuration = clone(configuration ?? {});
        return { handle: p.handle, lostMates: [] };
      }),
      delete: call("parts.delete", (items) => {
        const hs = needItems(items);
        world.parts = world.parts.filter((p) => !hs.includes(p.handle));
        world.mates = world.mates.filter((m) => !hs.includes(m.a) && !hs.includes(m.b));
      }),
      move: call("parts.move", (item) => {
        // (on a part of your test's Assembly, to see what your mod does then: `fixed: true`, or `moveResult`, as the types' MoveResult)
        const p = partOf(needItems(item)[0]);
        if (p?.fixed) throw new Error("it didn't move: it is fixed");
        return p?.moveResult ?? { reached: true, place: { origin: [0, 0, 0], xAxis: [1, 0, 0], zAxis: [0, 0, 1] } };
      }),
      properties: call("parts.properties", (item) => {
        const p = partOf(needItems(item)[0]);
        return { partNumber: p.partNumber ?? "", material: p.material ?? "", custom: {} };
      }),
      setProperties: call("parts.setProperties", (item, props) => {
        const p = partOf(needItems(item)[0]);
        if (props.partNumber !== undefined) p.partNumber = props.partNumber;
        if (props.material !== undefined) throw new Error("parts.setProperties: a mod can't set a material yet.");
      }),
      setAppearance: call("parts.setAppearance", (items, colour) => {
        for (const h of needItems(items)) partOf(h).appearance = colour;
      }),
      list: call("parts.list", () =>
        world.parts.map((p) => ({
          handle: p.handle,
          name: p.name,
          folder: p.folder ?? null,
          ...(p.partNumber ? { partNumber: p.partNumber } : {}),
          ...(p.material ? { material: p.material } : {}),
          count:
            world.parts.filter(
              (q) =>
                p.libraryId &&
                q.libraryId === p.libraryId &&
                JSON.stringify(q.configuration) === JSON.stringify(p.configuration),
            ).length || 1,
        })),
      ),
      mass: call("parts.mass", (items) => {
        const hs = items ? needItems(items) : world.parts.map((p) => p.handle);
        const parts = hs.map((h) => {
          const p = partOf(h);
          return { handle: h, name: p.name, grams: p.material ? p.grams : null, material: p.material ?? null };
        });
        return {
          parts,
          total: parts.reduce((s, p) => s + (p.grams ?? 0), 0),
          missing: parts.filter((p) => p.grams === null).map((p) => p.handle),
        };
      }),
      // (a hidden part isn't drawn: it is left out, and named in `missing`)
      bounds: call("parts.bounds", (items) => {
        const ps = items ? needItems(items).map(shownPart).filter(Boolean) : world.parts;
        const drawn = ps.filter((p) => !p.hidden);
        if (!drawn.length) throw new Error("none of them is drawn");
        return { ...box(drawn.map((p) => p.handle)), missing: ps.filter((p) => p.hidden).map((p) => p.handle) };
      }),
      sources: call("parts.sources", () => {
        if (world.sources) return world.sources(world.selection.slice());
        // (the made-up Assembly: each picked part once, its copies those with its name but for the "<2>")
        const plain = (n) => n.replace(/ <\d+>$/, "");
        const by = new Map();
        for (const h of world.selection) {
          const p = partOf(h) ?? partOf(world.entities.find((e) => e.handle === h)?.part);
          if (!p) continue;
          const name = plain(p.name);
          const s = by.get(name) ?? { handle: p.handle, name, picks: new Set() };
          s.picks.add(p.handle);
          by.set(name, s);
        }
        return [...by.values()].map((s) => ({
          handle: s.handle,
          name: s.name,
          count: world.parts.filter((p) => plain(p.name) === s.name).length,
          mirrored: 0,
          picks: [...s.picks],
          material: partOf(s.handle).material ?? null,
          shape: `shape:${s.name}`,
        }));
      }),
      interference: call("parts.interference", () => []),
    },
    mates: {
      add: call("mates.add", (a, b, type, options = {}) => {
        const [ha, hb] = [needItems(a)[0], needItems(b)[0]];
        const handle = newHandle("m");
        world.mates.push({ handle, type, a: ha, b: hb, offset: options.offset ?? 0, flip: !!options.flip });
        return handle;
      }),
      list: call("mates.list", () => world.mates),
      status: call("mates.status", (mate) => {
        const m = world.mates.find((x) => x.handle === handleOf(mate));
        if (!m) throw new Error("that mate isn't in this Assembly any more");
        return { status: m.status ?? "ok", message: m.message ?? null };
      }),
      update: call("mates.update", (mate, changes) => {
        Object.assign(
          world.mates.find((m) => m.handle === handleOf(mate)),
          clone(changes),
        );
      }),
      setPosition: call("mates.setPosition", (mate, position) => {
        const m = world.mates.find((x) => x.handle === handleOf(mate));
        if (!m) throw new Error("that isn't a mate");
        if (!["slider", "revolute", "cylindrical"].includes(m.type))
          throw new Error("a position is for slider, revolute and cylindrical mates");
        const key = m.type === "revolute" ? "angle" : "distance";
        if (typeof position === "number" && m.type === "cylindrical")
          throw new Error("position: { distance } in mm, { angle } in degrees, or a slider's or revolute's number");
        const to = typeof position === "number" ? { [key]: position } : clone(position);
        const { min, max } = m.limits ?? {};
        if (to[key] < min || to[key] > max)
          throw new Error(`${to[key]} is outside the mate's limits (${min} to ${max})`);
        m.position = { ...m.position, ...to };
      }),
      remove: call("mates.remove", (mate) => {
        world.mates = world.mates.filter((m) => m.handle !== handleOf(mate));
      }),
      relation: call("mates.relation", () => newHandle("m")),
    },
    vars: {
      list: call("vars.list", () => world.variables),
      set: call("vars.set", (v, expression) => {
        world.variables.find((x) => x.handle === handleOf(v)).expression = expression;
      }),
      add: call("vars.add", (where, v) => {
        const handle = newHandle("v");
        world.variables.push({ handle, where, value: 0, unit: "", description: "", ...clone(v) });
        return handle;
      }),
    },
    measure: {
      distance: call("measure.distance", () => ({ min: 0 })),
      clearance: call("measure.clearance", (items) => {
        // (`unmeasured: true` on a part: one the 3D view hasn't drawn)
        const all = items === undefined || items === null;
        const missing = (all ? world.parts : needItems(items).map(partOf)).filter((p) => p?.unmeasured);
        if (missing.length && !all) throw new Error(`couldn't measure ${missing.map((p) => p.name).join(", ")}`);
        return Object.assign([], { missing: missing.map((p) => p.handle) });
      }),
    },
    versions: {
      list: call("versions.list", () => world.versions),
      create: call("versions.create", (name, description = "") => {
        world.versions.push({ name, description, created: "2026-02-01", by: "You" });
      }),
      compare: call("versions.compare", (name) => {
        if (!world.versions.some((v) => v.name === name))
          throw new Error("open Versions and history, with that version in its list, first");
        return world.versionChanges[name] ?? { added: 0, moved: 0, removed: 0, since: "" };
      }),
      clearCompare: call("versions.clearCompare", () => {}),
    },
    ours: {
      // (as FRCShaper's sanitiser, in brief: core/mod-parts.ts. A list replaces the family's; refused parts come back with why.)
      addParts: call("ours.addParts", (family, parts) => {
        const built = [
          "gears",
          "pulleys",
          "sprockets",
          "shafts",
          "spacers",
          "bearings",
          "standoffs",
          "bolts",
          "wheels",
          "motors",
          "gearboxes",
          "belts",
          "chains",
        ];
        const wheels = ["gears", "pulleys", "sprockets"].includes(family);
        const list = parts ?? world.partsFile?.parts?.[family] ?? [];
        if (!Array.isArray(list)) throw new Error("addParts takes a list of parts.");
        const added = [];
        const refused = [];
        const meshNames = (world.partsFile?.meshes ?? []).map((m) =>
          `${m.document}/${m.element}/${m.name}`.toLowerCase(),
        );
        const names = new Set(meshNames);
        // (a shaft, spacer or bearing: one mesh whose name starts as the part's, before any {length})
        const hasMesh = (p, name = p.facts.name) =>
          meshNames.some((n) =>
            n.startsWith(`${p.libraryId.replace(":", "/")}/${String(name ?? "").split(/\{/)[0]}`.toLowerCase()),
          );
        for (const p of list) {
          const label = p?.label ?? "part";
          const why = !built.includes(family)
            ? `${family} can't be added in this version of FRCShaper yet`
            : !/^[a-z0-9][a-z0-9-]{0,39}$/.test(p?.id ?? "")
              ? "id must be a-z, 0-9 and -, up to 40"
              : !/^[0-9a-f]{24}:[0-9a-f]{24}$/i.test(p?.libraryId ?? "")
                ? 'libraryId must be "<document>:<element>"'
                : !/^[0-9a-f]{24}$/i.test(p?.version ?? "")
                  ? "version must be the library's released version id"
                  : !p.facts
                    ? "facts are needed"
                    : family === "belts" || family === "chains"
                      ? !String(p.facts.name ?? "").includes("{teeth}")
                        ? "name must have {teeth}"
                        : null
                      : family === "wheels"
                        ? !Array.isArray(p.facts.sizes) || !p.facts.sizes.length
                          ? "sizes must list the wheel's sizes"
                          : p.facts.sizes.find((s) => !s?.name || !hasMesh(p, s.name))
                            ? "no mesh in parts.json for every size"
                            : null
                        : !wheels
                          ? !p.facts.name
                            ? "facts.name must be the part's name"
                            : !hasMesh(p)
                              ? "no mesh in parts.json for the part"
                              : null
                          : !Array.isArray(p.facts.options) || !p.facts.options.length
                            ? "facts.options must list the sizes"
                            : p.facts.options.find(
                                  (o) => !names.has(`${p.libraryId.replace(":", "/")}/${o.name}`.toLowerCase()),
                                )
                              ? "no mesh in parts.json for every size"
                              : null;
          if (why) refused.push({ label, reason: why });
          else added.push(clone(p));
        }
        world.ourParts[family] = added;
        return { added: added.length, refused };
      }),
    },
    ps: {
      features: call("ps.features", () =>
        world.features.map((f) => ({ ...f, status: f.suppressed ? "suppressed" : (f.status ?? "ok") })),
      ),
      status: call("ps.status", (f) => {
        const x = world.features.find((y) => y.handle === handleOf(f));
        if (!x) throw new Error("No such feature.");
        return x.suppressed ? "suppressed" : (x.status ?? "ok");
      }),
      addTool: call("ps.addTool", (ref) => {
        if (typeof ref !== "string" || !/^d\w+::v\w+::e\w+::m\w+#\w+$/.test(ref))
          throw new Error("addTool needs a full reference: d…::v…::e…::m…#featureType.");
        const added = !world.tools.includes(ref);
        if (added) world.tools.push(ref);
        return { ref, added };
      }),
      parts: call("ps.parts", () =>
        world.parts.map((p) => ({
          handle: p.handle,
          id: p.partId ?? p.handle.replace(/^h/, "J"),
          name: p.name,
          material: p.material,
          mass: p.grams,
          bounds: box([p.handle]),
        })),
      ),
      sketch: call("ps.sketch", (sketch) => {
        if (!sketch?.on || !Array.isArray(sketch.entities)) throw new Error("A sketch needs `on` and `entities`.");
        const handle = newHandle("f");
        world.features.push({
          handle,
          name: sketch.name ?? "Sketch",
          type: "sketch",
          suppressed: false,
          params: clone(sketch),
        });
        return handle;
      }),
      readSketch: call(
        "ps.readSketch",
        (sketch) => world.sketches[handleOf(sketch)] ?? { name: "Sketch", entities: [], constraints: [], solved: true },
      ),
      constrain: call("ps.constrain", (sketch, list) => {
        const key = handleOf(sketch);
        if (!world.sketches[key]) world.sketches[key] = { name: "Sketch", entities: [], constraints: [] };
        const sk = world.sketches[key];
        return (Array.isArray(list) ? list : [list]).map((c, i) => {
          const id = `k${sk.constraints.length + i + 1}`;
          sk.constraints.push({ id, type: c.type, entities: c.entities, value: c.value ?? null });
          return id;
        });
      }),
      configuration: call("ps.configuration", () => world.configuration),
      configure: call("ps.configure", (change) => {
        const list = world.configuration;
        if (change?.addList || change?.addCheckbox) {
          const name = change.addList ?? change.addCheckbox;
          const id = newHandle("c");
          if (change.addList) {
            const options = (change.options ?? []).map((o) => ({ id: o, name: o }));
            if (!options.length) throw new Error("A list input needs options.");
            list.push({ id, name, kind: "list", options, default: options[0].id, current: options[0].id });
          } else list.push({ id, name, kind: "checkbox", default: change.on === true, current: change.on === true });
          return id;
        }
        const find = (ref) => {
          const x = list.find((y) => y.id === ref || y.name === ref);
          if (!x) throw new Error(`No configuration input ${ref}.`);
          return x;
        };
        if (change?.show) {
          for (const [ref, v] of Object.entries(change.show)) {
            const x = find(ref);
            const o = x.options?.find((y) => y.id === v || y.name === v);
            if (x.options && !o) throw new Error(`No option ${v} for ${x.name}.`);
            x.current = o ? o.id : v;
          }
          return null;
        }
        const x = find(change?.input);
        if (change.remove) {
          list.splice(list.indexOf(x), 1);
          return null;
        }
        if (change.rename) x.name = change.rename;
        if (change.addOptions) x.options.push(...change.addOptions.map((o) => ({ id: o, name: o })));
        if (change.removeOption)
          x.options = x.options.filter((o) => o.id !== change.removeOption && o.name !== change.removeOption);
        return x.id;
      }),
      sketchAdd: call("ps.sketchAdd", (sketch, entities) => {
        world.features.find((f) => f.handle === handleOf(sketch)).params.entities.push(...clone(entities));
      }),
      feature: call("ps.feature", (type, params) => {
        const handle = newHandle("f");
        world.features.push({ handle, name: params?.name ?? type, type, suppressed: false, params: clone(params) });
        return handle;
      }),
      featureScript: call("ps.featureScript", (ref, params) => {
        const handle = newHandle("f");
        world.features.push({ handle, name: ref, type: "featureScript", suppressed: false, params: clone(params) });
        return handle;
      }),
      update: call("ps.update", (f, params) => {
        const x = world.features.find((y) => y.handle === handleOf(f));
        Object.assign(x.params, clone(params));
        return { status: x.suppressed ? "suppressed" : (x.status ?? "ok") };
      }),
      suppress: call("ps.suppress", (f, on) => {
        world.features.find((x) => x.handle === handleOf(f)).suppressed = on;
      }),
      rename: call("ps.rename", (f, name) => {
        world.features.find((x) => x.handle === handleOf(f)).name = name;
      }),
      delete: call("ps.delete", (f) => {
        world.features = world.features.filter((x) => x.handle !== handleOf(f));
      }),
      moveToFolder: call("ps.moveToFolder", () => {}),
    },
    assembly: {
      read: call("assembly.read", () => {
        if (!world.assemblyData) throw new Error("assembly.read: give the world `assemblyData` in this test.");
        return world.assemblyData;
      }),
    },
    cam: {
      parts: call("cam.parts", () => world.camParts.map(camPart)),
      picked: call("cam.picked", () => {
        if (!world.camPicked) throw new Error("what is picked in CAM Studio can't be read.");
        world.camPicking = true;
        return camPickedNow();
      }),
      shape: call("cam.shape", (part) => {
        const p = world.camParts.find((x) => x.handle === handleOf(part));
        if (!p) throw new Error("cam.shape: that isn't a part from cam.parts.");
        return p.shape;
      }),
      jobs: call("cam.jobs", () => world.camJobs.map(({ handle, name }) => ({ handle, name }))),
      job: call("cam.job", (job) => {
        const j = world.camJobs.find((x) => x.handle === handleOf(job));
        if (!j) throw new Error("cam.job: that isn't a job.");
        const parts = j.parts.filter((p) => world.camParts.some((x) => x.handle === p));
        return { ...j, parts, missing: j.parts.length - parts.length };
      }),
      addJob: call("cam.addJob", async (job) => {
        const j = clone(job);
        const handle = newHandle("j");
        const made = { ...j, handle, picked: [], steps: [] };
        world.camJobs.push(made);
        const stopped = await camSteps([j, ...j.steps], (s, i) => i && made.steps.push(camStep(s)));
        return { job: handle, problems: [], stopped };
      }),
      addTo: call("cam.addTo", async (job, what) => {
        const j = world.camJobs.find((x) => x.handle === handleOf(job));
        if (!j) throw new Error("cam.addTo: that isn't a job.");
        const { parts, stock, steps } = clone(what);
        j.parts = [...new Set([...j.parts, ...parts.map(handleOf)])];
        Object.assign(j.settings.stock, stock);
        return { problems: [], stopped: await camSteps(steps, (s) => j.steps.push(camStep(s))) };
      }),
      repick: call("cam.repick", async (job, what) => {
        const j = world.camJobs.find((x) => x.handle === handleOf(job));
        if (!j) throw new Error("cam.repick: that isn't a job.");
        const { stock, toolpaths } = clone(what);
        for (const t of toolpaths)
          if (j.steps[t.step]?.kind !== "toolpath" || j.steps[t.step].name !== t.name)
            throw new Error(`cam.repick: step ${t.step} isn't the toolpath "${t.name}".`);
        Object.assign(j.settings.stock, stock);
        const pick = (t) => Object.assign(j.steps[t.step], { outlines: t.outlines ?? [], holes: t.holes ?? [] });
        return { problems: [], stopped: await camSteps(toolpaths, pick) };
      }),
      stop: call("cam.stop", () => {
        world.camStopping = true;
      }),
      calculate: call("cam.calculate", (job) => {
        const j = world.camJobs.find((x) => x.handle === handleOf(job));
        if (!j) throw new Error("cam.calculate: only a job cam.addJob made.");
        j.calculated = true;
        return { done: true, stock: true, problems: [] };
      }),
      watch: call("cam.watch", (on) => {
        world.camWatched = on === true;
      }),
    },
    files: {
      export: call(
        "files.export",
        (items, format, options = {}) => {
          const hs = needItems(items);
          if (hs.length > 20) throw new Error("at most 20 parts in one export");
          world.downloads.push({ kind: "export", format, items: hs, to: options.to ?? "download", name: options.name });
          const file = () => new Uint8Array([1, 2, 3]).buffer;
          return options.to === "mod" ? (Array.isArray(items) ? hs.map(file) : file()) : null;
        },
        (_items, _format, options) => (options?.to === "mod" ? "exportData" : "download"),
      ),
      save: call("files.save", (name, data) => {
        world.downloads.push({ kind: "save", name, data: clone(data) });
      }),
      pick: call("files.pick", () => world.nextPick?.file ?? null),
      cancelExports: call("files.cancelExports", () => {}),
      create: call("files.create", (name) => writing("file", String(name))),
      createFolder: call("files.createFolder", (name, options = {}) => {
        const to = options.to ?? "folder";
        if (to !== "folder" && to !== "zip") throw new Error('files.createFolder: to is "folder" or "zip"');
        return to === "folder" && world.closesPicker ? null : writing(to, String(name));
      }),
    },
    net: {
      fetch: call("net.fetch", (url, init) => {
        const host = new URL(url).hostname;
        if (!url.startsWith("https://") || !(manifest.network ?? []).some((n) => (n.host ?? n) === host))
          throw new Error(`net.fetch: ${host} isn't in mod.json's network list.`);
        if (!world.fetch) throw new Error("net.fetch: this test gave the world no fetch handler.");
        return world.fetch(url, init);
      }),
      socket: () => {
        throw new Error("net.socket isn't in the test kit.");
      },
    },
    mods: {
      provide: (name, fn) => {
        world.provided[name] = fn;
      },
      call: call("mods.call", () => {
        throw new Error("mods.call isn't in the test kit: test the other mod on its own.");
      }),
    },
    commands: {
      run: call("commands.run", (name) => {
        world.commands.push(name);
      }),
    },
    ui: {
      note: call("ui.note", (text, o = {}) => {
        world.notes.push(String(text));
        for (const b of (o.buttons ?? []).slice(0, 3)) world.noteButtons.push({ note: String(text), ...b });
      }),
      confirm: async (o = {}) => {
        world.notes.push(`(asked) ${o.title ?? "Are you sure?"}`);
        return world.confirmAnswer;
      },
      addMenuItem: call("ui.addMenuItem", (o) => {
        if (typeof o?.onClick !== "function") throw new Error("a menu item needs an onClick");
        if (Object.keys(world.menu).length >= 5 && !world.menu[o.id]) throw new Error("at most 5 menu items per mod");
        world.menu[o.id] = o;
      }),
      removeMenuItem: call("ui.removeMenuItem", (id) => {
        delete world.menu[id];
      }),
      addToolbarButton: call("ui.addToolbarButton", (o) => {
        if (typeof o?.onClick !== "function") throw new Error("a toolbar button needs an onClick");
        if (Object.keys(world.toolbar).length >= 2 && !world.toolbar[o.id])
          throw new Error("at most 2 toolbar buttons per mod");
        world.toolbar[o.id] = o;
      }),
      removeToolbarButton: call("ui.removeToolbarButton", (id) => {
        delete world.toolbar[id];
      }),
      addPopupButton: call("ui.addPopupButton", (o) => {
        if (typeof o?.onClick !== "function" || !o.id || !o.label)
          throw new Error("a popup button needs an id, a label and an onClick");
        const background = (manifest.network ?? []).filter((n) => n.background).map((n) => n.host);
        for (const h of [o.host, ...(o.items ?? []).map((i) => i.host)])
          if (h && !background.includes(h))
            throw new Error(`${h}: only a host marked "background" in mod.json's network`);
        if (Object.keys(world.popup).length >= 2 && !world.popup[o.id])
          throw new Error("at most 2 popup buttons per mod");
        world.popup[o.id] = o;
      }),
      removePopupButton: call("ui.removePopupButton", (id) => {
        delete world.popup[id];
      }),
      card: call("ui.card", (spec) => {
        const entry = card(spec, "card");
        world.cards.push(entry);
        return {
          update: async (changes) => {
            if (world.cards.includes(entry)) Object.assign(entry, card({ ...entry.raw, ...changes }, "card"));
          },
          close: async () => {
            world.cards = world.cards.filter((c) => c !== entry);
          },
        };
      }),
      panel: call("ui.panel", (spec) => {
        world.panel = card(spec, "panel");
        return {
          update: async (changes) => {
            if (!world.panel) return;
            const raw = { ...world.panel.raw, ...changes };
            world.panel = card(raw, "panel");
          },
          close: async () => {
            world.panel = null;
          },
        };
      }),
      window: call("ui.window", (spec) => {
        world.window = card(spec, "window");
        return {
          update: async (changes) => {
            if (!world.window) return;
            world.window = card({ ...world.window.raw, ...changes }, "window");
          },
          close: async () => {
            world.window = null;
          },
        };
      }),
      pills: call("ui.pills", () => {}),
      copy: call("ui.copy", (data) => {
        world.clipboard = Array.isArray(data) ? data.map((r) => r.join("\t")).join("\n") : String(data);
      }),
    },
    settings: {
      get: call("settings.get", (id) => settingValues[id] ?? null),
      open: call("settings.open", () => {
        world.settingsOpened++;
      }),
    },
    storage: {
      get: call("storage.get", (key) => world.storage[key]),
      set: call("storage.set", (key, value) => {
        world.storage[key] = clone(value);
        if (storageSize() > STORAGE_MAX) throw new Error("Storage is full (100 KB).");
      }),
      doc: {
        get: call("storage.doc.get", (key) => world.docStorage[world.document.id]?.[key] ?? null),
        set: call("storage.doc.set", (key, value) => {
          world.docStorage[world.document.id] ??= {};
          world.docStorage[world.document.id][key] = clone(value);
          if (storageSize() > STORAGE_MAX) throw new Error("Storage is full (100 KB).");
        }),
      },
    },
    on(event, fn) {
      if (!handlers[event]) throw new Error(`No event "${event}".`);
      const need = { selection: "selection", change: "read" }[event];
      if (need && !(manifest.permissions ?? []).includes(need))
        throw new Error(`on("${event}") needs the "${need}" permission in mod.json.`);
      handlers[event].push(fn);
    },
    edit(fn) {
      if (!clicks.getStore()) return refuse("edit() only works from the person's click.");
      return fn();
    },
    later() {
      if (!clicks.getStore()) return refuse("later() only works from the person's click.");
      if (laters.size >= LATER_LIMITS.held) return refuse("later(): this mod already holds 5 follow-ups.");
      const l = { until: Date.now() + LATER_LIMITS.ms, voided: false, used: false };
      laters.add(l);
      return Promise.resolve({
        edit: async (fn) => {
          if (l.used) return refuse("This follow-up was already used.");
          if (l.voided) return refuse("You edited the document since, so this follow-up was dropped.");
          if (Date.now() > l.until) return refuse("This follow-up ran out (15 minutes).");
          l.used = true;
          laters.delete(l);
          const out = await asClick(fn);
          await settle();
          return out;
        },
        cancel: async () => {
          l.used = true;
          laters.delete(l);
        },
      });
    },
    // (workers run here in the same thread: the function still gets only its input, as a copy)
    compute: {
      threads: 3,
      run: async (fn, input, options = {}) => {
        if (typeof fn !== "function") throw new Error("compute.run needs a function.");
        if (options.signal?.aborted) throw new Error("stopped");
        const ctx = { post: (m) => options.onMessage?.(clone(m)) };
        const out = await new Function(`return (${fn.toString()})`)()(clone(input), ctx);
        if (options.signal?.aborted) throw new Error("stopped");
        return clone(out);
      },
      worker: (fn) => {
        if (typeof fn !== "function") throw new Error("compute.worker needs a function.");
        let ended = false;
        // (each side: what it's sent goes to its `onmessage` and its "message" listeners, a moment later, as a copy)
        const side = () => {
          const heard = new Set();
          const me = { onmessage: null };
          me.addEventListener = (type, f) => void (type === "message" && heard.add(f));
          me.removeEventListener = (_type, f) => void heard.delete(f);
          me.get = async (data) => {
            for (const f of [me.onmessage, ...heard]) if (!ended) await f?.({ data });
          };
          return me;
        };
        const page = Object.assign(side(), { onerror: null });
        const inside = side();
        const failed = (e) => page.onerror?.({ message: e?.message ?? String(e), preventDefault() {} });
        const send = (to, data, options) => {
          const copy = structuredClone(data, Array.isArray(options) ? { transfer: options } : options);
          setTimeout(() => ended || to.get(copy).catch(to === inside ? failed : (e) => world.notes.push(String(e))), 0);
        };
        inside.postMessage = (data, options) => send(page, data, options);
        inside.close = () => {
          ended = true;
        };
        page.postMessage = (data, options) => send(inside, data, options);
        page.terminate = inside.close;
        // (its source only, as in the browser: it sees nothing of the mod round it)
        new Function("self", "postMessage", `(${fn.toString()})()`)(inside, inside.postMessage);
        return page;
      },
    },
    track(event) {
      if (typeof event !== "string" || !/^[a-z0-9-]{1,40}$/.test(event))
        throw new Error(`track: "${event}" isn't an event name ([a-z0-9-]).`);
      if (!(event in world.tracked) && Object.keys(world.tracked).length >= 20)
        throw new Error("track: at most 20 event names.");
      world.tracked[event] = (world.tracked[event] ?? 0) + 1;
    },
  };
  world.api = api;

  // ── what the person does ──

  /** Selects entities and parts by handle; tells the mod (`on("selection")`). */
  world.select = async (handles) => {
    world.selection = handles.slice();
    const items = world.selection.map(itemOf);
    for (const fn of handlers.selection) await fn(clone(items));
    await settle();
  };
  /** Presses the mod's popup button, or an item of its list. */
  world.pressPopup = async (id, item = null) => {
    const b = world.popup[id];
    if (!b) throw new Error(`No popup button "${id}".`);
    const here = (w) => !w || w === "any" || w === world.tab;
    const items = (b.items ?? []).filter((i) => here(i.where));
    if (!here(b.where) || (b.items?.length ? !items.some((i) => i.id === item) : item !== null))
      throw new Error(`The popup doesn't show ${item ? `"${item}"` : "it"} here.`);
    await asClick(() => b.onClick(item));
    await settle();
  };
  /** Presses a button of a `tree` row on an open card, the panel or the window. */
  world.pressRow = async (title, rowId, buttonId) => {
    const row = (openOne(title)?.raw.tree ?? []).find((r) => r.id === rowId);
    const button = (row?.buttons ?? []).find((b) => b.id === buttonId);
    if (!button) throw new Error(`No button "${buttonId}" on a row "${rowId}".`);
    if (button.disabled) throw new Error(`The button "${buttonId}" is off.`);
    await asClick(() => button.onClick?.({}));
    await settle();
  };
  /** The mod's lines that show for the current selection (`match`, then `when`). */
  world.visibleLines = async () => {
    const items = world.selection.map(itemOf);
    const out = [];
    for (const l of world.lines) {
      if (!matches(l.match, items, { league: world.league, tab: world.tab })) continue;
      if (l.when && !(await l.when(clone(items)))) continue;
      out.push(l);
    }
    return out;
  };
  /** Picks a line (Enter or a click), with what its pills are set to. */
  world.clickLine = async (id, pills = {}) => {
    const line = (await world.visibleLines()).find((l) => l.id === id);
    if (!line) throw new Error(`The line "${id}" isn't showing for this selection.`);
    const values = {};
    for (const p of line.pills ?? []) values[p.id] = pills[p.id] ?? p.default ?? p.options[0]?.id;
    await asClick(() => line.run(world.selection.map(itemOf), values));
    await settle();
  };
  const fieldValues = (spec, values) => {
    const out = {};
    // (a read-only field's value isn't sent back: the mod has it)
    for (const f of (spec.fields ?? []).filter((x) => !x.readOnly))
      out[f.id] = values[f.id] ?? f.value ?? (f.type === "switch" ? false : "");
    return out;
  };
  const openOne = (title) =>
    title === "panel"
      ? world.panel
      : title === "window"
        ? world.window
        : [...world.cards].reverse().find((c) => c.raw.title === title);
  /**
   * Presses a button (or a title-bar button, or one beside a field) on the open card with this title (the newest when several), or on the panel
   * (`"panel"`) or window (`"window"`). An off button (`disabled`) can't be pressed.
   */
  world.press = async (title, buttonId, values = {}) => {
    const entry = openOne(title);
    if (!entry) throw new Error(`No open ${title === "panel" || title === "window" ? title : `card "${title}"`}.`);
    const beside = (entry.raw.fields ?? []).flatMap((f) => f.button ?? []);
    const button = [...(entry.raw.buttons ?? []), ...(entry.raw.titleButtons ?? []), ...beside].find((b) => b.id === buttonId);
    if (!button) throw new Error(`No button "${buttonId}".`);
    if (button.disabled) throw new Error(`The button "${buttonId}" is off.`);
    await asClick(() => button.onClick?.(fieldValues(entry.raw, values)));
    await settle();
  };
  /**
   * Presses plain Enter or Escape in an open card, the panel (`"panel"`) or the window (`"window"`): the button with that `key`,
   * unless it's off. With no such button, Escape closes a window and nothing else happens.
   */
  world.pressEnter = (title, values) => pressPlain(title, "Enter", values);
  world.pressEscape = (title, values) => pressPlain(title, "Escape", values);
  const pressPlain = async (title, key, values) => {
    const entry = openOne(title);
    if (!entry) throw new Error(`No open ${title === "panel" || title === "window" ? title : `card "${title}"`}.`);
    const button = (entry.raw.buttons ?? []).find((b) => b.key === key && !b.disabled);
    if (button) await world.press(title, button.id, values);
    else if (key === "Escape" && entry === world.window) await world.close(title);
  };
  /** The person closes a card, the panel or the window (its × or Esc): it goes, and `onClose` runs (no click). */
  world.close = async (title) => {
    const entry = openOne(title);
    if (!entry) throw new Error(`No open ${title === "panel" || title === "window" ? title : `card "${title}"`}.`);
    if (entry === world.panel) world.panel = null;
    else if (entry === world.window) world.window = null;
    else world.cards = world.cards.filter((c) => c !== entry);
    await entry.raw.onClose?.();
    await settle();
  };
  /** The person changes a card's fields (`onChange`, no click). */
  world.type = async (title, values) => {
    const entry = openOne(title);
    if (!entry) throw new Error(`No open card "${title}".`);
    await entry.raw.onChange?.(fieldValues(entry.raw, values));
    await settle();
  };
  /** Presses a key from mod.json's `keys` (its id): one click for every key listener. */
  world.pressKey = async (id) => {
    if (!(manifest.keys ?? []).some((k) => k.id === id)) throw new Error(`mod.json has no key "${id}".`);
    await asClick(async () => {
      for (const fn of handlers.key) await fn(id);
    });
    await settle();
  };
  /** The person edits the document themselves: every click still open stops making changes. */
  world.personEdits = () => {
    for (const c of open) c.closed = true;
    for (const l of laters) if (!l.used) l.voided = true;
  };
  /** The person clicks a shape (its `id`), or draws a box round some (a list of ids), in a drawing on a card's title, the panel (`"panel"`) or the window (`"window"`). */
  world.pick = async (title, id) => {
    const entry =
      title === "panel"
        ? world.panel
        : title === "window"
          ? world.window
          : [...world.cards].reverse().find((c) => c.raw.title === title);
    const { onPick, onPickBox } = entry?.raw.drawing ?? {};
    if (!(Array.isArray(id) ? onPickBox : onPick)) throw new Error(`Nothing to pick on ${title}.`);
    await asClick(() => (Array.isArray(id) ? onPickBox(id.map(String)) : onPick(String(id))));
    await settle();
  };
  /** The person picks the menu item `id` on Onshape's right-click menu (with what's selected). */
  world.rightClick = async (id) => {
    const it = world.menu[id];
    if (!it) throw new Error(`No menu item ${id}.`);
    await asClick(() => it.onClick(world.selection.map(itemOf)));
    await settle();
  };
  /** Runs `fn` as the person's click (for testing a function a line or button would call). */
  world.clickWith = async (fn) => {
    const out = await asClick(fn);
    await settle();
    return out;
  };
  /** The person presses the mod's toolbar button `id`. */
  world.pressToolbar = async (id) => {
    const b = world.toolbar[id];
    if (!b) throw new Error(`No toolbar button ${id}.`);
    await asClick(() => b.onClick(world.selection.map(itemOf)));
    await settle();
  };
  /** The person presses a note's button by its label (the newest note that has it). */
  world.pressNote = async (label) => {
    const b = [...world.noteButtons].reverse().find((x) => x.label === label);
    if (!b) throw new Error(`No note button "${label}".`);
    await asClick(() => b.onClick());
    await settle();
  };
  /** The person answers a `selection.ask`: selects these handles, or presses Cancel (null). */
  world.answerAsk = async (handles) => {
    const a = world.asking;
    if (!a) throw new Error("Nothing is asking for a selection.");
    if (handles === null) {
      world.asking = null;
      a.resolve(null);
    } else {
      world.selection = [...handles];
      const fits = world.selection.map(itemOf).filter((x) => x && a.fit(x));
      if (fits.length >= a.count) {
        world.asking = null;
        a.resolve(clone(fits.slice(0, a.count)));
      }
    }
    await settle();
  };
  /** The person changes the mod's settings. */
  world.setSettings = async (values) => {
    Object.assign(settingValues, values);
    for (const fn of handlers.settings) await fn({ ...settingValues });
    await settle();
  };
  /** Something changed in the document (`on("change")`, no click). */
  world.change = async (changes = {}) => {
    const full = {
      inserted: [],
      removed: [],
      renamed: [],
      mates: { added: [], removed: [], changed: [] },
      features: { added: [], changed: [], removed: [] },
      byMod: null,
      ...changes,
    };
    for (const fn of handlers.change) await fn(clone(full));
    await settle();
  };
  /** The person presses OK in a part of a job in CAM Studio: `{ kind, name, settings, picked }`. */
  world.camSaves = async (step) => {
    if (world.camWatched) for (const fn of handlers["cam-saved"]) await fn(clone(step));
    await settle();
  };
  /** The person picks these parts (their handles) in CAM Studio's 3D view, in place of what was picked. */
  world.camPicks = async (handles) => {
    world.camPicked = handles;
    if (world.camPicking) for (const fn of handlers["cam-picked"]) await fn(clone(camPickedNow()));
    await settle();
  };
  /** The person goes to another tab. */
  world.goTo = async (tab) => {
    world.tab = tab;
    // (as FRCShaper does on a change of tab: the mod's highlights and labels go)
    world.highlights = [];
    world.labels = [];
    const ctx = await api.context();
    for (const fn of handlers.tab) await fn(ctx);
    await settle();
  };
  world.settle = settle;
  return world;
}

/** Reads a mod's folder (mod.json and main.js), makes a world for it and runs main.js in it. */
export async function loadMod(folder, opts = {}) {
  const dir = folder instanceof URL ? fileURLToPath(folder) : folder;
  const manifest = JSON.parse(readFileSync(`${dir}/mod.json`, "utf8"));
  const code = readFileSync(`${dir}/main.js`, "utf8");
  const world = createWorld(manifest, opts);
  // (parts.json beside it: `ours.addParts`' parts and meshes)
  if (existsSync(`${dir}/parts.json`)) world.partsFile = JSON.parse(readFileSync(`${dir}/parts.json`, "utf8"));
  // main.js is a plain script with one global, `frcshaper`, as in Onshape
  new Function("frcshaper", code)(world.api);
  await settle();
  return world;
}
