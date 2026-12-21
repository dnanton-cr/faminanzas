(function () {
  const config = {
    apiKey: "AIzaSyCHvRHg7Ok1lJmZjnsI56d9giSe9LXfNUo",
    authDomain: "finanzasnz-16d54.firebaseapp.com",
    projectId: "finanzasnz-16d54",
    storageBucket: "finanzasnz-16d54.firebasestorage.app",
    messagingSenderId: "397626969769",
    appId: "1:397626969769:web:335267b0ff4b80f91f23b8"
  };

  if (!firebase.apps.length) firebase.initializeApp(config);

  const auth = firebase.auth();
  const db = firebase.firestore();
  const provider = new firebase.auth.GoogleAuthProvider();

  function renderApp() {
    if (typeof window.faminanzasRender === "function") {
      window.faminanzasRender();
    }
  }

  function createPanel() {
    const box = document.createElement("div");
    box.className = "card";
    box.style.margin = "16px";
    box.innerHTML = `
      <h2>Acceso a Faminanzas</h2>
      <p id="auth-status">Verificando sesión...</p>
      <button class="btn primary" id="login">Entrar con Google</button>
      <button class="btn" id="logout" hidden>Cerrar sesión</button>
    `;

    document.body.prepend(box);

    const status = box.querySelector("#auth-status");
    const login = box.querySelector("#login");
    const logout = box.querySelector("#logout");

    login.addEventListener("click", async function () {
      status.textContent = "Abriendo Google...";
      try {
        await auth.signInWithPopup(provider);
      } catch (error) {
        console.error(error);
        status.textContent =
          "No fue posible iniciar sesión: " + error.message;
      }
    });

    logout.addEventListener("click", async function () {
      await auth.signOut();
    });

    auth.onAuthStateChanged(async function (user) {
      window.faminanzasUser = null;
      renderApp();

      if (!user) {
        status.textContent = "Debes iniciar sesión para continuar.";
        login.hidden = false;
        logout.hidden = true;
        renderApp();
        return;
      }

      login.hidden = true;
      logout.hidden = false;
      status.textContent = "Verificando acceso a la familia...";

      try {
        const ref = db
          .collection("families")
          .doc("nz")
          .collection("members")
          .doc(user.uid);

        const snapshot = await ref.get();

        if (!snapshot.exists || snapshot.data().active !== true) {
          status.textContent =
            "Tu usuario no tiene acceso a esta familia.";
          renderApp();
          return;
        }

        const member = snapshot.data();

        window.faminanzasUser = {
          uid: user.uid,
          email: user.email,
          familyId: "nz",
          role: member.role
        };

        renderApp();

        const roleName =
          member.role === "admin" ? "Administrador" : "Lector";

        status.textContent =
          `Sesión activa: ${user.email} · Rol: ${roleName}`;

        document.dispatchEvent(new CustomEvent(
          "faminanzas-role-ready",
          { detail: window.faminanzasUser }
        ));

        renderApp();

        console.log(
          "Acceso autorizado:",
          window.faminanzasUser
        );
      } catch (error) {
        console.error(error);
        status.textContent =
          "No se pudo verificar la membresía.";
        renderApp();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", createPanel);
  } else {
    createPanel();
  }
})();
