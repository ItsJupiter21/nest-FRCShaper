# Gaps in the docs

What building Nest needed that FRCShaper's Develop pages, `frcshaper.d.ts` and the examples (read on 2026-12-23) don't say, and
what Nest assumes. None of these is worked around with anything undocumented.

## Can't be done with the API

| What | Looked in | What Nest does |
| --- | --- | --- |
| A feature's warning or error text. `ps.update`, `ps.status` and `ps.features` give only `"warning"` or `"error"`. | Part Studio; reference: ps | "Applied, with a warning: Sheet layout shows it in the feature list." |
| Which key the person has set. They can change a mod's key, and the mod only gets its `id`. | Keys and commands; The manifest | Messages name the default from `mod.json`. |

## Not said

| What | Looked in | What Nest assumes |
| --- | --- | --- |
| The errors' wording when a dialog or sketch is open, or FRCShaper is busy. There is no code to tell them by. | Clicks and undo; When something doesn't work | "dialog" or "sketch", and "busy", in the message. Otherwise it shows the message as it is. |
| How a document's refusal of a FeatureScript version reads from `ps.featureScript`. "Feature has invalid type" is quoted once. | Part Studio: FeatureScripts | "invalid type" or "didn't take that version" in the message: only then is the next reference tried, so a late failure can't insert twice. |
| The type of FRCShaper's own Origin Cube in `ps.features()`. | Part Studio; reference: ps, ours | "Origin Cube" in its type or its name. |
| Whether waiting for a `compute` worker's answer keeps a click a click. Code after a timer isn't part of it; for a worker's message nothing is said. | Clicks and undo; Heavy work; When something doesn't work | It does, within the 30 seconds: Download DXF waits for the check worker, then calls `files.save`. |
| How much `ui.copy` and `files.save` take. | reference: ui, files | A 1 MB export and a 4 MB DXF. |
| How big one window update may be in all, and what FRCShaper does with one that is too big. The parts' limits are given. | Cards, panels and notes; reference: ui | Text, drawing and sections go as updates of their own, each well under its limit; one that is refused is logged and left out. |
| How often a window may be updated. "At most 20 updates a second" for a panel is only a comment in an example. | Files and the network | Four a second, and one more when a layout comes in. |
| What `update` does on a window that is closed. | Cards, panels and notes | It may throw or do nothing: only `onClose` means closed. |
| Whether every refused update leaves a note, as every refused call does. | How a mod runs: When a call fails | It does, so a refused update is tried again after 2 s, then 4 s, up to 30 s. |
| When a worker's place among the 16 is free again. | Heavy work | As soon as `terminate()` is called. |
| What `compute.worker` does past 16: throws, or a worker that fails. | Heavy work; reference: compute | Either; Nest stays at 16: 15 to pack, 1 to check. |
| Whether `on("selection")` comes before a line's `when` is asked. | Prompt lines; reference: on() | Either: whichever comes first works the line out. |
| How many choices a pill and a `pick` field show, and how long an option's id may be. | Prompt lines; Cards, panels and notes | 30 for a pill, 50 for a field, ids of 40 characters (seen in FRCShaper's own code, 1.4.0): at most 20 saved sheets (those in sets counted), names of at most 34. |
| What event says the person changed their units. | reference: on(), context() | None: read again at each selection, tab and opening. |

## The test kit

- It doesn't check the limits: 16 workers and a window's sizes. `test/nest-world.js` does.
- `compute.worker` runs in the test's own thread, so it can't show that a page stays free. `test/web-worker.js` uses real threads.
- `loadMod` reads `mod.json` without checking it against the manifest page. `test/manifest.test.js` checks what Nest uses.
