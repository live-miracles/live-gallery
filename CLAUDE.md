# Agent Guide

## Project overview

Live Gallery is an Electron desktop app (TypeScript) for monitoring many live streams in one window: a box per source (YouTube, JW Player, VdoCipher, HLS, custom URLs, local files, screen shares), a live audio meter on each, solo/rotate audio, and alerts for frozen video, silence, clipping and phase problems. Windows is the primary, tested platform; the macOS (Apple Silicon `.dmg`) and Linux (`.AppImage`) builds are beta. Keep that wording consistent wherever platforms are mentioned.

It only watches streams and sits outside the production path, so it is not critical infrastructure (unlike Bunryu, which runs live production directly). A bug can be fixed in the next release; favor shipping improvements over heavy caution, but keep the app responsive with dozens of boxes.

## Code map

Navigation only; correct an entry when a change makes it stale, and add one only for a new module.

- `backend/main.ts` - Electron main process: window, menus and shortcuts, auto-update, IPC, saved presets (import only reads the file or clipboard text; the app page parses it), opening external links in the browser. `window-state.ts` remembers display, position and full-screen state.
- `preload/preload.cts` - bridge that exposes `window.liveGallery` to the app page. `preload/guest-preload.cts` runs inside every box's webview: audio metering (Web Audio), playback samples for the video checks, mute and mono output, and the YouTube commands (auto live, max volume, lowest quality). It is sandboxed, so it imports no shared runtime code (oxlint enforces this).
- `shared/guest-protocol.d.ts` - types only: the commands and messages between the app page and the guest preload, and the config the guest gets (sent as a command on every page load, never in the player URL).
- `frontend/app.ts` - the gallery UI: toolbar, boxes, settings, rotation, toasts. `box-session.ts` is one box's player: webview events, the command queue, and resetting its signal, alerts and meter on reload, source change or removal (tested in `box-session.test.ts`). `audio-health.ts` and `video-health.ts` decide the audio and video alerts and their thresholds (tested beside them). `alerts.ts` keeps the alert records, the overlay, the locally saved alert history and the beep. `wall.ts` has the wall's DOM-free rules (box signals and their start timeout, the header status summary, rotation ranges, solo; tested in `wall.test.ts`). `presets.ts` is the Preset menu. `settings.ts` has the settings type, defaults and reading saved settings, and the table of alert switches (tested in `settings.test.ts`). `utils.ts` has the box types, YouTube and source detection, reading saved boxes and imported presets or YouTube link lists (tested in `utils.test.ts`), and builds each player URL. `fit-layout.ts` picks the box size for Fit (tested in `fit-layout.test.ts`). `icons.ts` is the SVG icon set.
- `frontend/*.html` - `index.html` is the app page; `local-file-player.html`, `m3u8-player.html` and `screen-share.html` are the pages loaded into boxes.
- `frontend/input.css` - Tailwind plus the app's own components (buttons, fields, switches, menus, dialogs) and design tokens: a Linear-style dark UI with one indigo accent for actions, tally-style status colours (green live, amber not playing, red alert, cyan listening), and the seigaiha wave pattern. `fonts/` bundles Inter (OFL); Empty boxes and the Screen Share page before a window is chosen use static dark gradients with a subtle dot pattern.
- `docs/` - user documentation (see below). `README.md` is the pitch and install steps.

## Documentation

The docs are published on the org site (`live-miracles.github.io`, `/projects/live-gallery/docs/`), which renders `README.md` and `docs/` from this repo; the app's Docs button opens that page. `docs/` is numbered section folders of numbered pages, indexed in `docs/README.md`; link between pages with relative `.md` links.

**Documentation is part of every change.** When you add or change a feature, alert, threshold or setting, update every page that describes it in the same change (search `docs/` and `README.md` for its name). Remove or correct text the change makes wrong; don't just append. A stale statement is worse than a missing one. Alert thresholds in `docs/3-reference/1-alerts.md` and the Settings dialog must match `frontend/audio-health.ts` and `frontend/video-health.ts`.

CI fails on a broken relative link or anchor in `README.md` or `docs/`, and on a docs page that `docs/README.md` does not link to. The checker lives in the org site repository; with a sibling checkout, run `node ../live-miracles.github.io/scripts/check-docs.js .` before committing doc changes.

## Coding standards

Read [CODING_STANDARDS.md](CODING_STANDARDS.md) before writing code, tests or docs: design, TypeScript, test and docs-writing rules, and the release asset rule.

## Pre-commit checks

Review the complete diff before committing, looking for bugs, regressions and unintended changes. The pre-commit hook formats staged files with Biome and lints staged TypeScript with oxlint. Run `npm test` (builds, then runs the Node tests) for any code change; a change that only touches docs, comments or cosmetic styling skips it. For docs, run the link checker.

For UI changes, run `npm run dev` and look at the result; type checks and tests do not show layout problems.

Never run `git push` (or force-push, tag, or open/merge a PR) unless the user explicitly asks for it in that request; committing stays local. Pushing a `v*` tag publishes a release.

**This repository is public on GitHub.** Never commit stream URLs with embedded keys, tokens, `.env` contents or personal data, in code, docs or test fixtures.

## Releases

Cut a release only when the user asks for one. Steps: `npm test`, `npm run lint` and `npm run format:check` pass; `npm version x.y.z -m "Release v%s"` (minor bump unless the user says otherwise); push `master`, then the tag; wait for the Release workflow to publish all three installers.

**Every release gets release notes.** Once the workflow has published the release, write notes from the commits since the previous tag (`git log vPREV..vNEW`) and set them with `gh release edit vX.Y.Z --notes-file <file>`. Write for the people who use the app, not for contributors: "What's new" and "Fixes" in plain words about what changed for them, then a short "Under the hood" for build, tooling and refactors. Check each claim against the commit's diff, and leave out agent and repo housekeeping (skill docs, allowlists, blame config).

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues (`live-miracles/live-gallery`) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
