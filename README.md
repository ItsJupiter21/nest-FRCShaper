# Nest

Lay out plates on as few sheets as possible, right in your Part Studio.

1. Click a flat plate.
2. Choose the sheet and the part gap, and press Enter.
3. Wait for a layout you like.
4. Press Enter to apply it.

## How it works

- Nest in a Part Studio of its own: derive your plates into it, since laying them out moves them.
- Click one flat plate and Nest takes every part of that thickness (or pick only the ones you want). Or insert [Sheet layout](https://cad.onshape.com/documents/c45956bd159c37926df1355b/w/b8cd47e74af2b458c63496aa/e/8a49a6a50e89a4b2bb7633dc) yourself and press Shift+M.
- After a click, pick a sheet size and the part gap (the space between parts), and press Enter. With saved sheets you pick one of those instead, or Custom… for a standard size and its part gap. Then the Sheet layout feature goes in, and the Nest window opens and starts packing.
- The window shows the layout as it gets better, fitting small parts inside big parts' holes, and how much of the last sheet is free. It stops after a minute with nothing better, or when you press Stop; Lay out again starts over.
- Press Enter (or Apply) to move the parts onto their sheets in your Part Studio. Esc closes the window.
- Common-line cutting: straight edges of two parts are lined up, so one cut does both. It is off by default: turn it on in Nest's settings or for a saved sheet. Set the kerf (the cut's width) to your router bit's diameter or the width of your laser's cut.
- Clamps, screws, fixtures or a side you can't cut on: make a saved sheet with no-go zones (▭ at the top of the Nest window), typed in or from a DXF or SVG (its closed shapes; a shape on a layer named "sheet" sets the corner, else the drawing's own origin does). You can then pick it by its name, and download it in Nest's settings to share it. Give several sheets the same Set name to have them in one file. A nest-bench job's file works too: its sheet, margin and zones are kept, not its parts.
- Download DXF saves every sheet to cut from, for a laser or CAM.

## Tips

- To encourage good habits, Nest comes up only in Part Studios with fewer than 10 features and no Origin Cube: Nest's settings change that. Shift+M opens it again later.
- Edit the [Sheet layout](https://cad.onshape.com/documents/c45956bd159c37926df1355b/w/b8cd47e74af2b458c63496aa/e/8a49a6a50e89a4b2bb7633dc) feature to change its sheet, edge margin or distance between parts, leave parts out, or give a part copies, a top face or a grain direction.

MIT. It packs with [nest-pack](https://github.com/ItsJupiter21/nest-pack). Other people's code in it: [THIRD-PARTY.md](https://github.com/ItsJupiter21/nest-FRCShaper/blob/main/THIRD-PARTY.md).
