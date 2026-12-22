// Conexión del módulo de reuniones (copiado de Gestión) con Faminanzas.
// Aquí está TODO lo que cambia respecto a Gestión: dónde se guardan los datos
// (families/{familyId}/meetings), quién puede escribir y de dónde salen proyectos y personas.
import { mountMeetings } from "./ui.js";
import { createStore } from "./repo.js";

const root = window;
let user = null, db = null, store = null, api = null, el = null;
let extra = { projects: [], people: [] };
let vis = { reuniones_lector: false };   // ¿los lectores de la familia ven las reuniones? (config/visibilidad)
function cfg(n) { return db.collection("families").doc(user.familyId).collection("config").doc(n); }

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

// Interruptor de la familia: lo cambia el admin y las reglas de Firestore lo hacen cumplir.
async function cargarVisibilidad() {
  try {
    const v = await cfg("visibilidad").get();
    vis = { reuniones_lector: !!(v.exists && v.data().reuniones_lector === true) };
  } catch (e) { vis = { reuniones_lector: false }; }
}

// Proyectos y personas de la familia: dos lecturas en total por sesión (config/proyectos y config/ajustes).
async function cargarContexto() {
  extra = { projects: [], people: [] };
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
  /** ¿Los lectores ven las reuniones en esta familia? */
  lectorVe() { return vis.reuniones_lector === true; },
  view() {
    const admin = user && user.role === "admin";
    const sw = admin
      ? '<label class="note" style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" id="mt-vis"' + (vis.reuniones_lector ? " checked" : "") +
        '> Los lectores de la familia pueden ver las reuniones (solo lectura)</label>'
      : "";
    return sw + '<div id="mt-root"></div>';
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
  stop() { parar(); if (store) { store.stop(); store = null; } extra = { projects: [], people: [] }; vis = { reuniones_lector: false }; }
};
root.FMReuniones = FMReuniones;

document.addEventListener("faminanzas-role-ready", (e) => {
  const u = e.detail;
  if (!u || !u.familyId) return;
  if (user && user.uid !== u.uid) FMReuniones.stop();
  user = u; db = root.firebase.firestore();
  cargarVisibilidad().then(() => { if (typeof root.faminanzasRender === "function") root.faminanzasRender(); });
});
document.addEventListener("change", async (e) => {
  if (!e.target || e.target.id !== "mt-vis" || !user || user.role !== "admin") return;
  const on = e.target.checked;
  try {
    await cfg("visibilidad").set({ reuniones_lector: on }, { merge: true });
    vis = { reuniones_lector: on };
    root.faminanzasToast && root.faminanzasToast(on ? "Los lectores ahora ven las reuniones" : "Los lectores ya no ven las reuniones");
  } catch (err) { console.error(err); e.target.checked = !on; root.faminanzasToast && root.faminanzasToast("No se pudo guardar el cambio"); }
});
if (root.faminanzasUser && root.faminanzasUser.familyId) {   // el acceso ya se había resuelto
  user = root.faminanzasUser; db = root.firebase.firestore(); cargarVisibilidad();
}
try {
  root.firebase.auth().onAuthStateChanged((u) => { if (!u) { FMReuniones.stop(); user = null; } });
} catch (e) { /* sin Firebase */ }
if (location.hash === "#reuniones" && typeof root.faminanzasRender === "function") root.faminanzasRender();
