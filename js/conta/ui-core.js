// ui-core.js — Contabilidad de Faminanzas: estado, carga de datos, pestañas y eventos.
// Cada pestaña vive en su archivo (ui-resumen.js, ui-movimientos.js…) y se registra con FMConta.registrar().
// Este archivo no conoce Firebase: usa ContaRepo (repo.js). La página aloja la vista con FMConta.view().
(function (root) {
  const Core = root.ContaCore, Ch = root.ContaCharts, esc = Core.esc;
  const Access = root.FaminanzasAccess;

  const C = {
    tab: 'resumen', mes: null, D: null, repo: null, user: null,
    estado: 'inactivo',            // inactivo | cargando | listo | error
    error: null, filtros: { persona: '', categoria: '', texto: '', todos: false, limite: 150 }
  };
  const FMConta = { C, Core, Ch, tabs: [], actions: {}, changes: {}, inputs: {}, forms: {}, drops: {} };

  // ── Utilidades que comparten las pestañas ──
  FMConta.cur = () => (root.faminanzasCurrency ? root.faminanzasCurrency() : 'CRC');
  FMConta.F = () => Core.formateador(FMConta.cur(), C.D ? C.D.ajustes.tasa_usd_crc : Core.DEFAULT_AJUSTES.tasa_usd_crc);
  FMConta.puedeEscribir = () => Access ? Access.canWrite(C.user) : !!(C.user && (C.user.storedRole || C.user.role) === 'admin');
  FMConta.puedeAdministrar = () => Access ? Access.canWrite(C.user) : !!(C.user && (C.user.storedRole || C.user.role) === 'admin');
  FMConta.toast = m => { if (root.faminanzasToast) root.faminanzasToast(m); };
  FMConta.redraw = () => { if (root.faminanzasRender) root.faminanzasRender(); };
  FMConta.$ = (s, ctx) => (ctx || document).querySelector(s);
  FMConta.mesActual = () => {
    const ms = Core.mesesConGasto(C.D);
    if (!C.mes || (ms.length && !ms.includes(C.mes))) C.mes = ms[ms.length - 1] || new Date().toISOString().slice(0, 7);
    return C.mes;
  };
  FMConta.msg = (id, texto, tipo) => {
    const el = document.getElementById(id); if (!el) return;
    el.textContent = texto || ''; el.className = 'note ' + (tipo === 'ok' ? 'pos' : tipo === 'err' ? 'neg' : '');
  };
  FMConta.card = (titulo, cuerpo, extra) => '<section class="card' + (extra ? ' ' + extra : '') + '"><h2>' + titulo + '</h2>' + cuerpo + '</section>';
  FMConta.kpi = (l, v, s, tone) => '<div class="kpi ' + (tone || '') + '"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>';
  FMConta.bar = (p, tone) => '<div class="bar ' + (tone || '') + '" role="img" aria-label="' + Math.round(p * 100) + '%"><i style="width:' + Math.min(100, Math.max(0, p * 100)).toFixed(1) + '%"></i></div>';
  FMConta.selectMes = () => {
    const ms = Core.mesesConGasto(C.D).slice().reverse(), m = FMConta.mesActual();
    return '<label class="fld" style="max-width:190px">Mes<select data-cc="mes">' + (ms.length ? ms : [m]).map(x => '<option value="' + x + '"' + (x === m ? ' selected' : '') + '>' + Core.nombreMes(x) + '</option>').join('') + '</select></label>';
  };
  FMConta.vacio = () => '<div class="card"><h2>Todavía no hay movimientos</h2><p class="sub">' +
    (FMConta.puedeEscribir() ? 'Carga un estado de cuenta en PDF, un archivo CSV o registra un gasto en la pestaña <b>Cargar</b>.' : 'Un administrador de la familia debe cargar los primeros datos.') + '</p>' +
    (FMConta.puedeEscribir() ? '<div class="stack" style="margin-top:12px"><button class="btn primary" data-c="tab" data-v="cargar">Ir a Cargar</button></div>' : '') + '</div>';
  FMConta.registrar = t => { FMConta.tabs.push(t); };
  // Tras escribir: guarda el caché local y vuelve a dibujar.
  FMConta.persistir = async () => { try { await C.repo.persistir(C.D); } catch (e) { /* sin caché */ } };

  // ── Carga ──
  async function cargar(opts) {
    if (!C.repo) return;
    const repo = C.repo;
    C.estado = 'cargando'; C.error = null; FMConta.redraw();
    try {
      const data = await repo.load(opts);
      // Una respuesta de una sesión anterior no debe repoblar el estado actual.
      if (C.repo !== repo) return;
      C.D = data;
      C.estado = 'listo';
    } catch (e) {
      if (C.repo !== repo) return;
      console.error(e);
      C.estado = 'error';
      C.error = (e && e.code === 'permission-denied') ? 'Tu usuario no tiene permiso para leer los datos de esta familia.' : 'No se pudieron cargar los datos: ' + (e && e.message ? e.message : e);
    }
    FMConta.redraw();
  }
  FMConta.recargar = opts => cargar(opts);

  FMConta.reset = function (clearCache) {
    const hadUser = !!C.user;
    C.user = null; C.D = null; C.repo = null; C.estado = 'inactivo';
    C.error = null; C.mes = null; C.rev = null; C.csv = null;
    if (clearCache && hadUser) {
      try {
        const pending = root.ContaRepo.Cache.clearAll();
        if (pending && pending.catch) pending.catch(() => {});
      } catch (e) { /* sin caché */ }
    }
  };
  FMConta.init = function (user) {
    if (!user || (Access && !Access.canRead(user)) || !user.familyId || !root.firebase) {
      FMConta.reset(true);
      return;
    }
    if (C.repo && C.user && C.user.uid === user.uid && C.user.familyId === user.familyId) {
      const previousAccess = [C.user.storedRole || C.user.role, !!C.user.isDemo, C.user.active !== false].join('|');
      const nextAccess = [user.storedRole || user.role, !!user.isDemo, user.active !== false].join('|');
      C.user = user;
      if (previousAccess !== nextAccess) { C.rev = null; C.csv = null; C.planUI = null; }
      return;
    }
    FMConta.reset(false);
    C.user = user; C.D = null; C.mes = null;
    C.repo = root.ContaRepo.create({ firebase: root.firebase, fid: user.familyId, uid: user.uid, Core });
    cargar();
  };
  document.addEventListener('faminanzas-access-changed', e => FMConta.init(e.detail));
  // Se conserva el evento anterior para integraciones que lo emiten directamente.
  document.addEventListener('faminanzas-role-ready', e => FMConta.init(e.detail));
  if (root.faminanzasUser) FMConta.init(root.faminanzasUser);

  // ── Vista ──
  function tabsVisibles() {
    return FMConta.tabs.filter(t =>
      (!t.admin || FMConta.puedeAdministrar()) &&
      (!t.write || FMConta.puedeEscribir())
    );
  }
  FMConta.view = function () {
    if (C.estado === 'cargando' || C.estado === 'inactivo') return '<div class="card"><h2>Cargando la contabilidad…</h2><p class="sub">Leyendo los datos de tu familia.</p></div>';
    if (C.estado === 'error') return '<div class="card"><h2>No se pudo abrir la contabilidad</h2><p class="neg">' + esc(C.error) + '</p><div class="stack" style="margin-top:12px"><button class="btn primary" data-c="reintentar">Reintentar</button></div></div>';
    const tabs = tabsVisibles();
    if (!tabs.some(t => t.id === C.tab)) C.tab = tabs[0].id;
    const tab = tabs.find(t => t.id === C.tab);
    const nav = '<div class="seg cx-tabs" role="tablist" aria-label="Secciones de la contabilidad">' +
      tabs.map(t => '<button role="tab" data-c="tab" data-v="' + t.id + '" aria-pressed="' + (t.id === C.tab) + '">' + t.label + '</button>').join('') + '</div>';
    const modo = FMConta.puedeEscribir() ? '' : '<p class="note">Modo consulta: solo un administrador puede cargar o cambiar datos.</p>';
    let cuerpo;
    try { cuerpo = tab.render(C); } catch (e) { console.error(e); cuerpo = '<div class="card"><h2>Error al dibujar esta sección</h2><p class="neg">' + esc(e.message) + '</p></div>'; }
    return nav + modo + cuerpo;
  };

  // ── Eventos (delegación: un solo oyente por tipo, las pestañas registran sus acciones) ──
  FMConta.actions.tab = b => { C.tab = b.dataset.v; FMConta.redraw(); };
  FMConta.actions.reintentar = () => cargar();
  FMConta.changes.mes = t => { C.mes = t.value; FMConta.redraw(); };
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-c]'); if (!b) return;
    const fn = FMConta.actions[b.dataset.c]; if (fn) fn(b, e);
  });
  document.addEventListener('change', e => {
    const t = e.target, k = t.dataset && t.dataset.cc; if (!k) return;
    const fn = FMConta.changes[k]; if (fn) fn(t, e);
  });
  document.addEventListener('input', e => {
    const t = e.target, k = t.dataset && t.dataset.ci; if (!k) return;
    const fn = FMConta.inputs[k]; if (fn) fn(t, e);
  });
  document.addEventListener('submit', e => {
    const fn = FMConta.forms[e.target.id]; if (fn) { e.preventDefault(); fn(e.target, e); }
  });
  document.addEventListener('dragover', e => { if (e.target.closest && e.target.closest('[data-cdrop]')) e.preventDefault(); });
  document.addEventListener('drop', e => {
    const z = e.target.closest && e.target.closest('[data-cdrop]'); if (!z) return;
    e.preventDefault(); const fn = FMConta.drops[z.dataset.cdrop]; if (fn && e.dataTransfer.files.length) fn(e.dataTransfer.files[0]);
  });

  root.FMConta = FMConta;
})(typeof self !== 'undefined' ? self : this);
