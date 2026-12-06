# Johnsen Family Antiques: notes for Claude Code

Family business selling antique blacksmithing and tinsmithing tools. US shipping only. Invoice-based: nothing is charged on the site (no card capture). Inquiry forms open the visitor's email app (mailto).

## How the site is built
- Static site, no framework. `node build.mjs` generates every HTML page from `data/products.json` and `data/site.json`. Edit data or `build.mjs`, rebuild, commit the output.
- `css/site.css` (tokens at the top, dark default, `[data-theme="light"]` overrides), `js/site.js` (theme, menu, shop filters, forms, draggable hero hammer).
- Fonts are self-hosted in `fonts/`: Bevan (headings) and Atkinson Hyperlegible Next (text). Do not add Google Fonts requests.
- Links use explicit `index.html` paths so the site also works from file://.

## Decisions the owner made
- Site name: Johnsen Family Antiques. Home headline: "Old School Tools".
- Palette: "Rust & Bone", dark by default, with a light-mode toggle. Light mode must stay easily readable.
- Larger text everywhere except big headings. Faint tool silhouettes as the page texture.
- Condition scale: Brand New, Lightly Used, Used, Heavily Used.
- Hero: hammer strikes the anvil once on load; the visitor can drag the hammer head up and drop it (handle end stays pinned). A button gives keyboard users the same thing.
- Real photos and real inventory are still to come. The 9 products are sample data (tax rate and 48-hour hold in the copy came from the old site; confirm with the owner).

## Accessibility rules (WCAG 2.2 AA)
- Text contrast 4.5:1 (3:1 for large text), field borders 3:1, visible focus ring on every control, keyboard access, `prefers-reduced-motion` respected, no sideways scroll at 320px.
- Run a contrast, keyboard and layout check whenever the owner asks. The owner does not want automatic audits.

## Ideas discussed, not built
Real photo galleries, form delivery service (Formspree or Netlify Forms) instead of mailto, a non-code admin for inventory, collector's notes, maker's-mark reference, back-in-stock signup, SEO markup and sitemap, custom domain.
