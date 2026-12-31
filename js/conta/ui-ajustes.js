// ui-ajustes.js — pestaña Ajustes (solo administradores): tasas de cambio, tarjetas por persona y categorías de cada familia.
(function (root) {
  const M = root.FMConta, Core = M.Core, esc = Core.esc;

  const aTextoPersonas = p => Object.entries(p || {}).map(([k, v]) => k + ' = ' + v).join('\n');
  const aTextoCats = cats => cats.map(c => c.nombre + ': ' + (c.keywords || []).join(', ')).join('\n');
  function leerPersonas(txt) {
    const out = {};
    for (const l of String(txt || '').split('\n')) {
      const m = /^\s*(\d{4})\s*[=:]\s*(.+?)\s*$/.exec(l); if (m) out[m[1]] = m[2];
      else if (l.trim()) throw new Error('Línea de tarjeta no válida: «' + l.trim() + '». Usa el formato 9704 = Nombre.');
    }
    return out;
  }
  function leerCats(txt) {
    const out = [];
    for (const l of String(txt || '').split('\n')) {
      if (!l.trim()) continue; const i = l.indexOf(':'); if (i < 1) throw new Error('Línea de categoría no válida: «' + l.trim() + '». Usa el formato Categoría: palabra, palabra.');
      out.push({ nombre: l.slice(0, i).trim(), keywords: l.slice(i + 1).split(',').map(x => x.trim().toLowerCase()).filter(Boolean) });
    }
    if (!out.length) throw new Error('Debe haber al menos una categoría.');
    return out;
  }

  // Categorías con lo que tiene cada una: movimientos, monto mensual del plan y partidas de proyectos.
  function uso(C) {
    const D = C.D, P = root.FaminanzasProjects, PC = root.PlanCore;
    const partidas = PC ? PC.proyectosDelPlan({ proyectos: (D.plan && D.plan.proyectos) || [] }, P && P.items ? P.items('proyectos') : [], { rates: D.ajustes }).filter(p => p.tipo !== 'income') : [];
    const plan = (D.plan && D.plan.categorias) || {};
    const nombres = [...new Set([...Core.listaCategorias(D), ...Object.keys(plan), ...partidas.map(p => p.categoria)])].filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));
    return nombres.map(n => ({ nombre: n, mov: D.tx.filter(t => !t.borrado && t.categoria === n).length, plan: Number(plan[n]) || 0, proyectos: partidas.filter(p => p.categoria === n).length }));
  }
  function categoriasHtml(C) {
    const F = M.F(), lista = uso(C), otros = C.D.ajustes.otros_nombre;
    const filas = lista.map((c, i) => '<tr><td>' + esc(c.nombre) + '</td><td class="n">' + c.mov + '</td><td class="n">' + (c.plan ? F.m(c.plan) : '—') + '</td><td class="n">' + (c.proyectos || '—') + '</td><td>'
      + (c.nombre === otros ? '<span class="note">Sin clasificar</span>' : '<div class="stack"><select class="cx-in" id="cx-cat-' + i + '" aria-label="Pasar ' + esc(c.nombre) + ' a"><option value="">Pasar a…</option>' + lista.filter(o => o.nombre !== c.nombre).map(o => '<option>' + esc(o.nombre) + '</option>').join('') + '</select><button class="btn sm" data-c="cat-quitar" data-k="' + esc(c.nombre) + '" data-i="' + i + '">Eliminar</button></div>') + '</td></tr>').join('');
    return '<p class="note">Para eliminar una categoría con movimientos o montos, elige primero a cuál pasarlos. Una categoría vacía se elimina directamente.</p>'
      + '<div class="scroll"><table class="tbl"><thead><tr><th>Categoría</th><th class="n">Movimientos</th><th class="n">Plan al mes</th><th class="n">Partidas de proyectos</th><th>Eliminar</th></tr></thead><tbody>' + filas + '</tbody></table></div>'
      + '<form id="cx-f-cat" class="txform" style="margin-top:12px"><label class="fld">Nueva categoría<input name="nombre" maxlength="40" required></label><label class="fld">Palabras clave (opcional, separadas por coma)<input name="palabras" maxlength="200"></label><button class="btn" type="submit">Crear categoría</button></form><p class="note" id="cx-cat-msg" role="status"></p>';
  }
  M.forms['cx-f-cat'] = async f => {
    const C = M.C;
    try {
      const nuevo = Core.crearCategoria(C.D.ajustes, f.elements.nombre.value, f.elements.palabras.value, uso(C).map(c => c.nombre));
      await C.repo.setAjustes(nuevo); C.D.ajustes = Core.ajustesCompletos(nuevo); M.redraw(); M.toast('Categoría creada.');
    } catch (e) { M.msg('cx-cat-msg', e.message, 'err'); }
  };
  let ocupado = false;
  M.actions['cat-quitar'] = async b => {
    if (!M.puedeEscribir() || ocupado) return;
    const C = M.C, desde = b.dataset.k, hacia = document.getElementById('cx-cat-' + b.dataset.i).value;
    try {
      if (C.planUI && C.planUI.dirty) throw new Error('Tienes cambios sin guardar en Presupuesto 2027. Guárdalos primero.');
      const c = Core.fusionarCategoria(C.D, desde, hacia);
      const usada = uso(C).find(x => x.nombre === desde);
      if (usada && usada.proyectos && !hacia) throw new Error('Tiene partidas de proyectos: elige a qué categoría pasarlas.');
      const texto = hacia ? '¿Pasar ' + c.tx.length + ' movimientos y los montos de «' + desde + '» a «' + hacia + '», y eliminar «' + desde + '»? No se puede deshacer.' : '¿Eliminar la categoría «' + desde + '»?';
      if (!confirm(texto)) return;
      ocupado = true; b.disabled = true; M.msg('cx-cat-msg', 'Guardando…');
      if (c.tx.length) await C.repo.recategorizar(c.tx, hacia);
      C.D.tx.forEach(t => { if (c.tx.includes(t._id)) t.categoria = hacia; });
      await M.persistir();
      if (c.plan) { await C.repo.guardarPlan(c.plan, ['categorias', 'proyectos']); Object.assign(C.D.plan, c.plan); }
      for (const p of c.presupuestos) { await C.repo.setTopes(p.id, p.por_categoria); C.D.presupuestos[p.id].por_categoria = p.por_categoria; }
      await C.repo.setAjustes(c.ajustes); C.D.ajustes = Core.ajustesCompletos(c.ajustes);
      C.planUI = null; C.prov = null; if (C.filtros.categoria === desde) C.filtros.categoria = '';
      M.redraw(); M.toast('Categoría «' + desde + '» eliminada.');
    } catch (e) { M.msg('cx-cat-msg', e.message + (ocupado ? ' Vuelve a intentarlo para terminar.' : ''), 'err'); b.disabled = false; }
    ocupado = false;
  };

  function render(C) {
    const a = C.D.ajustes, u = C.user, lec = C.D.lecturas;
    const f = '<form id="cx-f-aj" class="grid" style="gap:12px">'
      + '<div class="txform"><label class="fld">Colones por 1 dólar<input type="number" name="usd" min="1" step="any" value="' + a.tasa_usd_crc + '"></label>'
      + '<label class="fld">Dólares por 1 euro<input type="number" name="eur" min="0.01" step="any" value="' + a.tasa_eur_usd + '"></label>'
      + '<label class="fld">Categoría sin clasificar<input name="otros" maxlength="40" value="' + esc(a.otros_nombre) + '"></label></div>'
      + '<label class="fld">Tarjetas de crédito por persona<textarea name="personas" rows="4" placeholder="9704 = Andrea&#10;9712 = Luis">' + esc(aTextoPersonas(a.personas)) + '</textarea><span class="note">Una por línea: últimos 4 dígitos de la tarjeta y el nombre. Sirve para asignar cada compra del estado de cuenta.</span></label>'
      + '<label class="fld">Categorías y palabras clave<textarea name="cats" rows="10">' + esc(aTextoCats(a.categorias)) + '</textarea><span class="note">Una por línea. Si la descripción de una compra contiene alguna palabra, se asigna esa categoría; gana la primera que coincida.</span></label>'
      + '<div class="stack"><button class="btn primary" type="submit">Guardar ajustes</button><span class="note" id="cx-aj-msg"></span></div></form>';
    const roleName = root.FaminanzasAccess ? root.FaminanzasAccess.roleLabel(u) : (u.role === 'admin' ? 'Administrador' : u.role === 'editor' ? 'Editor' : 'Lector');
    const info = '<p class="note">Familia: <b>' + esc(u.familyId) + '</b> · tu rol: <b>' + esc(roleName) + '</b>.</p>'
      + (lec ? '<p class="note">Última carga: ' + lec.tx + ' transacciones y ' + lec.ingresos + ' ingresos leídos de Firestore' + (lec.desdeCache ? ' (el resto salió del caché de este navegador)' : '') + '. Firestore gratuito permite 50 000 lecturas al día.</p>' : '')
      + '<div class="stack"><button class="btn" data-c="recargar-todo">Recargar todo (ignorar el caché)</button></div>';
    return '<section class="grid two" style="align-items:start">' + M.card('Ajustes de la familia', f) + M.card('Datos', info) + '</section>' + M.card('Categorías', categoriasHtml(C));
  }
  M.forms['cx-f-aj'] = async f => {
    const C = M.C, v = n => f.elements[n].value;
    try {
      const nuevo = { alias_categorias: Object.assign({}, C.D.ajustes.alias_categorias), personas: leerPersonas(v('personas')), categorias: leerCats(v('cats')), tasa_usd_crc: Number(v('usd')), tasa_eur_usd: Number(v('eur')), otros_nombre: v('otros').trim() || 'Otros' };
      if (!(nuevo.tasa_usd_crc > 0) || !(nuevo.tasa_eur_usd > 0)) throw new Error('Las tasas de cambio deben ser mayores a 0.');
      nuevo.categorias.forEach(c => delete nuevo.alias_categorias[c.nombre]);
      await C.repo.setAjustes(nuevo); C.D.ajustes = Core.ajustesCompletos(nuevo); M.redraw(); M.toast('Ajustes guardados.');
    } catch (e) { M.msg('cx-aj-msg', e.message, 'err'); }
  };
  M.actions['recargar-todo'] = () => M.recargar({ force: true });

  M.registrar({ id: 'ajustes', label: 'Ajustes', admin: true, render });
})(typeof self !== 'undefined' ? self : this);
