(function () {
  const config = {
    apiKey: "AIzaSyCHvRHg7Ok1lJmZjnsI56d9giSe9LXfNUo",
    authDomain: "finanzasnz-16d54.firebaseapp.com",
    projectId: "finanzasnz-16d54",
    storageBucket: "finanzasnz-16d54.firebasestorage.app",
    messagingSenderId: "397626969769",
    appId: "1:397626969769:web:335267b0ff4b80f91f23b8"
  };

  const hasFirebase = typeof firebase !== "undefined" && !!firebase.apps &&
    typeof firebase.auth === "function";
  if (hasFirebase && !firebase.apps.length) firebase.initializeApp(config);

  const auth = hasFirebase && typeof firebase.auth === "function" ? firebase.auth() : null;
  const db = hasFirebase && typeof firebase.firestore === "function" ? firebase.firestore() : null;
  const provider = hasFirebase && firebase.auth.GoogleAuthProvider ?
    new firebase.auth.GoogleAuthProvider() : null;
  const Access = window.FaminanzasAccess;
  const legacyFamilyId = window.FAMINANZAS_FAMILY_ID || "nz";

  let currentUser = null;
  let memberSession = null;
  let demoRequested = false;
  let generation = 0;
  let verifyMembership = null;
  let membershipWatch = null;
  let families = [];
  let familyId = null;
  let updateAuthButtons = function () { };

  function clearMembershipWatch() {
    if (membershipWatch) {
      try { membershipWatch(); } catch (error) { }
      membershipWatch = null;
    }
  }

  function renderApp() {
    if (typeof window.faminanzasRender === "function") window.faminanzasRender();
  }

  function accessChanged() {
    document.dispatchEvent(new CustomEvent("faminanzas-access-changed", {
      detail: window.faminanzasUser
    }));
    renderApp();
  }

  function setStatus(message) {
    const status = document.querySelector("#auth-status");
    if (status) status.textContent = message;
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    }[character]));
  }

  function hasVerifiedEmail(user) {
    return !!user && !!user.email && user.emailVerified !== false;
  }

  function preferenceKey(uid) {
    return `faminanzas:family:${uid}`;
  }

  function readPreferredFamily(uid) {
    try { return window.localStorage.getItem(preferenceKey(uid)) || ""; } catch (error) { return ""; }
  }

  function storePreferredFamily(uid, id) {
    try {
      if (id) window.localStorage.setItem(preferenceKey(uid), id);
      else window.localStorage.removeItem(preferenceKey(uid));
    } catch (error) { }
  }

  function showDemo(user, message, extra) {
    window.faminanzasUser = Object.assign({
      uid: user ? user.uid : null,
      email: user ? user.email : null,
      familyId: null,
      familyName: null,
      role: "demo",
      isDemo: true,
      authenticated: !!user,
      needsFamily: false
    }, extra || {});
    setStatus(message);
    accessChanged();
    updateAuthButtons();
  }

  function showNoFamilies(user, message) {
    memberSession = null;
    demoRequested = false;
    familyId = null;
    showDemo(user, message, { authenticated: true, needsFamily: true });
  }

  function showMember(user, member) {
    const role = member && Access.normalizeRole(member.role);
    if (!member || member.active !== true || !role || role === "demo") {
      clearMembershipWatch();
      memberSession = null;
      demoRequested = false;
      showDemo(user, "Tu membresía no está activa o no tiene un rol disponible. Estás en la maqueta de ejemplo.", {
        authenticated: true,
        needsFamily: families.length === 0
      });
      return;
    }
    const selected = families.find(item => item.familyId === familyId);
    const sessionUser = {
      uid: user.uid,
      email: user.email,
      familyId,
      familyName: selected && selected.name ? selected.name : familyId,
      role,
      storedRole: String(member.role || "").trim().toLowerCase(),
      active: true,
      isDemo: false,
      authenticated: true,
      needsFamily: false
    };
    memberSession = { user, member };
    demoRequested = false;
    window.faminanzasUser = sessionUser;
    setStatus(`Sesión activa: ${user.email} · Rol: ${Access.roleLabel(sessionUser)} · Familia: ${sessionUser.familyName}`);
    document.dispatchEvent(new CustomEvent("faminanzas-role-ready", { detail: sessionUser }));
    accessChanged();
    updateAuthButtons();
  }

  function watchMembership(user, expectedGeneration, expectedFamilyId) {
    clearMembershipWatch();
    if (expectedGeneration !== generation || !db) return;
    const ref = db
      .collection("families")
      .doc(expectedFamilyId)
      .collection("members")
      .doc(user.uid);
    if (typeof ref.onSnapshot !== "function") return;
    membershipWatch = ref.onSnapshot(function (snapshot) {
      if (expectedGeneration !== generation || !currentUser || currentUser.uid !== user.uid || familyId !== expectedFamilyId) return;
      const member = snapshot.exists ? snapshot.data() || {} : null;
      const role = member && Access.normalizeRole(member.role);
      if (!member || member.active !== true || !role || role === "demo") {
        clearMembershipWatch();
        memberSession = null;
        demoRequested = false;
        showDemo(user, `Sesión activa: ${user.email} · Tu membresía ya no está habilitada; volviste a la maqueta.`, {
          authenticated: true,
          needsFamily: families.length === 0
        });
        return;
      }
      memberSession = { user, member };
      if (demoRequested) {
        showDemo(user, `Sesión activa: ${user.email} · Maqueta de ejemplo con datos ficticios.`, { authenticated: true });
      } else {
        showMember(user, member);
      }
    }, function () {
      if (expectedGeneration !== generation) return;
      clearMembershipWatch();
      memberSession = null;
      showDemo(user, `Sesión activa: ${user.email} · No pudimos verificar tu membresía; estás en la maqueta.`, {
        authenticated: true,
        needsFamily: families.length === 0
      });
    });
  }

  verifyMembership = async function (user, expectedGeneration, expectedFamilyId) {
    clearMembershipWatch();
    if (expectedGeneration !== generation || !currentUser || currentUser.uid !== user.uid || familyId !== expectedFamilyId) return;
    setStatus("Verificando acceso a la familia...");
    try {
      if (!db) throw new Error("Firestore no está disponible");
      const snapshot = await db
        .collection("families")
        .doc(expectedFamilyId)
        .collection("members")
        .doc(user.uid)
        .get();
      if (expectedGeneration !== generation || familyId !== expectedFamilyId) return;

      const member = snapshot.exists ? snapshot.data() || {} : null;
      const role = member && Access.normalizeRole(member.role);
      if (!member || member.active !== true || !role || role === "demo") {
        memberSession = null;
        showDemo(
          user,
          `Sesión activa: ${user.email} · Tu usuario no está incluido en la familia ${expectedFamilyId}; puedes explorar la maqueta o crear una familia.`,
          { authenticated: true, needsFamily: families.length === 0 }
        );
        return;
      }
      memberSession = { user, member };
      // Los integrantes creados a mano en Firebase no tienen correo: cada quien completa el suyo.
      if (!member.email && user.email) {
        db.collection("families").doc(expectedFamilyId).collection("members").doc(user.uid)
          .update({ email: user.email.toLowerCase(), updatedAt: firebase.firestore.FieldValue.serverTimestamp() })
          .catch(error => console.warn("No se pudo guardar el correo:", error.message));
      }
      watchMembership(user, expectedGeneration, expectedFamilyId);
      if (demoRequested) {
        showDemo(user, `Sesión activa: ${user.email} · Maqueta de ejemplo con datos ficticios.`, { authenticated: true });
      } else {
        showMember(user, member);
      }
    } catch (error) {
      if (expectedGeneration !== generation) return;
      clearMembershipWatch();
      memberSession = null;
      showDemo(
        user,
        `Sesión activa: ${user.email} · No pudimos verificar tu familia; estás en la maqueta de ejemplo.`,
        { authenticated: true, needsFamily: families.length === 0 }
      );
    }
  };

  async function discoverFamilies(user) {
    if (!db) throw new Error("Firestore no está disponible");
    let entries = [];
    try {
      const snapshot = await db.collection("userFamilies").doc(user.uid).collection("families").get();
      entries = snapshot.docs
        .map(doc => Object.assign({}, doc.data() || {}, { familyId: doc.id }))
        .filter(item => item.active === true && Access.normalizeRole(item.role));
    } catch (error) {
      entries = [];
    }
    if (!entries.some(item => item.familyId === legacyFamilyId)) {
      try {
        const legacy = await db.collection("families").doc(legacyFamilyId).collection("members").doc(user.uid).get();
        const member = legacy.exists ? legacy.data() || {} : null;
        if (member && member.active === true && Access.normalizeRole(member.role)) {
          entries.push({ familyId: legacyFamilyId, role: member.role, active: true });
        }
      } catch (error) {
        if (!entries.length) throw error;
      }
    }
    return Promise.all(entries.map(async entry => {
      let name = entry.familyId;
      try {
        const family = await db.collection("families").doc(entry.familyId).get();
        if (family.exists && family.data() && family.data().name) name = family.data().name;
      } catch (error) {
        name = entry.familyId;
      }
      return {
        familyId: entry.familyId,
        name,
        role: Access.normalizeRole(entry.role),
        active: true
      };
    }));
  }

  async function loadFamilies(user, expectedGeneration, preferredId) {
    setStatus("Cargando tus familias...");
    let discovered;
    try {
      discovered = await discoverFamilies(user);
    } catch (error) {
      if (expectedGeneration !== generation) return;
      families = [];
      familyId = null;
      showNoFamilies(user, "No pudimos cargar tus familias. Puedes intentar crear una familia nueva.");
      return;
    }
    if (expectedGeneration !== generation || currentUser.uid !== user.uid) return;
    families = discovered;
    const stored = preferredId || window.FAMINANZAS_FAMILY_ID || readPreferredFamily(user.uid);
    familyId = families.some(item => item.familyId === stored) ? stored :
      (families.length ? families[0].familyId : null);
    storePreferredFamily(user.uid, familyId);
    updateAuthButtons();
    if (!familyId) {
      showNoFamilies(user, "Tu cuenta aún no pertenece a una familia. Crea una familia nueva para comenzar.");
      return;
    }
    await verifyMembership(user, expectedGeneration, familyId);
  }

  async function refreshFamilies(preferredId) {
    if (!currentUser || !hasVerifiedEmail(currentUser)) return [];
    const expectedGeneration = ++generation;
    clearMembershipWatch();
    await loadFamilies(currentUser, expectedGeneration, preferredId || familyId);
    return families.map(item => Object.assign({}, item));
  }

  async function selectFamily(nextFamilyId) {
    if (!currentUser || !families.some(item => item.familyId === nextFamilyId)) return;
    familyId = nextFamilyId;
    storePreferredFamily(currentUser.uid, familyId);
    demoRequested = false;
    const expectedGeneration = ++generation;
    clearMembershipWatch();
    updateAuthButtons();
    await verifyMembership(currentUser, expectedGeneration, familyId);
  }

  function createPanel() {
    const box = document.createElement("div");
    box.className = "card";
    box.style.margin = "16px";
    box.innerHTML = `
      <h2>Acceso a Faminanzas</h2>
      <p id="auth-status">Verificando sesión...</p>
      <div class="stack" style="gap:8px;flex-wrap:wrap">
        <button class="btn primary" id="login" type="button">Entrar con Google</button>
        <button class="btn" id="demo-mode" type="button">Ver maqueta de ejemplo</button>
        <button class="btn" id="member-mode" type="button" hidden>Volver a mi familia</button>
        <button class="btn" id="logout" type="button" hidden>Cerrar sesión</button>
      </div>
      <div id="family-invitations" class="list" hidden style="margin-top:12px"></div>
      <div id="family-controls" class="stack" hidden style="margin-top:12px;gap:8px">
        <label for="family-selector">Familia activa</label>
        <select id="family-selector"></select>
        <button class="btn" id="new-family" type="button">Nueva familia</button>
      </div>
    `;
    document.body.prepend(box);

    const login = box.querySelector("#login");
    const demoBtn = box.querySelector("#demo-mode");
    const memberBtn = box.querySelector("#member-mode");
    const logout = box.querySelector("#logout");
    const familyControls = box.querySelector("#family-controls");
    const familySelector = box.querySelector("#family-selector");
    const newFamily = box.querySelector("#new-family");

    function updateButtons() {
      login.hidden = !!currentUser;
      logout.hidden = !currentUser;
      memberBtn.hidden = !(currentUser && memberSession && demoRequested);
      demoBtn.hidden = false;
      if (!auth) {
        login.disabled = true;
        login.textContent = "Inicio no disponible";
      }
      const verified = !!currentUser && hasVerifiedEmail(currentUser);
      familyControls.hidden = !verified;
      if (verified) {
        familySelector.innerHTML = families.length ? families.map(item =>
          `<option value="${esc(item.familyId)}">${esc(item.name || item.familyId)}</option>`
        ).join("") : '<option value="">Sin familias</option>';
        familySelector.value = familyId || "";
        familySelector.disabled = families.length === 0;
      }
    }

    updateAuthButtons = updateButtons;

    login.addEventListener("click", async function () {
      if (!auth) return;
      setStatus("Abriendo Google...");
      demoRequested = false;
      try {
        await auth.signInWithPopup(provider);
      } catch (error) {
        console.error(error);
        setStatus("No fue posible iniciar sesión: " + error.message);
      }
    });

    demoBtn.addEventListener("click", function () {
      demoRequested = true;
      showDemo(
        currentUser,
        currentUser ?
          `Sesión activa: ${currentUser.email} · Maqueta de ejemplo con datos ficticios.` :
          "Maqueta de ejemplo activa · Datos ficticios; no se guardan ni se envían.",
        { authenticated: !!currentUser }
      );
    });

    memberBtn.addEventListener("click", async function () {
      if (!currentUser || !familyId) return;
      const expectedGeneration = ++generation;
      demoRequested = false;
      clearMembershipWatch();
      await verifyMembership(currentUser, expectedGeneration, familyId);
    });

    familySelector.addEventListener("change", function () {
      selectFamily(familySelector.value);
    });

    newFamily.addEventListener("click", function () {
      if (window.FaminanzasFamilyAdmin) window.FaminanzasFamilyAdmin.openCreateFamily();
      else setStatus("El módulo de familias no está disponible.");
    });

    logout.addEventListener("click", async function () {
      if (!auth) return;
      try {
        await auth.signOut();
      } catch (error) {
        console.error(error);
        setStatus("No fue posible cerrar la sesión: " + error.message);
      }
    });

    authStateListener();
    updateAuthButtons();
  }

  function authStateListener() {
    if (!auth) {
      clearMembershipWatch();
      currentUser = null;
      memberSession = null;
      families = [];
      familyId = null;
      window.faminanzasUser = { role: "demo", isDemo: true, familyId: null, authenticated: false };
      setStatus("Maqueta de ejemplo · El inicio de sesión no está disponible.");
      accessChanged();
      updateAuthButtons();
      return;
    }

    auth.onAuthStateChanged(async function (user) {
      clearMembershipWatch();
      const expectedGeneration = ++generation;
      currentUser = user || null;
      memberSession = null;
      demoRequested = false;
      families = [];
      familyId = null;

      if (!currentUser) {
        window.faminanzasUser = { role: "demo", isDemo: true, familyId: null, authenticated: false };
        setStatus("Estás en la maqueta de ejemplo. Inicia sesión con Google para ver tu familia.");
        accessChanged();
        updateAuthButtons();
        return;
      }

      window.faminanzasUser = {
        uid: currentUser.uid,
        email: currentUser.email,
        familyId: null,
        familyName: null,
        role: "demo",
        isDemo: true,
        authenticated: true,
        needsFamily: true
      };
      setStatus("Verificando acceso a la familia...");
      accessChanged();
      updateAuthButtons();
      if (!hasVerifiedEmail(currentUser)) {
        showDemo(currentUser, "Debes verificar tu correo electrónico para crear o acceder a una familia.", {
          authenticated: true,
          needsFamily: false
        });
        return;
      }
      await loadFamilies(currentUser, expectedGeneration, null);
    });
  }

  window.FaminanzasAuth = {
    refreshFamilies,
    selectFamily,
    getFamilies: () => families.map(item => Object.assign({}, item)),
    getFamilyId: () => familyId,
    canCreateFamily: () => !!currentUser && hasVerifiedEmail(currentUser)
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", createPanel);
  } else {
    createPanel();
  }
})();
