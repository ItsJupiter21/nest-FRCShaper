// Nest's window, as a thing that keeps being drawn: whoever changes something calls render(), and the window gets what changed.
// The text (with the fields and buttons), the drawing and Debug go as updates of their own, so one that FRCShaper refuses
// doesn't take the others with it. A refused update is not a closed window: only onClose says that. No frcshaper calls here.

/** After a refused text update, the next try (each refusal shows the person a note): this long, doubling to the most. */
const RETRY = 2000;
const RETRY_MOST = 30_000;

/**
 * `ui`: frcshaper.ui. `text(refused)`: the title, body, fields and buttons now; `refused.drawing` and `refused.sections` say
 * that the piece the window should show was refused. `pieces`: { drawing, sections }, each a function giving { key, value }: sent
 * when its key changes. `empty`: what to show in place of a refused piece. `onClosed()`: the person closed the window.
 */
export function createWindow({ ui, text, pieces, empty, onClosed, log }) {
  let open = 0; // which opening of the window this is; 0 while it is closed
  let openings = 0;
  let win = null;
  let sent = {}; // piece → its key in the window
  let refused = {}; // piece → the key that was refused
  let running = null; // the loop that sends updates, while it runs
  let dirty = false;
  let wait = 0; // how long to wait after a refused text
  let retry = null; // its timer

  const why = (e) => String(e?.message ?? e);
  const textNow = () => {
    const isRefused = (name) => refused[name] !== undefined && refused[name] === pieces[name]().key;
    const mine = open;
    return {
      ...text({ drawing: isRefused("drawing"), sections: isRefused("sections") }),
      onClose: () => mine === open && closed(),
    };
  };

  function closed() {
    open = 0;
    win = running = null;
    clearTimeout(retry);
    retry = null;
    onClosed();
  }

  async function sendAll() {
    const mine = open;
    try {
      await win.update(textNow());
    } catch (e) {
      if (mine !== open) return;
      wait = Math.min(RETRY_MOST, wait ? wait * 2 : RETRY);
      log(`Nest: the window's text was refused, trying again in ${wait / 1000} s`, why(e));
      clearTimeout(retry);
      retry = setTimeout(() => {
        retry = null;
        render();
      }, wait);
      return;
    }
    wait = 0;
    for (const name of Object.keys(pieces)) {
      if (mine !== open) return;
      const { key, value } = pieces[name]();
      if (key === sent[name] || key === refused[name]) continue;
      try {
        await win.update({ [name]: value });
        sent[name] = key;
        delete refused[name];
      } catch (e) {
        if (mine !== open) return;
        // (the text went through just now, so it is this piece: not sent again until it is another one)
        log(`Nest: the window's ${name} was refused`, why(e));
        refused[name] = key;
        delete sent[name];
        dirty = true; // the text says so
        await win.update({ [name]: empty[name] }).catch(() => {});
      }
    }
  }

  async function loop() {
    const mine = open;
    try {
      while (dirty && win && mine === open) {
        dirty = false;
        await sendAll();
        if (retry) break;
      }
    } finally {
      if (mine === open) running = null; // (in the same step as the last look at `dirty`, so no render is missed)
    }
  }

  /** Draws what changed. While the window's text is being refused it waits its turn, unless `now` (the person pressed something). */
  function render({ now = false } = {}) {
    if (!open) return Promise.resolve();
    dirty = true;
    if (!win || (retry && !now)) return Promise.resolve();
    clearTimeout(retry);
    retry = null;
    running ??= loop();
    return running;
  }

  return {
    render,
    /** Which opening of the window this is, or 0 while it is closed: another number means it was closed since. */
    get opening() {
      return open;
    },
    /** Opens the window, or draws it again when it is open. false: FRCShaper refused to open it. */
    async open() {
      if (open) {
        await render({ now: true });
        return true;
      }
      const mine = (open = ++openings);
      sent = {};
      refused = {};
      wait = 0;
      let opened;
      try {
        opened = await ui.window(textNow());
      } catch (e) {
        log("Nest: the window couldn't open", why(e));
        if (mine === open) closed();
        return false;
      }
      if (mine !== open) return true; // closed again meanwhile
      win = opened;
      await render();
      return true;
    },
  };
}
