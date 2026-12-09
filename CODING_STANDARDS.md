# Coding Standards

How code and docs in this repo should be written. `CLAUDE.md` holds the project map and the checks to run; this file holds the rules a review checks a change against. Where a review tool brings its own heuristics (such as code smells), the rules here win.

## Design

- **Keep rules DOM-free and in their own module.** Logic that decides something (box signals, the status summary, rotation ranges, solo, Fit sizes, source detection) lives in a plain module such as `wall.ts`, `fit-layout.ts` or `utils.ts`, with a test file beside it. `app.ts`, `main.ts` and the preloads only wire that logic to the DOM, IPC and Electron. When `app.ts` grows a new decision, move it out.
- **Pass dependencies in.** A module that needs timers, the clock, storage or callbacks takes them as parameters (see `createSignalTracker`'s `schedule`, `cancel` and `onChange`) instead of reaching for `setTimeout` or globals, so a test can drive it.
- **Return results rather than mutate.** Prefer a function that returns the new value or a summary over one that edits its arguments in place.
- **Small interfaces, a lot behind them.** Export few functions with simple parameters. Before adding a wrapper, ask what complexity would come back if it were deleted; if none, call the real thing directly.
- **No speculative generality.** Don't add options, parameters or abstraction layers for a need nobody has yet. One implementation needs no interface in front of it.
- **Name what a thing is or does.** If no honest name comes, the design is still unclear.
- **Stay fast with dozens of boxes.** Per-box work that runs every frame or every meter tick must be cheap; batch DOM writes and avoid layout reads in hot loops.

## TypeScript

- `strict` is on for every project; keep it that way. Don't use `any`: use `unknown` and narrow it, or write the type.
- Give a domain concept its own type (a union of string literals or a small object type) instead of a bare `string` or `number`.
- Fields that always travel together become one type.

## Tests

Tests use `node:test` and `node:assert/strict`, in a `*.test.ts` file beside the module they cover.

- **Test behaviour through the exports.** A test calls the module's exported functions and checks what they return or report. It doesn't reach into private helpers, and it still passes after a refactor that keeps the behaviour.
- **Fake only what crosses the edge of the app:** timers, the clock, Electron, the network, the file system. Don't mock this repo's own modules.
- **Expected values are literals,** worked out by hand or taken from the spec. Never recompute them the way the code does.
- **One behaviour per test,** named for what it shows ("a box that never plays goes amber after the start timeout"), not how the code does it.
- **Bug fixes start with a failing test** when the bug is in testable logic.

## Docs

The docs answer two questions only: what can this app do (so someone curious learns about features they didn't know existed), and how do I do the non-obvious things. Readers are users.

- Don't explain what the UI already makes obvious: no button-by-button tours, no "click X to do X". Mention a control only when it hides something worth knowing.
- Do highlight features a new user wouldn't guess: importing a wall from YouTube links, rotating audio over a box range, the phase-mismatch alert, monitoring Zoom through a virtual audio cable.
- State thresholds and limits exactly; leave out implementation detail.
- Say each thing once, in the page it belongs to, and link to it from elsewhere. No changelog-style narration or speculative options.

To preview the rendered pages, run `LOCAL_PROJECTS=live-gallery=../live-gallery npm run dev` in the sibling `live-miracles.github.io` checkout.

## Releases

Releases carry one installer per platform plus the updater metadata (`electron-builder` config in `package.json`). Don't add targets without reason, since a long asset list confuses new users.
