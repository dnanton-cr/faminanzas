// ui-plan.js — pestaña Presupuesto 2027: seguimiento contra el plan (todos) y editor del presupuesto (administradores).
// Los cálculos están en plan-core.js (PlanCore). El plan vive en families/{fid}/config/plan2027, en USD;
// los campos de la pantalla muestran y reciben la moneda elegida (colones o dólares).
(function (root) {
  const M = root.FMConta, Core = M.Core, Ch = M.Ch, esc = Core.esc, PC = root.PlanCore, MES = PC.MESES;
  const clon = x => JSON.parse(JSON.stringify(x));
  const vivas = D => D.tx.filter(t => !t.borrado);
  const budgetProjects = () => {
    const P = root.FaminanzasProjects;
    return P && P.items ? P.items('proyectos') : [];
  };
  const budgetOptions = C => ({ rates: C && C.D ? C.D.ajustes : null, categorias: C && C.D ? Core.listaCategorias(C.D) : [] });
  const planMonths = (C, plan) => PC.planMensual(plan, budgetProjects(), budgetOptions(C));
  const planTracking = (C, plan, tx, hasta) => PC.seguimiento(plan, tx, hasta, budgetProjects(), budgetOptions(C));

  function ingresoEsperado(D) {
    const ene = PC.mesKey(0);
    return Math.round(PC.suma(D.ingresos.filter(i => !i.borrado && i.tipo === 'recurrente' && (!i.desde || i.desde <= ene)).map(i => i.monto_usd)));
  }
  function calcularBase(P, D, sobrescribir) {
    const r = PC.baseHistorica(vivas(D), P.work.metodo);
    P.hist = r.categorias;
    P.baseInfo = r.meses.length ? 'Base: ' + r.meses.length + ' meses con datos (' + Core.nombreMes(r.meses[0]) + ' a ' + Core.nombreMes(r.meses[r.meses.length - 1]) + ').' : 'No hay meses completos con datos para esta base.';
    P.work.participacion = PC.participacion(vivas(D), r.meses);
    if (sobrescribir) { const f = 1 + (Number(P.work.ajuste_pct) || 0) / 100; P.work.categorias = {}; for (const [c, v] of Object.entries(P.hist)) P.work.categorias[c] = Math.round(v * f); }
  }
  function estado(C) {
    const P = C.planUI = C.planUI || { work: null, dirty: false, hasta: null, abierto: null, filtro: '' };
    if (!P.work) {
      const src = C.D.plan; P.nuevo = !src;
      P.work = Object.assign({ metodo: 'ult12', ajuste_pct: 0, categorias: {}, proyectos: [], ingreso_mensual: ingresoEsperado(C.D) }, src ? clon(src) : {});
      calcularBase(P, C.D, P.nuevo);
    }
    return P;
  }
  const nuevoId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const num = (v, min) => Math.max(min == null ? 0 : min, Number(v) || 0);
  const inp = (F, usd) => Math.round(F.cv(usd));                          // USD → valor que se escribe en pantalla

  // ───────────── Seguimiento: real contra plan ─────────────
  function seguimiento(C, F) {
    const P = estado(C), D = C.D, plan = D.plan; if (!plan) return '';
    const tx = vivas(D), ult = tx.reduce((u, t) => (t.mes && t.mes.startsWith(PC.ANIO + '-')) ? Math.max(u, Number(t.mes.slice(5, 7))) : u, 0);
    const hasta = P.hasta == null ? ult : P.hasta, s = planTracking(C, plan, tx, hasta);
    const dif = s.realRegular - s.planRegular, difP = s.proyeccion - s.planAnual, w = M.puedeEscribir();
    const opciones = ['<option value="0">Antes de iniciar</option>'].concat(MES.map((m, i) => '<option value="' + (i + 1) + '"' + ((i + 1) === hasta ? ' selected' : '') + '>' + m + ' ' + PC.ANIO + '</option>')).join('');
    const kpis = '<section class="kpis">' + M.kpi('Presupuesto anual', F.c(s.planAnual), 'proyectos: ' + F.c(s.totalProyectos))
      + M.kpi('Día a día a la fecha', hasta ? F.c(s.realRegular) : '—', hasta ? 'plan ' + F.c(s.planRegular) : 'el año no ha iniciado')
      + M.kpi('Diferencia día a día', hasta ? F.c(Math.abs(dif)) : '—', hasta ? (Math.round(dif) === 0 ? 'igual al plan' : dif > 0 ? 'por encima del plan' : 'por debajo del plan') : '', hasta && dif > 0 ? 'warn' : hasta ? 'good' : '')
      + M.kpi('Proyección de cierre', F.c(s.proyeccion), hasta ? F.c(Math.abs(difP)) + (difP > 0 ? ' sobre' : ' bajo') + ' el presupuesto' : 'según el plan', difP > 0.5 ? 'warn' : 'good') + '</section>';
    let a = 0, r = 0; const acPlan = s.meses.map(m => a += m.total), acReal = s.meses.map((m, i) => i < ult ? (r += m.realRegular + m.realProyectos) : null);
    const graf = M.card('Acumulado ' + PC.ANIO + ': real contra plan', Ch.lines({ labels: MES, aria: 'Gasto acumulado real contra plan', fmt: F.c, fmtFull: F.m,
      series: [{ name: 'Real', color: 'var(--c1)', values: acReal }, { name: 'Plan', color: 'var(--ink-2)', dash: true, values: acPlan }] }));
    const proys = s.proyectos.map(x => {
      const atras = x.vence - x.pagado > 0.5;
      const est = x.pagado > x.total + 0.5 ? ['Excedido', 'bad'] : (x.pagado >= x.total - 0.5 && x.total) ? ['Completo', 'good'] : atras ? ['Vencido sin registrar ' + F.c(x.vence - x.pagado), 'warn'] : ['En plazo', ''];
      const cuando = PC.FRECUENCIAS[x.p.frecuencia] ? x.p.frecuencia + ' desde ' + MES[x.p.mes - 1] : MES[x.p.mes - 1] + ' ' + PC.ANIO;
      const rs = PC.reserva(x.p), ref = Math.max(1, hasta), apartado = (Number(x.p.ahorrado) || 0) + PC.suma(rs.cuotas.slice(0, ref)), sig = hasta < 12 ? rs.cuotas[hasta] : 0;
      const lista = P.abierto === x.p.id ? '<input id="cx-plan-filtro" data-ci="plan-filtro" placeholder="Buscar descripción, categoría o fecha…" value="' + esc(P.filtro) + '" style="margin:8px 0 4px;width:100%;padding:7px 10px;border:1px solid var(--line);border-radius:9px;background:var(--surface)"><div id="cx-plan-lista" style="max-height:230px;overflow:auto">' + listaGastos(C, x) + '</div>' : '';
      const reserveNote = x.p.importado ? '<p class="note">Presupuesto importado · ' + (x.p.recurrente ? 'gasto mensual' : 'pago programado') + '.</p>' : '<p class="note">Según el plan, apartado a ' + MES[ref - 1] + ': ' + F.c(apartado) + (sig > 0.5 ? ' · cuota de ' + MES[hasta] + ': ' + F.c(sig) : '') + '</p>';
      return '<div class="card" style="box-shadow:none"><div class="gh"><h3>' + esc(x.p.nombre) + '</h3><span class="chip ' + est[1] + '">' + est[0] + '</span></div><p class="note">' + esc(cuando) + ' · ' + esc(x.p.categoria) + ' · ' + F.c(x.pagado) + ' de ' + F.c(x.total) + '</p>'
        + M.bar(x.total ? x.pagado / x.total : 0, est[1] === 'bad' ? 'bad' : '') + reserveNote
        + (x.p.importado ? '' : rs.faltantes.map(f => '<p class="note neg">La reserva queda corta ' + F.c(f.monto) + ' en ' + MES[f.mes - 1] + '</p>').join(''))
        + (w ? '<button class="btn sm" data-c="plan-abrir" data-id="' + esc(x.p.id) + '" style="margin-top:6px">' + (P.abierto === x.p.id ? 'Cerrar' : 'Asignar gastos (' + x.tx.length + ')') + '</button>' : '') + lista + '</div>';
    }).join('') || '<p class="note">No hay proyectos en el presupuesto.</p>';
    const cats = hasta ? s.categorias.filter(c => c.plan || c.real).map(c => '<div class="bud"><span>' + esc(c.nombre) + '</span>' + M.bar(c.plan ? c.real / c.plan : (c.real ? 1 : 0), c.real > c.plan + .5 ? 'bad' : '') + '<span class="t">' + F.c(c.real) + ' / ' + F.c(c.plan) + '</span></div>').join('') : '<p class="note">Se llenará cuando se carguen gastos de ' + PC.ANIO + '.</p>';
    return '<div class="stack"><label class="fld" style="max-width:220px">Comparar hasta<select data-cc="plan-hasta">' + opciones + '</select></label></div>' + kpis + graf
      + (s.ingresosAnuales || s.reembolsosAnuales ? '<p class="note">Ingresos de proyectos: ' + F.c(s.ingresosAnuales) + ' · Reembolsos: ' + F.c(s.reembolsosAnuales) + ' · Balance neto de la proyección: ' + F.c(s.proyeccionNeta) + '.</p>' : '')
      + M.card('Proyectos y gastos poco frecuentes <span class="note">pagado ' + F.c(s.pagadoProyectos) + ' de ' + F.c(s.totalProyectos) + '</span>', '<div class="grid two">' + proys + '</div>')
      + M.card('Día a día por categoría <span class="note">acumulado</span>', cats);
  }
  function listaGastos(C, x) {
    const P = C.planUI, F = M.F(), vinc = C.D.plan.vinculos || {}, q = (P.filtro || '').toLowerCase();
    const cand = vivas(C.D).filter(t => (!vinc[t._id] || vinc[t._id] === x.p.id) && (!q || (t.descripcion + ' ' + t.categoria + ' ' + t.fecha).toLowerCase().includes(q)))
      .sort((a, b) => (vinc[b._id] === x.p.id) - (vinc[a._id] === x.p.id) || String(b.fecha).localeCompare(String(a.fecha))).slice(0, 40);
    return cand.map(t => '<div class="chk"><input type="checkbox" id="cx-v-' + esc(t._id) + '" data-cc="plan-vinc" data-tx="' + esc(t._id) + '"' + (vinc[t._id] === x.p.id ? ' checked' : '') + '><label for="cx-v-' + esc(t._id) + '"><span class="t">' + esc(t.descripcion) + '</span><small>' + esc(t.fecha) + ' · ' + F.m(t.monto_usd) + '</small></label></div>').join('') || '<p class="note">Sin coincidencias.</p>';
  }

  // ───────────── Editor ─────────────
  function resumenHtml(C, F) {
    const P = C.planUI, W = P.work, meses = planMonths(C, W), ing = Number(W.ingreso_mensual) || 0;
    const reg = PC.suma(meses.map(m => m.regular)), proy = PC.suma(meses.map(m => m.proyectos));
    const refunds = PC.suma(meses.map(m => m.reembolsables || 0));
    const projectIncome = PC.suma(meses.map(m => m.ingresos || 0)), bal = ing * 12 + projectIncome - reg - proy + refunds;
    const hasIncome = ing > 0 || projectIncome > 0, budgetCount = W.proyectos.length + budgetProjects().filter(p => p.budget).length;
    const kpis = '<section class="kpis">' + M.kpi('Presupuesto anual', F.c(reg + proy), F.c((reg + proy) / 12) + ' promedio al mes' + (refunds ? ' · neto ' + F.c(reg + proy - refunds) : '')) + M.kpi('Día a día', F.c(reg), F.c(reg / 12) + ' al mes')
      + M.kpi('Proyectos', F.c(proy), budgetCount + ' en la lista' + (refunds ? ' · reembolsos ' + F.c(refunds) : '')) + M.kpi('Balance esperado', hasIncome ? F.c(bal) : '—', hasIncome ? 'ingresos familia + proyectos ' + F.c(ing * 12 + projectIncome) : 'indica el ingreso mensual', hasIncome ? (bal >= 0 ? 'good' : 'warn') : '') + '</section>';
    let ac = 0;
    const flujo = meses.map((m, i) => {
      const monthIncome = ing + (m.ingresos || 0), b = monthIncome - m.totalNeto; ac += b; const cl = v => v < 0 ? 'neg' : 'pos';
      return '<tr><td>' + MES[i] + '</td><td class="n">' + F.c(m.regular) + '</td><td class="n">' + (m.proyectos ? F.c(m.proyectos) : '—') + '</td><td class="n">' + (m.reembolsables ? F.c(m.reembolsables) : '—') + '</td><td class="n">' + (m.ingresos ? F.c(m.ingresos) : '—') + '</td><td class="n"><b>' + F.c(m.totalNeto) + '</b></td><td class="n ' + cl(b) + '">' + (hasIncome ? F.c(b) : '—') + '</td><td class="n ' + cl(ac) + '">' + (hasIncome ? F.c(ac) : '—') + '</td></tr>';
    }).join('');
    const graf = Ch.bars({ labels: MES, stacked: true, aria: 'Presupuesto mensual', fmt: F.c, fmtFull: F.m,
      series: [{ name: 'Día a día', color: 'var(--c1)', values: meses.map(m => m.regular) }, { name: 'Proyectos', color: 'var(--c2)', values: meses.map(m => m.proyectos) }],
      line: { name: 'Ingreso', values: meses.map(m => ing + (m.ingresos || 0)), color: 'var(--good)' } });
    return kpis + '<section class="grid two" style="align-items:start">' + M.card('Flujo mensual', '<div class="scroll"><table class="tbl"><thead><tr><th>Mes</th><th class="n">Día a día</th><th class="n">Proyectos</th><th class="n">Reembolsos</th><th class="n">Ingresos proyectos</th><th class="n">Total neto</th><th class="n">Balance</th><th class="n">Acumulado</th></tr></thead><tbody>' + flujo + '</tbody></table></div>')
      + M.card('Gasto e ingresos mensuales planeados', graf) + '</section>';
  }
  function reservasHtml(C, F) {
    const P = C.planUI, W = P.work, ing = Number(W.ingreso_mensual) || 0, plan = planMonths(C, W), total = PC.apartadoMensual(W.proyectos), col = v => v < -0.5 ? 'neg' : 'pos';
    const imported = PC.proyectosDelPlan({ categorias: {}, proyectos: [] }, budgetProjects(), budgetOptions(C)).filter(p => p.importado && p.tipo !== 'income');
    const importedMonths = MES.map((_, i) => PC.suma(imported.map(p => PC.pagosDe(p)[i])));
    const head = '<tr><th>Proyecto</th><th>Apartar desde</th><th>Ya ahorrado</th>' + MES.map(m => '<th class="n">' + m + '</th>').join('') + '</tr>';
    const filas = W.proyectos.map((p, i) => {
      const r = PC.reserva(p), pagos = PC.pagosDe(p), primero = Math.max(0, pagos.findIndex(v => v > 0));
      const est = r.faltantes.length ? '<span class="neg">Faltan ' + r.faltantes.map(f => F.c(f.monto) + ' en ' + MES[f.mes - 1]).join(', ') + '</span>' : '<span class="pos">✓ Cubierto</span>';
      const cel = MES.map((_, m) => '<td>' + (r.activo[m] ? '<input type="number" min="0" step="any" class="cx-in cx-num' + (r.manual[m] ? ' cx-manual' : '') + '" data-cc="plan-res" data-p="' + i + '" data-m="' + (m + 1) + '" value="' + inp(F, r.cuotas[m]) + '" aria-label="' + esc(p.nombre) + ' ' + MES[m] + '">' : '<span class="note">—</span>') + '</td>').join('');
      const desde = MES.slice(0, primero + 1).map((n, k) => '<option value="' + (k + 1) + '"' + ((k + 1) === (Number(p.desde) || 1) ? ' selected' : '') + '>' + n + '</option>').join('');
      const manual = Object.keys(p.cuotas || {}).length ? '<br><button class="btn sm" data-c="plan-parejo" data-i="' + i + '">Repartir parejo</button>' : '';
      return '<tr><td style="min-width:150px">' + esc(p.nombre) + '<br>' + est + manual + '</td><td><select class="cx-in" data-cc="plan-res" data-p="' + i + '" data-f="desde">' + desde + '</select></td><td><input type="number" min="0" step="any" class="cx-in cx-num" data-cc="plan-res" data-p="' + i + '" data-f="ahorrado" value="' + inp(F, p.ahorrado || 0) + '"></td>' + cel + '</tr>';
    }).join('');
    const res = (n, v, cls) => '<tr><td><b>' + n + '</b></td><td></td><td></td>' + v.map(x => '<td class="n ' + (cls ? cls(x) : '') + '">' + (x == null ? '—' : F.m(x)) + '</td>').join('') + '</tr>';
    const incomeAt = i => ing + (plan[i].ingresos || 0), hasIncome = ing > 0 || plan.some(m => (m.ingresos || 0) > 0);
    const disp = plan.map((m, i) => incomeAt(i) ? incomeAt(i) - m.regular : null), libre = plan.map((m, i) => hasIncome ? disp[i] - total[i] - importedMonths[i] : null); let a = 0; const acum = libre.map(v => v == null ? null : (a += v));
    const malos = libre.map((v, i) => v != null && v < -0.5 ? MES[i] + ' (' + F.c(-v) + ')' : null).filter(Boolean);
    const hasRows = !!filas || imported.length > 0;
    const aviso = !hasRows ? '' : !hasIncome ? '<span class="note">Indica el ingreso mensual esperado para comparar.</span>' : malos.length ? '<span class="neg">El ingreso no alcanza en: ' + malos.join(', ') + '. Baja esas cuotas, empieza antes o ajusta el proyecto.</span>' : '<span class="pos">Las reservas y los gastos importados caben en el ingreso esperado todos los meses.</span>';
    const note = imported.length ? '<p class="note">Los proyectos importados se descuentan como gastos de cada mes; sus montos no se editan desde esta tabla.</p>' : '';
    return M.card('Reservas: cuánto apartar cada mes', '<p class="note" style="margin-bottom:8px">Reparte el costo de cada proyecto en cuotas mensuales hasta su fecha de pago. Puedes escribir la cuota de un mes; el resto se reparte solo.</p>' + note
      + (hasRows ? '<div class="scroll"><table class="tbl"><thead>' + head + '</thead><tbody>' + filas + res('Reservas editables', total, () => 'pos') + res('Gastos importados', importedMonths) + res('Ingreso', plan.map((m, i) => incomeAt(i) || null)) + res('Gasto día a día', plan.map(m => m.regular))
        + res('Libre tras apartar', libre, v => v == null ? '' : col(v)) + res('Libre acumulado', acum, v => v == null ? '' : col(v)) + '</tbody></table></div><p style="margin-top:8px">' + aviso + '</p>' : '<p class="note">Agrega un proyecto para calcular su reserva.</p>'));
  }
  // Proyectos importados y gastos manuales del plan, como partidas del año.
  function partidas(C) {
    return PC.proyectosDelPlan({ categorias: {}, proyectos: C.planUI.work.proyectos }, budgetProjects(), budgetOptions(C));
  }
  const cuadro = C => PC.cuadroCategorias(C.planUI.work.categorias, C.planUI.hist, partidas(C), Core.listaCategorias(C.D));
  const signo = (F, v) => Math.round(F.cv(v)) === 0 ? '—' : (v > 0 ? '+' : '') + F.m(v);
  function categoriasHtml(C, F) {
    const P = C.planUI, t = cuadro(C);
    const filas = t.filas.map(f => '<tr data-cat="' + esc(f.categoria) + '"><td>' + esc(f.categoria)
      + (f.proyectos ? '<br><button class="btn sm" data-c="plan-solo-proy" data-k="' + esc(f.categoria) + '"' + (f.diario ? '' : ' hidden') + '>Usar solo proyectos</button>' : '') + '</td>'
      + '<td class="n note">' + (P.hist && P.hist[f.categoria] != null ? F.m(f.historico) : '—') + '</td>'
      + '<td class="n"><input type="number" min="0" step="any" class="cx-in cx-num" data-cc="plan-cat" data-k="' + esc(f.categoria) + '" value="' + inp(F, f.diario) + '" aria-label="Día a día ' + esc(f.categoria) + '"></td>'
      + '<td class="n">' + (f.proyectos ? F.m(f.proyectos) : '—') + '</td><td class="n" data-total><b>' + F.m(f.total) + '</b></td><td class="n" data-cambio>' + signo(F, f.cambio) + '</td></tr>').join('');
    const pie = '<tr><td><b>Total</b></td><td class="n">' + F.m(t.total.historico) + '</td><td class="n" data-sum="diario">' + F.m(t.total.diario) + '</td><td class="n">' + F.m(t.total.proyectos) + '</td><td class="n" data-sum="total"><b>' + F.m(t.total.total) + '</b></td><td class="n" data-sum="cambio">' + signo(F, t.total.cambio) + '</td></tr>';
    return '<p class="note">Cifras por mes. En <b>Día a día</b> escribe solo lo que no está en un proyecto; la columna <b>Proyectos</b> es el promedio mensual del año y ya se suma al total.</p>'
      + '<div class="scroll"><table class="tbl"><thead><tr><th>Categoría</th><th class="n">Promedio histórico</th><th class="n">Día a día (' + F.sym + ')</th><th class="n">Proyectos</th><th class="n">Total ' + PC.ANIO + '</th><th class="n">Cambio</th></tr></thead><tbody>' + filas + pie + '</tbody></table></div>';
  }
  function actualizarCuadro() {
    const C = M.C, F = M.F(), box = document.getElementById('cx-plan-cats'); if (!box) return;
    const t = cuadro(C), poner = (el, html) => { if (el) el.innerHTML = html; };
    box.querySelectorAll('tr[data-cat]').forEach(tr => {
      const f = t.filas.find(x => x.categoria === tr.dataset.cat); if (!f) return;
      const b = tr.querySelector('[data-c="plan-solo-proy"]'); if (b) b.hidden = !f.diario;
      poner(tr.querySelector('[data-total]'), '<b>' + F.m(f.total) + '</b>'); poner(tr.querySelector('[data-cambio]'), signo(F, f.cambio));
    });
    poner(box.querySelector('[data-sum="diario"]'), F.m(t.total.diario)); poner(box.querySelector('[data-sum="total"]'), '<b>' + F.m(t.total.total) + '</b>'); poner(box.querySelector('[data-sum="cambio"]'), signo(F, t.total.cambio));
  }
  function datosAcuerdo(C) {
    const P = C.planUI, W = P.work;
    return { anio: PC.ANIO, fecha: new Date().toLocaleDateString('es-CR', { day: 'numeric', month: 'long', year: 'numeric' }), borrador: P.dirty || P.nuevo,
      ingreso: Number(W.ingreso_mensual) || 0, base: P.baseInfo || '', acuerdos: W.acuerdos || '', tasas: C.D.ajustes,
      cuadro: cuadro(C), meses: planMonths(C, W), partidas: partidas(C) };
  }
  function proyectosHtml(C, F) {
    const P = C.planUI, W = P.work, cats = Core.listaCategorias(C.D);
    const imported = PC.proyectosDelPlan({ categorias: {}, proyectos: [] }, budgetProjects(), budgetOptions(C)).filter(p => p.importado);
    const importedProjectIds = new Set(imported.map(p => p.proyectoId));
    const manualFilas = W.proyectos.map((p, i) => ({ p, i })).filter(({ p }) => !importedProjectIds.has(p.proyectoId)).map(({ p, i }) => '<tr data-i="' + i + '"><td><input class="cx-in" data-cc="plan-proy" data-i="' + i + '" data-f="nombre" value="' + esc(p.nombre) + '" maxlength="60" aria-label="Nombre"></td>'
      + '<td><select class="cx-in" data-cc="plan-proy" data-i="' + i + '" data-f="categoria">' + [...new Set([...cats, p.categoria])].map(c => '<option' + (c === p.categoria ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></td>'
      + '<td><select class="cx-in" data-cc="plan-proy" data-i="' + i + '" data-f="frecuencia">' + Object.keys(PC.FRECUENCIAS).map(f => '<option' + (f === p.frecuencia ? ' selected' : '') + '>' + f + '</option>').join('') + '</select></td>'
      + '<td><select class="cx-in" data-cc="plan-proy" data-i="' + i + '" data-f="mes">' + MES.map((m, k) => '<option value="' + (k + 1) + '"' + ((k + 1) === Number(p.mes) ? ' selected' : '') + '>' + m + '</option>').join('') + '</select></td>'
      + '<td><input type="number" min="0" step="any" class="cx-in cx-num" data-cc="plan-proy" data-i="' + i + '" data-f="monto" value="' + inp(F, p.monto || 0) + '" aria-label="Monto"></td>'
      + '<td class="n" data-tot>' + F.m(PC.totalProyecto(p)) + '</td><td><button class="btn sm" data-c="plan-borrar" data-i="' + i + '" aria-label="Quitar">✕</button></td></tr>').join('');
    const importedFilas = imported.map(p => {
      const months = Array.isArray(p.mesesPago) && p.mesesPago.length ? p.mesesPago : [Number(p.mes) || 1];
      const monthLabel = months.length === 12 ? 'Todos los meses' : months.map(month => MES[month - 1]).join(', ');
      const kindLabel = p.tipo === 'income' ? 'Ingreso importado' : 'Gasto importado';
      return '<tr data-imported-project="' + esc(p.proyectoId) + '"><td>' + esc(p.nombre) + '<br><span class="note">' + kindLabel + ' · solo lectura</span></td>'
        + '<td>' + esc(p.categoria) + '</td><td>' + esc(p.frecuencia) + '</td><td>' + esc(monthLabel) + '</td>'
        + '<td class="n">' + F.m(p.monto) + '</td><td class="n">' + F.m(PC.totalProyecto(p)) + '</td>'
        + '<td><a class="btn sm" href="#proyectos">Gestionar</a></td></tr>';
    }).join('');
    const blocks = (importedFilas ? '<tr><td colspan="7"><b>Presupuestos importados</b></td></tr>' + importedFilas : '')
      + (manualFilas ? (importedFilas ? '<tr><td colspan="7"><b>Gastos manuales del plan</b></td></tr>' : '') + manualFilas : '');
    const note = importedFilas ? '<p class="note">Estas partidas se calculan desde el presupuesto guardado en Proyectos. Edita o reimporta el JSON allí; no dupliques los montos aquí.</p>' : '';
    const doubled = [...new Set(imported.filter(p => p.tipo !== 'income' && Number(W.categorias[p.categoria]) > 0).map(p => p.categoria))];
    const warning = doubled.length ? '<p class="note neg">Revisa un posible doble conteo: ' + doubled.map(c => esc(c) + ' (' + F.m(W.categorias[c]) + ' al mes)').join(', ') + ' está en proyectos importados y también en «Gastos de todos los meses».</p>' : '';
    return note + warning + '<div class="scroll"><table class="tbl"><thead><tr><th>Nombre</th><th>Categoría</th><th>Frecuencia</th><th>Mes</th><th class="n">Monto (' + F.sym + ')</th><th class="n">Total año</th><th></th></tr></thead><tbody>'
      + (blocks || '<tr><td colspan="7" class="note">Sin proyectos. Agrega seguros, matrícula, vacaciones y otros gastos que no son de todos los meses.</td></tr>') + '</tbody></table></div><div class="stack" style="margin-top:10px"><button class="btn" data-c="plan-agregar">+ Agregar proyecto manual</button></div>';
  }
  function editor(C, F) {
    const P = estado(C), W = P.work, aviso = P.nuevo ? '<p class="demo">Borrador calculado con tu historial. Revísalo y presiona «Guardar presupuesto».</p>' : '';
    const ctl = '<div class="txform"><label class="fld">Base histórica<select data-cc="plan-metodo">' + [['ult12', 'Últimos 12 meses'], ['ult6', 'Últimos 6 meses'], ['anio', 'Año ' + (PC.ANIO - 1)], ['mediana', 'Mediana mensual']].map(o => '<option value="' + o[0] + '"' + (o[0] === W.metodo ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>'
      + '<label class="fld">Ajuste (%)<input type="number" step="1" data-cc="plan-ajuste" value="' + (Number(W.ajuste_pct) || 0) + '"></label>'
      + '<label class="fld">Ingreso mensual esperado (' + F.sym + ')<input type="number" min="0" step="any" data-cc="plan-ingreso" value="' + inp(F, W.ingreso_mensual || 0) + '"></label>'
      + '<button class="btn" data-c="plan-recalcular">Recalcular desde el historial</button></div><p class="note" style="margin-top:6px">' + esc(P.baseInfo || '') + '</p>';
    const acc = '<div class="stack" style="margin-top:12px"><button class="btn primary" data-c="plan-guardar">Guardar presupuesto</button><button class="btn" data-c="plan-exportar">Exportar JSON</button><button class="btn" data-c="plan-importar-elegir">Importar proyectos</button><input id="cx-plan-imp" type="file" accept="application/json,.json" data-cc="plan-importar" multiple hidden><span class="note" id="cx-plan-msg">' + (P.dirty ? 'Hay cambios sin guardar.' : '') + '</span></div>';
    const hist = '<div class="txform" style="margin-top:12px"><label class="fld">Estimar un proyecto desde el historial<select id="cx-hist-cat">' + Core.listaCategorias(C.D).map(c => '<option>' + esc(c) + '</option>').join('') + '</select></label>'
      + '<label class="fld">Solo si la descripción contiene (opcional)<input id="cx-hist-txt" maxlength="40" placeholder="Ej.: colegio"></label><button class="btn" data-c="plan-historial">Crear estimado</button></div><p class="note">Usa la base histórica y el ajuste de arriba. Puedes revisarlo o descargarlo antes de guardar.</p>';
    return aviso + M.card('Cómo se calcula', ctl + acc + hist) + M.card('Proyectos y gastos poco frecuentes', '<div id="cx-plan-proys">' + proyectosHtml(C, F) + '</div>') + M.card('Gastos de todos los meses', '<div id="cx-plan-cats">' + categoriasHtml(C, F) + '</div>')
      + '<div id="cx-plan-sum">' + resumenHtml(C, F) + '</div><div id="cx-plan-res">' + reservasHtml(C, F) + '</div>'
      + M.card('Acuerdo familiar ' + PC.ANIO, '<label class="fld">Acuerdos y compromisos<textarea data-cc="plan-acuerdos" rows="5" maxlength="4000" placeholder="Ej.: quién asume cada proyecto, topes y fecha de revisión.">' + esc(W.acuerdos || '') + '</textarea></label>'
        + '<div class="stack" style="margin-top:10px"><button class="btn primary" data-c="plan-informe">Imprimir o guardar PDF</button><button class="btn" data-c="plan-informe-html">Descargar informe</button><button class="btn" data-c="plan-guardar">Guardar presupuesto</button></div>');
  }
  function repintar(res) {
    actualizarCuadro();
    const C = M.C, F = M.F(), a = document.getElementById('cx-plan-sum'); if (a) a.innerHTML = resumenHtml(C, F);
    if (res !== false) { const b = document.getElementById('cx-plan-res'); if (b) b.innerHTML = reservasHtml(C, F); }
  }
  function cambio() { const P = M.C.planUI; P.dirty = true; M.msg('cx-plan-msg', 'Hay cambios sin guardar.'); }
  function refocus(el) {
    if (!el) return; const d = el.dataset; let s = '[data-cc="plan-res"][data-p="' + d.p + '"]' + (d.m ? '[data-m="' + d.m + '"]' : '[data-f="' + d.f + '"]');
    const n = document.querySelector(s); if (n) { n.focus(); if (n.select) n.select(); }
  }

  function render(C) {
    const F = M.F();
    if (!C.D.tx.some(t => !t.borrado) && !M.puedeEscribir()) return M.vacio();
    const w = M.puedeEscribir();
    if (!w && !C.D.plan) return '<div class="card"><h2>Presupuesto ' + PC.ANIO + '</h2><p class="sub">Todavía no hay un presupuesto guardado. Un administrador de la familia puede crearlo.</p></div>';
    return (C.D.plan ? seguimiento(C, F) : '') + (w ? '<section class="sec"><h2>' + (C.D.plan ? 'Editar el presupuesto' : 'Crear el presupuesto ' + PC.ANIO) + '</h2></section>' + editor(C, F) : '');
  }

  // ── Eventos del editor ──
  M.changes['plan-cat'] = t => { const P = M.C.planUI; P.work.categorias[t.dataset.k] = M.F().desdeMoneda(num(t.value)); cambio(); repintar(false); };
  M.changes['plan-proy'] = t => {
    const P = M.C.planUI, p = P.work.proyectos[+t.dataset.i], f = t.dataset.f, F = M.F();
    p[f] = f === 'monto' ? F.desdeMoneda(num(t.value)) : f === 'mes' ? Number(t.value) : t.value;
    const pagos = PC.pagosDe(p), primero = pagos.findIndex(v => v > 0); if (primero >= 0 && (Number(p.desde) || 1) > primero + 1) p.desde = primero + 1;
    const tr = t.closest('tr'), tot = tr && tr.querySelector('[data-tot]'); if (tot) tot.textContent = F.m(PC.totalProyecto(p));
    cambio(); repintar();
  };
  M.changes['plan-res'] = t => {
    const P = M.C.planUI, d = t.dataset, p = P.work.proyectos[+d.p], F = M.F();
    if (d.m) { p.cuotas = p.cuotas || {}; if (t.value === '') delete p.cuotas[d.m]; else p.cuotas[d.m] = F.desdeMoneda(num(t.value)); }
    else p[d.f] = d.f === 'ahorrado' ? F.desdeMoneda(num(t.value)) : Number(t.value);
    cambio(); repintar(true); refocus(t);
  };
  M.actions['plan-parejo'] = b => { M.C.planUI.work.proyectos[+b.dataset.i].cuotas = {}; cambio(); repintar(); };
  M.actions['plan-solo-proy'] = b => { M.C.planUI.work.categorias[b.dataset.k] = 0; cambio(); document.getElementById('cx-plan-cats').innerHTML = categoriasHtml(M.C, M.F()); repintar(); };
  M.changes['plan-acuerdos'] = t => { M.C.planUI.work.acuerdos = t.value.slice(0, 4000); cambio(); };
  M.actions['plan-informe'] = () => root.FaminanzasAcuerdo.imprimir(datosAcuerdo(M.C), M.F());
  M.actions['plan-informe-html'] = () => root.FaminanzasAcuerdo.descargar(datosAcuerdo(M.C), M.F());
  M.actions['plan-borrar'] = b => {
    const P = M.C.planUI, p = P.work.proyectos[+b.dataset.i]; if (!confirm('¿Quitar «' + p.nombre + '»?')) return;
    P.work.proyectos.splice(+b.dataset.i, 1); cambio(); const F = M.F(); document.getElementById('cx-plan-proys').innerHTML = proyectosHtml(M.C, F); repintar();
  };
  M.actions['plan-agregar'] = () => {
    const P = M.C.planUI; P.work.proyectos.push({ id: nuevoId(), nombre: 'Nuevo gasto', categoria: M.C.D.ajustes.otros_nombre, frecuencia: 'unica', mes: 1, monto: 0 });
    cambio(); document.getElementById('cx-plan-proys').innerHTML = proyectosHtml(M.C, M.F()); repintar();
  };
  M.changes['plan-metodo'] = t => { const P = M.C.planUI; P.work.metodo = t.value; calcularBase(P, M.C.D, false); cambio(); M.redraw(); };
  M.changes['plan-ajuste'] = t => { M.C.planUI.work.ajuste_pct = Number(t.value) || 0; cambio(); };
  M.changes['plan-ingreso'] = t => { M.C.planUI.work.ingreso_mensual = M.F().desdeMoneda(num(t.value)); cambio(); repintar(); };
  M.actions['plan-recalcular'] = () => {
    if (!confirm('Esto reemplaza los montos por categoría con el historial más el ajuste. ¿Continuar?')) return;
    const P = M.C.planUI; calcularBase(P, M.C.D, true); cambio(); M.redraw();
  };
  M.actions['plan-exportar'] = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(M.C.planUI.work, null, 2)], { type: 'application/json' })); a.download = 'presupuesto-' + PC.ANIO + '.json'; a.click(); URL.revokeObjectURL(a.href);
  };
  M.actions['plan-importar-elegir'] = () => { const i = document.getElementById('cx-plan-imp'); if (i) i.click(); };
  M.changes['plan-importar'] = async t => {
    const files = Array.from(t.files || []); t.value = ''; if (!files.length) return; const P = M.C.planUI;
    try {
      const presupuestos = []; let manuales = 0;
      for (const f of files) {
        let data;
        try { data = JSON.parse(await f.text()); } catch (e) { throw new Error(f.name + ' no es un JSON válido'); }
        const lista = data && data.proyectos;
        // Lista {"proyectos": [...]} → gastos manuales del plan. Cualquier otro → presupuesto de proyecto (se guarda en Proyectos).
        if (!Array.isArray(lista)) { presupuestos.push(f); continue; }
        manuales++;
        for (const x of lista) {
          const p = { id: String(x.id || nuevoId()), nombre: String(x.nombre || 'Sin nombre'), categoria: String(x.categoria || 'Otros'), frecuencia: x.frecuencia in PC.FRECUENCIAS ? x.frecuencia : 'unica',
            mes: Math.min(12, Math.max(1, Number(x.mes) || 1)), monto: Math.max(0, Number(x.monto) || 0), desde: Math.min(12, Math.max(1, Number(x.desde) || 1)), ahorrado: Math.max(0, Number(x.ahorrado) || 0),
            cuotas: Object.fromEntries(Object.entries(x.cuotas || {}).filter(([m, v]) => m >= 1 && m <= 12 && v >= 0).map(([m, v]) => [m, Number(v)])) };
          const k = P.work.proyectos.findIndex(q => q.id === p.id); if (k >= 0) P.work.proyectos[k] = p; else P.work.proyectos.push(p);
        }
      }
      if (manuales) { cambio(); M.redraw(); }
      if (presupuestos.length) await root.FaminanzasProjectBudgetUI.readFiles(presupuestos);
    } catch (e) { M.msg('cx-plan-msg', 'No se pudo importar: ' + e.message, 'err'); }
  };
  M.actions['plan-historial'] = () => {
    const C = M.C, W = C.planUI.work;
    try {
      const source = root.FaminanzasProjectBudget.fromHistory(vivas(C.D), { categoria: document.getElementById('cx-hist-cat').value, texto: document.getElementById('cx-hist-txt').value,
        meses: PC.mesesBase(vivas(C.D), W.metodo), ajustePct: W.ajuste_pct, anio: PC.ANIO, tasaUsdCrc: C.D.ajustes.tasa_usd_crc });
      root.FaminanzasProjectBudgetUI.openSources([{ source, fileName: 'Estimado desde el historial' }]);
    } catch (e) { M.msg('cx-plan-msg', e.message, 'err'); }
  };
  M.actions['plan-guardar'] = async () => {
    const C = M.C, P = C.planUI, W = P.work, campos = ['anio', 'metodo', 'ajuste_pct', 'categorias', 'participacion', 'proyectos', 'ingreso_mensual', 'acuerdos', 'actualizado'];
    W.anio = PC.ANIO; W.acuerdos = W.acuerdos || ''; W.actualizado = new Date().toISOString();
    const data = clon(Object.fromEntries(campos.map(k => [k, W[k]])));       // "vinculos" no se toca: lo administra el seguimiento
    try { await C.repo.guardarPlan(data, campos); C.D.plan = Object.assign({}, C.D.plan || {}, data); P.dirty = false; P.nuevo = false; M.redraw(); M.toast('Presupuesto guardado.'); }
    catch (e) { M.msg('cx-plan-msg', 'Error al guardar: ' + e.message, 'err'); }
  };

  // ── Eventos del seguimiento ──
  M.changes['plan-hasta'] = t => { M.C.planUI = estado(M.C); M.C.planUI.hasta = Number(t.value); M.redraw(); };
  M.actions['plan-abrir'] = b => { const P = estado(M.C); P.abierto = P.abierto === b.dataset.id ? null : b.dataset.id; P.filtro = ''; M.redraw(); };
  M.inputs['plan-filtro'] = t => {
    const C = M.C, P = C.planUI; P.filtro = t.value; const x = planTracking(C, C.D.plan, vivas(C.D), 0).proyectos.find(y => y.p.id === P.abierto), l = document.getElementById('cx-plan-lista'); if (x && l) l.innerHTML = listaGastos(C, x);
  };
  M.changes['plan-vinc'] = async t => {
    const C = M.C, P = C.planUI, id = t.dataset.tx, marcado = t.checked;
    try { await C.repo.vincular(id, marcado ? P.abierto : null); C.D.plan.vinculos = C.D.plan.vinculos || {}; if (marcado) C.D.plan.vinculos[id] = P.abierto; else delete C.D.plan.vinculos[id]; }
    catch (e) { M.toast('No se pudo guardar: ' + e.message); }
    M.redraw();
  };
  window.addEventListener('beforeunload', e => { if (M.C.planUI && M.C.planUI.dirty) e.preventDefault(); });

  M.registrar({ id: 'plan', label: 'Presupuesto ' + PC.ANIO, render });
})(typeof self !== 'undefined' ? self : this);
