(function (root) {
  const Access = root.FaminanzasAccess;
  let generation = 0;
  let mountedKey = null;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    }[character]));
  }

  function currentUser() {
    return root.faminanzasUser;
  }

  function accessKey() {
    const user = currentUser();
    if (!user || Access.isDemo(user)) return "demo";
    return [user.uid, user.familyId, user.storedRole || user.role, user.active !== false].join("|");
  }

  function toast(message) {
    if (root.faminanzasToast) root.faminanzasToast(message);
  }

  function errorMessage(error) {
    return error && error.message ? error.message : "No se pudo completar la operación.";
  }

  const Repo = () => root.FaminanzasFamilyRepo;
  const ROLE_NAMES = { reader: "Lector", editor: "Editor", admin: "Administrador" };

  function authUser() {
    const auth = root.firebase && root.firebase.auth && root.firebase.auth();
    return Object.assign({}, currentUser(), { displayName: auth && auth.currentUser ? auth.currentUser.displayName : "" });
  }

  function closeModal() {
    const modal = root.document.getElementById("modal");
    const sheet = root.document.getElementById("sheet");
    if (modal) modal.hidden = true;
    if (sheet) sheet.innerHTML = "";
  }

  function openCreateFamily() {
    if (root.FaminanzasAuth && !root.FaminanzasAuth.canCreateFamily()) {
      toast("Debes iniciar sesión con un correo verificado para crear una familia.");
      return;
    }
    const modal = root.document.getElementById("modal");
    const sheet = root.document.getElementById("sheet");
    if (!modal || !sheet) return;
    sheet.innerHTML = `
      <form id="create-family-form">
        <h2>Nueva familia</h2>
        <p class="note">Quedarás como administrador. La familia empieza con los datos de ejemplo de la maqueta, para que los edites o borres.</p>
        <label class="fld">Nombre de la familia
          <input name="name" required maxlength="120" autocomplete="off">
        </label>
        <div class="stack" style="margin-top:12px">
          <button class="btn primary" type="submit">Crear familia</button>
          <button class="btn" type="button" data-family-action="close-modal">Cancelar</button>
        </div>
      </form>
    `;
    modal.hidden = false;
    const input = sheet.querySelector("input[name=name]");
    if (input) input.focus();
  }

  function roleOptions(selected) {
    return [
      ["reader", "Lector"],
      ["editor", "Editor"],
      ["admin", "Administrador"]
    ].map(option => `<option value="${option[0]}"${option[0] === selected ? " selected" : ""}>${option[1]}</option>`).join("");
  }

  function view() {
    const user = currentUser();
    if (!user || Access.isDemo(user)) {
      return '<section class="card"><h2>Familia y permisos</h2><p class="note">Inicia sesión para administrar una familia real.</p></section>';
    }
    if (!Access.canAdmin(user)) {
      return '<section class="card"><h2>Acceso denegado</h2><p class="note">Solo un administrador de la familia puede administrar sus permisos.</p></section>';
    }
    return '<div id="family-admin-root"><p class="note">Cargando la administración de la familia...</p></div>';
  }

  function render(host, user, familySnapshot, membersSnapshot, pending) {
    const family = familySnapshot.exists ? familySnapshot.data() || {} : {};
    const members = membersSnapshot.docs.map(doc => Object.assign({}, doc.data() || {}, { uid: doc.id }));
    const rows = members.map(member => {
      const name = member.displayName || member.name || member.email || member.uid;
      const role = Access.normalizeRole(member.role) || "reader";
      const self = member.uid === user.uid;
      const lock = self ? " disabled" : "";
      return `<tr>
        <td>${esc(name)}${self ? ' <span class="chip brand">Tú</span>' : ""}<div class="note">${esc(member.email || member.uid)}</div></td>
        <td><select data-family-role aria-label="Rol de ${esc(name)}"${lock}>${roleOptions(role)}</select></td>
        <td><input type="checkbox" data-family-active aria-label="Cuenta activa de ${esc(name)}"${member.active === true ? " checked" : ""}${lock}></td>
        <td>${self ? "" : `<button class="btn sm" type="button" data-family-action="save-member" data-member-id="${esc(member.uid)}">Guardar</button>`}</td>
      </tr>`;
    }).join("") || '<tr><td colspan="4" class="note">Todavía no hay integrantes.</td></tr>';
    const waiting = pending.length ? '<div class="list">' + pending.map(inv => `<div class="row"><div>${esc(inv.email)}<small>${esc(ROLE_NAMES[inv.role] || inv.role)} · pendiente de aceptar</small></div><button class="btn sm" type="button" data-family-action="cancel-invite" data-invite-id="${esc(inv.id)}">Cancelar</button></div>`).join("") + "</div>" : '<p class="note">No hay invitaciones pendientes.</p>';
    host.innerHTML = `
      <section class="card">
        <h2>Datos de la familia</h2>
        <form id="family-name-form" class="stack" style="margin-top:8px">
          <label class="fld">Nombre
            <input name="name" required maxlength="120" value="${esc(family.name || user.familyName || user.familyId)}">
          </label>
          <button class="btn primary" type="submit">Guardar nombre</button>
        </form>
      </section>
      <section class="card">
        <h2>Nuevo integrante</h2>
        <p class="note">Escribe su correo de Google. Cuando entre a Faminanzas con ese correo verá la invitación y podrá aceptarla. La app no envía correos: avísale tú.</p>
        <form id="family-invite-form" class="stack" style="margin-top:8px">
          <label class="fld">Correo
            <input name="email" type="email" required maxlength="254" autocomplete="off">
          </label>
          <label class="fld">Permiso
            <select name="role">${roleOptions("reader")}</select>
          </label>
          <button class="btn primary" type="submit">Invitar</button>
        </form>
        <h3 style="margin:14px 0 4px;font-size:14px">Invitaciones pendientes</h3>
        ${waiting}
      </section>
      <section class="card">
        <h2>Cuentas y permisos</h2>
        <p class="note"><b>Lector</b>: consulta la familia, sin Contabilidad. <b>Editor</b>: además consulta Contabilidad. <b>Administrador</b>: edita todo y maneja las cuentas. Desactiva una cuenta para quitarle el acceso.</p>
        ${user.familyId === "nz" ? '<p class="note">En esta familia, borra además el perfil antiguo de Finanzas_NZ (colección <b>usuarios</b> en Firebase): desactivar aquí no quita ese acceso.</p>' : ""}
        <div class="scroll" style="margin-top:8px">
          <table class="tbl">
            <thead><tr><th>Integrante</th><th>Rol</th><th>Activo</th><th></th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  // Invitaciones recibidas: se muestran en el panel de acceso a quien inicia sesión.
  let inviteKey = null;
  let received = [];
  async function loadMyInvites(force) {
    const user = currentUser();
    const box = root.document.getElementById("family-invitations");
    if (!box) return;
    const key = user && user.authenticated !== false && user.uid && user.email ? user.uid : "";
    if (!force && key === inviteKey) return;
    inviteKey = key;
    received = [];
    box.hidden = true;
    box.innerHTML = "";
    if (!key || !Repo()) return;
    try {
      const found = await Repo().myInvites(user);
      if (inviteKey !== key) return;
      received = found;
    } catch (error) {
      console.warn("No se pudieron leer las invitaciones:", error);
      return;
    }
    box.hidden = !received.length;
    box.innerHTML = received.map(inv => `<div class="row"><div>Te invitaron a <b>${esc(inv.familyName)}</b><small>Invita: ${esc(inv.invitedByEmail || "desconocido")} · Permiso: ${esc(ROLE_NAMES[inv.role] || inv.role)}. Acepta solo si conoces a quien invita.</small></div><div class="stack"><button class="btn primary sm" type="button" data-family-action="accept-invite" data-invite-id="${esc(inv.id)}">Aceptar</button><button class="btn sm" type="button" data-family-action="reject-invite" data-invite-id="${esc(inv.id)}">Rechazar</button></div></div>`).join("");
  }

  async function answerInvite(button, accept) {
    const inv = received.find(item => item.id === button.dataset.inviteId);
    if (!inv) return;
    button.disabled = true;
    try {
      if (accept) {
        await Repo().acceptInvite(authUser(), inv);
        if (root.FaminanzasAuth) await root.FaminanzasAuth.refreshFamilies(inv.familyId);
        toast(`Ya formas parte de ${inv.familyName}.`);
      } else {
        await Repo().cancelInvite(inv.id);
      }
      await loadMyInvites(true);
    } catch (error) {
      toast(errorMessage(error));
      if (button.isConnected) button.disabled = false;
    }
  }

  async function mount() {
    const user = currentUser();
    const host = root.document.getElementById("family-admin-root");
    if (!host || !user || Access.isDemo(user) || !Access.canAdmin(user)) return;
    const expectedGeneration = ++generation;
    const expectedKey = accessKey();
    mountedKey = expectedKey;
    host.innerHTML = '<p class="note">Cargando la administración de la familia...</p>';
    try {
      const database = root.firebase.firestore();
      const familyRef = database.collection("families").doc(user.familyId);
      const results = await Promise.all([familyRef.get(), familyRef.collection("members").get(), Repo().familyInvites(user.familyId)]);
      if (expectedGeneration !== generation || accessKey() !== expectedKey || !host.isConnected) return;
      render(host, user, results[0], results[1], results[2]);
    } catch (error) {
      if (expectedGeneration !== generation || !host.isConnected) return;
      host.innerHTML = `<p class="neg">${esc(error && error.code === "permission-denied" ? "Firestore negó el acceso: falta publicar las reglas nuevas." : errorMessage(error))}</p>`;
    }
  }

  function alive() {
    return mountedKey === accessKey() && !!root.document.getElementById("family-admin-root");
  }

  function unmount() {
    generation += 1;
    mountedKey = null;
  }

  async function refreshFamily(user) {
    if (root.FaminanzasAuth) await root.FaminanzasAuth.refreshFamilies(user.familyId);
    await mount();
  }

  async function createFamily(form) {
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    try {
      const result = await Repo().createFamily(authUser(), form.elements.name.value);
      // La familia ya existe: si fallan los ejemplos se avisa, pero igual se entra a ella.
      let examples = true;
      try {
        await root.FaminanzasExampleSeed.seed(authUser(), result.familyId);
      } catch (error) {
        examples = false;
        console.warn("No se pudieron cargar los ejemplos:", error);
      }
      closeModal();
      if (root.FaminanzasAuth) await root.FaminanzasAuth.refreshFamilies(result.familyId);
      toast(examples
        ? `Familia ${result.name} creada con datos de ejemplo. Quedaste como administrador.`
        : `Familia ${result.name} creada, pero no se cargaron todos los ejemplos.`);
    } catch (error) {
      toast(errorMessage(error));
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  async function renameFamily(form) {
    const user = currentUser();
    if (!user || Access.isDemo(user)) return;
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    try {
      const name = await Repo().renameFamily(user.familyId, form.elements.name.value);
      toast(`Nombre de la familia actualizado a ${name}.`);
      await refreshFamily(user);
    } catch (error) {
      toast(errorMessage(error));
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  async function inviteMember(form) {
    const user = currentUser();
    if (!user || Access.isDemo(user)) return;
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    try {
      const wanted = String(form.elements.email.value).trim().toLowerCase();
      const existing = await root.firebase.firestore().collection("families").doc(user.familyId).collection("members").get();
      if (existing.docs.some(doc => String(doc.data().email || "").toLowerCase() === wanted)) {
        throw new Error("Esa persona ya es integrante. Cambia su rol o actívala en la tabla.");
      }
      const email = await Repo().invite(user, user.familyId, user.familyName, wanted, form.elements.role.value);
      form.reset();
      toast(`Invitación creada para ${email}.`);
      await mount();
    } catch (error) {
      toast(errorMessage(error));
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  async function saveMember(button) {
    const user = currentUser();
    const row = button.closest("tr");
    if (!user || Access.isDemo(user) || !row) return;
    const memberId = button.dataset.memberId;
    const role = row.querySelector("[data-family-role]").value;
    const active = row.querySelector("[data-family-active]").checked;
    button.disabled = true;
    try {
      await Repo().updateMember(user, user.familyId, memberId, { role, active });
      toast("Permisos del integrante actualizados.");
      await mount();
    } catch (error) {
      toast(errorMessage(error));
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }

  root.FaminanzasFamilyAdmin = { view, mount, unmount, alive, openCreateFamily };

  if (root.document) {
    root.document.addEventListener("faminanzas-access-changed", function () { loadMyInvites(false); });
    root.document.addEventListener("submit", async function (event) {
      const form = event.target;
      if (!form || !form.id) return;
      if (form.id === "create-family-form") {
        event.preventDefault();
        await createFamily(form);
      } else if (form.id === "family-name-form") {
        event.preventDefault();
        await renameFamily(form);
      } else if (form.id === "family-invite-form") {
        event.preventDefault();
        await inviteMember(form);
      }
    });

    root.document.addEventListener("click", function (event) {
      const button = event.target.closest && event.target.closest("[data-family-action]");
      if (!button) return;
      if (button.dataset.familyAction === "close-modal") closeModal();
      if (button.dataset.familyAction === "save-member") saveMember(button);
      if (button.dataset.familyAction === "accept-invite") answerInvite(button, true);
      if (button.dataset.familyAction === "reject-invite") answerInvite(button, false);
      if (button.dataset.familyAction === "cancel-invite") {
        button.disabled = true;
        Repo().cancelInvite(button.dataset.inviteId).then(mount, function (error) { toast(errorMessage(error)); button.disabled = false; });
      }
    });
  }
})(window);
