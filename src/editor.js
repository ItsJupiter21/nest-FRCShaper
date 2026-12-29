// The "Saved sheets" panel: makes and changes the person's own sheets and their no-go zones (sheets.js), kept in the mod's storage
// under "sheets", where FRCShaper's own settings page lists, downloads, uploads and removes them (mod.json's `saved` setting).
import * as Sheets from "./sheets.js";

const NEW = "new"; // the Sheet field's choice for one that isn't saved yet (a saved one is "s0", "s1", …)
const FRESH = { set: "", name: "", width: 1000, height: 600, zones: [] };
const ZONES_BOX = "No-go zones";
const ZONES = {
  strip: { kind: "strip", side: "right", depth: 100 },
  rectangle: { kind: "rectangle", x: 0, y: 0, width: 50, height: 50 },
  circle: { kind: "circle", x: 25, y: 25, diameter: 20 },
};

/**
 * `api`: frcshaper. `start()`: the margin, spacing, … a new sheet starts with (sheets.js startOf), and one without them has. `read()`: what storage has under "sheets"; `write(items)` puts it there. `saved()`: a sheet was saved or removed.
 */
export function createEditor({ api, start, read, write, saved }) {
  /** A sheet with all it can have: a new one, or a saved one, which may be without some. */
  const fresh = (sheet) => {
    const all = structuredClone({ ...FRESH, ...start(), ...sheet });
    if (all.commonLine) all.kerf ??= Sheets.KERF_START;
    return all;
  };
  let panel = null;
  let sheets = [];
  let keys = []; // the saved sheets' keys (sheets.js keyOf), in the Sheet field's order
  let broken = [];
  let was = null; // the key of the saved sheet being changed; null for a new one
  let draft = fresh();
  let base = fresh(); // the draft as it was saved (or a new one, as it starts)
  const kept = new Map(); // unsaved changes to the sheets not shown: the saved sheet's key (null: the new one) → { draft, base, zone }
  let zone = -1;
  let said = "";
  let use = null; // what to do with the sheet once it is saved (New… in the line): nest on it
  let naming = false; // ✎ beside the list was pressed: a saved sheet's Name shows, in place of the list
  let saving = false;
  let picked = null; // a drawing for a sheet that has zones already, until Replace or Add: { to: its draft, file }
  let removing = false; // Remove this sheet was pressed once

  const unsaved = () => JSON.stringify(draft) !== JSON.stringify(base);
  /** Puts away what isn't saved of the sheet shown, for when it is chosen again. */
  const putAway = () => (unsaved() ? kept.set(was, { draft, base, zone }) : kept.delete(was));
  function show(key) {
    naming = false;
    picked = null;
    const sheet = sheets[keys.indexOf(key)];
    was = sheet ? key : null;
    const mine = kept.get(was);
    if (mine) {
      ({ draft, base, zone } = mine);
      naming = was !== null && draft.name !== base.name;
    } else {
      draft = fresh(sheet);
      base = structuredClone(draft);
      zone = draft.zones.length ? 0 : -1;
    }
    said = mine ? "Your changes to this one aren't saved yet." : "";
  }

  const mm = (id, label, value, range) => ({ id, type: "number", label, unit: "mm", value, ...range });
  const pick = (id, label, value, choices) => ({ id, type: "pick", label, value, options: Object.entries(choices).map(([k, v]) => ({ id: k, label: v })) });

  /** In a titled box of the panel (FRCShaper 1.5.0; before it, they are just listed). */
  const inBox = (group, items) => items.map((x) => ({ ...x, group }));

  /** Beside a saved sheet's name: its Name shows in place of the list, or the list again with the name as it was. */
  const rename = (label, title) => ({
    id: "rename",
    label,
    title,
    onClick: (v) => {
      take(v);
      if (naming) draft.name = base.name;
      naming = !naming;
      return draw();
    },
  });

  function fields() {
    const out = [
      // (one name at a time: the list for a saved one, its Name for a new one or to rename it)
      ...(naming || (use && was === null) ? [] : [{ ...pick("which", "Configuration", was === null ? NEW : `s${keys.indexOf(was)}`, { ...Object.fromEntries(Sheets.labelsOf(sheets).map((n, i) => [`s${i}`, n])), [NEW]: "New…" }), ...(was === null ? {} : { button: rename("✎", "Rename it") }) }]),
      ...(naming || was === null ? [{ id: "name", type: "text", label: "Name", value: draft.name, ...(naming ? { button: rename("×", "Don't rename it") } : {}) }] : []),
      { id: "set", type: "text", label: "Shared file (optional)", value: draft.set },
      ...inBox("Sheet", [
        mm("width", "Width", draft.width, Sheets.SIDE),
        mm("height", "Height", draft.height, Sheets.SIDE),
        mm("margin", "Margin", draft.margin, Sheets.MARGIN),
        mm("spacing", "Part gap", draft.spacing, Sheets.SPACING),
        { id: "holes", type: "switch", label: "Parts in holes", value: draft.partsInHoles },
        { id: "common", type: "switch", label: "Common-line cutting", value: draft.commonLine },
        ...(draft.commonLine ? [mm("kerf", "Kerf", draft.kerf, Sheets.KERF)] : []),
      ]),
    ];
    const z = draft.zones[zone];
    if (!z) return out;
    const place = { min: -Sheets.ZONE.max, max: Sheets.ZONE.max };
    const own = [
      pick("zone", "No-go zone", `z${zone}`, Object.fromEntries(draft.zones.map((q, i) => [`z${i}`, Sheets.zoneName(q, i)]))),
      pick("kind", "Kind", z.kind, Sheets.KINDS),
    ];
    if (z.kind === "strip") own.push(pick("side", "Side", z.side, Sheets.SIDES), mm("depth", "Depth", z.depth, Sheets.ZONE));
    else {
      own.push(mm("x", "x", z.x, place), mm("y", "y", z.y, place));
      if (z.kind === "circle") own.push(mm("diameter", "Diameter", z.diameter, Sheets.ZONE));
      else own.push(mm("zoneWidth", "Zone width", z.width, Sheets.ZONE), mm("zoneHeight", "Zone height", z.height, Sheets.ZONE));
      own.push({ id: "repeat", type: "switch", label: "Repeat in a row", value: !!z.repeat });
      if (z.repeat)
        own.push(
          { id: "count", type: "number", label: "How many", value: z.repeat.count, ...Sheets.REPEAT },
          mm("stepX", "Step along X", z.repeat.stepX, place),
          mm("stepY", "Step along Y", z.repeat.stepY, place),
        );
    }
    return [...out, ...inBox(ZONES_BOX, own)];
  }

  const body = () =>
    [
      "Measured from the sheet's lower left corner.",
      said,
      ...broken.map((b) => `"${b.name}" can't be used: ${b.problem}`),
    ]
      .filter(Boolean)
      .join("\n");
  const drawing = () => ({
    ...Sheets.sheetDrawing(draft, zone),
    onPick: (id) => {
      const i = Number(id.slice(4));
      if (!draft.zones[i]) return;
      zone = i;
      return draw();
    },
  });
  /** The No-go zones box's buttons. */
  const zoneButtons = () => [
    {
      id: "add",
      group: ZONES_BOX,
      label: "Add a no-go zone",
      disabled: draft.zones.length >= Sheets.MAX_ZONES,
      onClick: (v) => {
        take(v);
        draft.zones.push({ ...ZONES.strip });
        zone = draft.zones.length - 1;
        return draw();
      },
    },
    {
      id: "remove",
      group: ZONES_BOX,
      label: "Remove this zone",
      disabled: zone < 0,
      onClick: (v) => {
        take(v);
        draft.zones.splice(zone, 1);
        zone = Math.min(zone, draft.zones.length - 1);
        return draw();
      },
    },
    { id: "drawing", group: ZONES_BOX, label: "From a drawing…", onClick: (v) => fromDrawing(v) },
  ];
  /** And while a drawing waits: what to do with the zones there are. */
  const drawingButtons = () => [
    { id: "replace", group: ZONES_BOX, label: "Replace the zones", onClick: (v) => useDrawing(v, true) },
    { id: "addto", group: ZONES_BOX, label: "Add to them", onClick: (v) => useDrawing(v, false) },
    {
      id: "dontadd",
      group: ZONES_BOX,
      label: "Cancel",
      onClick: (v) => {
        take(v);
        picked = null;
        said = "";
        return draw();
      },
    },
  ];
  /** The drawing waiting for Replace or Add on the sheet shown. */
  const waiting = () => (picked?.to === draft ? picked : null);
  const buttons = () => [
    { id: "save", label: use ? "Save and nest" : "Save", disabled: saving || !!waiting(), onClick: (v) => save(v) },
    ...(waiting() ? drawingButtons() : zoneButtons()),
    {
      id: "copy",
      label: "Duplicate",
      disabled: was === null,
      onClick: (v) => {
        take(v);
        if (kept.has(null)) {
          said = "Save your new sheet first (New… in the Configuration list).";
          return redraw();
        }
        const copy = structuredClone(draft);
        putAway();
        was = null;
        base = fresh();
        draft = { ...copy, name: `${copy.name} copy` };
        said = "A copy: change it, then Save.";
        return draw();
      },
    },
    {
      id: "drop",
      label: removing ? "Press again to remove it" : "Remove this sheet",
      disabled: was === null || saving,
      onClick: () => {
        if (removing) return drop();
        removing = true;
        return redraw();
      },
    },
  ];
  const titleButtons = [
    { id: "open", label: "⇧", title: "Upload a sheet or a nest-bench job", onClick: (v) => upload(v) },
    { id: "files", label: "⚙", title: "Download or remove saved sheets in Nest's settings", onClick: () => api.settings.open() },
  ];

  const spec = () => ({ title: "Saved sheets", body: body(), drawing: drawing(), fields: fields(), buttons: buttons(), titleButtons, onChange: change, onClose: () => (panel = use = null) });
  /** All of it: other fields, or other values in them. */
  const draw = () => panel?.update(spec());
  /** All but the fields: the person may be typing in one. */
  const redraw = () => panel?.update({ body: body(), drawing: drawing(), buttons: buttons() });

  /** The fields' values into the draft. true: the panel needs other fields. (A number out of its range isn't in `v`: the last good one stays.) */
  function take(v) {
    const put = (o, key, value) => typeof value === typeof o[key] && (o[key] = value);
    removing = false;
    put(draft, "name", v.name);
    put(draft, "set", v.set);
    put(draft, "width", v.width);
    put(draft, "height", v.height);
    put(draft, "margin", v.margin);
    put(draft, "spacing", v.spacing);
    let other = false;
    put(draft, "partsInHoles", v.holes);
    if (typeof v.common === "boolean" && v.common !== draft.commonLine) {
      draft.commonLine = v.common;
      other = true;
    } else if (draft.commonLine) put(draft, "kerf", v.kerf);
    if (!draft.commonLine) delete draft.kerf;
    else draft.kerf ??= Sheets.KERF_START;
    const z = draft.zones[zone];
    // (values of another zone's fields, from before the panel showed this one's, aren't this one's)
    if (z && v.zone === `z${zone}`) {
      if (v.kind !== z.kind && Object.hasOwn(ZONES, v.kind)) {
        draft.zones[zone] = { ...ZONES[v.kind] };
        return true;
      }
      if (z.kind === "strip") {
        if (Object.hasOwn(Sheets.SIDES, v.side) && v.side !== z.side) [z.side, other] = [v.side, true]; // (the zone's name has it)
        put(z, "depth", v.depth);
      } else {
        for (const k of ["x", "y", "diameter"]) put(z, k, v[k]);
        put(z, "width", v.zoneWidth);
        put(z, "height", v.zoneHeight);
        if (typeof v.repeat === "boolean" && v.repeat !== !!z.repeat) {
          if (v.repeat) z.repeat = { count: 2, stepX: 100, stepY: 0 };
          else delete z.repeat;
          other = true;
        } else if (z.repeat) {
          put(z.repeat, "count", v.count);
          put(z.repeat, "stepX", v.stepX);
          put(z.repeat, "stepY", v.stepY);
        }
      }
    }
    return other;
  }

  async function change(v) {
    if (!waiting()) said = "";
    const shown = was === null ? NEW : `s${keys.indexOf(was)}`;
    if (typeof v.which === "string" && v.which !== shown) return choose(v.which === NEW ? null : keys[Number(v.which.slice(1))]);
    const other = take(v);
    const next = typeof v.zone === "string" ? Number(v.zone.slice(1)) : zone;
    if (next !== zone && draft.zones[next]) {
      zone = next;
      return draw();
    }
    return other ? draw() : redraw();
  }

  /** Shows a saved sheet (null: a new one). */
  async function choose(key) {
    removing = false;
    putAway();
    await load();
    show(key);
    return draw();
  }

  /** After a load: what is being changed stays; a sheet shown as it was saved is shown as it is now. */
  function refresh() {
    if (was === null) return;
    if (!keys.includes(was)) {
      // (removed on the settings page: what is shown can be saved again, as a new one)
      if (unsaved() && !kept.has(null)) [was, base] = [null, fresh()];
      else show(null);
    } else if (!unsaved()) show(was);
  }

  async function load() {
    ({ sheets, broken } = Sheets.readSheets(await read()));
    keys = sheets.map(Sheets.keyOf);
  }

  async function save(v) {
    if (saving) return;
    let sheet = null;
    take(v);
    // (an empty number, or one out of its range, isn't in `v`: said, not saved as what it was before)
    const missing = fields().filter((f) => f.type === "number" && typeof v[f.id] !== "number");
    if (missing.length) {
      said = `Not saved: ${missing.map((f) => f.label).join(", ")} ${missing.length > 1 ? "are" : "is"} empty or out of range.`;
      return redraw();
    }
    saving = true;
    try {
      const put = Sheets.putSheet(await read(), draft, was);
      if (put.problem) said = put.problem;
      else {
        await write(put.items);
        kept.delete(was);
        was = Sheets.keyOf(put.sheet);
        naming = false;
        draft = fresh(put.sheet);
        base = structuredClone(draft);
        await load();
        said = `Saved. "${draft.name}" is in the choices now.`;
        await saved();
        sheet = put.sheet;
      }
    } catch (e) {
      said = `Couldn't save it: ${String(e?.message ?? e).replace(/^[^:]*?: /, "")}`;
    } finally {
      saving = false;
    }
    if (sheet && use) {
      const then = use, open = panel;
      const done = await then(sheet);
      if (done !== false) {
        use = panel = null;
        return open?.close();
      }
    }
    return draw();
  }

  /** A file the person picks: a saved sheet, a set, or a nest-bench job, of which only the sheet is kept. Saved at once, beside the others. */
  async function upload(v) {
    if (saving) return;
    take(v);
    const file = await api.files.pick({ accept: ".json" });
    if (!file || saving) return;
    saving = true;
    try {
      const read1 = Sheets.sheetsOfFile(file.data, file.name);
      const put = read1.problem ? read1 : Sheets.addSheets(await read(), read1.sheets);
      if (put.problem) said = `"${file.name}" wasn't added. ${put.problem}`;
      else {
        await write(put.items);
        putAway();
        await load();
        show(Sheets.keyOf(put.sheet));
        const more = read1.sheets.length - 1;
        said = `Added "${put.sheet.name}"${more ? ` and ${more} more` : ""}.`;
        await saved();
      }
    } catch (e) {
      said = `Couldn't add it: ${String(e?.message ?? e).replace(/^[^:]*?: /, "")}`;
    } finally {
      saving = false;
    }
    return draw();
  }

  /** No-go zones from a DXF or SVG, for the sheet shown (not saved yet: the person looks first). One with zones already: Replace or Add is asked. */
  async function fromDrawing(v) {
    take(v);
    const to = draft;
    const file = await api.files.pick({ accept: ".dxf,.svg" });
    if (!file || draft !== to || saving) return;
    const { problem } = Sheets.zonesOfDrawing(file.name, file.data, draft);
    picked = { to, file };
    if (problem || !draft.zones.length) return putDrawing(true);
    said = `"${file.name}": replace the no-go zones here, or add to them?`;
    return draw();
  }

  function useDrawing(v, replace) {
    take(v);
    return waiting() ? putDrawing(replace) : draw();
  }

  function putDrawing(replace) {
    const { file } = picked;
    picked = null;
    // (read now: the sheet's size may have been changed since it was picked)
    const { zones, said: text, problem } = Sheets.zonesOfDrawing(file.name, file.data, draft);
    const before = replace ? [] : draft.zones;
    if (problem) said = `"${file.name}" wasn't added. ${problem}`;
    else if (before.length + zones.length > Sheets.MAX_ZONES) said = `"${file.name}" wasn't added. It has ${zones.length} zones, and a sheet can have ${Sheets.MAX_ZONES}.`;
    else {
      zone = before.length;
      draft.zones = [...before, ...zones];
      said = text;
    }
    return draw();
  }

  async function drop() {
    if (saving) return;
    [saving, removing] = [true, false];
    try {
      const { name } = draft;
      await write(Sheets.removeSheet(await read(), was));
      kept.delete(was);
      await load();
      show(keys[0] ?? null);
      said = `Removed "${name}".`;
      await saved();
    } catch (e) {
      said = `Couldn't remove it: ${String(e?.message ?? e).replace(/^[^:]*?: /, "")}`;
    } finally {
      saving = false;
    }
    return draw();
  }

  return {
    /** `use(sheet)`: starts on a new sheet and, once one is saved, does this with it in that click; false from it: nothing went in. */
    async open({ use: then = null } = {}) {
      said = "";
      removing = false;
      use = then;
      await load();
      refresh();
      if (was === null && !unsaved()) base = structuredClone((draft = fresh())); // (the units may have been another's)
      if (use && was !== null) {
        putAway();
        show(null);
      }
      if (panel) return draw();
      if (!use && was === null && !unsaved() && keys.length) show(keys[0]);
      panel = await api.ui.panel(spec());
    },
    /** What would be nested is gone: only saving is left. */
    forget() {
      if (!use) return;
      use = null;
      return redraw();
    },
    /** The saved sheets changed on FRCShaper's settings page. */
    async changed() {
      if (!panel) return;
      await load();
      refresh();
      return draw();
    },
  };
}
