// informe-ui.js — pantalla del informe de avance: crear, exportar, compartir y programar el recordatorio.
// Sin servidor (plan gratuito): la app avisa cuando toca y una persona lo envía.
// La programación se guarda en families/{fid}/config/informes (la escribe solo un administrador).
(function (root) {
  const I = root.FaminanzasInforme, $ = s => document.querySelector(s);
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let host = null, plan = null, planDe = null, cargando = null;

  const hoy = () => I.fechaLocal(new Date());
  const user = () => root.faminanzasUser;
  const demo = () => root.FaminanzasAccess.isDemo(user());
  const clave = () => (demo() ? "demo" : user().familyId + ":" + user().uid);
  const puedeProgramar = () => demo() || root.FaminanzasAccess.canWrite(user());
  const doc = () => root.firebase.firestore().collection("families").doc(user().familyId).collection("config").doc("informes");
  const vacio = () => ({ frecuencia: "", proximo: "", ultimo: "" });

  function cargarPlan() {
    const k = clave();
    if (planDe === k) return Promise.resolve(plan);
    if (cargando && cargando.k === k) return cargando.p;
    const p = (demo() ? Promise.resolve(null) : doc().get().then(s => (s.exists ? s.data() : null))).then(d => {
      if (clave() !== k) return vacio();
      plan = Object.assign(vacio(), d || {}); planDe = k; cargando = null;
      return plan;
    }, error => { cargando = null; throw error; });
    cargando = { k, p };
    return p;
  }
  async function guardarPlan(nuevo) {
    if (!puedeProgramar()) throw new Error("Solo un administrador puede programar el informe.");
    const k = clave();
    if (!demo()) await doc().set(nuevo);
    if (clave() === k) { plan = nuevo; planDe = k; }
  }
  const toca = p => !!(p && I.FRECUENCIAS[p.frecuencia] && p.proximo && p.proximo <= hoy());

  // Aviso sobre el Tablero cuando llegó la fecha.
  function onRender(vista) {
    let box = $("#informeAviso");
    if (!box) { box = document.createElement("div"); box.id = "informeAviso"; $("#view").before(box); }
    box.innerHTML = "";
    if (vista !== "tablero" || !puedeProgramar()) return;
    const k = clave();
    cargarPlan().then(p => {
      if (k !== clave() || location.hash !== "#tablero" || !toca(p)) return;
      box.innerHTML = '<div class="card" style="margin-bottom:16px"><h2>Toca enviar el informe ' + esc(p.frecuencia) + '</h2><p class="note">Programado para el ' + I.fechaLarga(p.proximo) + '.</p><button class="btn primary" data-a="export-summary">Preparar informe</button></div>';
    }).catch(() => {});
  }

  function correos() {
    const lista = demo() ? [] : [...host.members(), ...host.people()];
    return [...new Set(lista.filter(x => x && x.active !== false && x.kind !== "external").map(x => String(x.email || "").trim().toLowerCase()).filter(e => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(e)))];
  }

  async function open() {
    host.check();
    const k = clave();
    let p = vacio(), errorPlan = "";
    try { p = await cargarPlan(); } catch (e) { errorPlan = "No se pudo leer la programación."; }
    if (k !== clave()) return;
    const pendiente = toca(p);
    // Si toca enviar el día 1, el corte natural es el último día del mes anterior.
    const corte = demo() ? host.demoCorte : pendiente && p.proximo.slice(8) === "01" ? I.diaAnterior(p.proximo) : hoy();
    const op = (v, t, sel) => '<option value="' + v + '"' + (v === sel ? " selected" : "") + ">" + t + "</option>";
    const frecs = [["mensual", "Mensual"], ["trimestral", "Trimestral"], ["semestral", "Semestral"], ["anual", "Anual (12 meses)"]];
    const checks = Object.entries(I.SECCIONES).map(([key, t]) => '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="inf-sec" value="' + key + '"' + (key === "detalle" ? "" : " checked") + ">" + t + "</label>").join("");
    const programar = puedeProgramar() ? '<hr><h3>Programar el envío</h3><p class="note">La app avisa en el Tablero cuando toca. El envío lo hace una persona.' + (errorPlan ? " " + errorPlan : "") + "</p>"
      + '<label class="fld">Periodicidad<select id="inf-prog-f">' + op("", "Sin programar", p.frecuencia) + frecs.map(f => op(f[0], f[1], p.frecuencia)).join("") + "</select></label>"
      + '<label class="fld">Próximo envío<input type="date" id="inf-prog-d" value="' + esc(p.proximo) + '"></label>'
      + (p.ultimo ? '<p class="note">Último envío marcado: ' + I.fechaLarga(p.ultimo) + ".</p>" : "")
      + '<div class="stack"><button type="button" class="btn" data-inf="guardar">Guardar programación</button><button type="button" class="btn" data-inf="ics">Agregar a mi calendario</button>'
      + (p.frecuencia ? '<button type="button" class="btn" data-inf="enviado">Marcar como enviado</button>' : "") + "</div>" : "";
    host.openModal('<button type="button" class="btn sm x" data-a="close">Cerrar</button><div><p class="eyebrow">Avance de la familia</p><h2 id="mt">Resumen exportable</h2></div>'
      + '<div class="grid" style="gap:12px">'
      + '<label class="fld">Fecha de corte<input type="date" id="inf-corte" value="' + corte + '" max="' + (demo() ? host.demoCorte : hoy()) + '"></label>'
      + '<label class="fld">Período que cubre<select id="inf-frec">' + frecs.map(f => op(f[0], f[1], p.frecuencia || "mensual")).join("") + "</select></label>"
      + '<label class="fld">Comentario del asesor (opcional)<textarea id="inf-nota" rows="3" maxlength="2000"></textarea></label>'
      + '<fieldset style="border:0;padding:0;margin:0"><legend class="note">Qué incluir. Revisa que todo lo pueda ver quien lo reciba.</legend>' + checks + "</fieldset>"
      + '<div class="stack"><button type="button" class="btn primary" data-inf="pdf">Imprimir o guardar PDF</button><button type="button" class="btn" data-inf="ver">Vista previa</button><button type="button" class="btn" data-inf="html">Descargar HTML</button><button type="button" class="btn" data-inf="compartir">Compartir</button><button type="button" class="btn" data-inf="correo">Preparar correo</button></div>'
      + '<div id="inf-preview"></div>' + programar
      + '<hr><p class="note">Datos para otros programas</p><div class="stack"><button type="button" class="btn sm" data-a="download-summary-json">Descargar JSON</button><button type="button" class="btn sm" data-a="download-summary-md">Descargar Markdown</button></div></div>');
  }

  function informe() {
    return I.build({
      corte: $("#inf-corte").value, hoy: demo() ? host.demoCorte : hoy(), frecuencia: $("#inf-frec").value,
      nota: $("#inf-nota").value, cur: host.currency(), monthData: host.monthData, snapshot: host.snapshot(),
      secciones: [...document.querySelectorAll('[name="inf-sec"]:checked')].map(x => x.value)
    });
  }
  function descargar(nombre, contenido, tipo) {
    const url = URL.createObjectURL(new Blob([contenido], { type: tipo + ";charset=utf-8" })), a = document.createElement("a");
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  function marco(html, visible) {
    const f = document.createElement("iframe");
    f.title = "Informe de avance";
    f.setAttribute("sandbox", "allow-same-origin allow-modals");
    f.style.cssText = visible ? "width:100%;height:420px;border:1px solid var(--line);border-radius:10px;background:#fff" : "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    f.srcdoc = html;
    return f;
  }

  const acciones = {
    ver() { const f = marco(I.toHtml(informe()), true); $("#inf-preview").replaceChildren(f); f.scrollIntoView({ block: "nearest" }); },
    pdf() {
      const f = marco(I.toHtml(informe()), false);
      const anterior = $("#inf-print"); if (anterior) anterior.remove();
      f.id = "inf-print";
      f.onload = () => { f.contentWindow.focus(); f.contentWindow.print(); };
      document.body.appendChild(f);
    },
    html() { const r = informe(); descargar(I.fileName(r), I.toHtml(r), "text/html"); host.toast("Informe descargado."); },
    async compartir() {
      const r = informe(), file = new File([I.toHtml(r)], I.fileName(r), { type: "text/html" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: I.titulo(r) }); } catch (e) { if (e.name !== "AbortError") throw new Error("No se pudo compartir. Descarga el informe y adjúntalo."); }
      } else { descargar(file.name, I.toHtml(r), "text/html"); host.toast("Este navegador no comparte archivos: se descargó para adjuntarlo."); }
    },
    correo() {
      const r = informe(), para = correos();
      location.href = "mailto:?bcc=" + encodeURIComponent(para.join(",")) + "&subject=" + encodeURIComponent(I.titulo(r) + " al " + I.fechaLarga(r.corte)) + "&body=" + encodeURIComponent(I.textoCorreo(r));
      host.toast((para.length ? para.length + " destinatarios en copia oculta. " : "No hay correos guardados. ") + "Adjunta el PDF antes de enviar.");
    },
    async guardar() {
      const f = $("#inf-prog-f").value, d = $("#inf-prog-d").value;
      if (f && !I.fechaValida(d)) throw new Error("Elige la fecha del próximo envío.");
      await guardarPlan({ frecuencia: f, proximo: f ? d : "", ultimo: (plan && plan.ultimo) || "" });
      host.render(); await open(); host.toast(f ? "Programación guardada." : "Programación desactivada.");
    },
    ics() {
      const f = $("#inf-prog-f").value;
      descargar("recordatorio-informe.ics", I.ics({ frecuencia: f, proximo: $("#inf-prog-d").value, familia: host.snapshot().family.name, id: demo() ? "demo" : user().familyId }), "text/calendar");
    },
    async enviado() {
      const p = await cargarPlan();
      await guardarPlan({ frecuencia: p.frecuencia, proximo: I.siguienteEnvio(p.proximo, p.frecuencia, hoy()), ultimo: hoy() });
      host.render(); await open(); host.toast("Envío registrado. Próximo: " + I.fechaLarga(plan.proximo) + ".");
    }
  };

  const fallo = e => host.toast(e.message || "No se pudo completar la acción.");
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-inf]");
    if (!b) return;
    try { host.check(); Promise.resolve(acciones[b.dataset.inf]()).catch(fallo); } catch (error) { fallo(error); }
  });

  root.FaminanzasInformeUI = { bind: h => { host = h; }, open: () => open().catch(fallo), onRender };
})(window);
