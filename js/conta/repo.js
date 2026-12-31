// repo.js — la única pieza de la Contabilidad que sabe dónde se guardan los datos.
// Ruta: families/{fid}/{transacciones | ingresos | estados | presupuesto | config}. El documento NO guarda el id
// de la familia: lo da la ruta, así los datos de una familia nunca se mezclan con los de otra.
//
// Cuidado con la cuota gratuita de Firestore (50 000 lecturas y 20 000 escrituras al día):
//  · transacciones e ingresos se leen completos solo la primera vez; después se piden solo los cambiados
//    (campo _ts) y el resto sale de un caché en IndexedDB de este navegador (se borra al cerrar sesión).
//  · borrar es "borrado suave" ({borrado:true,_ts}) para que el otro dispositivo se entere del cambio.
//  · los lotes son de 10 escrituras: las reglas leen la membresía una vez por escritura y Firestore
//    permite 20 lecturas en las reglas por lote.
(function (root) {
  const CACHE_VERSION = 1, LOTE = 10;

  // ── Caché local (si IndexedDB no está disponible, simplemente no hay caché) ──
  const Cache = {
    _db: null,
    open() {
      if (this._db) return this._db;
      this._db = new Promise(res => {
        try {
          const r = indexedDB.open('faminanzas-conta', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('kv');
          r.onsuccess = () => res(r.result);
          r.onerror = () => res(null);
          r.onblocked = () => res(null);
        } catch (e) { res(null); }
      });
      return this._db;
    },
    async get(k) {
      const db = await this.open(); if (!db) return null;
      return new Promise(res => { try { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); } });
    },
    async set(k, v) {
      const db = await this.open(); if (!db) return;
      return new Promise(res => { try { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => res(); t.onabort = () => res(); } catch (e) { res(); } });
    },
    async clearAll() {
      const db = await this.open(); if (!db) return;
      return new Promise(res => { try { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').clear(); t.oncomplete = () => res(); t.onerror = () => res(); t.onabort = () => res(); } catch (e) { res(); } });
    }
  };

  function create({ firebase, fid, uid, Core }) {
    const db = firebase.firestore();
    const FV = firebase.firestore.FieldValue;
    const base = db.collection('families').doc(fid);
    const col = n => base.collection(n);
    const cfg = id => col('config').doc(id);
    const ts = () => FV.serverTimestamp();
    const key = 'v' + CACHE_VERSION + ':' + fid + ':' + uid;
    let store = null;               // { tx:{id:doc}, ing:{id:doc}, last:{tx,ing} }

    const limpio = (d, id) => { const x = Object.assign({}, d); delete x._ts; x._id = id; return x; };
    const mayor = (a, t) => (!t ? a : (!a || t.seconds > a.s || (t.seconds === a.s && t.nanoseconds > a.n)) ? { s: t.seconds, n: t.nanoseconds } : a);

    // Trae solo lo cambiado desde la última vez (o todo si no hay marca).
    async function sync(name, map, last, k) {
      let q = col(name);
      if (last[k]) q = q.where('_ts', '>', new firebase.firestore.Timestamp(last[k].s, last[k].n)).orderBy('_ts');
      const snap = await q.get();
      let max = last[k] || null, lecturas = 0;
      snap.docs.forEach(d => {
        const x = d.data(); lecturas++;
        if (x.borrado) delete map[d.id]; else map[d.id] = limpio(x, d.id);
        max = mayor(max, x._ts);
      });
      last[k] = max;
      return lecturas;
    }
    async function guardarCache() { try { await Cache.set(key, store); } catch (e) { /* sin caché */ } }

    // Carga todo el estado. force=true ignora el caché y relee todo.
    async function load(opts) {
      const force = !!(opts && opts.force);
      let c = force ? null : await Cache.get(key);
      store = (c && c.tx && c.ing && c.last) ? c : { tx: {}, ing: {}, last: { tx: null, ing: null } };
      const D = Core.estadoVacio();
      const [cfgSnap, estSnap, preSnap] = await Promise.all([col('config').get(), col('estados').get(), col('presupuesto').get()]);
      const lecturasTx = await sync('transacciones', store.tx, store.last, 'tx');
      const lecturasIng = await sync('ingresos', store.ing, store.last, 'ing');
      await guardarCache();
      cfgSnap.docs.forEach(d => {
        const x = d.data();
        if (d.id === 'ajustes') D.ajustes = Core.ajustesCompletos(x);
        else if (d.id === 'ingresos') D.ingresoDesde = x.desde || null;
        else if (d.id === 'ahorros') D.ahorros = Array.isArray(x.items) ? x.items : [];
        else if (d.id === 'plan2027' && x.categorias) D.plan = x;
      });
      estSnap.docs.forEach(d => { const x = d.data(); if (x && x.nombre) D.estados[x.nombre] = x; });
      preSnap.docs.forEach(d => { D.presupuestos[d.id] = d.data(); });
      D.tx = Object.values(store.tx);
      D.ingresos = Object.values(store.ing);
      D.lecturas = { tx: lecturasTx, ingresos: lecturasIng, desdeCache: !force && !!c };
      return D;
    }
    // Después de escribir: deja el caché igual a lo que muestra la pantalla.
    async function persistir(D) {
      if (!store) return;
      store.tx = {}; D.tx.forEach(t => { store.tx[t._id] = t; });
      store.ing = {}; D.ingresos.forEach(i => { store.ing[i._id] = i; });
      await guardarCache();
    }

    // Escribe en lotes pequeños. ops: [{ref, data, merge?}] (set) o [{ref, update}] o [{ref, del:true}]
    async function lotes(ops) {
      for (let i = 0; i < ops.length; i += LOTE) {
        const b = db.batch();
        ops.slice(i, i + LOTE).forEach(o => {
          if (o.update) b.update(o.ref, o.update);
          else if (o.del) b.delete(o.ref);
          else if (o.merge) b.set(o.ref, o.data, { merge: true });
          else b.set(o.ref, o.data);
        });
        await b.commit();
      }
      return ops.length;
    }

    return {
      Cache, load, persistir, key,
      // Transacciones: lista [{id, data}] (el id viene del hash, así subir el mismo estado no duplica).
      guardarTx: list => lotes(list.map(x => ({ ref: col('transacciones').doc(x.id), data: Object.assign({}, x.data, { _ts: ts() }) }))),
      nuevaTx: async data => { const r = col('transacciones').doc(); await r.set(Object.assign({}, data, { _ts: ts() })); return r.id; },
      editarTx: (id, patch) => col('transacciones').doc(id).update(Object.assign({}, patch, { _ts: ts() })),
      borrarTx: id => col('transacciones').doc(id).update({ borrado: true, _ts: ts() }),
      recategorizar: (ids, categoria) => lotes(ids.map(id => ({ ref: col('transacciones').doc(id), update: { categoria, _ts: ts() } }))),
      setTopes: (id, por_categoria) => col('presupuesto').doc(id).set({ por_categoria }, { mergeFields: ['por_categoria'] }),
      // Filas del CSV: ids nuevos al azar.
      guardarFilas: async (name, filas) => {
        const items = filas.map(d => ({ ref: col(name).doc(), d }));
        await lotes(items.map(x => ({ ref: x.ref, data: Object.assign({}, x.d, { _ts: ts() }) })));
        return items.map(x => ({ id: x.ref.id, data: x.d }));
      },
      nuevoIngreso: async data => { const r = col('ingresos').doc(); await r.set(Object.assign({}, data, { _ts: ts() })); return r.id; },
      borrarIngreso: id => col('ingresos').doc(id).update({ borrado: true, _ts: ts() }),
      registrarEstado: (idDoc, data) => col('estados').doc(idDoc).set(data),
      // Configuración
      setIngresoDesde: v => cfg('ingresos').set({ desde: v || null }, { merge: true }),
      setAhorros: items => cfg('ahorros').set({ items }),
      setAjustes: a => cfg('ajustes').set(a),
      guardarPlan: (data, campos) => cfg('plan2027').set(data, { mergeFields: campos }),
      vincular: (txId, proyectoId) => cfg('plan2027').update({ ['vinculos.' + txId]: proyectoId == null ? FV.delete() : proyectoId })
    };
  }

  root.ContaRepo = { create, Cache, LOTE };
})(typeof self !== 'undefined' ? self : this);
