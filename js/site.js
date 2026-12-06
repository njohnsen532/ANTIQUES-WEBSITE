(function () {
  'use strict';
  var doc = document, root = doc.documentElement;
  var script = doc.currentScript;
  var EMAIL = script.dataset.emailUser + '@' + script.dataset.emailDomain; // assembled here so scrapers and proxies can't rewrite it
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(s, c) { return (c || doc).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || doc).querySelectorAll(s)); }

  /* ----- theme ----- */
  var toggle = $('#theme-toggle');
  function paintToggle() {
    var light = root.getAttribute('data-theme') === 'light';
    toggle.setAttribute('aria-pressed', light ? 'true' : 'false');
    toggle.textContent = light ? 'Dark mode' : 'Light mode';
  }
  toggle.addEventListener('click', function () {
    var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('jfa-theme', next); } catch (e) {}
    paintToggle();
  });
  paintToggle();

  /* ----- mobile menu ----- */
  var menuBtn = $('#menu-btn'), list = $('#nav-list');
  menuBtn.addEventListener('click', function () {
    var open = list.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  doc.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && list.classList.contains('open')) {
      list.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); menuBtn.focus();
    }
  });

  /* ----- email links ----- */
  $$('.js-email').forEach(function (a) {
    a.href = 'mailto:' + EMAIL; a.textContent = EMAIL;
  });

  /* ----- shop filters ----- */
  var grid = $('#grid');
  if (grid) {
    var items = $$('.tool', grid);
    var pills = $$('#craft-pills .pill');
    var q = $('#q'), type = $('#type'), sort = $('#sort'), count = $('#count'), empty = $('#empty');
    $('#controls').hidden = false; // controls need JS, so they only appear when it runs
    var craft = 'all';
    var param = new URLSearchParams(location.search).get('craft');
    if (param && pills.some(function (p) { return p.dataset.craft === param; })) craft = param;

    function apply() {
      var term = q.value.trim().toLowerCase(), shown = 0;
      items.forEach(function (li) {
        var ok = (craft === 'all' || li.dataset.craft === craft) &&
                 (type.value === 'all' || li.dataset.type === type.value) &&
                 (!term || li.dataset.search.indexOf(term) !== -1);
        li.hidden = !ok; if (ok) shown++;
      });
      var sorted = items.slice().sort(function (a, b) {
        if (sort.value === 'low') return a.dataset.price - b.dataset.price;
        if (sort.value === 'high') return b.dataset.price - a.dataset.price;
        return b.dataset.added.localeCompare(a.dataset.added);
      });
      sorted.forEach(function (li) { grid.appendChild(li); });
      pills.forEach(function (p) { p.setAttribute('aria-pressed', p.dataset.craft === craft ? 'true' : 'false'); });
      count.textContent = shown === 1 ? '1 tool in stock' : shown + ' tools in stock';
      empty.hidden = shown !== 0;
    }
    pills.forEach(function (p) { p.addEventListener('click', function () { craft = p.dataset.craft; apply(); }); });
    [q, type, sort].forEach(function (el) { el.addEventListener('input', apply); });
    $('#reset').addEventListener('click', function () { craft = 'all'; q.value = ''; type.value = 'all'; apply(); q.focus(); });
    apply();
  }

  /* ----- home hero: swing the hammer up around the end of its handle and let it drop ----- */
  var hammer = $('.hero-art .hammer');
  if (hammer) {
    var svg = hammer.ownerSVGElement, anvil = $('.anvil-group', svg), sparks = $('.sparks', svg);
    var sparkEls = $$('.spark', svg);
    // The grip end stays put (CSS transform-origin 488px 131px); the angle is in degrees,
    // 0 = head resting on the anvil, bigger = head raised.
    var PX = 488, PY = 131, MAX = 85, LIFT = 50;
    var GRAV = 900, BOUNCE = 0.3, ARM = 145; // ARM: grip to head, in SVG units, for impact speed
    var a = 0, w = 0; // angle and angular speed (deg/s)
    var held = false, moved = false, mode = null, liftFrom = 0, liftT = 0, raf = 0, active = false;
    var grabA, grabP, lastT = 0;

    // The art is decorative until this script runs; now the hammer becomes a button.
    svg.removeAttribute('aria-hidden'); svg.removeAttribute('role');
    anvil.setAttribute('aria-hidden', 'true'); sparks.setAttribute('aria-hidden', 'true');
    hammer.setAttribute('tabindex', '0');
    hammer.setAttribute('role', 'button');
    hammer.setAttribute('aria-label', 'Swing the hammer down on the anvil');
    hammer.classList.add('is-grabbable');

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function pointerAngle(e) {
      var p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      return Math.atan2(p.y - PY, p.x - PX) * 180 / Math.PI;
    }
    function wrap(d) { return ((d + 540) % 360) - 180; }
    function render() { hammer.style.transform = 'rotate(' + a + 'deg)'; }
    function activate() {
      if (active) return;
      active = true;
      hammer.style.animation = 'none'; anvil.style.animation = 'none'; // stop the intro swing
    }

    function impact(v) {
      var s = Math.min(1, v / 1000);
      anvil.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(' + (1 + 5 * s) + 'px)', offset: 0.25 }, { transform: 'translateY(0)' }],
        { duration: 220, easing: 'ease-out' });
      if (v < 300) return;
      var k = 0.45 + 0.75 * s;
      sparkEls.forEach(function (el, i) {
        var cs = getComputedStyle(el);
        var dx = parseFloat(cs.getPropertyValue('--dx')) * k, dy = parseFloat(cs.getPropertyValue('--dy')) * k;
        el.animate([{ opacity: 1, transform: 'translate(0,0)' }, { opacity: 0, transform: 'translate(' + dx + 'px,' + dy + 'px)' }],
          { duration: 600 + i * 50, easing: 'ease-out' });
      });
    }

    function step(t) {
      var dt = Math.min(0.032, (t - lastT) / 1000 || 0.016);
      lastT = t;
      if (mode === 'lift') {
        liftT = Math.min(1, liftT + dt / 0.25);
        a = liftFrom + (LIFT - liftFrom) * (1 - Math.pow(1 - liftT, 3));
        if (liftT >= 1) { mode = 'fall'; w = 0; }
      } else if (mode === 'fall') {
        w -= GRAV * Math.cos(a * Math.PI / 180) * dt; // gravity pulls hardest when the handle is level
        a += w * dt;
        if (a > MAX) { a = MAX; w = Math.min(w, 0); }
        if (a <= 0) {
          a = 0;
          var v = -w * Math.PI / 180 * ARM;
          impact(v);
          if (v * BOUNCE > 90) w = -w * BOUNCE;
          else { w = 0; mode = null; }
        }
      }
      render();
      raf = mode ? requestAnimationFrame(step) : 0;
    }
    function run(m) {
      mode = m;
      if (reduceMotion) { a = 0; w = 0; mode = null; render(); return; }
      if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(step); }
    }
    function liftAndDrop() { activate(); liftFrom = a; liftT = 0; run('lift'); }

    hammer.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      activate();
      if (raf) { cancelAnimationFrame(raf); raf = 0; mode = null; } // catch it mid-swing
      held = true; moved = false; w = 0;
      hammer.classList.add('is-held');
      hammer.setPointerCapture(e.pointerId);
      grabA = a; grabP = pointerAngle(e); lastT = performance.now();
    });
    hammer.addEventListener('pointermove', function (e) {
      if (!held) return;
      var d = wrap(pointerAngle(e) - grabP), now = performance.now(), dt = Math.max(1, now - lastT) / 1000;
      if (Math.abs(d) > 1.5) moved = true;
      var na = clamp(grabA + d, 0, MAX);
      w = 0.6 * w + 0.4 * (na - a) / dt;
      a = na; lastT = now;
      render();
    });
    function release() {
      if (!held) return;
      held = false;
      hammer.classList.remove('is-held');
      if (!moved) { liftAndDrop(); return; } // a plain click or tap swings it for you
      if (performance.now() - lastT > 80) w = 0; // held still before letting go
      w = clamp(w, -900, 600);
      run('fall');
    }
    hammer.addEventListener('pointerup', release);
    hammer.addEventListener('pointercancel', release);
    hammer.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!mode) liftAndDrop(); }
    });
  }

  /* ----- inquiry and contact forms: open the visitor's email app with the message filled in ----- */
  $$('.js-inquiry').forEach(function (form) {
    var status = $('.status', form);
    function fail(field, msg) {
      field.setAttribute('aria-invalid', 'true');
      var id = field.id + '-err', err = doc.getElementById(id);
      if (!err) { err = doc.createElement('p'); err.className = 'err'; err.id = id; field.parentNode.appendChild(err); }
      err.textContent = msg; field.setAttribute('aria-describedby', id);
    }
    function clear(field) {
      field.removeAttribute('aria-invalid'); field.removeAttribute('aria-describedby');
      var err = doc.getElementById(field.id + '-err'); if (err) err.remove();
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var first = null;
      $$('input,textarea', form).forEach(function (f) {
        clear(f);
        var v = f.value.trim(), bad = '';
        if (f.required && !v) bad = 'Enter ' + (f.name === 'zip' ? 'your 5-digit ZIP code' : f.name === 'note' ? 'a message' : 'your ' + f.name) + '.';
        else if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) bad = 'Enter an email address like name@example.com.';
        else if (f.name === 'zip' && !/^\d{5}$/.test(v)) bad = 'Enter a 5-digit US ZIP code.';
        if (bad) { fail(f, bad); first = first || f; }
      });
      if (first) { first.focus(); return; }
      var d = {}; $$('input,textarea', form).forEach(function (f) { d[f.name] = f.value.trim(); });
      var subject = form.dataset.subject;
      var body = 'Name: ' + d.name + '\nEmail: ' + d.email + (d.zip ? '\nShip to ZIP: ' + d.zip : '') + '\n\n' + (d.note || '');
      location.href = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
      status.hidden = false;
      status.textContent = 'Your email app should open with this message ready to send. If it does not, email us at ' + EMAIL + '.';
    });
  });
})();
