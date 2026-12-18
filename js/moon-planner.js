/* Bio bay moon + cloud planner (san-juan-excursions.com).
   Moon data: /data/biobay-moon.json, precomputed with PyEphem for each bay at 19:00, 20:30 and 22:00 AST.
   Cloud: US National Weather Service gridpoint forecast (api.weather.gov, public domain), sky cover 20:00-22:00 AST.
   All strings written to innerHTML are constants, numbers or ISO dates from our own JSON; no user input is interpolated. */
(function () {
  'use strict';
  var LABEL = { d: 'Dark: moon down or a thin crescent', s: 'Some moonlight', b: 'Bright: moonlight washes out the glow' };
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function addDays(iso, n) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function idx(data, iso) { return Math.round((Date.parse(iso + 'T12:00:00Z') - Date.parse(data.start + 'T12:00:00Z')) / 864e5); }
  function fmt(iso) { var p = iso.split('-'); return +p[2] + ' ' + MONTHS[+p[1] - 1].slice(0, 3) + ' ' + p[0]; }
  function todayAST() { return new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10); }
  function windows(data, bay, from, max) {
    var s = data.cat[bay], i = Math.max(0, idx(data, from)), out = [];
    while (i < s.length && out.length < max) {
      if (s[i] === 'd') { var j = i; while (j < s.length && s[j] === 'd') j++; if (j - i >= 3) out.push([addDays(data.start, i), addDays(data.start, j - 1), j - i]); i = j; } else i++;
    }
    return out;
  }
  // NWS sky cover: values [{validTime:"2026-12-18T00:00:00+00:00/PT3H", value: 40}]
  function nightCloud(values, isoDate) {
    var a = Date.parse(isoDate + 'T20:00:00-04:00'), b = Date.parse(isoDate + 'T22:00:00-04:00'), sum = 0, w = 0;
    values.forEach(function (v) {
      var parts = v.validTime.split('/'), t0 = Date.parse(parts[0]), m = /P(?:(\d+)D)?T?(?:(\d+)H)?/.exec(parts[1] || '');
      var t1 = t0 + ((+(m && m[1]) || 0) * 24 + (+(m && m[2]) || 0)) * 3600e3;
      var ov = Math.min(b, t1) - Math.max(a, t0);
      if (ov > 0 && v.value !== null) { sum += v.value * ov; w += ov; }
    });
    return w ? Math.round(sum / w) : null;
  }
  function render(root, data, bay, month) {
    var s = data.cat[bay], first = month + '-01', y = +month.slice(0, 4), mo = +month.slice(5, 7);
    var days = new Date(Date.UTC(y, mo, 0)).getUTCDate(), dow = (new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7;
    var h = '<table class="moon-grid"><caption>' + MONTHS[mo - 1] + ' ' + y + ', ' + data.bays[bay].name + '</caption><thead><tr>';
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach(function (d) { h += '<th scope="col">' + d + '</th>'; });
    h += '</tr></thead><tbody><tr>';
    for (var k = 0; k < dow; k++) h += '<td></td>';
    for (var d = 1; d <= days; d++) {
      var iso = month + '-' + String(d).padStart(2, '0'), i = idx(data, iso), c = (i >= 0 && i < s.length) ? s[i] : '';
      var ill = (i >= 0 && i < data.illum.length) ? data.illum[i] + '% lit' : 'no data';
      h += '<td class="moon-' + (c || 'x') + '" title="' + (LABEL[c] || 'Outside our data range') + ', ' + ill + '"><span class="md">' + d + '</span><span class="ml">' + (c ? c.toUpperCase() : '-') + '</span></td>';
      if ((dow + d) % 7 === 0 && d < days) h += '</tr><tr>';
    }
    h += '</tr></tbody></table>';
    root.querySelector('#mp-grid').innerHTML = h;
  }
  function init() {
    var root = document.getElementById('moon-planner');
    if (!root) return;
    fetch('/data/biobay-moon.json').then(function (r) { return r.json(); }).then(function (data) {
      var t = todayAST(), months = [], end = addDays(data.start, data.illum.length - 1);
      for (var m = t.slice(0, 7); m <= end.slice(0, 7);) { months.push(m); var yy = +m.slice(0, 4), mm = +m.slice(5, 7) + 1; if (mm > 12) { mm = 1; yy++; } m = yy + '-' + String(mm).padStart(2, '0'); }
      var h = '<form class="mp-form" onsubmit="return false"><label for="mp-bay"><strong>Bay</strong></label><select id="mp-bay">';
      Object.keys(data.bays).forEach(function (k) { h += '<option value="' + k + '">' + data.bays[k].name + '</option>'; });
      h += '</select><label for="mp-month"><strong>Month</strong></label><select id="mp-month">';
      months.forEach(function (m) { h += '<option value="' + m + '">' + MONTHS[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4) + '</option>'; });
      h += '</select></form><div id="mp-tonight" class="mp-tonight" aria-live="polite"></div><div id="mp-grid"></div>' +
        '<p class="mp-key"><span class="moon-d">D</span> dark &nbsp; <span class="moon-s">S</span> some moonlight &nbsp; <span class="moon-b">B</span> bright</p>' +
        '<h3>Next dark windows (3+ dark nights in a row)</h3><ul id="mp-windows"></ul><h3>Cloud forecast, 8 to 10 p.m.</h3><div id="mp-cloud"><p>Loading the National Weather Service forecast…</p></div>';
      root.innerHTML = h;
      var bayEl = root.querySelector('#mp-bay'), monEl = root.querySelector('#mp-month');
      function update() {
        var bay = bayEl.value, i = idx(data, t), c = data.cat[bay][i];
        root.querySelector('#mp-tonight').innerHTML = (c ? '<p><strong>Tonight (' + fmt(t) + '), ' + data.bays[bay].name + ':</strong> ' + LABEL[c] + ' (' + data.illum[i] + '% of the moon lit).</p>' : '<p>Tonight is outside our moon data range.</p>');
        render(root, data, bay, monEl.value);
        root.querySelector('#mp-windows').innerHTML = windows(data, bay, t, 4).map(function (w) { return '<li>' + fmt(w[0]) + ' to ' + fmt(w[1]) + ' (' + w[2] + ' nights)</li>'; }).join('') || '<li>No window left in our data range.</li>';
        cloud(bay);
      }
      var cache = {};
      function cloud(bay) {
        var box = root.querySelector('#mp-cloud');
        function show(vals) {
          var rows = '';
          for (var n = 0; n < 7; n++) {
            var iso = addDays(t, n), cv = nightCloud(vals, iso), j = idx(data, iso), c = data.cat[bay][j];
            if (cv === null) continue;
            rows += '<tr><td>' + fmt(iso) + '</td><td>' + cv + '%</td><td>' + (c ? LABEL[c].split(':')[0] : '-') + '</td></tr>';
          }
          box.innerHTML = rows ? '<table class="comparison-table"><thead><tr><th scope="col">Night</th><th scope="col">Sky cover</th><th scope="col">Moon</th></tr></thead><tbody>' + rows + '</tbody></table><p class="mp-src">Source: <a href="https://www.weather.gov/sju/" rel="noopener" target="_blank">National Weather Service San Juan</a> gridpoint forecast, fetched by your browser just now.</p>' : '<p>No forecast rows for the next week.</p>';
        }
        if (cache[bay]) return show(cache[bay]);
        fetch('https://api.weather.gov/gridpoints/' + data.bays[bay].nws, { headers: { Accept: 'application/geo+json' } })
          .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
          .then(function (j) { cache[bay] = j.properties.skyCover.values; show(cache[bay]); })
          .catch(function () { box.innerHTML = '<p>The forecast did not load. Check <a href="https://www.weather.gov/sju/" rel="noopener" target="_blank">weather.gov/sju</a> for tonight.</p>'; });
      }
      bayEl.addEventListener('change', update); monEl.addEventListener('change', update); update();
    }).catch(function () { root.innerHTML = '<p>The planner did not load. The new and full moon table below still works.</p>'; });
  }
  if (typeof module !== 'undefined') module.exports = { nightCloud: nightCloud, windows: windows, addDays: addDays };
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
