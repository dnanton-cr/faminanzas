// fake-firebase.js — Firebase simulado en memoria SOLO para pruebas en el navegador (test/browser.mjs).
// Imita lo mínimo que usa Faminanzas: auth con Google, Firestore (get/set/update/delete/add/batch/where/orderBy).
(function () {
  const DB = (window.__DB = window.__DB || {});       // ruta del documento → datos
  const STATS = (window.__STATS = { reads: 0, writes: 0, maxBatch: 0, calls: [] });
  let tick = 0;
  class Timestamp { constructor(s, n) { this.seconds = s; this.nanoseconds = n; } }
  const SERVER = { __ts: true }, DEL = { __del: true };
  const nowTs = () => new Timestamp(1800000000, ++tick);
  const clone = o => JSON.parse(JSON.stringify(o, (k, v) => (v instanceof Timestamp ? { __T: [v.seconds, v.nanoseconds] } : v)), (k, v) => (v && v.__T ? new Timestamp(v.__T[0], v.__T[1]) : v));
  const resolve = (data, base) => {
    const out = Object.assign({}, base || {});
    for (const [k, v] of Object.entries(data)) { if (v === SERVER) out[k] = nowTs(); else if (v === DEL) delete out[k]; else out[k] = v; }
    return out;
  };
  const setPath = (obj, path, v) => { const p = path.split('.'); let o = obj; p.slice(0, -1).forEach(k => { o = o[k] = o[k] || {}; }); if (v === DEL) delete o[p[p.length - 1]]; else o[p[p.length - 1]] = v === SERVER ? nowTs() : v; };

  const watchers = [];
  const notify = () => watchers.slice().forEach(w => w());
  function snapDoc(path) { const d = DB[path]; return { id: path.split('/').pop(), exists: d !== undefined, data: () => (d === undefined ? undefined : clone(d)) }; }
  function docRef(path) {
    return {
      path, id: path.split('/').pop(),
      collection: n => colRef(path + '/' + n),
      get: async () => { STATS.reads++; return snapDoc(path); },
      set: async (data, opt) => { STATS.writes++; if (opt && opt.mergeFields) { const cur = DB[path] || {}; const o = Object.assign({}, cur); opt.mergeFields.forEach(k => { if (k in data) o[k] = data[k]; }); DB[path] = clone(resolve(o)); } else if (opt && opt.merge) DB[path] = clone(resolve(data, DB[path])); else DB[path] = clone(resolve(data)); notify(); },
      update: async data => { STATS.writes++; if (DB[path] === undefined) throw Object.assign(new Error('No document to update'), { code: 'not-found' }); const o = clone(DB[path]); for (const [k, v] of Object.entries(data)) setPath(o, k, v); DB[path] = o; notify(); },
      delete: async () => { STATS.writes++; delete DB[path]; notify(); },
      onSnapshot: (cb, err) => {
        let active = true;
        const emit = () => {
          if (!active) return;
          try { cb(snapDoc(path)); } catch (error) { if (err) err(error); else throw error; }
        };
        const watcher = () => emit();
        watchers.push(watcher);
        setTimeout(emit, 0);
        return () => {
          active = false;
          const index = watchers.indexOf(watcher);
          if (index >= 0) watchers.splice(index, 1);
        };
      }
    };
  }
  function colRef(path, filters, order) {
    const q = {
      doc: id => docRef(path + '/' + (id || 'auto' + Math.random().toString(36).slice(2, 10))),
      where: (f, op, v) => colRef(path, (filters || []).concat([[f, op, v]]), order),
      orderBy: f => colRef(path, filters, f),
      onSnapshot: (cb, err) => {
        const emit = () => { const docs = Object.keys(DB).filter(p => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1).map(snapDoc); STATS.reads += docs.length; cb({ docs, size: docs.length, metadata: { fromCache: false } }); };
        const w = () => emit(); watchers.push(w); setTimeout(emit, 0);
        return () => { const i = watchers.indexOf(w); if (i >= 0) watchers.splice(i, 1); };
      },
      add: async data => { const r = q.doc(); await r.set(data); return r; },
      get: async () => {
        let docs = Object.keys(DB).filter(p => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1).map(p => ({ p, d: DB[p] }));
        (filters || []).forEach(([f, op, v]) => { docs = docs.filter(x => { const a = x.d[f]; if (!a) return false; return op === '>' ? (a.seconds > v.seconds || (a.seconds === v.seconds && a.nanoseconds > v.nanoseconds)) : false; }); });
        if (order) docs.sort((a, b) => a.d[order].seconds - b.d[order].seconds || a.d[order].nanoseconds - b.d[order].nanoseconds);
        STATS.reads += docs.length;
        const s = docs.map(x => snapDoc(x.p));
        return { docs: s, empty: !s.length, size: s.length };
      }
    };
    return q;
  }
  const firestore = () => ({
    collection: n => colRef(n),
    batch() {
      const ops = [];
      return {
        set: (r, d, o) => ops.push(() => r.set(d, o)), update: (r, d) => ops.push(() => r.update(d)), delete: r => ops.push(() => r.delete()),
        commit: async () => {
          STATS.maxBatch = Math.max(STATS.maxBatch, ops.length);
          if (ops.length > 20) throw Object.assign(new Error('Reglas: más de 20 accesos en un lote'), { code: 'permission-denied' });
          for (const o of ops) await o();
        }
      };
    }
  });
  firestore.FieldValue = { serverTimestamp: () => SERVER, delete: () => DEL };
  firestore.Timestamp = Timestamp;

  let listeners = [], user = null;
  const auth = () => ({
    onAuthStateChanged: cb => { listeners.push(cb); setTimeout(() => cb(user), 0); },
    signInWithPopup: async () => { user = window.__USER || null; listeners.forEach(cb => cb(user)); },
    signOut: async () => { user = null; listeners.forEach(cb => cb(null)); }
  });
  auth.GoogleAuthProvider = function () {};
  const functions = () => ({
    httpsCallable: name => async data => {
      STATS.calls.push({ name, data: clone(data) });
      const handlers = window.__FUNCTION_HANDLERS || {};
      if (typeof handlers[name] === 'function') return handlers[name](data);
      return { data: {} };
    }
  });
  window.firebase = { apps: [], initializeApp() { this.apps.push({}); }, auth, firestore, functions };
  window.__login = () => { user = window.__USER; listeners.forEach(cb => cb(user)); };
})();
