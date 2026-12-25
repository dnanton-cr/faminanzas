(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FaminanzasSummary = api;
})(typeof self !== "undefined" ? self : globalThis, function (root) {
  const list = value => Array.isArray(value) ? value : [];
  const text = value => String(value == null ? "" : value);
  const number = value => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const round = value => Math.round(number(value) * 100) / 100;
  const ratio = value => Math.round(number(value) * 10000) / 10000;
  const owns = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);
  const unique = values => [...new Set(values.filter(Boolean))];

  function field(P, item, keys, fallback) {
    if (P && P.firstValue) return P.firstValue(item, keys, fallback);
    for (const key of keys) {
      if (owns(item, key) && item[key] !== undefined && item[key] !== null && item[key] !== "") return item[key];
    }
    return fallback;
  }

  function nameOf(P, item) {
    if (P && P.nameOf) return P.nameOf(item);
    return text(field(P, item, ["n", "name", "nombre", "title"], ""));
  }

  function categoryOf(P, item) {
    if (P && P.categoryOf) return P.categoryOf(item);
    return text(field(P, item, ["cat", "category", "categoria"], ""));
  }

  function currencyOf(P, item) {
    if (P && P.currencyOf) return P.currencyOf(item);
    return text(field(P, item, ["currency", "cur", "moneda"], "CRC")).toUpperCase() === "USD" ? "USD" : "CRC";
  }

  function toCRC(P, value, currency, rate) {
    if (P && P.toCRC) return P.toCRC(value, currency, rate);
    return currency === "USD" ? number(value) * rate : number(value);
  }

  function projectIdOf(P, item) {
    if (P && P.projectIdOf) return P.projectIdOf(item);
    return text(field(P, item, ["projectId", "proj", "project", "proyecto"], ""));
  }

  function peopleValues(item, keys) {
    const values = [];
    keys.forEach(key => {
      const raw = item && item[key];
      if (raw == null || raw === "") return;
      values.push(...(Array.isArray(raw) ? raw : text(raw).split(",")));
    });
    return unique(values.map(value => text(value).trim()));
  }

  function responsibleNames(P, item, keys, helpers) {
    return peopleValues(item, keys).map(key => {
      if (helpers && helpers.personName) return text(helpers.personName(key)) || key;
      const people = (helpers && helpers.people) || [];
      const person = people.find(entry => {
        const id = P && P.personKey ? P.personKey(entry) : text(field(P, entry, ["code", "id", "n", "name"], ""));
        const name = P && P.personName ? P.personName(entry) : nameOf(P, entry);
        return id === key || name === key || text(entry.id) === key;
      });
      return person ? (P && P.personName ? P.personName(person) : nameOf(P, person)) : key;
    });
  }

  function fallbackFinancial(item) {
    return {
      pending: number(field(null, item, ["pending", "gastosPendientes", "pendingExpenses"], 0)),
      monthlyIncome: number(field(null, item, ["monthlyIncome", "ingresoMensual", "incomeMonthly"], 0)),
      expectedSavings: number(field(null, item, ["saveTarget", "ahorroEsperado", "expectedSavings"], 0)),
      projectedIncome: number(field(null, item, ["monthlyIncome", "ingresoMensual", "incomeMonthly"], 0)) * number(field(null, item, ["incomeMonths", "mesesIngreso"], 12))
    };
  }

  function build(input) {
    const source = input || {};
    const P = source.projectsApi || root.FaminanzasProjects;
    const collections = source.collections || {};
    const helpers = Object.assign({ people: list(collections.people) }, source.helpers || {});
    const sourceMetrics = source.metrics || {};
    const sourceAccounting = source.accounting || {};
    const rate = number(source.exchangeRate) || 510;
    const generatedAt = text(source.generatedAt) || new Date().toISOString();
    const assets = round(sourceMetrics.assets);
    const liabilities = round(sourceMetrics.liabilities);
    const income = round(sourceMetrics.income);
    const expenses = round(sourceMetrics.expenses);
    const metrics = {
      income,
      expenses,
      balance: sourceMetrics.balance == null ? round(income - expenses) : round(sourceMetrics.balance),
      savingsRate: sourceMetrics.savingsRate == null || sourceMetrics.savingsRate === "" ? null : ratio(sourceMetrics.savingsRate),
      assets,
      liabilities,
      netWorth: sourceMetrics.netWorth == null ? round(assets - liabilities) : round(sourceMetrics.netWorth),
      investmentValue: round(sourceMetrics.investmentValue),
      monthlyProjectIncome: round(sourceMetrics.monthlyProjectIncome),
      expectedSavings: round(sourceMetrics.expectedSavings)
    };
    const categories = list(sourceAccounting.categories).map(category => {
      const amount = round(category.amount);
      const budget = category.budget == null || category.budget === "" ? null : round(category.budget);
      return {
        name: text(category.name),
        amount,
        budget,
        percentage: budget > 0 ? ratio(amount / budget) : null
      };
    });
    const months = list(sourceAccounting.months).map(month => ({
      period: text(month.period),
      income: round(month.income),
      expenses: round(month.expenses),
      balance: round(month.balance)
    }));
    const goals = list(collections.goals).map((goal, index) => {
      const current = round(helpers.goalCurrent ? helpers.goalCurrent(goal) : field(P, goal, ["cur", "actual", "montoMensual", "monthlyIncome"], 0));
      const target = round(field(P, goal, ["target", "meta"], 0));
      const monthsRemaining = round(field(P, goal, ["months", "mesesRestantes"], 0));
      const needed = helpers.goalNeed ? helpers.goalNeed(goal) : monthsRemaining > 0 ? Math.max(0, target - current) / monthsRemaining : null;
      const status = helpers.goalStatus ? helpers.goalStatus(goal) : [target > 0 && current >= target ? "Cumplido" : "En camino", ""];
      const pace = helpers.goalMonthlyExpected ? helpers.goalMonthlyExpected(goal) : field(P, goal, ["pace"], 0);
      return {
        id: text(goal.id || "goal-" + (index + 1)),
        name: nameOf(P, goal) || text(goal.t) || "Objetivo " + (index + 1),
        kind: helpers.goalKind ? helpers.goalKind(goal) : text(field(P, goal, ["kind", "tipo", "type"], "savings")),
        horizon: text(field(P, goal, ["h", "horizon", "plazo"], "")),
        current,
        target,
        progress: ratio(helpers.goalProgress ? helpers.goalProgress(goal) : target > 0 ? current / target : 0),
        remaining: round(Math.max(0, target - current)),
        due: text(field(P, goal, ["due", "fecha", "date"], "")),
        monthsRemaining,
        monthlyPace: round(pace),
        requiredMonthlyPace: needed == null || needed === "" ? null : round(needed),
        status: text(status[0]),
        statusTone: text(status[1]),
        projectId: projectIdOf(P, goal),
        responsibles: responsibleNames(P, goal, ["who", "responsable", "owner"], helpers)
      };
    });
    const projects = list(collections.projects).map((project, index) => {
      const financial = helpers.projectFinancials ? helpers.projectFinancials(project) : fallbackFinancial(project);
      return {
        id: text(helpers.projectKey ? helpers.projectKey(project) : project.id || projectIdOf(P, project) || "project-" + (index + 1)),
        name: nameOf(P, project) || "Proyecto " + (index + 1),
        type: text(field(P, project, ["t", "tipo", "type"], "")),
        status: text(field(P, project, ["st", "estado", "status"], "")),
        initialInvestment: round(field(P, project, ["inv", "inversion", "investment"], 0)),
        accumulatedIncome: round(field(P, project, ["ing", "ingresos", "income"], 0)),
        originalValue: round(field(P, project, ["v0", "valorOriginal"], 0)),
        currentValue: round(field(P, project, ["v1", "valorActual", "currentValue"], 0)),
        pendingExpenses: round(financial.pending),
        monthlyIncome: round(financial.monthlyIncome),
        expectedSavings: round(financial.expectedSavings),
        projectedIncome: round(financial.projectedIncome),
        nextStep: text(field(P, project, ["next", "proximoPaso", "siguientePaso", "nextStep"], "")),
        responsibles: responsibleNames(P, project, ["owner", "responsable", "ownerId", "responsableId", "team"], helpers)
      };
    });
    const tasks = list(collections.tasks).map((task, index) => ({
      id: text(task.id || "task-" + (index + 1)),
      title: text(field(P, task, ["t", "title", "nombre", "name"], "")),
      responsibles: responsibleNames(P, task, ["who", "responsable", "owner"], helpers),
      projectId: projectIdOf(P, task),
      due: text(field(P, task, ["due", "vence", "fecha"], "")),
      reminder: text(field(P, task, ["reminder", "recordatorio"], "")),
      done: !!task.done
    }));
    const investments = list(collections.investments).map((investment, index) => {
      const currency = currencyOf(P, investment);
      const cost = number(field(P, investment, ["cost", "costo", "investment", "inversion"], 0));
      const value = number(field(P, investment, ["val", "value", "valor", "currentValue"], 0));
      const result = P && P.investmentReturnOf ? P.investmentReturnOf(investment) : { total: cost > 0 ? (value - cost) / cost : 0, annualized: null };
      const incomeResult = P && P.investmentIncomeOf ? P.investmentIncomeOf(investment, undefined, rate) : { monthly: 0 };
      return {
        id: text(investment.id || "investment-" + (index + 1)),
        name: nameOf(P, investment) || "Inversión " + (index + 1),
        type: text(field(P, investment, ["t", "tipo", "type"], "")),
        currency,
        cost: round(cost),
        currentValue: round(value),
        costCRC: round(toCRC(P, cost, currency, rate)),
        currentValueCRC: round(toCRC(P, value, currency, rate)),
        returnTotal: ratio(result.total),
        annualizedReturn: result.annualized == null ? null : ratio(result.annualized),
        interestRate: round(field(P, investment, ["interestRate", "tasaInteresNeta", "tasaNeta"], 0)),
        monthlyIncomeCRC: round(incomeResult.monthly)
      };
    });
    const assetsList = list(collections.assets).map((asset, index) => {
      const currency = currencyOf(P, asset);
      const cost = number(field(P, asset, ["cost", "costo"], 0));
      const value = number(field(P, asset, ["val", "value", "valor"], 0));
      return {
        id: text(asset.id || "asset-" + (index + 1)),
        name: nameOf(P, asset) || "Activo " + (index + 1),
        category: categoryOf(P, asset),
        currency,
        cost: round(cost),
        currentValue: round(value),
        costCRC: round(toCRC(P, cost, currency, rate)),
        currentValueCRC: round(toCRC(P, value, currency, rate))
      };
    });
    const liabilitiesList = list(collections.liabilities).map((liability, index) => {
      const currency = currencyOf(P, liability);
      const balance = number(field(P, liability, ["bal", "balance", "saldo"], 0));
      const payment = number(field(P, liability, ["pay", "payment", "cuota"], 0));
      return {
        id: text(liability.id || "liability-" + (index + 1)),
        name: nameOf(P, liability) || "Deuda " + (index + 1),
        category: categoryOf(P, liability),
        currency,
        balance: round(balance),
        payment: round(payment),
        balanceCRC: round(toCRC(P, balance, currency, rate)),
        paymentCRC: round(toCRC(P, payment, currency, rate)),
        due: text(field(P, liability, ["end", "termina", "due"], ""))
      };
    });
    return {
      version: 1,
      generatedAt,
      family: { id: text(source.familyId), name: text(source.familyName) },
      mode: source.mode === "demo" ? "demo" : "real",
      period: text(source.period),
      currency: "CRC",
      exchangeRate: rate,
      metrics,
      accounting: {
        budgetTotal: sourceAccounting.budgetTotal == null || sourceAccounting.budgetTotal === "" ? null : round(sourceAccounting.budgetTotal),
        categories,
        months
      },
      goals,
      projects,
      tasks,
      investments,
      assets: assetsList,
      liabilities: liabilitiesList
    };
  }

  function money(value) {
    return "CRC " + new Intl.NumberFormat("es-CR", { maximumFractionDigits: 0 }).format(number(value));
  }

  function percent(value) {
    return value == null ? "—" : new Intl.NumberFormat("es-CR", { maximumFractionDigits: 1 }).format(number(value) * 100) + "%";
  }

  function clean(value) {
    return text(value).replace(/\r?\n/g, " ").trim();
  }

  function toMarkdown(snapshot) {
    const lines = [
      "# Resumen de la familia " + clean(snapshot.family.name),
      "",
      "- Período: " + clean(snapshot.period || "No indicado"),
      "- Generado: " + clean(snapshot.generatedAt),
      "- Origen: " + (snapshot.mode === "demo" ? "Maqueta con datos de ejemplo" : "Datos reales de la familia"),
      "- Moneda de los importes: CRC · tasa de cambio US$1 = CRC " + new Intl.NumberFormat("es-CR").format(snapshot.exchangeRate),
      "",
      "## Métricas",
      "- Ingresos: " + money(snapshot.metrics.income),
      "- Gastos: " + money(snapshot.metrics.expenses),
      "- Balance: " + money(snapshot.metrics.balance),
      "- Tasa de ahorro: " + percent(snapshot.metrics.savingsRate),
      "- Activos: " + money(snapshot.metrics.assets),
      "- Pasivos: " + money(snapshot.metrics.liabilities),
      "- Patrimonio neto: " + money(snapshot.metrics.netWorth),
      "",
      "## Gastos por categoría"
    ];
    if (snapshot.accounting.categories.length) {
      snapshot.accounting.categories.forEach(category => {
        lines.push("- " + clean(category.name) + ": " + money(category.amount) + (category.budget == null ? "" : " / presupuesto " + money(category.budget)));
      });
    } else lines.push("- Sin gastos registrados para el período.");
    lines.push("", "## Objetivos");
    if (snapshot.goals.length) {
      snapshot.goals.forEach(goal => {
        lines.push("- **" + clean(goal.name) + "** — " + money(goal.current) + " de " + money(goal.target) + " (" + percent(goal.progress) + ") · " + clean(goal.status) + (goal.due ? " · Meta: " + clean(goal.due) : ""));
      });
    } else lines.push("- No hay objetivos registrados.");
    lines.push("", "## Proyectos");
    if (snapshot.projects.length) {
      snapshot.projects.forEach(project => {
        lines.push("- **" + clean(project.name) + "** — " + clean(project.status || "Sin estado") + " · Ingreso mensual " + money(project.monthlyIncome) + " · Ahorro esperado " + money(project.expectedSavings) + (project.nextStep ? " · Siguiente paso: " + clean(project.nextStep) : ""));
      });
    } else lines.push("- No hay proyectos registrados.");
    const pending = snapshot.tasks.filter(task => !task.done);
    lines.push("", "## Tareas pendientes");
    if (pending.length) {
      pending.forEach(task => {
        lines.push("- " + clean(task.title) + (task.responsibles.length ? " · Responsable: " + clean(task.responsibles.join(", ")) : "") + (task.due ? " · Vence: " + clean(task.due) : ""));
      });
    } else lines.push("- No hay tareas pendientes.");
    lines.push(
      "",
      "## Patrimonio y deuda",
      "- Valor de inversiones: " + money(snapshot.metrics.investmentValue),
      "- Ingreso mensual proyectado de proyectos e inversiones: " + money(snapshot.metrics.monthlyProjectIncome),
      "- Ahorro esperado de proyectos: " + money(snapshot.metrics.expectedSavings),
      "",
      "_Resumen manual generado por Faminanzas. No incluye transacciones individuales ni datos de contacto._"
    );
    return lines.join("\n");
  }

  function fileName(snapshot, extension) {
    const period = text(snapshot.period || "resumen").replace(/[^0-9A-Za-z-]/g, "-");
    return "resumen-familia-" + period + "." + (extension === "md" ? "md" : "json");
  }

  return { build, toMarkdown, fileName };
});
