/* Sediment — mide el desorden de una hoja de estilos.
   Corre entero en el navegador: no hay red, no hay servidor, no sale nada. */
(function (root) {
  'use strict';

  /* ── color ─────────────────────────────────────────────────────── */
  function srgbToOklab(r, g, b) {
    function f(c) { c = c / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    r = f(r); g = f(g); b = f(b);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  }

  function parseColor(tok) {
    var t = String(tok).trim().toLowerCase(), m;
    m = /^#([0-9a-f]{3,8})$/.exec(t);
    if (m) {
      var h = m[1];
      if (h.length === 3 || h.length === 4) {
        h = h.slice(0, 3).split('').map(function (c) { return c + c; }).join('');
      }
      if (h.length >= 6) {
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
      }
      return null;
    }
    m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)[\s\S]*\)$/.exec(t);
    if (m) {
      return [m[1], m[2], m[3]].map(function (x) { return Math.min(255, Math.trunc(parseFloat(x))); });
    }
    return null;
  }

  function hex(c) {
    return '#' + c.map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }

  /* ── contador genérico ─────────────────────────────────────────── */
  function tally(css, re, pick) {
    var c = Object.create(null), total = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(css)) !== null) {
      if (m[0] === '') { re.lastIndex++; continue; }
      var k = pick ? pick(m) : m[1];
      if (k === null || k === undefined) continue;
      c[k] = (c[k] || 0) + 1; total++;
    }
    return { map: c, total: total, uniq: Object.keys(c).length };
  }
  function top(map, n) {
    return Object.keys(map)
      .map(function (k) { return [k, map[k]]; })
      .sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); })
      .slice(0, n);
  }

  /* ── análisis ──────────────────────────────────────────────────── */
  function analyse(css) {
    css = css.replace(/\/\*[\s\S]*?\*\//g, '');
    var out = {};

    var colors = css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g) || [];
    var raw = Object.create(null), rawN = 0, seen = Object.create(null), rgbs = [];
    colors.forEach(function (c) {
      var k = c.toLowerCase().trim();
      if (!(k in raw)) { raw[k] = 0; rawN++; }
      raw[k]++;
      var v = parseColor(c);
      if (v) {
        var key = v.join(',');
        if (!(key in seen)) { seen[key] = 1; rgbs.push(v); }
      }
    });
    rgbs.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; });
    out.color_mentions = colors.length;
    out.color_written = rawN;
    out.color_actual = rgbs.length;

    var labs = rgbs.map(function (c) { return [c, srgbToOklab(c[0], c[1], c[2])]; });
    var near = 0, pairs = [];
    for (var i = 0; i < labs.length; i++) {
      for (var j = i + 1; j < labs.length; j++) {
        var a = labs[i][1], b = labs[j][1];
        var d = Math.sqrt((a[0]-b[0])*(a[0]-b[0]) + (a[1]-b[1])*(a[1]-b[1]) + (a[2]-b[2])*(a[2]-b[2]));
        if (d < 0.02) {
          near++;
          if (pairs.length < 8) pairs.push([labs[i][0], labs[j][0], Math.round(d * 10000) / 10000]);
        }
      }
    }
    out.near_pairs = near;
    out.near_examples = pairs;

    var fams = tally(css, /font-family\s*:\s*([^;}]+)/g);
    out.font_decls = fams.total; out.font_stacks = fams.uniq;
    var first = Object.create(null);
    Object.keys(fams.map).forEach(function (k) {
      var n = k.split(',')[0].trim().replace(/^["']+|["']+$/g, '').toLowerCase();
      first[n] = (first[n] || 0) + fams.map[k];
    });
    out.font_first = Object.keys(first).length;
    out.font_top = top(first, 6);

    var sizes = tally(css, /font-size\s*:\s*([\d.]+(?:px|rem|em))/g);
    out.size_decls = sizes.total; out.size_uniq = sizes.uniq;

    out.weight_uniq = tally(css, /font-weight\s*:\s*(\d{3}|bold|normal)/g).uniq;

    var sp = Object.create(null), spTotal = 0, m2;
    var spRe = /\b(margin|padding|gap|row-gap|column-gap)[a-z-]*\s*:\s*([^;}]+)/g;
    while ((m2 = spRe.exec(css)) !== null) {
      var toks = m2[2].match(/-?[\d.]+(?:px|rem|em)/g) || [];
      toks.forEach(function (t) { sp[t] = (sp[t] || 0) + 1; spTotal++; });
    }
    out.space_decls = spTotal;
    out.space_uniq = Object.keys(sp).length;
    out.space_top = top(sp, 8);
    out.space_map = sp;

    var rad = tally(css, /border-radius\s*:\s*([^;}]+)/g);
    out.radius_decls = rad.total; out.radius_uniq = rad.uniq; out.radius_map = rad.map;

    var sh = tally(css, /box-shadow\s*:\s*([^;}]+)/g, function (m) { return m[1].trim(); });
    out.shadow_decls = sh.total; out.shadow_uniq = sh.uniq;

    out.var_uses = (css.match(/var\(--/g) || []).length;
    out.var_defs = tally(css, /(--[a-zA-Z0-9-]+)\s*:/g).uniq;
    return out;
  }

  var API = { analyse: analyse, parseColor: parseColor, srgbToOklab: srgbToOklab, hex: hex };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  root.Sediment = API;

  /* ── interfaz ──────────────────────────────────────────────────── */
  if (typeof document === 'undefined') return;
  var wired = false;
  document.addEventListener('DOMContentLoaded', wire);
  if (document.readyState !== 'loading') wire();

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]; }); }
  function n(x) { return Number(x).toLocaleString('en-US'); }
  function kb(b) { return b < 1024 ? b + ' B' : n(Math.round(b / 1024)) + ' KB'; }
  function pathOf(f) { return f._path || f.webkitRelativePath || f.name; }

  /* arrastrar una carpeta: dataTransfer.files no trae lo de adentro */
  function walk(entry, out) {
    return new Promise(function (res) {
      if (!entry) return res();
      if (entry.isFile) {
        entry.file(function (f) {
          try { f._path = entry.fullPath.replace(/^\//, ''); } catch (e) {}
          out.push(f); res();
        }, function () { res(); });
      } else if (entry.isDirectory) {
        var rd = entry.createReader(), acc = [];
        (function read() {
          rd.readEntries(function (list) {
            if (!list.length) {
              Promise.all(acc.map(function (c) { return walk(c, out); })).then(res);
              return;
            }
            acc = acc.concat(Array.prototype.slice.call(list));
            read();
          }, function () { res(); });
        })();
      } else res();
    });
  }
  function fromDrop(dt) {
    var items = dt.items;
    if (!items || !items.length || !items[0].webkitGetAsEntry) {
      return Promise.resolve(Array.prototype.slice.call(dt.files));
    }
    var ents = [];
    for (var i = 0; i < items.length; i++) {
      var e = items[i].webkitGetAsEntry();
      if (e) ents.push(e);
    }
    if (!ents.length) return Promise.resolve(Array.prototype.slice.call(dt.files));
    var out = [];
    return Promise.all(ents.map(function (e) { return walk(e, out); })).then(function () { return out; });
  }

  function wire() {
    if (wired) return;
    var drop = $('sdrop'); if (!drop) return;
    wired = true;

    var fi = $('sinput'), di = $('sinputd'), ta = $('starea'),
        pasteBox = $('spastebox'), src = $('ssrc'), out = $('sout'), stat = $('sstat');

    function say(t) { if (stat) stat.textContent = t; }
    function show(state) {
      drop.hidden     = state !== 'idle';
      pasteBox.hidden = state !== 'paste';
      src.hidden      = state !== 'loaded';
      if (state !== 'loaded') out.innerHTML = '';
    }
    function reset() {
      ta.value = ''; fi.value = ''; di.value = '';
      show('idle'); say('Ready');
    }

    /* ── leer ─────────────────────────────────────────────────── */
    function intake(list) {
      var all = Array.prototype.slice.call(list);
      var inNM = 0, notCss = 0;
      var files = all.filter(function (f) {
        var path = pathOf(f);
        if (/(^|\/)node_modules(\/|$)/.test(path)) { inNM++; return false; }
        if (!/\.css$/i.test(f.name)) { notCss++; return false; }
        return true;
      });
      if (!files.length) {
        show('loaded');
        src.innerHTML = head({ files: [], bytes: 0, label: 'Nothing to read' }) +
          '<p class="sskip">Looked at ' + n(all.length) + ' file' + (all.length === 1 ? '' : 's') +
          ' and none of them were <code>.css</code>' +
          (inNM ? ' (' + n(inNM) + ' were inside <code>node_modules</code>, which is skipped on purpose)' : '') +
          '.</p>';
        bindSrc();
        say('No .css files found');
        return;
      }
      files.sort(function (a, b) { return pathOf(a) < pathOf(b) ? -1 : 1; });
      say('Reading ' + n(files.length) + ' file' + (files.length === 1 ? '' : 's') + '…');
      var texts = new Array(files.length), done = 0;
      files.forEach(function (f, i) {
        var r = new FileReader();
        r.onload  = function () { texts[i] = r.result || ''; tick(); };
        r.onerror = function () { texts[i] = ''; tick(); };
        function tick() { if (++done === files.length) finish(texts.join('\n'), files, inNM, notCss); }
        r.readAsText(f);
      });
    }

    function head(info) {
      var meta = info.files.length
        ? n(info.files.length) + ' file' + (info.files.length === 1 ? '' : 's') +
          ' · ' + kb(info.bytes)
        : '';
      return '<div class="ssrc-h">' +
        '<div class="ssrc-t">' +
          '<b title="' + esc(info.label) + '">' + esc(info.label) + '</b>' +
          '<span>' + meta + '</span>' +
        '</div>' +
        '<div class="ssrc-b">' +
          (info.files.length ? '<button class="xbtn" id="stoggle">Show files</button>' : '') +
          '<button class="xbtn" id="sreset">Analyse something else</button>' +
        '</div>' +
      '</div>';
    }

    function finish(css, files, inNM, notCss) {
      var bytes = files.reduce(function (a, f) { return a + f.size; }, 0);
      var first = pathOf(files[0]);
      var root  = first.indexOf('/') > -1 ? first.slice(0, first.lastIndexOf('/')) : null;
      var label = root ? root : (files.length === 1 ? files[0].name : n(files.length) + ' stylesheets');

      var skip = [];
      if (notCss) skip.push(notCss === 1 ? '1 file that isn’t <code>.css</code>'
                                        : n(notCss) + ' files that aren’t <code>.css</code>');
      if (inNM)   skip.push(n(inNM) + ' inside <code>node_modules</code>');

      src.innerHTML = head({ files: files, bytes: bytes, label: label }) +
        (skip.length ? '<p class="sskip">Skipped ' + skip.join(' and ') + '.</p>' : '') +
        '<ul class="sfl" id="sfl" hidden>' + files.map(function (f) {
          return '<li><code>' + esc(pathOf(f)) + '</code><i>' + kb(f.size) + '</i></li>';
        }).join('') + '</ul>';
      bindSrc();
      show('loaded');

      var t0 = performance.now();
      var r = analyse(css);
      render(r, files.length, css.length, Math.round(performance.now() - t0));
    }

    function bindSrc() {
      var t = $('stoggle'), rs = $('sreset');
      if (t) t.onclick = function () {
        var l = $('sfl'); if (!l) return;
        l.hidden = !l.hidden;
        t.textContent = l.hidden ? 'Show files' : 'Hide files';
      };
      if (rs) rs.onclick = reset;
    }

    /* ── reporte ──────────────────────────────────────────────── */
    function sect(title, rows) {
      return '<h3 class="sh">' + title + '</h3><div class="sgrid">' + rows.map(function (c) {
        return '<div><b>' + c[0] + '</b><span>' + c[1] + '</span></div>';
      }).join('') + '</div>';
    }

    function render(r, nfiles, len, ms) {
      var h = '<p class="sline">Read in ' + ms + ' ms, here in your browser.</p>';

      h += sect('Colour', [
        [n(r.color_mentions), 'mentions'],
        [n(r.color_written), 'ways of writing them'],
        [n(r.color_actual), 'actual colours'],
        [n(r.near_pairs), 'pairs under 2% apart']
      ]);
      if (r.near_examples.length) {
        h += '<p class="scap">Pairs nobody can tell apart. The number is the perceptual distance ' +
             'in OKLab — under 0.02 the eye gives up.</p><div class="spairs">';
        r.near_examples.forEach(function (p) {
          h += '<div class="spair"><span style="background:' + hex(p[0]) + '"></span>' +
               '<span style="background:' + hex(p[1]) + '"></span>' +
               '<code>' + hex(p[0]) + ' / ' + hex(p[1]) + '</code><i>Δ ' + p[2] + '</i></div>';
        });
        h += '</div>';
      } else if (r.color_actual > 1) {
        h += '<p class="scap">No two colours sit close enough to be confused. That is rarer than it sounds.</p>';
      }

      h += sect('Type', [
        [n(r.font_decls), 'font-family declarations'],
        [n(r.font_first), 'primary families'],
        [n(r.size_uniq), 'font-size values'],
        [n(r.weight_uniq), 'font-weight values']
      ]);
      if (r.font_top.length) {
        h += '<p class="scap">' + r.font_top.map(function (f) {
          return '<code>' + esc(f[0] || '(empty)') + '</code> ×' + f[1];
        }).join(' · ') + '</p>';
      }

      h += sect('Spacing, radius, shadow', [
        [n(r.space_uniq), 'spacing values'],
        [n(r.radius_uniq), 'radii'],
        [n(r.shadow_uniq), 'shadows'],
        [n(r.space_decls), 'spacing declarations']
      ]);
      if (r.space_top.length) {
        h += '<p class="scap">Most used: ' + r.space_top.map(function (s) {
          return '<code>' + esc(s[0]) + '</code>×' + s[1];
        }).join('  ') + '</p>';
      }

      h += sect('Tokens', [
        [n(r.var_defs), 'variables defined'],
        [n(r.var_uses), 'uses of var()'],
        [r.var_defs ? (r.var_uses / r.var_defs).toFixed(1) : '0', 'uses per variable'],
        [(r.var_uses + r.color_mentions) ?
          Math.round(100 * r.var_uses / (r.var_uses + r.color_mentions)) + '%' : '—',
         'of values go through a token']
      ]);

      out.innerHTML = h;
      say('Done · nothing left your browser');
    }

    /* ── eventos ──────────────────────────────────────────────── */
    $('sfiles').onclick  = function () { fi.click(); };
    $('sdir').onclick    = function () { di.click(); };
    $('spaste').onclick  = function () { show('paste'); ta.focus(); say('Paste a stylesheet'); };
    fi.onchange = function () { if (fi.files.length) intake(fi.files); };
    di.onchange = function () { if (di.files.length) intake(di.files); };
    $('srun').onclick    = function () {
      var v = ta.value.trim();
      if (!v) { say('Nothing pasted yet'); return; }
      var blob = { name: 'pasted CSS', size: ta.value.length, _path: 'pasted CSS' };
      src.innerHTML = head({ files: [blob], bytes: blob.size, label: 'Pasted CSS' });
      bindSrc(); show('loaded');
      var t0 = performance.now();
      render(analyse(ta.value), 1, ta.value.length, Math.round(performance.now() - t0));
    };
    $('scancel').onclick = reset;

    ['dragenter', 'dragover'].forEach(function (e) {
      drop.addEventListener(e, function (ev) { ev.preventDefault(); drop.classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (e) {
      drop.addEventListener(e, function (ev) { ev.preventDefault(); drop.classList.remove('over'); });
    });
    drop.addEventListener('drop', function (ev) {
      if (!ev.dataTransfer) return;
      say('Reading what you dropped…');
      fromDrop(ev.dataTransfer).then(function (files) {
        if (files.length) intake(files); else say('Nothing readable in that drop');
      });
    });

    root.Sediment.pickFiles = function () { fi.click(); };
    root.Sediment.pickDir   = function () { di.click(); };
    root.Sediment.paste     = function () { show('paste'); ta.focus(); };
    root.Sediment.reset     = reset;
  }
})(typeof self !== 'undefined' ? self : this);
