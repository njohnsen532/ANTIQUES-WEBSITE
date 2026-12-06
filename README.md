# Johnsen Family Antiques

Static site, no framework. Dark "Rust & Bone" theme by default with a light toggle.

## Add or change a tool
1. Edit `data/products.json` (set `"sold": true` to move a tool to the sold gallery; add photo paths like `"photos": ["img/bs-004-1.jpg"]`).
2. Run `node build.mjs` (Node 18+, no installs). This regenerates every page.
3. Commit the result. Hosting needs no build step.

## Layout
- `build.mjs` page templates and generator
- `data/` inventory (`products.json`) and site settings (`site.json`, contact email)
- `css/site.css`, `js/site.js`
- `fonts/` Bevan and Atkinson Hyperlegible Next (self-hosted, SIL OFL)
- `shop/`, `sold/`, `about/`, `contact/` generated pages (one page per tool under `shop/<id>/`)

Inquiry forms open the visitor's email app with the message filled in. Nothing is charged on the site.
