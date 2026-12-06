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
})();
