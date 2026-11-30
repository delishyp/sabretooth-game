# End-to-end notes

## Overlap fixtures (dev only)

Three saves live in `src/dev/overlap-fixtures/`. Electron Builder excludes `src/dev`, and `window.__menuDebug.loadOverlapFixture` is removed when `sabretooth.packaged` is true, the same way as `showTigerProof`.

| Fixture | File | Hook | Tracker case |
| --- | --- | --- | --- |
| Dialogue with a tutorial tip waiting | `src/dev/overlap-fixtures/dialogue-tip.json` | `await __menuDebug.loadOverlapFixture('dialogue-tip')` | `nav-dialogue-with-tip` |
| Load screen with a deletable save and its confirm | `src/dev/overlap-fixtures/delete-save.json` | `await __menuDebug.loadOverlapFixture('delete-save')` | `dialog-delete-save` |
| Founded pride, Councils open | `src/dev/overlap-fixtures/councils.json` | `await __menuDebug.loadOverlapFixture('councils')` | `councils-panel` |

Regenerate with `node src/dev/overlap-fixtures.js`.

On an unpackaged build the Tracker's existing steps reach the same screens without calling the hook: a conversation keeps an active tip on screen, Load shows **Delete save** on each save (the spec's delete-save confirm), and opening Councils while still a loner loads the councils fixture. A packaged build does none of that.
