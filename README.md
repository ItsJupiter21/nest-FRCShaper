# Nest

Click a plate in an Onshape Part Studio, press Enter, and every plate of that thickness is laid out on sheets, ready to cut.
Nest is a mod for [FRCShaper](https://www.frcshaper.org). It packs with
[nest-pack](https://github.com/ItsJupiter21/nest-pack), which you can
[try in your browser](https://itsjupiter21.github.io/nest-pack/).

- "Nest every … part on sheets" under your selection: pick the sheet and spacing, press Enter
- The Nest window (Shift+M) draws the best layout so far, and keeps looking for a better one
- Apply (Enter) moves the parts onto their sheets, in one Ctrl+Z
- Download DXF: every sheet, in mm
- Small parts can go in the holes of bigger ones
- Settings for your own sheet size, edge margin, and where the line comes up
- Nothing leaves your browser: it reads your plates' outlines only to pack them

## Load it as your own mod

To run your own copy: download this repo, then in FRCShaper go to Settings → Mods → Load your own →
Choose folder, pick the folder, and reload your Onshape tab.

## Build and test

    npm ci
    npm run build   # writes main.js
    npm test
    npm run zip     # writes nest.zip, for the mod gallery

## Release

1. Raise the version in `mod.json`, `package.json`, `package-lock.json` and `test/manifest.test.js`, then build and commit
2. Push a tag: `git tag -a v0.2.3 -m "What changed"`, then `git push origin v0.2.3`. GitHub tests it and makes a release with `nest.zip`
3. Upload `nest.zip` on [FRCShaper's publish page](https://www.frcshaper.org/develop/publish)

MIT. Other people's code in it: [THIRD-PARTY.md](THIRD-PARTY.md). What the mod docs left open: [GAPS.md](GAPS.md).
