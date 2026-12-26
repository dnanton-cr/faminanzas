// informe.js — Informe de avance familiar (puro: sin DOM ni Firebase).
// build() arma el modelo a una fecha de corte; toHtml() lo vuelve un documento autónomo e imprimible.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FaminanzasInforme = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  const FRECUENCIAS = { mensual: 1, trimestral: 3, semestral: 6, anual: 12 };
  const SECCIONES = {
    resumen: "Resultado del período",
    categorias: "Gastos por categoría",
    objetivos: "Objetivos",
    proyectos: "Proyectos",
    tareas: "Tareas pendientes",
    patrimonio: "Patrimonio (totales)",
    detalle: "Detalle de inversiones y deudas"
  };
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const pad = n => String(n).padStart(2, "0");
  const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Fechas como texto AAAA-MM-DD, siempre en hora local (toISOString cambia de día por la tarde en Costa Rica).
  const fechaLocal = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const fechaValida = f => /^\d{4}-\d{2}-\d{2}$/.test(String(f)) && fechaLocal(new Date(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10))) === f;
  const diasDelMes = m => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
  function sumarMeses(mes, n) {
    const d = new Date(+mes.slice(0, 4), +mes.slice(5, 7) - 1 + n, 1);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1);
  }
  function diaAnterior(f) { return fechaLocal(new Date(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10) - 1)); }
  function fechaLarga(f) { return +f.slice(8, 10) + " de " + MESES[+f.slice(5, 7) - 1] + " de " + f.slice(0, 4); }
  const nombreMes = m => MESES[+m.slice(5, 7) - 1] + " " + m.slice(0, 4);

  // Próximo envío: avanza de período en período hasta quedar después de `hoy`, sin perder el día elegido.
  function siguienteEnvio(proximo, frecuencia, hoy) {
    const paso = FRECUENCIAS[frecuencia];
    if (!paso || !fechaValida(proximo)) return "";
    const dia = +proximo.slice(8, 10);
    let out = proximo, k = 0;
    while (out <= hoy) {
      k += paso;
      const m = sumarMeses(proximo.slice(0, 7), k);
      out = m + "-" + pad(Math.min(dia, diasDelMes(m)));
    }
    return out;
  }

  // monthData(mes, hasta) → { income|null, expenses, byCat, budget, porDia } | null si no hay datos.
  function periodo(monthData, meses, hasta) {
    const out = { income: 0, expenses: 0, byCat: {}, budget: {}, conDatos: [], sinDatos: [], sinIngresos: [], porDia: true };
    meses.forEach(m => {
      const d = monthData(m, m === hasta.slice(0, 7) ? hasta : m + "-" + pad(diasDelMes(m)));
      if (!d) { out.sinDatos.push(m); return; }
      out.conDatos.push(m);
      if (d.income == null) out.sinIngresos.push(m); else out.income += num(d.income);
      out.expenses += num(d.expenses);
      if (d.porDia === false) out.porDia = false;
      Object.entries(d.byCat || {}).forEach(([k, v]) => { out.byCat[k] = (out.byCat[k] || 0) + num(v); });
      Object.entries(d.budget || {}).forEach(([k, v]) => { out.budget[k] = (out.budget[k] || 0) + num(v); });
    });
    out.balance = out.income - out.expenses;
    return out;
  }

  function build(o) {
    const corte = o.corte, frecuencia = FRECUENCIAS[o.frecuencia] ? o.frecuencia : "mensual", n = FRECUENCIAS[frecuencia];
    if (!fechaValida(corte)) throw new Error("Elige una fecha de corte válida.");
    if (corte > o.hoy) throw new Error("La fecha de corte no puede ser futura.");
    const mes = corte.slice(0, 7);
    const meses = Array.from({ length: n }, (_, i) => sumarMeses(mes, i - n + 1));
    const actual = periodo(o.monthData, meses, corte);
    // Período anterior, cortado en el mismo día para comparar igual con igual.
    const mesPrevio = sumarMeses(mes, -n), finDeMes = +corte.slice(8, 10) === diasDelMes(mes);
    const cortePrevio = mesPrevio + "-" + pad(finDeMes ? diasDelMes(mesPrevio) : Math.min(+corte.slice(8, 10), diasDelMes(mesPrevio)));
    const previo = periodo(o.monthData, meses.map(m => sumarMeses(m, -n)), cortePrevio);
    const comparable = !actual.sinDatos.length && !previo.sinDatos.length
      && actual.sinIngresos.length === 0 && previo.sinIngresos.length === 0 && (finDeMes || previo.porDia);
    const s = o.snapshot;
    return {
      familia: s.family.name, demo: s.mode === "demo", corte, hoy: o.hoy, frecuencia, meses, finDeMes,
      actual, previo: comparable ? previo : null,
      nota: String(o.nota || "").trim().slice(0, 2000),
      secciones: Object.keys(SECCIONES).filter(k => (o.secciones || []).includes(k)),
      tasa: num(s.exchangeRate) || 510, cur: o.cur === "USD" ? "USD" : "CRC",
      metrics: s.metrics, goals: s.goals, projects: s.projects, tasks: s.tasks.filter(t => !t.done),
      investments: s.investments, liabilities: s.liabilities
    };
  }

  function formato(r) {
    const nf = new Intl.NumberFormat("es-CR", { maximumFractionDigits: 0 });
    return v => {
      const x = Math.round(r.cur === "USD" ? num(v) / r.tasa : num(v));
      return (x < 0 ? "−" : "") + (r.cur === "USD" ? "US$" : "₡") + nf.format(Math.abs(x));
    };
  }
  const pct = x => new Intl.NumberFormat("es-CR", { maximumFractionDigits: 0 }).format(x * 100) + " %";
  const titulo = r => "Informe de avance · " + r.familia;
  const rango = r => r.meses.length === 1 ? nombreMes(r.meses[0]) : nombreMes(r.meses[0]) + " a " + nombreMes(r.meses[r.meses.length - 1]);

  function textoCorreo(r) {
    const $ = formato(r), a = r.actual;
    const lineas = ["Hola:", "", "Comparto el informe de avance de " + r.familia + " al " + fechaLarga(r.corte) + " (" + rango(r) + ")."];
    if (r.secciones.includes("resumen")) lineas.push("", "Ingresos: " + $(a.income), "Gastos: " + $(a.expenses), "Balance: " + $(a.balance));
    lineas.push("", "Adjunto el informe completo.");
    return lineas.join("\n");
  }

  const fileName = r => "informe-familia-" + r.corte + "-" + r.frecuencia + ".html";

  // Recordatorio periódico para cualquier calendario (.ics).
  function ics(o) {
    const paso = FRECUENCIAS[o.frecuencia];
    if (!paso || !fechaValida(o.proximo)) throw new Error("Elige la periodicidad y la fecha del próximo envío.");
    const texto = v => String(v).replace(/\\/g, "\\\\").replace(/[;,]/g, m => "\\" + m).replace(/\r?\n/g, "\\n");
    // Del 29 al 31 se usa el último día del mes, para no saltar los meses cortos.
    const dia = +o.proximo.slice(8, 10);
    const regla = "FREQ=MONTHLY;INTERVAL=" + paso + (dia > 28 ? ";BYMONTHDAY=-1" : "");
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Faminanzas//Informe//ES", "BEGIN:VEVENT",
      "UID:informe-" + texto(o.id || "familia") + "@faminanzas", "DTSTAMP:" + o.proximo.replace(/-/g, "") + "T000000Z",
      "DTSTART;VALUE=DATE:" + o.proximo.replace(/-/g, ""), "RRULE:" + regla,
      "SUMMARY:" + texto("Enviar informe de avance a " + o.familia),
      "DESCRIPTION:" + texto("Abre Faminanzas y usa «Exportar resumen»."),
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Enviar informe familiar", "TRIGGER:PT9H", "END:VALARM",
      "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
  }

  function toHtml(r) {
    const $ = formato(r), a = r.actual, p = r.previo, tiene = k => r.secciones.includes(k);
    const tabla = (cabeza, filas, vacio, texto) => filas.length
      ? "<table><thead><tr>" + cabeza.map((c, i) => "<th" + (i && !texto ? ' class="n"' : "") + ">" + c + "</th>").join("") + "</tr></thead><tbody>"
        + filas.map(f => "<tr>" + f.map((c, i) => "<td" + (i && !texto ? ' class="n"' : "") + ">" + c + "</td>").join("") + "</tr>").join("") + "</tbody></table>"
      : '<p class="sub">' + vacio + "</p>";
    const seccion = (t, cuerpo) => "<section><h2>" + t + "</h2>" + cuerpo + "</section>";
    const avisos = [];
    if (r.demo) avisos.push("Datos de ejemplo de una familia ficticia.");
    if (!r.finDeMes) avisos.push("El último mes está incompleto: llega hasta el día " + (+r.corte.slice(8, 10)) + ". Los ingresos fijos y el presupuesto se cuentan por mes entero.");
    if (a.sinDatos.length) avisos.push("Sin datos de: " + a.sinDatos.map(nombreMes).join(", ") + ".");
    if (a.sinIngresos.length) avisos.push("Sin ingresos registrados en: " + a.sinIngresos.map(nombreMes).join(", ") + ". El balance de esos meses solo resta gastos.");
    let h = "";
    if (r.nota) h += seccion("Comentario del asesor", '<p class="nota">' + esc(r.nota).replace(/\n/g, "<br>") + "</p>");
    if (tiene("resumen")) {
      const cambio = k => {
        if (!p) return "";
        const d = a[k] - p[k];
        return "<small>" + (Math.round(d) === 0 ? "igual que" : (d > 0 ? "▲ " : "▼ ") + $(Math.abs(d)) + (d > 0 ? " más que" : " menos que")) + " el período anterior</small>";
      };
      const kpi = (l, k) => '<div class="kpi"><span>' + l + "</span><b>" + (a.conDatos.length ? $(a[k]) : "—") + "</b>" + cambio(k) + "</div>";
      h += seccion("Resultado del período", '<div class="kpis">' + kpi("Ingresos", "income") + kpi("Gastos", "expenses") + kpi("Balance", "balance") + "</div>"
        + (a.income > 0 ? "<p>Tasa de ahorro: <b>" + pct(a.balance / a.income) + "</b></p>" : ""));
    }
    if (tiene("categorias")) {
      const nombres = [...new Set(Object.keys(a.byCat).concat(Object.keys(a.budget)))].sort((x, y) => (a.byCat[y] || 0) - (a.byCat[x] || 0));
      h += seccion("Gastos por categoría", tabla(["Categoría", "Gasto", "Presupuesto", "Uso"], nombres.map(c => {
        const g = a.byCat[c] || 0, b = a.budget[c];
        return [esc(c), $(g), b > 0 ? $(b) : "—", b > 0 ? '<span class="' + (g > b ? "mal" : g >= b * 0.9 ? "ojo" : "") + '">' + pct(g / b) + "</span>" : "—"];
      }), "No hay gastos registrados en el período."));
    }
    const alDia = '<p class="sub">Estado registrado al ' + fechaLarga(r.hoy) + ".</p>";
    if (tiene("objetivos")) h += seccion("Objetivos", alDia + tabla(["Objetivo", "Llevan", "Meta", "Avance", "Estado"],
      r.goals.map(g => [esc(g.name), $(g.current), $(g.target), pct(g.progress) + '<div class="bar"><i style="width:' + Math.max(0, Math.min(100, Math.round(num(g.progress) * 100))) + '%"></i></div>', esc(g.status)]), "No hay objetivos registrados."));
    if (tiene("proyectos")) h += seccion("Proyectos", tabla(["Proyecto", "Estado", "Siguiente paso"],
      r.projects.map(x => [esc(x.name), esc(x.status || "—"), esc(x.nextStep || "—")]), "No hay proyectos registrados.", true));
    if (tiene("tareas")) h += seccion("Tareas pendientes", tabla(["Tarea", "Responsable", "Vence"],
      r.tasks.map(t => [esc(t.title), esc(t.responsibles.join(", ") || "—"), esc(t.due || "—")]), "No hay tareas pendientes.", true));
    if (tiene("patrimonio")) h += seccion("Patrimonio", alDia + '<div class="kpis"><div class="kpi"><span>Activos</span><b>' + $(r.metrics.assets) + '</b></div><div class="kpi"><span>Deudas</span><b>' + $(r.metrics.liabilities) + '</b></div><div class="kpi"><span>Patrimonio neto</span><b>' + $(r.metrics.netWorth) + "</b></div></div>");
    if (tiene("detalle")) h += seccion("Inversiones y deudas",
      tabla(["Inversión", "Valor actual"], r.investments.map(i => [esc(i.name), $(i.currentValueCRC)]), "No hay inversiones registradas.")
      + tabla(["Deuda", "Saldo", "Cuota"], r.liabilities.map(l => [esc(l.name), $(l.balanceCRC), $(l.paymentCRC)]), "No hay deudas registradas."));
    return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(titulo(r)) + " · " + r.corte + "</title><style>"
      + "body{margin:0;background:#fff;color:#10201F;font:15px/1.55 system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:760px;margin:0 auto;padding:28px 16px}"
      + "header{border-bottom:3px solid #0B5D58;padding-bottom:12px}h1{font-size:25px;margin:0 0 4px;color:#0B5D58}h2{font-size:17px;margin:26px 0 10px;break-after:avoid}.sub{color:#4A5D5B;margin:4px 0;font-size:13px;break-after:avoid}"
      + ".aviso{background:#FCF0D5;border-radius:8px;padding:8px 12px;margin:12px 0 0;font-size:13px}.nota{background:#DCEEEB;border-radius:8px;padding:12px 14px;margin:0}"
      + ".kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.kpi{border:1px solid #D8E1DF;border-radius:10px;padding:10px 12px;break-inside:avoid;overflow-wrap:anywhere}.kpi span{display:block;font-size:11px;text-transform:uppercase;color:#4A5D5B}.kpi b{display:block;font-size:19px}.kpi small{color:#4A5D5B;font-size:11.5px}"
      + "table{border-collapse:collapse;width:100%;margin-bottom:12px;font-size:13.5px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #D8E1DF;vertical-align:top;overflow-wrap:anywhere}th{font-size:11px;text-transform:uppercase;color:#4A5D5B}.n{text-align:right}tr{break-inside:avoid}"
      + ".bar{height:5px;background:#D8E1DF;border-radius:3px;margin-top:3px;min-width:70px}.bar i{display:block;height:100%;background:#0B5D58;border-radius:3px}.mal{color:#B3261E;font-weight:700}.ojo{color:#8A5A00;font-weight:700}"
      + "footer{margin-top:28px;border-top:1px solid #D8E1DF;padding-top:8px}@media(max-width:520px){.kpis{grid-template-columns:1fr}table{font-size:12px}th,td{padding:5px 3px}}"
      + "@page{margin:14mm}@media print{main{padding:0;max-width:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}.kpis{grid-template-columns:repeat(3,minmax(0,1fr))}}"
      + "</style></head><body><main><header><h1>" + esc(titulo(r)) + '</h1><p class="sub">Al ' + fechaLarga(r.corte) + " · período " + r.frecuencia + ": " + rango(r) + " · montos en " + (r.cur === "USD" ? "dólares" : "colones") + " (US$1 = ₡" + new Intl.NumberFormat("es-CR").format(r.tasa) + ")</p></header>"
      + (avisos.length ? '<p class="aviso">' + avisos.map(esc).join("<br>") + "</p>" : "")
      + h + '<footer class="sub">Generado con Faminanzas el ' + fechaLarga(r.hoy) + ". Documento privado de la familia. No incluye movimientos individuales.</footer></main></body></html>";
  }

  return { FRECUENCIAS, SECCIONES, fechaLocal, fechaValida, sumarMeses, diaAnterior, fechaLarga, siguienteEnvio, build, toHtml, textoCorreo, fileName, ics, titulo };
});
