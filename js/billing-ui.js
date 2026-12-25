(function (root) {
  const Access = root.FaminanzasAccess;
  let currentBill = null;
  let currentPeriod = null;
  let currentFamilyId = null;
  let generation = 0;

  const byId = id => root.document && root.document.getElementById(id);
  const esc = value => String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
  const money = value => "USD " + (Number(value) || 0).toFixed(6);
  const currentUser = () => root.faminanzasUser || {};
  const toast = message => { if (root.faminanzasToast) root.faminanzasToast(message); };
  const errorMessage = error => error && error.message ? error.message : "No se pudo completar la operación.";

  function canUse() {
    const user = currentUser();
    return !!(user && user.familyId && Access && !Access.isDemo(user) && Access.canAdmin(user));
  }

  function syncFamily() {
    const familyId = currentUser().familyId || "";
    if (currentFamilyId !== familyId) {
      currentFamilyId = familyId;
      currentBill = null;
      currentPeriod = null;
      generation += 1;
    }
  }

  function getRepo() {
    syncFamily();
    if (!canUse() || !root.firebase || !root.FaminanzasBillingRepo) return null;
    return root.FaminanzasBillingRepo.create({
      firebase: root.firebase,
      fid: currentUser().familyId,
      uid: currentUser().uid,
      Billing: root.FaminanzasBilling
    });
  }

  function assertMembersReady() {
    const projects = root.FaminanzasProjects;
    if (projects && projects.status && projects.status() !== "real") throw new Error("Espera a que terminen de cargar los integrantes de la familia.");
    if (projects && projects.memberError && projects.memberError()) throw new Error("No se pudo cargar el directorio de integrantes; no generes la factura todavía.");
  }

  function getMembers() {
    const user = currentUser();
    const projects = root.FaminanzasProjects;
    let members = projects && projects.memberItems ? projects.memberItems() : [];
    if (!Array.isArray(members) || !members.length) {
      members = [{ uid: user.uid, email: user.email, displayName: user.email, role: user.role, active: true }];
    }
    return members.filter(member => member.active !== false);
  }

  function memberChoices(selected) {
    return getMembers().map(member => {
      const uid = String(member.uid || member.memberUid || member.id || "");
      const name = member.displayName || member.name || member.email || uid;
      return `<option value="${esc(uid)}"${uid === String(selected || "") ? " selected" : ""}>${esc(name)}${member.role ? " · " + esc(member.role) : ""}</option>`;
    }).join("");
  }

  function numberField(name, label, value = 0, step = 1, placeholder = "") {
    return `<label class="fld">${esc(label)}<input name="${esc(name)}" type="number" min="0" step="${esc(step)}" value="${esc(value)}"${placeholder ? ` placeholder="${esc(placeholder)}"` : ""}></label>`;
  }

  function textField(name, label, value = "", required = false, type = "text") {
    return `<label class="fld">${esc(label)}<input name="${esc(name)}" type="${esc(type)}" value="${esc(value)}"${required ? " required" : ""}></label>`;
  }

  function entryForm() {
    const today = new Date().toISOString().slice(0, 10);
    return `<details style="margin-top:16px"><summary><b>Registrar uso manual de IA</b></summary>
      <p class="note">Úsalo para capturar una interacción real o un costo reportado por el proveedor. El campo de costo total opcional tiene prioridad sobre el cálculo por tokens.</p>
      <form id="billing-entry-form" class="grid" style="gap:10px;margin-top:12px">
        <label class="fld">Integrante<select name="memberUid" required>${memberChoices(currentUser().uid)}</select></label>
        ${textField("occurredAt", "Fecha", today, true, "date")}
        ${textField("sessionId", "ID de sesión", "", true)}
        ${textField("executionId", "ID de ejecución (opcional)")}
        ${textField("provider", "Proveedor", "mistral", true)}
        ${textField("model", "Modelo", "mistral-5-nano", true)}
        ${numberField("inputTokens", "Tokens de entrada")}
        ${numberField("cachedInputTokens", "Tokens de entrada cacheados")}
        ${numberField("outputTokens", "Tokens de salida")}
        ${numberField("inputRateUsdPerMillion", "Tarifa entrada USD / millón", 0, "any")}
        ${numberField("cachedInputRateUsdPerMillion", "Tarifa cacheada USD / millón", 0, "any")}
        ${numberField("outputRateUsdPerMillion", "Tarifa salida USD / millón", 0, "any")}
        ${numberField("workflowExecutions", "Ejecuciones de workflow")}
        ${numberField("workflowExecutionFeeUsd", "Costo de workflow USD", 0, "any")}
        ${numberField("toolConnectorFeesUsd", "Herramientas/conectores USD", 0, "any")}
        ${numberField("totalCostUsd", "Costo total reportado USD (opcional)", "", "any", "Calculado si se deja vacío")}
        <div class="stack" style="grid-column:1/-1"><button class="btn primary" type="submit">Guardar en el ledger</button><span class="note">La entrada quedará asociada a la familia y al integrante seleccionados.</span></div>
      </form>
    </details>`;
  }

  function billHtml(bill) {
    const rows = bill.members.map(member => `<tr><td>${esc(member.memberName)}<div class="note">${esc(member.memberEmail || member.memberUid)} · ${esc(member.memberRole || "Sin rol")}</div></td><td class="n">${member.sessionCount}</td><td class="n">${member.entryCount}</td><td class="n">${member.inputTokens}</td><td class="n">${member.outputTokens}</td><td class="n">${money(member.totalCostUsd)}</td></tr>`).join("");
    const reviewed = bill.status === "reviewed";
    return `<section class="card" style="margin-top:16px"><div class="gh"><div><h3>Factura ${esc(bill.period)}</h3><p class="note">${esc(bill.familyName)} · ${bill.totals.sessionCount} sesiones · ${bill.totals.entryCount} entradas</p></div><span class="chip ${reviewed ? "good" : "brand"}">${reviewed ? "Revisada" : "Borrador"}</span></div>
      <div class="scroll"><table class="tbl"><thead><tr><th>Integrante</th><th class="n">Sesiones</th><th class="n">Entradas</th><th class="n">Entrada</th><th class="n">Salida</th><th class="n">Costo</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="note">Sin uso registrado.</td></tr>'}</tbody><tfoot><tr><td><b>Total</b></td><td></td><td></td><td></td><td></td><td class="n"><b>${money(bill.totals.totalCostUsd)}</b></td></tr></tfoot></table></div>
      <p class="note">Inferencia: ${money(bill.totals.inferenceCostUsd)} · Workflow: ${money(bill.totals.workflowCostUsd)} · Herramientas: ${money(bill.totals.toolConnectorCostUsd)} · Ajustes: ${money(bill.totals.costAdjustmentUsd)}</p>
      <div class="stack"><button type="button" class="btn" data-billing="download-md">Descargar Markdown</button><button type="button" class="btn" data-billing="download-json">Descargar JSON</button>${reviewed ? "" : '<button type="button" class="btn primary" data-billing="review">Marcar como revisada</button>'}</div>
      <p class="note">Este borrador es para revisión administrativa. Puedes actualizarlo agregando uso; al marcarlo como revisado queda como instantánea. No se envía por correo ni genera un cargo automático.</p></section>`;
  }

  function view() {
    if (!canUse()) {
      currentBill = null;
      currentPeriod = null;
      generation += 1;
      return '<section class="card"><h2>Acceso denegado</h2><p class="note">Solo un administrador de la familia puede ver la facturación de IA.</p></section>';
    }
    syncFamily();
    const period = currentPeriod || root.FaminanzasBilling.monthKey(new Date());
    return `<section class="card" id="billing-root"><h2>Facturación de IA</h2><p class="note">Ledger por familia e integrante. Genera un borrador mensual para revisarlo y descargarlo; no envía facturas ni cobra automáticamente.</p>
      <div class="stack" style="max-width:420px"><label class="fld">Mes (UTC)<input id="billing-period" type="month" value="${esc(period)}"></label><button type="button" class="btn primary" data-billing="open">Generar o actualizar borrador mensual</button></div>
      ${entryForm()}<div id="billing-result">${currentBill && currentBill.period === period ? billHtml(currentBill) : ""}</div></section>`;
  }

  function formData(form) {
    const data = {};
    Array.from(form.elements).forEach(field => { if (field.name) data[field.name] = field.value; });
    return data;
  }

  async function openBill(period) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return toast("Elige un mes válido.");
    const repo = getRepo();
    if (!repo) return toast("No hay una sesión administrativa disponible.");
    try {
      assertMembersReady();
    } catch (error) {
      return toast(errorMessage(error));
    }
    const expected = ++generation;
    currentPeriod = period;
    const result = byId("billing-result");
    if (result) result.innerHTML = '<p class="note">Cargando el ledger mensual…</p>';
    try {
      const user = currentUser();
      let bill = await repo.getInvoice(period);
      if (!bill || bill.status !== "reviewed") {
        const entries = await repo.listEntries(period);
        if (!entries.length && !bill) {
          currentBill = null;
          if (result && expected === generation) result.innerHTML = '<p class="note">No hay uso de IA registrado para este mes. Registra una interacción manual o espera a que el adaptador de IA capture el uso.</p>';
          return;
        }
        if (entries.length) {
          bill = root.FaminanzasBilling.buildMonthlyBill(entries, {
            familyId: user.familyId,
            familyName: user.familyName || user.familyId,
            period,
            members: getMembers(),
            generatedAt: new Date().toISOString()
          });
          bill = await repo.saveDraft(bill);
        }
      }
      if (expected !== generation || !byId("billing-result")) return;
      currentBill = bill;
      byId("billing-result").innerHTML = billHtml(bill);
    } catch (error) {
      if (result && expected === generation) result.innerHTML = `<p class="neg">${esc(errorMessage(error))}</p>`;
    }
  }

  async function addEntry(form) {
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    try {
      const repo = getRepo();
      if (!repo) throw new Error("No hay una sesión administrativa disponible.");
      assertMembersReady();
      const data = formData(form);
      const member = getMembers().find(item => String(item.uid || item.memberUid || item.id) === String(data.memberUid)) || {};
      const month = root.FaminanzasBilling.monthKey(data.occurredAt);
      const existing = await repo.getInvoice(month);
      if (existing && existing.status === "reviewed") throw new Error("La factura de ese mes ya está revisada; no agregues uso a una factura revisada");
      await repo.addEntry(data, {
        familyId: currentUser().familyId,
        familyName: currentUser().familyName || currentUser().familyId,
        member
      });
      toast("Uso guardado en el ledger.");
      currentPeriod = month;
      const periodInput = byId("billing-period");
      if (periodInput) periodInput.value = month;
      await openBill(month);
    } catch (error) {
      toast(errorMessage(error));
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  function download(format) {
    if (!canUse() || !currentBill || currentBill.familyId !== currentUser().familyId) return toast("Genera primero una factura de esta familia.");
    const json = format === "json";
    const content = json ? JSON.stringify(currentBill, null, 2) : root.FaminanzasBilling.billToMarkdown(currentBill);
    const blob = new Blob([content], { type: json ? "application/json;charset=utf-8" : "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = root.document.createElement("a");
    anchor.href = url;
    anchor.download = root.FaminanzasBilling.billFileName(currentBill, format);
    root.document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function review() {
    if (!canUse() || !currentBill || currentBill.familyId !== currentUser().familyId) return;
    try {
      const repo = getRepo();
      const updated = await repo.markReviewed(currentBill.period);
      currentBill = Object.assign({}, currentBill, updated);
      const result = byId("billing-result");
      if (result) result.innerHTML = billHtml(currentBill);
      toast("Factura marcada como revisada. Todavía no se envió ni se cobró.");
    } catch (error) {
      toast(errorMessage(error));
    }
  }

  if (root.document) {
    root.document.addEventListener("click", event => {
      const button = event.target.closest && event.target.closest("[data-billing]");
      if (!button) return;
      const action = button.dataset.billing;
      if (action === "open") openBill(byId("billing-period") ? byId("billing-period").value : "");
      else if (action === "download-md") download("md");
      else if (action === "download-json") download("json");
      else if (action === "review") review();
    });
    root.document.addEventListener("submit", event => {
      if (event.target.id !== "billing-entry-form") return;
      event.preventDefault();
      addEntry(event.target);
    });
  }

  root.FaminanzasBillingUI = { view };
})(typeof self !== "undefined" ? self : globalThis);
