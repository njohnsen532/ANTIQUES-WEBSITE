// Builds the static site from data/products.json and data/site.json.
// Run:  node build.mjs     (no dependencies). Output is committed, so hosting needs no build step.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const products = JSON.parse(readFileSync(join(ROOT, 'data/products.json'), 'utf8'));
const site = JSON.parse(readFileSync(join(ROOT, 'data/site.json'), 'utf8'));

const TYPES = {
  hammers: 'Hammers', tongs: 'Tongs', anvils: 'Anvils', 'swage-blocks': 'Swage blocks',
  seamers: 'Seamers', stakes: 'Stakes', snips: 'Snips', mandrels: 'Mandrels'
};
const CRAFTS = { blacksmithing: 'Blacksmithing', tinsmithing: 'Tinsmithing' };
const CONDITION = { 'Brand New': 4, 'Lightly Used': 3, 'Used': 2, 'Heavily Used': 1 };

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = n => '$' + Number(n).toLocaleString('en-US');

// ---------- tool silhouettes (one source for plates, doors and the page texture) ----------
const SHAPES = {
  hammers: '<path d="M20 20h46l34 10-34 10H20z" fill="currentColor"/><rect x="53" y="38" width="14" height="76" rx="5" fill="currentColor"/>',
  tongs: '<g fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><path d="M42 112 58 62 44 14"/><path d="M78 112 62 62 76 14"/></g><circle cx="60" cy="62" r="8" fill="currentColor"/>',
  anvils: '<path fill="currentColor" d="M6 36Q30 28 56 28H112V50H92Q78 54 76 70V84H92V98H34V84H50V70Q48 54 34 50H24Q10 46 6 36Z"/>',
  'swage-blocks': '<path fill="currentColor" fill-rule="evenodd" d="M14 26h92v68H14zM28 60a14 14 0 1 0 28 0a14 14 0 1 0-28 0zM66 46h28v28H66z"/>',
  seamers: '<rect x="30" y="18" width="60" height="16" rx="3" fill="currentColor"/><g stroke="currentColor" stroke-width="9" stroke-linecap="round" fill="none"><path d="M60 38v20M60 58 38 108M60 58l22 50"/></g>',
  stakes: '<path fill="currentColor" d="M10 36h100l-8 16H18z"/><rect x="53" y="50" width="14" height="62" rx="3" fill="currentColor"/>',
  snips: '<g fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round"><path d="M60 60 82 12M60 60 46 14M60 60 38 90M60 60 82 90"/><circle cx="32" cy="98" r="11"/><circle cx="88" cy="98" r="11"/></g>',
  mandrels: '<path fill="currentColor" d="M50 10h20l8 80H42z"/><rect x="30" y="90" width="60" height="14" rx="3" fill="currentColor"/>'
};
const sprite = '<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">' +
  Object.entries(SHAPES).map(([k, v]) => `<symbol id="t-${k}" viewBox="0 0 120 120">${v}</symbol>`).join('') + '</svg>';
const toolSvg = (type, cls = '') => `<svg class="${cls}" viewBox="0 0 120 120" aria-hidden="true" focusable="false"><use href="#t-${type}"/></svg>`;

function textureSvg() {
  const spots = [
    ['hammers', 30, 30, -25], ['tongs', 250, 50, 20], ['anvils', 130, 150, 8], ['snips', 320, 190, -15],
    ['stakes', 20, 260, 18], ['mandrels', 200, 290, -8], ['swage-blocks', 330, 330, 12], ['seamers', 110, 370, -30]
  ];
  const g = spots.map(([t, x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r} 40 40) scale(.7)">${SHAPES[t]}</g>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" viewBox="0 0 420 420" color="#8a8a8a">${g}</svg>`;
}

// ---------- shared page shell ----------
const NAV = [['shop', 'Shop'], ['sold', 'Sold'], ['about', 'About'], ['contact', 'Contact']];

function page({ depth, file, title, desc, current, body, ogImage = false }) {
  const r = '../'.repeat(depth);
  const nav = NAV.map(([k, label]) =>
    `<li><a href="${r}${k}/index.html"${current === k ? ' aria-current="page"' : ''}>${label}</a></li>`).join('');
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta name="theme-color" content="#15100d">
<script>try{var t=localStorage.getItem('jfa-theme');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}</script>
<link rel="preload" href="${r}fonts/bevan-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${r}fonts/atkinson-hyperlegible-next-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${r}css/site.css">
</head>
<body>
${sprite}
<a class="skip-link" href="#main">Skip to main content</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="${r}index.html">Johnsen Family<span>Antique blacksmithing and tinsmithing tools</span></a>
    <nav aria-label="Main">
      <ul class="nav-list" id="nav-list">${nav}</ul>
    </nav>
    <button class="icon-btn" id="theme-toggle" type="button" aria-pressed="false">Light mode</button>
    <button class="icon-btn menu-btn" id="menu-btn" type="button" aria-expanded="false" aria-controls="nav-list">Menu</button>
  </div>
</header>
<main id="main" tabindex="-1">
${body}
</main>
<footer class="site-footer">
  <div class="wrap footer-grid">
    <div>
      <a class="brand" href="${r}index.html">Johnsen Family Antiques</a>
      <p class="small">Antique blacksmithing and tinsmithing tools, sold by invoice to US addresses. Nothing is charged on this website.</p>
      <p class="small contact-line">Email: <a class="js-email" data-user="${site.email_user}" data-domain="${site.email_domain}" href="${r}contact/index.html">use the contact page</a></p>
    </div>
    <div>
      <h2>Browse</h2>
      <ul>
        <li><a href="${r}shop/index.html?craft=blacksmithing">Blacksmithing tools</a></li>
        <li><a href="${r}shop/index.html?craft=tinsmithing">Tinsmithing tools</a></li>
        <li><a href="${r}sold/index.html">Sold gallery</a></li>
      </ul>
    </div>
    <div>
      <h2>Good to know</h2>
      <ul>
        <li><a href="${r}contact/index.html#how-buying-works">How buying works</a></li>
        <li><a href="${r}contact/index.html#shipping">Shipping</a></li>
        <li><a href="${r}contact/index.html#faq">Questions</a></li>
        <li><a href="${r}about/index.html">Our story</a></li>
      </ul>
    </div>
  </div>
</footer>
<script src="${r}js/site.js" data-email-user="${site.email_user}" data-email-domain="${site.email_domain}" defer></script>
</body>
</html>
`;
}

function write(rel, content) {
  const p = join(ROOT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content);
}

// ---------- components ----------
const toolUrl = (p, r) => `${r}shop/${p.id}/index.html`;
const stockNo = p => p.id.toUpperCase();

function tagCard(p, r) {
  const photo = p.photos && p.photos[0];
  const plate = photo
    ? `<img src="${r}${esc(photo)}" alt="${esc(p.title)}" loading="lazy">`
    : `${toolSvg(p.toolType)}<span class="soon">Photos coming soon</span>`;
  const isNew = p.newArrival && !p.sold;
  return `<li class="tool${p.sold ? ' is-sold' : ''}" data-craft="${p.craft}" data-type="${p.toolType}" data-price="${p.price}" data-added="${p.added}" data-search="${esc([p.title, p.maker, p.era, p.origin, p.materials, TYPES[p.toolType]].join(' ').toLowerCase())}">
  <div class="plate">${plate}<a class="plate-link" href="${toolUrl(p, r)}" tabindex="-1" aria-hidden="true"></a>${isNew ? '<span class="new-flag">New in</span>' : ''}${p.sold ? '<span class="sold-stamp"><span>Sold</span></span>' : ''}</div>
  <div class="tag">
    <span class="stock">Stock no. ${stockNo(p)}</span>
    <h3><a href="${toolUrl(p, r)}">${esc(p.title)}</a></h3>
    <p class="meta">${esc(p.maker)}, ${esc(p.era)}. ${esc(p.condition)}.</p>
    <p class="price">${p.sold ? 'Sold' : money(p.price)}${!p.sold && p.shippingClass === 'freight' ? ' <small>plus freight</small>' : ''}</p>
  </div>
</li>`;
}

const scale = c => `<span class="scale" aria-hidden="true">${[1, 2, 3, 4].map(i => `<i class="${i <= CONDITION[c] ? 'on' : ''}"></i>`).join('')}</span>`;

const available = products.filter(p => !p.sold);
const sold = products.filter(p => p.sold);
const byNew = [...available].sort((a, b) => (b.newArrival - a.newArrival) || b.added.localeCompare(a.added));

// ---------- HOME ----------
function heroArt() {
  return `<svg id="hero-svg" viewBox="0 0 520 400" role="presentation" aria-hidden="true" focusable="false">
  <g class="anvil-group">
    <path class="anvil-body" fill="currentColor" d="M28 200Q60 186 110 186H400V222H318Q290 234 286 272V298H336V342H150V298H198V272Q194 234 150 222H110Q64 222 28 200Z"/>
    <rect x="110" y="186" width="290" height="8" fill="#b4492a"/>
  </g>
  <g class="hammer intro" id="hammer">
    <path class="hammer-hit" d="M484 88 352 160"/>
    <path class="hammer-rod" d="M484 88 352 160"/>
    <rect class="hammer-head" x="292" y="138" width="96" height="48" rx="4"/>
    <rect class="hammer-shine" x="292" y="138" width="96" height="7" rx="3"/>
  </g>
  <g>
    <circle class="spark" cx="336" cy="184" r="4"/><circle class="spark" cx="332" cy="184" r="3"/><circle class="spark" cx="340" cy="184" r="4"/>
    <circle class="spark" cx="344" cy="184" r="3"/><circle class="spark" cx="328" cy="184" r="3"/><circle class="spark" cx="338" cy="184" r="5"/>
  </g>
</svg>`;
}

const home = page({
  depth: 0, file: 'index.html', current: 'home',
  title: 'Johnsen Family Antiques | Antique blacksmithing and tinsmithing tools',
  desc: 'Antique anvils, hammers, tongs, stakes and tinsmith tools bought from estates and old shops across America. Sold by invoice, shipped within the US.',
  body: `
<section class="hero">
  <div class="wrap hero-grid">
    <div>
      <h1 class="stamp"><span>Old School</span><span>Tools</span></h1>
      <p class="lede">Antique blacksmithing and tinsmithing tools, bought from estates and old shops across America and described as honestly as we can.</p>
      <div class="btn-row">
        <a class="btn" href="shop/index.html">See what is in stock</a>
        <a class="btn btn-quiet" href="contact/index.html#how-buying-works">How buying works</a>
      </div>
    </div>
    <div class="hero-art">${heroArt()}
      <div class="hammer-tools" id="hammer-tools" hidden>
        <p class="small" id="hammer-hint">Drag the hammer up, then let go.</p>
        <button class="btn btn-quiet" type="button" id="strike-btn">Strike the anvil</button>
      </div>
    </div>
  </div>
</section>

<section class="section" aria-labelledby="latest">
  <div class="wrap">
    <div class="section-head">
      <h2 id="latest">Latest on the wall</h2>
      <a href="shop/index.html">All ${available.length} tools in stock</a>
    </div>
    <ul class="tag-grid">${byNew.slice(0, 4).map(p => tagCard(p, '')).join('')}</ul>
  </div>
</section>

<section class="section" aria-labelledby="buying">
  <div class="wrap">
    <h2 id="buying">Buying is by invoice</h2>
    <ol class="steps">
      <li><h3>Ask about a tool</h3><p>Use the form on any tool page. Tell us where it ships to and we will confirm it is still here.</p></li>
      <li><h3>We send an invoice</h3><p>You get the price, shipping and tax in one email. We hold the tool for ${site.hold_hours} hours while you decide.</p></li>
      <li><h3>You pay, we pack and ship</h3><p>Once payment clears we pack it properly and send it, with tracking, to your US address.</p></li>
    </ol>
  </div>
</section>

<section class="section" aria-labelledby="crafts">
  <div class="wrap">
    <h2 id="crafts">Two trades</h2>
    <div class="doors">
      <a class="door" href="shop/index.html?craft=blacksmithing">${toolSvg('anvils')}<div><h3>Blacksmithing</h3><p>Anvils, hammers, tongs and swage blocks from working forges.</p></div></a>
      <a class="door" href="shop/index.html?craft=tinsmithing">${toolSvg('stakes')}<div><h3>Tinsmithing</h3><p>Stakes, seamers, snips and mandrels from the tinsmith's bench.</p></div></a>
    </div>
  </div>
</section>

<section class="section" aria-label="A note from the family">
  <div class="wrap">
    <figure class="quote">
      <blockquote style="margin:0"><p>Every hammer mark on an old anvil's face is a decision made by someone who knew exactly what they were doing. That knowledge deserves to live on.</p></blockquote>
      <footer>The Johnsen family</footer>
    </figure>
  </div>
</section>`
});
write('index.html', home);

// ---------- SHOP ----------
const typeOptions = Object.entries(TYPES).filter(([k]) => available.some(p => p.toolType === k))
  .map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
write('shop/index.html', page({
  depth: 1, current: 'shop',
  title: 'Shop antique blacksmithing and tinsmithing tools | Johnsen Family Antiques',
  desc: 'Every antique tool currently in stock: hammers, tongs, anvils, swage blocks, seamers, stakes, snips and mandrels.',
  body: `
<div class="wrap page-head">
  <h1>Tools in stock</h1>
  <p class="lede">Each one is a single piece. When it is sold, it moves to the <a href="../sold/index.html">sold gallery</a>.</p>
</div>
<div class="wrap" style="padding-bottom:4rem">
  <div class="pills" role="group" aria-label="Trade" id="craft-pills">
    <button class="pill" type="button" data-craft="all" aria-pressed="true">All trades</button>
    ${Object.entries(CRAFTS).map(([k, v]) => `<button class="pill" type="button" data-craft="${k}" aria-pressed="false">${v}</button>`).join('')}
  </div>
  <div class="controls" id="controls" hidden>
    <div class="field"><label for="q">Search</label><input id="q" type="search" placeholder="Maker, tool or place" autocomplete="off"></div>
    <div class="field"><label for="type">Tool type</label><select id="type"><option value="all">All types</option>${typeOptions}</select></div>
    <div class="field"><label for="sort">Sort by</label><select id="sort"><option value="new">Newest first</option><option value="low">Price, low to high</option><option value="high">Price, high to low</option></select></div>
  </div>
  <p class="result-count" id="count" role="status" aria-live="polite">${available.length} tools in stock</p>
  <ul class="tag-grid" id="grid">${available.map(p => tagCard(p, '../')).join('')}</ul>
  <div class="empty" id="empty" hidden>
    <h2>Nothing matches yet</h2>
    <p>Try a different search or <button class="btn btn-quiet" type="button" id="reset">clear the filters</button>. Looking for something specific? <a href="../contact/index.html">Tell us and we will watch for it</a>.</p>
  </div>
</div>`
}));

// ---------- TOOL PAGES ----------
function inquiryForm(p) {
  return `<form class="panel form-grid js-inquiry" novalidate data-subject="${esc(p.title + ' (' + stockNo(p) + ')')}">
  <h2>Ask about this tool</h2>
  <p class="muted" style="margin:0">We reply within a day with an invoice. Nothing is charged on this site.</p>
  <div class="field"><label for="f-name">Your name</label><input id="f-name" name="name" autocomplete="name" required></div>
  <div class="field"><label for="f-email">Your email</label><input id="f-email" name="email" type="email" autocomplete="email" required></div>
  <div class="field"><label for="f-zip">Shipping ZIP code</label><input id="f-zip" name="zip" inputmode="numeric" autocomplete="postal-code" pattern="[0-9]{5}" maxlength="5" required></div>
  <div class="field"><label for="f-note">Anything we should know <span class="muted">(optional)</span></label><textarea id="f-note" name="note"></textarea></div>
  <button class="btn" type="submit">Send inquiry</button>
  <p class="status" role="status" aria-live="polite" hidden></p>
</form>`;
}

for (const p of products) {
  const sims = products.filter(o => o.id !== p.id && !o.sold && (o.toolType === p.toolType || o.craft === p.craft)).slice(0, 3);
  const photo = p.photos && p.photos[0];
  const art = photo ? `<img src="../../${esc(photo)}" alt="${esc(p.title)}">` : `${toolSvg(p.toolType)}<span class="soon">Photos coming soon</span>`;
  const specs = [
    ['Maker', p.maker], ['Era', p.era], ['Made in', p.origin], ['Materials', p.materials],
    ['Size', p.dimensions], ['Weight', p.weight], ['Wear and patina', p.patina]
  ].map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
  write(`shop/${p.id}/index.html`, page({
    depth: 2, current: 'shop',
    title: `${p.title}, ${p.maker} | Johnsen Family Antiques`,
    desc: `${p.title}. ${p.era}, ${p.condition.toLowerCase()}. ${p.provenance}`,
    body: `
<div class="wrap page-head" style="padding-bottom:0">
  <p class="crumbs"><a href="../../index.html">Home</a><span aria-hidden="true">/</span><a href="../index.html">Shop</a><span aria-hidden="true">/</span>${esc(p.title)}</p>
</div>
<div class="wrap" style="padding-bottom:4rem">
  <div class="tool-grid">
    <div class="tool-plate">${art}</div>
    <div>
      <p class="small" style="margin:0">Stock no. ${stockNo(p)}, ${CRAFTS[p.craft]}</p>
      <h1 style="font-size:clamp(2rem,4.5vw,3.25rem)">${esc(p.title)}</h1>
      ${p.sold ? '<p class="sold-note">Sold</p>' : `<p class="price-big">${money(p.price)}${p.shippingClass === 'freight' ? ' <small style="font-family:var(--font-text);font-size:1.05rem;color:var(--muted)">plus freight</small>' : ''}</p>`}
      <p><strong>Condition: ${esc(p.condition)}</strong> ${scale(p.condition)}<span class="visually-hidden">${CONDITION[p.condition]} out of 4</span></p>
      <p>${esc(p.provenance)}</p>
      ${p.shippingClass === 'freight' && !p.sold ? '<p class="muted">This one is heavy. We get a freight quote for your address before we invoice, so you know the full cost before you commit.</p>' : ''}
    </div>
  </div>
  <dl class="specs">${specs}</dl>
  <div style="max-width:40rem">
    ${p.sold
      ? `<div class="panel"><h2>This one found a home</h2><p>Looking for something like it? Tell us and we will watch for it.</p><a class="btn" href="../../contact/index.html">Ask us to watch for one</a></div>`
      : inquiryForm(p)}
  </div>
  ${sims.length ? `<h2 style="margin-top:3.5rem;font-size:1.9rem">Other tools you may like</h2>
  <ul class="tag-grid">${sims.map(s => tagCard(s, '../../')).join('')}</ul>` : ''}
</div>`
  }));
}

// ---------- SOLD ----------
write('sold/index.html', page({
  depth: 1, current: 'sold',
  title: 'Sold gallery | Johnsen Family Antiques',
  desc: 'Antique tools that have found new homes. A record of what we have sold, and a guide to what we look for.',
  body: `
<div class="wrap page-head">
  <h1>Sold gallery</h1>
  <p class="lede">Tools that have found a new bench. They show what we find and what things sell for.</p>
</div>
<div class="wrap" style="padding-bottom:4rem">
  ${sold.length ? `<ul class="tag-grid">${sold.map(p => tagCard(p, '../')).join('')}</ul>` : '<p>Nothing sold yet. Check back soon.</p>'}
  <p style="margin-top:2.5rem">Want one like these? <a href="../contact/index.html">Ask us to watch for it</a>.</p>
</div>`
}));

// ---------- ABOUT ----------
write('about/index.html', page({
  depth: 1, current: 'about',
  title: 'Our story | Johnsen Family Antiques',
  desc: 'A family business rescuing antique blacksmithing and tinsmithing tools from attics, barns and estate sales, and putting them back in working hands.',
  body: `
<div class="wrap page-head">
  <h1>Tools built to last a lifetime, or three</h1>
</div>
<section class="wrap section" style="border-top:0;padding-top:1rem">
  <div class="two-col">
    <div>
      <p class="lede">Johnsen Family Antiques started with respect for the tradespeople who shaped American industry with their hands.</p>
      <p>For decades, the tools they relied on have been disappearing into attics, barn floors and estate sales. We travel the country buying antique blacksmithing and tinsmithing tools directly from estates, retired smiths and old hardware shops.</p>
      <p>We believe these tools belong in working hands, in the shops of craftspeople who appreciate quality that modern production tools rarely match.</p>
    </div>
    <div class="practices" style="grid-template-columns:1fr">
      <div><h3>We describe every flaw</h3><p>Condition is rated on a four-step scale, from Brand New to Heavily Used, and wear is written down, not hidden.</p></div>
      <div><h3>Provenance matters</h3><p>When we can, we record where a tool came from and who used it.</p></div>
      <div><h3>We pack to survive</h3><p>A tool that outlasted a century deserves to arrive in one piece.</p></div>
    </div>
  </div>
</section>`
}));

// ---------- CONTACT ----------
const faq = [
  ['How does checkout work?', `You inquire about a tool and we reply with an invoice that includes shipping and tax. We hold the tool for ${site.hold_hours} hours. Once your payment clears, we ship.`],
  ['Are the tools restored or cleaned?', 'No. Patina, scale and wear are part of a tool\'s history and value. We may lightly clean a piece for photographs, nothing more.'],
  ['Can I return something?', 'We describe each tool as accurately as we can. If one arrives significantly different from its description, contact us within 7 days and we will make it right.'],
  ['Do you ship outside the US?', 'Not at the moment. We ship to US addresses only.'],
  ['Can I ask you to find a specific tool?', 'Yes. Tell us what you are after and we will watch for it at estate sales and in shop lots.'],
  ['What does "plus freight" mean?', 'Anvils, swage blocks and other heavy iron cannot be priced for shipping until we have your address and a carrier quote. We include the freight in your invoice before you commit.']
];
write('contact/index.html', page({
  depth: 1, current: 'contact',
  title: 'Contact, shipping and questions | Johnsen Family Antiques',
  desc: 'How to buy, how shipping works, and answers to common questions. Ask us about a tool or request one.',
  body: `
<div class="wrap page-head">
  <h1>Contact us</h1>
  <p class="lede">Ask about a tool, a shipment, or something you would like us to find.</p>
</div>
<div class="wrap" style="padding-bottom:3rem">
  <div class="two-col" style="align-items:start">
    <form class="panel form-grid js-inquiry" novalidate data-subject="Question from the website">
      <h2>Send a message</h2>
      <div class="field"><label for="c-name">Your name</label><input id="c-name" name="name" autocomplete="name" required></div>
      <div class="field"><label for="c-email">Your email</label><input id="c-email" name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="c-note">Your message</label><textarea id="c-note" name="note" required></textarea></div>
      <button class="btn" type="submit">Send message</button>
      <p class="status" role="status" aria-live="polite" hidden></p>
    </form>
    <div>
      <p class="lede">Or email us directly at <a class="js-email" data-user="${site.email_user}" data-domain="${site.email_domain}" href="#">our email address</a>.</p>
      <p>We reply within a day, usually sooner.</p>
    </div>
  </div>
</div>
<section class="section" id="how-buying-works" aria-labelledby="hbw">
  <div class="wrap">
    <h2 id="hbw">How buying works</h2>
    <ol class="steps">
      <li><h3>Ask about a tool</h3><p>Use the form on its page. Include your ZIP code so we can work out shipping.</p></li>
      <li><h3>We send an invoice</h3><p>It lists the price, shipping and tax. We hold the tool for ${site.hold_hours} hours.</p></li>
      <li><h3>You pay, we ship</h3><p>Payment details come with the invoice. Once it clears, we pack and ship with tracking.</p></li>
    </ol>
  </div>
</section>
<section class="section" id="shipping" aria-labelledby="ship">
  <div class="wrap two-col">
    <div>
      <h2 id="ship">Shipping and terms</h2>
      <ul class="terms">
        <li>We ship to US addresses only. Shipping is quoted per order.</li>
        <li>Heavy or oversized items (about 200 lb and up) need a freight quote.</li>
        <li>${esc(site.tax_note)}.</li>
        <li>Nothing is paid on this website. You pay the invoice we send.</li>
      </ul>
    </div>
  </div>
</section>
<section class="section" id="faq" aria-labelledby="faqh">
  <div class="wrap" style="max-width:52rem;margin:0 auto">
    <h2 id="faqh">Questions</h2>
    ${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}
  </div>
</section>`
}));

// ---------- 404 + assets ----------
write('404.html', page({
  depth: 0, current: '',
  title: 'Page not found | Johnsen Family Antiques',
  desc: 'That page does not exist.',
  body: `<div class="wrap page-head"><h1>Page not found</h1><p class="lede">That page is not here. Try the <a href="shop/index.html">shop</a> or go back to the <a href="index.html">home page</a>.</p></div>`
}));
write('img/texture.svg', textureSvg());
console.log(`Built ${products.length} tool pages and 6 other pages.`);
