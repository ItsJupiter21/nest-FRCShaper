// The page's side of the check worker (check-worker.js): layouts go in as the packer finds them, and come back checked, with
// their drawing. One is checked at a time; of those that come in meanwhile only the newest is kept. No frcshaper calls here.

/** `start()`: a new check worker. `log(...)`: for what goes wrong. */
export function createChecker({ start, log }) {
  let worker = null;
  let sent = null; // the job the worker has
  let job = null; // { data, onChecked } of the run now
  let busy = null; // { job, best } being checked
  let waiting = null; // the newest best to check after it
  let closed = false; // nothing is checked while the window is closed
  let nextDxf = 1;
  const dxfs = new Map(); // id → { resolve, reject }

  function post(message) {
    if (!worker) {
      const w = start();
      w.onmessage = (event) => w === worker && answered(event.data);
      w.onerror = (event) => w === worker && broke(event?.message || "the check worker failed");
      worker = w;
      sent = null;
    }
    if (sent !== job.data) worker.postMessage({ type: "job", data: job.data });
    sent = job.data;
    worker.postMessage(message);
  }

  function next() {
    if (busy || !waiting) return;
    busy = { job, best: waiting };
    waiting = null;
    try {
      post({ type: "check", layout: busy.best.layout, sheets: busy.best.sheets });
    } catch (e) {
      broke(String(e?.message ?? e));
    }
  }

  function checked(answer) {
    const done = busy;
    busy = null;
    next();
    if (done && done.job === job) job.onChecked(done.best, answer); // (else: an earlier run's)
  }

  function answered(m) {
    if (m.type === "checked") return checked(m);
    const asked = dxfs.get(m.id);
    dxfs.delete(m.id);
    if (m.error) asked?.reject(new Error(m.error));
    else asked?.resolve(m.text);
  }

  /** The worker can't start or broke: what it had is answered with why, and the next layout gets a new worker. */
  function broke(why) {
    log("Nest: the check worker failed", why);
    end(why);
    if (busy) checked({ error: why });
  }

  function end(why) {
    worker?.terminate();
    worker = null;
    for (const { reject } of dxfs.values()) reject(new Error(why));
    dxfs.clear();
  }

  return {
    /** A new run on `data`: from here on only its layouts are answered, with onChecked(best, answer). */
    begin(data, onChecked) {
      job = { data, onChecked };
      waiting = null;
      closed = false;
    },
    check(best) {
      if (!job || closed) return;
      waiting = best;
      next();
    },
    /** Whether a layout of this run is still to be answered. */
    get checking() {
      return !!waiting || (!!busy && busy.job === job);
    },
    /** The DXF of a layout of this run's parts. Never skipped for a newer layout. */
    dxf(layout) {
      return new Promise((resolve, reject) => {
        const id = nextDxf++;
        dxfs.set(id, { resolve, reject });
        try {
          post({ type: "dxf", id, layout });
        } catch (e) {
          broke(String(e?.message ?? e));
        }
      });
    },
    /**
     * Ends the worker (the window closed). A later begin() and check() start another, and so does dxf(): the layout found before
     * can still be downloaded when the window is opened again.
     */
    close() {
      busy = waiting = null;
      closed = true;
      end("the window was closed");
    },
  };
}
