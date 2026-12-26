// advisor.js — "Asesor familiar": resumen y próximos pasos calculados con reglas fijas.
// Todo se calcula en el navegador; nada se envía a terceros. Los montos internos van en colones.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FaminanzasAdvisor = api;
})(typeof self !== "undefined" ? self : globalThis, function (root) {
  const MONTHS = { ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5, jul: 6, ago: 7, set: 8, sep: 8, oct: 9, nov: 10, dic: 11 };
  const DAY = 86400000;
  const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const sum = (list, f) => list.reduce((total, item) => total + num(f(item)), 0);
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const monthKey = date => date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");

  // Acepta "2027-03-15", "15/03/2027", "18 dic", "Dic 2027" y "2036". Devuelve null si no se entiende.
  function parseDate(value, today) {
    const text = String(value || "").trim().toLowerCase();
    let m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(text);
    if (m) return m[3] ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(+m[1], +m[2], 0);
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
    if (/^\d{4}$/.test(text)) return new Date(+text, 11, 31);
    m = /^(\d{1,2})?\s*(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|set|sep|oct|nov|dic)[a-z]*\.?\s*(?:de\s+)?(\d{4})?$/.exec(text);
    if (!m || (!m[1] && !m[3])) return null;
    const month = MONTHS[m[2]];
    if (!m[1]) return new Date(+m[3], month + 1, 0);
    if (m[3]) return new Date(+m[3], month, +m[1]);
    // Sin año: el más cercano a hoy.
    return [-1, 0, 1].map(d => new Date(today.getFullYear() + d, month, +m[1]))
      .sort((a, b) => Math.abs(a - today) - Math.abs(b - today))[0];
  }

  // Promedio de los últimos 3 meses completos con ingresos y gastos; si no hay, el mes en curso.
  function cashflow(D, Core, today, rate) {
    if (!D) return { available: false };
    const current = monthKey(today);
    const spent = m => sum(D.tx.filter(t => !t.borrado && t.mes === m), t => t.monto_usd) * rate;
    const earned = m => Core.ingresoTotalMes(D, m) * rate;
    const full = Core.mesesConGasto(D).filter(m => m < current && spent(m) > 0 && earned(m) > 0).slice(-3);
    const months = full.length ? full : [current];
    const income = sum(months, earned) / months.length, expense = sum(months, spent) / months.length;
    return { available: true, months, partial: !full.length, income, expense, balance: income - expense, reliable: income > 0 && expense > 0 };
  }

  function budget(D, Core, PlanCore, today, rate) {
    if (!D) return [];
    const summary = Core.resumenMes(D, monthKey(today), PlanCore, root.FaminanzasProjects ? root.FaminanzasProjects.items('proyectos') : []);
    const limits = (summary.presupuesto && summary.presupuesto.por_categoria) || {};
    return Object.keys(limits).filter(c => num(limits[c]) > 0).map(c => ({
      name: c, spent: num(summary.porCat[c]) * rate, limit: num(limits[c]) * rate, ratio: num(summary.porCat[c]) / num(limits[c])
    })).filter(c => c.ratio >= 0.9).sort((a, b) => b.ratio - a.ratio);
  }

  function goalStatus(goal, context) {
    const P = context.P, today = context.today;
    const money = v => P.toCRC(num(v), P.currencyOf(goal), context.rate);
    const dynamic = goal.dyn === "nw" || goal.dyn === "passive";
    const current = goal.dyn === "nw" ? context.netWorth : money(goal.cur);
    const target = money(goal.target), remaining = Math.max(0, target - current);
    const due = parseDate(goal.due, today);
    let months = null;
    if (due) months = (due.getFullYear() - today.getFullYear()) * 12 + due.getMonth() - today.getMonth();
    else if (num(goal.months) > 0) months = num(goal.months);
    const monthlyIncome = P.goalKindOf(goal) === "income" || goal.dyn === "passive";
    const pace = money(goal.pace);
    const out = { name: P.nameOf(goal) || "Objetivo sin nombre", current, target, remaining, due: goal.due || "", months, pace, dynamic, monthlyIncome, needed: null };
    if (!(target > 0)) out.state = "sin-meta";
    else if (remaining <= 0) out.state = "cumplido";
    else if (months === null) out.state = "sin-fecha";
    else if (due && due < today) out.state = "vencido";
    else if (monthlyIncome) out.state = "en-curso";      // la meta es un ingreso mensual, no un ahorro acumulado
    else {
      out.needed = remaining / Math.max(1, months);
      out.state = dynamic ? "en-curso" : pace >= out.needed ? "al-dia" : "atrasado";
    }
    return out;
  }

  function analyze(input) {
    const { P, today, rate, D, Core, PlanCore } = input;
    const flow = cashflow(D, Core, today, rate);
    const exceeded = budget(D, Core, PlanCore, today, rate);
    const goals = input.goals.map(g => goalStatus(g, { P, today, rate, netWorth: input.netWorth }));
    const needed = sum(goals.filter(g => !g.dynamic), g => g.needed);
    const open = input.tasks.filter(t => !t.done);
    const overdueTasks = open.filter(t => { const d = parseDate(t.due, today); return d && d < new Date(today.getFullYear(), today.getMonth(), today.getDate()); }).length;
    const liquid = sum(input.assets.filter(a => /liquidez|efectivo/i.test(P.categoryOf(a))), a => P.toCRC(num(P.firstValue(a, ["val", "value", "valor"], 0)), P.currencyOf(a), rate));
    const liquidMonths = flow.available && flow.expense > 0 ? liquid / flow.expense : null;
    const maturing = input.investments.filter(i => {
      const d = parseDate(P.maturityDateOf(i), today);
      return d && d >= today && d - today <= 90 * DAY;
    }).map(i => ({ name: P.nameOf(i), date: P.maturityDateOf(i) }));
    const examples = !!D && D.tx.concat(D.ingresos).some(x => !x.borrado && String(x._id || "").indexOf("ejemplo-") === 0);
    return {
      flow, exceeded, goals, needed, openTasks: open.length, overdueTasks, liquid, liquidMonths, maturing, examples,
      totals: input.totals, netWorth: input.netWorth
    };
  }

  // Próximos pasos en orden de prioridad. `task` es el texto seguro para una tarea (sin datos de terceros).
  function nextSteps(r, money) {
    const steps = [], add = (title, detail) => steps.push({ title, detail });
    const names = list => list.map(g => "«" + g.name + "»").join(", ");
    if (!r.flow.available || !r.flow.reliable) add("Registrar los ingresos y gastos del mes", "Sin ambos no se puede saber cuánto queda disponible para los objetivos.");
    const incomplete = r.goals.filter(g => g.state === "sin-meta" || g.state === "sin-fecha");
    if (!r.goals.length) add("Definir los objetivos de la familia", "Cada uno con meta, avance actual y fecha.");
    else if (incomplete.length) add("Completar meta y fecha de objetivos", "Faltan datos en " + names(incomplete) + ".");
    const overdue = r.goals.filter(g => g.state === "vencido");
    if (overdue.length) add("Poner nueva fecha a objetivos vencidos", names(overdue) + ".");
    if (r.flow.reliable) {
      if (r.flow.balance < 0) add("Cerrar el déficit mensual", "Los gastos superan a los ingresos en " + money(-r.flow.balance) + " al mes.");
      else if (r.needed > r.flow.balance) add("Priorizar objetivos o mover fechas", "Se necesitan " + money(r.needed) + " al mes y sobran " + money(r.flow.balance) + ": faltan " + money(r.needed - r.flow.balance) + ".");
    }
    if (r.exceeded.length) add("Revisar el presupuesto del mes", r.exceeded.map(c => c.name + " " + Math.round(c.ratio * 100) + "%").join(", ") + ".");
    if (r.liquidMonths !== null && r.liquidMonths < 3) add("Reforzar el fondo de emergencia", "El efectivo registrado cubre " + r.liquidMonths.toFixed(1) + " meses de gasto; una referencia común es de 3 a 6.");
    if (r.overdueTasks) add("Ponerse al día con las tareas", r.overdueTasks + " tarea(s) vencida(s).");
    const behind = r.goals.filter(g => g.state === "atrasado");
    if (behind.length) add("Fijar el aporte mensual de cada objetivo", behind.map(g => "«" + g.name + "»: " + money(g.needed) + " (hoy " + money(g.pace) + ")").join("; ") + ".");
    if (r.maturing.length) add("Decidir qué hacer con inversiones por vencer", r.maturing.map(i => i.name + " (" + i.date + ")").join(", ") + ".");
    if (!steps.length) add("Mantener el ritmo", "No se detectan alertas. Revisen el informe el próximo mes.");
    return steps.slice(0, 5);
  }

  const STATE = {
    "cumplido": ["Cumplido", "good"], "al-dia": ["Al día", "good"], "atrasado": ["Atrasado", "warn"], "vencido": ["Vencido", "warn"],
    "en-curso": ["En curso", "brand"], "sin-meta": ["Sin meta", ""], "sin-fecha": ["Sin fecha", ""]
  };

  // Texto para pegar en un asistente. No incluye correos, integrantes, contactos, minutas,
  // ni nombres de tareas, deudas o inversiones.
  function summaryText(r, money, today) {
    const lines = ["Analiza las finanzas de nuestra familia y propón los próximos pasos, en orden de prioridad, para lograr los objetivos. Señala qué datos faltan.",
      "", "Fecha: " + today.toISOString().slice(0, 10)];
    if (r.examples) lines.push("AVISO: los datos incluyen movimientos de ejemplo.");
    if (r.flow.available && r.flow.reliable) lines.push("Flujo mensual (" + (r.flow.partial ? "mes en curso, parcial" : "promedio de " + r.flow.months.length + " mes(es)") + "): ingresos " + money(r.flow.income) + ", gastos " + money(r.flow.expense) + ", disponible " + money(r.flow.balance));
    else lines.push("Flujo mensual: sin datos suficientes");
    lines.push("Activos " + money(r.totals.assets) + ", pasivos " + money(r.totals.liabilities) + ", patrimonio neto " + money(r.netWorth) + ", cuotas de deudas al mes " + money(r.totals.payments));
    lines.push("Efectivo: " + money(r.liquid) + (r.liquidMonths === null ? "" : " (" + r.liquidMonths.toFixed(1) + " meses de gasto)"));
    if (r.exceeded.length) lines.push("Presupuesto al 90% o más: " + r.exceeded.map(c => c.name + " " + Math.round(c.ratio * 100) + "%").join(", "));
    lines.push("Tareas pendientes: " + r.openTasks + " (vencidas: " + r.overdueTasks + ")", "", "Objetivos:");
    r.goals.forEach(g => lines.push("- " + g.name + ": " + money(g.current) + " de " + money(g.target) + (g.monthlyIncome ? " al mes" : "") +
      (g.due ? ", fecha " + g.due : "") + (g.needed === null ? "" : ", se necesita " + money(g.needed) + "/mes, ritmo actual " + money(g.pace)) + " [" + STATE[g.state][0] + "]"));
    if (!r.goals.length) lines.push("- (ninguno)");
    return lines.join("\n");
  }

  let last = null;    // pasos y texto de la vista dibujada

  function view(input, money) {
    const r = analyze(input), steps = nextSteps(r, money), text = summaryText(r, money, input.today);
    last = { steps, text };
    const kpi = (label, value, sub, tone) => '<div class="kpi ' + (tone || "") + '"><div class="l">' + label + '</div><div class="v">' + value + '</div><div class="s">' + sub + '</div></div>';
    const ok = r.flow.available && r.flow.reliable;
    const basis = !ok ? "sin datos suficientes" : r.flow.partial ? "mes en curso, parcial" : "promedio de " + r.flow.months.length + " mes(es)";
    const rows = r.goals.map(g => '<tr><td>' + esc(g.name) + '<div class="note">' + esc(g.due) + '</div></td><td class="n">' + money(g.current) + '</td><td class="n">' + money(g.target) + '</td><td class="n">' +
      (g.needed === null ? "—" : money(g.needed)) + '</td><td><span class="chip ' + STATE[g.state][1] + '">' + STATE[g.state][0] + '</span></td></tr>').join("");
    return (r.examples ? '<p class="note"><b>Atención:</b> la contabilidad incluye movimientos de ejemplo. Bórralos para que el análisis refleje a tu familia.</p>' : "") +
      '<section class="kpis">' +
      kpi("Ingresos al mes", ok ? money(r.flow.income) : "—", basis) +
      kpi("Gastos al mes", ok ? money(r.flow.expense) : "—", basis) +
      kpi("Disponible al mes", ok ? money(r.flow.balance) : "—", "objetivos piden " + money(r.needed), ok && r.flow.balance < r.needed ? "warn" : "good") +
      kpi("Patrimonio neto", money(r.netWorth), "cuotas de deudas: " + money(r.totals.payments) + " al mes") +
      '</section>' +
      '<section class="card"><h2>Próximos pasos</h2><div class="list">' + steps.map((s, i) =>
        '<div class="row"><div><b>' + (i + 1) + '. ' + esc(s.title) + '</b><small>' + esc(s.detail) + '</small></div><button type="button" class="btn sm" data-advisor="task" data-i="' + i + '">Crear tarea</button></div>').join("") +
      '</div></section>' +
      '<section class="card"><h2>Objetivos</h2>' + (rows ? '<div class="scroll"><table class="tbl"><thead><tr><th>Objetivo</th><th class="n">Actual</th><th class="n">Meta</th><th class="n">Apartar al mes</th><th>Estado</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<p class="note">No hay objetivos registrados.</p>') + '</section>' +
      '<section class="card"><h2>Resumen para un asistente de IA</h2><p class="note">Revisa el texto antes de pegarlo: lo que copies sale de Faminanzas. Los nombres de objetivos y categorías pueden mencionar personas.</p>' +
      '<textarea id="advisor-text" rows="12" style="width:100%">' + esc(text) + '</textarea>' +
      '<div class="stack"><button type="button" class="btn primary" data-advisor="copy">Copiar resumen</button></div></section>' +
      '<p class="note">Cálculos automáticos con los datos registrados; no son asesoría financiera. Si el aporte a un objetivo ya está dentro de los gastos (por ejemplo, la cuota de un préstamo), se cuenta dos veces en lo que piden los objetivos.</p>';
  }

  if (root.document) {
    root.document.addEventListener("click", event => {
      const button = event.target.closest && event.target.closest("[data-advisor]");
      if (!button || !last) return;
      const say = message => { if (root.faminanzasToast) root.faminanzasToast(message); };
      if (button.dataset.advisor === "task") {
        const step = last.steps[+button.dataset.i];
        // Abre el editor de tareas para elegir responsable y fecha antes de guardar.
        if (step && root.FaminanzasProjects) root.FaminanzasProjects.openForm("tareas", "", { t: step.title });
      } else {
        const box = root.document.getElementById("advisor-text");
        if (!box) return;
        const manual = () => { box.focus(); box.select(); say("Copia el texto seleccionado."); };
        if (!root.navigator.clipboard) return manual();
        root.navigator.clipboard.writeText(box.value).then(() => say("Resumen copiado."), manual);
      }
    });
  }

  return { parseDate, cashflow, budget, goalStatus, analyze, nextSteps, summaryText, view };
});
