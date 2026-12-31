// acuerdo.js — informe imprimible del presupuesto anual, para dejarlo como acuerdo familiar.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FaminanzasAcuerdo = factory();
}(typeof self !== 'undefined' ? self : globalThis, function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
  const suma = a => a.reduce((s, x) => s + (Number(x) || 0), 0);

  // d: datos en USD. F: formateador de la moneda elegida ({ m }).
  function html(d, F) {
    const tabla = (cabeza, filas) => '<table><thead><tr>' + cabeza.map((c, i) => '<th' + (i ? ' class="n"' : '') + '>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>'
      + filas.map(f => '<tr>' + f.map((c, i) => '<td' + (i ? ' class="n"' : '') + '>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
    const cambio = v => Math.round(v) === 0 ? '—' : (v > 0 ? '+' : '') + F.m(v);
    const ingresos = d.meses.map(m => d.ingreso + (m.ingresos || 0));
    const gasto = suma(d.meses.map(m => m.total)), neto = suma(d.meses.map(m => m.totalNeto)), ingreso = suma(ingresos);
    const hayIngreso = ingreso > 0;
    const cats = d.cuadro.filas.filter(f => f.historico || f.total).map(f => [f.categoria, F.m(f.historico), F.m(f.diario), F.m(f.proyectos), F.m(f.total), cambio(f.cambio)]);
    const t = d.cuadro.total;
    cats.push(['Total', F.m(t.historico), F.m(t.diario), F.m(t.proyectos), F.m(t.total), cambio(t.cambio)]);
    const proyectos = d.partidas.filter(p => p.tipo !== 'income').map(p => [p.nombre, p.categoria || 'Otros', F.m(p.total)]);
    let acumulado = 0;
    const flujo = d.meses.map((m, i) => {
      const balance = ingresos[i] - m.totalNeto; acumulado += balance;
      return [MESES[i], F.m(ingresos[i]), F.m(m.regular), F.m(m.proyectos), F.m(balance), F.m(acumulado)];
    });
    return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Acuerdo de presupuesto ' + d.anio + '</title><style>'
      + 'body{font:13px/1.45 system-ui,sans-serif;color:#10201f;max-width:800px;margin:24px auto;padding:0 16px}h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 8px}'
      + 'table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:5px 6px;border-bottom:1px solid #d8e1df;text-align:left}.n{text-align:right;white-space:nowrap}tr{break-inside:avoid}'
      + '.firmas{display:flex;flex-wrap:wrap;gap:36px 24px;margin-top:44px}.firmas div{flex:1 1 200px;border-top:1px solid #10201f;padding-top:4px}.acuerdos{white-space:pre-wrap;min-height:60px}@media print{body{margin:0;max-width:none}}</style></head><body>'
      + '<h1>Acuerdo de presupuesto familiar ' + d.anio + '</h1><p>' + esc(d.fecha) + (d.borrador ? ' · BORRADOR: incluye cambios sin guardar' : '') + '</p>'
      + '<h2>Resultado del año</h2>' + tabla(['Concepto', 'Año', 'Promedio al mes'], [
        ['Ingresos', hayIngreso ? F.m(ingreso) : 'Sin indicar', hayIngreso ? F.m(ingreso / 12) : '—'],
        ['Gastos', F.m(gasto), F.m(gasto / 12)],
        ['Reembolsos esperados', F.m(gasto - neto), F.m((gasto - neto) / 12)],
        ['Balance', hayIngreso ? F.m(ingreso - neto) : '—', hayIngreso ? F.m((ingreso - neto) / 12) : '—']])
      + '<h2>Presupuesto mensual por categoría</h2>' + tabla(['Categoría', 'Histórico', 'Día a día', 'Proyectos', 'Total ' + d.anio, 'Cambio'], cats)
      + (proyectos.length ? '<h2>Proyectos incluidos (total del año)</h2>' + tabla(['Partida', 'Categoría', 'Monto'], proyectos) : '')
      + '<h2>Flujo mensual</h2>' + tabla(['Mes', 'Ingresos', 'Día a día', 'Proyectos', 'Balance', 'Acumulado'], flujo)
      + '<h2>Acuerdos y compromisos</h2><div class="acuerdos">' + esc(d.acuerdos || '') + '</div>'
      + '<div class="firmas"><div>Nombre y firma</div><div>Nombre y firma</div><div>Nombre y firma</div></div>'
      + '<p>' + esc(d.base) + ' Tipo de cambio: ₡' + esc(d.tasas.tasa_usd_crc) + ' por US$ y US$' + esc(d.tasas.tasa_eur_usd) + ' por euro. El balance descuenta los reembolsos esperados.</p></body></html>';
  }

  // total del año de cada partida, con la misma regla que usa la pantalla.
  const conTotales = d => Object.assign({}, d, { partidas: d.partidas.map(p => Object.assign({}, p, { total: self.PlanCore.totalProyecto(p) })) });

  function imprimir(d, F) {
    const anterior = document.getElementById('acuerdo-print'); if (anterior) anterior.remove();
    const f = document.createElement('iframe');
    f.id = 'acuerdo-print'; f.title = 'Acuerdo de presupuesto';
    f.setAttribute('sandbox', 'allow-same-origin allow-modals');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    f.srcdoc = html(conTotales(d), F);
    f.onload = () => { f.contentWindow.focus(); f.contentWindow.print(); };
    document.body.appendChild(f);
  }
  function descargar(d, F) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html(conTotales(d), F)], { type: 'text/html;charset=utf-8' }));
    a.download = 'acuerdo-presupuesto-' + d.anio + '.html';
    a.click(); URL.revokeObjectURL(a.href);
  }
  return { html, imprimir, descargar };
}));
