// Conexión del módulo de reuniones (copiado de Gestión) con Faminanzas.
// Aquí está TODO lo que cambia respecto a Gestión: dónde se guardan los datos
// (families/{familyId}/meetings), quién puede escribir y de dónde salen proyectos y personas.
import { mountMeetings } from "./ui.js";
import { createStore } from "./repo.js";

const root = window;
let user = null, db = null, store = null, api = null, el = null;
let extra = { projects: [], people: [] };

function colRef() { return db.collection("families").doc(user.familyId).collection("meetings"); }

function firestoreRepo() {
  return {
    watch: (next, error) => Promise.resolve(colRef().onSnapshot(
      (s) => next(s.docs.map((d) => Object.assign({ id: d.id }, d.data())), !!(s.metadata && s.metadata.fromCache)),
      error)),
    save: async (id, body) => { const r = id ? colRef().doc(id) : colRef().doc(); await r.set(body); return r.id; },
    remove: (id) => colRef().doc(id).delete()
  };
}

// Proyectos y personas de la familia: dos lecturas en total por sesión (config/proyectos y config/ajustes).
async function cargarContexto() {
  extra = { projects: [], people: [] };
  const cfg = (n) => db.collection("families").doc(user.familyId).collection("config").doc(n);
  try {
    const p = await cfg("proyectos").get();
    if (p.exists && Array.isArray(p.data().items)) extra.projects = p.data().items.filter((x) => x && x.id && x.title);
  } catch (e) { /* sin proyectos: se puede escribir igual */ }
  try {
    const a = await cfg("ajustes").get();
    if (a.exists && a.data().personas) extra.people = Object.values(a.data().personas).filter(Boolean);
  } catch (e) { /* sin personas */ }
}

function ctx() {
  return {
    store,
    projects: () => {
      const ids = new Set(extra.projects.map((p) => p.id));
      const huerfanos = store.list().flatMap((m) => m.projectIds).filter((id, i, a) => !ids.has(id) && a.indexOf(id) === i)
        .map((id) => ({ id, title: id }));
      return extra.projects.concat(huerfanos);
    },
    people: () => extra.people,
    me: () => { const u = root.firebase.auth().currentUser; return (u && (u.displayName || u.email)) || (user && user.email) || ""; },
    canWrite: () => !!user && user.role === "admin",
    toast: (m) => { if (typeof root.faminanzasToast === "function") root.faminanzasToast(m); }
  };
}

function parar() {
  if (api) { try { api.destroy(); } catch (e) { console.error(e); } api = null; }
  el = null;
}

const FMReuniones = {
  view() {
    return '<div id="mt-root"></div>';
  },
  /** ¿Ya hay una pantalla de reuniones viva en la página? (evita reconstruirla y perder lo que se escribe) */
  alive() { return !!(api && el && el.isConnected); },
  async mount() {
    const host = document.getElementById("mt-root");
    if (!host || !user || !db) return;
    parar();
    if (!store) { store = createStore(firestoreRepo()); await cargarContexto(); store.start(); }
    const h2 = document.getElementById("mt-root");
    if (!h2) return;                       // se cambió de vista mientras cargaba
    el = h2;
    api = mountMeetings(el, ctx());
  },
  unmount() { parar(); },
  stop() { parar(); if (store) { store.stop(); store = null; } extra = { projects: [], people: [] }; }
};
root.FMReuniones = FMReuniones;

document.addEventListener("faminanzas-role-ready", (e) => {
  const u = e.detail;
  if (!u || !u.familyId) return;
  if (user && user.uid !== u.uid) FMReuniones.stop();
  user = u; db = root.firebase.firestore();
  if (location.hash === "#reuniones" && typeof root.faminanzasRender === "function") root.faminanzasRender();
});
if (root.faminanzasUser && root.faminanzasUser.familyId) {   // el acceso ya se había resuelto
  user = root.faminanzasUser; db = root.firebase.firestore();
}
try {
  root.firebase.auth().onAuthStateChanged((u) => { if (!u) { FMReuniones.stop(); user = null; } });
} catch (e) { /* sin Firebase */ }
if (location.hash === "#reuniones" && typeof root.faminanzasRender === "function") root.faminanzasRender();
