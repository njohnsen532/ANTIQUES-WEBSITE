# Work log

Append what changed, results, and decisions after each work session (newest at the bottom).

## 2026-12-05: Local setup
- Cloned njohnsen532/ANTIQUES-WEBSITE to `Documents\antiques-website` (first named
  `antiques_website`; renamed 2026-12-13), next to `nba_props`.
- Added CLAUDE.md and this file so Claude Code sessions here keep the project's context.
- Latest site commit at setup: 955352c "Rebuild as multi-page 'Stock Book' site".
- Node.js was not installed on this PC at setup; it's needed to run `node build.mjs`.

## 2026-12-05: Hammer on the home page
- Redrew the hero hammer (`heroArt()` in build.mjs): cross-peen head resting face-down on the
  anvil, handle passes through the eye with the wedged end showing, so head and handle read as
  one attached tool. Intro swing now pivots at the grip end (488,131).
- New interaction (js/site.js, "home hero" block): press and hold the hammer and drag to swing
  the head up; the grip end stays fixed as a pivot (owner's choice, after a first version that let
  you carry the whole hammer around). Let go and it swings down under gravity, bounces, jolts the
  anvil and throws sparks scaled to the swing speed. A plain click/tap, or Tab + Enter/Space,
  swings it for you (WCAG 2.5.7 single-pointer alternative). The SVG stays aria-hidden until the script
  turns the hammer into a labelled button. Reduced motion: it snaps back with no bounce or sparks.
- Local preview: `.claude/serve.mjs` + `.claude/launch.json` (kept out of git via .git/info/exclude).

## 2026-12-13: Local folder renamed
- Renamed the local project folder from `Documents\antiques_website` to `Documents\antiques-website`
  to match the repo name. No site files referenced the folder name, so nothing else changed.
