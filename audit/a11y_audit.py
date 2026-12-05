#!/usr/bin/env python3
"""
Accessibility audit for the Johnsen Family Antiques website (WCAG 2.2 level AA).

USAGE
    python3 audit/a11y_audit.py                 # audits ../index.html
    python3 audit/a11y_audit.py path/to/index.html

Writes audit/audit-report.md and audit/audit-report.json next to this script and
exits with code 1 if anything FAILS, so it can be re-run after every change.

REQUIRES
    pip install playwright pillow && playwright install chromium

WHAT IT CHECKS
  Contrast (1.4.3, 1.4.11)
    Every visible piece of text in BOTH dark and light mode, on every page, in the
    product modal (with the inquiry form open and submitted), the sold-item modal,
    the admin panel, the toast, and a phone-width layout with the mobile menu open.
    Backgrounds are measured from real rendered pixels: all text is hidden, a
    screenshot is taken, and the pixels behind each word are sampled. That handles
    gradients, overlays and sibling-positioned backgrounds that pure CSS lookups miss.
    Also: placeholder text, typed-in text, and the border of form fields.
  Structure and keyboard
    lang/title/landmarks, skip link, duplicate ids, form labels, control names,
    autocomplete hints, heading order, tap-target size (2.5.8), reflow at 320px (1.4.10),
    prefers-reduced-motion (2.3.3), visible focus ring + its contrast (2.4.7, 2.4.11),
    mouse-only controls, Enter/Space on custom controls (2.1.1), focusable-but-invisible
    controls, and JavaScript errors.
"""
import io
import json
import math
import pathlib
import re
import sys
from collections import OrderedDict

from PIL import Image
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
DEFAULT_HTML = HERE.parent / "index.html"

DESKTOP = {"width": 1280, "height": 900}
TALL = {"width": 1280, "height": 2400}
PHONE = {"width": 390, "height": 844}
PHONE_TALL = {"width": 390, "height": 2600}
REFLOW = {"width": 320, "height": 640}

PAGES = ["home", "shop", "sold", "about", "contact"]

# ---------------------------------------------------------------- colour maths
def _lin(c):
    c /= 255.0
    return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4


def lum(rgb):
    r, g, b = rgb[:3]
    return 0.2126 * _lin(r) + 0.7152 * _lin(g) + 0.0722 * _lin(b)


def ratio(a, b):
    la, lb = lum(a), lum(b)
    if la < lb:
        la, lb = lb, la
    return (la + 0.05) / (lb + 0.05)


def blend(fg, alpha, bg):
    return tuple(fg[i] * alpha + bg[i] * (1 - alpha) for i in range(3))


def hexc(rgb):
    return "#%02x%02x%02x" % tuple(int(round(max(0, min(255, v)))) for v in rgb[:3])


def is_large(size, weight):
    return size >= 24 or (size >= 18.66 and weight >= 700)


# ---------------------------------------------------------------- page scripts
FREEZE_CSS = """
*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}
.animate-in{opacity:1!important;transform:none!important}
"""

HIDE_TEXT_CSS = """
*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;
  text-shadow:none!important;caret-color:transparent!important}
::placeholder{color:transparent!important;-webkit-text-fill-color:transparent!important}
svg text{fill:transparent!important}
"""

JS_HELPERS = r"""
const lab = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') +
  [...e.classList].slice(0, 2).map(c => '.' + c).join('');
const path = e => { const parts = [lab(e)]; let p = e.parentElement, n = 0;
  while (p && n < 2 && p !== document.body) { parts.unshift(lab(p)); p = p.parentElement; n++; }
  return parts.join(' > '); };
const parse = s => { const m = (s || '').match(/rgba?\(([^)]+)\)/); if (!m) return null;
  const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number);
  return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
const opChain = el => { let o = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement)
  o *= parseFloat(getComputedStyle(e).opacity); return o; };
const vis = el => { const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
"""

COLLECT_JS = "(viewportOnly) => {" + JS_HELPERS + r"""
  const texts = [], controls = [];
  const clippedAway = (el, cx, cy) => {   // scrolled/clipped out of view by an overflow container?
    for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const o = getComputedStyle(a);
      if (o.overflowX === 'visible' && o.overflowY === 'visible') continue;
      const r = a.getBoundingClientRect();
      if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return true;
    }
    return false;
  };
  const covered = (el, cx, cy) => {   // is something else painted on top of this point?
    if (cx < 0 || cy < 0 || cx >= innerWidth || cy >= innerHeight) return false;
    const top = document.elementsFromPoint(cx, cy).find(s => opChain(s) >= 0.05);
    return !!(top && !(top === el || el.contains(top) || top.contains(el)));
  };
  const byEl = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const n = walker.currentNode;
    if (!/[A-Za-z0-9]/.test(n.nodeValue)) continue;
    const p = n.parentElement;
    if (!p || p.closest('svg,script,style,noscript,option,template,select,textarea')) continue;
    const cs = getComputedStyle(p);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = document.createRange(); r.selectNodeContents(n);
    const rects = [...r.getClientRects()].filter(q => q.width > 1 && q.height > 1);
    if (!rects.length) continue;
    let e = byEl.get(p); if (!e) { e = { rects: [], text: '' }; byEl.set(p, e); }
    e.rects.push(...rects); e.text += n.nodeValue;
  }
  for (const [el, e] of byEl) {
    const op = opChain(el); if (op < 0.05) continue;
    const x0 = Math.min(...e.rects.map(q => q.left)), y0 = Math.min(...e.rects.map(q => q.top));
    const x1 = Math.max(...e.rects.map(q => q.right)), y1 = Math.max(...e.rects.map(q => q.bottom));
    if (x1 <= 0 || x0 >= innerWidth) continue;
    if (viewportOnly && (y0 < 0 || y1 > innerHeight || x0 < 0 || x1 > innerWidth)) continue;   // not fully on screen in this capture
    const eb = el.getBoundingClientRect();
    if (eb.width <= 2 || eb.height <= 2) continue;          // visually-hidden helper text
    if (clippedAway(el, (x0 + x1) / 2, (y0 + y1) / 2)) continue;
    if (covered(el, (x0 + x1) / 2, (y0 + y1) / 2)) continue;  // hidden under a modal backdrop etc.
    const cs = getComputedStyle(el), col = parse(cs.color); if (!col) continue;
    texts.push({ kind: 'text', sel: path(el), text: e.text.trim().replace(/\s+/g, ' ').slice(0, 48),
      fg: col, op, size: parseFloat(cs.fontSize), weight: parseInt(cs.fontWeight) || 400,
      rect: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
      disabled: !!el.closest('button:disabled,[disabled],[aria-disabled=true]') });
  }
  document.querySelectorAll('input,textarea,select').forEach(el => {
    if (['hidden', 'checkbox', 'radio', 'submit', 'button'].includes(el.type)) return;
    if (!vis(el) || opChain(el) < 0.05) return;
    const cs = getComputedStyle(el), b = el.getBoundingClientRect();
    if (viewportOnly && (b.top < 0 || b.bottom > innerHeight)) return;
    if (clippedAway(el, b.left + b.width / 2, b.top + b.height / 2)) return;
    if (covered(el, b.left + b.width / 2, b.top + b.height / 2)) return;
    const pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0;
    const pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
    const rect = { x: b.left + pl + 1, y: b.top + pt + 1,
      w: Math.max(4, Math.min(b.width - pl - pr - 2, el.tagName === 'SELECT' ? 140 : 9999)),
      h: Math.max(4, Math.min(b.height - pt - pb - 2, 26)) };
    const fg = parse(cs.color);
    const shown = el.tagName === 'SELECT' ? (el.selectedOptions[0] || {}).text || '' : (el.value || '');
    if (shown && fg) texts.push({ kind: 'value', sel: path(el), text: shown.slice(0, 30), fg, op: opChain(el),
      size: parseFloat(cs.fontSize), weight: parseInt(cs.fontWeight) || 400, rect, disabled: el.disabled });
    if (!el.value && el.placeholder) {
      const pc = parse(getComputedStyle(el, '::placeholder').color);
      if (pc) texts.push({ kind: 'placeholder', sel: path(el) + '::placeholder', text: el.placeholder.slice(0, 40),
        fg: pc, op: opChain(el), size: parseFloat(cs.fontSize), weight: 400, rect, disabled: false });
    }
    controls.push({ sel: path(el), border: parse(cs.borderTopColor), bw: parseFloat(cs.borderTopWidth) || 0,
      rect: { x: b.left, y: b.top, w: b.width, h: b.height } });
  });
  return { texts, controls };
}"""

STRUCT_JS = "() => {" + JS_HELPERS + r"""
  const issues = [];
  const add = (id, sev, msg, el) => issues.push({ id, sev, msg, el: el ? path(el) : '' });
  if (!document.documentElement.lang) add('lang', 'fail', '<html> has no lang attribute');
  if (!document.title.trim()) add('title', 'fail', 'Document has no <title>');
  const vp = document.querySelector('meta[name=viewport]');
  if (vp && /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/.test(vp.content))
    add('zoom', 'fail', 'Viewport meta blocks pinch-zoom');
  if (!document.querySelector('main')) add('landmark-main', 'fail', 'No <main> landmark');
  if (!document.querySelector('footer')) add('landmark-footer', 'warn', 'No <footer> landmark');
  const ids = {}; document.querySelectorAll('[id]').forEach(e => ids[e.id] = (ids[e.id] || 0) + 1);
  Object.entries(ids).filter(([k, v]) => v > 1).forEach(([k, v]) =>
    add('dup-id', 'warn', 'id="' + k + '" is used ' + v + ' times (ids must be unique)'));
  document.querySelectorAll('input,select,textarea').forEach(el => {
    if (['hidden', 'submit', 'button'].includes(el.type)) return;
    const named = (el.labels && el.labels.length) || el.getAttribute('aria-label') ||
      el.getAttribute('aria-labelledby') || el.title;
    if (!named) add('no-label', 'fail', 'Form field has no label', el);
    const lbl = ((el.labels && el.labels[0] && el.labels[0].textContent) || '').toLowerCase();
    const want = el.type === 'email' ? 'email' : el.type === 'tel' ? 'tel' :
      /full name|^name/.test(lbl) ? 'name' : null;
    if (want && !el.getAttribute('autocomplete'))
      add('autocomplete', 'fail', 'Personal-data field is missing autocomplete="' + want + '" (1.3.5)', el);
  });
  document.querySelectorAll('a[href],button,[role=button],[role=link]').forEach(el => {
    if (!vis(el)) return;
    const name = (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') ||
      el.innerText || el.textContent || el.title || '').trim();
    if (!name) add('no-name', 'fail', 'Link/button has no accessible name', el);
    if (el.tagName === 'A' && el.getAttribute('href') === '#')
      add('hash-link', 'warn', 'Link uses href="#" (no real destination without JS)', el);
  });
  document.querySelectorAll('img:not([alt])').forEach(el => add('img-alt', 'fail', 'Image has no alt', el));
  const native = new Set(['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY', 'LABEL', 'OPTION']);
  document.querySelectorAll('body *').forEach(el => {
    if (!vis(el) || native.has(el.tagName)) return;
    const cs = getComputedStyle(el);
    if (cs.cursor !== 'pointer' || el.closest('a,button') || el.querySelector('a,button')) return;
    if (el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer') return;
    if (!(el.hasAttribute('tabindex') && el.tabIndex >= 0))
      add('mouse-only', 'fail', 'Clickable element cannot be reached with the keyboard (no tabindex)', el);
    else if (!el.getAttribute('role'))
      add('no-role', 'fail', 'Clickable custom control has no role', el);
  });
  document.querySelectorAll('[role=button],[role=link],a[href],button').forEach(el => {
    if (el.querySelector('a[href],button,input,select,textarea,[role=button]'))
      add('nested-interactive', 'fail', 'A control contains another control (breaks screen readers and keyboards)', el);
  });
  if (/\[email(\s|\u00a0)protected\]/.test(document.body.innerText) || document.querySelector('[data-cfemail]'))
    add('cf-email', 'fail', 'Email address was replaced by an "[email protected]" placeholder');
  document.querySelectorAll('script[src^="/"]').forEach(e =>
    add('bad-script', 'fail', 'Script loads from a root-relative path that will not exist locally: ' + e.getAttribute('src')));
  const looping = document.getAnimations().filter(a => a.playState === 'running' && a.effect &&
    a.effect.getComputedTiming().iterations === Infinity);
  if (looping.length && !document.querySelector('[data-motion-toggle]'))
    add('motion', 'fail', 'Looping animation has no pause control (2.2.2)');
  let rm = false;
  for (const ss of document.styleSheets) { try { for (const r of ss.cssRules)
    if (r.media && /prefers-reduced-motion/.test(r.media.mediaText)) rm = true; } catch (e) {} }
  if (!rm) add('reduced-motion', 'fail', 'No @media (prefers-reduced-motion) rule - animations cannot be turned off');
  return issues;
}"""

HEADINGS_JS = "() => {" + JS_HELPERS + r"""
  return [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(vis)
    .map(h => ({ lvl: parseInt(h.tagName[1]), text: h.textContent.trim().slice(0, 40) }));
}"""

TARGETS_JS = "() => {" + JS_HELPERS + r"""
  const sel = 'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[tabindex="0"]';
  return [...document.querySelectorAll(sel)].filter(vis).filter(e => opChain(e) > 0.05).map(e => {
    const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    const inline = e.tagName === 'A' && cs.display === 'inline' && e.closest('p,li') && e.parentElement.childNodes.length > 1;
    return { sel: path(e), x: r.left, y: r.top, w: r.width, h: r.height, inline, native: e.tagName };
  });
}"""

OVERFLOW_JS = "() => {" + JS_HELPERS + r"""
  const w = document.documentElement.clientWidth;
  const bad = [...document.querySelectorAll('body *')].filter(e => vis(e) && e.getBoundingClientRect().right > w + 1
    && !e.closest('svg') && getComputedStyle(e).position !== 'fixed')
    .slice(0, 3).map(path);
  return { scrollW: document.documentElement.scrollWidth, clientW: w, bad };
}"""

ACTIVE_JS = "() => {" + JS_HELPERS + r"""
  const e = document.activeElement;
  if (!e || e === document.body || e === document.documentElement) return null;
  if (e.dataset.auditSeen) return { done: true };
  e.dataset.auditSeen = '1';
  const cs = getComputedStyle(e);
  const layers = []; for (let n = e.parentElement; n; n = n.parentElement) {
    const c = parse(getComputedStyle(n).backgroundColor); if (c && c[3] > 0) layers.push(c); }
  let bg = [255, 255, 255]; layers.reverse().forEach(c => { bg = bg.map((v, i) => c[i] * c[3] + v * (1 - c[3])); });
  const r = e.getBoundingClientRect();
  return { sel: path(e), outlineStyle: cs.outlineStyle, outlineWidth: parseFloat(cs.outlineWidth) || 0,
    outlineColor: parse(cs.outlineColor), boxShadow: cs.boxShadow, bg, op: opChain(e),
    pe: cs.pointerEvents, w: r.width, h: r.height };
}"""

MARK_CUSTOM_JS = "() => {" + JS_HELPERS + r"""
  const native = new Set(['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY', 'LABEL', 'OPTION']);
  const seen = new Set(), out = [];
  document.querySelectorAll('body *').forEach(el => {
    if (!vis(el) || native.has(el.tagName)) return;
    const pointer = getComputedStyle(el).cursor === 'pointer';
    const role = el.getAttribute('role') === 'button';
    if (!pointer && !role) return;
    if (el.closest('a,button') || el.querySelector('a,button')) return;
    if (el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer' && !role) return;
    const key = lab(el); if (seen.has(key)) return; seen.add(key);
    const i = out.length; el.setAttribute('data-audit-kb', i);
    out.push({ i, sel: path(el), tabbable: el.hasAttribute('tabindex') && el.tabIndex >= 0 });
  });
  return out;
}"""

SIGNATURE_JS = """() => [
  (document.querySelector('.page.active') || {}).id || '',
  (document.getElementById('product-modal') || {innerHTML: ''}).innerHTML.length,
  (document.getElementById('nav-links') || {}).className || '',
  document.body.className].join('|')"""


# ---------------------------------------------------------------- helpers
class Audit:
    def __init__(self, url):
        self.url = url
        self.contrast = OrderedDict()   # key -> group
        self.boundary = OrderedDict()
        self.issues = OrderedDict()     # (id, msg, el) -> dict
        self.js_errors = set()
        self.notes = []

    # -- recording
    def add_issue(self, cat, sev, msg, el="", where=""):
        key = (cat, msg, el)
        g = self.issues.setdefault(key, {"cat": cat, "sev": sev, "msg": msg, "el": el, "where": []})
        if where and where not in g["where"]:
            g["where"].append(where)

    def add_contrast(self, theme, where, t, bg_hex, r, need):
        key = (theme, t["sel"], hexc(t["fg"]), t["kind"])
        g = self.contrast.get(key)
        if g is None:
            g = {"theme": theme, "sel": t["sel"], "text": t["text"], "fg": hexc(t["fg"]), "bg": bg_hex,
                 "ratio": r, "need": need, "kind": t["kind"], "size": t["size"], "where": [], "count": 0}
            self.contrast[key] = g
        g["count"] += 1
        if where not in g["where"]:
            g["where"].append(where)
        if r < g["ratio"]:
            g["ratio"], g["bg"] = r, bg_hex


def sample(img, x, y, w, h, maxn=400):
    W, H = img.size
    x0, y0 = max(0, int(x)), max(0, int(y))
    x1, y1 = min(W, int(math.ceil(x + w))), min(H, int(math.ceil(y + h)))
    if x1 <= x0 or y1 <= y0:
        return []
    step = max(1, int(math.sqrt(((x1 - x0) * (y1 - y0)) / maxn)))
    px = img.load()
    return [px[i, j] for j in range(y0, y1, step) for i in range(x0, x1, step)]


def run_state_contrast(audit, page, theme, where, full):
    page.wait_for_timeout(1200)   # let smooth-scroll / focus changes settle before measuring
    data = page.evaluate(COLLECT_JS, not full)
    page.add_style_tag(content=HIDE_TEXT_CSS).evaluate("e => e.id = '__hide'")
    png = page.screenshot(full_page=full)
    page.evaluate("document.getElementById('__hide').remove()")
    img = Image.open(io.BytesIO(png)).convert("RGB")

    for t in data["texts"]:
        if t["disabled"]:
            continue
        px = sample(img, **t["rect"])
        if not px:
            continue
        alpha = t["fg"][3] * t["op"]
        ratios = sorted(ratio(blend(t["fg"], alpha, p), p) for p in px)
        r = ratios[int(len(ratios) * 0.2)]
        med = sorted(px, key=lum)[len(px) // 2]
        need = 3.0 if is_large(t["size"], t["weight"]) else 4.5
        if r < need:
            audit.add_contrast(theme, where, t, hexc(med), r, need)

    for c in data["controls"]:
        if not c["border"]:
            continue
        b = c["rect"]
        outer = sample(img, b["x"] - 7, b["y"] + b["h"] / 2 - 1, 4, 3, 30) or sample(img, b["x"] + b["w"] / 2, b["y"] - 7, 4, 3, 30)
        inner = sample(img, b["x"] + b["w"] / 2, b["y"] + b["h"] / 2, 6, 3, 30)
        if not outer or not inner:
            continue
        o = sorted(outer, key=lum)[len(outer) // 2]
        i = sorted(inner, key=lum)[len(inner) // 2]
        bc = blend(c["border"], c["border"][3], o) if c["bw"] > 0 else o
        r_border = ratio(bc, o) if c["bw"] > 0 else 1.0
        r_fill = ratio(i, o)
        best = max(r_border, r_fill)
        if best < 3.0:
            key = (theme, c["sel"])
            g = audit.boundary.setdefault(key, {"theme": theme, "sel": c["sel"], "border": hexc(bc),
                                                "outer": hexc(o), "fill": hexc(i), "ratio": best, "where": []})
            g["ratio"] = min(g["ratio"], best)
            if where not in g["where"]:
                g["where"].append(where)


def safe(audit, where, fn):
    try:
        return fn()
    except Exception as e:  # noqa: BLE001
        msg = str(e).split("\n")[0][:240]
        audit.js_errors.add(f"{where}: {msg}")
        return None


def load(audit, page, url, theme, vp, check_persist=False, freeze=True):
    page.set_viewport_size(vp)
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_timeout(200)
    has_light = page.evaluate("document.body.classList.contains('light-mode')")
    if check_persist and has_light != (theme == "light"):
        audit.add_issue("theme", "fail", f"Saved '{theme}' theme preference was not applied on page load", "", theme)
    page.evaluate("t => document.body.classList.toggle('light-mode', t === 'light')", theme)
    if freeze:
        page.add_style_tag(content=FREEZE_CSS)


def go(audit, page, name, where=""):
    safe(audit, f"navigateTo('{name}') [{where}]", lambda: page.evaluate(f"navigateTo('{name}')"))
    page.evaluate("document.querySelectorAll('.reveal').forEach(e => e.classList.add('visible')); window.scrollTo(0, 0)")


# ---------------------------------------------------------------- states
def build_states(audit):
    S = []

    def add(name, vp, fn, full=True):
        S.append({"name": name, "vp": vp, "fn": fn, "full": full})

    for p in PAGES:
        add(f"{p} page", DESKTOP, lambda pg, p=p: go(audit, pg, p, p))

    def scrolled(p):
        def fn(pg):
            go(audit, pg, p, p)
            pg.evaluate("document.getElementById('nav').classList.add('scrolled')")
        return fn
    add("home (nav after scrolling)", DESKTOP, scrolled("home"))
    add("shop (nav after scrolling)", DESKTOP, scrolled("shop"))

    def modal_inquiry(pg):
        go(audit, pg, "shop", "modal")
        safe(audit, "openModal", lambda: pg.evaluate("openModal(PRODUCTS[0])"))
        pg.click("#inquiry-toggle-btn")
        pg.fill("#inq-name", "Test Person")
        pg.fill("#inq-email", "test@example.com")
        pg.select_option("#inq-state", "Texas")
        pg.click("#inquiry-submit-btn")
    add("product modal + inquiry form (submitted)", TALL, modal_inquiry, full=False)

    def modal_empty_form(pg):
        go(audit, pg, "shop", "modal")
        safe(audit, "openModal", lambda: pg.evaluate("openModal(PRODUCTS[0])"))
        pg.click("#inquiry-toggle-btn")
    add("product modal + inquiry form (empty)", TALL, modal_empty_form, full=False)

    def modal_sold(pg):
        go(audit, pg, "sold", "sold modal")
        safe(audit, "openModal", lambda: pg.evaluate("openModal(PRODUCTS.find(p => p.sold))"))
    add("sold item modal", TALL, modal_sold, full=False)

    def admin(pg):
        go(audit, pg, "home", "admin")
        safe(audit, "admin", lambda: pg.evaluate(
            "document.getElementById('admin-overlay').style.display='block'; buildAdminForm()"))
    add("admin panel", TALL, admin, full=False)

    def toast(pg):
        go(audit, pg, "contact", "toast")
        pg.evaluate("const t=document.getElementById('toast'); t.textContent='Please fill in all required fields.'; t.classList.add('show')")
    add("toast message", DESKTOP, toast, full=False)

    def contact_ok(pg):
        go(audit, pg, "contact", "contact success")
        pg.evaluate("document.getElementById('contact-form').style.display='none'; document.getElementById('contact-success').classList.add('show')")
    add("contact form success", DESKTOP, contact_ok)

    for p in ["home", "shop", "about", "contact"]:
        add(f"{p} page (phone)", PHONE, lambda pg, p=p: go(audit, pg, p, p + " phone"))

    def menu(pg):
        go(audit, pg, "home", "menu")
        pg.evaluate("document.getElementById('nav-links').classList.add('mobile-open')")
    add("mobile menu open (phone)", PHONE, menu, full=False)

    def modal_phone(pg):
        go(audit, pg, "shop", "modal phone")
        safe(audit, "openModal", lambda: pg.evaluate("openModal(PRODUCTS[0])"))
        pg.click("#inquiry-toggle-btn")
    add("product modal (phone)", PHONE_TALL, modal_phone, full=False)
    return S


# ---------------------------------------------------------------- other checks
def check_headings(audit, page, url, theme):
    for p in PAGES:
        load(audit, page, url, theme, DESKTOP)
        go(audit, page, p, "headings")
        hs = page.evaluate(HEADINGS_JS)
        if not any(h["lvl"] == 1 for h in hs):
            audit.add_issue("headings", "warn", f"'{p}' page has no <h1>", "", p)
        if sum(1 for h in hs if h["lvl"] == 1) > 1:
            audit.add_issue("headings", "warn", f"'{p}' page has more than one <h1>", "", p)
        prev = 0
        for h in hs:
            if prev and h["lvl"] > prev + 1:
                audit.add_issue("headings", "warn",
                                f"Heading level jumps from h{prev} to h{h['lvl']} (\"{h['text']}\")", "", p)
            prev = h["lvl"]


def check_targets(audit, page, url, theme, vp, label):
    for p in PAGES:
        load(audit, page, url, theme, vp)
        go(audit, page, p, "targets")
        if vp is PHONE:
            page.evaluate("document.getElementById('nav-links').classList.remove('mobile-open')")
        ts = page.evaluate(TARGETS_JS)
        for t in ts:
            if t["w"] >= 24 and t["h"] >= 24:
                continue
            if t["inline"]:
                continue
            cx, cy = t["x"] + t["w"] / 2, t["y"] + t["h"] / 2
            clash = False
            for o in ts:
                if o is t:
                    continue
                nx = max(o["x"], min(cx, o["x"] + o["w"]))
                ny = max(o["y"], min(cy, o["y"] + o["h"]))
                if math.hypot(nx - cx, ny - cy) < 12:
                    clash = True
                    break
            if clash:
                audit.add_issue("targets", "fail",
                                f"Tap target is only {t['w']:.0f}x{t['h']:.0f}px and too close to another target (needs 24x24)",
                                t["sel"], f"{p} {label}")


def check_reflow(audit, page, url, theme):
    for p in PAGES:
        load(audit, page, url, theme, REFLOW)
        go(audit, page, p, "reflow")
        r = page.evaluate(OVERFLOW_JS)
        if r["scrollW"] > r["clientW"] + 1:
            audit.add_issue("reflow", "fail",
                            f"Page scrolls sideways at 320px wide ({r['scrollW']}px content in {r['clientW']}px) (1.4.10)",
                            ", ".join(r["bad"]), p)


def check_structure_live(audit, page, url, theme):
    """Structure checks that need animations to be running (no freeze)."""
    load(audit, page, url, theme, DESKTOP, freeze=False)
    go(audit, page, "home", "live")
    page.wait_for_timeout(300)
    for i in page.evaluate(STRUCT_JS):
        if i["id"] == "motion":
            audit.add_issue(i["id"], i["sev"], i["msg"], i["el"], "home")


def check_structure(audit, page, url, theme):
    load(audit, page, url, theme, DESKTOP)
    go(audit, page, "home", "structure")
    for i in page.evaluate(STRUCT_JS):
        audit.add_issue(i["id"], i["sev"], i["msg"], i["el"], "home")
    # dynamic UI: modal + admin built on demand
    safe(audit, "openModal", lambda: page.evaluate("openModal(PRODUCTS[0])"))
    for i in page.evaluate(STRUCT_JS):
        audit.add_issue(i["id"], i["sev"], i["msg"], i["el"], "product modal")
    safe(audit, "admin", lambda: page.evaluate(
        "closeModal(); document.getElementById('admin-overlay').style.display='block'; buildAdminForm()"))
    for i in page.evaluate(STRUCT_JS):
        audit.add_issue(i["id"], i["sev"], i["msg"], i["el"], "admin panel")
    # skip link
    load(audit, page, url, theme, DESKTOP)
    page.keyboard.press("Tab")
    first = page.evaluate("(() => { const e = document.activeElement; return e ? ((e.innerText || '') + ' ' + (e.getAttribute('href') || '')).toLowerCase() : ''; })()")
    if "skip" not in first:
        audit.add_issue("skip-link", "fail", "First Tab stop is not a 'Skip to main content' link (2.4.1)", "", "home")


def tab_through(audit, page, url, theme, label, after_modal=False, pg_name="home"):
    load(audit, page, url, theme, DESKTOP)
    go(audit, page, "shop" if after_modal else pg_name, "focus")
    if after_modal:
        safe(audit, "modal open/close", lambda: page.evaluate("openModal(PRODUCTS[0]); closeModal()"))
        page.wait_for_timeout(450)
    for _ in range(160):
        page.keyboard.press("Tab")
        a = page.evaluate(ACTIVE_JS)
        if a is None or a.get("done"):
            break
        if a["op"] < 0.05 or a["pe"] == "none" or a["w"] < 1:
            audit.add_issue("invisible-focus", "fail",
                            "Keyboard focus lands on a control that is invisible (hidden modal contents?) (2.4.3/2.4.7)",
                            a["sel"], label)
            continue
        if after_modal:
            continue
        no_outline = a["outlineStyle"] == "none" or a["outlineWidth"] == 0
        if no_outline and a["boxShadow"] == "none":
            audit.add_issue("focus-visible", "fail", "No visible keyboard focus indicator (2.4.7)", a["sel"], f"{label} {theme}")
        elif a["outlineStyle"] != "auto" and a["outlineColor"]:
            oc = a["outlineColor"]
            r = ratio(blend(oc, oc[3], a["bg"]), a["bg"])
            if r < 3.0:
                audit.add_issue("focus-contrast", "fail",
                                f"Focus ring contrast is {r:.2f}:1 against its background (needs 3:1) (1.4.11)",
                                a["sel"], f"{label} {theme}")


def check_modal_focus(audit, page, url, theme):
    load(audit, page, url, theme, DESKTOP)
    go(audit, page, "shop", "modal focus")
    sel = ".page.active .product-card:not(.sold) .product-cta"
    try:
        page.focus(sel, timeout=2000)
        page.evaluate("document.querySelector('%s').setAttribute('data-audit-opener','1')" % sel)
        page.keyboard.press("Enter")
        page.wait_for_timeout(150)
    except Exception:  # noqa: BLE001
        audit.add_issue("modal-focus", "fail", "Could not open the product dialog with the keyboard", "", "shop")
        return
    inside = page.evaluate("!!(document.activeElement && document.activeElement.closest('#product-modal'))")
    if not inside:
        audit.add_issue("modal-focus", "fail", "Opening the product dialog does not move keyboard focus into it (2.4.3)", "", "shop")
    bg_inert = page.evaluate("(() => { const n = document.querySelector('main'); return !!(n && (n.inert || n.hasAttribute('inert'))); })()")
    if not bg_inert:
        audit.add_issue("modal-focus", "fail", "Page behind the dialog is still reachable by keyboard/screen reader while it is open", "", "shop")
    page.keyboard.press("Escape")
    page.wait_for_timeout(450)
    back = page.evaluate("!!(document.activeElement && document.activeElement.hasAttribute('data-audit-opener'))")
    if not back:
        audit.add_issue("modal-focus", "fail", "Closing the dialog does not return focus to the button that opened it (2.4.3)", "", "shop")


def check_reduced_motion(audit, page, url, theme):
    page.emulate_media(reduced_motion="reduce")
    load(audit, page, url, theme, DESKTOP, freeze=False)
    go(audit, page, "home", "reduced motion")
    page.wait_for_timeout(300)
    n = page.evaluate("document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations === Infinity).length")
    if n:
        audit.add_issue("reduced-motion", "fail", f"{n} looping animations still run when the visitor asks for reduced motion (2.3.3)", "", "home")
    page.emulate_media(reduced_motion="no-preference")


def check_static(audit, html_path):
    txt = pathlib.Path(html_path).read_text(errors="replace")
    if not txt.rstrip().lower().endswith("</html>"):
        audit.add_issue("truncated", "fail", "index.html does not end with </html> - the file is cut off, so trailing scripts never run", "", "file")
    if len(re.findall(r"<script\b", txt, re.I)) != len(re.findall(r"</script>", txt, re.I)):
        audit.add_issue("truncated", "fail", "Unbalanced <script> tags", "", "file")


def check_keyboard_ops(audit, page, url, theme):
    for vp, label, pages in ((DESKTOP, "desktop", ["home", "shop", "sold"]), (PHONE, "phone", ["home"])):
        for pg in pages:
            load(audit, page, url, theme, vp)
            go(audit, page, pg, "kb")
            marks = page.evaluate(MARK_CUSTOM_JS)
            for m in marks:
                if not m["tabbable"]:
                    continue  # already reported as mouse-only
                for keyname in ("Enter", "Space"):
                    load(audit, page, url, theme, vp)
                    go(audit, page, pg, "kb")
                    page.evaluate(MARK_CUSTOM_JS)
                    sel = f'[data-audit-kb="{m["i"]}"]'
                    before = page.evaluate(SIGNATURE_JS)
                    try:
                        page.focus(sel, timeout=1500)
                        page.keyboard.press(keyname)
                    except Exception:  # noqa: BLE001
                        continue
                    page.wait_for_timeout(120)
                    after = page.evaluate(SIGNATURE_JS)
                    if before == after:
                        audit.add_issue("keyboard", "fail",
                                        f"Custom control does nothing when {keyname} is pressed (2.1.1)",
                                        m["sel"], f"{pg} {label}")


# ---------------------------------------------------------------- report
def write_reports(audit, html_path):
    contrast = sorted(audit.contrast.values(), key=lambda g: (g["theme"], g["ratio"]))
    boundary = list(audit.boundary.values())
    issues = list(audit.issues.values())
    fails = [i for i in issues if i["sev"] == "fail"]
    warns = [i for i in issues if i["sev"] == "warn"]
    total_fail = len(contrast) + len(boundary) + len(fails) + len(audit.js_errors)

    (HERE / "audit-report.json").write_text(json.dumps(
        {"contrast": contrast, "form_boundaries": boundary, "issues": issues,
         "js_errors": sorted(audit.js_errors), "notes": audit.notes}, indent=2))

    L = []
    L.append("# Accessibility audit (WCAG 2.2 AA)\n")
    L.append(f"File: `{html_path}`\n")
    L.append("| Category | Failures |\n|---|---|")
    for th in ("dark", "light"):
        L.append(f"| Text contrast - {th} mode | {sum(1 for g in contrast if g['theme'] == th)} |")
    L.append(f"| Form-field boundary contrast | {len(boundary)} |")
    L.append(f"| Structure / keyboard / sizing | {len(fails)} |")
    L.append(f"| JavaScript errors | {len(audit.js_errors)} |")
    L.append(f"| Warnings (best practice) | {len(warns)} |")
    L.append(f"\n**Result: {'PASS' if total_fail == 0 else 'FAIL'}** ({total_fail} failing items)\n")

    if contrast:
        L.append("## Text contrast failures\n")
        L.append("| Mode | Element | Text | Text colour | Background | Ratio | Needs | Seen on |\n|---|---|---|---|---|---|---|---|")
        for g in contrast:
            L.append(f"| {g['theme']} | `{g['sel']}` | {g['text'] or ''} | {g['fg']} | {g['bg']} | "
                     f"{g['ratio']:.2f} | {g['need']} | {', '.join(g['where'][:3])}{'...' if len(g['where']) > 3 else ''} |")
    if boundary:
        L.append("\n## Form-field boundary contrast (needs 3:1)\n")
        L.append("| Mode | Field | Border | Page behind | Field fill | Best ratio |\n|---|---|---|---|---|---|")
        for g in boundary:
            L.append(f"| {g['theme']} | `{g['sel']}` | {g['border']} | {g['outer']} | {g['fill']} | {g['ratio']:.2f} |")
    for title, items in (("Structure / keyboard failures", fails), ("Warnings", warns)):
        if items:
            L.append(f"\n## {title}\n")
            for i in items:
                el = f" - `{i['el']}`" if i["el"] else ""
                wh = f" ({', '.join(i['where'][:4])})" if i["where"] else ""
                L.append(f"- **{i['cat']}**: {i['msg']}{el}{wh}")
    if audit.js_errors:
        L.append("\n## JavaScript errors\n")
        for e in sorted(audit.js_errors):
            L.append(f"- {e}")
    (HERE / "audit-report.md").write_text("\n".join(L) + "\n")
    return total_fail, len(warns), contrast, boundary, fails, warns


def main():
    html = pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else DEFAULT_HTML
    url = html.as_uri()
    audit = Audit(url)
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox"])
        for theme in ("dark", "light"):
            ctx = browser.new_context(viewport=DESKTOP, device_scale_factor=1)
            ctx.add_init_script(f"try{{localStorage.setItem('jfa-theme','{theme}')}}catch(e){{}}")
            ctx.route(re.compile(r"^(?!file:)"), lambda r: r.abort())
            page = ctx.new_page()
            page.on("pageerror", lambda e: audit.js_errors.add(f"page error: {str(e)[:240]}"))
            page.on("console", lambda m: audit.js_errors.add(f"console error: {m.text[:240]}")
                    if m.type == "error" and "Failed to load resource" not in m.text and "net::ERR" not in m.text else None)

            first = True
            for st in build_states(audit):
                print(f"[{theme}] {st['name']}", flush=True)
                load(audit, page, url, theme, st["vp"], check_persist=first)
                first = False
                safe(audit, st["name"], lambda: st["fn"](page))
                run_state_contrast(audit, page, theme, st["name"], st["full"])

            print(f"[{theme}] keyboard focus", flush=True)
            for pg_name in ("home", "shop", "sold", "about", "contact"):
                tab_through(audit, page, url, theme, pg_name, pg_name=pg_name)
            check_modal_focus(audit, page, url, theme)
            if theme == "dark":
                print("[dark] structure + sizing", flush=True)
                tab_through(audit, page, url, theme, "after closing modal", after_modal=True)
                check_static(audit, html)
                check_reduced_motion(audit, page, url, theme)
                check_structure_live(audit, page, url, theme)
                check_structure(audit, page, url, theme)
                check_headings(audit, page, url, theme)
                check_targets(audit, page, url, theme, DESKTOP, "desktop")
                check_targets(audit, page, url, theme, PHONE, "phone")
                check_reflow(audit, page, url, theme)
            print(f"[{theme}] keyboard operation of custom controls", flush=True)
            check_keyboard_ops(audit, page, url, theme)
            ctx.close()
        browser.close()

    total, nwarn, contrast, boundary, fails, warns = write_reports(audit, html)
    print("\n" + "=" * 60)
    print(f"Text contrast failures : dark {sum(1 for g in contrast if g['theme'] == 'dark')}, "
          f"light {sum(1 for g in contrast if g['theme'] == 'light')}")
    print(f"Field boundary failures: {len(boundary)}")
    print(f"Structure/keyboard     : {len(fails)}")
    print(f"JavaScript errors      : {len(audit.js_errors)}")
    print(f"Warnings               : {nwarn}")
    print(f"RESULT: {'PASS' if total == 0 else 'FAIL'}  -> {HERE / 'audit-report.md'}")
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    main()
