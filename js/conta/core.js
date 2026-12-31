// core.js — lógica pura de la Contabilidad de Faminanzas (sin DOM ni Firebase).
// Portada de Finanzas_NZ (datos.js, ingresar.js, csv.js, proveedor.js, ahorros.js, resultados.js).
// Todo se calcula en USD (monto_usd), igual que los datos existentes; la pantalla convierte a colones.
// Las funciones reciben el estado `D` = { tx, ingresos, estados, presupuestos, ajustes, ahorros, plan, ingresoDesde }.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ContaCore = factory();
}(typeof self !== 'undefined' ? self : this, function () {

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sum = (a, f) => a.reduce((s, x) => s + (Number(f ? f(x) : x) || 0), 0);
  const NOMBRES_MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  function nombreMes(m) {
    const [y, mm] = String(m || '').split('-');
    const n = parseInt(mm, 10);
    return (n >= 1 && n <= 12) ? (NOMBRES_MES[n - 1] + ' ' + y) : String(m || '').replace('-', ' · ');
  }
  // Minúsculas, números largos → '#', espacios colapsados: empareja el mismo comercio entre meses.
  const normDesc = s => String(s || '').toLowerCase().replace(/[0-9]{3,}/g, '#').replace(/\s+/g, ' ').trim();
  const redondear = n => Math.round((Number(n) || 0) * 100) / 100;

  // ───────────── Ajustes de la familia (config/ajustes) ─────────────
  const DEFAULT_AJUSTES = {
    personas: {},               // últimos 4 dígitos de la tarjeta → nombre
    tasa_usd_crc: 510,
    tasa_eur_usd: 1.08,
    otros_nombre: 'Otros',
    categorias: [
      { nombre: 'Suscripciones', keywords: ['netflix', 'spotify', 'google one', 'disney', 'hbo', 'youtube premium'] },
      { nombre: 'Servicios', keywords: ['ice cargo', 'i.c.e', 'ice paguelo', 'cnfl', 'a y a par', 'aya par', 'kolbi', 'claro', 'liberty'] },
      { nombre: 'Transporte', keywords: ['uber', 'didi', 'servicentro', 'gasolinera', 'parqueo', 'parquing', 'dos pinos gas'] },
      { nombre: 'Salud', keywords: ['farmacia', 'hospital', 'dental', 'clinica', 'laboratorio', 'fischel'] },
      { nombre: 'Supermercado', keywords: ['auto mercado', 'automercado', 'fresh market', 'pali ', 'mas x menos', 'masxmenos', 'walmart', 'perimercado', 'am pm', 'maxipali'] },
      { nombre: 'Hogar', keywords: ['ferreteria', 'epa sa', 'imacenter', 'construplaza'] },
      { nombre: 'Belleza y personal', keywords: ['salon', 'barberia', 'spa '] },
      { nombre: 'Viajes', keywords: ['hostel', 'hotel', 'airbnb', 'booking', 'aerolinea', 'avianca', 'copa air'] },
      { nombre: 'Educación', keywords: ['colegio', 'universidad', 'escuela', 'udemy', 'coursera'] },
      { nombre: 'Entretenimiento', keywords: ['cinema', 'cine ', 'ticketmaster', 'eticket'] },
      { nombre: 'Ropa y compras', keywords: ['shein', 'siman', 'amazon', 'amzn', 'mktpl', 'zara'] },
      { nombre: 'Restaurantes', keywords: ['restaurant', 'restaurante', 'cafe', 'coffee', 'pizza', 'mcdonald', 'burger', 'sushi', 'soda '] }
    ]
  };
  function ajustesCompletos(a) {
    const x = Object.assign({}, DEFAULT_AJUSTES, a || {});
    x.personas = (a && a.personas) || {};
    x.categorias = (a && Array.isArray(a.categorias) && a.categorias.length) ? a.categorias : DEFAULT_AJUSTES.categorias;
    x.tasa_usd_crc = Number(x.tasa_usd_crc) > 0 ? Number(x.tasa_usd_crc) : DEFAULT_AJUSTES.tasa_usd_crc;
    x.tasa_eur_usd = Number(x.tasa_eur_usd) > 0 ? Number(x.tasa_eur_usd) : DEFAULT_AJUSTES.tasa_eur_usd;
    return x;
  }
  function estadoVacio() {
    return { tx: [], ingresos: [], estados: {}, presupuestos: {}, ajustes: ajustesCompletos(), ahorros: [], plan: null, ingresoDesde: null };
  }

  // ───────────── Moneda ─────────────
  function convertirAUsd(monto, moneda, tasa, aj) {
    const a = aj || DEFAULT_AJUSTES;
    const m = Number(monto) || 0;
    if (moneda === 'CRC') return redondear(m / (Number(tasa) || a.tasa_usd_crc));
    if (moneda === 'EUR') return redondear(m * (Number(tasa) || a.tasa_eur_usd));
    return redondear(m);
  }
  // Formato en la moneda de pantalla: cur = 'CRC' | 'USD'. El dato siempre es USD.
  function formateador(cur, tasa) {
    const nf = new Intl.NumberFormat('es-CR', { maximumFractionDigits: 0 });
    const nf1 = new Intl.NumberFormat('es-CR', { maximumFractionDigits: 1 });
    const nf2 = new Intl.NumberFormat('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const sym = cur === 'CRC' ? '₡' : 'US$';
    const cv = u => cur === 'CRC' ? (Number(u) || 0) * tasa : (Number(u) || 0);
    const signo = v => v < 0 ? '−' : '';
    return {
      cur, tasa, sym, cv,
      desdeMoneda: v => cur === 'CRC' ? (Number(v) || 0) / tasa : (Number(v) || 0),   // lo escrito en pantalla → USD
      m: u => { const v = Math.round(cv(u)); return signo(v) + sym + nf.format(Math.abs(v)); },
      m2: u => { const v = cv(u); return signo(v) + sym + nf2.format(Math.abs(v)); },
      c: u => {                                                                       // compacto: 1,2 M · 45 mil
        const v = cv(u), a = Math.abs(v), s = signo(v);
        if (a >= 1e6) return s + sym + nf1.format(a / 1e6) + ' M';
        if (a >= 1e3) return s + sym + nf.format(Math.round(a / 1e3)) + ' mil';
        return s + sym + nf.format(Math.round(a));
      },
      pc: (x, d) => new Intl.NumberFormat('es-CR', { maximumFractionDigits: d == null ? 0 : d }).format(x * 100) + '%'
    };
  }
  const nativo = t => (t.moneda === 'CRC' ? '₡' : t.moneda === 'EUR' ? '€' : 'US$') + (Number(t.monto) || 0).toLocaleString('es-CR', { maximumFractionDigits: 2 });

  // ───────────── Ingresos (aportes) ─────────────
  // Corte: los meses anteriores se consideran "sin datos de ingreso" (típico al migrar gastos viejos).
  function primerMesIngreso(D) {
    let min = null;
    for (const i of D.ingresos) {
      const m = i.tipo === 'esporadico' ? (i.mes || String(i.fecha || '').slice(0, 7)) : i.desde;
      if (m && (!min || m < min)) min = m;
    }
    return min;
  }
  const corteIngresos = D => D.ingresoDesde || primerMesIngreso(D);
  const dentroDelCorte = (D, m) => { const c = corteIngresos(D); return !c || !m || m >= c; };
  function ingresoMes(D, mes, persona) {
    const corte = corteIngresos(D);
    if (corte && mes && mes < corte) return 0;
    let t = 0;
    for (const i of D.ingresos) {
      if (persona && i.persona !== persona) continue;
      if (i.tipo === 'recurrente') {
        const desde = i.desde || corte;
        if (!desde || mes >= desde) t += i.monto_usd || 0;
      } else if (i.mes === mes) t += i.monto_usd || 0;
    }
    return t;
  }
  const ingresoPersonaMes = (D, p, mes) => ingresoMes(D, mes, p);
  const ingresoTotalMes = (D, mes) => ingresoMes(D, mes, null);

  // ───────────── Ahorros ─────────────
  const SEMANAS_MES = 4;
  function ahorroMensualUsd(a) {
    const base = (Number(a.monto_usd) || 0) * (Number(a.veces) || 1);
    return a.cada === 'semana' ? base * SEMANAS_MES : a.cada === 'anio' ? base / 12 : base;
  }
  function ahorroPersonaMes(D, persona, mes) {
    let t = 0;
    for (const a of D.ahorros) if (a.persona === persona && (!a.desde || mes >= a.desde)) t += ahorroMensualUsd(a);
    return t;
  }

  // ───────────── Catálogos y agregados ─────────────
  const txVivas = D => D.tx.filter(t => !t.borrado);
  function listaPersonas(D) {
    const cfg = Object.values((D.ajustes && D.ajustes.personas) || {});
    const s = new Set([...cfg, ...D.tx.map(t => t.persona), ...D.ingresos.map(i => i.persona)].filter(Boolean));
    return [...s].sort();
  }
  function listaCategorias(D) {
    const cfg = ((D.ajustes && D.ajustes.categorias) || []).map(c => c.nombre);
    const dat = D.tx.map(t => t.categoria).filter(Boolean);
    return [...new Set([...cfg, ...dat, (D.ajustes && D.ajustes.otros_nombre) || 'Otros'])].sort();
  }
  // ───────────── Crear, fusionar y eliminar categorías ─────────────
  const clave = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const copia = x => JSON.parse(JSON.stringify(x));
  function crearCategoria(aj, nombre, palabras, existentes) {
    const n = String(nombre || '').trim();
    if (!n || n.length > 40 || n.includes(':')) throw new Error('Escribe un nombre de hasta 40 caracteres, sin dos puntos.');
    const igual = [...(existentes || []), ...aj.categorias.map(c => c.nombre)].find(c => clave(c) === clave(n));
    if (igual) throw new Error('Ya existe la categoría «' + igual + '».');
    const x = copia(aj), alias = x.alias_categorias || {};
    delete alias[n]; x.alias_categorias = alias;
    x.categorias.push({ nombre: n, keywords: String(palabras || '').split(',').map(p => p.trim().toLowerCase()).filter(Boolean) });
    return x;
  }
  // Pasa todo lo de `desde` a `hacia` y quita `desde`. Sin `hacia` solo se puede eliminar una categoría vacía.
  // Devuelve los cambios; no toca D.
  function fusionarCategoria(D, desde, hacia) {
    const aj = copia(D.ajustes), otros = aj.otros_nombre || 'Otros';
    if (desde === otros) throw new Error('«' + otros + '» es la categoría sin clasificar y no se puede eliminar.');
    if (desde === hacia) throw new Error('Elige una categoría de destino distinta.');
    const tx = D.tx.filter(t => !t.borrado && t.categoria === desde).map(t => t._id);
    let plan = null;
    if (D.plan) {
      const categorias = copia(D.plan.categorias || {}), proyectos = copia(D.plan.proyectos || []);
      const tenia = desde in categorias, usados = proyectos.filter(p => p.categoria === desde);
      if (tenia || usados.length) {
        const monto = Number(categorias[desde]) || 0;
        if (monto && !hacia) throw new Error('Tiene un monto en el presupuesto: elige a qué categoría pasarlo.');
        if (tenia && hacia) categorias[hacia] = (Number(categorias[hacia]) || 0) + monto;
        delete categorias[desde];
        usados.forEach(p => { p.categoria = hacia || otros; });
        plan = { categorias, proyectos };
      }
    }
    if (tx.length && !hacia) throw new Error('Tiene ' + tx.length + ' movimientos: elige a qué categoría pasarlos.');
    const presupuestos = [];
    for (const [id, p] of Object.entries(D.presupuestos || {})) {
      if (!p || !p.por_categoria || !(desde in p.por_categoria)) continue;
      const por_categoria = copia(p.por_categoria), monto = Number(por_categoria[desde]) || 0;
      if (monto && !hacia) throw new Error('Tiene un tope en el presupuesto de ' + id + ': elige a qué categoría pasarlo.');
      if (hacia) por_categoria[hacia] = (Number(por_categoria[hacia]) || 0) + monto;
      delete por_categoria[desde];
      presupuestos.push({ id, por_categoria });
    }
    const vieja = aj.categorias.find(c => c.nombre === desde);
    aj.categorias = aj.categorias.filter(c => c.nombre !== desde);
    const alias = aj.alias_categorias || {};
    if (hacia) {
      let destino = aj.categorias.find(c => c.nombre === hacia);
      if (!destino) aj.categorias.push(destino = { nombre: hacia, keywords: [] });
      destino.keywords = [...new Set([...(destino.keywords || []), ...((vieja && vieja.keywords) || [])])];
      // Los proyectos y archivos que sigan usando el nombre anterior se leen con el nuevo.
      for (const k in alias) if (alias[k] === desde) alias[k] = hacia;
      delete alias[hacia];
      alias[desde] = hacia;
    }
    aj.alias_categorias = alias;
    return { tx, plan, presupuestos, ajustes: aj };
  }

  function mesesConGasto(D) { return [...new Set(D.tx.map(t => t.mes).filter(Boolean))].sort(); }
  function agregar(list, fn) {
    const acc = {};
    for (const t of list) { const k = fn(t); acc[k] = (acc[k] || 0) + (t.monto_usd || 0); }
    return acc;
  }
  // Aprende la categoría de cada comercio de lo ya guardado (la asignación más reciente, ignorando "Otros").
  function construirAprendidas(D) {
    const mapa = new Map();
    const otros = (D.ajustes && D.ajustes.otros_nombre) || 'Otros';
    const ord = [...D.tx].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
    for (const t of ord) {
      if (!t.categoria || t.categoria === otros) continue;
      const k = normDesc(t.descripcion);
      if (k && k.length >= 4 && !mapa.has(k)) mapa.set(k, t.categoria);
    }
    return mapa;
  }
  // Presupuesto del mes: plan 2027 si existe, si no el doc del mes, si no la plantilla más reciente.
  function presupuestoDe(D, mes, PlanCore, projects, options) {
    const opts = Object.assign({ rates: D.ajustes }, options || {});
    const delPlan = PlanCore && D.plan ? PlanCore.presupuestoDelMes(D.plan, mes, projects, opts) : null;
    if (delPlan) return delPlan;
    if (D.presupuestos[mes]) return D.presupuestos[mes];
    const meses = Object.keys(D.presupuestos).sort();
    return meses.length ? D.presupuestos[meses[meses.length - 1]] : null;
  }
  function resumenMes(D, mes, PlanCore, projects, options) {
    const txs = D.tx.filter(t => t.mes === mes && !t.borrado);
    const gasto = sum(txs, t => t.monto_usd);
    const ingreso = ingresoTotalMes(D, mes);
    return { txs, gasto, ingreso, balance: ingreso - gasto, hayIngreso: ingreso > 0,
      porCat: agregar(txs, t => t.categoria || 'Otros'), porPer: agregar(txs, t => t.persona || '—'),
      presupuesto: presupuestoDe(D, mes, PlanCore, projects, options) };
  }
  // Serie de los últimos n meses con gasto (hasta `hasta` inclusive).
  function serieMeses(D, hasta, n) {
    const ms = mesesConGasto(D).filter(m => !hasta || m <= hasta);
    return ms.slice(-n);
  }
  function matrizCategoriaMes(D) {
    const meses = mesesConGasto(D).filter(m => dentroDelCorte(D, m));
    const cell = {}, cats = new Set();
    for (const t of D.tx) {
      if (t.borrado || !t.mes || !t.categoria || !dentroDelCorte(D, t.mes)) continue;
      cats.add(t.categoria);
      const k = t.categoria + '|' + t.mes; cell[k] = (cell[k] || 0) + (t.monto_usd || 0);
    }
    const filas = [...cats].map(c => {
      const serie = meses.map(m => cell[c + '|' + m] ?? null);
      const vals = serie.filter(v => v != null), total = sum(vals);
      return { categoria: c, serie, total, promedio: vals.length ? total / vals.length : 0 };
    }).sort((a, b) => b.total - a.total);
    const totalPorMes = meses.map(m => sum([...cats], c => cell[c + '|' + m] || 0));
    return { meses, filas, totalPorMes, granTotal: sum(totalPorMes) };
  }
  // 'up' = sube el gasto (malo). Compara el promedio de los 2 primeros vs los 2 últimos valores.
  function tendencia(serie) {
    const v = serie.filter(x => x != null);
    if (v.length < 2) return 0;
    const a = (v[0] + v[1]) / 2, b = (v[v.length - 1] + v[v.length - 2]) / 2;
    return b > a ? 1 : b < a ? -1 : 0;
  }
  function limpiarComercio(d) {
    let s = String(d || '').replace(/_/g, ' ');
    s = s.replace(/^DLC\*?\s*/i, '').replace(/\s+[A-Z]{3}$/, '').replace(/\b\d{4,}\b/g, '').replace(/\s+/g, ' ').trim();
    return s.split(' ').filter(Boolean).slice(0, 2).join(' ');
  }

  // ───────────── Proveedor ─────────────
  function provTokens(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').split(' ').filter(Boolean);
  }
  const provCompacto = s => provTokens(s).join('');
  // Ventanas de 1..5 palabras concatenadas: "A Y A" ≡ "AYA"; la búsqueda debe INICIAR una ventana.
  function provVentanas(desc) {
    const t = provTokens(desc), out = [];
    for (let i = 0; i < t.length; i++) { let acc = ''; for (let n = 1; n <= 5 && i + n <= t.length; n++) { acc += t[i + n - 1]; out.push(acc); } }
    return out;
  }
  function provCoincide(desc, q) {
    if (!q) return true;
    const v = provVentanas(desc);
    for (const x of v) if (x.startsWith(q)) return true;
    if (q.length >= 5) for (const x of v) if (x.includes(q)) return true;
    return false;
  }
  const provComercio = desc => String(desc || '').split(/\s+\d/)[0].replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const provDelta = (actual, previo) => (!previo || !isFinite(previo)) ? null : (actual - previo) / previo * 100;
  function proveedoresFrecuentes(D, n) {
    const cuenta = {};
    for (const t of D.tx) {
      if (t.borrado) continue;
      const c = provComercio(t.descripcion);
      if (!c || c.length < 3) continue;
      const k = provCompacto(c); if (!k) continue;
      (cuenta[k] = cuenta[k] || { nombre: c, n: 0, usd: 0 }); cuenta[k].n++; cuenta[k].usd += t.monto_usd || 0;
    }
    return Object.values(cuenta).sort((a, b) => b.n - a.n).slice(0, n || 18);
  }
  function proveedorFiltrar(D, { q, persona, categoria, periodo }) {
    const qq = provCompacto(q);
    let desde = null;
    if (periodo) {
      const ultimo = mesesConGasto(D).slice(-1)[0];
      if (ultimo) { const [y, m] = ultimo.split('-').map(Number); const d = new Date(y, m - 1 - (Number(periodo) - 1), 1); desde = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
    }
    const txs = D.tx.filter(t => !t.borrado && provCoincide(t.descripcion, qq) && (!persona || t.persona === persona)
      && (!categoria || t.categoria === categoria) && (!desde || (t.mes || String(t.fecha || '').slice(0, 7)) >= desde))
      .sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
    return { q: qq, txs };
  }
  function proveedorResumen(txs) {
    const porMes = {};
    for (const t of txs) {
      const m = t.mes || String(t.fecha || '').slice(0, 7); if (!m) continue;
      const a = porMes[m] || (porMes[m] = { mes: m, n: 0, usd: 0, crc: 0 });
      a.n++; a.usd += t.monto_usd || 0; if (t.moneda === 'CRC') a.crc += Number(t.monto) || 0;
    }
    const claves = Object.keys(porMes).sort();
    if (!claves.length) return null;
    const serie = [];                                  // serie continua: un mes sin cobro vale 0
    let [y0, m0] = claves[0].split('-').map(Number);
    const [y1, m1] = claves[claves.length - 1].split('-').map(Number);
    while (y0 < y1 || (y0 === y1 && m0 <= m1)) {
      const k = y0 + '-' + String(m0).padStart(2, '0');
      serie.push(porMes[k] || { mes: k, n: 0, usd: 0, crc: 0 });
      m0++; if (m0 > 12) { m0 = 1; y0++; }
    }
    const total = sum(txs, t => t.monto_usd), con = serie.filter(x => x.n > 0);
    const prom = con.length ? total / con.length : 0;
    const avg = a => a.length ? sum(a, x => x.usd) / a.length : null;
    const u3 = con.slice(-3), p3 = con.slice(-6, -3);
    const tend = (u3.length && p3.length) ? provDelta(avg(u3), avg(p3)) : null;
    const max = con.slice().sort((a, b) => b.usd - a.usd)[0];
    return { serie, porMes, total, prom, ultimo: txs[txs.length - 1], max, tend, mesesConCobro: con.length, mesesSinCobro: serie.length - con.length };
  }

  // ───────────── CSV ─────────────
  function normalizarCabecera(hh) {
    const m = String(hh).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const mapa = { fecha: 'fecha', persona: 'persona', descripcion: 'descripcion', concepto: 'descripcion', categoria: 'categoria',
      moneda: 'moneda', monto: 'monto', importe: 'monto', amount: 'monto', proyecto: 'proyecto', tipo: 'tipo', tasa: 'tasa' };
    return mapa[m] || m;
  }
  // AAAA-MM-DD, DD/MM/AAAA o MM/DD/AAAA → AAAA-MM-DD (null si es inválida). Ambigua → DD/MM (Costa Rica).
  function parsearFecha(s) {
    const t = String(s || '').trim(); if (!t) return null;
    const iso = t.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})$/), dmy = t.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{2,4})$/);
    let y, mo, d;
    if (iso) { y = +iso[1]; mo = +iso[2]; d = +iso[3]; }
    else if (dmy) {
      const a = +dmy[1], b = +dmy[2]; y = +dmy[3]; if (y < 100) y += 2000;
      if (a > 12 && b <= 12) { d = a; mo = b; } else if (b > 12 && a <= 12) { mo = a; d = b; } else { d = a; mo = b; }
    } else return null;
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return String(y).padStart(4, '0') + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }
  function parsearCsv(texto) {
    const comas = (texto.match(/,/g) || []).length, ptos = (texto.match(/;/g) || []).length, delim = ptos > comas ? ';' : ',';
    const filas = []; let fila = [], campo = '', q = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (q) { if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else q = false; } else campo += c; }
      else if (c === '"') q = true;
      else if (c === delim) { fila.push(campo.trim()); campo = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && texto[i + 1] === '\n') i++;
        fila.push(campo.trim()); if (fila.some(x => x !== '')) filas.push(fila); fila = []; campo = '';
      } else campo += c;
    }
    fila.push(campo.trim()); if (fila.some(x => x !== '')) filas.push(fila);
    return filas;
  }
  const mapearCsv = filas => filas.length ? { columnas: filas[0].map(normalizarCabecera), filas: filas.slice(1) } : { columnas: [], filas: [] };
  function leerFila(cols, fila) {
    const rec = {}; fila.forEach((v, i) => { if (cols[i]) rec[cols[i]] = v; });
    const errores = [];
    if (fila.slice(cols.length).some(x => String(x).trim() !== '')) errores.push('columnas de más (¿coma o separador en el monto?)');
    return { rec, errores };
  }
  const MONEDAS = ['CRC', 'USD', 'EUR'];
  function filaAGasto(cols, fila, ctx) {
    const { rec, errores } = leerFila(cols, fila);
    const persona = matchPersona(rec.persona, ctx.personas), descripcion = (rec.descripcion || '').trim();
    const escrita = (rec.categoria || '').trim(), categoria = (ctx.aj.alias_categorias || {})[escrita] || escrita || ctx.aj.otros_nombre || 'Otros';
    const monto = parseFloat(String(rec.monto || '').replace(/[^0-9.\-]/g, '')), moneda = (rec.moneda || 'USD').toUpperCase();
    const tasa = parseFloat(rec.tasa) || 0, fechaRaw = (rec.fecha || '').trim(), fecha = parsearFecha(fechaRaw);
    if (!persona) errores.push('sin persona');
    if (!descripcion) errores.push('sin descripción');
    if (!(monto > 0)) errores.push('monto inválido');
    if (!fecha) errores.push('fecha inválida (AAAA-MM-DD o DD/MM/AAAA)');
    if (!MONEDAS.includes(moneda)) errores.push('moneda inválida');
    return { errores, datos: { fecha: fecha || fechaRaw, mes: fecha ? fecha.slice(0, 7) : null, persona, descripcion, categoria, moneda, monto,
      monto_usd: monto > 0 ? convertirAUsd(monto, moneda, tasa, ctx.aj) : 0, manual: true, lugar: null, tarjeta: null, referencia: null } };
  }
  function filaAIngreso(cols, fila, ctx) {
    const { rec, errores } = leerFila(cols, fila);
    const persona = matchPersona(rec.persona, ctx.personas), proyecto = (rec.proyecto || '').trim();
    const monto = parseFloat(String(rec.monto || '').replace(/[^0-9.\-]/g, '')), moneda = (rec.moneda || 'USD').toUpperCase(), tasa = parseFloat(rec.tasa) || 0;
    let tipo = String(rec.tipo || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    tipo = (tipo === 'recurrente' || tipo === 'mensual') ? 'recurrente' : 'esporadico';
    const fecha = parsearFecha((rec.fecha || '').trim());
    if (!persona) errores.push('sin persona');
    if (!proyecto) errores.push('sin proyecto');
    if (!(monto > 0)) errores.push('monto inválido');
    if (!MONEDAS.includes(moneda)) errores.push('moneda inválida');
    const datos = { persona, proyecto, moneda, monto, monto_usd: monto > 0 ? convertirAUsd(monto, moneda, tasa, ctx.aj) : 0, tipo };
    if (tipo === 'esporadico') { if (!fecha) errores.push('esporádico requiere fecha válida'); else { datos.fecha = fecha; datos.mes = fecha.slice(0, 7); } }
    return { errores, datos };
  }
  function matchPersona(p, lista) {
    const s = String(p || '').trim();
    return (lista || []).find(x => x.toLowerCase() === s.toLowerCase()) || s;
  }
  const PLANTILLAS_CSV = {
    gastos: 'fecha,persona,descripcion,categoria,moneda,monto\n15/11/2026,Andrea,Mantenimiento casa,Hogar,USD,300\n23/11/2026,Luis,Mensualidad colegio,Educación,CRC,195000',
    ingresos: 'persona,proyecto,monto,moneda,tipo,fecha\nLuis,Salario,1150000,CRC,mensual,\nAndrea,Venta de pasteles,385000,CRC,esporadico,30/10/2026'
  };

  // ───────────── Identificadores (mismos que Finanzas_NZ: subir dos veces no duplica) ─────────────
  async function sha256hex(s) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
  }
  const claveTx = (t, idx) => [t.tarjeta, t.referencia, t.fecha, t.descripcion, t.moneda, t.monto, idx].join('|');
  const txId = (t, idx) => sha256hex(claveTx(t, idx));

  return { esc, sum, redondear, nombreMes, normDesc, DEFAULT_AJUSTES, ajustesCompletos, estadoVacio, convertirAUsd, formateador, nativo,
    corteIngresos, dentroDelCorte, ingresoPersonaMes, ingresoTotalMes, SEMANAS_MES, ahorroMensualUsd, ahorroPersonaMes,
    txVivas, listaPersonas, listaCategorias, crearCategoria, fusionarCategoria, mesesConGasto, agregar, construirAprendidas, presupuestoDe, resumenMes, serieMeses,
    matrizCategoriaMes, tendencia, limpiarComercio, provTokens, provCompacto, provCoincide, provComercio, provDelta,
    proveedoresFrecuentes, proveedorFiltrar, proveedorResumen, normalizarCabecera, parsearFecha, parsearCsv, mapearCsv,
    filaAGasto, filaAIngreso, PLANTILLAS_CSV, sha256hex, claveTx, txId };
}));
