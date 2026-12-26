// family-examples.js — carga los datos de ejemplo de la maqueta en una familia recién creada.
// Los datos salen de window.FaminanzasExamples (copia de la maqueta que hace index.html).
(function (root) {
  const LOTE = 10;                 // las reglas permiten 20 lecturas por lote (ver js/conta/repo.js)
  const TASA = 510;                // misma tasa de la maqueta (₡ por US$)
  const SECTIONS = { personas: "PEOPLE", proyectos: "PROJ", objetivos: "GOALS", inversiones: "INV", activos: "ASSETS", pasivos: "LIAB", clientes: "CRM", tareas: "TASKS", reglas: "RULES" };
  const PROJECT_NAMES = { "Cuarto independiente": "proyectos-1", "Pastelería": "proyectos-2", "Paneles solares": "proyectos-3", "Lote en Guanacaste": "proyectos-4" };
  const usd = crc => Math.round(crc / TASA * 100) / 100;
  const two = n => String(n).padStart(2, "0");

  // Devuelve la lista [colección, id, documento] a escribir.
  function documents(data, user, today, serverTime) {
    const out = [];
    const demoBudgetOwners = new Set((data.PROJ || []).filter(project => project && project.budget).map(project => project.ownerMemberUid).filter(Boolean));
    Object.keys(SECTIONS).forEach(collection => {
      (data[SECTIONS[collection]] || []).forEach((item, i) => {
        if (collection === "proyectos" && item.budget) return;
        if (collection === "personas" && demoBudgetOwners.has(item.memberUid)) return;
        const doc = Object.assign({}, item);
        delete doc.id;
        // Las cuentas y contactos de la maqueta son ficticios: no se copian como integrantes reales.
        if (collection === "personas") { delete doc.memberUid; delete doc.kind; delete doc.email; }
        if (collection === "clientes" && PROJECT_NAMES[doc.proj]) doc.proj = PROJECT_NAMES[doc.proj];
        const id = collection === "personas" ? "ejemplo-" + item.id : (item.id || collection + "-" + (i + 1));
        out.push([collection, id, doc]);
      });
    });

    const mes = today.getFullYear() + "-" + two(today.getMonth() + 1);
    const names = {};
    (data.PEOPLE || []).forEach(p => { names[p.code] = p.n; });
    (data.TX || []).forEach((t, i) => {
      const base = { fecha: mes + "-" + two(t.day), mes, persona: names[t.who] || t.who, moneda: "CRC", monto: t.amt, monto_usd: usd(t.amt), _ts: serverTime };
      if (t.type === "in") out.push(["ingresos", "ejemplo-" + (i + 1), Object.assign(base, { proyecto: t.desc, tipo: "esporadico" })]);
      else out.push(["transacciones", "ejemplo-" + (i + 1), Object.assign(base, { descripcion: t.desc, categoria: t.cat, manual: true, lugar: null, tarjeta: null, referencia: null })]);
    });
    const porCategoria = {};
    Object.keys(data.BUD || {}).forEach(cat => { porCategoria[cat] = usd(data.BUD[cat]); });
    out.push(["presupuesto", mes, { total: Math.round(Object.values(porCategoria).reduce((s, v) => s + v, 0) * 100) / 100, por_categoria: porCategoria }]);

    const now = today.getTime();
    out.push(["meetings", "ejemplo-1", {
      title: "Reunión familiar de ejemplo", date: mes + "-" + two(today.getDate()), projectIds: ["proyectos-2"], participants: ["Andrea", "Luis"],
      body: "## Revisión de objetivos\n\n- Minuta de ejemplo con datos ficticios.\n- Puedes editarla o borrarla.",
      createdAt: now, updatedAt: now, createdBy: user.uid, updatedBy: user.uid
    }]);
    return out;
  }

  // Solo para una familia recién creada: usa ids fijos y no revisa lo que ya exista.
  async function seed(user, familyId) {
    if (!familyId || familyId === "nz") throw new Error("Los ejemplos solo se cargan en familias nuevas.");
    if (!root.FaminanzasExamples) throw new Error("No están disponibles los datos de ejemplo.");
    const database = root.firebase.firestore();
    const family = database.collection("families").doc(familyId);
    const list = documents(root.FaminanzasExamples, user, new Date(), root.firebase.firestore.FieldValue.serverTimestamp());
    for (let i = 0; i < list.length; i += LOTE) {
      const batch = database.batch();
      list.slice(i, i + LOTE).forEach(([collection, id, doc]) => batch.set(family.collection(collection).doc(id), doc));
      await batch.commit();
    }
    return list.length;
  }

  root.FaminanzasExampleSeed = { seed, documents };
})(window);
