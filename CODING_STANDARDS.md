# Coding Standards

What a review checks a change against. Where a review tool brings its own heuristics (such as code smells), the rules here win.

## Code

- **Keep rules DOM-free and in their own module.** Logic that decides something (box signals, the status summary, rotation ranges, solo, Fit sizes, source detection) lives in a plain module such as `wall.ts`, `fit-layout.ts` or `utils.ts`, with a `*.test.ts` file beside it. `app.ts`, `main.ts` and the preloads only wire that logic to the DOM, IPC and Electron. When `app.ts` grows a new decision, move it out.
- **Pass dependencies in.** A module that needs timers, the clock, storage or callbacks takes them as parameters (see `createSignalTracker`'s `schedule`, `cancel` and `onChange`), so a test can drive it.
- **No speculative generality:** no option, wrapper or interface for a need nobody has yet.
- **Stay fast with dozens of boxes.** Work per box that runs every frame or meter tick must be cheap: batch DOM writes and avoid layout reads.
- No `any`. A domain concept gets its own type instead of a bare `string` or `number`.

## Tests

- Test behaviour through a module's exports. Fake only timers, the clock, Electron, the network and the file system, never this repo's own modules.
- Expected values are literals, never recomputed the way the code does.
- A bug fix starts with a failing test when the bug is in testable logic.

## Docs

Published on the org site (`live-miracles.github.io`, `/projects/live-gallery/docs/`), which renders `README.md` and `docs/` from this repo; the app's Documentation button (in Settings) opens that page. To preview, run `LOCAL_PROJECTS=live-gallery=../live-gallery npm run dev` in the sibling `live-miracles.github.io` checkout.

- They answer two questions for users: what can this app do, and how do I do the non-obvious things. No button-by-button tours.
- Do highlight what a new user wouldn't guess: importing a wall from YouTube links, rotating audio over a box range, the phase-mismatch alert, monitoring Zoom through a virtual audio cable.
- A change to a feature, alert, threshold or setting updates every page that describes it in the same change, and removes text it makes wrong. Thresholds in `docs/3-reference/1-alerts.md` and the Settings dialog match `audio-health.ts` and `video-health.ts` exactly.
- Say each thing once and link to it. No changelog-style narration.

## Releases

One installer per platform plus the updater metadata (`electron-builder` config in `package.json`). Don't add targets without reason: a long asset list confuses new users.
