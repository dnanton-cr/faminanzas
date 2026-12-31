(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FaminanzasProjectBudgetUI = api;
})(typeof self !== "undefined" ? self : globalThis, function (root) {
  const text = value => String(value == null ? "" : value).trim();
  const esc = value => text(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const budgetApi = () => root.FaminanzasProjectBudget;
  const projectsApi = () => root.FaminanzasProjects;
  const money = (value, currency) => {
    const code = text(currency || "EUR").toUpperCase();
    const symbol = code === "EUR" ? "€" : code === "USD" ? "US$" : "₡";
    const number = Number(value) || 0;
    return (number < 0 ? "−" : "") + symbol + new Intl.NumberFormat("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(number));
  };

  function ownerOptions() {
    const P = projectsApi();
    if (!P || !P.items || !P.memberItems) return [];
    const people = P.items("personas") || [];
    const members = P.memberItems() || [];
    const seen = new Set();
    return members.filter(member => member.active !== false).map(member => {
      const memberUid = P.memberKey(member);
      const person = people.find(entry => P.personMemberUid(entry) === memberUid);
      const value = person ? P.personKey(person) : memberUid;
      if (!value || seen.has(value)) return null;
      seen.add(value);
      const name = person ? P.personName(person) : P.memberName(member);
      const role = P.memberRole(member);
      return { value, memberUid, personKey: person ? P.personKey(person) : "", label: name + (role ? " · " + role : "") };
    }).filter(Boolean);
  }

  function resolveOwner(value) {
    const wanted = text(value);
    return ownerOptions().find(option => option.value === wanted) || null;
  }

  function buildImport(source, ownerValue, options) {
    const B = budgetApi(), opts = options || {};
    if (!B) throw new Error("El módulo de presupuestos no está disponible.");
    const owner = resolveOwner(ownerValue);
    if (!owner) throw new Error("Selecciona un responsable que sea miembro activo de la familia.");
    const wrapper = source && source.source ? source : null;
    const raw = wrapper ? wrapper.source : source;
    const budget = B.parseImport(source);
    const suppliedTeam = wrapper && Array.isArray(wrapper.team) ? wrapper.team.map(text).filter(Boolean) : [];
    const ownerKey = owner.personKey || owner.value;
    const team = suppliedTeam.length ? suppliedTeam : [ownerKey];
    if (!team.includes(ownerKey)) team.unshift(ownerKey);
    const record = B.toProjectRecord(budget, {
      id: text(opts.id || (wrapper && wrapper.id) || budget.id),
      owner: owner.value,
      ownerMemberUid: owner.memberUid,
      team,
      tipo: text(wrapper && wrapper.tipo) || budget.categoria || "Educación",
      estado: text(wrapper && wrapper.estado) || "Planificado",
      next: text(wrapper && wrapper.next) || "Revisar presupuesto y calendario de pagos"
    });
    return { record, budget, owner };
  }

  // Un archivo puede traer un presupuesto, una lista [ ... ] o { "presupuestos": [ ... ] }.
  function sourcesOf(parsed) {
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.presupuestos)) return parsed.presupuestos;
    return [parsed];
  }

  // Responsable sugerido a partir de "persona" (o de un nombre entre paréntesis).
  function suggestedOwner(budget, options) {
    const plain = value => text(value).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const wanted = plain(budget.persona || (/\(([^)]+)\)/.exec(budget.nombre) || [])[1]);
    if (!wanted) return "";
    const found = options.find(option => plain(option.label).split(" · ")[0].split(" ")[0] === wanted.split(" ")[0]);
    return found ? found.value : "";
  }

  function previewHtml(budget, fileName, pending) {
    const B = budgetApi(), year = budget.anioInicio;
    const annual = B.totalsForYear(budget, year), career = B.careerTotals(budget);
    const options = ownerOptions(), selected = suggestedOwner(budget, options);
    const exists = projectsApi() && projectsApi().items && (projectsApi().items("proyectos") || []).some(project => project.id === budget.id);
    const scenario = budget.escenarioSemestre5 && (budget.escenarioSemestre5.total || (budget.escenarioSemestre5.items || []).length)
      ? '<p class="note">El escenario opcional del semestre 5 suma ' + money(career.escenario, budget.moneda) + ' y queda fuera de la proyección base si el archivo indica que no lo financia la familia.</p>' : "";
    const lines = budget.categoriasMensuales.map(item => [item.nombre, money(item.monto, budget.moneda) + " al mes" + (item.mesesActivos && item.mesesActivos.length ? " · " + item.mesesActivos.length + " meses" : "")])
      .concat(budget.pagosSemestrales.map(item => [item.nombre, money(item.monto, budget.moneda) + " en los meses " + item.mesesPago.join(", ")]))
      .concat(budget.pagosUnicosReembolsables.map(item => [item.nombre, money(item.monto, budget.moneda) + " una vez (" + item.mes + "/" + item.anio + ")"]))
      .concat(budget.ingresos.map(item => ["Ingreso: " + item.nombre, money(item.monto, budget.moneda)]));
    const excluded = (budget.opcionalesExcluidos || []).length
      ? '<p class="note">No se incluyen (opcionales): ' + budget.opcionalesExcluidos.map(item => esc(item.nombre) + " " + money(item.monto, budget.moneda)).join("; ") + '. Para sumarlos, agrega <code>"incluir": true</code> en el archivo.</p>' : "";
    return '<button type="button" class="btn sm x" data-project-budget-action="close">Cerrar</button><div><p class="eyebrow">Importar proyecto' + (pending ? ' · faltan ' + pending + ' más' : '') + '</p><h2 id="mt">Vista previa del presupuesto</h2><p class="note">' + esc(fileName || "Archivo JSON") + ' · ' + esc(budget.nombre) + '</p></div>'
      + (exists ? '<p class="note neg">Ya existe un proyecto con este nombre y año: al guardar se reemplaza.</p>' : '')
      + '<label class="fld" for="project-budget-owner">Responsable de la familia<select id="project-budget-owner" required><option value="">Selecciona un miembro activo</option>' + options.map(option => '<option value="' + esc(option.value) + '"' + (option.value === selected ? " selected" : "") + '>' + esc(option.label) + '</option>').join('') + '</select></label>'
      + '<div class="met"><span>' + esc(year) + ' bruto<b>' + money(annual.gastos, budget.moneda) + '</b></span><span>' + esc(year) + ' neto<b>' + money(annual.costoNeto, budget.moneda) + '</b></span><span>Total bruto<b>' + money(career.gastos, budget.moneda) + '</b></span><span>Total neto<b>' + money(career.costoNeto, budget.moneda) + '</b></span></div>'
      + '<div class="scroll"><table class="tbl"><tbody>' + lines.map(line => '<tr><td>' + esc(line[0]) + '</td><td class="n">' + esc(line[1]) + '</td></tr>').join('') + '</tbody></table></div>'
      + '<p class="note">Categoría contable: ' + esc(budget.categoria || "el nombre de cada partida") + ' · Moneda: ' + esc(budget.moneda) + ' · Inicio: ' + esc((budget.mesInicio || 1) + "/" + year) + ' · Duración: ' + esc(budget.duracionMeses) + ' meses.</p>' + excluded + scenario
      + '<div class="stack" style="margin-top:12px"><button type="button" class="btn primary" data-project-budget-action="save"' + (options.length ? "" : " disabled") + '>Agregar proyecto</button><button type="button" class="btn" data-project-budget-action="download">Descargar JSON</button>' + (pending ? '<button type="button" class="btn" data-project-budget-action="skip">Omitir</button>' : '') + '<span class="note" id="project-budget-msg">El responsable debe pertenecer a la familia; no se pueden usar contactos externos.</span></div>';
  }

  let draft = null, queue = [];

  function hide() {
    const modal = root.document && root.document.getElementById("modal");
    if (modal) modal.hidden = true;
  }

  function close() {
    draft = null;
    queue = [];
    hide();
  }

  function showPreview() {
    if (!draft || !root.document) return;
    const modal = root.document.getElementById("modal"), sheet = root.document.getElementById("sheet");
    if (!modal || !sheet) return;
    sheet.innerHTML = previewHtml(draft.budget, draft.fileName, queue.length);
    modal.hidden = false;
  }

  function next() {
    draft = queue.shift() || null;
    if (draft) showPreview();
    else hide();
  }

  const warn = message => { if (root.faminanzasToast) root.faminanzasToast(message); };

  // Abre la vista previa de cada presupuesto. Los que tienen errores se informan y no entran.
  function openSources(entries) {
    const B = budgetApi(), problems = [];
    queue = [];
    entries.forEach(entry => {
      try { queue.push({ source: entry.source, budget: B.parseImport(entry.source), fileName: entry.fileName }); }
      catch (error) { problems.push(entry.fileName + ": " + error.message); }
    });
    next();
    if (problems.length) warn("No se pudo importar " + problems.join(" · "));
    return { ready: (draft ? 1 : 0) + queue.length, problems };
  }

  async function readFiles(files) {
    if (!budgetApi()) return;
    const entries = [];
    for (const file of Array.from(files || [])) {
      try { sourcesOf(JSON.parse(await file.text())).forEach(source => entries.push({ source, fileName: file.name })); }
      catch (error) { entries.push({ source: null, fileName: file.name + " (JSON mal escrito)" }); }
    }
    return openSources(entries);
  }

  function download(value, name) {
    const link = root.document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function save() {
    const P = projectsApi();
    if (!draft || !P) return;
    const select = root.document && root.document.getElementById("project-budget-owner");
    const message = root.document && root.document.getElementById("project-budget-msg");
    try {
      const built = buildImport(draft.source, select && select.value);
      const session = P.sessionKey();
      const saved = await P.saveItem("proyectos", built.record);
      if (!saved || P.sessionKey() !== session) return;
      next();
      if (root.faminanzasRender) root.faminanzasRender();
      warn("Proyecto y presupuesto guardados; ya alimentan la proyección anual.");
    } catch (error) {
      if (message) {
        message.textContent = error.message || "No se pudo guardar el proyecto.";
        message.className = "note neg";
      } else warn(error.message);
    }
  }

  function tools() {
    const P = projectsApi();
    if (!P || !P.canEdit || !P.canEdit("proyectos")) return "";
    return '<button type="button" class="btn sm" data-project-budget-action="open">Importar presupuesto JSON</button><button type="button" class="btn sm" data-project-budget-action="template">Descargar plantilla</button><input id="project-budget-file" type="file" accept="application/json,.json" multiple hidden>';
  }

  if (root.document) {
    root.document.addEventListener("click", event => {
      const button = event.target.closest && event.target.closest("[data-project-budget-action]");
      if (!button) return;
      const action = button.dataset.projectBudgetAction;
      if (action === "open") {
        const input = root.document.getElementById("project-budget-file");
        if (input) input.click();
      } else if (action === "close") close();
      else if (action === "save") save();
      else if (action === "skip") next();
      else if (action === "download" && draft) download(draft.source, draft.budget.id + ".json");
      else if (action === "template") download(budgetApi().template(new Date().getFullYear() + 1), "plantilla-presupuesto.json");
    });
    root.document.addEventListener("change", event => {
      if (!event.target || event.target.id !== "project-budget-file") return;
      const files = Array.from(event.target.files || []);
      event.target.value = "";
      if (files.length) readFiles(files);
    });
  }

  return { ownerOptions, resolveOwner, buildImport, previewHtml, tools, sourcesOf, suggestedOwner, openSources, readFiles };
});
