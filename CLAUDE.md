# Johnsen Family Antiques website

Static storefront for antique blacksmithing and tinsmithing tools. No framework and no
dependencies. Visitors send inquiries by email; nothing is charged on the site.

Owner works on Windows in the Claude desktop app (Code tab). Project set up locally on 2026-12-05.
GitHub: njohnsen532/ANTIQUES-WEBSITE (public).
Project memory lives in this file and NOTES.md, because the claude.ai chat and the desktop app
Claude don't share a conversation. **After any meaningful work session, append what changed
and any decisions to NOTES.md.**

## How the site is built
- `build.mjs` holds every page template and generates all HTML from `data/`.
  **Generated pages are overwritten on every build:** `index.html`, `404.html`, `shop/`,
  `sold/`, `about/`, `contact/` (one page per tool under `shop/<id>/`).
  Change wording or layout in `build.mjs`, not in the generated HTML.
- `data/products.json`: inventory. `"sold": true` moves a tool to the sold gallery.
  Photos use the `"photos"` field (e.g. `["img/bs-004-1.jpg"]`), which is what `build.mjs` reads;
  the seed data has an unused `"images": []` field.
- `data/site.json`: shop name, contact email, tax note, hold hours.
- `css/site.css`, `js/site.js`: hand-written, not generated.
- `fonts/`: Bevan and Atkinson Hyperlegible Next (self-hosted, SIL OFL).
- Theme: dark "Rust & Bone" by default, with a light toggle.

## Rules
- Keep accessibility at WCAG 2.2 AA (the site was audited): text contrast, focus
  visibility, alt text on photos, labelled form fields, in both themes.
- After editing `build.mjs` or `data/`, run the build and commit the generated output with it.
  Hosting serves the committed files as they are and runs no build.
- Keep it dependency-free (no npm packages).

## Commands
    node build.mjs        # Node 18+; rebuilds every page
    node .claude/serve.mjs   # local preview at http://localhost:8080 (file is not in git)
