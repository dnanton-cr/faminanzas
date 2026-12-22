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
    return '<section class="grid two" style="align-items:start">' + M.card('Ajustes de la familia', f) + M.card('Datos', info) + '</section>';
  }
  M.forms['cx-f-aj'] = async f => {
    const C = M.C, v = n => f.elements[n].value;
    try {
      const nuevo = { personas: leerPersonas(v('personas')), categorias: leerCats(v('cats')), tasa_usd_crc: Number(v('usd')), tasa_eur_usd: Number(v('eur')), otros_nombre: v('otros').trim() || 'Otros' };
      if (!(nuevo.tasa_usd_crc > 0) || !(nuevo.tasa_eur_usd > 0)) throw new Error('Las tasas de cambio deben ser mayores a 0.');
      await C.repo.setAjustes(nuevo); C.D.ajustes = Core.ajustesCompletos(nuevo); M.redraw(); M.toast('Ajustes guardados.');
    } catch (e) { M.msg('cx-aj-msg', e.message, 'err'); }
  };
  M.actions['recargar-todo'] = () => M.recargar({ force: true });

  M.registrar({ id: 'ajustes', label: 'Ajustes', admin: true, render });
})(typeof self !== 'undefined' ? self : this);
