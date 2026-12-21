// ui-ingresos.js — pestaña Ingresos y ahorros (solo administradores): aportes de cada persona, ahorros y mes de corte.
(function (root) {
  const M = root.FMConta, Core = M.Core, esc = Core.esc;
  const monedas = cur => '<option value="CRC"' + (cur === 'CRC' ? ' selected' : '') + '>₡ Colones</option><option value="USD"' + (cur === 'USD' ? ' selected' : '') + '>US$ Dólares</option><option value="EUR">€ Euros</option>';
  const datalistPersonas = D => '<datalist id="cx-dl-pers2">' + Core.listaPersonas(D).map(p => '<option value="' + esc(p) + '">').join('') + '</datalist>';

  function formIngreso(C) {
    const D = C.D, cur = M.cur(), proyectos = [...new Set(D.ingresos.map(i => i.proyecto).filter(Boolean))].sort();
    return '<form id="cx-f-ing" class="txform">'
      + '<label class="fld">Persona<input name="persona" required list="cx-dl-pers2" maxlength="40" autocomplete="off"></label>'
      + '<label class="fld">Fuente o proyecto<input name="proyecto" required list="cx-dl-proy" maxlength="60" placeholder="Ej.: Salario, Alquiler del cuarto"></label>'
      + '<label class="fld">Monto<input type="number" name="monto" required min="0.01" step="0.01" inputmode="decimal"></label>'
      + '<label class="fld">Moneda<select name="moneda">' + monedas(cur) + '</select></label>'
      + '<label class="fld">Tipo<select name="tipo" data-cc="ing-tipo"><option value="recurrente">Mensual (todos los meses)</option><option value="esporadico">Esporádico (un solo mes)</option></select></label>'
      + '<label class="fld" id="cx-ing-fecha" hidden>Fecha<input type="date" name="fecha"></label>'
      + '<button class="btn primary" type="submit">Agregar ingreso</button></form>'
      + '<datalist id="cx-dl-proy">' + proyectos.map(p => '<option value="' + esc(p) + '">').join('') + '</datalist><p class="note" id="cx-ing-msg" style="margin-top:8px"></p>';
  }
  M.changes['ing-tipo'] = t => { const l = document.getElementById('cx-ing-fecha'); if (l) l.hidden = t.value !== 'esporadico'; };
  M.forms['cx-f-ing'] = async f => {
    const C = M.C, v = n => f.elements[n].value, monto = parseFloat(v('monto')), tipo = v('tipo'), fecha = v('fecha'), persona = v('persona').trim(), proyecto = v('proyecto').trim();
    if (!persona || !proyecto || !(monto > 0)) { M.msg('cx-ing-msg', 'Completa persona, fuente y un monto mayor a 0.', 'err'); return; }
    if (tipo === 'esporadico' && !fecha) { M.msg('cx-ing-msg', 'Para un aporte esporádico elige la fecha.', 'err'); return; }
    const moneda = v('moneda'), data = { persona, proyecto, moneda, monto, monto_usd: Core.convertirAUsd(monto, moneda, 0, C.D.ajustes), tipo };
    if (tipo === 'esporadico') { data.fecha = fecha; data.mes = fecha.slice(0, 7); }
    try { const id = await C.repo.nuevoIngreso(data); C.D.ingresos.push(Object.assign({}, data, { _id: id })); await M.persistir(); M.redraw(); M.toast('Ingreso agregado.'); }
    catch (e) { M.msg('cx-ing-msg', 'Error al guardar: ' + e.message, 'err'); }
  };
  M.actions['ing-borrar'] = async b => {
    const C = M.C; if (!confirm('¿Borrar este ingreso?')) return;
    try { await C.repo.borrarIngreso(b.dataset.id); C.D.ingresos = C.D.ingresos.filter(i => i._id !== b.dataset.id); await M.persistir(); M.redraw(); }
    catch (e) { M.toast('No se pudo borrar: ' + e.message); }
  };
  function listaIngresos(C) {
    const F = M.F(), lista = C.D.ingresos.filter(i => !i.borrado); if (!lista.length) return '<p class="note">Todavía no hay ingresos registrados.</p>';
    return '<div class="list">' + lista.map(i => {
      const rec = i.tipo === 'recurrente', nat = i.moneda && i.moneda !== 'USD' && i.monto != null ? ' · ' + (i.moneda === 'CRC' ? '₡' : '€') + Number(i.monto).toLocaleString('es-CR') : '';
      return '<div class="row"><div>' + esc(i.persona) + ' · ' + esc(i.proyecto || '—') + '<small>' + (rec ? 'Mensual' : 'Esporádico ' + esc(i.fecha || '')) + nat + '</small></div><span class="n">' + F.m(i.monto_usd) + '</span><button class="btn sm" data-c="ing-borrar" data-id="' + esc(i._id) + '" aria-label="Borrar">✕</button></div>';
    }).join('') + '</div>';
  }
  function corte(C) {
    return '<div class="stack" style="margin-top:14px"><label class="fld" style="max-width:200px">Analizar ingresos desde<input type="month" id="cx-corte" value="' + esc(Core.corteIngresos(C.D) || '') + '"></label><button class="btn" data-c="corte-guardar">Guardar</button><span class="note" id="cx-corte-msg"></span></div>'
      + '<p class="note">Los meses anteriores se consideran «sin datos de ingreso» (útil cuando se cargan gastos de años pasados).</p>';
  }
  M.actions['corte-guardar'] = async () => {
    const C = M.C, v = (document.getElementById('cx-corte').value || '') || null;
    try { await C.repo.setIngresoDesde(v); C.D.ingresoDesde = v; M.redraw(); M.toast('Mes de corte guardado.'); } catch (e) { M.msg('cx-corte-msg', 'Error: ' + e.message, 'err'); }
  };

  // ── Ahorros ──
  function formAhorro(C) {
    const cur = M.cur();
    return '<form id="cx-f-aho" class="txform">'
      + '<label class="fld">Persona<input name="persona" required list="cx-dl-pers2" maxlength="40" autocomplete="off"></label>'
      + '<label class="fld">Qué se ahorra<input name="nombre" required maxlength="60" placeholder="Ej.: Transporte compartido"></label>'
      + '<label class="fld">Monto<input type="number" name="monto" required min="0.01" step="0.01" data-ci="aho-prev" inputmode="decimal"></label>'
      + '<label class="fld">Moneda<select name="moneda" data-cc="aho-prev">' + monedas(cur) + '</select></label>'
      + '<label class="fld">Veces<input type="number" name="veces" min="1" step="1" value="1" data-ci="aho-prev"></label>'
      + '<label class="fld">Cada<select name="cada" data-cc="aho-prev"><option value="mes">mes</option><option value="semana">semana</option><option value="anio">año</option></select></label>'
      + '<label class="fld">Desde (opcional)<input type="month" name="desde"></label>'
      + '<button class="btn primary" type="submit">Agregar ahorro</button></form><p class="note" id="cx-aho-prev" style="margin-top:8px"></p>';
  }
  function leerAhorro(f) {
    const v = n => f.elements[n].value, monto = parseFloat(v('monto')), moneda = v('moneda'), veces = parseFloat(v('veces')) || 1;
    return { persona: v('persona').trim(), nombre: v('nombre').trim(), monto, moneda, monto_usd: Core.convertirAUsd(monto, moneda, 0, M.C.D.ajustes), veces, cada: v('cada'), desde: v('desde') || '' };
  }
  function previo() {
    const f = document.getElementById('cx-f-aho'), el = document.getElementById('cx-aho-prev'); if (!f || !el) return;
    const a = leerAhorro(f); if (!(a.monto > 0)) { el.textContent = ''; return; }
    const F = M.F(), m = Core.ahorroMensualUsd(a);
    el.textContent = '≈ ' + F.m(m) + ' al mes · ' + F.m(m * 12) + ' al año' + (a.cada === 'semana' ? ' (' + Core.SEMANAS_MES + ' semanas por mes)' : '');
  }
  M.inputs['aho-prev'] = previo; M.changes['aho-prev'] = previo;
  M.forms['cx-f-aho'] = async f => {
    const C = M.C, a = leerAhorro(f);
    if (!a.persona || !a.nombre || !(a.monto > 0)) { M.msg('cx-aho-prev', 'Completa persona, descripción y monto.', 'err'); return; }
    a.id = 'a' + Date.now().toString(36);
    const antes = C.D.ahorros; const nuevos = antes.concat([a]);
    try { await C.repo.setAhorros(nuevos); C.D.ahorros = nuevos; M.redraw(); M.toast('Ahorro agregado.'); } catch (e) { M.msg('cx-aho-prev', 'Error al guardar: ' + e.message, 'err'); }
  };
  M.actions['aho-borrar'] = async b => {
    const C = M.C; if (!confirm('¿Borrar este ahorro?')) return;
    const nuevos = C.D.ahorros.filter(a => a.id !== b.dataset.id);
    try { await C.repo.setAhorros(nuevos); C.D.ahorros = nuevos; M.redraw(); } catch (e) { M.toast('No se pudo borrar: ' + e.message); }
  };
  function listaAhorros(C) {
    const F = M.F(); if (!C.D.ahorros.length) return '<p class="note">Todavía no hay ahorros registrados.</p>';
    return '<div class="list">' + C.D.ahorros.map(a => { const m = Core.ahorroMensualUsd(a);
      return '<div class="row"><div>' + esc(a.persona) + ' · ' + esc(a.nombre) + '<small>' + F.m(Core.convertirAUsd(a.monto, a.moneda, 0, C.D.ajustes)) + ' × ' + (a.veces || 1) + ' por ' + (a.cada === 'semana' ? 'semana' : a.cada === 'anio' ? 'año' : 'mes') + '</small></div><span class="n pos">' + F.m(m) + '/mes</span><button class="btn sm" data-c="aho-borrar" data-id="' + esc(a.id) + '" aria-label="Borrar">✕</button></div>'; }).join('') + '</div>';
  }

  function render(C) {
    return '<section class="grid two" style="align-items:start">'
      + M.card('Ingresos de la familia', formIngreso(C) + datalistPersonas(C.D) + corte(C)) + M.card('Ingresos registrados', listaIngresos(C)) + '</section>'
      + '<section class="grid two" style="align-items:start">' + M.card('Ahorros', formAhorro(C)) + M.card('Ahorros registrados', listaAhorros(C)) + '</section>';
  }
  M.registrar({ id: 'ingresos', label: 'Ingresos y ahorros', admin: true, render });
})(typeof self !== 'undefined' ? self : this);
