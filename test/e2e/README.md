# End-to-end notes

## Overlap fixtures (dev only)

Three saves live in `src/dev/overlap-fixtures/`. Electron Builder excludes `src/dev`, and `window.__menuDebug.loadOverlapFixture` is removed when `sabretooth.packaged` is true, the same way as `showTigerProof`.

| Fixture | File | Hook | Tracker case |
| --- | --- | --- | --- |
| Dialogue with a tutorial tip waiting | `src/dev/overlap-fixtures/dialogue-tip.json` | `await __menuDebug.loadOverlapFixture('dialogue-tip')` | `nav-dialogue-with-tip` |
| Load screen with a deletable save and its confirm | `src/dev/overlap-fixtures/delete-save.json` | `await __menuDebug.loadOverlapFixture('delete-save')` | `dialog-delete-save` |
| Founded pride, Councils open | `src/dev/overlap-fixtures/councils.json` | `await __menuDebug.loadOverlapFixture('councils')` | `councils-panel` |

Regenerate with `node src/dev/overlap-fixtures.js`.

`test/e2e/overlap.e2e.js` runs the stack rules at 853×480, 1280×720 and 1920×1080. 150% is Chromium's `--force-device-scale-factor=1.5` on its own launch, not `setUiScale`. A third launch leaves `SABRETOOTH_MENU_UNLOCK` unset and loads these fixtures. `OVERLAP_FAST=1` keeps a single 1280×720 check.

On an unpackaged build the Tracker's existing steps reach the same screens without calling the hook: a conversation keeps an active tip on screen, Load shows **Delete save** on each save (the spec's delete-save confirm), and opening Councils while still a loner loads the councils fixture. A packaged build does none of that.

Two more pairs are reachable only in an unpackaged build, with no separate save file:

| Tracker case | How it opens |
| --- | --- |
| `action-sheet-over-event` | After an event card is open, unhide `#game-actions`. `html[data-surface-sheet="1"]` lets the sheet paint over the scene. Opening the event itself still closes the sheet. |
| `action-sheet-over-directory` | Same sheet flag, over the Smilodons directory. |
| `inspect-over-encounter` | An encounter with a picture has an **Entire image** button (`data-g="inspectEncounter"`). That control ships in every build; it is the real inspect action, not a fixture. |
