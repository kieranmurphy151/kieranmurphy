/* Shotline: wrecks around Ireland for divers. Data: wrecks.json (one record per wreck, short keys, see README),
   records/rN.json (survey history, loaded when someone opens it), coast.json (outline used only if map tiles fail). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var css = getComputedStyle(document.documentElement);
  var COL = { 1: css.getPropertyValue('--d1').trim(), 2: css.getPropertyValue('--d2').trim(), 3: css.getPropertyValue('--d3').trim(),
              4: css.getPropertyValue('--d4').trim(), 5: css.getPropertyValue('--d5').trim(), u: css.getPropertyValue('--du').trim() };
  var EDGE = '#0E1E2C', SNAG = '#5E6E79';
  var IRELAND = [[51.25, -10.9], [55.5, -5.35]];
  var PAGE = 150;

  var KEY = 'shotline-v1';
  var state = { max: 999, unfound: false, snags: false, base: 'sea', marks: false, sort: 'depth' };
  try { var saved = JSON.parse(localStorage.getItem(KEY) || '{}'); for (var k in saved) if (k in state) state[k] = saved[k]; } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  var D = [], byId = {}, marks = {}, layer, map, sel = null, me = null, meMark = null, shown = PAGE, labels = [], recCache = {};
  var mobile = window.matchMedia('(max-width: 899px)');

  /* ---------- helpers ---------- */
  function depthOf(w) { return w.dr ? 0 : (w.top != null ? w.top : (w.sea != null ? w.sea : null)); }
  function band(w) { var v = depthOf(w); if (v == null) return 'u'; return v <= 20 ? 1 : v <= 30 ? 2 : v <= 40 ? 3 : v <= 60 ? 4 : 5; }
  function fm(v) { return v == null ? '' : (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1)); }
  function nm(a, b) {   // nautical miles and true bearing from a to b
    var R = 3440.065, p1 = a.lat * Math.PI / 180, p2 = b.lat * Math.PI / 180, dp = p2 - p1, dl = (b.lng - a.lng) * Math.PI / 180;
    var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    var y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return { d: 2 * R * Math.asin(Math.sqrt(h)), b: (Math.atan2(y, x) * 180 / Math.PI + 360) % 360 };
  }
  function ddm(v, pos, neg, w) { var h = v >= 0 ? pos : neg, a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60;
    if (m >= 59.9995) { d++; m = 0; } return String(d).padStart(w, '0') + '°' + m.toFixed(3).padStart(6, '0') + '′' + h; }
  function toast(t) { var el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 2400); }
  function isUnfound(w) { return w.s === 'u'; }
  function kindLabel(w) { return w.k === 's' ? "Fishermen's snag" : w.k === 'o' ? (w.t || 'Obstruction') : (w.t || 'Wreck'); }

  function visible(w) {
    if (w.k === 's') { if (!state.snags) return false; }
    else if (isUnfound(w) && !state.unfound) return false;
    if (state.max < 999) { var v = depthOf(w); if (v == null || v > state.max) return false; }
    return true;
  }
  function matches(w, q) {
    if (!q) return true;
    return (w.n + ' ' + (w.t || '') + ' ' + (w.cg || '') + ' ' + (w.rt || '') + ' ' + (w.by || '')).toLowerCase().indexOf(q) !== -1;
  }

  /* ---------- map ---------- */
  function markerStyle(w, on) {
    var b = band(w), z = map ? map.getZoom() : 7;
    var r = w.k === 's' ? (z >= 11 ? 4 : 3) : (z <= 7 ? 4 : z <= 9 ? 5 : z <= 11 ? 6.5 : 8);
    if (on) r += 3;
    if (w.k === 's') return { radius: r, color: '#fff', weight: 1, fillColor: SNAG, fillOpacity: 1, opacity: 0.9, dashArray: null };
    if (isUnfound(w)) return { radius: r, color: COL[b], weight: on ? 3.5 : 2.2, fillColor: '#fff', fillOpacity: 0.85, opacity: 1, dashArray: '3 2.5' };
    return { radius: r, color: on ? '#fff' : EDGE, weight: on ? 3 : 1.25, fillColor: COL[b], fillOpacity: 1, opacity: 1, dashArray: null };
  }

  function initMap() {
    map = L.map('map', { preferCanvas: true, zoomControl: false, minZoom: 5, maxZoom: 17, zoomSnap: 0.5, worldCopyJump: false,
      maxBounds: [[47, -20], [60, 3]], maxBoundsViscosity: 0.6 });
    if (!mobile.matches) L.control.zoom({ position: 'topleft' }).addTo(map);
    map.attributionControl.setPrefix(false);
    var bases = {
      sea: L.tileLayer('https://tiles.emodnet-bathymetry.eu/2020/baselayer/web_mercator/{z}/{x}/{y}.png',
        { maxNativeZoom: 15, maxZoom: 17, attribution: 'Seabed © <a href="https://emodnet.ec.europa.eu/en/bathymetry">EMODnet Bathymetry</a> · Wrecks © UKHO (OGL)' }),
      osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        { maxZoom: 17, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Wrecks © UKHO (OGL)' })
    };
    var seamarks = L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', { maxZoom: 17, attribution: 'Seamarks © OpenSeaMap' });
    var current = null, loads = 0, errors = 0, fallback = null;
    function setBase(b) {
      if (current) map.removeLayer(current);
      current = bases[b] || bases.sea; current.addTo(map); current.bringToBack();
      document.querySelectorAll('#basemap button').forEach(function (x) { x.setAttribute('aria-checked', String(x.dataset.b === b)); });
    }
    Object.keys(bases).forEach(function (b) {
      bases[b].on('tileload', function () { loads++; });
      bases[b].on('tileerror', function () { errors++; if (errors >= 4 && loads === 0) useOutline(); });
    });
    function useOutline() {   // tiles blocked or down: draw the coast from our own outline so the map still reads
      if (fallback) return;
      fallback = true;
      fetch('data/coast.json').then(function (r) { return r.json(); }).then(function (g) {
        L.geoJSON(g, { interactive: false, style: { color: '#7F8C83', weight: 1, fillColor: '#EDEAE0', fillOpacity: 1 } }).addTo(map).bringToBack();
      }).catch(function () {});
    }
    setBase(state.base);
    if (state.marks) seamarks.addTo(map);
    $('t-marks').checked = state.marks;
    $('basemap').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; state.base = b.dataset.b; save(); setBase(state.base); });
    $('t-marks').addEventListener('change', function () { state.marks = this.checked; save(); if (state.marks) seamarks.addTo(map); else map.removeLayer(seamarks); });

    var Scale = L.Control.extend({ options: { position: 'bottomright' },
      onAdd: function (m) { this._d = L.DomUtil.create('div', 'scale'); m.on('zoomend moveend', this._u, this); return this._d; },
      _u: function () { var m = this._map, y = m.getSize().y / 2, mpp = m.distance(m.containerPointToLatLng([0, y]), m.containerPointToLatLng([100, y])) / 100;
        var nice = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50], v = nice[0]; nice.forEach(function (n) { if (n * 1852 / mpp <= 110) v = n; });
        this._d.innerHTML = v + ' nautical mile' + (v === 1 ? '' : 's') + '<i style="width:' + Math.round(v * 1852 / mpp) + 'px"></i>'; } });
    new Scale().addTo(map);

    layer = L.layerGroup().addTo(map);
    map.fitBounds(IRELAND, { padding: [8, 8] });
    map.on('moveend', function () { if (!sel) { shown = PAGE; renderList(); } updateLabels(); });
    map.on('zoomend', restyle);
    map.on('click', function () { if (sel) closeDetail(); });
  }

  function buildMarkers() {
    D.forEach(function (w) {
      var m = L.circleMarker([w.a, w.o], markerStyle(w, false));
      m.bindTooltip(esc(w.n), { direction: 'top', offset: [0, -6], className: 'wtip' });
      m.on('click', function (e) { L.DomEvent.stopPropagation(e); select(w.id, { from: 'map' }); });
      marks[w.id] = m;
    });
  }
  function drawMarkers() {
    layer.clearLayers();
    D.forEach(function (w) { if (visible(w) && matches(w, query())) layer.addLayer(marks[w.id]); });
    if (sel && marks[sel]) { layer.addLayer(marks[sel]); marks[sel].setStyle(markerStyle(byId[sel], true)).bringToFront(); }
    updateLabels();
  }
  function restyle() { D.forEach(function (w) { marks[w.id].setStyle(markerStyle(w, w.id === sel)); }); if (sel) marks[sel].bringToFront(); }
  function updateLabels() {
    labels.forEach(function (m) { m.closeTooltip(); m.unbindTooltip(); m.bindTooltip(esc(byId[m._wid].n), { direction: 'top', offset: [0, -6] }); });
    labels = [];
    if (!map || map.getZoom() < 11.5) return;
    var b = map.getBounds(), n = 0;
    D.forEach(function (w) {
      if (n >= 60 || w.k === 's' || !layer.hasLayer(marks[w.id]) || !b.contains([w.a, w.o])) return;
      var m = marks[w.id]; m._wid = w.id; m.unbindTooltip();
      m.bindTooltip(esc(w.n.replace(/ \((possibly|probably)\)$/, '')), { permanent: true, direction: 'right', offset: [8, 0], className: 'wlabel', interactive: false });
      labels.push(m); n++;
    });
  }

  /* ---------- list ---------- */
  function query() { return $('q').value.trim().toLowerCase(); }
  function origin() { return me || (map ? map.getCenter() : L.latLng(53.4, -8)); }
  function rows() {
    var q = query(), b = map.getBounds().pad(0.02);
    var out = D.filter(function (w) { return visible(w) && matches(w, q) && (q || b.contains([w.a, w.o])); });
    var o = origin();
    var dist = function (w) { return w._d != null ? w._d : (w._d = nm(o, L.latLng(w.a, w.o)).d); };
    D.forEach(function (w) { w._d = null; });
    var s = state.sort;
    out.sort(function (a, c) {
      if (s === 'near') return dist(a) - dist(c);
      if (s === 'year') return (a.y || 9999) - (c.y || 9999) || a.n.localeCompare(c.n);
      if (s === 'name') return a.n.localeCompare(c.n);
      var da = depthOf(a), dc = depthOf(c);
      return (da == null ? 9999 : da) - (dc == null ? 9999 : dc) || a.n.localeCompare(c.n);
    });
    return out;
  }
  function metaLine(w) {
    var bits = [];
    if (w.k === 's') bits.push("Fishermen's snag");
    else {
      bits.push(w.t || (w.k === 'o' ? 'Obstruction' : 'Wreck'));
      if (w.y) bits.push(w.y);
      if (isUnfound(w)) bits.push('not yet found');
      else if (w.c && w.c !== 'Sank') bits.push(w.c.toLowerCase());
    }
    if (state.sort === 'near' && me) bits.push(nm(me, L.latLng(w.a, w.o)).d.toFixed(1) + ' nm');
    return bits.join(' · ');
  }
  function depthCell(w) {
    if (w.dr) return 'Dries<small>at low tide</small>';
    if (w.top != null) return fm(w.top) + ' m<small>' + (w.q === 'c' ? 'clearance' : 'to top') + '</small>';
    if (w.sea != null) return fm(w.sea) + ' m<small>seabed</small>';
    return '–<small>depth unknown</small>';
  }
  function dot(w) {
    if (w.k === 's') return '<span class="mk s"></span>';
    var b = band(w);
    return '<span class="mk' + (isUnfound(w) ? ' u' : '') + '" style="' + (isUnfound(w) ? 'border-color:' : 'background:') + COL[b] + '"></span>';
  }
  function renderList() {
    if (!map) return;
    var r = rows(), q = query(), n = r.length;
    var total = D.filter(visible).length;
    $('rtitle').innerHTML = q ? '<span class="num">' + n + '</span> ' + (n === 1 ? 'match' : 'matches')
      : (n === total ? '<span class="num">' + n + '</span> ' + (n === 1 ? 'wreck' : 'wrecks')
                     : '<span class="num">' + n + '</span> in view');
    var list = $('list');
    if (!n) {
      list.innerHTML = '<li class="empty">' + (q ? 'No wreck by that name with these filters.' : 'No wrecks in this part of the map with these filters.') +
        '<br><button class="btn" type="button" id="zoom-all">Show all of Ireland</button></li>';
      $('zoom-all').onclick = function () { $('q').value = ''; map.fitBounds(IRELAND, { padding: [8, 8] }); drawMarkers(); };
      $('more').hidden = true; return;
    }
    list.innerHTML = r.slice(0, shown).map(function (w) {
      return '<li><button type="button" data-id="' + esc(w.id) + '">' + dot(w) + '<span class="nm">' + esc(w.n) + '</span><span class="dp">' + depthCell(w) +
        '</span><span class="mt">' + esc(metaLine(w)) + '</span></button></li>';
    }).join('');
    $('more').hidden = n <= shown;
    $('more').textContent = 'Show ' + Math.min(PAGE, n - shown) + ' more';
  }
  function counts() {
    $('n-unfound').textContent = D.filter(function (w) { return w.k !== 's' && isUnfound(w); }).length;
    $('n-snags').textContent = D.filter(function (w) { return w.k === 's'; }).length;
  }

  /* ---------- detail ---------- */
  function profile(w) {   // side view: surface, the wreck standing off the seabed, seabed
    if (w.dr || w.top == null || w.sea == null || w.sea <= w.top) return '';
    var H = 54, W = 320, k = (H - 10) / w.sea, top = 4 + w.top * k, bed = 4 + w.sea * k;
    var hull = 'M118,' + bed.toFixed(1) + ' L124,' + top.toFixed(1) + ' L188,' + top.toFixed(1) + ' L202,' + bed.toFixed(1) + ' Z';
    return '<div class="profile" aria-hidden="true"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
      '<line x1="0" y1="4" x2="' + W + '" y2="4" stroke="var(--sea)" stroke-width="1.5" stroke-dasharray="5 4"/>' +
      '<line x1="160" y1="4" x2="160" y2="' + top.toFixed(1) + '" stroke="var(--ink-2)" stroke-width="1"/>' +
      '<circle cx="160" cy="4" r="3.2" fill="var(--signal)"/>' +
      '<path d="' + hull + '" fill="' + COL[band(w)] + '" stroke="' + EDGE + '" stroke-width="1"/>' +
      '<path d="M0,' + bed.toFixed(1) + ' H' + W + ' V' + H + ' H0 Z" fill="var(--surface-2)"/>' +
      '<line x1="0" y1="' + bed.toFixed(1) + '" x2="' + W + '" y2="' + bed.toFixed(1) + '" stroke="var(--ink-2)" stroke-width="1"/></svg></div>';
  }
  function detailHTML(w) {
    var sub = [kindLabel(w), w.k !== 's' ? w.f : '', w.d ? 'lost ' + w.d : (w.y ? 'lost ' + w.y : '')].filter(Boolean).join(' · ');
    var flags = [];
    if (isUnfound(w)) flags.push('<span class="flag warn">Not found when surveyed: position may be out</span>');
    else if (w.ap) flags.push('<span class="flag warn">Approximate position</span>');
    if (w.s === 'h') flags.push('<span class="flag">Protected historic wreck</span>');
    if (w.old) flags.push('<span class="flag warn">Over 100 years old: licence needed to dive</span>');
    var dep = [];
    if (w.dr) dep.push('<div><b>Dries</b><span>uncovers at low tide</span></div>');
    else {
      if (w.top != null) dep.push('<div><b>' + fm(w.top) + ' m</b><span>' + (w.q === 'c' ? 'clearance over it' : 'to the top') + '</span></div>');
      if (w.sea != null) dep.push('<div><b>' + fm(w.sea) + ' m</b><span>seabed</span></div>');
      if (w.ht) dep.push('<div><b>' + fm(w.ht) + ' m</b><span>off the bottom</span></div>');
    }
    var f = [];
    var add = function (k, v) { if (v) f.push('<dt>' + k + '</dt><dd>' + esc(v) + '</dd>'); };
    if (w.k !== 's') {
      add('How lost', w.c ? (w.c + (w.by ? ' by ' + w.by : '')) : '');
      add('Lives lost', w.lv === '0' ? 'None' : w.lv);
      add('Route', w.rt);
      add('Built', w.bu);
      add('Size', w.L ? fm(w.L) + ' m long' + (w.B ? ', ' + fm(w.B) + ' m beam' : '') : (w.sl ? 'About ' + fm(w.sl) + ' m on sonar' : ''));
      add('Tonnage', w.ton ? w.ton + (w.tt ? ' ' + w.tt : '') : '');
      add('Cargo', w.cg ? w.cg.charAt(0).toUpperCase() + w.cg.slice(1) : '');
      if (w.or_ != null) add('Lies', String(Math.round(w.or_)).padStart(3, '0') + '° / ' + String(Math.round((w.or_ + 180) % 360)).padStart(3, '0') + '°');
    }
    add('Seabed', w.bt);
    add('Recorded', w.fy ? (w.ly && w.ly !== w.fy ? w.fy + ' to ' + w.ly : String(w.fy)) : '');
    add('Position from', ({ 'Differential Global Positioning System': 'Differential GPS', 'Global Positioning System': 'GPS' })[w.pm] || w.pm);
    add('UKHO number', w.id);
    var link = location.origin + location.pathname + '#w' + w.id;
    var rng = me ? nm(me, L.latLng(w.a, w.o)) : null;
    return '<div class="dtop"><button class="back" id="back" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>' +
      (query() ? 'Results' : 'Wrecks') + '</button></div>' +
      '<div class="dbody"><h1>' + esc(w.n) + '</h1>' + (sub ? '<p class="dsub">' + esc(sub) + '</p>' : '') +
      (flags.length ? '<div class="flags">' + flags.join('') + '</div>' : '') +
      (dep.length ? '<div class="depths">' + dep.join('') + '</div>' : '<p class="dsub" style="margin-top:14px">No depth on record.</p>') + profile(w) +
      (w.nt ? '<p class="note">' + esc(w.nt) + '</p>' : '') +
      (f.length ? '<dl class="facts">' + f.join('') + '</dl>' : '') +
      '<div class="pos"><div class="ddm">' + ddm(w.a, 'N', 'S', 2) + '&ensp;' + ddm(w.o, 'E', 'W', 3) + '</div>' +
      '<div class="dec">' + w.a.toFixed(5) + ', ' + w.o.toFixed(5) + '</div>' +
      (rng ? '<div class="rng">' + rng.d.toFixed(1) + ' nm from you, bearing ' + String(Math.round(rng.b)).padStart(3, '0') + '°T</div>' : '') +
      '<div class="actions"><button class="btn primary" type="button" id="copy">Copy position</button>' +
      '<button class="btn" type="button" id="share" data-link="' + esc(link) + '">Share</button>' +
      '<a class="btn" href="https://www.google.com/maps/search/?api=1&query=' + w.a + ',' + w.o + '" target="_blank" rel="noopener">Google Maps</a></div></div>' +
      '<details class="rec" id="rec"><summary>UKHO record</summary>' +
      (w.ls ? '<h3>Loss</h3><pre>' + esc(w.ls) + '</pre>' : '') + '<div id="rec-more"><p class="dsub">Loading survey history…</p></div></details></div>';
  }
  function select(id, opt) {
    opt = opt || {};
    var w = byId[id]; if (!w) return;
    var prev = sel; sel = id;
    if (prev && marks[prev]) marks[prev].setStyle(markerStyle(byId[prev], false));
    if (!layer.hasLayer(marks[id])) layer.addLayer(marks[id]);
    marks[id].setStyle(markerStyle(w, true)).bringToFront();
    var dv = $('detail');
    dv.innerHTML = detailHTML(w); dv.hidden = false; dv.scrollTop = 0;
    $('listview').style.display = 'none';
    $('back').onclick = closeDetail;
    $('copy').onclick = function () {
      var t = ddm(w.a, 'N', 'S', 2) + ' ' + ddm(w.o, 'E', 'W', 3);
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('Position copied'); }, function () { toast(t); });
    };
    $('share').onclick = function () {
      var url = this.dataset.link;
      if (navigator.share) navigator.share({ title: w.n + ' – Shotline', url: url }).catch(function () {});
      else (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast('Link copied'); }, function () { toast(url); });
    };
    $('rec').addEventListener('toggle', function () { if (this.open) loadRecord(w); });
    try { history.replaceState(null, '', '#w' + id); } catch (e) {}
    if (mobile.matches) setSheet(sheetState === 'full' ? 'full' : 'half');
    focusOn(w, opt.from === 'map' ? null : Math.max(map.getZoom(), 11));
  }
  function focusOn(w, zoom) {
    var z = zoom || map.getZoom();
    var off = [0, 0];
    if (mobile.matches) off = [0, sheetPx() / 2];
    var p = map.project([w.a, w.o], z).add(off);
    if (zoom || !map.getBounds().pad(-0.15).contains([w.a, w.o]) || mobile.matches) map.setView(map.unproject(p, z), z, { animate: true });
  }
  function closeDetail() {
    if (sel && marks[sel]) marks[sel].setStyle(markerStyle(byId[sel], false));
    sel = null; $('detail').hidden = true; $('listview').style.display = 'flex';
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    drawMarkers(); renderList();
  }
  function loadRecord(w) {
    var c = Number(w.id) % 12, box = $('rec-more');
    var show = function (data) {
      var r = data[w.id] || {}; if (!box || !document.body.contains(box)) return;
      box.innerHTML = (r.rem ? '<h3>Remarks</h3><pre>' + esc(r.rem) + '</pre>' : '') + (r.log ? '<h3>Survey history</h3><pre>' + esc(r.log) + '</pre>' : '') ||
        '<p class="dsub">No survey history on record.</p>';
    };
    if (recCache[c]) return show(recCache[c]);
    fetch('data/records/r' + c + '.json').then(function (r) { return r.json(); }).then(function (d) { recCache[c] = d; show(d); })
      .catch(function () { box.innerHTML = '<p class="dsub">Survey history could not be loaded.</p>'; });
  }

  /* ---------- phone sheet ---------- */
  var sheetState = 'peek';
  function sheetPx(st) {
    var h = $('app').clientHeight; st = st || sheetState;
    return st === 'full' ? h - 8 : st === 'half' ? Math.round(h * 0.56) : 104;
  }
  function setSheet(st) {
    sheetState = st;
    if (!mobile.matches) { $('app').style.removeProperty('--sheet'); return; }
    $('app').style.setProperty('--sheet', sheetPx(st) + 'px');
    $('handle').setAttribute('aria-label', st === 'peek' ? 'Show the list' : 'Show less');
  }
  (function dragSheet() {
    var h = $('handle'), panel = $('panel'), y0 = null, px0 = 0, moved = false;
    h.addEventListener('pointerdown', function (e) { y0 = e.clientY; px0 = panel.getBoundingClientRect().height; moved = false; panel.classList.add('dragging'); h.setPointerCapture(e.pointerId); });
    h.addEventListener('pointermove', function (e) { if (y0 == null) return; var dy = y0 - e.clientY; if (Math.abs(dy) > 4) moved = true;
      var px = Math.max(80, Math.min(sheetPx('full'), px0 + dy)); $('app').style.setProperty('--sheet', px + 'px'); });
    h.addEventListener('pointerup', function (e) {
      if (y0 == null) return; panel.classList.remove('dragging');
      var px = panel.getBoundingClientRect().height; y0 = null;
      if (!moved) { setSheet(sheetState === 'peek' ? 'half' : sheetState === 'half' ? 'full' : 'peek'); return; }
      var opts = ['peek', 'half', 'full'], best = opts.reduce(function (a, b) { return Math.abs(sheetPx(b) - px) < Math.abs(sheetPx(a) - px) ? b : a; });
      setSheet(best);
    });
  })();

  /* ---------- controls ---------- */
  function syncControls() {
    document.querySelectorAll('#depth button').forEach(function (b) { b.setAttribute('aria-checked', String(Number(b.dataset.max) === state.max)); });
    $('t-unfound').checked = state.unfound; $('t-snags').checked = state.snags; $('sort').value = state.sort;
  }
  function refresh() { save(); shown = PAGE; drawMarkers(); renderList(); }
  $('depth').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; state.max = Number(b.dataset.max); syncControls(); refresh(); });
  $('depth').addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    var bs = Array.prototype.slice.call(this.querySelectorAll('button')), i = bs.findIndex(function (b) { return b.getAttribute('aria-checked') === 'true'; });
    var n = bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length]; n.click(); n.focus(); e.preventDefault();
  });
  $('t-unfound').addEventListener('change', function () { state.unfound = this.checked; refresh(); });
  $('t-snags').addEventListener('change', function () { state.snags = this.checked; refresh(); });
  $('sort').addEventListener('change', function () { state.sort = this.value; save(); shown = PAGE; renderList(); });
  var qt; $('q').addEventListener('input', function () { clearTimeout(qt); qt = setTimeout(function () { if (sel) closeDetail(); shown = PAGE; drawMarkers(); renderList();
    if (mobile.matches && query()) setSheet('half'); }, 160); });
  $('q').addEventListener('keydown', function (e) { if (e.key === 'Enter') { var r = rows(); if (r.length === 1) select(r[0].id); this.blur(); } });
  $('list').addEventListener('click', function (e) { var b = e.target.closest('button[data-id]'); if (b) select(b.dataset.id, { from: 'list' }); });
  $('more').addEventListener('click', function () { shown += PAGE; renderList(); });
  $('locate').addEventListener('click', function () {
    if (!navigator.geolocation) { toast('Location isn’t available in this browser'); return; }
    var btn = this; btn.setAttribute('aria-pressed', 'true');
    navigator.geolocation.getCurrentPosition(function (p) {
      me = L.latLng(p.coords.latitude, p.coords.longitude);
      if (meMark) meMark.setLatLng(me); else meMark = L.marker(me, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [16, 16] }), interactive: false, keyboard: false }).addTo(map);
      state.sort = 'near'; syncControls(); save();
      map.setView(me, Math.max(map.getZoom(), 10));
      if (sel) select(sel); else renderList();
    }, function () { btn.setAttribute('aria-pressed', 'false'); toast('Couldn’t get your location'); }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  });
  var dlg = $('about');
  function openAbout(e) { if (e) e.preventDefault(); if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
  $('about-btn').addEventListener('click', openAbout);
  $('about-link').addEventListener('click', openAbout);
  $('about-close').addEventListener('click', function () { dlg.close ? dlg.close() : dlg.removeAttribute('open'); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sel && !(dlg.open)) closeDetail(); });
  mobile.addEventListener('change', function () { setSheet(sheetState); map.invalidateSize(); });
  window.addEventListener('resize', function () { setSheet(sheetState); });
  window.addEventListener('hashchange', function () { var m = location.hash.match(/^#w(\d+)$/); if (m && m[1] !== sel) select(m[1], { from: 'link' }); });

  /* ---------- start ---------- */
  syncControls(); setSheet('peek');
  initMap();
  fetch('data/wrecks.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (data) {
    D = data; D.forEach(function (w) { byId[w.id] = w; });
    counts(); buildMarkers(); drawMarkers(); renderList();
    var m = location.hash.match(/^#w(\d+)$/);
    if (m && byId[m[1]]) { var w = byId[m[1]]; if (w.k === 's') state.snags = true; else if (isUnfound(w)) state.unfound = true; syncControls(); drawMarkers(); select(m[1], { from: 'link' }); }
  }).catch(function () { $('rtitle').textContent = 'The wreck list couldn’t be loaded. Try again in a moment.'; });
})();
