(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FaminanzasProjectBudget = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  const text = value => String(value == null ? "" : value).trim();
  const list = value => Array.isArray(value) ? value : [];
  const num = value => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const integer = (value, fallback) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
  };
  const round = value => Math.round((num(value) + Number.EPSILON) * 100) / 100;
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const pad = value => String(value).padStart(2, "0");
  const slug = value => text(value).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "proyecto";
  const allMonths = () => Array.from({ length: 12 }, (_, index) => index + 1);

  function normalizeIncome(source, monthlyDefault) {
    const values = Array.isArray(source) ? source : source == null ? [] : [source];
    return values.map((item, index) => {
      const value = typeof item === "number" ? { monto: item } : item || {};
      const monthly = value.recurrente === false ? false : value.frecuencia ? value.frecuencia === "mensual" : monthlyDefault || value.monto_mensual != null || value.recurrente === true;
      const months = list(value.meses_pago_anual || value.mesesPago);
      return {
        id: text(value.id) || "ingreso-" + (index + 1),
        nombre: text(value.nombre || value.name) || "Ingreso del proyecto",
        monto: num(value.monto_mensual != null ? value.monto_mensual : value.monto_por_pago != null ? value.monto_por_pago : value.monto != null ? value.monto : value.amount),
        frecuencia: monthly ? "mensual" : months.length ? "semestral" : "unica",
        recurrente: monthly,
        mesesPago: months.map(value => integer(value, 0)).filter(value => value >= 1 && value <= 12),
        mes: integer(value.mes_pago || value.mes, 1),
        anio: integer(value.anio_pago || value.anio, 0),
        cantidad: Math.max(1, integer(value.cantidad_pagos || value.cantidad, monthly ? 120 : 1))
      };
    });
  }

  function normalize(source, options) {
    const opts = Object.assign({}, options || {});
    let input = source && source.source ? source.source : source && source.budget ? source.budget : source || {};
    if (source && source.source && source.id && !opts.id) opts.id = source.id;
    if (input.categoriasMensuales && input.pagosSemestrales) return clone(input);
    const name = text(input.proyecto || input.nombre || opts.nombre);
    if (!name) throw new Error("El presupuesto necesita un nombre de proyecto.");
    const startYear = integer(input.anio_inicio || opts.anioInicio, new Date().getFullYear());
    const duration = integer(input.duracion_meses || opts.duracionMeses, 12);
    if (duration < 1 || duration > 120) throw new Error("La duración debe estar entre 1 y 120 meses.");
    const scenario = input.escenarios_semestre_5_extranjero || {};
    return {
      id: text(opts.id || input.id) || slug(name) + "-" + startYear,
      nombre: name,
      moneda: text(input.moneda || opts.moneda || "CRC").toUpperCase(),
      anioInicio: startYear,
      duracionMeses: duration,
      categoriasMensuales: list(input.categorias_mensuales).map((item, index) => ({
        id: text(item.id) || "categoria-" + (index + 1),
        nombre: text(item.nombre || item.name) || "Gasto " + (index + 1),
        monto: num(item.monto_mensual != null ? item.monto_mensual : item.monto),
        diaPago: integer(item.dia_pago, 1),
        obligatorio: item.obligatorio !== false,
        nota: text(item.nota)
      })),
      pagosSemestrales: list(input.pagos_semestrales).map((item, index) => {
        const months = list(item.meses_pago_anual || item.mesesPago).map(value => integer(value, 0)).filter(value => value >= 1 && value <= 12);
        return {
          id: text(item.id) || "semestre-" + (index + 1),
          nombre: text(item.nombre || item.name) || "Pago semestral",
          monto: num(item.monto_por_pago != null ? item.monto_por_pago : item.monto),
          frecuencia: "semestral",
          recurrente: false,
          mesesPago: months.length ? months : [1, 7],
          cantidad: Math.max(1, integer(item.cantidad_pagos_carrera || item.cantidad, 1)),
          nota: text(item.nota)
        };
      }),
      pagosUnicosReembolsables: list(input.pagos_unicos_reembolsables).map((item, index) => ({
        id: text(item.id) || "pago-unico-" + (index + 1),
        nombre: text(item.nombre || item.name) || "Pago único",
        monto: num(item.monto),
        frecuencia: "unica",
        recurrente: false,
        anio: integer(item.anio_pago || item.anio, startYear),
        mes: integer(item.mes_pago || item.mes, 1),
        reembolsable: item.reembolsable === true,
        nota: text(item.nota)
      })),
      ingresos: normalizeIncome(input.ingresos_mensuales || input.ingresos, input.ingresos_mensuales != null),
      escenarioSemestre5: {
        financiadoPorFamilia: scenario.financiado_por_familia_o_total === true,
        subsidiadoPorEstudiante: scenario.subsidiado_por_estudiante_opcional !== false,
        items: list(scenario.desglose_incremental_estimado).map((item, index) => ({
          id: text(item.id) || "escenario-" + (index + 1),
          nombre: text(item.nombre || item.name) || "Costo incremental",
          monto: num(item.monto)
        })),
        total: num(scenario.total_incremental)
      },
      resumenTotales: clone(input.resumen_totales || {})
    };
  }

  function ensureBudget(value) {
    return value && value.categoriasMensuales && value.pagosSemestrales ? value : normalize(value);
  }

  function isBudgetProject(project) {
    return !!(project && (project.budget || (project.categoriasMensuales && project.pagosSemestrales)));
  }

  function budgetOf(project) {
    if (!isBudgetProject(project)) return null;
    return ensureBudget(project.budget || project);
  }

  function dateAt(budget, offset) {
    const date = new Date(Date.UTC(budget.anioInicio, offset, 1));
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, offset };
  }

  function activeMonths(budget, year) {
    return allMonths().filter(month => {
      const offset = (year - budget.anioInicio) * 12 + month - 1;
      return offset >= 0 && offset < budget.duracionMeses;
    });
  }

  function paymentSchedule(budget, payment) {
    const schedule = [];
    const quantity = Math.max(1, integer(payment.cantidad, 1));
    const fixedYear = integer(payment.anio, 0);
    const customMonths = list(payment.mesesPago).map(value => integer(value, 0)).filter(value => value >= 1 && value <= 12);
    const fixedMonth = !payment.recurrente && !customMonths.length ? integer(payment.mes, 0) : 0;
    for (let offset = 0; offset < budget.duracionMeses && schedule.length < quantity; offset += 1) {
      const date = dateAt(budget, offset);
      if (fixedYear && date.year !== fixedYear) continue;
      if (fixedMonth && date.month !== fixedMonth) continue;
      if (customMonths.length && !customMonths.includes(date.month)) continue;
      if (!customMonths.length && !fixedMonth && !payment.recurrente) continue;
      schedule.push(date);
    }
    return schedule;
  }

  function scenarioSchedule(budget, options) {
    const opts = options || {};
    if (!opts.includeScenario) return [];
    const start = integer(opts.scenarioStartMonth, Math.floor(budget.duracionMeses * 2 / 3));
    const items = budget.escenarioSemestre5.items;
    const total = items.length ? items.reduce((sum, item) => sum + item.monto, 0) : budget.escenarioSemestre5.total;
    if (!total) return [];
    const months = Math.min(6, Math.max(1, budget.duracionMeses - start));
    const installment = round(total / months);
    let assigned = 0;
    return Array.from({ length: months }, (_, index) => {
      const monto = index === months - 1 ? round(total - assigned) : installment;
      assigned = round(assigned + monto);
      return { offset: start + index, monto };
    });
  }

  function monthlyProjection(source, year, options) {
    const budget = ensureBudget(source);
    const opts = options || {};
    const selectedYear = integer(year, budget.anioInicio);
    const scenario = scenarioSchedule(budget, opts);
    return allMonths().map(month => {
      const offset = (selectedYear - budget.anioInicio) * 12 + month - 1;
      const active = offset >= 0 && offset < budget.duracionMeses;
      let income = 0;
      let expenses = 0;
      let refundable = 0;
      if (active) {
        budget.categoriasMensuales.forEach(category => {
          if (opts.includeOptional === false && !category.obligatorio) return;
          expenses += category.monto;
        });
        budget.pagosSemestrales.forEach(payment => {
          if (paymentSchedule(budget, payment).some(date => date.year === selectedYear && date.month === month)) expenses += payment.monto;
        });
        budget.pagosUnicosReembolsables.forEach(payment => {
          if (payment.anio === selectedYear && payment.mes === month) {
            expenses += payment.monto;
            if (payment.reembolsable) refundable += payment.monto;
          }
        });
        budget.ingresos.forEach(payment => {
          if (paymentSchedule(budget, payment).some(date => date.year === selectedYear && date.month === month)) income += payment.monto;
        });
      }
      scenario.filter(item => item.offset === offset).forEach(item => { expenses += item.monto; });
      const netCost = expenses - refundable;
      return {
        mes: selectedYear + "-" + pad(month),
        anio: selectedYear,
        mesNumero: month,
        ingresos: round(income),
        gastos: round(expenses),
        reembolsables: round(refundable),
        costoNeto: round(netCost),
        balance: round(income - netCost)
      };
    });
  }

  function totalsForYear(source, year, options) {
    return monthlyProjection(source, year, options).reduce((totals, month) => ({
      ingresos: round(totals.ingresos + month.ingresos),
      gastos: round(totals.gastos + month.gastos),
      reembolsables: round(totals.reembolsables + month.reembolsables),
      costoNeto: round(totals.costoNeto + month.costoNeto),
      balance: round(totals.balance + month.balance)
    }), { ingresos: 0, gastos: 0, reembolsables: 0, costoNeto: 0, balance: 0 });
  }

  function careerTotals(source, options) {
    const budget = ensureBudget(source);
    const opts = options || {};
    const firstYear = budget.anioInicio;
    const lastYear = budget.anioInicio + Math.floor((budget.duracionMeses - 1) / 12);
    const totals = { ingresos: 0, gastos: 0, reembolsables: 0, costoNeto: 0, balance: 0 };
    for (let year = firstYear; year <= lastYear; year += 1) {
      const current = totalsForYear(budget, year, opts);
      Object.keys(totals).forEach(key => { totals[key] = round(totals[key] + current[key]); });
    }
    const scenario = budget.escenarioSemestre5.items.reduce((sum, item) => sum + item.monto, 0) || budget.escenarioSemestre5.total;
    const scenarioIncluded = opts.includeScenario === true;
    return Object.assign(totals, {
      escenario: round(scenario),
      conEscenario: round(totals.gastos + (scenarioIncluded ? 0 : scenario)),
      costoNetoConEscenario: round(totals.costoNeto + (scenarioIncluded ? 0 : scenario))
    });
  }

  function defaultConvert(amount, currency, options) {
    if (options && typeof options.convert === "function") return options.convert(num(amount), text(currency));
    const rates = options && options.rates || {};
    if (text(currency).toUpperCase() === "EUR") return round(num(amount) * (num(rates.tasa_eur_usd) || 1.08));
    if (text(currency).toUpperCase() === "CRC") return round(num(amount) / (num(rates.tasa_usd_crc) || 510));
    return round(amount);
  }

  function entryId(projectId, entry, year) {
    return projectId + ":" + entry.id + ":" + year;
  }

  function makeEntry(budget, projectId, item, year, months, options, type) {
    const opts = options || {};
    const currency = budget.moneda;
    return {
      id: entryId(projectId, item, year),
      proyectoId: projectId,
      importado: true,
      nombre: budget.nombre + " · " + item.nombre,
      categoria: opts.categoria || item.nombre || "Proyecto",
      tipo: type,
      frecuencia: type === "income" && item.recurrente ? "mensual" : item.frecuencia || (type === "expense" && item.recurrente ? "mensual" : "unica"),
      mes: months[0],
      mesesPago: months,
      anio: year,
      monto: defaultConvert(item.monto, currency, opts),
      montoOrigen: item.monto,
      monedaOrigen: currency,
      recurrente: item.recurrente === true,
      reembolsable: item.reembolsable === true,
      responsable: opts.responsable || "",
      responsableUid: opts.responsableUid || ""
    };
  }

  function entriesForProject(source, projectId, year, options) {
    const budget = ensureBudget(source);
    const opts = options || {};
    const selectedYear = integer(year, budget.anioInicio);
    const id = text(projectId || budget.id);
    const active = activeMonths(budget, selectedYear);
    const entries = [];
    if (!active.length) return entries;
    budget.categoriasMensuales.forEach(category => {
      if (opts.includeOptional === false && !category.obligatorio) return;
      entries.push(makeEntry(budget, id, Object.assign({}, category, { recurrente: true }), selectedYear, active, opts, "expense"));
    });
    budget.pagosSemestrales.forEach(payment => {
      const months = paymentSchedule(budget, payment).filter(date => date.year === selectedYear).map(date => date.month);
      if (months.length) entries.push(makeEntry(budget, id, payment, selectedYear, months, opts, "expense"));
    });
    budget.pagosUnicosReembolsables.forEach(payment => {
      const months = paymentSchedule(budget, payment).filter(date => date.year === selectedYear).map(date => date.month);
      if (months.length) entries.push(makeEntry(budget, id, payment, selectedYear, months, opts, "expense"));
    });
    budget.ingresos.forEach(payment => {
      const months = paymentSchedule(budget, payment).filter(date => date.year === selectedYear).map(date => date.month);
      if (months.length) entries.push(makeEntry(budget, id, payment, selectedYear, months, opts, "income"));
    });
    return entries;
  }

  function entriesForProjects(projects, year, options) {
    return list(projects).reduce((entries, project) => {
      if (!project) return entries;
      const source = project.budget || (project.categoriasMensuales ? project : null);
      if (!source) return entries;
      const budget = ensureBudget(source);
      const id = text(project.id || budget.id);
      return entries.concat(entriesForProject(budget, id, year, Object.assign({}, options, {
        responsable: project.owner || project.responsable || (options && options.responsable) || "",
        responsableUid: project.ownerMemberUid || project.responsableUid || (options && options.responsableUid) || ""
      })));
    }, []);
  }

  function toProjectRecord(source, options) {
    const opts = options || {};
    const budget = ensureBudget(source);
    return {
      id: text(opts.id || budget.id),
      n: budget.nombre,
      t: text(opts.tipo || "Educación"),
      st: text(opts.estado || "Planificado"),
      owner: text(opts.owner || ""),
      ownerMemberUid: text(opts.ownerMemberUid || ""),
      team: (Array.isArray(opts.team) ? opts.team : text(opts.team).split(",").filter(Boolean)).map(text),
      inv: num(opts.inv),
      ing: num(opts.ing),
      v0: num(opts.v0),
      v1: num(opts.v1),
      pending: num(opts.pending),
      saveTarget: num(opts.saveTarget),
      monthlyIncome: num(opts.monthlyIncome),
      incomeMonths: budget.duracionMeses,
      next: text(opts.next || "Revisar presupuesto y calendario de pagos"),
      budget
    };
  }

  return {
    normalize,
    ensureBudget,
    isBudgetProject,
    budgetOf,
    monthlyProjection,
    totalsForYear,
    careerTotals,
    entriesForProject,
    entriesForProjects,
    toProjectRecord,
    paymentSchedule,
    activeMonths
  };
});
