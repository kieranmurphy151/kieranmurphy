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
  var state = { max: 999, eras: [], lens: [], show: { w: true, u: false, r: false, s: false, i: false }, dv: false, m3: false, base: 'sea', marks: false, sort: 'depth' };
  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    for (var k in saved) if (k in state) state[k] = saved[k];
    if (saved.unfound) state.show.u = true;
    if (saved.snags) state.show.s = true;
    if (!state.show || typeof state.show !== 'object') state.show = { w: true, u: false, r: false, s: false, i: false };
    if (!Array.isArray(state.eras)) state.eras = [];
    if (!Array.isArray(state.lens)) state.lens = [];
  } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  var wreckBoxes = [], drawLandRef = function () {};
  var D = [], byId = {}, marks = {}, layer, map, sel = null, me = null, meMark = null, shown = PAGE, labels = [], recCache = {};
  var mobile = window.matchMedia('(max-width: 899px)');
  var touch = window.matchMedia('(pointer: coarse)').matches;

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
  function group(w) { return w.k === 's' ? 's' : w.dv ? 'w' : w.s === 'u' ? 'u' : w.s === 'r' ? 'r' : w.s === 'i' ? 'i' : 'w'; }
  function lenOf(w) { return w.L || w.sl || null; }
  var MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
  function lossDate(w) {   // the earliest the wreck could have been lost, so the 100-year flag errs on the side of a licence
    var m = /(?:(\d{1,2}) )?(?:([A-Z][a-z]{2})[a-z]* )?(\d{4})/.exec(w.d || '');
    if (m) return new Date(+m[3], m[2] in MON ? MON[m[2]] : 0, m[1] ? +m[1] : 1);
    return w.y ? new Date(w.y, 0, 1) : null;
  }
  function isOld(w) {   // Republic of Ireland: wrecks over 100 years old are protected, and diving one needs a licence
    if (w.j !== 'IE' || w.k === 's') return false;
    var d = lossDate(w), c = new Date(); if (!d) return false;
    c.setFullYear(c.getFullYear() - 100); return d <= c;
  }
  var ERAS = [
    { id: 'p', label: 'Before 1900', t: function (y) { return y != null && y < 1900; } },
    { id: 'a', label: '1900–1913', t: function (y) { return y >= 1900 && y <= 1913; } },
    { id: 'w1', label: 'First World War', sub: '1914–18', t: function (y) { return y >= 1914 && y <= 1918; } },
    { id: 'b', label: '1919–1938', t: function (y) { return y >= 1919 && y <= 1938; } },
    { id: 'w2', label: 'Second World War', sub: '1939–45', t: function (y) { return y >= 1939 && y <= 1945; } },
    { id: 'c', label: '1946–1999', t: function (y) { return y >= 1946 && y <= 1999; } },
    { id: 'd', label: '2000 on', t: function (y) { return y >= 2000; } },
    { id: 'x', label: 'Date unknown', t: function (y) { return y == null; } }];
  var LENS = [
    { id: 's', label: 'Under 20 m', t: function (L) { return L != null && L < 20; } },
    { id: 'm', label: '20–50 m', t: function (L) { return L >= 20 && L < 50; } },
    { id: 'l', label: '50–100 m', t: function (L) { return L >= 50 && L < 100; } },
    { id: 'xl', label: '100 m or more', t: function (L) { return L >= 100; } },
    { id: 'x', label: 'Length unknown', t: function (L) { return L == null; } }];
  var SHOWS = [
    { id: 'w', label: 'Charted wrecks', key: '<span class="key" style="background:var(--d2);border:1.5px solid #0E1E2C"></span>' },
    { id: 'u', label: 'Wrecks not yet found', key: '<span class="key" style="background:#fff;border:2px dashed #8A969E"></span>' },
    { id: 'r', label: 'Salvaged or removed', key: '<span class="key" style="background:#fff;border:2px solid #6B7780"></span>' },
    { id: 's', label: "Fishermen's marks", key: '<span class="key" style="width:8px;height:8px;background:#5E6E79"></span>' },
    { id: 'i', label: 'Other recorded wrecks', note: 'In the Wreck Inventory of Ireland but not charted: positions often approximate', key: '<span class="key" style="background:#F1E6CC;border:1.5px solid #6B5530;border-radius:3px"></span>' }];
  var byKey = function (arr) { var o = {}; arr.forEach(function (x) { o[x.id] = x; }); return o; };
  var ERA = byKey(ERAS), LEN = byKey(LENS);
  function kindLabel(w) { return w.k === 's' ? "Fishermen's mark" : w.k === 'o' ? (w.t || 'Obstruction') : (w.t || 'Wreck'); }

  function visible(w, except) {   // except: leave one filter out, to count what each option would add
    if (except !== 'show' && !state.show[group(w)]) return false;
    if (except !== 'dv' && state.dv && !w.dv) return false;
    if (except !== 'm3' && state.m3 && !w.m3) return false;
    if (except !== 'depth' && state.max < 999) { var v = depthOf(w); if (v == null || v > state.max) return false; }
    if (except !== 'era' && state.eras.length && !state.eras.some(function (id) { return ERA[id] && ERA[id].t(w.y); })) return false;
    if (except !== 'len' && state.lens.length) { var L = lenOf(w); if (!state.lens.some(function (id) { return LEN[id] && LEN[id].t(L); })) return false; }
    return true;
  }
  function matches(w, q) {
    if (!q) return true;
    return (w.n + ' ' + (w.al || '') + ' ' + (w.t || '') + ' ' + (w.cg || '') + ' ' + (w.rt || '') + ' ' + (w.by || '') + ' ' + (w.wn || '') + ' ' +
      (w.nr ? w.nr[0] : '') + ' ' + (w.tw || '') + ' ' + (w.px ? w.px.join(' ') : '') + ' ' + (w.pl || '') + ' ' + (w.co || '') + ' ' + (w.hr || '')).toLowerCase().indexOf(q) !== -1;
  }

  /* ---------- map ---------- */
  function markerStyle(w, on) {
    var b = band(w), z = map ? map.getZoom() : 7;
    var r = w.k === 's' ? (z >= 11 ? 4 : 3) : (z <= 7 ? 4 : z <= 9 ? 5 : z <= 11 ? 6.5 : 8);
    if (on) r += 3;
    if (w.k === 's') return { radius: r, color: '#fff', weight: 1, fillColor: SNAG, fillOpacity: 1, opacity: 0.9, dashArray: null };
    if (isUnfound(w)) return { radius: r, color: COL[b], weight: on ? 3.5 : 2.2, fillColor: '#fff', fillOpacity: 0.85, opacity: 1, dashArray: '3 2.5' };
    if (w.s === 'r') return { radius: r, color: on ? '#11243A' : '#6B7780', weight: on ? 3.5 : 2.2, fillColor: '#fff', fillOpacity: 0.75, opacity: 1, dashArray: null };
    if (w.s === 'i') return { radius: Math.max(3.5, r - 1), color: on ? '#fff' : '#6B5530', weight: on ? 3 : 1.5, fillColor: w.sea != null ? COL[b] : '#F1E6CC', fillOpacity: 1, opacity: 1, dashArray: null };
    return { radius: r, color: on ? '#fff' : EDGE, weight: on ? 3 : 1.25, fillColor: COL[b], fillOpacity: 1, opacity: 1, dashArray: null };
  }

  function initMap() {
    map = L.map('map', { preferCanvas: true, renderer: L.canvas({ padding: 0.5, tolerance: touch ? 8 : 4 }), clickTolerance: touch ? 10 : 5, zoomControl: false, minZoom: 5, maxZoom: 17, zoomSnap: 0.5, worldCopyJump: false,
      maxBounds: [[47, -20], [60, 3]], maxBoundsViscosity: 0.6 });
    if (!mobile.matches) L.control.zoom({ position: 'topleft' }).addTo(map);
    map.attributionControl.setPrefix(false);
    var bases = {
      sea: L.tileLayer('https://tiles.emodnet-bathymetry.eu/2020/baselayer/web_mercator/{z}/{x}/{y}.png',
        { maxNativeZoom: 15, maxZoom: 17, attribution: 'Seabed © <a href="https://emodnet.ec.europa.eu/en/bathymetry">EMODnet Bathymetry</a> · Wrecks © UKHO (OGL)' }),
      sea2: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}',   // backup seabed map
        { maxNativeZoom: 13, maxZoom: 17, attribution: 'Seabed © Esri, GEBCO, NOAA, Garmin, HERE and others · Wrecks © UKHO (OGL)' }),
      osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        { maxZoom: 17, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Wrecks © UKHO (OGL)' })
    };
    var seamarks = L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', { maxZoom: 17, attribution: 'Seamarks © OpenSeaMap contributors' });
    var current = null, loads = 0, errors = 0, fallback = null, seaBackup = false;
    function setBase(b) {
      if (current) map.removeLayer(current);
      current = b === 'sea' && seaBackup ? bases.sea2 : bases[b] || bases.sea; current.addTo(map); current.bringToBack(); drawLand();
      document.querySelectorAll('#basemap button, #basemap2 button').forEach(function (x) { x.setAttribute('aria-checked', String(x.dataset.b === b)); });
    }
    Object.keys(bases).forEach(function (b) {
      bases[b].on('tileload', function () { loads++; });
      bases[b].on('tileerror', function () { errors++; if (errors >= 4 && loads === 0) tilesFailed(); });
    });
    function tilesFailed() {   // EMODnet not loading: try the backup seabed map before falling back to the outline
      if (current === bases.sea && !seaBackup) { seaBackup = true; errors = 0; setBase('sea'); return; }
      useOutline();
    }
    function useOutline() {   // tiles blocked or down: draw the coast from our own outline so the map still reads
      if (fallback) return;
      fallback = true; $('tilenote').hidden = false;
      fetch('data/coast.json').then(function (r) { return r.json(); }).then(function (g) {
        map.createPane('coast'); map.getPane('coast').style.zIndex = 250; map.getPane('coast').style.pointerEvents = 'none';
        L.geoJSON(g, { pane: 'coast', renderer: L.canvas({ pane: 'coast', padding: 0.5 }), interactive: false,
          style: { color: '#7F8C83', weight: 1, fillColor: '#EDEAE0', fillOpacity: 1 } }).addTo(map);
      }).catch(function () {});
      drawLand();
    }
    /* land detail over the seabed map: county borders, county names, towns and villages (the street map has its own) */
    map.createPane('land'); map.getPane('land').style.zIndex = 380; map.getPane('land').style.pointerEvents = 'none';
    map.createPane('places'); map.getPane('places').style.zIndex = 410; map.getPane('places').style.pointerEvents = 'none';   // town names sit above the dots, so a city among wrecks stays readable
    var landR = L.canvas({ pane: 'land', padding: 0.5 }), land = null, borderLine = null, placeNames = L.layerGroup().addTo(map);
    function drawLand() {
      if (!land || !map) return;
      var z = map.getZoom(), on = state.base === 'sea' || fallback;
      if (!borderLine) borderLine = L.polyline(land.borders, { renderer: landR, pane: 'land', color: '#55625C', weight: 1.1, opacity: 0.75, dashArray: '5 4', interactive: false });
      if (on && z >= 7) { if (!map.hasLayer(borderLine)) borderLine.addTo(map); } else if (map.hasLayer(borderLine)) map.removeLayer(borderLine);
      placeNames.clearLayers();
      if (!on) return;
      var b = map.getBounds().pad(0.05), taken = wreckBoxes.slice(), dots = [];
      layer.eachLayer(function (m) { var q = map.latLngToContainerPoint(m.getLatLng()); if (q.x > -40 && q.y > -20 && q.x < 4000 && q.y < 4000) dots.push([q.x - 6, q.y - 6, q.x + 6, q.y + 6]); });
      var over = function (r, list) { return list.some(function (q) { return r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]; }); };
      var free = function (r, small) { return !over(r, taken) && !(small && over(r, dots)); };   // big towns can sit beside wreck dots
      var put = function (ll, cls, html, w, h, ax) {
        placeNames.addLayer(L.marker(ll, { pane: 'places', interactive: false, keyboard: false,
          icon: L.divIcon({ className: cls, html: html, iconSize: [w, h], iconAnchor: [ax, h / 2] }) }));
      };
      var min = z >= 11 ? 0 : z >= 10 ? 1000 : z >= 9 ? 2500 : z >= 8 ? 8000 : z >= 7 ? 25000 : 150000, n = 0;
      for (var i = 0; i < land.towns.length && n < 140; i++) {
        var t = land.towns[i]; if (t[3] < min) break;
        if (!b.contains([t[1], t[2]])) continue;
        var p = map.latLngToContainerPoint([t[1], t[2]]), big = t[3] >= 20000, w = t[0].length * (big ? 7.4 : 6.6) + 12;
        var r = [p.x - 4, p.y - 8, p.x + w, p.y + 8], l = [p.x - w, p.y - 8, p.x + 4, p.y + 8], left = false;
        var small = t[3] < 5000;
        if (free(r, true)) {} else if (free(l, true)) { r = l; left = true; }   // first a side clear of wreck dots
        else if (!small && free(r, false)) {} else if (!small && free(l, false)) { r = l; left = true; } else continue;
        taken.push(r); n++;
        put([t[1], t[2]], 'town' + (big ? ' big' : '') + (left ? ' left' : ''), left ? esc(t[0]) + '<i></i>' : '<i></i>' + esc(t[0]), w, 16, left ? w - 3 : 3);
      }
      if (z >= 7.5 && z < 11) land.counties.forEach(function (c) {
        if (!b.contains([c[1], c[2]])) return;
        var p = map.latLngToContainerPoint([c[1], c[2]]), w = c[0].length * 8 + 14, r = [p.x - w / 2, p.y - 9, p.x + w / 2, p.y + 9];
        if (!free(r)) return; taken.push(r); put([c[1], c[2]], 'cname', esc(c[0]), w, 18, w / 2);
      });
    }
    drawLandRef = drawLand;
    (window.requestIdleCallback || function (f) { setTimeout(f, 1500); })(function () {   // after the wrecks: it only adds detail
      fetch('data/land.json').then(function (r) { return r.json(); }).then(function (d) { land = d; drawLand(); }).catch(function () {});
    }, { timeout: 4000 });
    setBase(state.base);
    if (state.marks) seamarks.addTo(map);
    $('t-marks').checked = $('t-marks2').checked = state.marks;
    ['basemap', 'basemap2'].forEach(function (id) { $(id).addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; state.base = b.dataset.b; save(); setBase(state.base); }); });
    ['t-marks', 't-marks2'].forEach(function (id) { $(id).addEventListener('change', function () { state.marks = this.checked; $('t-marks').checked = $('t-marks2').checked = state.marks; save();
      if (state.marks) seamarks.addTo(map); else map.removeLayer(seamarks); }); });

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
    map.on('click', function (e) {   // a tap just beside a dot still opens it; a tap on open water closes the wreck
      var id = nearestMarker(e.containerPoint, touch ? 24 : 14);
      if (id) pick(id); else if (sel) closeDetail();
    });
  }

  var STACK = touch ? 6 : 4;   // dots whose centres are this close overlap too much to pick apart
  function stackAt(id) {   // every visible wreck drawn on the same spot as this one
    var w0 = byId[id], p0 = map.latLngToContainerPoint([w0.a, w0.o]), out = [];
    layer.eachLayer(function (m) { var p = map.latLngToContainerPoint(m.getLatLng()); if (Math.abs(p.x - p0.x) <= STACK && Math.abs(p.y - p0.y) <= STACK) out.push(m._wid); });
    return out;
  }
  function pick(id) {   // open the wreck, or let them choose when several share one spot
    var ids = stackAt(id);
    if (ids.length < 2) return select(id, { from: 'map' });
    ids.sort(function (a, b) { return byId[a].n.localeCompare(byId[b].n); });
    var w0 = byId[id];
    var h = '<div class="stack" role="menu" aria-label="' + ids.length + ' wrecks at this spot"><p class="stack-h">' + ids.length + ' wrecks at this spot</p>' + ids.map(function (i) {
      var w = byId[i]; return '<button type="button" role="menuitem" data-id="' + esc(i) + '"><b>' + esc(w.n) + '</b><span>' + esc([kindLabel(w), w.y].filter(Boolean).join(' · ')) + '</span></button>';
    }).join('') + '</div>';
    var pop = L.popup({ closeButton: true, autoPanPadding: [16, 72], className: 'stackpop', maxWidth: 300, minWidth: 220 }).setLatLng([w0.a, w0.o]).setContent(h).openOn(map);
    var el = pop.getElement();
    Array.prototype.forEach.call(el.querySelectorAll('button[data-id]'), function (b) {
      b.addEventListener('click', function () { map.closePopup(pop); select(b.dataset.id, { from: 'map' }); });
    });
    var first = el.querySelector('button[data-id]'); if (first) first.focus({ preventScroll: true });
  }
  function nearestMarker(pt, maxPx) {
    var best = null, bd = maxPx * maxPx;
    layer.eachLayer(function (m) {
      var p = map.latLngToContainerPoint(m.getLatLng()), dx = p.x - pt.x, dy = p.y - pt.y, d = dx * dx + dy * dy;
      if (d <= bd) { bd = d; best = m._wid; }
    });
    return best;
  }
  function buildMarkers() {
    D.forEach(function (w) {
      var m = L.circleMarker([w.a, w.o], markerStyle(w, false)); m._wid = w.id;
      if (!touch) m.bindTooltip(esc(w.n), { direction: 'top', offset: [0, -6], className: 'wtip' });   // hover names on a mouse only
      m.on('click', function (e) { L.DomEvent.stopPropagation(e); pick(w.id); });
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
  function labelText(w) {
    var n = w.n.replace(/\s*\(.*\)\s*$/, '');
    return /^Unknown wreck/.test(n) ? n.replace('Unknown wreck', 'Unknown') : n;   // "Unknown, 60 m long" 
  }
  function updateLabels() {   // names beside the wrecks once you zoom in, skipping any that would overlap
    labels.forEach(function (m) { m.closeTooltip(); m.unbindTooltip(); if (!touch) m.bindTooltip(esc(byId[m._wid].n), { direction: 'top', offset: [0, -6], className: 'wtip' }); });
    labels = []; wreckBoxes = [];
    if (!map || map.getZoom() < 8.5) return drawLandRef();
    var few = map.getZoom() < 9.5;   // between 8.5 and 9.5, only the known dive sites get names
    var size = map.getSize(), placed = [];
    var cands = D.filter(function (w) {
      if (w.k === 's' || !layer.hasLayer(marks[w.id]) || (few && !w.dv && w.id !== sel)) return false;
      var p = map.latLngToContainerPoint([w.a, w.o]);
      if (p.x < -10 || p.y < -10 || p.x > size.x + 10 || p.y > size.y + 10) return false;
      w._p = p; return true;
    });
    cands.sort(function (a, c) {
      if (a.id === sel) return -1; if (c.id === sel) return 1;
      if (!a.dv !== !c.dv) return a.dv ? -1 : 1;
      var ua = /^Unknown/.test(a.n) ? 1 : 0, uc = /^Unknown/.test(c.n) ? 1 : 0;
      if (ua !== uc) return ua - uc;
      var da = depthOf(a), dc = depthOf(c);
      return (da == null ? 999 : da) - (dc == null ? 999 : dc);
    });
    var dots = cands.map(function (w) { return [w._p.x - 6, w._p.y - 6, w._p.x + 6, w._p.y + 6]; });
    var hit = function (r, q) { return r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]; };
    for (var i = 0; i < cands.length && labels.length < 250; i++) {
      var w = cands[i], t = labelText(w), p = w._p;
      var box = [p.x + 9, p.y - 8, p.x + 13 + t.length * 6.4, p.y + 8];
      if (placed.some(function (q) { return hit(box, q); })) continue;
      if (w.id !== sel && dots.some(function (q, j) { return j !== i && hit(box, q); })) continue;   // the open wreck always gets its name
      placed.push(box); wreckBoxes.push(box);
      var m = marks[w.id]; m._wid = w.id; m.unbindTooltip();
      m.bindTooltip(esc(t), { permanent: true, direction: 'right', offset: [8, 0], className: 'wlabel' + (/^Unknown/.test(w.n) ? ' unk' : ''), interactive: true });
      labels.push(m);
    }
    drawLandRef();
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
    if (w.k === 's') bits.push("Fishermen's mark");
    else {
      bits.push(w.t || (w.k === 'o' ? 'Obstruction' : 'Wreck'));
      if (w.y) bits.push(w.y);
      if (lenOf(w) && !/ m long$/.test(w.n)) bits.push(Math.round(lenOf(w)) + ' m long');
      if (isUnfound(w)) bits.push('not yet found');
      else if (w.s === 'r') bits.push('salvaged');
      else if (w.s === 'i') bits.push(w.src === 'hed' ? 'NI wreck record' : 'Wreck Inventory');
      else if (w.s === 'g') bits.push('INFOMAR survey');
      else if (w.s === 'd') bits.push('dive records');
      else if (w.c && w.c !== 'Sank') bits.push(w.c.toLowerCase());
    }
    if (w.m3) bits.push('3D model');
    if (w.nr && query()) bits.push(nearText(w.nr));
    if (state.sort === 'near' && me) bits.push(nm(me, L.latLng(w.a, w.o)).d.toFixed(1) + ' nm');
    return bits.join(' · ');
  }
  function depthCell(w) {
    if (w.dr) return 'Dries<small>' + (w.sea ? 'seabed ' + fm(w.sea) + ' m' : 'at low tide') + '</small>';
    if (w.top != null) return fm(w.top) + ' m<small>' + (w.q === 'c' ? 'clearance' : 'to top') + '</small>';
    if (w.sea != null) return fm(w.sea) + ' m<small>seabed</small>';
    return '–<small>depth unknown</small>';
  }
  function dot(w) {
    if (w.k === 's') return '<span class="mk s"></span>';
    if (w.s === 'r') return '<span class="mk r"></span>';
    if (w.s === 'i') return '<span class="mk i"' + (w.sea != null ? ' style="background:' + COL[band(w)] + '"' : '') + '></span>';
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
        (activeCount() || state.max < 999 ? '<br><button class="btn" type="button" id="clear-f">Clear filters</button> ' : '') +
        '<br><button class="btn" type="button" id="zoom-all">Show all of Ireland</button></li>';
      $('zoom-all').onclick = function () { $('q').value = ''; map.fitBounds(IRELAND, { padding: [8, 8] }); drawMarkers(); };
      if ($('clear-f')) $('clear-f').onclick = function () { $('fclear').click(); };
      $('more').hidden = true; return;
    }
    list.innerHTML = r.slice(0, shown).map(function (w) {
      return '<li><button type="button" data-id="' + esc(w.id) + '">' + dot(w) + '<span class="nm">' + esc(w.n) + (w.dv ? '<span class="dvt">Dive site</span>' : '') + '</span><span class="dp">' + depthCell(w) +
        '</span><span class="mt">' + esc(metaLine(w)) + '</span></button></li>';
    }).join('');
    $('more').hidden = n <= shown;
    $('more').textContent = 'Show ' + Math.min(PAGE, n - shown) + ' more';
  }
  function count(fn) { var n = 0; for (var i = 0; i < D.length; i++) if (fn(D[i])) n++; return n; }
  function renderFilters() {   // the Filters panel, with how many wrecks each choice would give
    $('o-era').innerHTML = ERAS.map(function (e) {
      var n = count(function (w) { return visible(w, 'era') && e.t(w.y); }), on = state.eras.indexOf(e.id) !== -1;
      return '<button class="opt" type="button" data-era="' + e.id + '" aria-pressed="' + on + '"' + (n || on ? '' : ' disabled') + '>' + esc(e.label) +
        (e.sub ? ' <small>' + e.sub + '</small>' : '') + ' <small>' + n + '</small></button>';
    }).join('');
    $('o-len').innerHTML = LENS.map(function (e) {
      var n = count(function (w) { return visible(w, 'len') && e.t(lenOf(w)); }), on = state.lens.indexOf(e.id) !== -1;
      return '<button class="opt" type="button" data-len="' + e.id + '" aria-pressed="' + on + '"' + (n || on ? '' : ' disabled') + '>' + esc(e.label) + ' <small>' + n + '</small></button>';
    }).join('');
    var ndv = count(function (w) { return visible(w, 'dv') && w.dv; }), nm3 = count(function (w) { return visible(w, 'm3') && w.m3; });
    $('o-show').innerHTML = '<label class="dvopt"><input type="checkbox" data-dv' + (state.dv ? ' checked' : '') + '><svg class="dvk" viewBox="0 0 24 16" aria-hidden="true"><path d="M.75.75H11.5v14.5H.75Z" fill="#fff"/><path d="M11.5.75H23.25L18.4 8l4.85 7.25H11.5Z" fill="#1D4FA3"/><path d="M.75.75H23.25L18.4 8l4.85 7.25H.75Z" fill="none" stroke="#0E1E2C" stroke-width="1.1" stroke-linejoin="round"/></svg><span>Known dive sites only' +
      '<em>Wrecks divers are known to visit, from Irish Wrecks On-Line’s dived wrecks and dive guides</em></span><small>' + ndv + '</small></label>' +
      '<label class="dvopt"><input type="checkbox" data-m3' + (state.m3 ? ' checked' : '') + '><span class="m3k" aria-hidden="true">3D</span><span>With a 3D model only' +
      '<em>Wrecks INFOMAR has mapped in 3D with multibeam sonar</em></span><small>' + nm3 + '</small></label>' + SHOWS.map(function (e) {
      var n = count(function (w) { return visible(w, 'show') && group(w) === e.id; });
      return '<label><input type="checkbox" data-show="' + e.id + '"' + (state.show[e.id] ? ' checked' : '') + '>' + e.key + '<span>' + esc(e.label) +
        (e.note ? '<em>' + esc(e.note) + '</em>' : '') + '</span><small>' + n + '</small></label>';
    }).join('');
    var total = count(function (w) { return visible(w); });
    $('fapply').textContent = total ? 'Show ' + total + ' ' + (total === 1 ? 'wreck' : 'wrecks') : 'Nothing matches';
  }
  function activeCount() {
    var n = 0; if (state.eras.length) n++; if (state.lens.length) n++; if (state.dv) n++; if (state.m3) n++;
    if (!state.show.w || state.show.u || state.show.r || state.show.s || state.show.i) n++;
    return n;
  }
  function renderActive() {   // what's filtered, as chips you can clear one at a time
    var x = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
    var chips = [];
    if (state.eras.length) chips.push(['era', state.eras.map(function (id) { return ERA[id] ? (ERA[id].sub ? ERA[id].sub.replace('–', '–19') : ERA[id].label) : ''; }).join(', ')]);
    if (state.lens.length) chips.push(['len', state.lens.map(function (id) { return LEN[id] ? LEN[id].label : ''; }).join(', ')]);
    if (state.dv) chips.push(['dv', 'Known dive sites only']);
    if (state.m3) chips.push(['m3', 'With a 3D model']);
    if (!state.show.w) chips.push(['show-w', 'No charted wrecks']);
    if (state.show.u) chips.push(['show-u', '+ not yet found']);
    if (state.show.r) chips.push(['show-r', '+ salvaged']);
    if (state.show.s) chips.push(['show-s', "+ fishermen's marks"]);
    if (state.show.i) chips.push(['show-i', '+ other recorded wrecks']);
    $('active').innerHTML = chips.map(function (c) { return '<button class="chip" type="button" data-clear="' + c[0] + '" aria-label="Remove filter: ' + esc(c[1]) + '">' + esc(c[1]) + x + '</button>'; }).join('') +
      (chips.length > 1 ? '<button class="chip clear" type="button" data-clear="all">Clear all</button>' : '');
    var n = activeCount(), b = $('fcount'); b.hidden = !n; b.textContent = n;
    $('fopen').setAttribute('aria-label', 'Filters' + (n ? ', ' + n + ' in use' : ''));
    renderLegend();
    requestAnimationFrame(function () { $('app').style.setProperty('--ftop', ($('filters').offsetHeight || 56) + 'px'); });
  }
  function renderLegend() {
    var h = '<b>Top of wreck</b><span><i style="background:var(--d1)"></i>≤20</span><span><i style="background:var(--d2)"></i>30</span><span><i style="background:var(--d3)"></i>40</span><span><i style="background:var(--d4)"></i>60</span><span><i style="background:var(--d5)"></i>60+ m</span>';
    if (state.show.u) h += '<span><i class="u"></i>not found</span>';
    if (state.show.r) h += '<span><i class="r"></i>salvaged</span>';
    if (state.show.s) h += '<span><i class="s"></i>fishermen’s mark</span>';
    if (state.show.i) h += '<span><i class="i"></i>other recorded</span>';
    $('legend').innerHTML = h;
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
    if (w.dv) flags.push('<span class="flag good">Known dive site</span>');
    if (isUnfound(w)) flags.push('<span class="flag warn">Not found when surveyed: position may be out</span>');
    else if (w.s === 'r') flags.push('<span class="flag warn">Recorded as salvaged or removed: little or nothing may be left</span>');
    else if (w.s === 'd') flags.push('<span class="flag warn">Not charted by the UKHO: position from ' + esc(w.ps || 'dive records') + (w.ap ? ', approximate' : '') + '</span>');
    else if (w.s === 'g') flags.push('<span class="flag">Not charted by the UKHO: found by INFOMAR’s seabed survey</span>');
    else if (w.s === 'i' && w.src === 'hed') flags.push('<span class="flag warn">Not charted by the UKHO: recorded by Northern Ireland’s Historic Environment Division' + (w.ap ? ', position approximate' : '') + '</span>');
    else if (w.s === 'i') flags.push('<span class="flag warn">Not charted by the UKHO' + (/GSI|INFOMAR|National Monuments|side-scan|survey|UKHO/i.test(w.ps || '') ? '' : ': position may be approximate') + '</span>');
    else if (w.ap) flags.push('<span class="flag warn">Approximate position</span>');
    if (w.hd === 'PWA') flags.push('<span class="flag warn">Designated under the Protection of Wrecks Act: diving needs a licence</span>');
    else if (w.s === 'h') flags.push('<span class="flag">Protected historic wreck</span>');
    if (w.hd === 'HMAOO') flags.push('<span class="flag warn">Scheduled historic monument (Northern Ireland): don’t disturb or lift anything</span>');
    if (w.hd === 'PMRA') flags.push('<span class="flag warn">Military remains, protected under the Protection of Military Remains Act 1986</span>');
    if (w.gl && w.s !== 'g') flags.push('<span class="flag good">Found by INFOMAR’s seabed survey</span>');
    if (w.nd) flags.push('<span class="flag warn">Diving prohibited: archaeological exclusion zone</span>');
    if (isOld(w) && !w.nd) flags.push('<span class="flag warn">Over 100 years old: licence needed to dive</span>');
    var dep = [];
    if (w.dr) { dep.push('<div><b>Dries</b><span>part shows at low tide</span></div>'); if (w.sea) dep.push('<div><b>' + fm(w.sea) + ' m</b><span>seabed around it</span></div>'); }
    else {
      if (w.top != null) dep.push('<div><b>' + fm(w.top) + ' m</b><span>' + (w.q === 'c' ? 'clearance over it' : 'to the top') + '</span></div>');
      if (w.sea != null) dep.push('<div><b>' + fm(w.sea) + ' m</b><span>seabed</span></div>');
      if (w.ht) dep.push('<div><b>' + fm(w.ht) + ' m</b><span>off the bottom</span></div>');
    }
    var f = [];
    var add = function (k, v) { if (v) f.push('<dt>' + k + '</dt><dd>' + esc(v) + '</dd>'); };
    if (w.k !== 's') {
      add('How lost', w.c ? (w.c + (w.by ? ' by ' + w.by : '')) : '');
      add('Where', w.pl);
      add('Near', w.nr ? nearText(w.nr) : '');
      add('Lives lost', w.lv === '0' ? 'None' : w.lv);
      add('Route', w.rt);
      add('Built', w.bu);
      add('Size', w.L ? fm(w.L) + ' m long' + (w.B ? ', ' + fm(w.B) + ' m beam' : '') : (w.sl ? 'About ' + fm(w.sl) + ' m on sonar' : ''));
      add('Tonnage', w.ton ? w.ton + (w.tt ? ' ' + w.tt : '') : '');
      add('Cargo', w.cg ? w.cg.charAt(0).toUpperCase() + w.cg.slice(1) : '');
      if (w.or_ != null) add('Lies', String(Math.round(w.or_)).padStart(3, '0') + '° / ' + String(Math.round((w.or_ + 180) % 360)).padStart(3, '0') + '°');
    }
    add('Seabed', w.bt);
    add('Condition (NI record)', w.hc);
    if (w.k === 's') add('Near', w.nr ? nearText(w.nr) : '');
    add('Recorded', w.fy ? (w.ly && w.ly !== w.fy ? w.fy + ' to ' + w.ly : String(w.fy)) : '');
    add('Position from', ({ 'Differential Global Positioning System': 'Differential GPS', 'Global Positioning System': 'GPS' })[w.pm] || w.pm || w.ps);
    if (/^\d/.test(w.id)) add('UKHO number', w.id);
    if (w.gr) add('INFOMAR wreck no.', w.gr.join(', '));
    add('Older UKHO record', w.orid);
    if (w.cp) add('UKHO charted position', ddm(w.cp[0], 'N', 'S', 2) + ' ' + ddm(w.cp[1], 'E', 'W', 3));
    add('Wreck Inventory no.', w.wn);
    add('NI Historic Environment Record', w.hr);
    (w.gpos || []).forEach(function (g) { add('INFOMAR surveyed position' + (g[3] ? ' (' + g[3].toLowerCase() + ')' : ''), ddm(g[0], 'N', 'S', 2) + ' ' + ddm(g[1], 'E', 'W', 3) + ', ' + g[2] + ' m from this one'); });
    var link = location.origin + location.pathname + '#w' + w.id;
    var rng = me ? nm(me, L.latLng(w.a, w.o)) : null;
    return '<div class="dtop"><button class="back" id="back" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>' +
      (query() ? 'Results' : 'Wrecks') + '</button></div>' +
      '<div class="dbody"><h1>' + esc(w.n) + '</h1>' + (sub ? '<p class="dsub">' + esc(sub) + '</p>' : '') +
      (flags.length ? '<div class="flags">' + flags.join('') + '</div>' : '') +
      (dep.length ? '<div class="depths">' + dep.join('') + '</div>' : '<p class="dsub" style="margin-top:14px">No depth on record.</p>') + profile(w) + media(w) +
      (w.iq ? '<p class="dsub">' + (w.iq === 'probably' ? 'Probably' : 'Possibly') + ' the ' + esc(w.n.replace(/\?.*$/, '')) + ', but not confirmed.</p>' : '') +
      (w.al ? '<p class="dsub">Also recorded as ' + esc(w.al) + '</p>' : '') +
      (w.nf && w.nf !== 'local' && w.nf !== 'gsi2' ? '<p class="dsub">The UKHO charts this as an unnamed wreck. The name comes from ' + (({ inv: 'the Wreck Inventory of Ireland', gsi: 'INFOMAR’s seabed survey' })[w.nf] || 'its position on Irish Wrecks On-Line') + '.</p>' : '') +
      (w.gid ? '<p class="dsub">INFOMAR’s seabed survey identifies her.</p>' : '') +
      (w.gn ? '<p class="dsub">INFOMAR’s seabed survey identifies this wreck as ' + (w.gnp ? 'possibly ' : '') + 'the ' + esc(w.gn) + '.</p>' : '') +
      (w.lx ? '<p class="dsub">' + esc(w.lx) + (w.nwid && byId[w.nwid] ? ' <a href="#w' + esc(w.nwid) + '">Go to the ' + esc(byId[w.nwid].n.replace(/\?.*$/, '')) + '</a>' : '') + '</p>' : '') +
      (w.nt ? '<p class="note">' + esc(w.nt) + '</p>' : '') +
      '<section class="story" id="story" aria-live="polite"></section>' +
      (f.length ? '<dl class="facts">' + f.join('') + '</dl>' : '') +
      '<div class="pos"><div class="ddm">' + ddm(w.a, 'N', 'S', 2) + '&ensp;' + ddm(w.o, 'E', 'W', 3) + '</div>' +
      '<div class="dec">' + w.a.toFixed(5) + ', ' + w.o.toFixed(5) + '</div>' +
      (rng ? '<div class="rng">' + rng.d.toFixed(1) + ' nm from you, bearing ' + String(Math.round(rng.b)).padStart(3, '0') + '°T</div>' : '') +
      '<div class="actions"><button class="btn primary" type="button" id="copy">Copy position</button>' +
      '<button class="btn" type="button" id="share" data-link="' + esc(link) + '">Share</button>' +
      '<a class="btn" href="https://www.google.com/maps/search/?api=1&query=' + w.a + ',' + w.o + '" target="_blank" rel="noopener">Google Maps</a></div></div>' +
      (/^\d/.test(w.id) ? '<details class="rec" id="rec"><summary>UKHO record</summary>' +
        (w.ls ? '<h3>Loss</h3><pre>' + esc(w.ls) + '</pre>' : '') + '<div id="rec-more"><p class="dsub">Loading survey history…</p></div></details>' : '') +
      further(w) + '</div>';
  }
  /* ---------- INFOMAR seabed survey: sonar image, 3D model, wreck sheet ---------- */
  var GSI = 'https://gsi.geodata.gov.ie/downloads/Marine/Data/Shipwrecks/';
  function gsiUrl(dir, f) { return GSI + dir + '/' + (f.indexOf('%') >= 0 ? f : encodeURI(f)); }
  var CUBE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="M3 7l9 5 9-5M12 12v10"/></svg>';
  var CCBY = 'https://creativecommons.org/licenses/by/4.0/';
  function ext(href, text) { return '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + text + '</a>'; }
  function nearText(nr) { return nr[1] + ' km ' + nr[2] + ' of ' + nr[0]; }
  // A model entry is [Sketchfab id, part] for INFOMAR's, or [id, part, creator, licence ('' = all rights reserved), Sketchfab user, title] for anyone else's
  function modelLabel(w, m, i) { return m[1] || (w.m3.length > 1 ? 'Model ' + (i + 1) : '3D model'); }
  var MV = '../vendor/model-viewer/model-viewer.min.js', mvReady = null;
  function isLocal(m) { return m[0].indexOf('shotline:') === 0; }
  function localId(m) { return m[0].slice(9); }
  function viewer3d(m, title) {   // Shotline's own seabed models play in Google's model-viewer, loaded the first time one is opened
    mvReady = mvReady || import(MV);
    var el = document.createElement('model-viewer');
    el.setAttribute('src', 'data/bathy/' + localId(m) + '.model.json');
    el.setAttribute('alt', '3D model of the seabed around the ' + title);
    ['camera-controls', 'autoplay'].forEach(function (a) { el.setAttribute(a, ''); });
    el.setAttribute('touch-action', 'pan-y'); el.setAttribute('camera-orbit', '-35deg 60deg 80%'); el.setAttribute('interaction-prompt', 'none');
    el.setAttribute('exposure', '1.05'); el.setAttribute('shadow-intensity', '0');
    mvReady.catch(function () { el.outerHTML = '<p class="m3err">The 3D viewer couldn’t load. Check your connection and try again.</p>'; });
    return el;
  }
  function siSurvey(w) { return Array.isArray(w.si) ? w.si[0] : 'the 2007–08 Joint Irish Bathymetric Survey'; }
  function siRes(w) { return Array.isArray(w.si) ? w.si[1] : 4; }
  function siRough(w) {
    var r = siRes(w);
    return r >= 4 ? 'It’s rough: the survey grid is ' + r + ' m, so the shape is softened and the ends look shorter than they are.'
      : 'The survey grid is ' + r + ' m, so the shape is a little softened and small fittings don’t show.';
  }
  function modelAbout(w, m) {
    if (isLocal(m)) return 'Made by Shotline from ' + esc(siSurvey(w)) + ', at true scale. ' + siRough(w);
    if (!m[2]) return 'From INFOMAR’s multibeam sonar survey: the wreck’s shape as sound sees it, not a photograph.';
    return w.m3.length === 1 && m[1] ? esc(m[1]) + '.' : '';
  }
  function modelCredit(m) {
    if (isLocal(m)) return 'Seabed model made by Shotline from ' + (siSurvey(byId[sel] || {}) === 'the 2007–08 Joint Irish Bathymetric Survey' ? 'the Joint Irish Bathymetric Survey (Maritime and Coastguard Agency and Marine Institute)' : esc(siSurvey(byId[sel] || {}))) + '. Contains Irish Public Sector Data (Geological Survey Ireland &amp; Marine Institute) licensed under ' + ext(CCBY, 'CC BY 4.0') + '.';
    var page = 'https://sketchfab.com/3d-models/' + m[0];
    if (!m[2]) return '3D model by ' + ext('https://sketchfab.com/infomar', 'INFOMAR') + ' (Geological Survey Ireland &amp; Marine Institute), licensed ' +
      ext(CCBY, 'CC BY 4.0') + '. ' + ext(page, 'View it on Sketchfab');
    return '3D model “' + ext(page, esc(m[5] || 'untitled')) + '” by ' + ext('https://sketchfab.com/' + m[4], esc(m[2])) +
      (m[3] ? ', licensed ' + ext(CCBY, esc(m[3])) + '.' : '. © the creator, all rights reserved: shown here in Sketchfab’s own player, not copied.');
  }
  function embedUrl(uid) { return 'https://sketchfab.com/models/' + uid + '/embed?autostart=1&ui_theme=dark&dnt=1&ui_infos=0&ui_watermark_link=0&ui_hint=2'; }
  function commonsPage(f) { return 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(f.replace(/ /g, '_')); }
  function media(w) {
    var h = '';
    if (w.m3) {
      var tabs = w.m3.length > 1 ? '<div class="m3tabs" role="group" aria-label="Models">' + w.m3.map(function (m, i) {
        return '<button type="button" class="m3tab" data-i="' + i + '" aria-pressed="' + (i === 0) + '">' + esc(modelLabel(w, m, i)) + '</button>';
      }).join('') + '</div>' : '';
      h += '<section class="svy m3sec" aria-label="3D model' + (w.m3.length > 1 ? 's' : '') + '">' +
        '<div class="m3stage" id="m3stage"></div>' +
        '<div class="svy-body"><h2>3D model' + (w.m3.length > 1 ? 's' : '') + '</h2>' + tabs +
        '<p class="dsub" id="m3about"></p>' +
        '<div class="svy-btns"><button type="button" class="btn" id="m3full">' + CUBE + 'Full screen</button></div>' +
        '<p class="svy-credit" id="m3cred"></p></div></section>';
    }
    if (w.gi || w.gp) {
      var img = w.gi ? '<img src="' + esc(gsiUrl('Image', w.gi[0])) + '" alt="Multibeam sonar image of the wreck" loading="lazy" decoding="async" width="600" height="400" onerror="this.closest(\'.svy-img\').hidden=true">' : '';
      h += '<section class="svy" aria-label="Seabed survey">' +
        (img ? '<a class="svy-img" href="' + esc(gsiUrl('Image', w.gi[0])) + '" target="_blank" rel="noopener">' + img + '</a>' : '') +
        '<div class="svy-body"><h2>Seabed survey</h2><p class="dsub">' + (w.gi ? 'INFOMAR’s multibeam sonar image of the wreck.' : 'INFOMAR’s survey sheet for the wreck.') + '</p>' +
        (w.gp ? '<a class="svy-pdf" href="' + esc(gsiUrl('PDF', w.gp)) + '" target="_blank" rel="noopener">INFOMAR wreck sheet (PDF)</a>' : '') +
        '<p class="svy-credit">' + (w.gi ? 'Sonar image' : 'Wreck sheet') + ': Geological Survey Ireland &amp; Marine Institute (INFOMAR), licensed ' + ext(CCBY, 'CC BY 4.0') + '.</p></div></section>';
    }
    if (w.si) {
      var src = 'data/bathy/' + w.id + '.jpg';
      h += '<section class="svy" aria-label="Seabed survey picture"><a class="svy-img" href="' + src + '" target="_blank" rel="noopener"><img src="' + src + '" alt="Shaded relief of the seabed and the wreck, north up" loading="lazy" decoding="async" width="410" height="410"></a>' +
        '<div class="svy-body"><h2>Seabed survey</h2><p class="dsub">The wreck on the seabed, north up, from ' + esc(siSurvey(w)) + ', on a ' + siRes(w) + ' m grid. Lighter is shallower.</p>' +
        '<p class="svy-credit">Picture made by Shotline. Contains Irish Public Sector Data (Geological Survey Ireland &amp; Marine Institute) licensed under ' + ext(CCBY, 'CC BY 4.0') + '.</p></div></section>';
    }
    if (w.ph) {
      var f = w.ph[0], alt = f.replace(/\.[a-z]+$/i, '').replace(/ - geograph\.org\.uk - \d+$/, '').replace(/\s+/g, ' ');
      h += '<figure class="photo"><a href="' + esc(commonsPage(f)) + '" target="_blank" rel="noopener"><img src="https://commons.wikimedia.org/wiki/Special:FilePath/' + esc(encodeURIComponent(f)) + '?width=640" alt="' + esc(alt) + '" loading="lazy" decoding="async" onerror="this.closest(\'figure\').hidden=true"></a>' +
        '<figcaption>Photo: ' + esc(w.ph[1]) + '. ' + (w.ph[3] ? 'Licensed ' + ext(w.ph[3], esc(w.ph[2])) : esc(w.ph[2])) + ', via ' + ext(commonsPage(f), 'Wikimedia Commons') + '.</figcaption></figure>';
    }
    return h;
  }
  // The 3D model plays inside the wreck's panel: a picture of it first, the live viewer only when tapped, one at a time
  var thumbs = {};
  function setupMedia(w) {
    var stage = $('m3stage'); if (!stage || !w.m3) return;
    var cur = 0;
    function poster(uid) {
      var put = function (src) { var b = stage.querySelector('.m3play'); if (b && src && stage.dataset.uid === uid) { b.style.backgroundImage = 'url("' + src + '")'; b.classList.add('has'); } };
      if (uid.indexOf('shotline:') === 0) return put('data/bathy/' + uid.slice(9) + '.jpg');
      if (uid in thumbs) return put(thumbs[uid]);
      fetch('https://api.sketchfab.com/v3/models/' + uid).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        var im = j && j.thumbnails ? j.thumbnails.images.filter(function (x) { return x.width >= 640; }).sort(function (a, b) { return a.width - b.width; })[0] : null;
        thumbs[uid] = im ? im.url : ''; put(thumbs[uid]);
      }).catch(function () { thumbs[uid] = ''; });
    }
    function show(i) {
      cur = i; var m = w.m3[i], label = modelLabel(w, m, i);
      stage.dataset.uid = m[0];
      stage.innerHTML = '<button type="button" class="m3play" aria-label="Load the 3D model' + (w.m3.length > 1 ? ': ' + esc(label) : '') + '"><span class="m3go">' + CUBE + 'Load the 3D model</span></button>';
      stage.firstChild.addEventListener('click', function () {
        if (isLocal(m)) { stage.innerHTML = ''; stage.appendChild(viewer3d(m, w.n.replace(/\?$/, ''))); return; }
        stage.innerHTML = '<iframe title="3D model of the ' + esc(w.n.replace(/\?$/, '')) + (w.m3.length > 1 ? ': ' + esc(label) : '') + '" src="' + embedUrl(m[0]) + '" allow="autoplay; fullscreen; xr-spatial-tracking" allowfullscreen></iframe>';
      });
      var about = modelAbout(w, m);
      $('m3about').innerHTML = (about ? about + ' ' : '') + 'Once it’s loaded, drag to turn it; pinch or scroll to zoom.';
      $('m3cred').innerHTML = modelCredit(m);
      Array.prototype.forEach.call(document.querySelectorAll('.m3tab'), function (t) { t.setAttribute('aria-pressed', String(+t.dataset.i === i)); });
      poster(m[0]);
    }
    Array.prototype.forEach.call(document.querySelectorAll('.m3tab'), function (t) { t.addEventListener('click', function () { show(+t.dataset.i); }); });
    $('m3full').addEventListener('click', function () {
      var m = w.m3[cur];
      stage.innerHTML = '';   // one live viewer at a time
      open3d(m, w.n.replace(/\?$/, '') + (w.m3.length > 1 ? ': ' + modelLabel(w, m, cur) : ''), function () { if (sel === w.id && $('m3stage') === stage) show(cur); });
    });
    show(0);
  }
  var m3dlg = $('m3dlg'), m3frame = $('m3frame'), m3H = null, m3after = null;
  function open3d(m, title, after) {
    var local = isLocal(m), old = m3dlg.querySelector('model-viewer');
    if (old) old.remove();
    m3frame.hidden = local; $('m3open').hidden = local;
    if (local) m3frame.insertAdjacentElement('afterend', viewer3d(m, title)); else m3frame.src = embedUrl(m[0]);
    m3frame.title = '3D model of ' + title;
    $('m3title').textContent = title; $('m3open').href = 'https://sketchfab.com/3d-models/' + m[0];
    $('m3dcred').innerHTML = modelCredit(m);
    m3after = after || null;
    if (m3dlg.showModal) m3dlg.showModal(); else m3dlg.setAttribute('open', '');
    m3H.push();
  }
  /* ---------- links to other wreck sites ---------- */
  var IWO = 'https://irishwrecksonline.net/';
  var IWO_AREA = { AntrimNorth: 'North Antrim', AntrimSouth: 'South Antrim', BelfastLough: 'Belfast Lough', Maidens: 'the Maidens',
    Rathlin: 'Rathlin', DonegalNorth: 'North Donegal', DonegalWestSouth: 'South and West Donegal', DownNorth: 'North Down',
    DownSouth: 'South Down', StrangfordLough: 'Strangford Lough', MayoNorth: 'North Mayo', MayoWest: 'West Mayo',
    SligoLeitrim: 'Sligo and Leitrim', Louth: 'Louth and Meath' };
  function searchName(w) {   // the plainest form of the name, for pasting into another site's search
    var n = (w.al || w.n).replace(/\(.*?\)/g, ' ').replace(/^(HMS|HMT|HMY|SS|RMS|MV|USS|PS)\s+/i, '').replace(/\s+/g, ' ').trim();
    return /^unknown/i.test(n) ? '' : n;
  }
  function xlink(href, title, sub, copy) {
    return '<a class="xlink" href="' + esc(href) + '" target="_blank" rel="noopener"' + (copy ? ' data-copy="' + esc(copy) + '"' : '') + '><b>' + title +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg></b>' +
      '<span>' + sub + '</span></a>';
  }
  function further(w) {
    var nm = searchName(w), q = nm ? '“' + esc(nm) + '”' : '', h = '', m = /^(\w+?)List([A-G]?)$/.exec(w.iw || '');
    var county = w.co ? 'Co. ' + w.co.replace('/', ' and ') : '';
    if (w.wk) h += xlink('https://en.wikipedia.org/wiki/' + encodeURIComponent(w.wk.replace(/ /g, '_')), 'Wikipedia', 'The ship’s article');
    if (w.vd) h += xlink(w.vd[0], 'Survey video', esc(w.vd[1]));
    if (w.rp) h += xlink(w.rp, 'Investigation report', 'The official report from the ' + esc(w.rb || 'investigators'));
    if (w.iw && !m) h += xlink(IWO + 'details/' + w.iw + '.htm', 'Irish Wrecks On-Line', 'Its own page on their site');
    else if (m) h += xlink(IWO + 'Lists/' + w.iw + '.htm', 'Irish Wrecks On-Line',
      'In their ' + esc(IWO_AREA[m[1]] || m[1]) + ' list' + (m[2] ? ' ' + m[2] : '') + ', under “' + esc(w.iwn || searchName({ n: w.n })) + '”', w.iwn || searchName({ n: w.n }));
    else h += xlink(IWO + 'Lists/WreckListsIndex.htm', 'Irish Wrecks On-Line', county ? 'Look in their ' + esc(county) + ' lists' : 'Their lists by county', nm);
    h += nm ? xlink('https://www.irishwrecks.ie/ByName', 'Irish Wrecks', 'Search their database for ' + q, nm)
      : xlink('https://www.irishwrecks.ie/Grid_Search', 'Irish Wrecks', 'Search their database by area');
    var y = w.y || 0, GQ = 'https://www.google.com/search?q=';
    if (nm) h += xlink(GQ + encodeURIComponent('site:wrecksite.eu "' + nm + '"'), 'Wrecksite', 'The worldwide wreck database (some detail is for members). Searches it for ' + q, nm);
    if (nm && ((y >= 1914 && y <= 1918) || (y >= 1939 && y <= 1945)))
      h += xlink(GQ + encodeURIComponent('site:uboat.net "' + nm + '"'), 'uboat.net', 'Ships hit by U-boats in both world wars, and the U-boats lost. Searches it for ' + q);
    if (nm && y >= 1960) h += xlink(GQ + encodeURIComponent('"' + nm + '" ' + y + ' sank OR sinking'), 'News reports', 'Searches the web for reports of her loss in ' + y);
    h += xlink('https://dahg.maps.arcgis.com/apps/webappviewer/index.html?id=89e50518e5f4437abfa6284ff39fd640&center=' + w.o.toFixed(4) + ',' + w.a.toFixed(4) + '&level=13',
      'Wreck Viewer', 'The National Monuments Service map, opened at this ' + (w.wn ? 'wreck. It’s ' + esc(w.wn) + ' there' : 'position'), w.wn || '');
    return '<div class="further"><h3>More about this wreck</h3>' + (nm ? '<p class="xnote">Tapping a link also copies the name or number to search for there.</p>' : '') + h + '</div>';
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
    setupMedia(w);
    Array.prototype.forEach.call(dv.querySelectorAll('a[data-copy]'), function (a) {
      a.addEventListener('click', function () {
        var t = a.dataset.copy;
        if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('Copied “' + t + '”: paste it into their search'); }, function () {});
      });
    });
    loadRecord(w);
    try {
      if (!prev && opt.from !== 'link' && opt.from !== 'init') history.pushState({ shot: 'd' }, '', '#w' + id);
      else history.replaceState(history.state, '', '#w' + id);
    } catch (e) {}
    if (mobile.matches) setSheet(sheetState === 'full' ? 'full' : 'half');
    if (opt.from !== 'map') bringIntoView(w);
    updateLabels();
  }
  function bringIntoView(w) {   // leaves the map alone if the wreck is already in sight
    var size = map.getSize(), p = map.latLngToContainerPoint([w.a, w.o]);
    var top = mobile.matches ? ($('filters').offsetHeight || 60) : 0;
    var bottom = mobile.matches ? size.y - sheetPx() : size.y;
    var m = 28;
    if (map.getZoom() >= 8 && p.x > m && p.x < size.x - m && p.y > top + m && p.y < bottom - m) return;
    var z = Math.max(map.getZoom(), 10);
    var c = map.project([w.a, w.o], z).add([0, mobile.matches ? (size.y - bottom - top) / 2 : 0]);
    map.setView(map.unproject(c, z), z, { animate: true });
  }
  function closeDetail(fromBack) {
    if (fromBack !== true && history.state && history.state.shot === 'd') { history.back(); return; }   // popstate closes it
    if (sel && marks[sel]) marks[sel].setStyle(markerStyle(byId[sel], false));
    sel = null; $('detail').hidden = true; $('listview').style.display = 'flex';
    if (fromBack !== true) try { history.replaceState(null, '', location.pathname); } catch (e) {}
    drawMarkers(); renderList();
  }
  function loadRecord(w) {   // the Wreck Inventory history and the UKHO survey history, from the record files
    var c = w.ch != null ? w.ch : Number(w.id) % 12;
    var show = function (data) {
      if (sel !== w.id) return;
      var r = data[w.id] || {}, st = $('story'), box = $('rec-more');
      if (st) {
        var h = '';
        if (r.wd) h += '<h2>History</h2><p>' + esc(r.wd) + '</p>';
        var inv = [];
        if (r.wp) inv.push('<dt>Place of loss</dt><dd>' + esc(r.wp) + '</dd>');
        if (r.wdt && r.wdt !== 'Unknown') inv.push('<dt>Date of loss</dt><dd>' + esc(r.wdt) + '</dd>');
        if (r.wc && r.wc !== 'Unknown') inv.push('<dt>Recorded as</dt><dd>' + esc(r.wc) + '</dd>');
        if (r.ws) inv.push('<dt>Sources</dt><dd class="src">' + esc(r.ws) + '</dd>');
        if (inv.length) h += (r.wd ? '' : '<h2>Wreck Inventory of Ireland</h2>') + '<dl class="facts inv">' + inv.join('') + '</dl>';
        if (h) h += '<p class="credit">From the Wreck Inventory of Ireland, National Monuments Service, licensed under CC BY 4.0.</p>';
        st.innerHTML = h;
      }
      if (box) box.innerHTML = (r.rem ? '<h3>Remarks</h3><pre>' + esc(r.rem) + '</pre>' : '') + (r.log ? '<h3>Survey history</h3><pre>' + esc(r.log) + '</pre>' : '') ||
        '<p class="dsub">No survey history on record.</p>';
    };
    if (recCache[c]) return show(recCache[c]);
    fetch('data/records/r' + c + '.json').then(function (r) { return r.json(); }).then(function (d) { recCache[c] = d; show(d); })
      .catch(function () { var box = $('rec-more'); if (box) box.innerHTML = '<p class="dsub">' + (navigator.onLine === false ? 'The survey history needs signal the first time you open it.' : 'The record could not be loaded. Try again in a moment.') + '</p>'; });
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
  (function dragSheet() {   // drag the sheet by its handle or its header; a tap on the handle steps it up or down
    var panel = $('panel'), app = $('app'), y0 = null, px0 = 0, moved = false, pid = null, src = null, tgt = null;
    function zone(t) {
      if (!mobile.matches) return null;
      if (t.closest('#handle')) return 'handle';
      if (t.closest('select, input, a, .back, #more')) return null;
      if (t.closest('.rhead, .dtop')) return 'head';
      return null;
    }
    function end(cancelled) {
      if (y0 == null) return;
      panel.classList.remove('dragging');
      var px = panel.getBoundingClientRect().height;
      y0 = null; pid = null;
      if (!moved) {
        if (!cancelled && src === 'handle') setSheet(sheetState === 'peek' ? 'half' : sheetState === 'half' ? 'full' : 'peek');
        else if (!cancelled && tgt && tgt.closest('#rtitle')) setSheet(sheetState === 'peek' ? 'half' : 'peek');
        else setSheet(sheetState);
        return;
      }
      var opts = ['peek', 'half', 'full'];
      setSheet(opts.reduce(function (a, b) { return Math.abs(sheetPx(b) - px) < Math.abs(sheetPx(a) - px) ? b : a; }));
    }
    panel.addEventListener('pointerdown', function (e) {
      var z = zone(e.target); if (!z || (e.pointerType === 'mouse' && e.button !== 0)) return;
      y0 = e.clientY; px0 = panel.getBoundingClientRect().height; moved = false; pid = e.pointerId; src = z; tgt = e.target;
      try { panel.setPointerCapture(pid); } catch (x) {}
    });
    panel.addEventListener('pointermove', function (e) {
      if (y0 == null || e.pointerId !== pid) return;
      var dy = y0 - e.clientY;
      if (!moved && Math.abs(dy) < 6) return;
      if (!moved) { moved = true; panel.classList.add('dragging'); }
      var px = Math.max(80, Math.min(sheetPx('full'), px0 + dy));
      app.style.setProperty('--sheet', px + 'px');
      e.preventDefault();
    });
    panel.addEventListener('pointerup', function (e) { if (e.pointerId === pid) end(false); });
    panel.addEventListener('pointercancel', function () { end(true); });
    panel.addEventListener('lostpointercapture', function () { end(true); });
  })();

  /* ---------- controls ---------- */
  function syncControls() {
    document.querySelectorAll('#depth button, #depth2 button').forEach(function (b) { b.setAttribute('aria-checked', String(Number(b.dataset.max) === state.max)); });
    $('sort').value = state.sort;
    if (D.length) { renderActive(); renderFilters(); }
  }
  function refresh() { save(); shown = PAGE; syncControls(); drawMarkers(); renderList(); }
  ['depth', 'depth2'].forEach(function (id) {
    $(id).addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; state.max = Number(b.dataset.max); refresh(); });
  });
  $('o-era').addEventListener('click', function (e) { var b = e.target.closest('button[data-era]'); if (!b) return; var i = state.eras.indexOf(b.dataset.era);
    if (i === -1) state.eras.push(b.dataset.era); else state.eras.splice(i, 1); refresh(); });
  $('o-len').addEventListener('click', function (e) { var b = e.target.closest('button[data-len]'); if (!b) return; var i = state.lens.indexOf(b.dataset.len);
    if (i === -1) state.lens.push(b.dataset.len); else state.lens.splice(i, 1); refresh(); });
  $('o-show').addEventListener('change', function (e) {
    if (e.target.matches('input[data-dv]')) { state.dv = e.target.checked; return refresh(); }
    if (e.target.matches('input[data-m3]')) { state.m3 = e.target.checked; return refresh(); }
    var c = e.target.closest('input[data-show]'); if (!c) return; state.show[c.dataset.show] = c.checked; refresh(); });
  $('active').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-clear]'); if (!b) return; var c = b.dataset.clear;
    if (c === 'era' || c === 'all') state.eras = [];
    if (c === 'len' || c === 'all') state.lens = [];
    if (c === 'dv' || c === 'all') state.dv = false;
    if (c === 'm3' || c === 'all') state.m3 = false;
    if (c === 'all') state.show = { w: true, u: false, r: false, s: false, i: false };
    else if (c.indexOf('show-') === 0) state.show[c.slice(5)] = c === 'show-w';
    refresh();
  });
  var fd = $('fdlg');
  function sheetHistory(d, key) {   // a modal sheet adds a history step, so the back gesture closes it
    var popping = false;
    d.addEventListener('close', function () { if (!popping && history.state && history.state.shot === key) history.back(); popping = false; });
    return { push: function () { try { history.pushState({ shot: key }, '', location.href); } catch (e) {} },
             pop: function () { if (!d.open) return false; popping = true; d.close ? d.close() : d.removeAttribute('open'); return true; } };
  }
  var fdH = sheetHistory(fd, 'f');
  $('fopen').addEventListener('click', function () { renderFilters(); if (fd.showModal) fd.showModal(); else fd.setAttribute('open', ''); fdH.push(); });
  $('fclose').addEventListener('click', function () { fd.close(); });
  $('fapply').addEventListener('click', function () { fd.close(); if (mobile.matches && sheetState === 'peek') setSheet('half'); });
  $('fclear').addEventListener('click', function () { state.eras = []; state.lens = []; state.max = 999; state.dv = false; state.m3 = false; state.show = { w: true, u: false, r: false, s: false, i: false }; refresh(); });
  fd.addEventListener('click', function (e) { if (e.target === fd) fd.close(); });
  $('depth').addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    var bs = Array.prototype.slice.call(this.querySelectorAll('button')), i = bs.findIndex(function (b) { return b.getAttribute('aria-checked') === 'true'; });
    var n = bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length]; n.click(); n.focus(); e.preventDefault();
  });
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
  var dlgH = sheetHistory(dlg, 'a');
  m3H = sheetHistory(m3dlg, 'm');
  m3dlg.addEventListener('close', function () { m3frame.src = 'about:blank'; var mv = m3dlg.querySelector('model-viewer'); if (mv) mv.remove(); var f = m3after; m3after = null; if (f) f(); });   // stop the 3D viewer when it closes
  $('m3close').addEventListener('click', function () { m3dlg.close ? m3dlg.close() : m3dlg.removeAttribute('open'); });
  function openAbout(e) { if (e) e.preventDefault(); if (dlg.open) return; if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); dlgH.push(); }
  window.addEventListener('popstate', function () {
    if (m3H.pop() || fdH.pop() || dlgH.pop()) return;
    map.closePopup();
    if (sel && !/^#w/.test(location.hash)) closeDetail(true);
  });
  $('about-btn').addEventListener('click', openAbout);
  $('about-link').addEventListener('click', openAbout);
  $('about-close').addEventListener('click', function () { dlg.close ? dlg.close() : dlg.removeAttribute('open'); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sel && !document.querySelector('dialog[open]')) closeDetail(); });   // Escape in a dialog closes only the dialog
  mobile.addEventListener('change', function () { setSheet(sheetState); map.invalidateSize(); });
  window.addEventListener('resize', function () { setSheet(sheetState); });
  window.addEventListener('hashchange', function () { var m = location.hash.match(/^#w([A-Za-z0-9]+)$/); if (m && m[1] !== sel) select(m[1], { from: 'link' }); });

  /* ---------- a note for phones, shown until dismissed ---------- */
  (function phoneNote() {
    var n = $('phone-note'); if (!n) return;
    var seen = false; try { seen = localStorage.getItem('shotline-note') === '1'; } catch (e) {}
    if (!seen && mobile.matches) n.hidden = false;
    $('note-ok').addEventListener('click', function () { n.hidden = true; try { localStorage.setItem('shotline-note', '1'); } catch (e) {} });
  })();

  /* ---------- start ---------- */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1'))
    window.addEventListener('load', function () {   // works offline once visited; registered late so it never slows the first view
      setTimeout(function () { navigator.serviceWorker.register('sw.js').catch(function () {}); }, 6000);
    });
  syncControls(); setSheet('peek');
  initMap();
  fetch('data/wrecks.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (data) {
    D = data; D.forEach(function (w) { byId[w.id] = w; });
    buildMarkers(); syncControls(); drawMarkers(); renderList();
    var pf = document.querySelector('.pfoot'); if (pf) pf.hidden = false;
    var m = location.hash.match(/^#w([A-Za-z0-9]+)$/);
    if (m && byId[m[1]]) { var w = byId[m[1]]; state.show[group(w)] = true; syncControls(); drawMarkers(); select(m[1], { from: 'link' }); }
  }).catch(function () { $('rtitle').textContent = 'The wreck list couldn’t be loaded. Try again in a moment.'; });
})();
