# Developing Nest

## Build and test

    npm ci
    npm run build   # writes main.js
    npm test
    npm run zip     # writes nest.zip, for the mod gallery

The `saved` setting (Saved sheets) needs FRCShaper 1.2.0 or newer. Sheets with no-go zones go in only with a Sheet layout that has
them (V35 as a list, V36 as JSON). A newer version goes first in `RELEASED` in `src/main.js`.

## Release

1. Raise the version in `mod.json`, `package.json`, `package-lock.json` and `test/manifest.test.js`, then build and commit
2. Push a tag: `git tag -a v0.2.3 -m "What changed"`, then `git push origin v0.2.3`. GitHub tests it and makes a release with `nest.zip`
3. Upload `nest.zip` on [FRCShaper's publish page](https://www.frcshaper.org/develop/publish)

What the mod docs left open: [GAPS.md](GAPS.md).
