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

  const auth = hasFirebase ? firebase.auth() : null;
  const db = hasFirebase && typeof firebase.firestore === "function" ? firebase.firestore() : null;
  const provider = hasFirebase && firebase.auth.GoogleAuthProvider ?
    new firebase.auth.GoogleAuthProvider() : null;
  const familyId = window.FAMINANZAS_FAMILY_ID || "nz";
  const Access = window.FaminanzasAccess;

  let currentUser = null;
  let memberSession = null;
  let demoRequested = false;
  let generation = 0;
  let verifyMembership = null;
  let membershipWatch = null;

  function clearMembershipWatch() {
    if (membershipWatch) {
      try { membershipWatch(); } catch (error) { /* ya estaba cancelado */ }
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

  function createPanel() {
    const box = document.createElement("div");
    box.className = "card";
    box.style.margin = "16px";
    box.innerHTML = `
      <h2>Acceso a Faminanzas</h2>
      <p id="auth-status">Verificando sesión...</p>
      <div class="stack" style="gap:8px;flex-wrap:wrap">
        <button class="btn primary" id="login">Entrar con Google</button>
        <button class="btn" id="demo-mode">Ver maqueta de ejemplo</button>
        <button class="btn" id="member-mode" hidden>Volver a mi familia</button>
        <button class="btn" id="logout" hidden>Cerrar sesión</button>
      </div>
    `;
    document.body.prepend(box);

    const status = box.querySelector("#auth-status");
    const login = box.querySelector("#login");
    const demoBtn = box.querySelector("#demo-mode");
    const memberBtn = box.querySelector("#member-mode");
    const logout = box.querySelector("#logout");

    function updateButtons() {
      login.hidden = !!currentUser;
      logout.hidden = !currentUser;
      memberBtn.hidden = !(currentUser && memberSession && demoRequested);
      demoBtn.hidden = false;
      if (!auth) {
        login.disabled = true;
        login.textContent = "Inicio no disponible";
      }
    }

    function showDemo(user, message) {
      window.faminanzasUser = {
        uid: user ? user.uid : null,
        email: user ? user.email : null,
        familyId: null,
        role: "demo",
        isDemo: true
      };
      status.textContent = message;
      accessChanged();
      updateButtons();
    }

    function showMember(user, member) {
      const role = member && Access.normalizeRole(member.role);
      if (!member || member.active !== true || !role || role === "demo") {
        clearMembershipWatch();
        memberSession = null;
        demoRequested = false;
        showDemo(user, "Tu membresía no está activa o no tiene un rol disponible. Estás en la maqueta de ejemplo.");
        return;
      }
      const sessionUser = {
        uid: user.uid,
        email: user.email,
        familyId,
        role,
        storedRole: String(member.role || "").trim().toLowerCase(),
        active: true,
        isDemo: false
      };
      memberSession = { user, member };
      demoRequested = false;
      window.faminanzasUser = sessionUser;
      status.textContent = `Sesión activa: ${user.email} · Rol: ${Access.roleLabel(sessionUser)} · Familia: ${familyId}`;
      document.dispatchEvent(new CustomEvent("faminanzas-role-ready", { detail: sessionUser }));
      accessChanged();
      updateButtons();
    }

    function watchMembership(user, expectedGeneration) {
      clearMembershipWatch();
      if (expectedGeneration !== generation || !db) return;
      const ref = db
        .collection("families")
        .doc(familyId)
        .collection("members")
        .doc(user.uid);
      // Si el adaptador no ofrece onSnapshot, se conserva la verificación inicial.
      if (typeof ref.onSnapshot !== "function") return;
      membershipWatch = ref.onSnapshot(function (snapshot) {
        if (expectedGeneration !== generation || !currentUser || currentUser.uid !== user.uid) return;
        const member = snapshot.exists ? snapshot.data() || {} : null;
        const role = member && Access.normalizeRole(member.role);
        if (!member || member.active !== true || !role || role === "demo") {
          clearMembershipWatch();
          memberSession = null;
          demoRequested = false;
          showDemo(user, `Sesión activa: ${user.email} · Tu membresía ya no está habilitada; volviste a la maqueta.`);
          return;
        }
        memberSession = { user, member };
        if (demoRequested) {
          showDemo(user, `Sesión activa: ${user.email} · Maqueta de ejemplo con datos ficticios.`);
        } else {
          showMember(user, member);
        }
      }, function () {
        if (expectedGeneration !== generation) return;
        clearMembershipWatch();
        memberSession = null;
        showDemo(user, `Sesión activa: ${user.email} · No pudimos verificar tu membresía; estás en la maqueta.`);
      });
    }

    verifyMembership = async function (user, expectedGeneration) {
      clearMembershipWatch();
      status.textContent = "Verificando acceso a la familia...";
      try {
        if (!db) throw new Error("Firestore no está disponible");
        const snapshot = await db
          .collection("families")
          .doc(familyId)
          .collection("members")
          .doc(user.uid)
          .get();
        if (expectedGeneration !== generation) return;

        const member = snapshot.exists ? snapshot.data() || {} : null;
        const role = member && Access.normalizeRole(member.role);
        if (!member || member.active !== true || !role || role === "demo") {
          memberSession = null;
          showDemo(
            user,
            `Sesión activa: ${user.email} · Tu usuario no está incluido en la familia; puedes explorar la maqueta.`
          );
          return;
        }
        memberSession = { user, member };
        watchMembership(user, expectedGeneration);
        if (demoRequested) {
          showDemo(user, `Sesión activa: ${user.email} · Maqueta de ejemplo con datos ficticios.`);
        } else {
          showMember(user, member);
        }
      } catch (error) {
        if (expectedGeneration !== generation) return;
        console.warn("No se pudo verificar la membresía; se muestra la maqueta:", error);
        clearMembershipWatch();
        memberSession = null;
        showDemo(
          user,
          `Sesión activa: ${user.email} · No pudimos verificar tu familia; estás en la maqueta de ejemplo.`
        );
      }
    };

    login.addEventListener("click", async function () {
      if (!auth) return;
      status.textContent = "Abriendo Google...";
      demoRequested = false;
      try {
        await auth.signInWithPopup(provider);
      } catch (error) {
        console.error(error);
        status.textContent = "No fue posible iniciar sesión: " + error.message;
      }
    });

    demoBtn.addEventListener("click", function () {
      demoRequested = true;
      showDemo(
        currentUser,
        currentUser ?
          `Sesión activa: ${currentUser.email} · Maqueta de ejemplo con datos ficticios.` :
          "Maqueta de ejemplo activa · Datos ficticios; no se guardan ni se envían."
      );
    });

    memberBtn.addEventListener("click", async function () {
      if (!currentUser) return;
      const expectedGeneration = ++generation;
      demoRequested = false;
      await verifyMembership(currentUser, expectedGeneration);
    });

    logout.addEventListener("click", async function () {
      if (!auth) return;
      try {
        await auth.signOut();
      } catch (error) {
        console.error(error);
        status.textContent = "No fue posible cerrar la sesión: " + error.message;
      }
    });

    authStateListener();
    updateButtons();
  }

  function authStateListener() {
    if (!auth) {
      clearMembershipWatch();
      currentUser = null;
      window.faminanzasUser = { role: "demo", isDemo: true, familyId: null };
      const status = document.querySelector("#auth-status");
      if (status) status.textContent = "Maqueta de ejemplo · El inicio de sesión no está disponible.";
      accessChanged();
      return;
    }

    auth.onAuthStateChanged(async function (user) {
      clearMembershipWatch();
      const expectedGeneration = ++generation;
      currentUser = user || null;
      memberSession = null;
      demoRequested = false;

      if (!currentUser) {
        const status = document.querySelector("#auth-status");
        window.faminanzasUser = { role: "demo", isDemo: true, familyId: null };
        if (status) status.textContent = "Estás en la maqueta de ejemplo. Inicia sesión con Google para ver tu familia.";
        accessChanged();
        const login = document.querySelector("#login");
        const logout = document.querySelector("#logout");
        const member = document.querySelector("#member-mode");
        if (login) login.hidden = false;
        if (logout) logout.hidden = true;
        if (member) member.hidden = true;
        return;
      }

      // No dejamos datos de una sesión anterior visibles mientras se valida la nueva.
      const status = document.querySelector("#auth-status");
      window.faminanzasUser = {
        uid: currentUser.uid,
        email: currentUser.email,
        familyId: null,
        role: "demo",
        isDemo: true
      };
      if (status) status.textContent = "Verificando acceso a la familia...";
      accessChanged();
      const login = document.querySelector("#login");
      const logout = document.querySelector("#logout");
      const member = document.querySelector("#member-mode");
      if (login) login.hidden = true;
      if (logout) logout.hidden = false;
      if (member) member.hidden = true;
      await verifyMembership(currentUser, expectedGeneration);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", createPanel);
  } else {
    createPanel();
  }
})();
