/* Elbinsel Verkehrsbetriebe - Mitarbeiterportal */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var SESSION_KEY = 'evb-portal-id', READ_KEY = 'evb-portal-read', PREF_KEY = 'evb-portal-prefs';
  var DATA = null, GPS = null;
  var state = { month: null, stop: 0, von: null, bis: null, art: '', rday: '', rcat: '', rq: '' };

  // ---------------------------------------------------------------- Helfer
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function b64(s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function normalizeId(s) {
    var v = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return /^\d{8}$/.test(v) ? 'EVB' + v : v;
  }
  var WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  var MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function now() { return DATA.today; }
  function utc(iso) { var a = iso.split('-'); return new Date(Date.UTC(+a[0], +a[1] - 1, +a[2])); }
  function wd(iso) { return utc(iso).getUTCDay(); }
  function wds(iso) { return WD[wd(iso)].slice(0, 2); }
  function dmy(iso) { return iso.split('-').reverse().join('.'); }
  function dm(iso) { return dmy(iso).slice(0, 6); }
  function kw(iso) {
    var d = utc(iso); d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
  }
  function toMin(s) { var a = s.split(':'); return +a[0] * 60 + +a[1]; }
  function std(n) { return n.toFixed(2).replace('.', ','); }
  function store(key, val) { try { if (val === undefined) return JSON.parse(localStorage.getItem(key)); localStorage.setItem(key, JSON.stringify(val)); } catch (e) { return null; } }
  function readList() { return store(READ_KEY) || []; }
  function unread(n) { return DATA.news.indexOf(n) < 4 && readList().indexOf(n.id) < 0; }
  function code(c, cls) { var t = DATA.shiftTypes[c]; return '<span class="k k-' + t.kind + (cls ? ' ' + cls : '') + '">' + c + '</span>'; }
  function sanft() { return !window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function neuStarten(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  function hint(title, lines) {
    $('#modal-titel').textContent = title;
    $('#modal-text').innerHTML = lines.map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('');
    $('#modal').showModal();
  }
  function options(list, cur) {
    return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === cur ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('');
  }
  function daten(rows, cls) {
    return '<table class="daten' + (cls ? ' ' + cls : '') + '"><tbody>' + rows.map(function (r) { return '<tr><th scope="row">' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</tbody></table>';
  }
  function thead(cols) { return '<thead><tr>' + cols.map(function (c) { return Array.isArray(c) ? '<th class="' + c[1] + '">' + c[0] + '</th>' : '<th>' + c + '</th>'; }).join('') + '</tr></thead>'; }
  function kopf(title, sub, actions) {
    return '<div class="seitenkopf"><div><h1>' + esc(title) + '</h1>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' + (actions ? '<div class="aktionen">' + actions + '</div>' : '') + '</div>';
  }
  var DRUCK = '<button class="knopf" type="button" data-act="print">Drucken</button>';

  // ---------------------------------------------------------------- Anmeldung
  function decrypt(id) {
    var v = window.EVB_VAULT;
    if (!v || !window.crypto || !crypto.subtle) return Promise.reject(new Error('nocrypto'));
    return crypto.subtle.importKey('raw', new TextEncoder().encode(normalizeId(id)), 'PBKDF2', false, ['deriveKey'])
      .then(function (base) {
        return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(v.s), iterations: v.it, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      })
      .then(function (key) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(v.iv) }, key, b64(v.d)); })
      .then(function (buf) { return JSON.parse(new TextDecoder().decode(buf)); });
  }
  function showLogin() {
    $('#app').hidden = true; $('#nutzer').hidden = true; $('#auth').hidden = false;
    document.title = 'Anmeldung - Mitarbeiterportal - Elbinsel Verkehrsbetriebe';
    $('#login-id').focus();
  }
  function setupLogin() {
    var input = $('#login-id'), err = $('#login-error'), btn = $('#login-submit');
    var maske = $('.maske');
    function fail(msg) { input.classList.add('falsch'); err.textContent = msg; neuStarten(input, 'ruckelt'); input.select(); }
    function laedt(on) { btn.disabled = on; btn.textContent = on ? 'Wird geprüft' : 'Anmelden'; maske.classList.toggle('laedt', on); }
    input.addEventListener('input', function () { input.classList.remove('falsch'); err.textContent = ''; });
    $('#login-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var id = input.value.trim();
      if (!id) { fail('Bitte Mitarbeiter-ID eingeben.'); return; }
      if (btn.disabled) return;
      laedt(true);
      // Kurze Mindestdauer, damit der Ladebalken nicht nur aufblitzt
      var pause = new Promise(function (ok) { setTimeout(ok, sanft() ? 600 : 0); });
      Promise.all([decrypt(id), pause]).then(function (r) {
        var payload = r[0];
        laedt(false);
        ($('#login-remember').checked ? localStorage : sessionStorage).setItem(SESSION_KEY, id);
        enter(payload);
      }, function (ex) {
        pause.then(function () {
          laedt(false);
          fail(ex && ex.message === 'nocrypto' ? 'Anmeldung mit diesem Browser nicht möglich. Bitte einen aktuellen Browser verwenden.' : 'Mitarbeiter-ID unbekannt.');
        });
      });
    });
  }
  function logout() {
    sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY);
    leave(); DATA = GPS = null; $('#view').innerHTML = ''; $('#nutzer').innerHTML = ''; $('#login-id').value = '';
    history.replaceState(null, '', location.pathname);
    showLogin();
  }
  function enter(payload) {
    DATA = payload.content; GPS = payload.gps;
    var u = DATA.user;
    $('#nutzer').innerHTML = '<span><strong>' + esc(u.lastName + ', ' + u.firstName) + '</strong><span class="nutzer-lang">' + esc(u.id + ', ' + u.role) + '</span></span><button type="button" class="knopf" data-logout>Abmelden</button>';
    $('#nutzer').hidden = false; $('#auth').hidden = true; $('#app').hidden = false;
    route(true);
  }

  // ---------------------------------------------------------------- Aufbau
  var MENU = [
    { t: 'Start', h: 'start' },
    { t: 'Mein Dienst', h: 'dienstplan', sub: [['Dienstplan', 'dienstplan'], ['Fahrtenprotokoll', 'fahrten'], ['Urlaub und Abwesenheit', 'urlaub']] },
    { t: 'Betrieb', h: 'fahrplan', sub: [['Fahrplan Linie 13', 'fahrplan'], ['Funkprotokoll Leitstelle', 'leitstelle']] },
    { t: 'Mitteilungen', h: 'mitteilungen' },
    { t: 'Dokumente', h: 'dokumente' },
    { t: 'Personaldaten', h: 'profil' }
  ];
  var PAGES = {
    start: { t: 'Start', m: 0, r: pStart },
    dienstplan: { t: 'Dienstplan', m: 1, r: pPlan },
    fahrten: { t: 'Fahrtenprotokoll', m: 1, r: pTrips, a: fillTrips },
    gps: { t: 'GPS-Verlauf', m: 1, r: pGps, a: aGps, up: 'fahrten' },
    urlaub: { t: 'Urlaub und Abwesenheit', m: 1, r: pVacation },
    fahrplan: { t: 'Fahrplan Linie 13', m: 2, r: pTimetable },
    leitstelle: { t: 'Funkprotokoll Leitstelle', m: 2, r: pRadio, a: fillRadio },
    mitteilungen: { t: 'Mitteilungen', m: 3, r: pNews },
    dokumente: { t: 'Dokumente', m: 4, r: pDocs },
    profil: { t: 'Personaldaten', m: 5, r: pProfile }
  };
  var cleanup = null;
  function leave() { if (cleanup) { cleanup(); cleanup = null; } }
  function a(href, text, cls) { return '<a href="#/' + href + '"' + (cls || '') + '>' + esc(text) + '</a>'; }

  function marke() {
    var m = $('.marke'), cur = $('#hauptnavi a[aria-current]');
    if (!m || !cur || !cur.offsetWidth) return;
    m.style.width = cur.offsetWidth + 'px'; m.style.transform = 'translateX(' + cur.parentNode.offsetLeft + 'px)';
    if (!m.classList.contains('bereit')) { void m.offsetWidth; m.classList.add('bereit'); }
  }

  function route(ev) {
    if (!DATA) return;
    var parts = location.hash.replace(/^#\/?/, '').split('/');
    var key = PAGES[parts[0]] ? parts[0] : 'start', page = PAGES[key], arg = parts[1];
    leave();
    var notice = key === 'mitteilungen' && DATA.news.filter(function (n) { return n.id === arg; })[0];
    $('#view').className = ev ? 'eintritt' : 'wechsel';
    $('#view').innerHTML = page.r(notice || null);
    var open = DATA.news.filter(unread).length, menu = MENU[page.m];
    var nav = $('#hauptnavi');
    if (!nav.firstChild) nav.innerHTML = MENU.map(function (m) { return '<li>' + a(m.h, m.t) + '</li>'; }).join('') + '<li class="marke" role="presentation"></li>';
    $$('a', nav).forEach(function (el, i) {
      var m = MENU[i];
      el.textContent = m.t + (m.h === 'mitteilungen' && open ? ' (' + open + ')' : '');
      if (i === page.m) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
    });
    marke();
    $('#unternavi').hidden = !menu.sub; $('#rahmen').classList.toggle('ohne', !menu.sub);
    $('#app').classList.toggle('startseite', key === 'start');
    var sub = (menu.sub ? '<strong>' + esc(menu.t) + '</strong>' : '') + (menu.sub || []).map(function (s) {
      return a(s[1], s[0], s[1] === key ? ' aria-current="page"' : '') + (key === 'gps' && s[1] === 'fahrten' ? a('gps', 'GPS-Verlauf 24.12.', ' class="tiefer" aria-current="page"') : '');
    }).join('');
    // Gleiche Bereichsnavigation stehen lassen, damit die Markierung weich wechselt
    var alt = $$('#unternavi a'), tmp = document.createElement('div'); tmp.innerHTML = sub;
    var neu = $$('a', tmp);
    if (alt.length === neu.length && alt.every(function (x, i) { return x.hash === neu[i].hash; })) {
      alt.forEach(function (x, i) { if (neu[i].hasAttribute('aria-current')) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
    } else $('#unternavi').innerHTML = sub;
    var trail = [];
    if (page.m) trail.push(a('start', 'Start'));
    if (menu.sub) trail.push(esc(menu.t));
    if (page.up) trail.push(a(page.up, PAGES[page.up].t));
    if (notice) trail.push(a('mitteilungen', page.t), 'Nr. ' + esc(notice.nr)); else trail.push(esc(page.t));
    $('#pfad').innerHTML = trail.join('<i>/</i>');
    document.title = (notice ? 'Mitteilung ' + notice.nr : page.t) + ' - Mitarbeiterportal - Elbinsel Verkehrsbetriebe';
    if (page.a) page.a();
    if (ev) window.scrollTo(0, 0);
  }

  // ---------------------------------------------------------------- Start
  function newsTable(list, short) {
    return '<div class="rolle"><table class="tab">' + thead([['Nr.', 'wm'], 'Datum', 'Betreff'].concat(short ? [] : [['Rubrik', 'wm']], [['Herausgeber', 'wm']])) + '<tbody>' + list.map(function (n) {
      return '<tr' + (unread(n) ? ' class="neu"' : '') + '><td class="n wm">' + esc(n.nr) + '</td><td class="n">' + esc(n.date) + '</td><td>' + a('mitteilungen/' + n.id, n.title) + (unread(n) ? ' <span class="klein">neu</span>' : '') + '</td>' +
        (short ? '' : '<td class="wm">' + esc(n.cat) + '</td>') + '<td class="wm">' + esc(n.from.split(',')[0].replace(/^Die /, '')) + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  }
  function pStart() {
    var t = now(), i = 0, r = DATA.roster;
    while (i < r.length - 7 && r[i].date < t.iso) i++;
    var next = r.filter(function (d) { var s = DATA.shiftTypes[d.code]; return s.from && (d.date > t.iso || (d.date === t.iso && toMin(s.from) > t.min)); })[0];
    var ns = next && DATA.shiftTypes[next.code];
    var h = kopf(WD[wd(t.iso)] + ', ' + dmy(t.iso), 'Kalenderwoche ' + kw(t.iso) + (next ? '. Nächster Dienst: ' + wds(next.date) + ' ' + dm(next.date) + ' ' + ns.label + ' ' + ns.from + '–' + ns.to + ' Uhr, Linie 13' : ''));
    h += '<div class="meldung"><strong>' + esc(DATA.status.title) + ' (seit ' + esc(DATA.status.since) + '):</strong> ' + esc(DATA.status.text) + '</div>';
    h += '<div class="start"><div><section class="bereich"><h2>Mitteilungen ' + a('mitteilungen', 'Alle Mitteilungen') + '</h2>' + newsTable(DATA.news.slice(0, 6), true) + '</section>';
    h += '<section class="bereich"><h2>Dienste ' + dm(r[i].date) + ' bis ' + dm(r[i + 6].date) + ' ' + a('dienstplan', 'Zum Dienstplan') + '</h2><div class="rolle"><table class="tab">' + thead(['Tag', 'Datum', 'Dienst', 'Beginn', 'Ende', ['Linie', 'wm'], ['Bemerkung', 'wm']]) + '<tbody>' +
      r.slice(i, i + 7).map(function (d) {
        var s = DATA.shiftTypes[d.code];
        return '<tr><td>' + wds(d.date) + '</td><td class="n">' + dm(d.date) + '</td><td class="n">' + code(d.code) + ' ' + esc(s.label) + '</td><td>' + (s.from || '') + '</td><td>' + (s.to || '') + '</td><td class="wm">' + (s.from ? '13' : '') + '</td><td class="wm">' + esc(d.note) + '</td></tr>';
      }).join('') + '</tbody></table></div></section></div><aside>';
    h += '<section class="bereich"><h2>Konten</h2>' + daten([['Resturlaub ' + DATA.vacation.year, DATA.vacation.left + ' Tage'], ['Arbeitszeitkonto', DATA.accounts.overtime + ' Std. (' + DATA.accounts.overtimeNote + ')']]) + '</section>';
    h += '<section class="bereich"><h2>Letzte Vorgänge</h2><ul class="vorgaenge">' + DATA.history.slice(0, 3).map(function (v) {
      return '<li><time>' + esc(v.at) + '</time>' + esc(v.action) + '<br><span class="klein">' + esc(v.detail) + '</span></li>';
    }).join('') + '</ul></section>';
    h += '<section class="bereich"><h2>Durchwahlen</h2><table class="daten kontakte"><tbody>' + DATA.contacts.map(function (c) {
      return '<tr><td>' + esc(c.name) + '<small>' + esc(c.note) + '</small></td><td>' + esc(c.ext) + '</td></tr>';
    }).join('') + '</tbody></table></section></aside></div>';
    return h;
  }

  // ---------------------------------------------------------------- Dienstplan
  function pPlan() {
    var t = now(), months = [];
    DATA.roster.forEach(function (d) { var m = d.date.slice(0, 7); if (months.indexOf(m) < 0) months.push(m); });
    if (!state.month) state.month = months.indexOf(t.iso.slice(0, 7)) < 0 ? months[0] : t.iso.slice(0, 7);
    var y = +state.month.slice(0, 4), mo = +state.month.slice(5), name = MON[mo - 1] + ' ' + y;
    var days = DATA.roster.filter(function (d) { return d.date.slice(0, 7) === state.month; });
    var u = DATA.user, len = new Date(Date.UTC(y, mo, 0)).getUTCDate(), by = {}, i;
    days.forEach(function (d) { by[+d.date.slice(8)] = d; });
    var h = kopf('Dienstplan ' + name, u.lastName + ', ' + u.firstName + ', ' + u.group + ', ' + u.depot,
      '<select data-month aria-label="Monat">' + options(months.map(function (m) { return [m, MON[+m.slice(5) - 1] + ' ' + m.slice(0, 4)]; }), state.month) + '</select><button class="knopf" type="button" data-act="swap">Diensttausch beantragen</button>' + DRUCK);
    var top = '', bottom = '';
    for (i = 1; i <= len; i++) {
      var iso = state.month + '-' + p2(i), e = by[i], cls = iso === t.iso ? ' heute' : '';
      top += '<th class="' + (wd(iso) % 6 ? '' : 'we') + '">' + wds(iso) + '<br>' + i + '</th>';
      bottom += '<td class="' + (e ? DATA.shiftTypes[e.code].kind : '') + cls + '">' + (e ? e.code + (e.was ? '*' : '') : '') + '</td>';
    }
    h += '<table class="monat" aria-hidden="true"><thead><tr>' + top + '</tr></thead><tbody><tr>' + bottom + '</tr></tbody></table>';
    var sum = 0, count = 0, last = 0, weeks = {};
    days.forEach(function (d) { var k = kw(d.date); weeks[k] = (weeks[k] || 0) + (d.was ? 2 : 1); });
    h += '<div class="rolle"><table class="tab plan">' + thead([['KW', 'wm'], 'Tag', 'Datum', 'Dienst', ['Dienstart', 'wm'], 'Beginn', 'Ende', ['Pause', 'wm'], ['Std.', 'r wm'], ['Linie', 'wm'], ['Dienstort', 'wm'], 'Bemerkung']) + '<tbody>';
    days.forEach(function (d) {
      var s = DATA.shiftTypes[d.code], k = kw(d.date), first = k !== last; last = k;
      if (s.hours) { sum += s.hours; count++; }
      var cls = [first ? 'neuewoche' : '', wd(d.date) % 6 ? '' : 'we', d.date === t.iso ? 'heute' : ''].join(' ');
      var span = d.was ? ' rowspan="2"' : '';
      var lead = (first ? '<td class="kw wm" rowspan="' + weeks[k] + '">' + k + '</td>' : '') + '<td class="tag"' + span + '>' + wds(d.date) + '</td><td class="datum n"' + span + '>' + dm(d.date) + '</td>';
      function cells(c, strike) {
        var x = DATA.shiftTypes[c], w = function (v) { return v && strike ? '<s>' + v + '</s>' : v || ''; };
        return '<td>' + code(c) + '</td><td class="n wm">' + w(esc(x.label)) + '</td><td>' + w(x.from) + '</td><td>' + w(x.to) + '</td><td class="wm">' + w(x.pause) + '</td><td class="r wm">' + w(x.hours && std(x.hours)) + '</td><td class="wm">' + w(x.from && '13') + '</td><td class="n wm">' + w(x.from && esc(u.depot)) + '</td>';
      }
      if (d.was) h += '<tr class="weg ' + cls + '">' + lead + cells(d.was, true) + '<td>entfällt</td></tr><tr class="' + cls.replace('neuewoche', '') + '">';
      else h += '<tr class="' + cls + '">' + lead;
      h += cells(d.code) + '<td>' + esc(d.note) + '</td></tr>';
    });
    h += '</tbody><tfoot class="wm"><tr><td colspan="8">' + count + ' Dienste</td><td class="r">' + std(sum) + '</td><td colspan="3"></td></tr></tfoot></table></div>';
    var T = DATA.shiftTypes;
    h += '<div class="schluessel">' + Object.keys(T).map(function (c) { return '<span>' + code(c) + ' ' + esc(T[c].label) + (T[c].from ? ' ' + T[c].from + '–' + T[c].to : '') + '</span>'; }).join('') + '<span>* Dienst nach Veröffentlichung geändert</span></div>';
    if (days.length < len) h += '<p class="fussnote">Die Dienste ab ' + dmy(state.month + '-' + p2(days.length + 1)) + ' sind noch nicht veröffentlicht.</p>';
    h += '<section class="bereich"><h2>Änderungshistorie</h2><div class="rolle"><table class="tab">' + thead(['Zeitpunkt', 'Vorgang', 'Einzelheiten', 'Bearbeitet durch']) + '<tbody>' + DATA.history.map(function (v) {
      return '<tr><td class="n">' + esc(v.at) + '</td><td class="n">' + esc(v.action) + '</td><td>' + esc(v.detail) + '</td><td class="n">' + esc(v.by) + '</td></tr>';
    }).join('') + '</tbody></table></div></section>';
    return h;
  }

  // ---------------------------------------------------------------- Urlaub
  function pVacation() {
    var v = DATA.vacation, y = v.year, h = kopf('Urlaub und Abwesenheit', 'Urlaubsjahr ' + y, '<button class="knopf" type="button" data-act="vacation">Urlaub beantragen</button>' + DRUCK), used = v.taken + v.planned;
    h += '<div class="rolle"><table class="tab">' + thead(['Urlaubskonto', ['Anspruch', 'r'], ['Genommen', 'r'], ['Genehmigt, noch offen', 'r'], ['Verplant gesamt', 'r'], ['Rest', 'r'], 'Verfall Resturlaub']) +
      '<tbody><tr><td>Erholungsurlaub ' + y + '</td><td class="r">' + v.entitled + '</td><td class="r">' + v.taken + '</td><td class="r">' + v.planned + '</td><td class="r">' + used + '</td><td class="r"><strong>' + v.left + '</strong></td><td>31.03.' + (y + 1) + '</td></tr></tbody></table></div>';
    h += '<section class="bereich"><h2>Jahresübersicht ' + y + '</h2><div class="rolle"><table class="jahr" style="min-width:760px"><thead><tr><th></th>';
    for (var d = 1; d <= 31; d++) h += '<th>' + d + '</th>';
    h += '</tr></thead><tbody>';
    for (var m = 1; m <= 12; m++) {
      var len = new Date(Date.UTC(y, m, 0)).getUTCDate();
      h += '<tr><th scope="row">' + MON[m - 1] + '</th>';
      for (d = 1; d <= 31; d++) {
        if (d > len) { h += '<td class="kein"></td>'; continue; }
        var iso = y + '-' + p2(m) + '-' + p2(d), ft = v.holidays.indexOf(iso.slice(5)) >= 0, we = wd(iso) % 6 === 0;
        var ur = !we && !ft && v.requests.some(function (r) { return iso >= r.from && iso <= r.to; });
        h += ur ? '<td class="u">U</td>' : '<td class="' + (ft ? 'ft' : we ? 'we' : '') + '">' + (ft ? 'F' : '') + '</td>';
      }
      h += '</tr>';
    }
    h += '</tbody></table></div><div class="schluessel"><span><span class="k k-urlaub">U</span> Urlaub</span><span><span class="k k-feiertag">F</span> Gesetzlicher Feiertag</span></div></section>';
    h += '<section class="bereich"><h2>Anträge</h2><div class="rolle"><table class="tab">' + thead(['Zeitraum', 'Art', 'Tage', 'Eingereicht', 'Entschieden', 'Status']) + '<tbody>' + v.requests.map(function (r) {
      return '<tr><td class="n">' + esc(r.range) + '</td><td>' + esc(r.kind) + '</td><td>' + esc(r.days) + '</td><td>' + esc(r.filed) + '</td><td>' + esc(r.decided) + '</td><td>' + esc(r.state) + '</td></tr>';
    }).join('') + '</tbody></table></div></section>';
    return h;
  }

  // ---------------------------------------------------------------- Fahrtenprotokoll
  function pTrips() {
    var days = Object.keys(DATA.trips).sort(), kinds = [];
    if (!state.von) { state.von = days[0]; state.bis = days[days.length - 1]; }
    days.forEach(function (d) { DATA.trips[d].rows.forEach(function (r) { var k = r.kind.replace(/ \(.*/, ''); if (kinds.indexOf(k) < 0) kinds.push(k); }); });
    var opt = days.map(function (d) { return [d, wds(d) + ' ' + dmy(d)]; });
    return kopf('Fahrtenprotokoll', 'Aufzeichnung nach gesteckter Fahrerkarte', DRUCK) +
      '<div class="filter"><label>Fahrerkarte<output>' + esc(DATA.user.driverCard) + '</output></label>' +
      '<label>Von<select data-f="von">' + options(opt, state.von) + '</select></label><label>Bis<select data-f="bis">' + options(opt, state.bis) + '</select></label>' +
      '<label>Fahrtart<select data-f="art">' + options([['', 'Alle']].concat(kinds.sort().map(function (k) { return [k, k]; })), state.art) + '</select></label><span class="ende" id="trip-count"></span></div>' +
      '<div class="rolle"><table class="tab">' + thead(['Zeit', 'Ereignis', 'Linie', 'Fahrtart', ['Fahrerkarte', 'wm']]) + '<tbody id="trip-body"></tbody></table></div>' +
      '<p class="fussnote">Ein GPS-Verlauf wird nur bei Betriebsfahrten angezeigt. Fehler im Protokoll bitte der Leitstelle melden.</p>';
  }
  function fillTrips() {
    var n = 0, h = '';
    Object.keys(DATA.trips).sort().reverse().forEach(function (d) {
      if (d < state.von || d > state.bis) return;
      var t = DATA.trips[d], rows = t.rows.filter(function (r) { return r.kind.indexOf(state.art) === 0 || !state.art; });
      if (state.art && !rows.length) return;
      n += rows.length;
      h += '<tr class="gruppe"><th colspan="5">' + WD[wd(d)] + ', ' + dmy(d) + '<span>Dienst laut Plan: ' + esc(t.shift.replace(' · ', ', ')) + '</span></th></tr>';
      h += rows.length ? rows.map(function (r) {
        return '<tr><td>' + esc(r.t) + '</td><td>' + esc(r.event) + '</td><td>' + esc(r.line) + '</td><td class="n umbruch">' + esc(r.kind) + '</td><td class="n wm">' + esc(r.card) + '</td></tr>';
      }).join('') : '<tr><td colspan="5" class="leer">Keine Fahrten aufgezeichnet.</td></tr>';
      if (t.gps) h += '<tr class="grund"><td colspan="5"><div class="grund-zeile"><span>Grund der Betriebsfahrt: <strong>' + esc(t.reason) + '</strong></span><a class="knopf" href="#/gps">GPS-Verlauf anzeigen</a></div></td></tr>';
    });
    $('#trip-body').innerHTML = h || '<tr><td colspan="5" class="leer">Keine Einträge im gewählten Zeitraum.</td></tr>';
    $('#trip-count').textContent = n + (n === 1 ? ' Eintrag' : ' Einträge');
  }

  // ---------------------------------------------------------------- GPS-Verlauf
  var T_START = 5 * 3600 + 31 * 60, T_END = 43 * 60;
  function clock(sec, s) { var b = T_START + Math.round(sec); return p2(Math.floor(b / 3600)) + ':' + p2(Math.floor(b % 3600 / 60)) + (s ? ':' + p2(b % 60) : ''); }
  function pos(t) {
    var A = GPS.out, B = GPS.back, eA = A[A.length - 1], g = DATA.gpsMeta;
    if (t >= eA[2] && t < B[0][2]) return { p: GPS.stop, v: 0, m: eA[4], ort: g.stopName, steht: true };
    var back = t >= B[0][2], arr = back ? B : A, names = back ? GPS.backNames : GPS.outNames;
    var i = Math.max(0, Math.min(arr.length - 2, Math.floor((t - arr[0][2]) / 5))), a0 = arr[i], b0 = arr[i + 1], f = Math.min(1, (t - a0[2]) / (b0[2] - a0[2]));
    var mix = function (k) { return a0[k] + (b0[k] - a0[k]) * f; }, end = t <= 0 || t >= T_END;
    return { p: [mix(0), mix(1)], v: Math.round(mix(3)), m: mix(4) + (back ? eA[4] : 0), ort: end ? g.depot : names[(f > .99 ? b0 : a0)[5]] };
  }
  function pGps() {
    var g = DATA.gpsMeta, h = kopf('GPS-Verlauf Betriebsfahrt', WD[4] + ', ' + g.date + ', ' + g.start + ' bis ' + g.end + ' Uhr, Fahrerkarte ' + g.card, '<a class="knopf" href="#/fahrten">Zurück zum Fahrtenprotokoll</a>' + DRUCK);
    h += '<div class="gps"><div><div class="karte" id="map" role="img" aria-label="Karte mit dem GPS-Verlauf der Betriebsfahrt"></div><div class="strichart"><span><i></i>Hinfahrt ' + g.start + '–' + g.stopFrom + '</span><span><i class="zur"></i>Rückfahrt ' + g.stopTo + '–' + g.end + '</span></div></div>';
    h += '<div><section class="bereich"><h2>Ereignisse</h2><table class="tab">' + thead(['Zeit', 'Ereignis']) + '<tbody>' + [
      [g.start, 'Ausfahrt ' + g.depot], [g.stopFrom, 'Halt ' + g.stopName + ', Motor aus'], [g.stopTo, 'Motor an, Weiterfahrt'], [g.end, 'Einfahrt ' + g.depot]
    ].map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</tbody></table></section>';
    h += '<section class="bereich"><h2>Fahrtdaten</h2>' + daten([['Fahrerkarte', g.card], ['Linie', g.line + ' (ohne Fahrgäste)'], ['Strecke', g.km + ' km'], ['Dauer', '43 Min.'], ['Davon Halt', g.stopMinutes + ' Min.'], ['Höchstgeschwindigkeit', GPS.vmax + ' km/h'], ['Grund', '(keine Angabe)']]) + '</section></div></div>';
    h += '<section class="bereich"><h2>Geschwindigkeit in km/h</h2><div class="steuerung"><button class="knopf" type="button" id="play">Abspielen</button><span><b id="ptime"></b></span><span id="pspeed"></span><span id="port"></span></div><div class="diagramm" id="chart"><div id="chart-svg"></div><input type="range" id="scrub" min="0" max="' + T_END + '" step="5" value="0" aria-label="Zeitpunkt"><div class="tipp" id="tipp" hidden><b></b><span></span></div></div></section>';
    h += '<section class="bereich"><h2>Positionsmeldungen <span>eine Meldung je Minute</span></h2><div class="positionen" tabindex="0"><table class="tab">' + thead(['Zeit', 'Position', ['km/h', 'r'], ['km', 'r'], 'Status']) + '<tbody>';
    for (var t = 0; t <= T_END; t += 60) {
      var q = pos(t);
      h += '<tr' + (q.steht ? ' class="steht"' : '') + '><td>' + clock(t) + '</td><td>' + esc(q.ort) + '</td><td class="r">' + q.v + '</td><td class="r">' + (q.m / 1000).toFixed(1).replace('.', ',') + '</td><td>' + (t === 0 ? 'Ausfahrt' : t === T_END ? 'Einfahrt' : q.steht ? 'steht' : 'fährt') + '</td></tr>';
    }
    return h + '</tbody></table></div></section>';
  }
  function aGps() {
    var g = DATA.gpsMeta, map = null, bus = null, timer = null, stand = 0, zuletzt = 0, gezeichnet = false, scrub = $('#scrub'), play = $('#play'), box = $('#chart'), tip = $('#tipp');
    if (window.L) {
      // Eigene Kartenbilder (quellen/evb-portal/karte), damit die Karte auch ohne fremde Server und ohne Internet läuft
      var rand = L.latLngBounds([53.458, 9.885], [53.532, 10.055]);
      map = L.map('map', { scrollWheelZoom: false, zoomSnap: .25, maxBounds: rand, maxBoundsViscosity: 1 });
      L.tileLayer('assets/img/karte/{z}/{x}/{y}.webp', { minNativeZoom: 12, maxNativeZoom: 15, maxZoom: 16.5, bounds: rand, attribution: 'Kartendaten © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>-Mitwirkende' }).addTo(map);
      var rand1 = L.polyline(GPS.outLine, { color: '#fff', weight: 9 }).addTo(map);
      var rand2 = L.polyline(GPS.backLine, { color: '#fff', weight: 9 }).addTo(map);
      var hin = L.polyline(GPS.outLine, { color: '#1f5c99', weight: 5 }).addTo(map);
      var zur = L.polyline(GPS.backLine, { color: '#d9660f', weight: 4, dashArray: '9 9', lineCap: 'butt' }).addTo(map);
      var small = map.getSize().x < 600;
      var mark = function (p, html, dir, off) {
        L.marker(p, { interactive: false, icon: L.divIcon({ className: '', html: '<div class="punkt"></div>', iconSize: [14, 14] }) }).addTo(map).bindTooltip(html, { permanent: true, className: 'schild', direction: dir, offset: off });
      };
      mark(GPS.depot, '<b>' + esc(g.depot) + '</b>', small ? 'top' : 'left', small ? [30, -10] : [-10, 0]);
      mark(GPS.stop, '<b>' + esc(g.stopName) + '</b><span>Halt ' + g.stopFrom + '–' + g.stopTo + ' Uhr (' + g.stopMinutes + ' Min.)</span>', 'left', [-12, 0]);
      bus = L.marker(GPS.depot, { interactive: false, zIndexOffset: 1000, icon: L.divIcon({ className: '', html: '<div class="wagen">13</div>', iconSize: [28, 22] }) }).addTo(map);
      map.fitBounds(L.latLngBounds(GPS.outLine.concat(GPS.backLine)), { padding: [34, 34] });
      map.setMinZoom(map.getBoundsZoom(rand, true));
      if (sanft()) {
        // Hinfahrt zeichnet sich ein, danach erscheint die Rückfahrt
        [rand1, hin].forEach(function (l) {
          var el = l.getElement(); el.setAttribute('pathLength', '1');
          el.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 1500, delay: 350, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'backwards' }).onfinish = function () { el.removeAttribute('pathLength'); };
        });
        [rand2, zur].forEach(function (l) { l.getElement().animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, delay: 1650, fill: 'backwards' }); });
      }
    } else $('#map').textContent = 'Karte konnte nicht geladen werden.';

    // Diagramm Geschwindigkeit über Zeit
    var M = { l: 44, r: 18, t: 26, b: 24 }, H = 210, W, x0 = -60, x1 = T_END + 60;
    var X = function (t) { return M.l + (t - x0) / (x1 - x0) * (W - M.l - M.r); }, Y = function (v) { return H - M.b - v / 50 * (H - M.t - M.b); };
    function draw() {
      if (!box.clientWidth) return;
      W = box.clientWidth;
      var pts = GPS.out.concat(GPS.back).map(function (q) { return X(q[2]).toFixed(1) + ',' + Y(q[3]).toFixed(1); }).join(' L');
      var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" height="' + H + '" role="img" aria-label="Geschwindigkeit über die Zeit. Von 05:46 bis 05:58 Uhr steht das Fahrzeug. Alle Werte in der Tabelle Positionsmeldungen.">';
      [0, 10, 20, 30, 40, 50].forEach(function (v) { s += '<line x1="' + M.l + '" x2="' + (W - M.r) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="' + (v ? '#e2e5e8' : '#8b959d') + '"/><text x="' + (M.l - 9) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + v + '</text>'; });
      for (var t = -60; t <= x1; t += W < 600 ? 900 : 300) s += '<line x1="' + X(t) + '" x2="' + X(t) + '" y1="' + Y(0) + '" y2="' + (Y(0) + 5) + '" stroke="#8b959d"/><text x="' + X(t) + '" y="' + (H - 5) + '" text-anchor="middle">' + clock(t) + '</text>';
      var a0 = X(900), b0 = X(1620);
      s += '<rect x="' + a0 + '" y="' + M.t + '" width="' + (b0 - a0) + '" height="' + (Y(0) - M.t) + '" fill="#eef0f2"/><text class="halt" x="' + (a0 + b0) / 2 + '" y="' + (M.t + 20) + '" text-anchor="middle">Halt ' + g.stopMinutes + ' Min.</text>';
      s += '<path class="flaeche" d="M' + X(0) + ',' + Y(0) + ' L' + pts + ' Z" fill="#1f5c99" fill-opacity=".1"/><path class="kurve" pathLength="1" d="M' + pts + '" fill="none" stroke="#1f5c99" stroke-width="2" stroke-linejoin="round"/>';
      s += '<line id="hover" y1="' + M.t + '" y2="' + Y(0) + '" stroke="#56616a" visibility="hidden"/><line id="jetzt" y1="' + (M.t - 6) + '" y2="' + Y(0) + '" stroke="#1f262c" stroke-width="2"/></svg>';
      $('#chart-svg').innerHTML = s;
      box.classList.toggle('zeichnet', !gezeichnet); gezeichnet = true;
      scrub.style.marginLeft = (X(0) - 8) + 'px'; scrub.style.width = (X(T_END) - X(0) + 16) + 'px';
      show(timer ? stand : undefined);
    }
    function show(zeit) {
      if (typeof zeit !== 'number') zeit = stand = +scrub.value;
      var t = zeit, q = pos(t);
      if (bus) { bus.setLatLng(q.p); L.DomUtil.setPosition(bus.getElement(), map.latLngToLayerPoint(q.p)); }
      $('#ptime').textContent = clock(t, true); $('#pspeed').textContent = q.v + ' km/h'; $('#port').textContent = q.ort;
      $('#jetzt').setAttribute('x1', X(t)); $('#jetzt').setAttribute('x2', X(t));
    }
    function at(e) { var r = box.getBoundingClientRect(), t = x0 + (e.clientX - r.left - M.l) / (W - M.l - M.r) * (x1 - x0); return Math.max(0, Math.min(T_END, Math.round(t / 5) * 5)); }
    var plot = $('#chart-svg'), drag = false;
    plot.addEventListener('pointerdown', function (e) { drag = true; scrub.value = at(e); show(); });
    plot.addEventListener('pointermove', function (e) {
      var t = at(e), q = pos(t), hv = $('#hover'), x = X(t);
      if (drag) { scrub.value = t; show(); }
      hv.setAttribute('x1', x); hv.setAttribute('x2', x); hv.setAttribute('visibility', 'visible');
      tip.hidden = false; tip.firstChild.textContent = q.v + ' km/h'; tip.lastChild.textContent = clock(t, true) + ' ' + q.ort;
      tip.style.top = '30px'; tip.style.left = (x + 14 + tip.offsetWidth > W ? x - 14 - tip.offsetWidth : x + 14) + 'px';
    });
    plot.addEventListener('pointerleave', function () { tip.hidden = true; $('#hover').setAttribute('visibility', 'hidden'); });
    function up() { drag = false; }
    function stop() { cancelAnimationFrame(timer); timer = null; scrub.step = 5; play.textContent = 'Abspielen'; }
    // Bildgenaue Wiedergabe: 43 Minuten Fahrt in rund 15 Sekunden
    function lauf(ts) {
      stand = Math.min(T_END, stand + Math.min(100, ts - (zuletzt || ts)) / 6); zuletzt = ts;
      scrub.value = stand; show(stand);
      if (stand >= T_END) stop(); else timer = requestAnimationFrame(lauf);
    }
    window.addEventListener('pointerup', up); window.addEventListener('resize', draw);
    scrub.addEventListener('input', show);
    play.addEventListener('click', function () {
      if (timer) return stop();
      if (+scrub.value >= T_END) scrub.value = 0;
      stand = +scrub.value; zuletzt = 0; scrub.step = 'any';
      play.textContent = 'Anhalten';
      timer = requestAnimationFrame(lauf);
    });
    draw();
    cleanup = function () { stop(); window.removeEventListener('pointerup', up); window.removeEventListener('resize', draw); if (map) map.remove(); };
  }

  // ---------------------------------------------------------------- Fahrplan
  function pTimetable() {
    var tt = DATA.timetable, t = now(), st = tt.stops[state.stop], end = tt.stops[tt.stops.length - 1], hours = {}, d = t.iso.slice(5);
    var today = d === '12-24' ? 'x24' : d === '12-31' ? 'x31' : wd(t.iso) === 0 || DATA.vacation.holidays.indexOf(d) >= 0 ? 'so' : wd(t.iso) === 6 ? 'sa' : 'mofr';
    tt.plans.forEach(function (p, i) {
      p.blocks.forEach(function (b) {
        for (var m = toMin(b.from); m <= toMin(b.to); m += b.every) {
          var x = m + st.min, h = Math.floor(x / 60);
          hours[h] = hours[h] || tt.plans.map(function () { return []; });
          hours[h][i].push(p2(x % 60));
        }
      });
    });
    var h = kopf('Fahrplan Linie ' + tt.line, 'Aushangfahrplan, gültig ab 14.12.2026', DRUCK);
    h += '<div class="aushang"><div class="aushang-kopf"><div class="aushang-linie">' + tt.line + '</div><div class="aushang-weg">' + esc(tt.stops[0].name) + ' – ' + esc(end.name) + '<small>über ' + tt.stops.slice(1, -1).filter(function (s, i) { return i % 2; }).map(function (s) { return esc(s.name); }).join(', ') + '</small></div>' +
      '<label class="aushang-ab">Abfahrt ab Haltestelle<select data-stopsel>' + options(tt.stops.slice(0, -1).map(function (s, i) { return [String(i), s.name]; }), String(state.stop)) + '</select></label></div>';
    h += '<div class="aushang-blatt"><div class="haltestellen"><h2>Fahrzeit in Minuten</h2><ul>' + tt.stops.map(function (s, i) {
      return '<li class="' + (i === state.stop ? 'hier' : i < state.stop ? 'vorbei' : '') + '"><button type="button" data-stop="' + i + '"' + (i === tt.stops.length - 1 ? ' disabled' : '') + '><em>' + (i > state.stop ? s.min - st.min : '') + '</em><u></u><b>' + esc(s.name) + '</b></button></li>';
    }).join('') + '</ul></div><div class="rolle"><table class="zeiten"><thead><tr><th>Uhr</th>' + tt.plans.map(function (p) {
      var l = { mofr: ['Montag–Freitag', ''], sa: ['Samstag', ''], so: ['Sonn- und Feiertag', ''], x24: ['24.12.2026', 'Heiligabend, Sonderfahrplan'], x31: ['31.12.2026', 'Silvester, Sonderfahrplan'] }[p.id];
      return '<th class="' + (p.id === today ? 'heute' : '') + '">' + l[0] + '<small>' + (p.id === today ? 'gilt heute' + (l[1] ? ', ' + l[1] : '') : l[1]) + '</small></th>';
    }).join('') + '</tr></thead><tbody>' + Object.keys(hours).map(Number).sort(function (x, y) { return x - y; }).map(function (k) {
      return '<tr><th scope="row">' + p2(k % 24) + '</th>' + hours[k].map(function (m) { return '<td>' + m.join(' ') + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table></div></div><div class="aushang-fuss">' + tt.plans.filter(function (p) { return p.note; }).map(function (p) { return '<p><strong>' + esc(p.label) + ':</strong> ' + esc(p.note) + '</p>'; }).join('') + '</div></div>';
    return h;
  }

  // ---------------------------------------------------------------- Funk
  var CAT = { betrieb: 'Betrieb', hinweis: 'Hinweis', stoerung: 'Störung' };
  function pRadio() {
    var days = Object.keys(DATA.radio).sort().reverse();
    return kopf('Funkprotokoll Leitstelle', 'Betriebsfunk Elbinsel, Lesezugriff für den Fahrdienst', DRUCK) +
      '<div class="filter"><label>Tag<select data-f="rday">' + options([['', 'Alle']].concat(days.map(function (d) { return [d, wds(d) + ' ' + dmy(d)]; })), state.rday) + '</select></label>' +
      '<label>Art<select data-f="rcat">' + options([['', 'Alle'], ['betrieb', 'Betrieb'], ['hinweis', 'Hinweis'], ['stoerung', 'Störung']], state.rcat) + '</select></label>' +
      '<label>Text enthält<input class="feld" type="search" id="radio-q" value="' + esc(state.rq) + '" autocomplete="off"></label><span class="ende" id="radio-count"></span></div>' +
      '<div class="rolle"><table class="tab">' + thead(['Zeit', 'Von', 'An', 'Meldung', ['Art', 'wm']]) + '<tbody id="radio-body"></tbody></table></div><p class="fussnote">Das Protokoll wird automatisch geführt und kann nachträglich nicht geändert werden.</p>';
  }
  function fillRadio() {
    var q = state.rq.trim().toLowerCase(), n = 0, h = '';
    function mark(s) {
      var i = q ? s.toLowerCase().indexOf(q) : -1;
      return i < 0 ? esc(s) : esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + q.length)) + '</mark>' + mark(s.slice(i + q.length));
    }
    Object.keys(DATA.radio).sort().reverse().forEach(function (d) {
      if (state.rday && d !== state.rday) return;
      var rows = DATA.radio[d].filter(function (r) { return (!state.rcat || r.cat === state.rcat) && (!q || (r.from + '\n' + r.to + '\n' + r.msg).toLowerCase().indexOf(q) >= 0); });
      if (!rows.length) return;
      n += rows.length;
      h += '<tr class="gruppe"><th colspan="5">' + WD[wd(d)] + ', ' + dmy(d) + '</th></tr>' + rows.map(function (r) {
        return '<tr><td>' + r.t + '</td><td class="n umbruch">' + mark(r.from) + '</td><td class="n umbruch">' + mark(r.to) + '</td><td>' + mark(r.msg) + '</td><td class="wm">' + CAT[r.cat] + '</td></tr>';
      }).join('');
    });
    $('#radio-body').innerHTML = h || '<tr><td colspan="5" class="leer">Keine Meldungen gefunden.</td></tr>';
    $('#radio-count').textContent = n + (n === 1 ? ' Meldung' : ' Meldungen');
  }

  // ---------------------------------------------------------------- Mitteilungen
  function pNews(n) {
    if (!n) return kopf('Mitteilungen', 'Bekanntmachungen der Betriebsleitung, der Disposition und des Betriebshofs') + newsTable(DATA.news);
    var r = readList(), i = DATA.news.indexOf(n), older = DATA.news[i + 1], newer = DATA.news[i - 1];
    if (r.indexOf(n.id) < 0) { r.push(n.id); store(READ_KEY, r); }
    return '<div class="brief-seite"><article class="brief">' + kopf(n.title) + daten([['Mitteilung', 'Nr. ' + n.nr], ['Datum', n.date + ', ' + n.time + ' Uhr'], ['Herausgeber', n.from.replace(/^Die /, '')], ['Verteiler', n.to]]) +
      '<div class="brief-text">' + n.body.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div>' +
      '<div class="brief-blaettern"><span>' + (newer ? 'Neuer: ' + a('mitteilungen/' + newer.id, 'Nr. ' + newer.nr) : '') + '</span>' + a('mitteilungen', 'Alle Mitteilungen') + '<span>' + (older ? 'Älter: ' + a('mitteilungen/' + older.id, 'Nr. ' + older.nr) : '') + '</span></div></article>' +
      '<aside class="bereich"><h2>Weitere Mitteilungen</h2><ul class="vorgaenge">' + DATA.news.filter(function (x) { return x !== n; }).slice(0, 5).map(function (x) {
        return '<li><time>' + esc(x.date) + ', Nr. ' + esc(x.nr) + '</time>' + a('mitteilungen/' + x.id, x.title) + '</li>';
      }).join('') + '</ul></aside></div>';
  }

  // ---------------------------------------------------------------- Dokumente
  function pDocs() {
    var groups = [];
    DATA.documents.forEach(function (d) { if (groups.indexOf(d.group) < 0) groups.push(d.group); });
    return kopf('Dokumente', 'Dateien lassen sich nur im Firmennetz oder über VPN öffnen.') + '<div class="rolle"><table class="tab">' + thead(['Nummer', 'Titel', 'Stand', 'Format', ['Größe', 'r']]) + '<tbody>' + groups.map(function (g) {
      return '<tr class="gruppe"><th colspan="5">' + esc(g) + '</th></tr>' + DATA.documents.filter(function (d) { return d.group === g; }).map(function (d) {
        return '<tr><td class="n">' + esc(d.nr) + '</td><td><button class="textknopf" type="button" data-act="doc">' + esc(d.title) + '</button></td><td>' + esc(d.date) + '</td><td>' + esc(d.type) + '</td><td class="r n">' + esc(d.size) + '</td></tr>';
      }).join('');
    }).join('') + '</tbody></table></div>';
  }

  // ---------------------------------------------------------------- Personaldaten
  function pProfile() {
    var u = DATA.user, p = store(PREF_KEY) || {};
    var box = function (id, text, on) { return '<label><input type="checkbox" data-pref="' + id + '"' + (on ? ' checked' : '') + '>' + esc(text) + '</label>'; };
    return kopf('Personaldaten', 'Änderungen bitte schriftlich an die Personalabteilung.', DRUCK) + '<div class="zweispaltig">' +
      '<section class="bereich"><h2>Stammdaten</h2>' + daten([['Name', u.lastName], ['Vorname', u.firstName], ['Mitarbeiter-ID', u.id], ['Eintritt', u.entry], ['Beschäftigung', u.scope]]) + '</section>' +
      '<section class="bereich"><h2>Einsatz</h2>' + daten([['Tätigkeit', u.role], ['Betriebshof', u.depot + ' (' + u.depotArea + ')'], ['Bereich', u.group], ['Vorgesetzte Stelle', u.superior], ['Diensthandy', u.phone]]) + '</section>' +
      '<section class="bereich"><h2>Nachweise</h2><table class="tab">' + thead(['Nachweis', 'Gültig bis']) + '<tbody>' + DATA.certs.map(function (c) { return '<tr><td>' + esc(c.name) + '</td><td class="n">' + esc(c.until) + '</td></tr>'; }).join('') + '</tbody></table></section>' +
      '<section class="bereich"><h2>Benachrichtigungen</h2><div class="schalter">' + box('sms', 'Dienstplanänderungen per SMS an das Diensthandy', p.sms !== false) + box('swap', 'Tauschanfragen anderer Beschäftigter anzeigen', !!p.swap) + '</div></section></div>';
  }

  // ---------------------------------------------------------------- Ereignisse
  function setup() {
    var view = $('#view');
    view.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      var act = t.getAttribute('data-act');
      if (t.hasAttribute('data-stop')) { state.stop = +t.getAttribute('data-stop'); route(); }
      else if (act === 'print') window.print();
      else if (act === 'swap') hint('Diensttausch nicht möglich', ['Die Frist für Diensttausche in KW 52 und KW 53 endet am 22.12.2026 um 18:00 Uhr.', 'Für Dezember liegt bereits ein genehmigter Tausch vor. Weitere Tausche bitte direkt mit der Disposition klären (Durchwahl 210).']);
      else if (act === 'vacation') hint('Urlaub beantragen', ['Vom 21.12.2026 bis 03.01.2027 werden keine Anträge für das neue Urlaubsjahr angenommen.', 'Resturlaub aus 2026 verfällt erst am 31.03.2027.']);
      else if (act === 'doc') hint('Dokument nicht verfügbar', ['Diese Datei lässt sich nur im Firmennetz oder über VPN öffnen.']);
    });
    view.addEventListener('change', function (e) {
      var t = e.target, f = t.getAttribute('data-f');
      if (t.hasAttribute('data-month')) { state.month = t.value; route(); }
      else if (t.hasAttribute('data-stopsel')) { state.stop = +t.value; route(); }
      else if (t.hasAttribute('data-pref')) { var p = store(PREF_KEY) || {}; p[t.getAttribute('data-pref')] = t.checked; store(PREF_KEY, p); }
      else if (f) {
        state[f] = t.value;
        if (f[0] === 'r') { fillRadio(); neuStarten($('#radio-body'), 'gefiltert'); return; }
        if (state.von > state.bis) { if (f === 'von') state.bis = state.von; else state.von = state.bis; $('[data-f=von]').value = state.von; $('[data-f=bis]').value = state.bis; }
        fillTrips(); neuStarten($('#trip-body'), 'gefiltert');
      }
    });
    view.addEventListener('input', function (e) { if (e.target.id === 'radio-q') { state.rq = e.target.value; fillRadio(); } });
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-logout]')) logout();
      var o = e.target.closest('[data-open]'); if (o) $('#' + o.getAttribute('data-open')).showModal();
      var c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close();
      if (!e.target.closest('#search')) $('#search-results').hidden = true;
    });

    var input = $('#search-input'), res = $('#search-results'), cur = 0;
    var EXTRA = { dienstplan: 'schicht tausch früh spät änderungshistorie', fahrten: 'fahrerkarte betriebsfahrt', gps: 'karte route position', fahrplan: 'abfahrt haltestelle sonderfahrplan heiligabend silvester', leitstelle: 'funk meldung', dokumente: 'dienstanweisung abrechnung', profil: 'telefon diensthandy profil', urlaub: 'resturlaub antrag' };
    function find() {
      var q = input.value.trim().toLowerCase(); cur = 0;
      if (!q) { res.hidden = true; return; }
      var list = Object.keys(PAGES).map(function (k) { return [k, PAGES[k].t, MENU[PAGES[k].m].t, EXTRA[k] || '']; })
        .concat(DATA.news.map(function (n) { return ['mitteilungen/' + n.id, n.title, 'Mitteilung ' + n.nr, n.body.join(' ')]; }))
        .filter(function (x) { return (x[1] + ' ' + x[3]).toLowerCase().indexOf(q) >= 0; }).slice(0, 8);
      res.innerHTML = list.map(function (x, i) { return '<a href="#/' + x[0] + '"' + (i ? '' : ' class="aktiv"') + '><span>' + esc(x[1]) + '</span><small>' + esc(x[2]) + '</small></a>'; }).join('') || '<p>Keine Treffer.</p>';
      res.hidden = false;
    }
    function done() { input.value = ''; res.hidden = true; input.blur(); }
    input.addEventListener('input', find); input.addEventListener('focus', find);
    input.addEventListener('keydown', function (e) {
      var l = $$('a', res);
      if (e.key === 'Escape') done();
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && l.length) { e.preventDefault(); cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length; l.forEach(function (x, i) { x.classList.toggle('aktiv', i === cur); }); }
    });
    $('#search').addEventListener('submit', function (e) { e.preventDefault(); var l = $$('a', res)[cur]; if (!res.hidden && l) { location.hash = l.getAttribute('href'); done(); } });
    res.addEventListener('click', function (e) { if (e.target.closest('a')) done(); });
  }

  function boot() {
    setupLogin(); setup();
    window.addEventListener('hashchange', route); window.addEventListener('resize', marke);
    if (document.fonts) document.fonts.ready.then(marke);
    var saved = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
    if (!saved) return showLogin();
    decrypt(saved).then(enter, function () { sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY); showLogin(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
