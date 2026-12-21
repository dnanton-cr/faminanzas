(function () {
  const config = {
    apiKey: "AIzaSyCHvRHg7Ok1lJmZjnsI56d9giSe9LXfNUo",
    authDomain: "finanzasnz-16d54.firebaseapp.com",
    projectId: "finanzasnz-16d54",
    storageBucket: "finanzasnz-16d54.firebasestorage.app",
    messagingSenderId: "397626969769",
    appId: "1:397626969769:web:335267b0ff4b80f91f23b8"
  };

  firebase.initializeApp(config);
  const auth = firebase.auth();
  const provider = new firebase.auth.GoogleAuthProvider();

  const box = document.createElement("div");
  box.className = "card";
  box.style.margin = "16px";
  box.innerHTML = `
    <h2>Acceso a Faminanzas</h2>
    <p id="auth-status">Inicia sesión para continuar.</p>
    <button class="btn primary" id="login">Entrar con Google</button>
    <button class="btn" id="logout" hidden>Cerrar sesión</button>
  `;
  document.body.prepend(box);

  const status = box.querySelector("#auth-status");
  const login = box.querySelector("#login");
  const logout = box.querySelector("#logout");

  login.onclick = () => auth.signInWithPopup(provider);
  logout.onclick = () => auth.signOut();

  auth.onAuthStateChanged(user => {
    if (!user) {
      status.textContent = "Debes iniciar sesión para continuar.";
      login.hidden = false;
      logout.hidden = true;
      return;
    }

    status.textContent = `Sesión activa: ${user.email}`;
    login.hidden = true;
    logout.hidden = false;
  });
})();
