// charts.js — gráficos SVG de la Contabilidad (sin librerías), con las variables de color de Faminanzas.
// Cada función devuelve una cadena HTML (svg + leyenda). Los textos de ayuda van en <title>.
(function (root) {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PAL = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)',
    'color-mix(in srgb,var(--c1) 55%,var(--surface))', 'color-mix(in srgb,var(--c2) 55%,var(--surface))', 'color-mix(in srgb,var(--c3) 55%,var(--surface))'];
  const color = i => PAL[i % PAL.length];
  const n1 = x => (+x).toFixed(1);

  // Escala "bonita": 3 o 4 divisiones con números redondos.
  function nice(min, max, n) {
    if (!(max > min)) { max = min + 1; }
    const raw = (max - min) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), nr = raw / mag;
    const step = (nr <= 1 ? 1 : nr <= 2 ? 2 : nr <= 5 ? 5 : 10) * mag;
    return { lo: Math.floor(min / step + 1e-9) * step, hi: Math.ceil(max / step - 1e-9) * step, step };
  }
  function legend(items) {
    return '<div class="legend">' + items.map(s => '<span><i style="background:' + s.color + (s.dash ? ';height:2px;vertical-align:3px' : '') + '"></i>' + esc(s.name) + '</span>').join('') + '</div>';
  }
  function vacio(msg) { return '<p class="note">' + esc(msg || 'Sin datos para mostrar.') + '</p>'; }

  // Barras verticales agrupadas o apiladas; admite valores negativos y una línea opcional encima.
  // opts: { labels, series:[{name,color,values}], stacked, fmt (compacto), fmtFull, line:{name,values,color,dash}, aria, h }
  function bars(o) {
    const labels = o.labels || [], S = o.series || [];
    if (!labels.length || !S.length) return vacio(o.vacio);
    const W = 540, H = o.h || 230, L = 58, R = 8, T = 12, B = 30, fmt = o.fmt || (v => String(Math.round(v))), full = o.fmtFull || fmt;
    let min = 0, max = 0;
    labels.forEach((_, i) => {
      if (o.stacked) { let p = 0, q = 0; S.forEach(s => { const v = s.values[i] || 0; if (v >= 0) p += v; else q += v; }); max = Math.max(max, p); min = Math.min(min, q); }
      else S.forEach(s => { const v = s.values[i] || 0; max = Math.max(max, v); min = Math.min(min, v); });
      if (o.line) { const v = o.line.values[i] || 0; max = Math.max(max, v); min = Math.min(min, v); }
    });
    const sc = nice(min, max, 3), ph = H - T - B, y = v => T + ph * (1 - (v - sc.lo) / (sc.hi - sc.lo));
    let g = '';
    for (let v = sc.lo; v <= sc.hi + sc.step / 2; v += sc.step) {
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + n1(y(v)) + '" y2="' + n1(y(v)) + '" stroke="var(--line)"' + (Math.abs(v) < 1e-9 ? ' stroke-width="1.5"' : '') + '/>'
        + '<text class="tx" x="' + (L - 8) + '" y="' + n1(y(v) + 4) + '" text-anchor="end">' + esc(fmt(v)) + '</text>';
    }
    const gw = (W - L - R) / labels.length, k = o.stacked ? 1 : S.length, bw = Math.max(3, Math.min(30, (gw - 8) / k)), skip = Math.ceil(labels.length / 12);
    labels.forEach((lb, i) => {
      const cx = L + gw * i + gw / 2;
      let pos = 0, neg = 0;
      S.forEach((s, j) => {
        const v = s.values[i] || 0; if (!v) return;
        let a, b;
        if (o.stacked) { x0 = cx - bw / 2; if (v >= 0) { a = y(pos + v); b = y(pos); pos += v; } else { a = y(neg); b = y(neg + v); neg += v; } }
        else { var x0 = cx - (k * bw) / 2 + j * bw; a = y(Math.max(v, 0)); b = y(Math.min(v, 0)); }
        const col = (o.colorOf && o.colorOf(s, v, i)) || s.color || color(j);
        g += '<rect x="' + n1(o.stacked ? cx - bw / 2 : x0 + 1) + '" y="' + n1(a) + '" width="' + n1(bw - (o.stacked ? 0 : 2)) + '" height="' + n1(Math.max(1, b - a)) + '" rx="3" fill="' + col + '"><title>' + esc(lb + ' · ' + s.name + ': ' + full(v)) + '</title></rect>';
      });
      if (i % skip === 0) g += '<text class="tx" x="' + n1(cx) + '" y="' + (H - 10) + '" text-anchor="middle">' + esc(lb) + '</text>';
    });
    let leg = S.map((s, j) => ({ name: s.name, color: s.color || color(j) }));
    if (o.line) {
      const pts = o.line.values.map((v, i) => n1(L + gw * i + gw / 2) + ' ' + n1(y(v || 0)));
      g += '<path d="M' + pts.join('L') + '" fill="none" stroke="' + (o.line.color || 'var(--good)') + '" stroke-width="2" stroke-dasharray="' + (o.line.dash === false ? '' : '6 4') + '"/>';
      leg.push({ name: o.line.name, color: o.line.color || 'var(--good)', dash: true });
    }
    const showLeg = o.legend !== false && (S.length > 1 || o.line);
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.aria || 'Gráfico de barras') + '">' + g + '</svg>' + (showLeg ? legend(leg) : '');
  }

  // Líneas (una por serie) sobre categorías en el eje X.
  function lines(o) {
    const labels = o.labels || [], S = o.series || [];
    if (labels.length < 2 || !S.length) return vacio(o.vacio || 'Se necesitan al menos dos meses con datos.');
    const W = 540, H = o.h || 230, L = 58, R = 12, T = 12, B = 30, fmt = o.fmt || (v => String(Math.round(v))), full = o.fmtFull || fmt;
    let min = 0, max = 0; S.forEach(s => s.values.forEach(v => { if (v != null) { max = Math.max(max, v); min = Math.min(min, v); } }));
    const sc = nice(min, max, 3), ph = H - T - B, y = v => T + ph * (1 - (v - sc.lo) / (sc.hi - sc.lo)), step = (W - L - R) / (labels.length - 1), x = i => L + i * step;
    let g = '';
    for (let v = sc.lo; v <= sc.hi + sc.step / 2; v += sc.step) g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + n1(y(v)) + '" y2="' + n1(y(v)) + '" stroke="var(--line)"/><text class="tx" x="' + (L - 8) + '" y="' + n1(y(v) + 4) + '" text-anchor="end">' + esc(fmt(v)) + '</text>';
    const skip = Math.ceil(labels.length / 10);
    labels.forEach((lb, i) => { if (i % skip === 0) g += '<text class="tx" x="' + n1(x(i)) + '" y="' + (H - 10) + '" text-anchor="middle">' + esc(lb) + '</text>'; });
    S.forEach((s, j) => {
      const col = s.color || color(j); let d = '', pen = false;
      s.values.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + n1(x(i)) + ' ' + n1(y(v)); pen = true; });
      g += '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"' + (s.dash ? ' stroke-dasharray="6 4"' : '') + '/>';
      s.values.forEach((v, i) => { if (v != null && !s.dash) g += '<circle cx="' + n1(x(i)) + '" cy="' + n1(y(v)) + '" r="3" fill="' + col + '"><title>' + esc(labels[i] + ' · ' + s.name + ': ' + full(v)) + '</title></circle>'; });
    });
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.aria || 'Gráfico de líneas') + '">' + g + '</svg>'
      + (S.length > 1 ? legend(S.map((s, j) => ({ name: s.name, color: s.color || color(j), dash: s.dash }))) : '');
  }

  // Barras horizontales apiladas por fila (p. ej. ingresos + ahorro − gastos por persona).
  // rows:[{label, parts:[{name,color,value}]}]; los valores negativos van a la izquierda del cero.
  function hstack(o) {
    const rows = o.rows || []; if (!rows.length) return vacio(o.vacio);
    const W = 540, rh = 30, L = 84, R = 34, T = 6, B = 24, H = T + rows.length * rh + B, fmt = o.fmt || (v => String(Math.round(v))), full = o.fmtFull || fmt;
    let min = 0, max = 0;
    rows.forEach(r => { let p = 0, q = 0; r.parts.forEach(s => { if (s.value >= 0) p += s.value; else q += s.value; }); max = Math.max(max, p); min = Math.min(min, q); });
    const sc = nice(min, max, 4), x = v => L + (W - L - R) * (v - sc.lo) / (sc.hi - sc.lo);
    let g = '';
    for (let v = sc.lo; v <= sc.hi + sc.step / 2; v += sc.step) g += '<line x1="' + n1(x(v)) + '" x2="' + n1(x(v)) + '" y1="' + T + '" y2="' + (H - B) + '" stroke="var(--line)"' + (Math.abs(v) < 1e-9 ? ' stroke-width="1.5"' : '') + '/><text class="tx" x="' + n1(x(v)) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(fmt(v)) + '</text>';
    rows.forEach((r, i) => {
      const yy = T + i * rh + 5; let pos = 0, neg = 0;
      g += '<text class="tx" x="' + (L - 8) + '" y="' + (yy + 14) + '" text-anchor="end" style="fill:var(--ink)">' + esc(r.label) + '</text>';
      r.parts.forEach(s => {
        if (!s.value) return;
        const a = s.value >= 0 ? pos : neg + s.value, b = s.value >= 0 ? pos + s.value : neg;
        if (s.value >= 0) pos += s.value; else neg += s.value;
        g += '<rect x="' + n1(x(a)) + '" y="' + yy + '" width="' + n1(Math.max(1, x(b) - x(a))) + '" height="18" rx="3" fill="' + s.color + '"><title>' + esc(r.label + ' · ' + s.name + ': ' + full(Math.abs(s.value))) + '</title></rect>';
      });
    });
    const names = rows[0].parts.map(s => ({ name: s.name, color: s.color }));
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.aria || 'Barras por persona') + '">' + g + '</svg>' + legend(names);
  }

  // Dona con el total al centro. items:[{label,value}]
  function donut(o) {
    const items = (o.items || []).filter(i => i.value > 0), tot = items.reduce((s, i) => s + i.value, 0);
    if (!tot) return vacio(o.vacio);
    const R = 54, C = 2 * Math.PI * R; let off = 0, s = '';
    items.forEach((it, i) => {
      const len = it.value / tot * C, dash = Math.max(0, len - (items.length > 1 ? 2 : 0));
      s += '<circle r="' + R + '" cx="70" cy="70" fill="none" stroke="' + color(i) + '" stroke-width="22" stroke-dasharray="' + dash.toFixed(2) + ' ' + (C - dash).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 70 70)"><title>' + esc(it.label + ': ' + (o.fmtFull || o.fmt)(it.value) + ' (' + Math.round(it.value / tot * 100) + '%)') + '</title></circle>';
      off += len;
    });
    const rows = items.map((it, i) => '<div class="row"><span><span class="legend" style="display:inline"><i style="background:' + color(i) + '"></i></span>' + esc(it.label) + '</span><span class="n">' + Math.round(it.value / tot * 100) + '%</span></div>').join('');
    return '<div class="stack" style="gap:20px;flex-wrap:nowrap;align-items:center"><svg class="donut" viewBox="0 0 140 140" role="img" aria-label="' + esc(o.aria || 'Distribución') + '">' + s
      + '<text class="dn" x="70" y="68" text-anchor="middle">' + esc(o.fmt(tot)) + '</text><text class="tx" x="70" y="84" text-anchor="middle">' + esc(o.center || 'total') + '</text></svg>'
      + '<div class="list" style="flex:1;min-width:0">' + rows + '</div></div>';
  }

  // Mini línea para tablas. Devuelve '' si hay menos de 2 puntos.
  function spark(serie, col) {
    const v = serie.filter(x => x != null); if (v.length < 2) return '<span class="note">—</span>';
    const w = 64, h = 20, p = 2, mn = Math.min(...v), mx = Math.max(...v), rg = (mx - mn) || 1;
    const pts = v.map((x, i) => n1(p + i / (v.length - 1) * (w - 2 * p)) + ',' + n1(h - p - (x - mn) / rg * (h - 2 * p))).join(' ');
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true" style="vertical-align:middle"><polyline points="' + pts + '" fill="none" stroke="' + col + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  root.ContaCharts = { bars, lines, hstack, donut, spark, legend, color, esc };
})(typeof self !== 'undefined' ? self : this);
