// ui-cargar.js — pestaña Cargar (editores y administradores): estados de cuenta en PDF, archivos CSV y gasto manual.
// El PDF se lee en el navegador; solo se guardan las transacciones, nunca el archivo.
(function (root) {
  const M = root.FMConta, Core = M.Core, esc = Core.esc;
  const PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  let pdfListo = null;

  function cargarPdfJs() {          // pdf.js pesa bastante: se descarga solo la primera vez que se sube un estado
    if (root.pdfjsLib) { root.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_URL + 'pdf.worker.min.js'; return Promise.resolve(); }
    if (!pdfListo) pdfListo = new Promise((ok, err) => {
      const s = document.createElement('script'); s.src = PDFJS_URL + 'pdf.min.js';
      s.onload = () => { root.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_URL + 'pdf.worker.min.js'; ok(); };
      s.onerror = () => { pdfListo = null; s.remove(); err(new Error('No se pudo descargar el lector de PDF. Revisa la conexión.')); };
      document.head.appendChild(s);
    });
    return pdfListo;
  }
  async function extraerTexto(buf) {
    await cargarPdfJs();
    const doc = await root.pdfjsLib.getDocument({ data: buf }).promise; let out = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      const items = tc.items.map(it => ({ str: it.str, x: it.transform[4], y: it.transform[5] })).sort((a, b) => (b.y - a.y) || (a.x - b.x));
      const lines = []; let cur = [items[0] ? items[0].str : ''], py = items[0] && items[0].y;
      for (let i = 1; i < items.length; i++) { const it = items[i]; if (Math.abs(it.y - py) > 3) { lines.push(cur.join(' ')); cur = [it.str]; } else cur.push(it.str); py = it.y; }
      if (cur.length) lines.push(cur.join(' ')); out = out.concat(lines);
    }
    return out.join('\n');
  }
  const cfgParser = aj => ({ personas: aj.personas, categorias: aj.categorias, otros_nombre: aj.otros_nombre, tasa_usd_crc: aj.tasa_usd_crc, tasa_eur_usd: aj.tasa_eur_usd });

  // Aplica lo guardado a la pantalla sin volver a leer Firestore.
  function mezclarTx(C, items) {
    const m = new Map(C.D.tx.map(t => [t._id, t]));
    items.forEach(x => m.set(x.id, Object.assign({}, x.data, { _id: x.id })));
    C.D.tx = [...m.values()];
  }

  // ── PDF ──
  async function procesarPdf(file) {
    const C = M.C; if (!M.puedeEscribir()) return;
    M.msg('cx-pdf-msg', 'Procesando ' + file.name + '…');
    try {
      const texto = await extraerTexto(await file.arrayBuffer());
      const res = root.FinanzasParser.parseBacFromPdfjs(texto, cfgParser(C.D.ajustes));
      const ap = Core.construirAprendidas(C.D);
      const filas = res.transacciones.map((t, i) => { const k = Core.normDesc(t.descripcion); if (k && ap.has(k)) t.categoria = ap.get(k); return Object.assign({}, t, { _idx: i, _include: true }); });
      if (!filas.length) { M.msg('cx-pdf-msg', 'No se encontraron transacciones. Por ahora se leen estados de cuenta de tarjeta BAC.', 'err'); return; }
      C.rev = { nombre: file.name, filas, noReconocidas: res.noReconocidas || 0 };
      M.redraw();
    } catch (e) { M.msg('cx-pdf-msg', 'Error al procesar: ' + e.message, 'err'); }
  }
  M.changes.pdf = t => { if (t.files[0]) procesarPdf(t.files[0]); t.value = ''; };
  M.drops.pdf = procesarPdf;
  M.actions['pdf-elegir'] = () => { const i = document.getElementById('cx-pdf'); if (i) i.click(); };

  function revision(C) {
    const rv = C.rev, F = M.F(), D = C.D; if (!rv) return '';
    const personas = [...new Set([...Core.listaPersonas(D), ...rv.filas.map(t => t.persona).filter(Boolean)])], cats = [...new Set([...Core.listaCategorias(D), ...rv.filas.map(t => t.categoria)])];
    const porPer = {}; rv.filas.forEach(t => { porPer[t.persona] = (porPer[t.persona] || 0) + 1; });
    const ya = D.estados[rv.nombre];
    const aviso = ya ? '<p class="demo">Este archivo ya se subió' + (ya.fecha ? ' el ' + esc(ya.fecha) : '') + '. Al guardar se actualizan las transacciones existentes; no se duplican.</p>' : '';
    const filas = rv.filas.map((t, i) => '<tr' + (t._include ? '' : ' style="opacity:.45"') + '><td><input type="checkbox" data-cc="rv-inc" data-i="' + i + '"' + (t._include ? ' checked' : '') + ' aria-label="Incluir"></td>'
      + '<td class="note" style="white-space:nowrap">' + esc(t.fecha || '') + '</td><td>' + esc(String(t.descripcion || '').replace(/_/g, ' ')) + '</td>'
      + '<td><select class="cx-in" data-cc="rv-persona" data-i="' + i + '">' + personas.map(p => '<option' + (p === t.persona ? ' selected' : '') + '>' + esc(p) + '</option>').join('') + '</select></td>'
      + '<td><select class="cx-in" data-cc="rv-cat" data-i="' + i + '">' + cats.map(c => '<option' + (c === t.categoria ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></td>'
      + '<td class="n">' + F.m2(t.monto_usd) + '</td></tr>').join('');
    return '<section class="card"><h2>Revisar «' + esc(rv.nombre) + '»</h2>' + aviso
      + '<p><b>' + rv.filas.length + '</b> transacciones detectadas' + (rv.noReconocidas ? ' · <span class="neg">' + rv.noReconocidas + ' líneas no reconocidas</span>' : '') + '<br><span class="note">Por persona: ' + Object.entries(porPer).map(([k, v]) => esc(k) + ' (' + v + ')').join(', ') + '</span></p>'
      + '<div class="scroll" style="max-height:420px;overflow:auto"><table class="tbl"><thead><tr><th></th><th>Fecha</th><th>Descripción</th><th>Persona</th><th>Categoría</th><th class="n">Monto</th></tr></thead><tbody>' + filas + '</tbody></table></div>'
      + '<div class="stack" style="margin-top:12px"><button class="btn primary" data-c="rv-guardar">Guardar transacciones</button><button class="btn" data-c="rv-cancelar">Cancelar</button><span class="note" id="cx-rv-msg"></span></div></section>';
  }
  M.changes['rv-inc'] = t => { const f = M.C.rev.filas[+t.dataset.i]; f._include = t.checked; const tr = t.closest('tr'); if (tr) tr.style.opacity = t.checked ? '' : '.45'; };
  M.changes['rv-persona'] = t => { M.C.rev.filas[+t.dataset.i].persona = t.value; };
  M.changes['rv-cat'] = t => { M.C.rev.filas[+t.dataset.i].categoria = t.value; };
  M.actions['rv-cancelar'] = () => { M.C.rev = null; M.redraw(); };
  M.actions['rv-guardar'] = async b => {
    const C = M.C, rv = C.rev, inc = rv.filas.filter(t => t._include);
    if (!inc.length) { M.msg('cx-rv-msg', 'No hay transacciones seleccionadas.', 'err'); return; }
    b.disabled = true; M.msg('cx-rv-msg', 'Guardando…');
    try {
      const items = [];
      for (const t of inc) { const { _include, _idx, ...data } = t; items.push({ id: await Core.txId(t, t._idx), data }); }
      await C.repo.guardarTx(items);
      const hoy = new Date().toISOString().slice(0, 10), meta = { nombre: rv.nombre, fecha: hoy, n_tx: items.length, meses: [...new Set(inc.map(t => t.mes).filter(Boolean))] };
      try { await C.repo.registrarEstado(await Core.sha256hex(rv.nombre), meta); C.D.estados[rv.nombre] = meta; } catch (e) { console.warn('No se pudo registrar el archivo:', e.message); }
      mezclarTx(C, items); await M.persistir();
      C.rev = null; M.redraw(); M.toast(items.length + ' transacciones guardadas.');
    } catch (e) { b.disabled = false; M.msg('cx-rv-msg', 'Error al guardar: ' + e.message, 'err'); }
  };

  // ── CSV ──
  M.actions['csv-elegir'] = b => { M.C.csvTipo = b.dataset.tipo; const i = document.getElementById('cx-csv'); if (i) i.click(); };
  M.actions['csv-plantilla'] = b => {
    const blob = new Blob(['\uFEFF' + Core.PLANTILLAS_CSV[b.dataset.tipo]], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'plantilla_' + b.dataset.tipo + '.csv'; a.click(); URL.revokeObjectURL(a.href);
  };
  M.changes.csv = async t => {
    const f = t.files[0]; if (!f) return; const C = M.C, tipo = C.csvTipo || 'gastos';
    try {
      const filas = Core.parsearCsv((await f.text()).replace(/^\uFEFF/, '')), p = Core.mapearCsv(filas);
      if (!p.columnas.length || !p.filas.length) { M.msg('cx-csv-msg', 'El CSV está vacío o no tiene filas de datos.', 'err'); return; }
      const ctx = { personas: Core.listaPersonas(C.D), aj: C.D.ajustes };
      C.csv = { tipo, nombre: f.name, filas: p.filas.map(r => tipo === 'gastos' ? Core.filaAGasto(p.columnas, r, ctx) : Core.filaAIngreso(p.columnas, r, ctx)) };
      M.redraw();
    } catch (e) { M.msg('cx-csv-msg', 'Error al leer el CSV: ' + e.message, 'err'); }
    t.value = '';
  };
  function vistaCsv(C) {
    const c = C.csv, F = M.F(); if (!c) return '';
    const ok = c.filas.filter(f => !f.errores.length).length, mal = c.filas.length - ok;
    const cols = c.tipo === 'gastos' ? ['Fecha', 'Persona', 'Descripción', 'Categoría', 'Monto'] : ['Persona', 'Proyecto', 'Tipo', 'Fecha', 'Monto'];
    const body = c.filas.slice(0, 200).map(f => { const d = f.datos;
      const cel = c.tipo === 'gastos' ? [d.fecha, d.persona, d.descripcion, d.categoria, F.m2(d.monto_usd)] : [d.persona, d.proyecto, d.tipo, d.fecha || '—', F.m2(d.monto_usd)];
      return '<tr' + (f.errores.length ? ' style="opacity:.6"' : '') + '>' + cel.map(x => '<td>' + esc(x) + '</td>').join('') + '<td>' + (f.errores.length ? '<span class="neg">' + esc(f.errores.join('; ')) + '</span>' : '<span class="pos">ok</span>') + '</td></tr>'; }).join('');
    return '<section class="card"><h2>Revisar «' + esc(c.nombre) + '» (' + (c.tipo === 'gastos' ? 'gastos' : 'ingresos') + ')</h2><p><b>' + ok + '</b> filas válidas · <b class="neg">' + mal + '</b> con errores' + (mal ? ' (no se guardarán)' : '') + '</p>'
      + '<div class="scroll" style="max-height:360px;overflow:auto"><table class="tbl"><thead><tr>' + cols.map(x => '<th>' + x + '</th>').join('') + '<th>Estado</th></tr></thead><tbody>' + body + '</tbody></table></div>'
      + '<div class="stack" style="margin-top:12px"><button class="btn primary" data-c="csv-guardar"' + (ok ? '' : ' disabled') + '>Guardar ' + ok + ' filas</button><button class="btn" data-c="csv-cancelar">Cancelar</button><span class="note" id="cx-csvr-msg"></span></div></section>';
  }
  M.actions['csv-cancelar'] = () => { M.C.csv = null; M.redraw(); };
  M.actions['csv-guardar'] = async b => {
    const C = M.C, c = C.csv, buenas = c.filas.filter(f => !f.errores.length).map(f => f.datos); if (!buenas.length) return;
    b.disabled = true; M.msg('cx-csvr-msg', 'Guardando…');
    try {
      const nombre = c.tipo === 'gastos' ? 'transacciones' : 'ingresos', creados = await C.repo.guardarFilas(nombre, buenas);
      if (c.tipo === 'gastos') mezclarTx(C, creados); else creados.forEach(x => C.D.ingresos.push(Object.assign({}, x.data, { _id: x.id })));
      await M.persistir(); C.csv = null; M.redraw(); M.toast(creados.length + ' filas guardadas.');
    } catch (e) { b.disabled = false; M.msg('cx-csvr-msg', 'Error al guardar: ' + e.message, 'err'); }
  };

  // ── Gasto manual ──
  function formGasto(C) {
    const D = C.D, cats = Core.listaCategorias(D), otros = D.ajustes.otros_nombre, cur = M.cur();
    return '<section class="card"><h2>Registrar un gasto</h2><form id="cx-f-gasto" class="txform">'
      + '<label class="fld">Fecha<input type="date" name="fecha" required value="' + new Date().toISOString().slice(0, 10) + '"></label>'
      + '<label class="fld">Persona<input name="persona" required list="cx-dl-personas" maxlength="40" autocomplete="off"></label>'
      + '<label class="fld">Descripción<input name="descripcion" required maxlength="80" placeholder="Ej.: Mensualidad del colegio"></label>'
      + '<label class="fld">Categoría<select name="categoria">' + cats.map(c => '<option' + (c === otros ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>'
      + '<label class="fld">Monto<input type="number" name="monto" required min="0.01" step="0.01" inputmode="decimal"></label>'
      + '<label class="fld">Moneda<select name="moneda"><option value="CRC"' + (cur === 'CRC' ? ' selected' : '') + '>₡ Colones</option><option value="USD"' + (cur === 'USD' ? ' selected' : '') + '>US$ Dólares</option><option value="EUR">€ Euros</option></select></label>'
      + '<button class="btn primary" type="submit">Agregar gasto</button></form><datalist id="cx-dl-personas">' + Core.listaPersonas(D).map(p => '<option value="' + esc(p) + '">').join('') + '</datalist><p class="note" id="cx-gasto-msg" style="margin-top:8px"></p></section>';
  }
  M.forms['cx-f-gasto'] = async f => {
    const C = M.C, v = n => f.elements[n].value, monto = parseFloat(v('monto')), fecha = v('fecha'), persona = v('persona').trim(), descripcion = v('descripcion').trim();
    if (!persona || !descripcion || !(monto > 0) || !fecha) { M.msg('cx-gasto-msg', 'Completa fecha, persona, descripción y un monto mayor a 0.', 'err'); return; }
    const moneda = v('moneda'), data = { fecha, mes: fecha.slice(0, 7), persona, descripcion, categoria: v('categoria'), moneda, monto, monto_usd: Core.convertirAUsd(monto, moneda, 0, C.D.ajustes), manual: true, lugar: null, tarjeta: null, referencia: null };
    try { const id = await C.repo.nuevaTx(data); C.D.tx.push(Object.assign({}, data, { _id: id })); await M.persistir(); C.mes = data.mes; M.redraw(); M.toast('Gasto agregado.'); }
    catch (e) { M.msg('cx-gasto-msg', 'Error al guardar: ' + e.message, 'err'); }
  };

  function historial(C) {
    const lista = Object.values(C.D.estados).sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
    if (!lista.length) return '';
    return M.card('Estados de cuenta ya cargados', '<div class="list">' + lista.map(e => '<div class="row"><div>' + esc(e.nombre) + '<small>' + esc((e.meses || []).map(Core.nombreMes).join(', ')) + '</small></div><span class="note">' + esc(e.fecha || '') + ' · ' + (e.n_tx || 0) + ' mov.</span></div>').join('') + '</div>');
  }

  function render(C) {
    const zona = '<section class="card"><h2>Estado de cuenta en PDF</h2><div class="cx-drop" data-cdrop="pdf"><p><b>Arrastra aquí el PDF</b> o elige el archivo.</p><button class="btn primary" data-c="pdf-elegir">Elegir PDF</button>'
      + '<input id="cx-pdf" type="file" accept="application/pdf,.pdf" data-cc="pdf" hidden></div><p class="note" id="cx-pdf-msg" style="margin-top:8px">Se leen estados de cuenta de tarjeta BAC. El archivo se procesa en tu navegador y solo se guardan las transacciones.</p></section>';
    const csv = '<section class="card"><h2>Carga masiva con CSV</h2><div class="stack"><button class="btn" data-c="csv-elegir" data-tipo="gastos">Subir gastos</button><button class="btn" data-c="csv-elegir" data-tipo="ingresos">Subir ingresos</button>'
      + '<button class="btn sm" data-c="csv-plantilla" data-tipo="gastos">Plantilla de gastos</button><button class="btn sm" data-c="csv-plantilla" data-tipo="ingresos">Plantilla de ingresos</button></div>'
      + '<input id="cx-csv" type="file" accept=".csv,text/csv" data-cc="csv" hidden><p class="note" id="cx-csv-msg" style="margin-top:8px">Acepta fechas AAAA-MM-DD o DD/MM/AAAA y separador coma o punto y coma.</p></section>';
    return zona + revision(C) + csv + vistaCsv(C) + formGasto(C) + historial(C);
  }
  M.registrar({ id: 'cargar', label: 'Cargar', write: true, render });
})(typeof self !== 'undefined' ? self : this);
