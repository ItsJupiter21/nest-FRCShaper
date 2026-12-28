// The check worker: everything about a layout that would hold up Onshape's page on a big job (nest-pack's checkLayout,
// lastSheetUse and toDxf, and the drawing). One per open window, started with frcshaper.compute.worker (checker.js talks to it).
//
//   { type: "job", data }              the parsed export the next messages are about
//   { type: "check", layout, sheets }  → { type: "checked", problems } or, when it passed, also { placed, missing, use, common, drawing }
//   { type: "dxf", id, layout }        → { type: "dxf", id, text }
// One that throws answers with { error } in place of the rest.
import { checkLayout, commonLines, lastSheetUse, toDxf } from "nest-pack";
import { drawingOf } from "./drawing.js";

let data = null;

function check({ layout, sheets }) {
  const { problems, placed, missing } = checkLayout(data, layout);
  if (problems.length) return { problems };
  const shared = data.settings.commonLine === true ? commonLines(data, layout, placed) : null;
  const common = shared && { saved: shared.saved, total: shared.total };
  return { problems, placed: placed.length, missing, use: lastSheetUse(data, placed), common, drawing: drawingOf(data, placed, sheets, { shared: shared?.sheets }) };
}

self.onmessage = ({ data: m }) => {
  if (m.type === "job") {
    data = m.data;
    return;
  }
  const answer = m.type === "dxf" ? { type: "dxf", id: m.id } : { type: "checked" };
  try {
    Object.assign(answer, m.type === "dxf" ? { text: toDxf(data, m.layout) } : check(m));
  } catch (e) {
    answer.error = String(e?.message ?? e);
  }
  postMessage(answer);
};
