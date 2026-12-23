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

  function callable(name, data) {
    if (!root.firebase || typeof root.firebase.functions !== "function") {
      return Promise.reject(new Error("El servicio de familias no está disponible."));
    }
    return root.firebase.functions().httpsCallable(name)(data);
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
        <p class="note">Quedarás como administrador de la familia.</p>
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

  function render(host, user, familySnapshot, membersSnapshot) {
    const family = familySnapshot.exists ? familySnapshot.data() || {} : {};
    const members = membersSnapshot.docs.map(doc => Object.assign({ uid: doc.id }, doc.data() || {}));
    const rows = members.length ? members.map(member => {
      const memberId = String(member.uid || "");
      const name = member.displayName || member.name || member.n || member.email || memberId;
      const role = Access.normalizeRole(member.role) || "reader";
      return `<tr>
        <td>${esc(name)}<div class="note">${esc(member.email || memberId)}</div></td>
        <td><select data-family-role aria-label="Rol de ${esc(name)}">${roleOptions(role)}</select></td>
        <td><input type="checkbox" data-family-active aria-label="Miembro activo ${esc(name)}"${member.active === true ? " checked" : ""}></td>
        <td><button class="btn sm" type="button" data-family-action="save-member" data-member-id="${esc(memberId)}">Guardar</button></td>
      </tr>`;
    }).join("") : '<tr><td colspan="4" class="note">Todavía no hay integrantes.</td></tr>';
    host.innerHTML = `
      <section class="card">
        <h2>Datos de la familia</h2>
        <form id="family-name-form" class="stack" style="margin-top:8px">
          <label class="fld">Nombre
            <input name="name" required maxlength="120" value="${esc(family.name || user.familyId)}">
          </label>
          <button class="btn primary" type="submit">Guardar nombre</button>
        </form>
      </section>
      <section class="card">
        <h2>Invitar integrante</h2>
        <p class="note">La persona debe tener una cuenta Google o Firebase con correo verificado.</p>
        <form id="family-invite-form" class="stack" style="margin-top:8px">
          <label class="fld">Correo
            <input name="email" type="email" required maxlength="320" autocomplete="off">
          </label>
          <label class="fld">Permiso
            <select name="role">${roleOptions("reader")}</select>
          </label>
          <button class="btn primary" type="submit">Invitar</button>
        </form>
      </section>
      <section class="card">
        <h2>Permisos por integrante</h2>
        <p class="note">Los lectores y editores son de solo lectura. Un administrador puede gestionar la familia.</p>
        <div class="scroll" style="margin-top:8px">
          <table class="tbl">
            <thead><tr><th>Integrante</th><th>Rol</th><th>Activo</th><th></th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>
    `;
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
      const results = await Promise.all([familyRef.get(), familyRef.collection("members").get()]);
      if (expectedGeneration !== generation || accessKey() !== expectedKey || !host.isConnected) return;
      render(host, user, results[0], results[1]);
    } catch (error) {
      if (expectedGeneration !== generation || !host.isConnected) return;
      host.innerHTML = `<p class="neg">${esc(errorMessage(error))}</p>`;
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
      const result = await callable("createFamily", { name: form.elements.name.value });
      closeModal();
      if (root.FaminanzasAuth) await root.FaminanzasAuth.refreshFamilies(result.data.familyId);
      toast(`Familia ${result.data.name} creada. Quedaste como administrador.`);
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
      const result = await callable("renameFamily", { familyId: user.familyId, name: form.elements.name.value });
      toast(`Nombre de la familia actualizado a ${result.data.name}.`);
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
      const result = await callable("inviteMember", {
        familyId: user.familyId,
        email: form.elements.email.value,
        role: form.elements.role.value
      });
      form.reset();
      toast(`${result.data.email} fue agregado como ${result.data.role}.`);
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
      await callable("updateMember", { familyId: user.familyId, memberId, role, active });
      toast("Permisos del integrante actualizados.");
      if (user.uid === memberId && root.FaminanzasAuth) await root.FaminanzasAuth.refreshFamilies(user.familyId);
      await mount();
    } catch (error) {
      toast(errorMessage(error));
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }

  root.FaminanzasFamilyAdmin = { view, mount, unmount, alive, openCreateFamily };

  if (root.document) {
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
    });
  }
})(window);
