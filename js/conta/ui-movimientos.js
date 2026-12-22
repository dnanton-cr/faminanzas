// ui-movimientos.js — pestaña Movimientos: lista con filtros, categoría editable (la app aprende) y borrado de gastos manuales.
(function (root) {
  const M = root.FMConta, Core = M.Core, esc = Core.esc;

  function filtradas(C) {
    const f = C.filtros, q = f.texto.trim().toLowerCase(), mes = M.mesActual();
    return C.D.tx.filter(t => !t.borrado && (f.todos || t.mes === mes) && (!f.persona || t.persona === f.persona) && (!f.categoria || t.categoria === f.categoria)
      && (!q || (String(t.descripcion || '') + ' ' + String(t.categoria || '') + ' ' + String(t.persona || '')).toLowerCase().includes(q)))
      .sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
  }
  function cuerpo(C) {
    const F = M.F(), lista = filtradas(C), cats = Core.listaCategorias(C.D), w = M.puedeEscribir(), lim = C.filtros.limite;
    const filas = lista.slice(0, lim).map(t => {
      const sel = w ? '<select class="cx-in" data-cc="mov-cat" data-id="' + esc(t._id) + '" aria-label="Categoría">' + cats.map(c => '<option' + (c === t.categoria ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select>' : esc(t.categoria || '');
      const nat = t.moneda && t.moneda !== 'USD' ? '<br><span class="note">' + esc(Core.nativo(t)) + '</span>' : '';
      const del = w && t.manual ? '<button class="btn sm" data-c="mov-borrar" data-id="' + esc(t._id) + '" title="Borrar este gasto manual" aria-label="Borrar">✕</button>' : '';
      return '<tr><td class="note" style="white-space:nowrap">' + esc(t.fecha || '') + '</td><td>' + esc(String(t.descripcion || '').replace(/_/g, ' ')) + (t.manual ? ' <span class="chip">manual</span>' : '') + '</td><td>' + esc(t.persona || '—') + '</td><td>' + sel + '</td><td class="n">' + F.m2(t.monto_usd) + nat + '</td><td>' + del + '</td></tr>';
    }).join('');
    const mas = lista.length > lim ? '<div class="stack" style="margin-top:10px"><button class="btn" data-c="mov-mas">Mostrar más (' + (lista.length - lim) + ')</button></div>' : '';
    const total = Core.sum(lista, t => t.monto_usd);
    return '<div class="scroll"><table class="tbl"><thead><tr><th>Fecha</th><th>Descripción</th><th>Persona</th><th>Categoría</th><th class="n">Monto</th><th></th></tr></thead><tbody>'
      + (filas || '<tr><td colspan="6" class="note">Sin movimientos con estos filtros.</td></tr>') + '</tbody></table></div>' + mas
      + '<p class="note" style="margin-top:8px">' + lista.length + ' movimientos · ' + F.m(total) + (w ? ' · al cambiar una categoría, la app la recuerda para los próximos estados de cuenta.' : '') + '</p>';
  }
  function render(C) {
    const D = C.D, f = C.filtros;
    if (!D.tx.some(t => !t.borrado)) return M.vacio();
    const opt = (arr, sel, todas) => '<option value="">' + todas + '</option>' + arr.map(x => '<option' + (x === sel ? ' selected' : '') + '>' + esc(x) + '</option>').join('');
    const barra = '<div class="txform">' + M.selectMes()
      + '<label class="fld">Persona<select data-cc="mov-persona">' + opt(Core.listaPersonas(D), f.persona, 'Todas') + '</select></label>'
      + '<label class="fld">Categoría<select data-cc="mov-categoria">' + opt(Core.listaCategorias(D), f.categoria, 'Todas') + '</select></label>'
      + '<label class="fld">Buscar<input data-ci="mov-texto" value="' + esc(f.texto) + '" placeholder="Descripción…" autocomplete="off"></label>'
      + '<div class="chk" style="padding:0;border:0;align-self:end"><input type="checkbox" id="cx-mov-todos" data-cc="mov-todos"' + (f.todos ? ' checked' : '') + '><label for="cx-mov-todos">Todos los meses</label></div></div>';
    return M.card('Movimientos', barra + '<div id="cx-mov-cuerpo" style="margin-top:12px">' + cuerpo(C) + '</div>');
  }

  M.changes['mov-persona'] = t => { M.C.filtros.persona = t.value; M.C.filtros.limite = 150; M.redraw(); };
  M.changes['mov-categoria'] = t => { M.C.filtros.categoria = t.value; M.C.filtros.limite = 150; M.redraw(); };
  M.changes['mov-todos'] = t => { M.C.filtros.todos = t.checked; M.C.filtros.limite = 150; M.redraw(); };
  M.inputs['mov-texto'] = t => {                         // solo se redibuja la tabla: así el cursor no se pierde
    M.C.filtros.texto = t.value; M.C.filtros.limite = 150;
    const c = document.getElementById('cx-mov-cuerpo'); if (c) c.innerHTML = cuerpo(M.C);
  };
  M.actions['mov-mas'] = () => { M.C.filtros.limite += 150; M.redraw(); };
  M.changes['mov-cat'] = async t => {
    if (!M.puedeEscribir()) return;
    const C = M.C, tx = C.D.tx.find(x => x._id === t.dataset.id); if (!tx) return;
    const antes = tx.categoria;
    try { await C.repo.editarTx(tx._id, { categoria: t.value }); tx.categoria = t.value; await M.persistir(); M.toast('Categoría actualizada. La app la recordará.'); }
    catch (e) { t.value = antes; M.toast('No se pudo guardar: ' + e.message); }
  };
  M.actions['mov-borrar'] = async b => {
    if (!M.puedeEscribir()) return;
    const C = M.C, tx = C.D.tx.find(x => x._id === b.dataset.id); if (!tx || !confirm('¿Borrar este gasto manual?')) return;
    try { await C.repo.borrarTx(tx._id); C.D.tx = C.D.tx.filter(x => x._id !== tx._id); await M.persistir(); M.redraw(); M.toast('Gasto borrado.'); }
    catch (e) { M.toast('No se pudo borrar: ' + e.message); }
  };

  M.registrar({ id: 'movimientos', label: 'Movimientos', render });
})(typeof self !== 'undefined' ? self : this);
