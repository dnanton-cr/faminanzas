// Datos reales de las vistas de la familia y edición reservada a administradores.
// La maqueta sigue usando los arreglos locales; una sesión real nunca recurre a ellos
// como respaldo si Firestore falla o la membresía no está activa.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FaminanzasProjects = api;
})(typeof self !== "undefined" ? self : globalThis, function (root) {
  const Access = root.FaminanzasAccess;

  const SECTIONS = {
    objetivos: { collection: "objetivos", key: "GOALS", label: "objetivos" },
    inversiones: { collection: "inversiones", key: "INV", label: "inversiones" },
    activos: { collection: "activos", key: "ASSETS", label: "activos" },
    pasivos: { collection: "pasivos", key: "LIAB", label: "pasivos" },
    clientes: { collection: "clientes", key: "CRM", label: "clientes" },
    proyectos: { collection: "proyectos", key: "PROJ", label: "proyectos" },
    tareas: { collection: "tareas", key: "TASKS", label: "tareas" },
    reglas: { collection: "reglas", key: "RULES", label: "reglas automáticas" },
    personas: { collection: "personas", key: "PEOPLE", label: "personas" }
  };

  const CURRENCIES = [["CRC", "₡ Colones"], ["USD", "US$ Dólares"]];
  const ASSET_CATEGORIES = ["Inmuebles", "Vehículos", "Inmueble", "Vehículo", "Casa", "Lote", "Negocio", "Liquidez", "Efectivo y cuentas", "Inversiones", "Bicicleta", "Electrodoméstico", "Otro"];
  const LIABILITY_CATEGORIES = ["Hipoteca", "Préstamo", "Tarjeta de crédito", "Otros"];
  const RECORD_DATE_LOCATION_FIELDS = [
    { key: "acquisitionDate", aliases: ["fechaAdquisicion", "fecha_adquisicion", "adquisicion", "adquisicionFecha", "dateAcquired", "adquisitionDate"], label: "Fecha de adquisición", type: "date" },
    { key: "location", aliases: ["ubicacion", "ubicacionActivo", "place"], label: "Ubicación", type: "text" }
  ];
  const RECORD_ID_FIELDS = [
    { key: "assetNumber", aliases: ["numeroActivo", "numero_de_activo", "assetId", "reference"], label: "Número de activo / referencia", type: "text" },
    { key: "barcode", aliases: ["codigoBarras", "barCode", "codigo_barras", "bar_code"], label: "Código de barras", type: "text" },
    { key: "qr", aliases: ["qrCode", "codigoQR", "codigo_qr", "qr_code"], label: "Código QR", type: "text" }
  ];
  const USEFUL_LIFE_FIELD = { key: "usefulLife", aliases: ["vidaUtil", "vida_util", "usefulLifeYears", "lifeYears"], label: "Vida útil (años, para depreciación)", type: "number" };
  const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

  // Los documentos heredados de Faminanzas usan n/cat/val/bal; Gestion usa
  // name/category/value/balance. Se aceptan ambos sin migrar los datos existentes.
  function firstValue(item, keys, fallback) {
    if (item == null) return fallback;
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (owns(item, key) && item[key] !== undefined && item[key] !== null && item[key] !== "") return item[key];
    }
    return fallback;
  }

  function normalizeCurrency(value) {
    return String(value || "").trim().toUpperCase() === "USD" ? "USD" : "CRC";
  }

  function currencyOf(item) {
    if (typeof item === "string") return normalizeCurrency(item);
    return normalizeCurrency(firstValue(item, ["currency", "cur", "moneda"], "CRC"));
  }

  function categoryOf(item) {
    return String(firstValue(item, ["cat", "category", "categoria"], "") || "").trim();
  }

  function nameOf(item) {
    return String(firstValue(item, ["n", "name", "nombre", "title"], "") || "");
  }

  function notesOf(item) {
    return String(firstValue(item, ["notes", "comentario", "comment", "notas"], "") || "");
  }

  function memorableDatesOf(item) {
    const raw = firstValue(item, ["memorableDates", "fechasMemorables", "fechas", "dates"], []);
    const entries = Array.isArray(raw) ? raw : String(raw || "").split(/\r?\n/);
    return entries.map(entry => {
      if (typeof entry === "string") return entry.trim();
      if (entry && typeof entry === "object") {
        return [entry.date || entry.fecha, entry.event || entry.evento || entry.title].filter(Boolean).join(" · ");
      }
      return "";
    }).filter(Boolean);
  }

  function textField(item, keys) {
    const value = firstValue(item, keys, "");
    return String(value == null ? "" : value).trim();
  }

  function acquisitionDateOf(item) {
    return textField(item, ["acquisitionDate", "fechaAdquisicion", "fecha_adquisicion", "adquisicion", "adquisicionFecha", "dateAcquired", "adquisitionDate"]);
  }

  function locationOf(item) {
    return textField(item, ["location", "ubicacion", "ubicacionActivo", "place"]);
  }

  function assetNumberOf(item) {
    return textField(item, ["assetNumber", "numeroActivo", "numero_de_activo", "assetId", "reference"]);
  }

  function barcodeOf(item) {
    return textField(item, ["barcode", "codigoBarras", "barCode", "codigo_barras", "bar_code"]);
  }

  function qrOf(item) {
    return textField(item, ["qr", "qrCode", "codigoQR", "codigo_qr", "qr_code"]);
  }

  function usefulLifeOf(item) {
    return numberOf(firstValue(item, ["usefulLife", "vidaUtil", "vida_util", "usefulLifeYears", "lifeYears"], 0));
  }

  function dateObject(value) {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
    const text = String(value || "").trim();
    if (!text) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
    if (match) {
      const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
      const date = new Date(year, month - 1, day);
      if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
      return date;
    }
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  // Estimación lineal simple, sin valor residual. Los importes se devuelven
  // en la misma moneda del costo; la vista se encarga de convertirlos.
  function depreciationOf(item, asOf) {
    const acquisition = dateObject(acquisitionDateOf(item));
    const end = dateObject(asOf === undefined ? new Date() : asOf);
    const life = usefulLifeOf(item);
    const cost = numberOf(firstValue(item, ["cost", "costo"], 0));
    if (!acquisition || !end || life <= 0 || cost <= 0) {
      return { calculable: false, accumulated: 0, annual: 0, bookValue: null, elapsedYears: 0, usefulLife: life };
    }
    const elapsedYears = Math.max(0, (end.getTime() - acquisition.getTime()) / 86400000 / 365.25);
    const annual = cost / life;
    const accumulated = Math.min(cost, annual * Math.min(elapsedYears, life));
    return { calculable: true, accumulated, annual, bookValue: Math.max(0, cost - accumulated), elapsedYears, usefulLife: life };
  }

  function maturityDateOf(item) {
    return textField(item, ["maturityDate", "fechaVencimiento", "fecha_vencimiento", "vencimiento", "maturity", "endDate"]);
  }

  function interestRateOf(item) {
    return numberOf(firstValue(item, ["interestRate", "tasaInteresNeta", "tasaNeta", "tasa_interes", "interestRateNet", "netInterestRate", "tasa"], 0));
  }

  function investmentActiveOf(item, asOf) {
    const end = dateObject(asOf === undefined ? new Date() : asOf);
    const acquisition = dateObject(acquisitionDateOf(item));
    const maturity = dateObject(maturityDateOf(item));
    if (end && acquisition && end < acquisition) return false;
    if (end && maturity && end > maturity) return false;
    return true;
  }

  function investmentReturnOf(item, asOf) {
    const cost = numberOf(firstValue(item, ["cost", "costo", "investment", "inversion"], 0));
    const value = numberOf(firstValue(item, ["val", "value", "valor", "currentValue"], 0));
    const total = cost > 0 ? (value - cost) / cost : 0;
    const acquisition = dateObject(acquisitionDateOf(item));
    const end = dateObject(asOf === undefined ? new Date() : asOf);
    let annualized = null;
    if (acquisition && end && cost > 0 && value >= 0) {
      const years = (end.getTime() - acquisition.getTime()) / 86400000 / 365.25;
      if (years > 0) annualized = Math.pow(value / cost, 1 / years) - 1;
    }
    return {
      cost, value, total, annualized,
      interestRate: interestRateOf(item),
      acquisitionDate: acquisitionDateOf(item), maturityDate: maturityDateOf(item)
    };
  }

  function investmentIncomeOf(item, asOf, rate) {
    const active = investmentActiveOf(item, asOf);
    const currency = currencyOf(item);
    const cost = toCRC(numberOf(firstValue(item, ["cost", "costo", "investment", "inversion"], 0)), currency, rate);
    const dividends = toCRC(numberOf(firstValue(item, ["dividendos", "dividends", "ingresosMes", "monthlyIncome"], 0)), currency, rate);
    const interest = active ? cost * (interestRateOf(item) / 100) / 12 : 0;
    return { active, cost, dividends: active ? dividends : 0, interest, monthly: active ? dividends + interest : 0 };
  }

  function logsOf(item) {
    const value = firstValue(item, ["logs", "mantenimientos", "maintenance"], []);
    return Array.isArray(value) ? value : [];
  }

  function numberOf(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }

  function rateOrDefault(rate) {
    const value = Number(rate);
    return Number.isFinite(value) && value > 0 ? value : 510;
  }

  function currencyValue(value) {
    return normalizeCurrency(value && typeof value === "object" ? currencyOf(value) : value);
  }

  function toCRC(amount, currency, rate) {
    const value = numberOf(amount);
    return currencyValue(currency) === "USD" ? value * rateOrDefault(rate) : value;
  }

  function fromCRC(amount, currency, rate) {
    const value = numberOf(amount);
    return currencyValue(currency) === "USD" ? value / rateOrDefault(rate) : value;
  }

  function convert(amount, fromCurrency, toCurrency, rate) {
    if (currencyValue(fromCurrency) === currencyValue(toCurrency)) return numberOf(amount);
    return fromCRC(toCRC(amount, fromCurrency, rate), toCurrency, rate);
  }

  function logCurrency(log, asset) {
    return normalizeCurrency(firstValue(log, ["currency", "cur", "moneda"], currencyOf(asset)));
  }

  // Las categorías nuevas se guardan en cada documento y aparecen automáticamente
  // en las listas siguientes y en el reporte, sin necesidad de una migración.
  function categoryOptions(section, source) {
    const defaults = section === "pasivos" ? LIABILITY_CATEGORIES : ASSET_CATEGORIES;
    const rows = source || (hasSection(section) ? items(section).concat(items(section === "activos" ? "pasivos" : "activos")) : []);
    const seen = new Set(defaults);
    const custom = [];
    rows.forEach(item => {
      const category = categoryOf(item);
      if (category && !seen.has(category)) {
        seen.add(category);
        custom.push(category);
      }
    });
    custom.sort((a, b) => a.localeCompare(b, "es"));
    return defaults.concat(custom);
  }

  function hasSection(section) {
    return Object.prototype.hasOwnProperty.call(SECTIONS, section);
  }

  // Las personas y los proyectos se guardan por id. Los códigos y nombres
  // heredados siguen apareciendo como opciones para no perder referencias.
  function personKey(person) {
    const value = firstValue(person, ["code", "id", "n", "name", "nombre", "title"], "");
    return String(value == null ? "" : value);
  }

  function personName(person) {
    return nameOf(person) || personKey(person);
  }

  function personRole(person) {
    return textField(person, ["r", "rol", "role", "relacion", "relationship"]);
  }

  function memberItems() {
    return memberDirectory;
  }

  function memberKey(member) {
    return textField(member, ["uid", "memberUid", "id"]);
  }

  function memberName(member) {
    return nameOf(member) || memberEmail(member) || memberKey(member);
  }

  function memberRole(member) {
    return textField(member, ["role", "rol", "r"]);
  }

  function memberEmail(member) {
    return textField(member, ["email", "correo", "mail"]);
  }

  function personMemberUid(person) {
    return textField(person, ["memberUid", "uid", "memberId", "miembroUid"]);
  }

  function personKind(person) {
    if (personMemberUid(person)) return "member";
    const kind = textField(person, ["kind", "tipo", "type"]);
    return kind === "member" || kind === "external" ? kind : "";
  }

  function personByKey(key) {
    const wanted = String(key == null ? "" : key).trim();
    return items("personas").find(person =>
      personKey(person) === wanted || personName(person) === wanted || String(person.id || "") === wanted
    ) || null;
  }

  function memberUidForAssignment(who, fallback) {
    const person = personByKey(who);
    if (person) return personMemberUid(person);
    const member = memberItems().find(entry => memberKey(entry) === String(who || ""));
    if (member) return memberKey(member);
    return String(who || "").trim() ? "" : String(fallback || "");
  }

  function memberFieldOptions(field, item) {
    const current = String(fieldValue(field, item) || "");
    const seen = new Set();
    const options = [];
    memberItems().forEach(member => {
      const value = memberKey(member);
      if (!value || seen.has(value)) return;
      seen.add(value);
      const role = memberRole(member), email = memberEmail(member);
      options.push({ value, label: memberName(member) + (role ? " · " + role : "") + (email ? " · " + email : "") });
    });
    if (current && !seen.has(current)) options.push({ value: current, label: current });
    return { current, options };
  }

  function projectIdOf(item) {
    return textField(item, ["projectId", "proj", "project", "proyecto"]);
  }

  function projectOptions() {
    return items("proyectos").map(project => ({
      value: String(project.id),
      label: nameOf(project) || String(project.id)
    }));
  }

  function personFieldOptions(field, item) {
    const raw = fieldValue(field, item);
    const current = field.type === "people"
      ? (Array.isArray(raw) ? raw : String(raw || "").split(","))
      : [raw];
    const seen = new Set();
    const options = [];
    items("personas").forEach(person => {
      const value = personKey(person);
      const role = personRole(person);
      if (!value || seen.has(value)) return;
      seen.add(value);
      options.push({ value, label: personName(person) + (role ? " · " + role : "") });
    });
    if (field.memberOptions) {
      const linked = new Set(items("personas").map(personMemberUid).filter(Boolean));
      memberItems().forEach(member => {
        const value = memberKey(member);
        if (!value || seen.has(value) || linked.has(value) || member.active === false) return;
        seen.add(value);
        options.push({ value, label: memberName(member) + " · miembro de la familia" });
      });
    }
    current.forEach(value => {
      const key = String(value == null ? "" : value).trim();
      if (key && !seen.has(key)) {
        seen.add(key);
        options.push({ value: key, label: key });
      }
    });
    return options;
  }

  function projectFieldOptions(field, item) {
    let current = String(fieldValue(field, item) || "");
    const options = projectOptions();
    const match = options.find(option => option.label === current);
    if (match) current = match.value;
    if (current && !options.some(option => option.value === current)) {
      options.push({ value: current, label: current });
    }
    return { current, options };
  }

  function goalKindOf(item) {
    const valid = ["savings", "income", "expense"];
    for (const key of ["kind", "tipo", "type"]) {
      const kind = textField(item, [key]);
      if (valid.indexOf(kind) >= 0) return kind;
    }
    return "savings";
  }

  function goalExpenseOf(item) {
    const target = numberOf(firstValue(item, ["target", "meta", "monto", "amount", "pending"], 0));
    const paid = numberOf(firstValue(item, ["cur", "actual", "pagado", "paid"], 0));
    return Math.max(0, target - paid);
  }

  function goalIncomeOf(item) {
    const pace = firstValue(item, ["pace"], null);
    const monthlyPace = numberOf(pace);
    if (monthlyPace !== 0) return monthlyPace;
    return numberOf(firstValue(item, ["cur", "actual", "montoMensual", "monthlyIncome"], 0));
  }

  // Los campos financieros son opcionales. Los objetivos vinculados de gasto e
  // ingreso se suman a los campos base del proyecto, sin duplicar sus importes.
  function projectFinancials(project, goals) {
    if (project && (project.budget || (project.categoriasMensuales && project.pagosSemestrales))) {
      return { investment: 0, income: 0, current: 0, pendingBase: 0, pendingGoals: 0, pending: 0,
        monthlyBase: 0, incomeFromGoals: 0, monthlyIncome: 0, months: 0, savingsTarget: 0,
        result: 0, expectedSavings: 0, projectedIncome: 0, totalExpected: 0, budget: true };
    }
    const linked = Array.isArray(goals) ? goals : [];
    const investment = numberOf(firstValue(project, ["inv", "inversion", "investment", "invest"], 0));
    const income = numberOf(firstValue(project, ["ing", "ingresos", "income", "incomeAccumulated"], 0));
    const current = numberOf(firstValue(project, ["v1", "valorActual", "currentValue", "value"], 0));
    const pendingBase = numberOf(firstValue(project, ["pending", "gastosPendientes", "pendingExpenses"], 0));
    const monthlyBase = numberOf(firstValue(project, ["monthlyIncome", "ingresoMensual", "incomeMonthly"], 0));
    const pendingGoals = linked.filter(goal => goalKindOf(goal) === "expense").reduce((total, goal) => total + goalExpenseOf(goal), 0);
    const incomeFromGoals = linked.filter(goal => goalKindOf(goal) === "income").reduce((total, goal) => total + goalIncomeOf(goal), 0);
    const pending = pendingBase + pendingGoals;
    const monthlyIncome = monthlyBase + incomeFromGoals;
    const months = Math.max(0, numberOf(firstValue(project, ["incomeMonths", "mesesIngreso", "incomeProjectionMonths"], 12)));
    const savingsTarget = numberOf(firstValue(project, ["saveTarget", "ahorroEsperado", "expectedSavings"], 0));
    const result = income + current - investment - pending;
    const expectedSavings = savingsTarget > 0 ? savingsTarget : result;
    const projectedIncome = monthlyIncome * months;
    return {
      investment, income, current, pendingBase, pendingGoals, pending,
      monthlyBase, incomeFromGoals, monthlyIncome, months, savingsTarget,
      result, expectedSavings, projectedIncome,
      totalExpected: expectedSavings + projectedIncome
    };
  }

  // Los formularios editan un documento por elemento. Los campos que no aparecen
  // aquí se conservan al guardar para no romper membresías o datos heredados.
  const SCHEMAS = {
    objetivos: [
      { key: "n", label: "Nombre", type: "text", required: true },
      { key: "h", label: "Plazo", type: "select", options: [["s", "Corto plazo"], ["l", "Largo plazo"]], default: "s" },
      { key: "dyn", label: "Cálculo automático", type: "select", options: [["", "Manual"], ["nw", "Patrimonio neto"], ["passive", "Ingreso pasivo"]], default: "" },
      { key: "kind", aliases: ["tipo", "type"], aliasValues: ["savings", "income", "expense"], label: "Tipo de objetivo", type: "select", options: [["savings", "Ahorro"], ["income", "Ingreso mensual"], ["expense", "Gasto por realizar"]], default: "savings" },
      { key: "who", aliases: ["responsable", "owner"], label: "Personas responsables", type: "people", default: [] },
      { key: "projectId", aliases: ["proj", "project", "proyecto"], label: "Proyecto vinculado", type: "project" },
      { key: "cur", label: "Valor actual o ingreso pasivo (CRC)", type: "number", default: 0 },
      { key: "target", label: "Meta (CRC)", type: "number", required: true, default: 0 },
      { key: "due", label: "Fecha o año", type: "text", default: "" },
      { key: "months", label: "Meses restantes", type: "number", default: 0 },
      { key: "pace", label: "Ritmo mensual (CRC)", type: "number", default: 0 },
      { key: "manual", label: "Permitir aportes manuales", type: "checkbox", default: true }
    ],
    inversiones: [
      { key: "n", aliases: ["name", "nombre", "title"], label: "Inversión", type: "text", required: true },
      { key: "t", aliases: ["tipo", "type"], label: "Tipo de activo", type: "text" },
      { key: "acquisitionDate", aliases: ["fechaAdquisicion", "fecha_adquisicion", "adquisicion", "dateAcquired"], label: "Fecha de adquisición", type: "date" },
      { key: "maturityDate", aliases: ["fechaVencimiento", "fecha_vencimiento", "vencimiento", "maturity", "endDate"], label: "Fecha de vencimiento", type: "date" },
      { key: "cost", aliases: ["costo", "investment", "inversion"], label: "Costo", type: "number", default: 0 },
      { key: "val", aliases: ["value", "valor", "currentValue"], label: "Valor actual", type: "number", default: 0 },
      { key: "currency", aliases: ["cur", "moneda"], label: "Moneda", type: "select", options: CURRENCIES, default: "CRC" },
      { key: "interestRate", aliases: ["tasaInteresNeta", "tasaNeta", "tasa_interes", "interestRateNet", "netInterestRate", "tasa"], label: "Tasa de interés neta (% anual)", type: "number", default: 0 },
      { key: "dividendos", aliases: ["dividends", "ingresosMes", "monthlyIncome"], label: "Dividendos u otros ingresos del mes", type: "number", default: 0 },
      { key: "notes", aliases: ["comentario", "comment", "notas"], label: "Comentario", type: "textarea" }
    ],
    activos: [
      { key: "n", aliases: ["name", "nombre"], label: "Activo", type: "text", required: true },
      { key: "cat", aliases: ["category", "categoria"], label: "Categoría", type: "category", list: "asset-category-options", default: "", placeholder: "Elige o escribe una categoría" },
      { key: "details", aliases: ["detalles"], label: "Datos (placa, modelo, año, ubicación…)", type: "text" },
      ...RECORD_DATE_LOCATION_FIELDS,
      { key: "cost", aliases: ["costo"], label: "Costo de compra", type: "number", default: 0 },
      { key: "val", aliases: ["value", "valor"], label: "Valor de mercado actual", type: "number", default: 0 },
      USEFUL_LIFE_FIELD,
      ...RECORD_ID_FIELDS,
      { key: "currency", aliases: ["cur", "moneda"], label: "Moneda del costo y del valor", type: "select", options: CURRENCIES, default: "CRC" },
      { key: "notes", aliases: ["comentario", "comment", "notas"], label: "Comentario", type: "textarea" }
    ],
    pasivos: [
      { key: "n", aliases: ["name", "nombre"], label: "Deuda", type: "text", required: true },
      { key: "cat", aliases: ["category", "categoria"], label: "Categoría", type: "category", list: "liability-category-options", default: "", placeholder: "Elige o escribe una categoría" },
      ...RECORD_DATE_LOCATION_FIELDS,
      ...RECORD_ID_FIELDS,
      { key: "bal", aliases: ["balance", "saldo"], label: "Saldo pendiente", type: "number", default: 0 },
      { key: "pay", aliases: ["payment", "cuota"], label: "Cuota mensual", type: "number", default: 0 },
      { key: "currency", aliases: ["cur", "moneda"], label: "Moneda del saldo y de la cuota", type: "select", options: CURRENCIES, default: "CRC" },
      { key: "payDay", label: "Día de pago (1 a 31, opcional)", type: "number" },
      { key: "end", aliases: ["termina"], label: "Termina", type: "text" },
      { key: "notes", aliases: ["comentario", "comment", "notas"], label: "Comentario", type: "textarea" }
    ],
    clientes: [
      { key: "n", aliases: ["name", "nombre", "title"], label: "Nombre", type: "text", required: true },
      { key: "rel", aliases: ["relacion", "relationship"], label: "Relación", type: "text" },
      { key: "tipo", aliases: ["category", "categoria"], label: "Tipo", type: "text" },
      { key: "projectId", aliases: ["proj", "project", "proyecto"], label: "Proyecto", type: "project" },
      { key: "etapa", aliases: ["stage", "estado"], label: "Etapa", type: "text" },
      { key: "next", aliases: ["proximoPaso"], label: "Próximo paso", type: "text" },
      { key: "date", aliases: ["fecha"], label: "Fecha", type: "text" },
      { key: "who", aliases: ["responsable", "owner"], label: "Responsable", type: "person" },
      { key: "email", aliases: ["correo", "mail"], label: "Correo", type: "text" },
      { key: "phone", aliases: ["telefono", "telephone"], label: "Teléfono", type: "text" },
      { key: "location", aliases: ["ubicacion", "address", "direccion"], label: "Ubicación / dirección", type: "text" },
      { key: "contact", aliases: ["contacto"], label: "Otro contacto", type: "text" },
      { key: "memorableDates", aliases: ["fechasMemorables", "fechas", "dates"], label: "Fechas memorables (una por línea)", type: "textarea", rows: 3, placeholder: "2027-02-14 · Aniversario" },
      { key: "notes", aliases: ["comentario", "comment", "notas"], label: "Comentario", type: "textarea" }
    ],
    proyectos: [
      { key: "n", label: "Proyecto", type: "text", required: true },
      { key: "t", label: "Tipo", type: "text" },
      { key: "inv", label: "Inversión inicial (CRC)", type: "number", default: 0 },
      { key: "ing", label: "Ingreso acumulado (CRC)", type: "number", default: 0 },
      { key: "v0", label: "Valor original (CRC)", type: "number", default: 0 },
      { key: "v1", label: "Valor actual (CRC)", type: "number", default: 0 },
      { key: "st", label: "Estado", type: "text" },
      { key: "owner", aliases: ["responsable", "ownerId", "responsableId"], label: "Responsable", type: "person", memberOptions: true },
      { key: "team", label: "Integrantes", type: "people", default: [] },
      { key: "pending", aliases: ["gastosPendientes", "pendingExpenses"], label: "Otros gastos por realizar (CRC)", type: "number", default: 0 },
      { key: "saveTarget", aliases: ["ahorroEsperado", "expectedSavings"], label: "Ahorro esperado (CRC, opcional)", type: "number", default: 0 },
      { key: "monthlyIncome", aliases: ["ingresoMensual", "incomeMonthly"], label: "Ingreso mensual base (CRC)", type: "number", default: 0 },
      { key: "incomeMonths", aliases: ["mesesIngreso", "incomeProjectionMonths"], label: "Meses de proyección del ingreso", type: "number", default: 12 },
      { key: "next", label: "Siguiente paso", type: "text" }
    ],
    tareas: [
      { key: "t", label: "Tarea", type: "text", required: true },
      { key: "who", aliases: ["responsable", "owner"], label: "Responsable", type: "person" },
      { key: "projectId", aliases: ["proj", "project", "proyecto"], label: "Proyecto", type: "project" },
      { key: "due", label: "Vence", type: "text" },
      { key: "reminder", aliases: ["recordatorio"], label: "Recordatorio", type: "text" },
      { key: "done", label: "Completada", type: "checkbox", default: false }
    ],
    personas: [
      { key: "n", aliases: ["name", "nombre", "title"], label: "Nombre", type: "text", required: true },
      { key: "memberUid", aliases: ["memberId", "miembroUid", "uid"], label: "Miembro de la familia", type: "member" },
      { key: "kind", aliases: ["tipo", "type"], aliasValues: ["member", "external"], label: "Tipo de persona", type: "select", options: [["external", "Externa"], ["member", "Miembro de la familia"]], default: "external" },
      { key: "r", aliases: ["rol", "role", "relacion", "relationship"], label: "Rol o relación", type: "text" },
      { key: "email", aliases: ["correo", "mail"], label: "Correo", type: "text" },
      { key: "phone", aliases: ["telefono", "telephone"], label: "Teléfono", type: "text" },
      { key: "location", aliases: ["ubicacion", "address", "direccion"], label: "Ubicación / dirección", type: "text" },
      { key: "contact", aliases: ["contacto"], label: "Otro contacto (opcional)", type: "text" },
      { key: "notes", aliases: ["comentario", "comment", "notas"], label: "Comentario", type: "textarea" }
    ],
    reglas: [
      { key: "n", label: "Regla", type: "text", required: true },
      { key: "d", label: "Descripción", type: "textarea" },
      { key: "last", label: " Última ejecución", type: "text" },
      { key: "on", label: "Activa", type: "checkbox", default: true }
    ]
  };

  let bound = null;
  let currentUser = null;
  let mode = "demo"; // demo | loading | real | error
  let loadError = null;
  let generation = 0;
  let lastAccessKey = null;
  let db = null;
  let memberDirectory = [];
  let memberDirectoryDemo = [];
  let memberLoadError = null;

  function clone(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function notify() {
    if (typeof root.faminanzasRender === "function") root.faminanzasRender();
  }

  function toast(message) {
    if (typeof root.faminanzasToast === "function") root.faminanzasToast(message);
  }

  function normalizeItems(section, items) {
    return (Array.isArray(items) ? items : []).map((item, index) => {
      const value = Object.assign({}, clone(item) || {});
      if (!value.id && section === "members" && value.uid) value.id = value.uid;
      if (!value.id) value.id = section + "-" + (index + 1);
      return value;
    });
  }

  function replace(section, items) {
    if (!bound || !hasSection(section) || !bound[section]) return;
    const target = bound[section].ref;
    const next = normalizeItems(section, items);
    target.splice(0, target.length, ...next);
  }

  function clearReal() {
    Object.keys(SECTIONS).forEach(section => replace(section, []));
    memberDirectory = [];
  }

  function restoreDemo() {
    if (!bound) return;
    Object.keys(bound).forEach(section => replace(section, bound[section].demo));
    memberDirectory = clone(memberDirectoryDemo);
    memberLoadError = null;
    mode = "demo";
    loadError = null;
    db = null;
  }

  function canRead(user) {
    if (!user || !user.familyId) return false;
    if (Access) return Access.canRead(user);
    return user.active !== false && !user.isDemo && ["reader", "editor", "admin"].indexOf(user.role) !== -1;
  }

  function accessKey(user) {
    if (!user) return "demo";
    return [user.uid || "", user.familyId || "", user.storedRole || user.role || "", !!user.isDemo, user.active !== false].join("|");
  }

  function currentSessionKey() {
    return accessKey(currentUser || root.faminanzasUser);
  }

  function memberResult(snapshot) {
    const docs = snapshot.docs || (snapshot.exists ? [snapshot] : []);
    return {
      section: "__members",
      items: docs.map(doc => Object.assign({ uid: doc.id }, doc.data() || {}, { id: doc.id }))
    };
  }

  function loadMemberDirectory(database, fid, user) {
    if (!user.uid) return Promise.resolve({ section: "__members", items: [] });
    const ref = database.collection("families").doc(fid).collection("members");
    // Los administradores necesitan el directorio para vincular personas. Los
    // demás roles solo leen su propia membresía, que ya autorizó el acceso.
    const request = Access && Access.canAdmin(user) ? ref.get() : ref.doc(user.uid).get();
    return request.then(memberResult);
  }

  function applyUser(user, force) {
    const key = accessKey(user);
    if (!force && key === lastAccessKey) return;
    lastAccessKey = key;
    invalidateModal();
    const expectedGeneration = ++generation;
    loadError = null;
    memberLoadError = null;

    if (!canRead(user) || (Access && Access.isDemo(user))) {
      currentUser = null;
      restoreDemo();
      notify();
      return;
    }

    currentUser = user;
    mode = "loading";
    clearReal();
    notify();

    if (!root.firebase || typeof root.firebase.firestore !== "function") {
      mode = "error";
      loadError = new Error("Firestore no está disponible");
      notify();
      return;
    }

    const fid = user.familyId;
    Promise.resolve().then(() => {
      db = root.firebase.firestore();
      const requests = Object.keys(SECTIONS).map(section =>
        db.collection("families").doc(fid).collection(SECTIONS[section].collection).get()
          .then(snapshot => ({
            section,
            items: snapshot.docs.map(doc => Object.assign({}, doc.data() || {}, { id: doc.id }))
          }))
      );
      requests.push(loadMemberDirectory(db, fid, user).catch(error => ({ section: "__members", items: [], error })));
      return Promise.all(requests);
    }).then(results => {
      if (expectedGeneration !== generation) return;
      results.forEach(result => {
        if (result.section === "__members") {
          memberDirectory = normalizeItems("members", result.items);
          if (result.error) memberLoadError = result.error;
          return;
        }
        replace(result.section, result.items);
      });
      mode = "real";
      notify();
    }).catch(error => {
      if (expectedGeneration !== generation) return;
      clearReal();
      mode = "error";
      loadError = error;
      notify();
    });
  }

  function bind(data) {
    bound = {};
    memberDirectory = normalizeItems("members", data && Array.isArray(data.MEMBERS) ? data.MEMBERS : []);
    memberDirectoryDemo = clone(memberDirectory);
    memberLoadError = null;
    Object.keys(SECTIONS).forEach(section => {
      const ref = data && data[SECTIONS[section].key];
      if (!Array.isArray(ref)) throw new Error("Falta el arreglo de datos para " + section);
      const initial = normalizeItems(section, ref);
      bound[section] = { ref, demo: clone(initial) };
      replace(section, initial);
    });
    lastAccessKey = null;
    applyUser(root.faminanzasUser || { role: "demo", isDemo: true, familyId: null }, true);
  }

  function items(section) {
    return bound && hasSection(section) && bound[section] ? bound[section].ref : [];
  }

  function getItem(section, id) {
    return items(section).find(item => String(item.id) === String(id)) || null;
  }

  function canEdit(section) {
    if (!hasSection(section) || !bound) return false;
    // En la maqueta los cambios son locales y explícitamente no se envían.
    // En una sesión real, estas secciones son exclusivamente de administradores.
    if (mode === "demo") return true;
    return mode === "real" && !!currentUser && !!Access && Access.canAdmin(currentUser);
  }

  function permissionError() {
    const error = new Error("Solo un administrador de la familia puede editar estos datos");
    error.code = "permission-denied";
    return error;
  }

  function defaultItem(section) {
    const item = {};
    (SCHEMAS[section] || []).forEach(field => {
      if (Object.prototype.hasOwnProperty.call(field, "default")) item[field.key] = clone(field.default);
      else if (field.type === "checkbox") item[field.key] = false;
      else if (field.type === "number") item[field.key] = 0;
      else if (field.type === "people") item[field.key] = [];
      else item[field.key] = "";
    });
    if (section === "activos" && !owns(item, "logs")) item.logs = [];
    return item;
  }

  function itemLabel(item) {
    return nameOf(item) || item.t || item.title || item.id;
  }

  function managerButton(section, label) {
    if (!canEdit(section)) return "";
    return '<button type="button" class="btn sm" data-project-action="manage" data-section="' + esc(section) + '">' + esc(label) + "</button>";
  }

  function statusHTML() {
    if (mode === "loading") {
      return '<div class="card"><h2>Cargando datos de la familia…</h2><p class="sub">Leyendo objetivos, inversiones y el resto de la información real.</p></div>';
    }
    if (mode === "error") {
      return '<div class="card"><h2>No se pudieron cargar los datos de la familia</h2><p class="neg">' + esc(loadError && loadError.message ? loadError.message : loadError) + '</p><div class="stack" style="margin-top:12px"><button type="button" class="btn primary" data-project-action="reload">Reintentar</button></div></div>';
    }
    return "";
  }

  function closeModal() {
    const modal = root.document && root.document.getElementById("modal");
    if (modal) modal.hidden = true;
    root.__faminanzasFormDraft = null;
  }

  function invalidateModal() {
    root.__faminanzasFormDraft = null;
    if (!root.document) return;
    const modal = root.document.getElementById("modal");
    const sheet = root.document.getElementById("sheet");
    if (sheet) sheet.innerHTML = "";
    if (modal) modal.hidden = true;
    const toast = root.document.getElementById("toast");
    if (toast) {
      toast.textContent = "";
      toast.classList.remove("on");
    }
  }

  function showModal(html) {
    if (!root.document) return;
    const modal = root.document.getElementById("modal");
    const sheet = root.document.getElementById("sheet");
    if (!modal || !sheet) return;
    sheet.innerHTML = html;
    modal.hidden = false;
    const close = sheet.querySelector('[data-project-action="close"]');
    if (close) close.focus();
  }

  function closeButton() {
    return '<button type="button" class="btn sm x" data-project-action="close">Cerrar</button>';
  }

  function openManager(section) {
    if (!canEdit(section)) {
      toast("Solo un administrador de la familia puede editar estos datos");
      return;
    }
    const rows = items(section).map(item =>
      '<div class="row"><span>' + esc(itemLabel(item)) + (personRole(item) ? ' · ' + esc(personRole(item)) : '') + '</span><span class="stack">' +
      '<button type="button" class="btn sm" data-project-action="edit" data-section="' + esc(section) + '" data-id="' + esc(item.id) + '">Editar</button>' +
      (section === "personas" ? '' : '<button type="button" class="btn sm" data-project-action="delete" data-section="' + esc(section) + '" data-id="' + esc(item.id) + '">Eliminar</button>') + '</span></div>'
    ).join("");
    showModal(closeButton() + '<h2 id="mt">Editar ' + esc(SECTIONS[section].label) + '</h2>' +
      '<p class="note">' + (section === "personas" ? ' Estas personas se usan como responsables en objetivos, proyectos y tareas. No se eliminan para conservar la trazabilidad.' : 'Los cambios de una sesión real se guardan en Firestore. En la maqueta solo cambian localmente.') + '</p>' +
      '<div class="list">' + (rows || '<p class="note">Todavía no hay elementos.</p>') + '</div>' +
      '<div class="stack"><button type="button" class="btn primary" data-project-action="new" data-section="' + esc(section) + '">+ Nuevo</button></div>');
  }

  function fieldValue(field, item) {
    return firstValue(item, [field.key].concat(field.aliases || []), item[field.key]);
  }

  function fieldHTML(field, item, section) {
    let value = fieldValue(field, item);
    if (field.key === "kind" && section === "personas" && personMemberUid(item)) value = "member";
    const required = field.required ? " required" : "";
    const label = esc(field.label);
    const placeholder = field.placeholder ? ' placeholder="' + esc(field.placeholder) + '"' : "";
    if (field.type === "checkbox") {
      return '<label class="fld" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" name="' + esc(field.key) + '"' + (value ? " checked" : "") + '> ' + label + '</label>';
    }
    if (field.type === "people" || field.type === "person") {
      const options = personFieldOptions(field, item);
      const manage = '<div><button type="button" class="btn sm" data-project-action="manage" data-section="personas" data-return-section="' + esc(section) + '" data-return-id="' + esc(item.id || "") + '">Gestionar personas</button></div>';
      if (field.type === "people") {
        const selected = (Array.isArray(value) ? value : String(value || "").split(",")).map(entry => String(entry).trim());
        const choices = options.map(option =>
          '<label class="chk" style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="' + esc(field.key) + '" value="' + esc(option.value) + '"' + (selected.indexOf(option.value) >= 0 ? " checked" : "") + '> <span>' + esc(option.label) + '</span></label>'
        ).join("");
        return '<div class="fld"><span>' + label + '</span><div class="stack">' + (choices || '<p class="note">Agregue personas para poder asignarlas.</p>') + '</div>' + manage + '</div>';
      }
      const current = String(value == null ? "" : value);
      const choices = options.map(option => '<option value="' + esc(option.value) + '"' + (current === option.value ? " selected" : "") + '>' + esc(option.label) + '</option>').join("");
      return '<label class="fld">' + label + '<select name="' + esc(field.key) + '"' + required + '><option value="">Sin responsable</option>' + choices + '</select></label>' + manage;
    }
    if (field.type === "member") {
      const memberField = memberFieldOptions(field, item);
      const choices = memberField.options.map(option => '<option value="' + esc(option.value) + '"' + (memberField.current === option.value ? " selected" : "") + '>' + esc(option.label) + '</option>').join("");
      return '<label class="fld">' + label + '<select name="' + esc(field.key) + '"><option value="">Sin vincular a un miembro</option>' + choices + '</select></label>';
    }
    if (field.type === "project") {
      const projectField = projectFieldOptions(field, item);
      const choices = projectField.options.map(option => '<option value="' + esc(option.value) + '"' + (projectField.current === option.value ? " selected" : "") + '>' + esc(option.label) + '</option>').join("");
      return '<label class="fld">' + label + '<select name="' + esc(field.key) + '"><option value="">Sin proyecto</option>' + choices + '</select></label>';
    }
    if (field.type === "select") {
      const options = (field.options || []).map(option => {
        const pair = Array.isArray(option) ? option : [option, option];
        return '<option value="' + esc(pair[0]) + '"' + (String(value == null ? "" : value) === String(pair[0]) ? " selected" : "") + '>' + esc(pair[1]) + '</option>';
      }).join("");
      return '<label class="fld">' + label + '<select name="' + esc(field.key) + '"' + required + '>' + options + '</select></label>';
    }
    if (field.type === "category") {
      const listId = field.list || "category-options";
      const options = categoryOptions(section).map(category =>
        '<option value="' + esc(category) + '"></option>'
      ).join("");
      return '<label class="fld">' + label + '<input type="text" name="' + esc(field.key) + '" list="' + esc(listId) + '" value="' + esc(value == null ? "" : value) + '"' + placeholder + required + '></label><datalist id="' + esc(listId) + '">' + options + '</datalist>';
    }
    if (field.type === "textarea") {
      const text = Array.isArray(value) ? value.join("\n") : value;
      return '<label class="fld">' + label + '<textarea name="' + esc(field.key) + '" rows="' + esc(field.rows || 3) + '"' + placeholder + required + '>' + esc(text) + '</textarea></label>';
    }
    const shown = field.array && Array.isArray(value) ? value.join(", ") : value;
    const type = field.type || "text";
    const step = type === "number" ? ' step="any"' : "";
    return '<label class="fld">' + label + '<input type="' + esc(type) + '" name="' + esc(field.key) + '" value="' + esc(shown == null ? "" : shown) + '"' + step + placeholder + required + '></label>';
  }

  function assignField(item, field, value) {
    item[field.key] = value;
    (field.aliases || []).forEach(alias => {
      // Si el documento ya usaba el alias, se actualiza también; así no queda
      // una categoría o moneda antigua coexistiendo con la nueva. Un `type`
      // legacy ajeno al catálogo de objetivos se conserva sin reescribirlo.
      if (!owns(item, alias)) return;
      const allowed = field.aliasValues || (field.key === "kind" ? ["savings", "income", "expense"] : null);
      if (allowed && allowed.indexOf(String(item[alias])) < 0) return;
      item[alias] = value;
    });
  }

  function openForm(section, id, preset) {
    if (!canEdit(section)) {
      toast("Solo un administrador de la familia puede editar estos datos");
      return;
    }
    const current = id ? getItem(section, id) : null;
    if (id && !current) {
      toast("Ese elemento ya no existe");
      return;
    }
    const item = id ? Object.assign({}, current, clone(preset || {})) : Object.assign(defaultItem(section), clone(preset || {}));
    const fields = (SCHEMAS[section] || []).map(field => fieldHTML(field, item, section)).join("");
    showModal(closeButton() + '<h2 id="mt">' + (id ? "Editar" : "Nuevo") + " " + esc(SECTIONS[section].label) + '</h2>' +
      '<form id="project-item-form" data-section="' + esc(section) + '" data-id="' + esc(id || "") + '" data-session="' + esc(currentSessionKey()) + '" class="grid" style="gap:12px">' + fields +
      '<div class="stack"><button type="submit" class="btn primary">Guardar</button><button type="button" class="btn" data-project-action="close">Cancelar</button></div></form>');
  }

  function draftFromForm(form) {
    const draft = {};
    (SCHEMAS[form.dataset.section] || []).forEach(field => {
      if (field.type === "people") {
        draft[field.key] = Array.from(form.querySelectorAll('input[name="' + field.key + '"]:checked')).map(input => input.value);
        return;
      }
      const input = form.elements[field.key];
      if (!input) return;
      if (field.type === "checkbox") draft[field.key] = input.checked;
      else if (field.type === "number") draft[field.key] = input.value === "" ? 0 : Number(input.value);
      else draft[field.key] = input.value;
    });
    return draft;
  }

  function readForm(form) {
    const section = form.dataset.section;
    const id = form.dataset.id || "";
    if (!hasSection(section)) throw new Error("Sección no válida");
    const current = id ? getItem(section, id) : null;
    if (id && !current) throw new Error("Ese elemento ya no existe");
    const item = Object.assign({}, current || defaultItem(section));
    if (id) item.id = id;
    (SCHEMAS[section] || []).forEach(field => {
      if (field.type === "people") {
        const selected = Array.from(form.querySelectorAll('input[name="' + field.key + '"]:checked')).map(input => input.value);
        assignField(item, field, selected);
        return;
      }
      const input = form.elements[field.key];
      if (!input) return;
      let value;
      if (field.type === "checkbox") value = input.checked;
      else if (field.type === "number") value = input.value === "" ? 0 : Number(input.value);
      else if (field.array) value = input.value.split(",").map(entry => entry.trim()).filter(Boolean);
      else value = input.value;
      assignField(item, field, value);
    });
    const missing = (SCHEMAS[section] || []).find(field => field.required && !String(item[field.key] == null ? "" : item[field.key]).trim());
    if (missing) throw new Error("Completa el campo " + missing.label);
    return { section, id, item };
  }

  const MAINTENANCE_SCHEMA = [
    { key: "date", aliases: ["fecha"], label: "Fecha", type: "date", required: true },
    { key: "desc", aliases: ["descripcion", "description"], label: "Qué se hizo", type: "text", required: true, placeholder: "Cambio de aceite, reparación del techo…" },
    { key: "provider", aliases: ["proveedor"], label: "Taller o proveedor", type: "text" },
    { key: "cost", aliases: ["costo", "monto", "amount"], label: "Costo", type: "number", default: 0 },
    { key: "currency", aliases: ["cur", "moneda"], label: "Moneda", type: "select", options: CURRENCIES, default: "CRC" },
    { key: "nextDue", aliases: ["proximoServicio"], label: "Próximo servicio (fecha)", type: "date" },
    { key: "nextNote", aliases: ["proximo"], label: "Qué toca", type: "text", placeholder: "Ej.: Revisión" }
  ];

  function localDate() {
    const now = new Date();
    const pad = value => String(value).padStart(2, "0");
    return now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
  }

  function maintenanceValues(asset, log) {
    const values = {
      date: localDate(), desc: "", provider: "", cost: 0,
      currency: currencyOf(asset), nextDue: "", nextNote: ""
    };
    const source = log || {};
    MAINTENANCE_SCHEMA.forEach(field => {
      const inherited = firstValue(source, [field.key].concat(field.aliases || []), null);
      if (inherited !== null) values[field.key] = inherited;
    });
    return values;
  }

  function openMaintenance(assetId, index) {
    if (!canEdit("activos")) {
      toast("Solo un administrador de la familia puede editar estos datos");
      return;
    }
    const asset = getItem("activos", assetId);
    if (!asset) {
      toast("Ese activo ya no existe");
      return;
    }
    const logs = logsOf(asset);
    const editing = index !== null && index !== undefined && String(index) !== "";
    const logIndex = editing ? Number(index) : -1;
    if (editing && (!Number.isInteger(logIndex) || !logs[logIndex])) {
      toast("Ese mantenimiento ya no existe");
      return;
    }
    const values = maintenanceValues(asset, editing ? logs[logIndex] : null);
    const fields = MAINTENANCE_SCHEMA.map(field => fieldHTML(field, values, "activos")).join("");
    showModal(closeButton() + '<h2 id="mt">' + (editing ? "Editar" : "Nuevo") + ' mantenimiento · ' + esc(nameOf(asset)) + '</h2>' +
      '<p class="note">Anota el trabajo realizado, su costo y el siguiente servicio, si aplica.</p>' +
      '<form id="maintenance-item-form" data-id="' + esc(asset.id) + '" data-index="' + (editing ? logIndex : "") + '" data-session="' + esc(currentSessionKey()) + '" class="grid" style="gap:12px">' + fields +
      '<div class="stack">' + (editing ? '<button type="button" class="btn danger" data-project-action="delete-maintenance" data-id="' + esc(asset.id) + '" data-index="' + logIndex + '">Eliminar</button>' : '') +
      '<button type="button" class="btn" data-project-action="close">Cancelar</button><button type="submit" class="btn primary">Guardar</button></div></form>');
  }

  function maintenanceFromForm(form) {
    const asset = getItem("activos", form.dataset.id);
    if (!asset) throw new Error("Ese activo ya no existe");
    const logs = logsOf(asset).map(item => clone(item));
    const editing = form.dataset.index !== "";
    const index = editing ? Number(form.dataset.index) : -1;
    if (editing && (!Number.isInteger(index) || !logs[index])) throw new Error("Ese mantenimiento ya no existe");
    const log = Object.assign({}, editing ? logs[index] : {});
    MAINTENANCE_SCHEMA.forEach(field => {
      const input = form.elements[field.key];
      if (!input) return;
      const value = field.type === "number" ? (input.value === "" ? 0 : Number(input.value)) : input.value;
      assignField(log, field, value);
    });
    if (!String(log.date || "").trim()) throw new Error("Completa el campo Fecha");
    if (!String(log.desc || "").trim()) throw new Error("Completa el campo Qué se hizo");
    if (editing) logs[index] = log;
    else logs.push(log);
    return { asset, logs, editing, index };
  }

  function saveMaintenance(asset, logs, message) {
    const updated = Object.assign({}, asset, { logs });
    // Conserva también el alias si el documento heredado lo utilizaba.
    ["mantenimientos", "maintenance"].forEach(alias => {
      if (owns(asset, alias)) updated[alias] = logs;
    });
    const session = currentSessionKey();
    return saveItem("activos", updated).then(saved => {
      if (!saved || currentSessionKey() !== session) return;
      closeModal();
      notify();
      toast(message || "Mantenimiento guardado");
    }).catch(error => {
      if (currentSessionKey() === session) toast(error.message || "No se pudo guardar");
    });
  }

  function removeMaintenance(assetId, index) {
    if (!canEdit("activos")) return toast("Solo un administrador de la familia puede editar estos datos");
    const asset = getItem("activos", assetId);
    const logs = asset ? logsOf(asset) : [];
    if (!asset || !logs[index]) return toast("Ese mantenimiento ya no existe");
    if (!root.confirm || !root.confirm("¿Eliminar este registro de mantenimiento?")) return;
    const next = logs.slice(0, index).concat(logs.slice(index + 1));
    saveMaintenance(asset, next, "Mantenimiento eliminado");
  }

  function normalizeForSave(section, item) {
    const value = clone(item);
    if (section === "personas") {
      const uid = textField(value, ["memberUid", "memberId", "miembroUid", "uid"]);
      value.memberUid = uid;
      if (uid) value.kind = "member";
      else if (value.kind === "member") value.kind = "external";
    }
    if (section === "tareas" || section === "clientes") {
      const responsible = value.who || value.responsable || value.owner || "";
      if (!value.who && responsible) value.who = responsible;
      value.memberUid = memberUidForAssignment(responsible, value.memberUid);
    }
    if (section === "proyectos") {
      const owner = String(value.owner || value.responsable || value.ownerId || value.responsableId || "");
      const person = items("personas").find(entry =>
        personKey(entry) === owner || personName(entry) === owner || String(entry.id || "") === owner
      );
      const linkedUid = person ? personMemberUid(person) : "";
      const isMember = memberItems().some(member => memberKey(member) === owner);
      value.ownerMemberUid = linkedUid || (isMember ? owner : "");
    }
    return value;
  }

  function saveItem(section, item) {
    if (!canEdit(section)) return Promise.reject(permissionError());
    if (!hasSection(section) || !item) return Promise.reject(new Error("Elemento no válido"));
    item = normalizeForSave(section, item);

    if (mode === "demo") {
      const value = clone(item);
      if (!value.id) value.id = section + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      const list = clone(items(section));
      const index = list.findIndex(entry => String(entry.id) === String(value.id));
      const saved = index >= 0 ? Object.assign({}, list[index], value) : value;
      if (index >= 0) list[index] = saved;
      else list.push(saved);
      replace(section, list);
      notify();
      return Promise.resolve(saved);
    }

    if (mode !== "real" || !db || !currentUser) return Promise.reject(permissionError());
    const expectedGeneration = generation;
    const expectedKey = accessKey(currentUser);
    const fid = currentUser.familyId;
    const data = clone(item);
    delete data.id;
    delete data._id;
    let ref;
    return Promise.resolve().then(() => {
      if (expectedGeneration !== generation || accessKey(currentUser) !== expectedKey) throw permissionError();
      ref = db.collection("families").doc(fid).collection(SECTIONS[section].collection).doc(item.id || undefined);
      return ref.set(data, { merge: true });
    }).then(() => {
      if (expectedGeneration !== generation || accessKey(currentUser) !== expectedKey) return null;
      const list = clone(items(section));
      const index = list.findIndex(entry => String(entry.id) === String(ref.id));
      const saved = Object.assign({}, index >= 0 ? list[index] : {}, data, { id: ref.id });
      if (index >= 0) list[index] = saved;
      else list.push(saved);
      replace(section, list);
      notify();
      return saved;
    });
  }

  function removeItem(section, id) {
    if (!canEdit(section)) return Promise.reject(permissionError());
    if (mode === "demo") {
      replace(section, items(section).filter(item => String(item.id) !== String(id)));
      notify();
      return Promise.resolve();
    }
    if (mode !== "real" || !db || !currentUser) return Promise.reject(permissionError());
    const expectedGeneration = generation;
    const expectedKey = accessKey(currentUser);
    const fid = currentUser.familyId;
    return Promise.resolve().then(() => {
      if (expectedGeneration !== generation || accessKey(currentUser) !== expectedKey) throw permissionError();
      return db.collection("families").doc(fid).collection(SECTIONS[section].collection).doc(id).delete();
    }).then(() => {
      if (expectedGeneration !== generation || accessKey(currentUser) !== expectedKey) return;
      replace(section, items(section).filter(item => String(item.id) !== String(id)));
      notify();
    });
  }

  function reload() {
    applyUser(currentUser || root.faminanzasUser, true);
  }

  if (root.document) {
    root.document.addEventListener("faminanzas-access-changed", event => applyUser(event.detail));
    root.document.addEventListener("faminanzas-role-ready", event => applyUser(event.detail));

    root.document.addEventListener("click", event => {
      const button = event.target.closest && event.target.closest("[data-project-action]");
      if (!button) return;
      const action = button.dataset.projectAction;
      const section = button.dataset.section;
      if (action === "close") closeModal();
      else if (action === "manage") {
        if (button.dataset.returnSection) {
          const form = root.document.getElementById("project-item-form");
          root.__faminanzasFormDraft = {
            section: button.dataset.returnSection,
            id: button.dataset.returnId || "",
            draft: form ? draftFromForm(form) : {}
          };
        }
        openManager(section);
      }
      else if (action === "new") openForm(section, "");
      else if (action === "new-goal") openForm("objetivos", "", { projectId: button.dataset.project || "" });
      else if (action === "edit") openForm(section, button.dataset.id);
      else if (action === "new-maintenance") openMaintenance(button.dataset.id);
      else if (action === "edit-maintenance") openMaintenance(button.dataset.id, button.dataset.index);
      else if (action === "delete-maintenance") removeMaintenance(button.dataset.id, Number(button.dataset.index));
      else if (action === "reload") reload();
      else if (action === "delete") {
        if (!canEdit(section)) return toast("Solo un administrador de la familia puede editar estos datos");
        if (!root.confirm || !root.confirm("¿Eliminar «" + itemLabel(getItem(section, button.dataset.id) || {}) + "»?")) return;
        const session = currentSessionKey();
        removeItem(section, button.dataset.id).then(() => {
          if (currentSessionKey() === session) openManager(section);
        }).catch(error => {
          if (currentSessionKey() === session) toast(error.message);
        });
      }
    });

    root.document.addEventListener("submit", event => {
      const form = event.target;
      if (!form || (form.id !== "project-item-form" && form.id !== "maintenance-item-form")) return;
      event.preventDefault();
      if (form.dataset.session !== currentSessionKey()) {
        closeModal();
        toast("La sesión cambió; abre de nuevo el editor con tu sesión actual");
        return;
      }
      try {
        if (form.id === "maintenance-item-form") {
          const data = maintenanceFromForm(form);
          saveMaintenance(data.asset, data.logs, data.editing ? "Mantenimiento actualizado" : "Mantenimiento guardado");
          return;
        }
        const data = readForm(form);
        const session = currentSessionKey();
        saveItem(data.section, data.item).then(saved => {
          if (!saved || currentSessionKey() !== session) return;
          const returnDraft = data.section === "personas" ? root.__faminanzasFormDraft : null;
          closeModal();
          notify();
          if (returnDraft) {
            openForm(returnDraft.section, returnDraft.id, returnDraft.draft);
            toast("Persona guardada. Continúa con el formulario original.");
          } else toast("Cambios guardados");
        }).catch(error => {
          if (currentSessionKey() === session) toast(error.message || "No se pudo guardar");
        });
      } catch (error) {
        toast(error.message);
      }
    });
  }

  return {
    SECTIONS, SCHEMAS, CURRENCIES, ASSET_CATEGORIES, LIABILITY_CATEGORIES,
    bind, items, getItem, canEdit, saveItem, removeItem, reload,
    sessionKey: currentSessionKey,
    status: () => mode, error: () => loadError, statusHTML, managerButton,
    openManager, openForm, openMaintenance,
    firstValue, currencyOf, normalizeCurrency, categoryOf, nameOf, notesOf, memorableDatesOf, logsOf,
    acquisitionDateOf, maturityDateOf, locationOf, assetNumberOf, barcodeOf, qrOf, usefulLifeOf, depreciationOf,
    investmentActiveOf, investmentReturnOf, investmentIncomeOf, interestRateOf,
    numberOf, toCRC, fromCRC, convert, logCurrency, categoryOptions,
    personKey, personName, personRole, projectIdOf, projectOptions, projectFinancials,
    goalKindOf, goalExpenseOf, goalIncomeOf,
    memberItems, memberKey, memberName, memberRole, memberEmail, personMemberUid, personKind,
    memberUidForAssignment, memberError: () => memberLoadError
  };
});
