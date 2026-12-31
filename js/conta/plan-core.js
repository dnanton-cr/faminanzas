// plan-core.js — Cálculos del presupuesto anual (sin DOM ni Firebase).
// Lo usan presupuesto.html y plan-panel.js. El plan vive en Firestore: config/plan2027.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.PlanCore = factory(root);
}(typeof self !== 'undefined' ? self : globalThis, function (root) {
  const ANIO = 2027;
  const DOC_ID = 'plan' + ANIO;
  const MESES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Set','Oct','Nov','Dic'];
  const FRECUENCIAS = { unica: 0, mensual: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };
  const mesKey = i => ANIO + '-' + String(i + 1).padStart(2, '0');
  const suma = a => a.reduce((s, x) => s + (Number(x) || 0), 0);
  const proyectosDelPlan = (plan, projects, options) => {
    const opts = options || {};
    const api = opts.budgetApi || (root && root.FaminanzasProjectBudget);
    const generated = api && Array.isArray(projects) ? api.entriesForProjects(projects, ANIO, opts) : [];
    const ids = new Set(generated.map(entry => entry.id));
    const projectIds = new Set(generated.map(entry => entry.proyectoId));
    const existing = (plan && Array.isArray(plan.proyectos) ? plan.proyectos : []).filter(entry =>
      entry && !ids.has(entry.id) && !(entry.proyectoId && projectIds.has(entry.proyectoId))
    );
    return existing.concat(generated);
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  const money = n => (n < -0.5 ? '−$' : '$') + Math.abs(Math.round(n || 0)).toLocaleString('en-US');

  // 12 montos: cuánto se paga de este proyecto en cada mes del año.
  function pagosDe(p) {
    const out = Array(12).fill(0);
    if (Number(p.anio) && Number(p.anio) !== ANIO) return out;
    const monto = Number(p.monto) || 0;
    const meses = Array.isArray(p.mesesPago) ? p.mesesPago.map(value => Number(value)).filter(value => value >= 1 && value <= 12) : [];
    if (meses.length) {
      meses.forEach(value => { out[value - 1] += monto; });
      return out;
    }
    const ini = Math.min(12, Math.max(1, Number(p.mes) || 1)) - 1;
    const paso = FRECUENCIAS[p.frecuencia] || 0;
    if (!paso) out[ini] = monto;
    else for (let i = ini; i < 12; i += paso) out[i] += monto;
    return out;
  }
  const totalProyecto = p => suma(pagosDe(p));

  // Reserva de un proyecto: cuánto apartar cada mes para llegar a cada desembolso.
  // p.desde = mes en que se empieza a apartar; p.ahorrado = lo que ya se tiene;
  // p.cuotas = { mes: monto } fijados a mano. Los meses libres se reparten lo que falta.
  function reserva(p) {
    if (p.tipo === 'income' || (p.importado && p.recurrente)) return { cuotas: Array(12).fill(0), activo: Array(12).fill(false), manual: Array(12).fill(false), faltantes: [] };
    const pagos = pagosDe(p), fijas = p.cuotas || {};
    const cuotas = Array(12).fill(0), activo = Array(12).fill(false), manual = Array(12).fill(false), faltantes = [];
    let ini = Math.min(12, Math.max(1, Number(p.desde) || 1)) - 1;
    let saldo = Math.max(0, Number(p.ahorrado) || 0);
    for (let d = 0; d < 12; d++) {
      if (!pagos[d]) continue;
      const libres = [];
      let fijo = 0;
      for (let i = ini; i <= d; i++) {
        activo[i] = true;
        if (fijas[i + 1] != null) { manual[i] = true; cuotas[i] = Math.max(0, Number(fijas[i + 1]) || 0); fijo += cuotas[i]; }
        else libres.push(i);
      }
      const parte = libres.length ? Math.max(0, pagos[d] - saldo - fijo) / libres.length : 0;
      for (const i of libres) cuotas[i] = parte;
      saldo += fijo + parte * libres.length - pagos[d];
      if (saldo < -0.5) faltantes.push({ mes: d + 1, monto: -saldo });
      saldo = Math.max(0, saldo);
      ini = Math.max(ini, d + 1);
    }
    return { cuotas, activo, manual, faltantes };
  }

  // Total a apartar cada mes entre todos los proyectos.
  function apartadoMensual(proyectos) {
    const out = Array(12).fill(0);
    for (const p of proyectos || []) reserva(p).cuotas.forEach((v, i) => { out[i] += v; });
    return out;
  }

  function planMensual(plan, projects, options) {
    const cats = (plan && plan.categorias) || {};
    const regular = suma(Object.values(cats));
    const pagos = proyectosDelPlan(plan, projects, options).map(p => ({ p, m: pagosDe(p) }));
    return MESES.map((_, i) => {
      const porCategoria = Object.assign({}, cats);
      let proy = 0, ingresos = 0, reembolsables = 0;
      for (const { p, m } of pagos) {
        if (!m[i]) continue;
        if (p.tipo === 'income') ingresos += m[i];
        else {
          proy += m[i];
          if (p.reembolsable) reembolsables += m[i];
          porCategoria[p.categoria] = (porCategoria[p.categoria] || 0) + m[i];
        }
      }
      const total = regular + proy;
      return { mes: mesKey(i), regular, proyectos: proy, ingresos, reembolsables, total, totalNeto: total - reembolsables, balance: ingresos - total + reembolsables, porCategoria };
    });
  }

  // Cuadro por categoría, en USD por mes: histórico, día a día planeado y promedio de los proyectos.
  function cuadroCategorias(categorias, historico, partidas, nombres) {
    const proy = {};
    for (const p of partidas || []) if (p.tipo !== 'income') { const c = p.categoria || 'Otros'; proy[c] = (proy[c] || 0) + totalProyecto(p) / 12; }
    const todas = [...new Set([...(nombres || []), ...Object.keys(categorias || {}), ...Object.keys(historico || {}), ...Object.keys(proy)])].filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));
    const filas = todas.map(c => {
      const h = Number((historico || {})[c]) || 0, diario = Number((categorias || {})[c]) || 0, proyectos = proy[c] || 0;
      return { categoria: c, historico: h, diario, proyectos, total: diario + proyectos, cambio: diario + proyectos - h };
    });
    const total = {};
    for (const k of ['historico', 'diario', 'proyectos', 'total', 'cambio']) total[k] = suma(filas.map(f => f[k]));
    return { filas, total };
  }

  // Meses completos (anteriores al actual) con gastos, según el método.
  function mesesBase(tx, metodo, hoy) {
    const actual = (hoy || new Date()).toISOString().slice(0, 7);
    const todos = [...new Set(tx.map(t => t.mes).filter(m => m && m < actual && m < ANIO + '-01'))].sort();
    if (metodo === 'anio') return todos.filter(m => m.startsWith(String(ANIO - 1)));
    return todos.slice(metodo === 'ult6' ? -6 : -12);
  }

  // Gasto mensual típico por categoría. metodo: ult12 | ult6 | anio | mediana
  function baseHistorica(tx, metodo, hoy) {
    const meses = mesesBase(tx, metodo, hoy);
    const acc = {};
    for (const t of tx) {
      const i = meses.indexOf(t.mes);
      if (i < 0) continue;
      const c = t.categoria || 'Otros';
      (acc[c] = acc[c] || Array(meses.length).fill(0))[i] += t.monto_usd || 0;
    }
    const categorias = {};
    for (const [c, v] of Object.entries(acc)) {
      let val;
      if (metodo === 'mediana') {
        const s = [...v].sort((a, b) => a - b), h = s.length >> 1;
        val = s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
      } else val = suma(v) / meses.length;
      categorias[c] = Math.max(0, Math.round(val));
    }
    return { meses, categorias };
  }

  // Participación de cada persona en el gasto base (para repartir el presupuesto).
  function participacion(tx, meses) {
    const acc = {};
    for (const t of tx) if (meses.includes(t.mes) && t.persona) acc[t.persona] = (acc[t.persona] || 0) + (t.monto_usd || 0);
    const tot = suma(Object.values(acc));
    for (const k in acc) acc[k] = tot ? Math.max(0, acc[k] / tot) : 0;
    return acc;
  }

  // Formato que ya entiende el dashboard para un mes de 2027.
  function presupuestoDelMes(plan, mes, projects, options) {
    if (!plan || !mes || !mes.startsWith(ANIO + '-')) return null;
    const m = planMensual(plan, projects, options)[Number(mes.slice(5, 7)) - 1];
    if (!m) return null;
    const por_persona = {};
    for (const [k, v] of Object.entries(plan.participacion || {})) por_persona[k] = Math.round(m.total * v);
    return { mes, total: Math.round(m.total), total_neto: Math.round(m.totalNeto), por_categoria: m.porCategoria, por_persona, ingresos_proyectos: m.ingresos, reembolsables: Math.round(m.reembolsables), balance_proyectado: Math.round(m.balance) };
  }

  // Avance real contra el plan, hasta el mes `hasta` (1-12; 0 = año sin iniciar).
  function seguimiento(plan, tx, hasta, budgetProjects, options) {
    const vinc = plan.vinculos || {};
    const allProjects = proyectosDelPlan(plan, budgetProjects, options);
    const expenseProjects = allProjects.filter(p => p.tipo !== 'income');
    const ids = new Set(expenseProjects.map(p => p.id));
    const esProy = t => ids.has(vinc[t._id]);
    const meses = planMensual(plan, budgetProjects, options).map(m => Object.assign(m, { realRegular: 0, realProyectos: 0 }));
    const catReal = {};
    for (const t of tx) {
      if (!t.mes || !t.mes.startsWith(ANIO + '-')) continue;
      const i = Number(t.mes.slice(5, 7)) - 1;
      if (!meses[i]) continue;
      if (esProy(t)) meses[i].realProyectos += t.monto_usd || 0;
      else {
        meses[i].realRegular += t.monto_usd || 0;
        if (i < hasta) catReal[t.categoria || 'Otros'] = (catReal[t.categoria || 'Otros'] || 0) + (t.monto_usd || 0);
      }
    }
    const proyectos = expenseProjects.map(p => {
      const pagos = pagosDe(p);
      const suyos = tx.filter(t => vinc[t._id] === p.id);
      return { p, total: suma(pagos), vence: suma(pagos.slice(0, hasta)), pagado: suma(suyos.map(t => t.monto_usd)), tx: suyos };
    });
    const hastaM = meses.slice(0, hasta);
    const planRegular = suma(hastaM.map(m => m.regular));
    const realRegular = suma(hastaM.map(m => m.realRegular));
    const planAnual = suma(meses.map(m => m.total));
    const regularAnual = suma(meses.map(m => m.regular));
    const proyeccion = (hasta ? realRegular / hasta * 12 : regularAnual)
      + suma(proyectos.map(x => Math.max(x.total, x.pagado)));
    const ingresosAnuales = suma(meses.map(m => m.ingresos || 0));
    const reembolsosAnuales = suma(meses.map(m => m.reembolsables || 0));
    const categorias = [...new Set([...Object.keys((plan && plan.categorias) || {}), ...Object.keys(catReal)])]
      .map(c => ({ nombre: c, plan: (Number(((plan && plan.categorias) || {})[c]) || 0) * hasta, real: catReal[c] || 0 }))
      .sort((a, b) => (b.real - b.plan) - (a.real - a.plan) || b.plan - a.plan);
    return { meses, proyectos, categorias, planRegular, realRegular, planAnual, proyeccion,
      ingresosAnuales, reembolsosAnuales, costoNetoAnual: planAnual - reembolsosAnuales,
      proyeccionNeta: proyeccion - ingresosAnuales - reembolsosAnuales,
      pagadoProyectos: suma(proyectos.map(x => x.pagado)), totalProyectos: suma(proyectos.map(x => x.total)) };
  }

  return { ANIO, DOC_ID, MESES, FRECUENCIAS, mesKey, suma, esc, money, pagosDe, totalProyecto,
    reserva, apartadoMensual, planMensual, cuadroCategorias, proyectosDelPlan, mesesBase, baseHistorica, participacion, presupuestoDelMes, seguimiento };
}));
