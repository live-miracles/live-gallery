# Agent Guide

Live Gallery is an Electron desktop app for monitoring many live streams in one window, with audio meters and alerts. Windows is the primary, tested platform; the macOS (Apple Silicon) and Linux builds are beta. Keep that wording wherever platforms are mentioned.

It only watches streams, so it is not critical infrastructure (unlike Bunryu): a bug can be fixed in the next release, so favor shipping improvements over heavy caution. It must stay responsive with dozens of boxes.

## Where things are

- [CODING_STANDARDS.md](CODING_STANDARDS.md): read before writing code, tests or docs.
- `docs/agents/issue-tracker.md`: GitHub Issues and triage labels.
- `backend/` is the main process, `frontend/app.ts` the gallery page, `frontend/box-session.ts` one box's player.
- `preload/preload.cts` exposes `window.liveGallery` to the app page. `preload/guest-preload.cts` runs inside every box's webview (audio metering, playback samples, YouTube commands); it is sandboxed, so it imports no shared runtime code. `shared/guest-protocol.d.ts` types the messages between them; the guest's config is sent as a command on every page load, never in the player URL.
- `frontend/audio-health.ts` and `video-health.ts` decide the alerts and own their thresholds; `wall.ts` has the wall's rules, `settings.ts` the settings and the table of alert switches.
- `frontend/input.css` holds the design tokens: a flat, neutral dark UI with a near-white accent for actions (indigo and wisteria are options in Settings) and tally-style status colours (green live, amber not playing, red alert, cyan listening).

## Before committing

Review the whole diff. Run `npm test` for any code change, and `npm run dev` to look at a UI change. For docs, run `node ../live-miracles.github.io/scripts/check-docs.js .` (links, anchors, and every page linked from `docs/README.md`; CI fails on these). The pre-commit hook refuses partly staged files.

Never push, tag, or open or merge a PR unless the user asks for it in that request. A pushed `v*` tag publishes a release.

**This repository is public.** No stream URLs with embedded keys, tokens, `.env` contents or personal data in code, docs or test fixtures.

## Releases

Only when the user asks: `npm test`, `npm run lint` and `npm run format:check` pass; `npm version x.y.z -m "Release v%s"` (minor bump unless told otherwise); push `master`, then the tag; wait for the Release workflow to publish all three installers.

Then write the notes from the commits since the previous tag and set them with `gh release edit vX.Y.Z --notes-file <file>`. They are for the people who use the app: "What's new" and "Fixes" in plain words, then a short "Under the hood". Check each claim against the diff, and leave out agent and repo housekeeping.
