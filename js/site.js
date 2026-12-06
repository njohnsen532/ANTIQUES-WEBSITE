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

  /* ----- hero hammer: drag it up, let go, it drops on the anvil (pinned at the handle end) ----- */
  var hammer = $('#hammer');
  if (hammer) {
    var svg = $('#hero-svg'), anvil = $('.anvil-group'), tools = $('#hammer-tools');
    var PX = 484, PY = 88, MAXA = 72 * Math.PI / 180;
    var REST = Math.atan2(160 - PY, 352 - PX);       // angle of the head from the pivot at rest
    var theta = 0, omega = 0, dragging = false, raf = 0, last = 0;
    tools.hidden = false;

    function setAngle(t) {
      theta = t;
      hammer.setAttribute('transform', 'rotate(' + (t * 180 / Math.PI).toFixed(2) + ' ' + PX + ' ' + PY + ')');
    }
    function endIntro() { hammer.classList.remove('intro'); }
    function pointer(e) {
      var pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      return pt.matrixTransform(svg.getScreenCTM().inverse());
    }
    function clampAngle(a) { return Math.max(0, Math.min(MAXA, a)); }

    function sparks(power) {
      if (reduceMotion) return;
      var n = Math.min(14, 4 + Math.round(power * 5));
      for (var i = 0; i < n; i++) {
        var c = doc.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('cx', 338 + (Math.random() * 30 - 15)); c.setAttribute('cy', 184);
        c.setAttribute('r', (1.5 + Math.random() * 2.5).toFixed(1)); c.setAttribute('fill', Math.random() > .5 ? '#f2b880' : '#ffd9a0');
        svg.appendChild(c);
        var ang = -Math.PI * (0.1 + Math.random() * 0.8), dist = 30 + Math.random() * 70 * Math.min(1.6, power);
        var dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist;
        var a = c.animate([
          { transform: 'translate(0,0)', opacity: 1 },
          { transform: 'translate(' + dx + 'px,' + dy + 'px)', opacity: 1, offset: .6 },
          { transform: 'translate(' + dx * 1.1 + 'px,' + (dy + 40) + 'px)', opacity: 0 }
        ], { duration: 600 + Math.random() * 400, easing: 'ease-out' });
        a.onfinish = (function (el) { return function () { el.remove(); }; })(c);
      }
      anvil.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(' + Math.min(7, 2 + power * 3) + 'px)', offset: .25 }, { transform: 'translateY(0)' }], { duration: 280, easing: 'ease-out' });
    }

    function step(now) {
      var dt = Math.min(0.03, (now - last) / 1000); last = now;
      omega -= 70 * Math.sin(theta + 0.25) * dt;           // gravity pulls the head down around the pivot
      setAngle(theta + omega * dt);
      if (theta <= 0) {
        var hit = -omega;
        setAngle(0);
        if (hit > 1.2) sparks(hit / 4);
        omega = hit > 1.5 ? hit * 0.28 : 0;                // small bounce, then it settles
        if (omega === 0) { raf = 0; return; }
      }
      raf = requestAnimationFrame(step);
    }
    function release() {
      if (reduceMotion) { setAngle(0); return; }
      last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(step);
    }

    hammer.addEventListener('pointerdown', function (e) {
      endIntro(); cancelAnimationFrame(raf); raf = 0; dragging = true; omega = 0;
      hammer.classList.add('dragging'); hammer.setPointerCapture(e.pointerId); e.preventDefault();
    });
    hammer.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var p = pointer(e), a = Math.atan2(p.y - PY, p.x - PX) - REST;
      while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
      setAngle(clampAngle(a));
    });
    function drop(e) {
      if (!dragging) return;
      dragging = false; hammer.classList.remove('dragging');
      try { hammer.releasePointerCapture(e.pointerId); } catch (x) {}
      omega = 0; release();
    }
    hammer.addEventListener('pointerup', drop);
    hammer.addEventListener('pointercancel', drop);

    // keyboard and button alternative: lift the hammer, then let it fall
    $('#strike-btn').addEventListener('click', function () {
      endIntro(); cancelAnimationFrame(raf); omega = 0;
      if (reduceMotion) { setAngle(0); return; }
      var from = theta, to = 60 * Math.PI / 180, t0 = performance.now(), dur = 450;
      (function lift(now) {
        var k = Math.min(1, (now - t0) / dur), ease = 1 - Math.pow(1 - k, 3);
        setAngle(from + (to - from) * ease);
        if (k < 1) requestAnimationFrame(lift); else release();
      })(t0);
    });
  }
})();
