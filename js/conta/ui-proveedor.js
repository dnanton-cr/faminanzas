// ui-proveedor.js — pestaña Proveedor: "¿cuánto me cobra X al mes y ha bajado?" sobre todo el histórico.
(function (root) {
  const M = root.FMConta, Core = M.Core, Ch = M.Ch, esc = Core.esc;
  const estado = () => (M.C.prov = M.C.prov || { q: '', persona: '', categoria: '', periodo: '' });

  function delta(p) {         // en gastos, bajar es bueno: verde = redujo, rojo = subió
    if (p === null || !isFinite(p)) return '<span class="note">—</span>';
    const cls = p < -0.5 ? 'pos' : p > 0.5 ? 'neg' : 'note', ico = p < -0.5 ? '▼' : p > 0.5 ? '▲' : '=';
    return '<span class="' + cls + '">' + ico + ' ' + Math.abs(p).toFixed(0) + '%</span>';
  }
  function resultados() {
    const C = M.C, D = C.D, s = estado(), F = M.F(), { q, txs } = Core.proveedorFiltrar(D, s);
    if (!q) return '<p class="note">Escribe el nombre de un comercio o servicio (por ejemplo «luz», «uber» o «colegio») o toca uno de los frecuentes.</p>';
    if (!txs.length) return '<p class="note">Sin cobros para esa búsqueda.</p>';
    const R = Core.proveedorResumen(txs), serie = R.serie, ult = R.ultimo, mesU = ult.mes || String(ult.fecha || '').slice(0, 7);
    const tend = R.tend, tcls = tend === null ? '' : tend < -0.5 ? 'good' : tend > 0.5 ? 'warn' : '';
    const kpis = '<section class="kpis">'
      + M.kpi('Total histórico', F.c(R.total), txs.length + ' cobros en ' + R.mesesConCobro + ' meses')
      + M.kpi('Promedio por mes', F.c(R.prom), 'solo meses con cobro')
      + M.kpi('Último cobro', F.c(ult.monto_usd), Core.nombreMes(mesU))
      + M.kpi('Tendencia 3 contra 3', tend === null ? '—' : (tend < -0.5 ? '▼ ' : tend > 0.5 ? '▲ ' : '= ') + Math.abs(tend).toFixed(0) + '%', 'últimos 3 meses contra los 3 anteriores', tcls)
      + M.kpi('Mes más alto', F.c(R.max.usd), Core.nombreMes(R.max.mes) + ' · ' + R.max.n + ' cobros') + '</section>';
    const grafico = Ch.bars({ labels: serie.map(x => Core.nombreMes(x.mes)), aria: 'Cobros por mes', fmt: F.c, fmtFull: F.m,
      series: [{ name: 'Total del mes', values: serie.map(x => x.usd) }], colorOf: (_s, _v, i) => serie[i].n ? 'var(--brand)' : 'var(--line)',
      line: { name: 'Promedio', values: serie.map(() => R.prom), color: 'var(--accent)' } });
    const tabla = serie.slice().reverse().map(x => {
      const i = serie.findIndex(z => z.mes === x.mes), prev = i > 0 ? serie[i - 1] : null, [y, m] = x.mes.split('-').map(Number), mismo = R.porMes[(y - 1) + '-' + String(m).padStart(2, '0')];
      return '<tr' + (x.n ? '' : ' style="opacity:.6"') + '><td>' + Core.nombreMes(x.mes) + '</td><td class="n">' + (x.n || '—') + '</td><td class="n">' + (x.n ? F.m2(x.usd) : '—') + '</td><td class="n">' + delta(prev ? Core.provDelta(x.usd, prev.usd) : null) + '</td><td class="n">' + delta(mismo ? Core.provDelta(x.usd, mismo.usd) : null) + '</td></tr>';
    }).join('');
    const det = txs.slice(-100).reverse().map(t => '<tr><td class="note" style="white-space:nowrap">' + esc(t.fecha || '') + '</td><td>' + esc(t.persona || '—') + '</td><td>' + esc(String(t.descripcion || '').replace(/_/g, ' ')) + '</td><td>' + esc(t.categoria || '') + '</td><td class="n">' + F.m2(t.monto_usd) + '</td></tr>').join('');
    const nota = 'Montos convertidos a dólares con la tasa de la familia (₡' + D.ajustes.tasa_usd_crc + ' por US$1)' + (R.mesesSinCobro ? '. ' + R.mesesSinCobro + ' mes(es) sin cobro se muestran en 0' : '') + '.';
    return kpis + '<section class="grid two" style="align-items:start">' + M.card('Cobros por mes <span class="note">' + esc(Core.nombreMes(serie[0].mes) + ' → ' + Core.nombreMes(serie[serie.length - 1].mes)) + '</span>', grafico + '<p class="note">' + esc(nota) + '</p>')
      + M.card('Comparación mensual', '<div class="scroll" style="max-height:340px;overflow:auto"><table class="tbl"><thead><tr><th>Mes</th><th class="n">Cobros</th><th class="n">Total</th><th class="n">vs mes anterior</th><th class="n">vs año anterior</th></tr></thead><tbody>' + tabla + '</tbody></table></div>') + '</section>'
      + M.card('Detalle <span class="note">(' + txs.length + ')</span>', '<div class="scroll" style="max-height:360px;overflow:auto"><table class="tbl"><thead><tr><th>Fecha</th><th>Persona</th><th>Descripción</th><th>Categoría</th><th class="n">Monto</th></tr></thead><tbody>' + det + '</tbody></table></div>'
        + '<div class="stack" style="margin-top:10px"><button class="btn" data-c="prov-csv">Descargar CSV</button></div>');
  }
  function pintar() { const c = document.getElementById('cx-prov-res'); if (c) c.innerHTML = resultados(); }

  function render(C) {
    if (!C.D.tx.some(t => !t.borrado)) return M.vacio();
    const s = estado(), D = C.D, opt = (arr, sel, todas) => '<option value="">' + todas + '</option>' + arr.map(x => '<option' + (x === sel ? ' selected' : '') + '>' + esc(x) + '</option>').join('');
    const chips = Core.proveedoresFrecuentes(D, 18).map(c => '<button class="chip" style="cursor:pointer" data-c="prov-chip" data-q="' + esc(c.nombre) + '">' + esc(c.nombre) + ' · ' + c.n + '</button>').join(' ');
    const per = [['', 'Todo el historial'], ['3', 'Últimos 3 meses'], ['6', 'Últimos 6 meses'], ['12', 'Últimos 12 meses']];
    const barra = '<div class="txform"><label class="fld">Proveedor o comercio<input id="cx-prov-q" data-ci="prov-q" value="' + esc(s.q) + '" placeholder="Ej.: luz, uber, colegio" autocomplete="off"></label>'
      + '<label class="fld">Persona<select data-cc="prov-persona">' + opt(Core.listaPersonas(D), s.persona, 'Todas') + '</select></label>'
      + '<label class="fld">Categoría<select data-cc="prov-categoria">' + opt(Core.listaCategorias(D), s.categoria, 'Todas') + '</select></label>'
      + '<label class="fld">Período<select data-cc="prov-periodo">' + per.map(p => '<option value="' + p[0] + '"' + (p[0] === s.periodo ? ' selected' : '') + '>' + p[1] + '</option>').join('') + '</select></label>'
      + '<button class="btn" data-c="prov-limpiar">Limpiar</button></div>';
    return M.card('Consulta por proveedor', barra + '<div class="stack" style="margin-top:10px">' + chips + '</div>') + '<div id="cx-prov-res" style="display:flex;flex-direction:column;gap:14px">' + resultados() + '</div>';
  }

  let timer = null;
  M.inputs['prov-q'] = t => { estado().q = t.value; clearTimeout(timer); timer = setTimeout(pintar, 180); };
  M.changes['prov-persona'] = t => { estado().persona = t.value; pintar(); };
  M.changes['prov-categoria'] = t => { estado().categoria = t.value; pintar(); };
  M.changes['prov-periodo'] = t => { estado().periodo = t.value; pintar(); };
  M.actions['prov-chip'] = b => { estado().q = b.dataset.q; const i = document.getElementById('cx-prov-q'); if (i) i.value = b.dataset.q; pintar(); };
  M.actions['prov-limpiar'] = () => { M.C.prov = { q: '', persona: '', categoria: '', periodo: '' }; M.redraw(); };
  M.actions['prov-csv'] = () => {
    const { q, txs } = Core.proveedorFiltrar(M.C.D, estado()); if (!q || !txs.length) return;
    const R = Core.proveedorResumen(txs), L = [['Mes', 'Cobros', 'Total USD', 'Total CRC original', 'Variación % vs mes anterior']]; let prev = null;
    R.serie.forEach(x => { const d = prev !== null ? Core.provDelta(x.usd, prev) : null; L.push([x.mes, x.n, x.usd.toFixed(2), x.crc ? x.crc.toFixed(0) : '', d === null ? '' : d.toFixed(1)]); prev = x.usd; });
    L.push([], ['Fecha', 'Persona', 'Descripción', 'Categoría', 'Moneda', 'Monto original', 'Monto USD']);
    txs.forEach(t => L.push([t.fecha || '', t.persona || '', String(t.descripcion || '').replace(/;/g, ','), t.categoria || '', t.moneda || '', t.monto ?? '', (t.monto_usd || 0).toFixed(2)]));
    const csv = L.map(f => f.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })); a.download = 'proveedor_' + q + '.csv'; a.click(); URL.revokeObjectURL(a.href);
  };

  M.registrar({ id: 'proveedor', label: 'Proveedor', render });
})(typeof self !== 'undefined' ? self : this);
