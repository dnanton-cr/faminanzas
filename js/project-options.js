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
      { key: "n", label: "Activo", type: "text", required: true },
      { key: "cat", label: "Categoría", type: "text" },
      { key: "cost", label: "Costo (CRC)", type: "number", default: 0 },
      { key: "val", label: "Valor de mercado (CRC)", type: "number", default: 0 }
    ],
    pasivos: [
      { key: "n", label: "Deuda", type: "text", required: true },
      { key: "bal", label: "Saldo (CRC)", type: "number", default: 0 },
      { key: "pay", label: "Cuota mensual (CRC)", type: "number", default: 0 },
      { key: "end", label: "Termina", type: "text" }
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
    return item;
  }

  function itemLabel(item) {
    return item.n || item.t || item.title || item.nombre || item.id;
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

  function fieldHTML(field, item) {
    const value = item[field.key];
    const required = field.required ? " required" : "";
    const label = esc(field.label);
    if (field.type === "checkbox") {
      return '<label class="fld" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" name="' + esc(field.key) + '"' + (value ? " checked" : "") + '> ' + label + '</label>';
    }
    if (field.type === "select") {
      const options = (field.options || []).map(option =>
        '<option value="' + esc(option[0]) + '"' + (String(value == null ? "" : value) === String(option[0]) ? " selected" : "") + '>' + esc(option[1]) + '</option>'
      ).join("");
      return '<label class="fld">' + label + '<select name="' + esc(field.key) + '"' + required + '>' + options + '</select></label>';
    }
    if (field.type === "textarea") {
      return '<label class="fld">' + label + '<textarea name="' + esc(field.key) + '" rows="3"' + required + '>' + esc(value) + '</textarea></label>';
    }
    const shown = field.array && Array.isArray(value) ? value.join(", ") : value;
    return '<label class="fld">' + label + '<input type="' + (field.type === "number" ? "number" : "text") + '" name="' + esc(field.key) + '" value="' + esc(shown == null ? "" : shown) + '"' + (field.type === "number" ? ' step="any"' : "") + required + '></label>';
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
    const fields = (SCHEMAS[section] || []).map(field => fieldHTML(field, item)).join("");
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
      if (field.type === "checkbox") item[field.key] = input.checked;
      else if (field.type === "number") item[field.key] = input.value === "" ? 0 : Number(input.value);
      else if (field.array) item[field.key] = input.value.split(",").map(value => value.trim()).filter(Boolean);
      else item[field.key] = input.value;
    });
    const missing = (SCHEMAS[section] || []).find(field => field.required && !String(item[field.key] == null ? "" : item[field.key]).trim());
    if (missing) throw new Error("Completa el campo " + missing.label);
    return { section, id, item };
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
      if (!form || form.id !== "project-item-form") return;
      event.preventDefault();
      if (form.dataset.session !== currentSessionKey()) {
        closeModal();
        toast("La sesión cambió; abre de nuevo el editor con tu sesión actual");
        return;
      }
      try {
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
    SECTIONS, SCHEMAS, bind, items, getItem, canEdit, saveItem, removeItem, reload,
    sessionKey: currentSessionKey,
    status: () => mode, error: () => loadError, statusHTML, managerButton,
    openManager, openForm
  };
});
