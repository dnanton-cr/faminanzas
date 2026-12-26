// ui-resumen.js — pestaña Resumen: KPIs, gráficos SVG, presupuesto contra gasto y categorías por mes.
(function (root) {
  const M = root.FMConta, Core = M.Core, Ch = M.Ch, esc = Core.esc;

  // Fila "etiqueta · barra · monto / tope" con el mismo estilo del presupuesto de Faminanzas.
  function fila(F, nombre, real, tope) {
    const p = tope > 0 ? real / tope : (real > 0 ? 1 : 0), tono = real > tope && tope > 0 ? 'bad' : p >= .9 ? 'warn' : '';
    return '<div class="bud"><span>' + esc(nombre) + '</span>' + M.bar(p, tono) + '<span class="t">' + F.c(real) + (tope > 0 ? ' / ' + F.c(tope) : '') + '</span></div>';
  }

  function graficoPersonas(D, F, mes, personas, r) {
    const gasto = r.porPer;
    const ing = personas.map(p => Core.ingresoPersonaMes(D, p, mes));
    const barras = Ch.bars({ labels: personas, aria: 'Gasto contra ingreso por persona',
      series: [{ name: 'Gasto', color: 'var(--c2)', values: personas.map(p => gasto[p] || 0) }, { name: 'Ingreso', color: 'var(--c1)', values: ing }], fmt: F.c, fmtFull: F.m });
    const sinIng = D.ingresos.length && Core.ingresoTotalMes(D, mes) === 0;
    const lista = sinIng ? '<p class="note">Sin ingresos registrados para este mes.</p>' : '<div class="list">' + personas.map((p, i) => {
      const g = gasto[p] || 0, neto = ing[i] - g;
      return '<div class="row"><div>' + esc(p) + '<small>Gasto ' + F.m(g) + ' · Ingreso ' + F.m(ing[i]) + '</small></div><span class="n ' + (neto >= 0 ? 'pos' : 'neg') + '">' + F.m(neto) + '</span></div>';
    }).join('') + '</div>';
    return M.card('Gasto contra ingreso por persona', barras + lista);
  }

  function aporteNeto(D, F, mes, personas, r) {
    const filas = personas.map(p => {
      const ing = Core.ingresoPersonaMes(D, p, mes), aho = Core.ahorroPersonaMes(D, p, mes), gas = r.porPer[p] || 0;
      return { p, ing, aho, gas, neto: ing + aho - gas };
    });
    const tot = filas.reduce((s, f) => ({ ing: s.ing + f.ing, aho: s.aho + f.aho, gas: s.gas + f.gas, neto: s.neto + f.neto }), { ing: 0, aho: 0, gas: 0, neto: 0 });
    const g = Ch.hstack({ aria: 'Aporte neto por persona', fmt: F.c, fmtFull: F.m,
      rows: filas.map(f => ({ label: f.p, parts: [{ name: 'Ingresos', color: 'var(--c1)', value: f.ing }, { name: 'Ahorro', color: 'var(--good)', value: f.aho }, { name: 'Gastos', color: 'var(--bad)', value: -f.gas }] })) });
    const tr = (n, f, fuerte) => '<tr' + (fuerte ? ' style="font-weight:700"' : '') + '><td>' + esc(n) + '</td><td class="n">' + F.c(f.ing) + '</td><td class="n pos">' + F.c(f.aho) + '</td><td class="n neg">' + F.c(f.gas) + '</td><td class="n ' + (f.neto >= 0 ? 'pos' : 'neg') + '">' + F.c(f.neto) + '</td></tr>';
    const tabla = '<div class="scroll"><table class="tbl"><thead><tr><th>Persona</th><th class="n">Ingresos</th><th class="n">+ Ahorro</th><th class="n">− Gastos</th><th class="n">= Aporte neto</th></tr></thead><tbody>'
      + filas.map(f => tr(f.p, f)).join('') + '</tbody><tfoot>' + tr('Familia', tot, true) + '</tfoot></table></div>';
    return M.card('Aporte neto por persona <span class="note">ingresos + ahorro − gastos</span>', g + tabla);
  }

  function porCategoria(F, r) {
    const ent = Object.entries(r.porCat).sort((a, b) => b[1] - a[1]), max = ent.length ? ent[0][1] : 0;
    return M.card('Gasto por categoría', ent.length ? ent.map(([c, v]) => '<div class="bud"><span>' + esc(c) + '</span>' + M.bar(max ? v / max : 0) + '<span class="t">' + F.c(v) + '</span></div>').join('') : '<p class="note">Sin gastos este mes.</p>');
  }

  function evolucion(D, F, mes, personas) {
    const ms = Core.serieMeses(D, mes, 12), lb = ms.map(Core.nombreMes);
    const porMes = Core.agregar(D.tx.filter(t => !t.borrado), t => t.mes);
    const barras = Ch.bars({ labels: lb, aria: 'Gasto por mes', series: [{ name: 'Gasto', color: 'var(--c2)', values: ms.map(m => porMes[m] || 0) }], fmt: F.c, fmtFull: F.m });
    const porPer = {}; D.tx.forEach(t => { if (!t.borrado && t.persona && t.mes) { (porPer[t.persona] = porPer[t.persona] || {})[t.mes] = ((porPer[t.persona] || {})[t.mes] || 0) + (t.monto_usd || 0); } });
    const lineas = Ch.lines({ labels: lb, aria: 'Gasto por persona y mes', fmt: F.c, fmtFull: F.m, series: personas.map((p, i) => ({ name: p, color: Ch.color(i), values: ms.map(m => (porPer[p] || {})[m] || 0) })) });
    return '<section class="grid two">' + M.card('Evolución del gasto por mes', barras) + M.card('Evolución del gasto por persona', lineas) + '</section>';
  }

  function balancePorMes(D, F, mes) {
    const porMes = Core.agregar(D.tx.filter(t => !t.borrado), t => t.mes), datos = []; let excl = 0;
    for (const m of Object.keys(porMes).filter(Boolean).sort()) {
      const g = porMes[m], i = Core.ingresoTotalMes(D, m);
      if (g > 0 && i > 0) datos.push({ m, g, i, b: i - g }); else if (g > 0) excl++;
    }
    const d = datos.slice(-12), corte = Core.corteIngresos(D);
    const nota = [excl ? excl + ' mes(es) con gastos pero sin ingresos se excluyeron' : '', corte ? 'ingresos considerados desde ' + Core.nombreMes(corte) : ''].filter(Boolean).join(' · ');
    return M.card('Balance (ingreso − gasto) por mes', Ch.bars({ labels: d.map(x => Core.nombreMes(x.m)), aria: 'Balance mensual', fmt: F.c, fmtFull: F.m, legend: false,
      series: [{ name: 'Balance', values: d.map(x => x.b) }], colorOf: (s, v) => v >= 0 ? 'var(--good)' : 'var(--bad)' })
      + '<p class="note">Verde = superávit · rojo = déficit' + (nota ? '. ' + esc(nota) + '.' : '') + '</p>');
  }

  function presupuestos(D, F, r, personas) {
    const pr = r.presupuesto;
    if (!pr) return { persona: M.card('Presupuesto', '<p class="note">Todavía no hay presupuesto. Créalo en la pestaña <b>Presupuesto 2027</b>.</p>'), categoria: '' };
    const pp = pr.por_persona ? Object.keys(pr.por_persona).map(p => fila(F, p, r.porPer[p] || 0, pr.por_persona[p])).join('') : '<p class="note">Sin tope por persona.</p>';
    const pc = pr.por_categoria ? Object.keys(pr.por_categoria).map(c => fila(F, c, r.porCat[c] || 0, pr.por_categoria[c])).join('') : '<p class="note">Sin presupuesto por categoría.</p>';
    return { persona: M.card('Presupuesto por persona', pp + '<p class="note">Amarillo desde el 90% del tope; rojo si lo supera.</p>'), categoria: M.card('Presupuesto por categoría', pc) };
  }

  function matriz(D, F) {
    const m = Core.matrizCategoriaMes(D); if (!m.filas.length) return '';
    const ult = m.meses.slice(-6), idx = ult.map(x => m.meses.indexOf(x)), umbral = m.granTotal / Math.max(1, m.filas.length);
    const head = '<tr><th>Categoría</th><th>Prioridad</th><th class="n">Promedio</th><th>Tendencia</th><th class="n">Total</th>' + ult.map(x => '<th class="n">' + Core.nombreMes(x) + '</th>').join('') + '</tr>';
    const cuerpo = m.filas.map(f => {
      const t = Core.tendencia(f.serie), col = t > 0 ? 'var(--bad)' : t < 0 ? 'var(--good)' : 'var(--ink-2)', alta = f.total >= umbral;
      return '<tr><td>' + esc(f.categoria) + '</td><td>' + (alta ? '<span class="chip warn">Alta</span>' : '<span class="chip">Baja</span>') + '</td><td class="n">' + F.m(f.promedio) + '</td><td>' + Ch.spark(f.serie, col) + ' <span style="color:' + col + '">' + (t > 0 ? '↑' : t < 0 ? '↓' : '=') + '</span></td><td class="n"><b>' + F.m(f.total) + '</b></td>'
        + idx.map(i => '<td class="n">' + (f.serie[i] == null ? '<span class="note">·</span>' : F.m(f.serie[i])) + '</td>').join('') + '</tr>';
    }).join('');
    const pie = '<tr><td>Total</td><td></td><td></td><td></td><td class="n">' + F.m(m.granTotal) + '</td>' + idx.map(i => '<td class="n">' + F.m(m.totalPorMes[i]) + '</td>').join('') + '</tr>';
    return M.card('Categorías por mes <span class="note">últimos 6 meses · tendencia: primeros contra últimos 2 meses</span>', '<div class="scroll"><table class="tbl"><thead>' + head + '</thead><tbody>' + cuerpo + '</tbody><tfoot>' + pie + '</tfoot></table></div>');
  }

  function render(C) {
    const D = C.D, F = M.F();
    if (!D.tx.length) return M.vacio();
    const mes = M.mesActual(), r = Core.resumenMes(D, mes, root.PlanCore, root.FaminanzasProjects ? root.FaminanzasProjects.items('proyectos') : []), personas = Core.listaPersonas(D);
    const top = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0];
    const tc = top(r.porCat), tp = top(r.porPer), pt = r.presupuesto && r.presupuesto.total != null ? r.presupuesto.total : null, dif = pt != null ? r.gasto - pt : null;
    const kpis = '<section class="kpis">'
      + M.kpi('Gasto del mes', F.c(r.gasto), r.txs.length + ' movimientos')
      + M.kpi('Ingresos del mes', F.c(r.ingreso), 'aportes mensuales y esporádicos')
      + M.kpi('Balance del mes', r.hayIngreso ? F.c(r.balance) : '—', r.hayIngreso ? (r.balance >= 0 ? 'superávit' : 'déficit') : 'sin ingresos registrados', r.hayIngreso ? (r.balance >= 0 ? 'good' : 'warn') : '')
      + M.kpi('Presupuesto', pt != null ? F.c(pt) : '—', dif != null ? (dif <= 0 ? 'disponible ' + F.c(-dif) : 'excedido en ' + F.c(dif)) : 'sin presupuesto', dif != null && dif > 0 ? 'warn' : '')
      + M.kpi('Categoría principal', tc ? esc(tc[0]) : '—', tc ? F.c(tc[1]) : '')
      + M.kpi('Persona con más gasto', tp ? esc(tp[0]) : '—', tp ? F.c(tp[1]) : '') + '</section>';
    const corte = Core.corteIngresos(D);
    const barra = '<div class="stack">' + M.selectMes() + (corte ? '<span class="chip brand">Análisis de ingresos desde ' + Core.nombreMes(corte) + '</span>' : '')
      + '<span class="note" style="margin-left:auto">' + (D.lecturas ? 'Datos al día · ' + D.tx.filter(t => !t.borrado).length + ' movimientos' : '') + '</span></div>';
    return barra + kpis
      + '<section class="grid two">' + graficoPersonas(D, F, mes, personas, r) + aporteNeto(D, F, mes, personas, r) + '</section>'
      + '<section class="grid two">' + porCategoria(F, r)
      + M.card('Gasto por persona', Ch.donut({ items: Object.entries(r.porPer).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value), fmt: F.c, fmtFull: F.m, center: Core.nombreMes(mes), aria: 'Gasto por persona', vacio: 'Sin gastos este mes.' })) + '</section>'
      + evolucion(D, F, mes, personas)
      + (function () { const pr = presupuestos(D, F, r, personas); return '<section class="grid two">' + balancePorMes(D, F, mes) + pr.persona + '</section>' + pr.categoria; })()
      + matriz(D, F);
  }

  // Versión corta para el rol lector, en el Tablero.
  M.tableroLector = function () {
    const C = M.C;
    if (C.estado !== 'listo') return '<div class="card"><h2>Cargando…</h2><p class="sub">Leyendo los datos de tu familia.</p></div>';
    const D = C.D, F = M.F();
    if (!D.tx.length && !D.ingresos.length) return '<div class="card"><h2>Resultados de la familia</h2><p class="sub">Todavía no hay movimientos cargados.</p></div>';
    const mes = M.mesActual(), r = Core.resumenMes(D, mes, root.PlanCore, root.FaminanzasProjects ? root.FaminanzasProjects.items('proyectos') : []);
    const ahorro = r.hayIngreso ? r.balance / r.ingreso : null;
    const ms = Core.serieMeses(D, mes, 6), porMes = Core.agregar(D.tx.filter(t => !t.borrado), t => t.mes);
    return '<p class="note">Vista de consulta · ' + Core.nombreMes(mes) + '</p><section class="kpis">'
      + M.kpi('Ingresos del mes', F.c(r.ingreso), 'aportes de la familia')
      + M.kpi('Gastos del mes', F.c(r.gasto), r.txs.length + ' movimientos')
      + M.kpi('Balance', r.hayIngreso ? F.c(r.balance) : '—', ahorro != null ? 'ahorro del ' + F.pc(ahorro) + ' de los ingresos' : 'sin ingresos registrados', ahorro != null && ahorro >= 0 ? 'good' : 'warn') + '</section>'
      + '<section class="grid two">' + M.card('Gasto por categoría', Ch.donut({ items: Object.entries(r.porCat).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value), fmt: F.c, fmtFull: F.m, center: Core.nombreMes(mes), aria: 'Gasto por categoría', vacio: 'Sin gastos este mes.' }))
      + M.card('Gasto de los últimos meses', Ch.bars({ labels: ms.map(Core.nombreMes), aria: 'Gasto por mes', series: [{ name: 'Gasto', color: 'var(--c2)', values: ms.map(m => porMes[m] || 0) }], fmt: F.c, fmtFull: F.m })) + '</section>';
  };

  function informeFamiliaCard(mes, r, ahorro, informe, F) {
    const hayIngreso = r.hayIngreso, positive = hayIngreso && r.balance >= 0;
    const status = !hayIngreso ? 'Sin ingresos' : positive ? 'Superávit' : 'Déficit';
    const tone = !hayIngreso ? '' : positive ? 'good' : 'warn';
    const valueTone = !hayIngreso ? '' : positive ? 'pos' : 'neg';
    return '<section class="card family-report">'
      + '<div class="family-report-kicker"><span class="eyebrow">Resumen mensual</span><span class="chip brand">' + esc(Core.nombreMes(mes)) + '</span></div>'
      + '<h2>Informe de la familia</h2>'
      + '<div class="family-report-hero"><div><span class="family-report-label">Balance del mes</span><strong class="family-report-value ' + valueTone + '">' + (hayIngreso ? F.c(r.balance) : '—') + '</strong><span class="family-report-caption">' + (hayIngreso ? 'Ingresos menos gastos del mes' : 'Registra ingresos para calcular el balance') + '</span></div><span class="chip ' + tone + '">' + status + '</span></div>'
      + '<div class="family-report-metrics" aria-label="Resumen financiero del mes">'
      + '<div class="family-report-metric"><span>Ingresos</span><b>' + F.c(r.ingreso) + '</b></div>'
      + '<div class="family-report-metric"><span>Gastos</span><b>' + F.c(r.gasto) + '</b></div>'
      + '<div class="family-report-metric"><span>Tasa de ahorro</span><b>' + (ahorro != null ? F.pc(ahorro) : '—') + '</b></div></div>'
      + '<p class="family-report-story">' + informe + '</p>'
      + '<div class="family-report-footer"><a class="btn primary" href="#contabilidad">Ver detalle en Contabilidad</a></div></section>';
  }

  // Tablero principal de Faminanzas para editores y administradores de una familia real (sin datos ficticios).
  M.tableroReal = function () {
    const C = M.C;
    if (C.estado === 'error') return '<div class="card"><h2>No se pudo cargar el tablero</h2><p class="neg">' + esc(C.error) + '</p><div class="stack" style="margin-top:12px"><button class="btn primary" data-c="reintentar">Reintentar</button></div></div>';
    if (C.estado !== 'listo') return '<div class="card"><h2>Cargando resultados de la familia…</h2><p class="sub">Leyendo los datos reales de tu familia.</p></div>';
    const D = C.D, F = M.F();
    if (!D.tx.length && !D.ingresos.length) {
      return '<div class="card"><h2>Todavía no hay datos reales cargados</h2>'
        + '<p class="sub">Esta es la vista real de tu familia (' + esc(C.user && C.user.familyId ? C.user.familyId : '') + '). '
        + 'Migra los datos desde <b>Finanzas_NZ</b> o carga tu primer estado de cuenta en <b>Contabilidad</b>.</p>'
        + '<div class="stack" style="margin-top:12px"><a class="btn primary" href="#contabilidad">Ir a Contabilidad</a></div></div>';
    }
    const mes = M.mesActual(), r = Core.resumenMes(D, mes, root.PlanCore, root.FaminanzasProjects ? root.FaminanzasProjects.items('proyectos') : []), personas = Core.listaPersonas(D);
    const ahorro = r.hayIngreso ? r.balance / r.ingreso : null;
    const ms = Core.serieMeses(D, mes, 6);
    const porMesG = Core.agregar(D.tx.filter(t => !t.borrado), t => t.mes);
    const pt = r.presupuesto && r.presupuesto.total != null ? r.presupuesto.total : null;
    const alertas = [];
    if (r.presupuesto && r.presupuesto.por_categoria) {
      Object.entries(r.presupuesto.por_categoria).forEach(([cat, tope]) => {
        const real = r.porCat[cat] || 0;
        if (tope > 0 && real >= tope * 0.9) alertas.push({ cat, real, tope, pct: real / tope });
      });
    }
    alertas.sort((a, b) => b.pct - a.pct);
    const kpis = '<section class="kpis">'
      + M.kpi('Ingresos del mes', F.c(r.ingreso), 'aportes mensuales y esporádicos')
      + M.kpi('Gastos del mes', F.c(r.gasto), r.txs.length + ' movimientos registrados')
      + M.kpi('Balance del mes', r.hayIngreso ? F.c(r.balance) : '—', ahorro != null ? 'ahorro del ' + F.pc(ahorro) + ' de los ingresos' : 'sin ingresos registrados', r.hayIngreso ? (r.balance >= 0 ? 'good' : 'warn') : '')
      + M.kpi('Presupuesto', pt != null ? F.c(pt) : '—', pt != null ? (r.gasto <= pt ? 'disponible ' + F.c(pt - r.gasto) : 'excedido en ' + F.c(r.gasto - pt)) : 'sin presupuesto del mes', pt != null && r.gasto > pt ? 'warn' : '')
      + '</section>';
    const barras = Ch.bars({
      labels: ms.map(Core.nombreMes),
      aria: 'Ingresos y gastos de los últimos 6 meses',
      fmt: F.c, fmtFull: F.m,
      series: [
        { name: 'Ingresos', color: 'var(--c1)', values: ms.map(m => Core.ingresoTotalMes(D, m)) },
        { name: 'Gastos', color: 'var(--c2)', values: ms.map(m => porMesG[m] || 0) }
      ]
    });
    const donut = Ch.donut({
      items: Object.entries(r.porCat).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
      fmt: F.c, fmtFull: F.m, center: Core.nombreMes(mes), aria: 'Gasto por categoría', vacio: 'Sin gastos este mes.'
    });
    const topCat = Object.entries(r.porCat).sort((a, b) => b[1] - a[1])[0];
    const informe = 'En ' + Core.nombreMes(mes) + ', la familia registró ' + F.m(r.gasto) + ' en gastos'
      + (r.hayIngreso ? ' frente a ' + F.m(r.ingreso) + ' en ingresos (' + (r.balance >= 0 ? 'superávit' : 'déficit') + ' de ' + F.m(Math.abs(r.balance)) + ').' : ' (sin ingresos registrados para este mes).')
      + (topCat ? ' La categoría principal fue ' + esc(topCat[0]) + ' (' + F.m(topCat[1]) + ').' : '')
      + (alertas.length ? ' Hay ' + alertas.length + (alertas.length === 1 ? ' categoría' : ' categorías') + ' cerca o sobre su presupuesto.' : '');
    const reqAt = alertas.length
      ? '<div class="list">' + alertas.slice(0, 6).map(a => '<div class="row"><div>Presupuesto de ' + esc(a.cat) + '<small>' + F.c(a.real) + ' de ' + F.c(a.tope) + '</small></div><span class="chip ' + (a.pct > 1 ? 'bad' : 'warn') + '">' + F.pc(a.pct) + '</span></div>').join('') + '</div>'
      : '<p class="note">' + (r.presupuesto ? 'Ninguna categoría supera el 90% de su presupuesto este mes.' : 'Define un presupuesto en Contabilidad para ver alertas aquí.') + '</p>';
    const perRows = personas.map(p => {
      const ing = Core.ingresoPersonaMes(D, p, mes), aho = Core.ahorroPersonaMes(D, p, mes), gas = r.porPer[p] || 0, neto = ing + aho - gas;
      return '<div class="row"><div>' + esc(p) + '<small>Ing. ' + F.c(ing) + ' · Aho. ' + F.c(aho) + ' · Gas. ' + F.c(gas) + '</small></div><span class="n ' + (neto >= 0 ? 'pos' : 'neg') + '">' + F.c(neto) + '</span></div>';
    }).join('');
    const barra = '<div class="stack">' + M.selectMes()
      + '<span class="chip brand">Datos reales · Familia ' + esc(C.user && C.user.familyId ? C.user.familyId : '') + '</span>'
      + '<a class="btn sm" href="#contabilidad" style="margin-left:auto">Abrir Contabilidad</a></div>';
    return barra + kpis
      + '<section class="grid two">' + M.card('Ingresos y gastos, últimos 6 meses', barras) + M.card('Gasto por categoría', donut) + '</section>'
      + '<section class="grid two">'
      + informeFamiliaCard(mes, r, ahorro, informe, F)
      + M.card('Requiere atención', reqAt) + '</section>'
      + M.card('Aporte neto por persona <span class="note">ingresos + ahorro − gastos</span>', '<div class="list">' + perRows + '</div>');
  };

  M.registrar({ id: 'resumen', label: 'Resumen', render });
})(typeof self !== 'undefined' ? self : this);
