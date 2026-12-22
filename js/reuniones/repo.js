// Acceso a datos del módulo de reuniones. Aquí está TODA la diferencia entre Gestión y Faminanzas.
//
// Un "repo" es un objeto con tres funciones (la interfaz que el módulo necesita):
//   watch(next, error) → Promise<función para cancelar>;  next(filas, vieneDeCache)
//   save(id|null, cuerpo) → Promise<id>                    (id null = crear)
//   remove(id) → Promise
//
// Adaptadores incluidos:
//   firestoreRepo(api, coleccion)  para js/store.js de este sitio (colección gf_meetings)
//   localRepo(clave)               guarda en el navegador: para probar sin Firebase y para maquetas
// Para Faminanzas se escribe un adaptador igual que apunte a  families/{familiaId}/meetings  (ver README).
import { normalize } from "./model.js";

export function firestoreRepo(api, collection) {
  return {
    watch: (next, error) => api.gfWatch(collection, next, error),
    save: (id, body) => api.gfSave(collection, id, body),
    remove: (id) => api.gfRemove(collection, id)
  };
}

export function localRepo(key) {
  const subs = new Set();
  let mem = [];
  const read = () => { try { const r = localStorage.getItem(key); return r ? JSON.parse(r) : []; } catch (e) { return mem; } };
  const write = (rows) => { mem = rows; try { localStorage.setItem(key, JSON.stringify(rows)); } catch (e) { /* queda en memoria */ } };
  const emit = () => { const rows = read(); subs.forEach((f) => f(rows, false)); };
  if (typeof window !== "undefined") window.addEventListener("storage", (ev) => { if (ev.key === key) emit(); });
  return {
    async watch(next) {
      subs.add(next);
      Promise.resolve().then(() => next(read(), false));
      return () => subs.delete(next);
    },
    async save(id, body) {
      const rows = read();
      const nid = id || "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const row = Object.assign({}, body, { id: nid });
      const i = rows.findIndex((r) => r.id === nid);
      if (i < 0) rows.push(row); else rows[i] = row;
      write(rows); emit();
      return nid;
    },
    async remove(id) { write(read().filter((r) => r.id !== id)); emit(); }
  };
}

/** Estado compartido de las reuniones de una familia: una sola suscripción para toda la app. */
export function createStore(repo) {
  let items = [], loaded = false, err = null, unsub = null, started = false, stopped = false;
  const subs = new Set();
  const emit = () => subs.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
  return {
    start() {
      if (started) return;
      started = true; stopped = false;
      Promise.resolve(repo.watch(
        (rows, fromCache) => { items = rows.map(normalize); if (!fromCache) loaded = true; err = null; emit(); },
        (e) => { err = e || new Error("error"); emit(); }
      )).then((u) => { if (stopped) u(); else unsub = u; }, (e) => { err = e; emit(); });
    },
    stop() {
      stopped = true; started = false;
      if (unsub) { unsub(); unsub = null; }
      items = []; loaded = false; err = null; emit();
    },
    list: () => items,
    get: (id) => items.find((m) => m.id === id) || null,
    isLoaded: () => loaded,
    error: () => err,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    save: (id, body) => repo.save(id, body),
    remove: (id) => repo.remove(id)
  };
}
