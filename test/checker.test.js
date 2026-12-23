// The page's side of the check worker (src/checker.js) with a stand-in worker: which layouts are checked, and what is answered.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createChecker } from "../src/checker.js";

/** A checker whose workers keep what they were sent; `answer(data)` is the newest worker's answer. */
function setup({ start } = {}) {
  const workers = [];
  const log = [];
  const checker = createChecker({
    start: start ?? (() => {
      const w = { got: [], ended: false, postMessage: (m) => w.got.push(m), terminate: () => (w.ended = true) };
      workers.push(w);
      return w;
    }),
    log: (...a) => log.push(a.join(" ")),
  });
  const last = () => workers.at(-1);
  return { checker, workers, log, last, answer: (data) => last().onmessage({ data }), got: (type) => last().got.filter((m) => m.type === type) };
}
const best = (n) => ({ layout: { n }, sheets: 1 });
const passed = { type: "checked", problems: [] };

test("layouts that come in while one is checked: only the newest is checked after it", () => {
  const { checker, got, answer } = setup();
  const seen = [];
  checker.begin({ job: 1 }, (b) => seen.push([b.layout.n, checker.checking]));
  for (const n of [1, 2, 3, 4]) checker.check(best(n));
  assert.deepEqual(got("check").map((m) => m.layout.n), [1]);
  answer(passed);
  assert.deepEqual(got("check").map((m) => m.layout.n), [1, 4]);
  answer(passed);
  assert.deepEqual(seen, [[1, true], [4, false]]);
  assert.equal(got("job").length, 1); // the parts go once
});

test("an earlier run's layouts are not answered, and the new run's parts are sent before its layouts", () => {
  const { checker, last, answer } = setup();
  const seen = [];
  checker.begin("A", (b) => seen.push(["A", b.layout.n]));
  checker.check(best(1));
  checker.check(best(2));
  checker.begin("B", (b) => seen.push(["B", b.layout.n]));
  assert.equal(checker.checking, false);
  checker.check(best(3));
  answer(passed); // of A's 1
  answer(passed); // of B's 3
  assert.deepEqual(seen, [["B", 3]]);
  assert.deepEqual(last().got.map((m) => m.data ?? m.layout.n), ["A", 1, "B", 3]);
});

test("a DXF is answered whatever layouts come in, and its error comes back", async () => {
  const { checker, got, answer } = setup();
  checker.begin("A", () => {});
  checker.check(best(1));
  const dxf = checker.dxf({ n: 1 });
  const bad = checker.dxf({ n: 9 });
  checker.check(best(2));
  checker.check(best(3));
  answer(passed);
  const [a, b] = got("dxf");
  answer({ type: "dxf", id: b.id, error: "it breaks a rule" });
  answer({ type: "dxf", id: a.id, text: "DXF" });
  assert.equal(await dxf, "DXF");
  await assert.rejects(bad, /it breaks a rule/);
});

test("closing ends the worker, and a DXF still asked for fails; a new run starts another worker", async () => {
  const { checker, workers, answer } = setup();
  const seen = [];
  checker.begin("A", () => seen.push("A"));
  checker.check(best(1));
  const dxf = checker.dxf({ n: 1 });
  checker.close();
  assert.ok(workers[0].ended);
  assert.equal(checker.checking, false);
  await assert.rejects(dxf, /closed/);
  checker.check(best(2)); // a late one
  assert.equal(workers.length, 1);
  workers[0].onmessage({ data: passed });
  checker.begin("B", () => seen.push("B"));
  checker.check(best(3));
  assert.equal(workers.length, 2);
  answer(passed);
  assert.deepEqual(seen, ["B"]);
});

test("a worker that breaks: its layout is answered with why, and the next one gets a new worker", async () => {
  const { checker, workers, answer, log } = setup();
  const seen = [];
  checker.begin("A", (b, a) => seen.push([b.layout.n, a.error ?? "passed"]));
  checker.check(best(1));
  checker.check(best(2));
  const dxf = checker.dxf({ n: 1 });
  workers[0].onerror({ message: "out of memory" });
  await assert.rejects(dxf, /out of memory/);
  assert.equal(workers.length, 2);
  assert.ok(workers[0].ended);
  assert.deepEqual(workers[1].got.map((m) => m.type), ["job", "check"]);
  answer(passed);
  assert.deepEqual(seen, [[1, "out of memory"], [2, "passed"]]);
  assert.equal(log.length, 1);
});

test("a worker that can't start: every layout is answered with why", () => {
  const { checker } = setup({ start: () => { throw new Error("at most 16 workers"); } });
  const seen = [];
  checker.begin("A", (b, a) => seen.push([b.layout.n, a.error]));
  checker.check(best(1));
  checker.check(best(2));
  assert.deepEqual(seen, [[1, "at most 16 workers"], [2, "at most 16 workers"]]);
  assert.equal(checker.checking, false);
});
