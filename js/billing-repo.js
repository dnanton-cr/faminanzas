(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FaminanzasBillingRepo = api;
})(typeof self !== "undefined" ? self : globalThis, function (root) {
  function create({ firebase, fid, uid, Billing }) {
    if (!firebase || !fid || !uid) throw new Error("Firebase, familia y usuario son requeridos");
    const billing = Billing || root.FaminanzasBilling;
    if (!billing) throw new Error("El módulo de facturación no está disponible");
    const db = firebase.firestore();
    const family = db.collection("families").doc(fid);
    const ledger = family.collection("usageLedger");
    const invoices = family.collection("invoices");
    const timestamp = () => firebase.firestore.FieldValue.serverTimestamp();
    const withId = (doc, data) => Object.assign({}, data || doc.data() || {}, { id: doc.id });

    async function addEntry(input, context) {
      const entry = billing.normalizeEntry(input, Object.assign({}, context, {
        familyId: fid,
        createdBy: uid
      }));
      const data = Object.assign({}, entry, { createdBy: uid, _ts: timestamp() });
      delete data.id;
      if (entry.id) {
        if (!/^[A-Za-z0-9_-]{1,120}$/.test(entry.id)) throw new Error("id debe usar solo letras, números, guiones o guiones bajos");
        const ref = ledger.doc(entry.id);
        const existing = await ref.get();
        if (existing.exists) {
          const current = withId(existing);
          if (current.sessionId !== entry.sessionId || current.executionId !== entry.executionId || current.memberUid !== entry.memberUid) {
            throw new Error("id ya existe con otro registro de uso");
          }
          return current;
        }
        await ref.set(data);
        return Object.assign({}, entry, { id: entry.id });
      }
      const ref = await ledger.add(data);
      return Object.assign({}, entry, { id: ref.id });
    }

    async function listEntries(period) {
      const snapshot = await ledger.where("month", "==", period).get();
      return snapshot.docs.map(doc => withId(doc));
    }

    async function getInvoice(period) {
      const doc = await invoices.doc(period).get();
      return doc.exists ? withId(doc) : null;
    }

    async function saveDraft(bill) {
      if (!bill || bill.familyId !== fid || !bill.period) throw new Error("La factura no pertenece a esta familia o no tiene período");
      const ref = invoices.doc(bill.period);
      const existing = await ref.get();
      const current = existing.exists ? withId(existing) : null;
      if (current && current.status === "reviewed") throw new Error("La factura de este período ya está revisada y no se puede regenerar");
      const data = Object.assign({}, bill, {
        status: "draft",
        createdBy: current ? current.createdBy || uid : uid,
        _ts: timestamp()
      });
      await ref.set(data);
      return Object.assign({}, data, { id: ref.id });
    }

    async function markReviewed(period) {
      const ref = invoices.doc(period);
      const doc = await ref.get();
      if (!doc.exists) throw new Error("No existe una factura para este período");
      const current = withId(doc);
      if (current.status === "reviewed") return current;
      await ref.update({
        status: "reviewed",
        reviewedBy: uid,
        reviewedAt: timestamp(),
        _ts: timestamp()
      });
      return Object.assign({}, current, {
        status: "reviewed",
        reviewedBy: uid,
        reviewedAt: new Date().toISOString()
      });
    }

    return { addEntry, listEntries, getInvoice, saveDraft, markReviewed };
  }

  return { create };
});
