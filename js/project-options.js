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
    reglas: { collection: "reglas", key: "RULES", label: "reglas automáticas" }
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

  // Los formularios editan un documento por elemento. Los campos que no aparecen
  // aquí se conservan al guardar para no romper membresías o datos heredados.
  const SCHEMAS = {
    objetivos: [
      { key: "n", label: "Nombre", type: "text", required: true },
      { key: "h", label: "Plazo", type: "select", options: [["s", "Corto plazo"], ["l", "Largo plazo"]], default: "s" },
      { key: "dyn", label: "Cálculo automático", type: "select", options: [["", "Manual"], ["nw", "Patrimonio neto"], ["passive", "Ingreso pasivo"]], default: "" },
      { key: "who", label: "Personas (códigos separados por coma)", type: "text", array: true, default: [] },
      { key: "cur", label: "Valor actual o ingreso pasivo (CRC)", type: "number", default: 0 },
      { key: "target", label: "Meta (CRC)", type: "number", required: true, default: 0 },
      { key: "due", label: "Fecha o año", type: "text", default: "" },
      { key: "months", label: "Meses restantes", type: "number", default: 0 },
      { key: "pace", label: "Ritmo mensual (CRC)", type: "number", default: 0 },
      { key: "manual", label: "Permitir aportes manuales", type: "checkbox", default: true }
    ],
    inversiones: [
      { key: "n", label: "Inversión", type: "text", required: true },
      { key: "t", label: "Tipo de activo", type: "text" },
      { key: "cost", label: "Costo (CRC)", type: "number", default: 0 },
      { key: "val", label: "Valor actual (CRC)", type: "number", default: 0 },
      { key: "dividendos", label: "Dividendos del mes (CRC)", type: "number", default: 0 }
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
      { key: "n", label: "Nombre", type: "text", required: true },
      { key: "rel", label: "Relación", type: "text" },
      { key: "tipo", label: "Tipo", type: "text" },
      { key: "proj", label: "Proyecto", type: "text" },
      { key: "etapa", label: "Etapa", type: "text" },
      { key: "next", label: "Próximo paso", type: "text" },
      { key: "date", label: "Fecha", type: "text" },
      { key: "who", label: "Responsable", type: "text" }
    ],
    proyectos: [
      { key: "n", label: "Proyecto", type: "text", required: true },
      { key: "t", label: "Tipo", type: "text" },
      { key: "inv", label: "Inversión inicial (CRC)", type: "number", default: 0 },
      { key: "ing", label: "Ingreso acumulado (CRC)", type: "number", default: 0 },
      { key: "v0", label: "Valor original (CRC)", type: "number", default: 0 },
      { key: "v1", label: "Valor actual (CRC)", type: "number", default: 0 },
      { key: "st", label: "Estado", type: "text" },
      { key: "team", label: "Equipo (códigos separados por coma)", type: "text", array: true, default: [] },
      { key: "next", label: "Siguiente paso", type: "text" }
    ],
    tareas: [
      { key: "t", label: "Tarea", type: "text", required: true },
      { key: "who", label: "Responsable", type: "text" },
      { key: "due", label: "Vence", type: "text" },
      { key: "done", label: "Completada", type: "checkbox", default: false }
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
  }

  function restoreDemo() {
    if (!bound) return;
    Object.keys(bound).forEach(section => replace(section, bound[section].demo));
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

  function applyUser(user, force) {
    const key = accessKey(user);
    if (!force && key === lastAccessKey) return;
    lastAccessKey = key;
    invalidateModal();
    const expectedGeneration = ++generation;
    loadError = null;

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
      return Promise.all(Object.keys(SECTIONS).map(section =>
        db.collection("families").doc(fid).collection(SECTIONS[section].collection).get()
          .then(snapshot => ({
            section,
            items: snapshot.docs.map(doc => Object.assign({}, doc.data() || {}, { id: doc.id }))
          }))
      ));
    }).then(results => {
      if (expectedGeneration !== generation) return;
      results.forEach(result => replace(result.section, result.items));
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
  }

  function invalidateModal() {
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
      '<div class="row"><span>' + esc(itemLabel(item)) + '</span><span class="stack">' +
      '<button type="button" class="btn sm" data-project-action="edit" data-section="' + esc(section) + '" data-id="' + esc(item.id) + '">Editar</button>' +
      '<button type="button" class="btn sm" data-project-action="delete" data-section="' + esc(section) + '" data-id="' + esc(item.id) + '">Eliminar</button></span></div>'
    ).join("");
    showModal(closeButton() + '<h2 id="mt">Editar ' + esc(SECTIONS[section].label) + '</h2>' +
      '<p class="note">Los cambios de una sesión real se guardan en Firestore. En la maqueta solo cambian localmente.</p>' +
      '<div class="list">' + (rows || '<p class="note">Todavía no hay elementos.</p>') + '</div>' +
      '<div class="stack"><button type="button" class="btn primary" data-project-action="new" data-section="' + esc(section) + '">+ Nuevo</button></div>');
  }

  function fieldValue(field, item) {
    return firstValue(item, [field.key].concat(field.aliases || []), item[field.key]);
  }

  function fieldHTML(field, item, section) {
    const value = fieldValue(field, item);
    const required = field.required ? " required" : "";
    const label = esc(field.label);
    const placeholder = field.placeholder ? ' placeholder="' + esc(field.placeholder) + '"' : "";
    if (field.type === "checkbox") {
      return '<label class="fld" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" name="' + esc(field.key) + '"' + (value ? " checked" : "") + '> ' + label + '</label>';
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
      return '<label class="fld">' + label + '<textarea name="' + esc(field.key) + '" rows="' + esc(field.rows || 3) + '"' + placeholder + required + '>' + esc(value) + '</textarea></label>';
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
      // una categoría o moneda antigua coexistiendo con la nueva.
      if (owns(item, alias)) item[alias] = value;
    });
  }

  function openForm(section, id) {
    if (!canEdit(section)) {
      toast("Solo un administrador de la familia puede editar estos datos");
      return;
    }
    const item = id ? getItem(section, id) : defaultItem(section);
    if (!item) {
      toast("Ese elemento ya no existe");
      return;
    }
    const fields = (SCHEMAS[section] || []).map(field => fieldHTML(field, item, section)).join("");
    showModal(closeButton() + '<h2 id="mt">' + (id ? "Editar" : "Nuevo") + " " + esc(SECTIONS[section].label) + '</h2>' +
      '<form id="project-item-form" data-section="' + esc(section) + '" data-id="' + esc(id || "") + '" data-session="' + esc(currentSessionKey()) + '" class="grid" style="gap:12px">' + fields +
      '<div class="stack"><button type="submit" class="btn primary">Guardar</button><button type="button" class="btn" data-project-action="close">Cancelar</button></div></form>');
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

  function saveItem(section, item) {
    if (!canEdit(section)) return Promise.reject(permissionError());
    if (!hasSection(section) || !item) return Promise.reject(new Error("Elemento no válido"));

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
      else if (action === "manage") openManager(section);
      else if (action === "new") openForm(section, "");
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
          closeModal();
          notify();
          toast("Cambios guardados");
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
    firstValue, currencyOf, normalizeCurrency, categoryOf, nameOf, notesOf, logsOf,
    acquisitionDateOf, locationOf, assetNumberOf, barcodeOf, qrOf, usefulLifeOf, depreciationOf,
    numberOf, toCRC, fromCRC, convert, logCurrency, categoryOptions
  };
});
