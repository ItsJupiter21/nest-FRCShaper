# Nest

Lay out plates on as few sheets as possible, right in your Part Studio.

1. Click a flat plate.
2. Choose the sheet and the spacing, and press Enter.
3. Wait for a layout you like.
4. Press Enter to apply it.

## How it works

- Nest in a Part Studio of its own: derive your plates into it, since laying them out moves them.
- Click one flat plate and Nest takes every part of that thickness (or pick only the ones you want). Or insert [Sheet layout](https://cad.onshape.com/documents/c45956bd159c37926df1355b/w/b8cd47e74af2b458c63496aa/e/8a49a6a50e89a4b2bb7633dc) yourself and press Shift+M.
- After a click, pick a sheet size (one you saved, or Custom… for the usual ones) and the spacing, and press Enter: Sheet layout goes in, and the Nest window opens and starts packing.
- The window shows the layout as it gets better, fitting small parts inside big parts' holes, and how much of the last sheet is free. It stops after a minute with nothing better, or when you press Stop; Lay out again starts over.
- Press Enter (or Apply) to move the parts onto their sheets in your Part Studio. Esc closes the window.
- Common-line cutting (off by default, in the settings or per sheet): straight edges of two parts are cut once. Set the kerf to your tool's cut.
- Clamps, screws or a side you can't cut on: make your own sheet with its no-go zones (▭ in the title bar). It is then a choice by its name, and a file you can share from Nest's settings. Give several sheets the same Set name to have them in one file. A nest-bench job's file works too: its sheet, margins and zones are kept, not its parts.
- Download DXF saves every sheet to cut from, for a laser or CAM.

## Tips

- To encourage good habits, Nest comes up only in Part Studios with fewer than 10 features and no Origin Cube: Nest's settings change that. Shift+M opens it again later.
- Edit the [Sheet layout](https://cad.onshape.com/documents/c45956bd159c37926df1355b/w/b8cd47e74af2b458c63496aa/e/8a49a6a50e89a4b2bb7633dc) feature to change the sheet and the spacing, leave parts out, or give a part copies, a top face or a grain direction.

MIT. It packs with [nest-pack](https://github.com/ItsJupiter21/nest-pack). Other people's code in it: [THIRD-PARTY.md](https://github.com/ItsJupiter21/nest-FRCShaper/blob/main/THIRD-PARTY.md).
