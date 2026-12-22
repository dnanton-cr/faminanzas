// Conexión del módulo de reuniones (copiado de Gestión) con Faminanzas.
// Aquí está TODO lo que cambia respecto a Gestión: dónde se guardan los datos
// (families/{familyId}/meetings), quién puede escribir y de dónde salen proyectos y personas.
import { mountMeetings } from "./ui.js";
import { createStore } from "./repo.js";

const root = window;
const Access = root.FaminanzasAccess;
let user = null, db = null, store = null, api = null, el = null;
let lastAccessKey = null;
let accessGeneration = 0;
let mountedGeneration = -1, mountedCanWrite = null;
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
async function cargarVisibilidad(expectedGeneration) {
  if (expectedGeneration !== accessGeneration) return;
  const expectedUser = user;
  try {
    const v = await cfg("visibilidad").get();
    if (expectedGeneration !== accessGeneration || user !== expectedUser) return;
    vis = { reuniones_lector: !!(v.exists && v.data().reuniones_lector === true) };
  } catch (e) {
    if (expectedGeneration !== accessGeneration || user !== expectedUser) return;
    vis = { reuniones_lector: false };
  }
}

// Proyectos y personas: se combinan las colecciones reales con las fuentes legacy.
async function cargarContexto(expectedGeneration) {
  const expectedUser = user;
  extra = { projects: [], people: [] };
  const esActual = () => expectedGeneration === accessGeneration && user === expectedUser;
  if (!esActual()) return;
  const base = db.collection("families").doc(user.familyId);
  const read = (promise) => promise.catch(() => null);
  const [configProjects, configSettings, projectDocs, peopleDocs] = await Promise.all([
    read(cfg("proyectos").get()), read(cfg("ajustes").get()),
    read(base.collection("proyectos").get()), read(base.collection("personas").get())
  ]);
  if (!esActual()) return;
  const addProjects = (items) => {
    const known = new Set(extra.projects.map((p) => String(p.id)));
    (items || []).forEach((item) => {
      if (!item) return;
      const id = String(item.id || ""), title = String(item.title || item.n || item.name || item.nombre || "");
      if (!id || !title || known.has(id)) return;
      known.add(id);
      extra.projects.push({ id, title });
    });
  };
  const addPeople = (items) => {
    const known = new Set(extra.people.map((name) => String(name).toLowerCase()));
    (items || []).forEach((name) => {
      const value = String(name || "").trim(), key = value.toLowerCase();
      if (!value || known.has(key)) return;
      known.add(key);
      extra.people.push(value);
    });
  };
  if (configProjects && configProjects.exists && Array.isArray(configProjects.data().items)) addProjects(configProjects.data().items);
  if (configSettings && configSettings.exists && configSettings.data().personas) addPeople(Object.values(configSettings.data().personas));
  if (projectDocs) projectDocs.docs.forEach((doc) => addProjects([Object.assign({}, doc.data() || {}, { id: doc.id })]));
  if (peopleDocs) peopleDocs.docs.forEach((doc) => {
    const data = doc.data() || {};
    addPeople([data.n || data.name || data.nombre || data.title || data.email || data.correo]);
  });
}

function ctx() {
  return {
    store,
    projects: () => {
      const ids = new Set(extra.projects.map((p) => String(p.id)));
      const huerfanos = store.list().flatMap((m) => m.projectIds).filter((id, i, a) => !ids.has(String(id)) && a.indexOf(id) === i)
        .map((id) => ({ id, title: id }));
      return extra.projects.concat(huerfanos);
    },
    people: () => extra.people,
    me: () => { const u = root.firebase.auth().currentUser; return (u && (u.displayName || u.email)) || (user && user.email) || ""; },
    canWrite: () => Access ? Access.canWrite(user) : !!user && user.role === "admin",
    toast: (m) => { if (typeof root.faminanzasToast === "function") root.faminanzasToast(m); }
  };
}

function parar() {
  if (api) { try { api.destroy(); } catch (e) { console.error(e); } api = null; }
  el = null;
  mountedGeneration = -1;
  mountedCanWrite = null;
}

const FMReuniones = {
  /** ¿Los lectores ven las reuniones en esta familia? */
  lectorVe() { return vis.reuniones_lector === true; },
  view() {
    const admin = Access ? Access.canWrite(user) : !!user && user.role === "admin";
    const sw = admin
      ? '<label class="note" style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" id="mt-vis"' + (vis.reuniones_lector ? " checked" : "") +
        '> Los lectores de la familia pueden ver las reuniones (solo lectura)</label>'
      : "";
    return sw + '<div id="mt-root"></div>';
  },
  /** ¿Ya hay una pantalla de reuniones viva en la página? (evita reconstruirla y perder lo que se escribe) */
  alive() {
    return !!(api && el && el.isConnected)
      && mountedGeneration === accessGeneration
      && mountedCanWrite === ctx().canWrite();
  },
  async mount() {
    const host = document.getElementById("mt-root");
    if (!host || !user || !db) return;
    // Las reglas compatibles permiten leer Reuniones a admin o cuando la familia
    // habilitó la visibilidad para lectores; no iniciamos una escucha si se deniega.
    const canRead = Access ? (Access.canWrite(user) || vis.reuniones_lector)
      : !!user && (((user.storedRole || user.role) === "admin") || vis.reuniones_lector);
    if (!canRead || (Access && !Access.canRead(user))) { parar(); return; }
    const expectedGeneration = accessGeneration;
    parar();
    if (!store) {
      const newStore = createStore(firestoreRepo());
      await cargarContexto(expectedGeneration);
      if (expectedGeneration !== accessGeneration || !user || !db) {
        newStore.stop();
        return;
      }
      store = newStore;
      store.start();
    } else {
      await cargarContexto(expectedGeneration);
      if (expectedGeneration !== accessGeneration || !user || !db) return;
    }
    const h2 = document.getElementById("mt-root");
    if (!h2 || expectedGeneration !== accessGeneration) return; // se cambió de vista o sesión
    el = h2;
    api = mountMeetings(el, ctx());
    mountedGeneration = accessGeneration;
    mountedCanWrite = ctx().canWrite();
  },
  unmount() { parar(); },
  stop() { parar(); if (store) { store.stop(); store = null; } extra = { projects: [], people: [] }; vis = { reuniones_lector: false }; }
};
root.FMReuniones = FMReuniones;

function aplicarAcceso(u) {
  const key = u ? [u.uid, u.familyId, u.storedRole || u.role, !!u.isDemo, u.active !== false].join("|") : "demo";
  if (key === lastAccessKey) return;
  const expectedGeneration = ++accessGeneration;
  lastAccessKey = key;
  if (!u || (Access && !Access.canRead(u)) || !u.familyId) {
    FMReuniones.stop();
    user = null;
    db = null;
    return;
  }
  if (user && (user.uid !== u.uid || user.familyId !== u.familyId)) FMReuniones.stop();
  user = u;
  db = root.firebase.firestore();
  cargarVisibilidad(expectedGeneration).then(() => {
    if (expectedGeneration !== accessGeneration) return;
    if (typeof root.faminanzasRender === "function") root.faminanzasRender();
  });
}

document.addEventListener("faminanzas-access-changed", (e) => aplicarAcceso(e.detail));
document.addEventListener("faminanzas-role-ready", (e) => aplicarAcceso(e.detail));
document.addEventListener("change", async (e) => {
  if (!e.target || e.target.id !== "mt-vis" || !user || (Access ? !Access.canWrite(user) : (user.storedRole || user.role) !== "admin")) return;
  const on = e.target.checked;
  try {
    await cfg("visibilidad").set({ reuniones_lector: on }, { merge: true });
    vis = { reuniones_lector: on };
    root.faminanzasToast && root.faminanzasToast(on ? "Los lectores ahora ven las reuniones" : "Los lectores ya no ven las reuniones");
  } catch (err) { console.error(err); e.target.checked = !on; root.faminanzasToast && root.faminanzasToast("No se pudo guardar el cambio"); }
});
if (root.faminanzasUser) aplicarAcceso(root.faminanzasUser);
try {
  root.firebase.auth().onAuthStateChanged((u) => { if (!u) aplicarAcceso(null); });
} catch (e) { /* sin Firebase */ }
if (location.hash === "#reuniones" && typeof root.faminanzasRender === "function") root.faminanzasRender();
