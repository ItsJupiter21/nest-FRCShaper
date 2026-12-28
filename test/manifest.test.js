// mod.json against every rule in the docs' manifest page (frcshaper.org/develop/manifest): the test kit doesn't check them,
// and FRCShaper loads nothing when one is broken.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, statSync } from "node:fs";

const m = JSON.parse(readFileSync(new URL("../mod.json", import.meta.url), "utf8"));
const PERMISSIONS = new Set(["selection", "prompts", "insert", "mate", "rename", "hide", "folders", "change", "properties", "appearance", "read", "variables", "versions", "commands", "clipboard", "links", "storage", "addParts", "partStudio", "partStudioEdit", "download", "exportData", "network", "tabs", "menus"]);

test("the manifest's fields", () => {
  const part = /^[a-z0-9][a-z0-9-]{1,31}$/;
  assert.match(m.id, part, "id is a short name");
  assert.ok(m.name.length <= 60);
  assert.match(m.version, /^\d+\.\d+\.\d+$/);
  assert.equal(m.apiVersion, 1);
  assert.ok(!m.description || m.description.length <= 300);
  for (const l of m.league ?? []) assert.ok(["frc", "ftc"].includes(l));
  for (const w of m.where ?? []) assert.ok(["assembly", "partStudio"].includes(w));
  for (const p of m.permissions ?? []) assert.ok(PERMISSIONS.has(p), `permission ${p}`);
});

test("settings", () => {
  assert.ok(m.settings.length <= 40);
  for (const s of m.settings) {
    assert.match(s.id, /^[A-Za-z][A-Za-z0-9_-]*$/);
    assert.ok(s.label.length <= 80, `label of ${s.id} is ${s.label.length} characters (at most 80)`);
    // (FRCShaper drops a longer one without a word)
    assert.ok(!s.note || s.note.length <= 300, `note of ${s.id} is ${s.note?.length} characters (at most 300)`);
    assert.ok(["switch", "text", "number", "pick", "secret", "list", "saved"].includes(s.type));
    if (s.type === "pick") assert.ok(s.options.some((o) => o.id === s.default), `${s.id}'s default is an option`);
    if (s.type === "text") assert.ok((s.max ?? 200) <= 2000);
    if (s.type === "number" && s.unit) assert.ok(["mm", "in", "deg"].includes(s.unit));
    if (s.type === "list") {
      assert.ok((s.max ?? 20) >= 1 && (s.max ?? 20) <= 50);
      assert.ok(s.fields.length <= 8);
      for (const f of s.fields) assert.ok(["text", "number", "switch"].includes(f.type));
    }
  }
});

test("keys: at most 10, each with a modifier", () => {
  assert.ok(m.keys.length <= 10);
  for (const k of m.keys) assert.match(k.default, /(^|\+)(Shift|Alt|Ctrl|Meta)\+/);
});

test("what is Nest's: its id, name and version; the setting ids, which people's saved choices are kept by", () => {
  assert.deepEqual([m.id, m.name, m.version], ["nest", "Nest", "0.2.13"]);
  const ids = ["line", "sheet", "ownSheet", "sheets", "margin", "partsInHoles", "commonLine", "kerf", "featureLimit", "noOriginCube", "linkedRef"];
  assert.deepEqual(m.settings.map((s) => s.id).sort(), ids.sort());
});

test("the key is named the same wherever it is written", () => {
  const key = m.keys.find((k) => k.id === "nest").default;
  assert.equal(key, "Shift+M");
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const named = [readme, m.description, ...m.settings.map((s) => s.label)].join(" ").match(/(?:(?:Alt|Shift|Ctrl|Meta)\+)+\w/g);
  for (const k of named) assert.equal(k, key);
  assert.ok(!readFileSync(new URL("../src/main.js", import.meta.url), "utf8").includes(key), "main.js takes it from mod.json");
});

test("main.js is within the 4 MB a mod's code and icon may be, and readable", () => {
  const url = new URL("../main.js", import.meta.url);
  assert.ok(statSync(url).size < 4 * 1024 * 1024);
  const code = readFileSync(url, "utf8");
  assert.ok(!code.includes("/home/"));
  // the gallery refuses code that looks minified (build.mjs's lineLimit)
  assert.equal(code.split("\n").filter((l) => l.length > 500).length, 0, "lines over 500 characters");
});

test("package.json and its lockfile have the mod's version", () => {
  const read = (name) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), "utf8"));
  const lock = read("package-lock.json");
  for (const p of [read("package.json"), lock, lock.packages[""]]) assert.deepEqual([p.name, p.version], ["nest-frcshaper", m.version]);
});
