// Interfaz del módulo de reuniones. Se monta en cualquier elemento y NO conoce Firebase ni la app que lo aloja.
//
//   const api = mountMeetings(elemento, {
//     store,                      // createStore(repo)  (js/meetings/repo.js)
//     projects: () => [{ id, title }],   // proyectos de la familia, para vincular
//     people:   () => ["Ana", …],        // nombres sugeridos como participantes
//     me:       () => "Daniel",          // quién escribe (se anota en la reunión)
//     canWrite: () => true,
//     toast:    (texto) => {}
//   });
//   api.open(id) · api.create({ projectIds }) · api.filter({ proj }) · api.refresh() · api.destroy()
//
// Usa solo clases con prefijo mt- y atributos data-mt-*, para no chocar con los estilos ni los ids de la app anfitriona.
import { render, renderSummaryView, toggleTask, todayISO, fmtChip, esc, isoOk } from "./markdown.js";
import * as T from "./textops.js";
import * as M from "./model.js";

const AUTOSAVE_MS = 1500;
const getPref = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } };
const monthLabel = (m) => { const p = m.split("-"); return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString("es-CR", { month: "long", year: "numeric" }); };

const TOOLS = [
  ["h2", "Título", "Título"], ["h3", "Subtítulo", "Subtítulo"], ["b", "<b>N</b>", "Negrita (Ctrl+B)"], ["i", "<i>K</i>", "Cursiva (Ctrl+I)"],
  ["ul", "Lista", "Lista con viñetas"], ["ol", "1.", "Lista numerada"], ["task", "Pendientes", "Lista de pendientes con casillas"],
  ["quote", "Cita", "Cita"], ["link", "Enlace", "Enlace (Ctrl+K)"],
  ["resumen", "Resumen", "Recuadro de resumen: es lo que se ve en la lista"], ["toggle", "Desplegable", "Texto que se puede ocultar"],
  ["nota", "Nota", "Nota destacada"], ["hoy", "Fecha de hoy", "Insertar la fecha de hoy"]
];

export function mountMeetings(root, ctx) {
  const store = ctx.store;
  const toast = ctx.toast || (() => {});
  let view = "list", mode = "write";
  let cur = null, curId = null, base = 0, saved = "", createdAt = 0, createdBy = "";
  let saving = false, timer = 0, chain = Promise.resolve(), slash = null, slashIdx = 0, delArmed = false;
  const F = { q: "", proj: "", who: "" };
  let listMode = getPref("mt_list", "resumen") === "completo" ? "completo" : "resumen";
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => Array.from(root.querySelectorAll(s));
  const projects = () => ctx.projects() || [];
  const projName = (id) => { const p = projects().find((x) => String(x.id) === String(id)); return p ? p.title : String(id || ""); };
  const can = () => !!ctx.canWrite();
  const isDirty = () => !!cur && JSON.stringify(M.editable(cur)) !== saved;

  /* ================= Lista ================= */
  function optHTML(list, sel, all) {
    return '<option value="">' + esc(all) + "</option>" + list.map((o) => {
      const v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o;
      return '<option value="' + esc(v) + '"' + (String(sel) === String(v) ? " selected" : "") + ">" + esc(l) + "</option>";
    }).join("");
  }
  const projOpts = () => optHTML(projects().map((p) => [p.id, p.title]), F.proj, "Todos los proyectos");
  const whoOpts = () => optHTML(M.participantPool(store.list(), []), F.who, "Todos los participantes");

  function cardHTML(m) {
    const st = M.taskStats(m);
    const body = listMode === "completo"
      ? '<div class="mt-doc mt-clamp">' + (m.body.trim() ? render(m.body) : '<p class="mt-muted">Sin contenido.</p>') + "</div>"
      : (M.cardSummary(m) ? '<p class="mt-sum">' + esc(M.cardSummary(m)) + "</p>" : '<p class="mt-sum mt-muted">Sin contenido todavía.</p>');
    const projs = m.projectIds.map((id) => projName(id)).filter(Boolean)
      .map((n) => '<span class="mt-chip mt-proj">' + esc(n) + "</span>").join("");
    const who = m.participants.length ? '<span class="mt-who">' + esc(m.participants.join(", ")) + "</span>" : "";
    const tasks = st.total ? '<span class="mt-chip ' + (st.open ? "mt-warn" : "mt-ok") + '">' +
      (st.open ? st.open + (st.open === 1 ? " pendiente" : " pendientes") : "Todo hecho") + "</span>" : "";
    return '<article class="mt-card" data-mt-act="open" data-id="' + esc(m.id) + '"><header><time class="mt-datechip" datetime="' + esc(m.date) + '">' + esc(fmtChip(m.date)) +
      '</time></header><h3><button type="button" class="mt-open" data-mt-act="open" data-id="' + esc(m.id) + '">' + esc(M.titleOf(m)) + "</button></h3>" +
      body + '<footer class="mt-meta">' + projs + tasks + who + "</footer></article>";
  }
  function resultsHTML() {
    const all = store.list();
    if (!store.isLoaded() && !all.length) {
      return store.error() ? '<p class="mt-empty">No se pudieron cargar las reuniones' + (store.error().code === "permission-denied" ? ": tu cuenta no tiene permiso." : ".") + "</p>"
        : '<p class="mt-empty">Cargando reuniones…</p>';
    }
    const rows = M.sortMeetings(M.filterMeetings(all, F, projName));
    if (!rows.length) {
      return all.length ? '<p class="mt-empty"><strong>Sin resultados</strong>Prueba con otra búsqueda o quita los filtros.</p>'
        : '<p class="mt-empty"><strong>Aún no hay reuniones</strong>Anota lo que se habló, quién estuvo y a qué proyecto pertenece.' + (can() ? " Usa «+ Reunión»." : "") + "</p>";
    }
    return M.groupByMonth(rows).map((g) => '<section class="mt-month"><h2>' + esc(monthLabel(g.month)) + '</h2><div class="mt-grid">' + g.items.map(cardHTML).join("") + "</div></section>").join("");
  }
  function listHTML() {
    return '<div class="mt"><div class="mt-toolbar">' +
      '<input type="search" class="mt-q" data-mt-f="q" placeholder="Buscar en las reuniones" value="' + esc(F.q) + '" aria-label="Buscar reuniones">' +
      '<select data-mt-f="proj" aria-label="Filtrar por proyecto">' + projOpts() + "</select>" +
      '<select data-mt-f="who" aria-label="Filtrar por participante">' + whoOpts() + "</select>" +
      '<div class="mt-seg" role="group" aria-label="Qué mostrar de cada reunión">' +
      ["resumen", "completo"].map((v) => '<button type="button" data-mt-act="lm" data-v="' + v + '" aria-pressed="' + (listMode === v) + '">' + (v === "resumen" ? "Resumen" : "Completo") + "</button>").join("") + "</div>" +
      '<span class="mt-sp"></span>' + (can() ? '<button type="button" class="mt-btn mt-primary" data-mt-act="new">+ Reunión</button>' : "") +
      '</div><div class="mt-results">' + resultsHTML() + "</div></div>";
  }
  function refreshList() {
    const r = $(".mt-results");
    if (!r) return;
    r.innerHTML = resultsHTML();
    const p = $('[data-mt-f="proj"]'), w = $('[data-mt-f="who"]');
    if (p) p.innerHTML = projOpts();
    if (w) w.innerHTML = whoOpts();
  }

  /* ================= Detalle / editor ================= */
  function chipsHTML(ro) {
    const ps = projects();
    const linked = cur.projectIds.map((id) => {
      const p = ps.find((x) => String(x.id) === String(id));
      return '<span class="mt-chip mt-proj' + (p ? "" : " mt-gone") + '">' + esc(p ? p.title : String(id) + " · referencia") +
        (ro ? "" : '<button type="button" class="mt-x" data-mt-act="rm-proj" data-id="' + esc(id) + '" aria-label="Quitar proyecto">×</button>') + "</span>";
    }).join("");
    const free = ps.filter((p) => !cur.projectIds.some((id) => String(id) === String(p.id)));
    const add = !ro && free.length ? '<select class="mt-addproj" data-mt-d="addproj" aria-label="Vincular un proyecto"><option value="">+ Vincular proyecto</option>' +
      free.map((p) => '<option value="' + esc(p.id) + '">' + esc(p.title) + "</option>").join("") + "</select>" : "";
    const external = !ro ? '<input class="mt-person" data-mt-d="external-project" list="mt-project-references" placeholder="Proyecto externo: nombre o referencia y Enter" autocomplete="off" aria-label="Proyecto externo o referencia">' +
      '<datalist id="mt-project-references">' + ps.map((p) => '<option value="' + esc(p.id) + '">' + esc(p.title) + "</option>").join("") + "</datalist>" : "";
    const people = cur.participants.map((n) => '<span class="mt-chip mt-per">' + esc(n) +
      (ro ? "" : '<button type="button" class="mt-x" data-mt-act="rm-person" data-name="' + esc(n) + '" aria-label="Quitar a ' + esc(n) + '">×</button>') + "</span>").join("");
    const pool = M.participantPool(store.list(), ctx.people ? ctx.people() : []);
    const addp = ro ? "" : '<input class="mt-person" data-mt-d="person" list="mt-people" placeholder="Añadir participante y Enter" autocomplete="off" aria-label="Añadir participante">' +
      '<datalist id="mt-people">' + pool.map((n) => '<option value="' + esc(n) + '">').join("") + "</datalist>";
    return '<div class="mt-prop"><span class="mt-k">Fecha</span><div class="mt-v"><input type="date" data-mt-d="date" value="' + esc(cur.date) + '"' + (ro ? " disabled" : "") + ">" +
      (ro ? "" : '<button type="button" class="mt-mini" data-mt-act="date-today">Hoy</button>') + "</div></div>" +
      '<div class="mt-prop"><span class="mt-k">Proyectos</span><div class="mt-v">' + linked + add + external + (!linked && ro ? '<span class="mt-muted">Ninguno</span>' : "") + "</div></div>" +
      '<div class="mt-prop"><span class="mt-k">Participantes</span><div class="mt-v">' + people + addp + (!people && ro ? '<span class="mt-muted">Ninguno</span>' : "") + "</div></div>";
  }
  function paneHTML() {
    const ro = !can();
    if (mode === "write" && !ro) {
      const tpl = !cur.body.trim() && !curId
        ? '<div class="mt-templates"><span>Empezar con:</span>' + M.TEMPLATES.filter((t) => t.id !== "libre").map((t) =>
          '<button type="button" class="mt-mini" data-mt-act="tpl" data-id="' + t.id + '">' + esc(t.label) + "</button>").join("") + "</div>" : "";
      return tpl + '<div class="mt-editor"><div class="mt-tools" role="toolbar" aria-label="Formato">' + TOOLS.map((t) =>
        '<button type="button" class="mt-tool" data-mt-act="fmt" data-op="' + t[0] + '" title="' + esc(t[2]) + '" aria-label="' + esc(t[2]) + '">' + t[1] + "</button>").join("") +
        '</div><div class="mt-wrap"><textarea class="mt-ta" spellcheck="true" data-mt-d="body" placeholder="Escribe aquí. Teclea / para insertar títulos, listas, pendientes, un resumen o la fecha de hoy.">' + esc(cur.body) +
        '</textarea><div class="mt-slash" role="listbox" hidden></div></div>' +
        '<p class="mt-hint">/ bloques · Ctrl+B negrita · Ctrl+I cursiva · Ctrl+K enlace · Tab sangría · Ctrl+S guardar · @2026-12-20 es una fecha</p></div>';
    }
    if (!cur.body.trim()) return '<p class="mt-empty">Esta nota está vacía.' + (ro ? "" : " Cambia a «Escribir» para empezar.") + "</p>";
    const o = { interactive: !ro };
    return '<div class="mt-doc">' + (mode === "summary" ? renderSummaryView(cur.body, o) : render(cur.body, o)) + "</div>";
  }
  function tabsHTML() {
    const tabs = can() ? [["write", "Escribir"], ["view", "Vista"], ["summary", "Resumen"]] : [["view", "Vista"], ["summary", "Resumen"]];
    return tabs.map((t) => '<button type="button" data-mt-act="tab" data-v="' + t[0] + '" aria-pressed="' + (mode === t[0]) + '">' + t[1] + "</button>").join("");
  }
  function detailHTML() {
    const ro = !can();
    return '<div class="mt mt-detail"><div class="mt-bar"><button type="button" class="mt-btn" data-mt-act="back">← Reuniones</button>' +
      '<span class="mt-state" role="status"></span><span class="mt-sp"></span>' +
      '<button type="button" class="mt-btn" data-mt-act="copy" title="Copiar la nota en Markdown">Copiar texto</button>' +
      (ro ? "" : (curId ? '<button type="button" class="mt-btn mt-danger" data-mt-act="del">Eliminar</button>' : "") + '<button type="button" class="mt-btn mt-primary" data-mt-act="save">Guardar</button>') + "</div>" +
      '<input class="mt-title" data-mt-d="title" maxlength="' + M.LIMITS.title + '" placeholder="Título de la reunión" aria-label="Título" value="' + esc(cur.title) + '"' + (ro ? " disabled" : "") + ">" +
      '<div class="mt-props">' + chipsHTML(ro) + '</div><div class="mt-tabs" role="group" aria-label="Cómo ver la nota">' + tabsHTML() + '</div><div class="mt-pane">' + paneHTML() + "</div></div>";
  }
  function paintProps(focus) {
    const el = $(".mt-props");
    if (!el) return;
    el.innerHTML = chipsHTML(!can());
    if (focus) { const f = $(focus); if (f) f.focus(); }
  }
  function paintPane() {
    const open = $$(".mt-doc details").map((d) => d.open);
    $(".mt-tabs").innerHTML = tabsHTML();
    $(".mt-pane").innerHTML = paneHTML();
    $$(".mt-doc details").forEach((d, i) => { d.open = !!open[i]; });
    const ta = $(".mt-ta");
    if (ta) fit(ta);
  }
  function fit(ta) { ta.style.height = "auto"; ta.style.height = Math.max(ta.scrollHeight + 2, 320) + "px"; }

  function updateState(conflict) {
    const el = $(".mt-state");
    if (!el) return;
    const live = curId ? store.get(curId) : null;
    const c = conflict || (live && live.updatedAt > base);
    let t, cls = "";
    if (!can()) t = "Solo lectura";
    else if (saving) t = "Guardando…";
    else if (c) { t = "Otra persona modificó esta reunión"; cls = "mt-s-warn"; }
    else if (isDirty()) { t = "Cambios sin guardar"; cls = "mt-s-dirty"; }
    else t = curId ? "Guardado" : "Nueva reunión";
    el.textContent = t;
    el.className = "mt-state " + cls;
  }

  /* ================= Guardado ================= */
  function touch() {
    delArmed = false;
    updateState();
    clearTimeout(timer);
    if (can()) timer = setTimeout(() => save(false), AUTOSAVE_MS);
  }
  function save(manual) {
    clearTimeout(timer);
    const p = chain.then(() => doSave(manual));
    chain = p.catch(() => {});
    return p;
  }
  async function doSave(manual) {
    if (!cur || !can()) return false;
    const snap = JSON.stringify(M.editable(cur));
    if (snap === saved && (curId || !manual)) { updateState(); return true; }
    if (!curId && !manual && !cur.title.trim() && !cur.body.trim()) return true;
    const err = M.validate(M.normalize(cur));
    if (err) { toast(err); return false; }
    const live = curId ? store.get(curId) : null;
    if (live && live.updatedAt > base) {
      if (!manual) { updateState(true); return false; }
      if (!confirm("Otra persona modificó esta reunión mientras la editabas. Si guardas, se reemplazan sus cambios. ¿Guardar de todos modos?")) return false;
    }
    saving = true; updateState();
    const now = Date.now(), me = ctx.me ? ctx.me() : "";
    const body = {
      title: cur.title.trim(), date: cur.date, projectIds: cur.projectIds.slice(), participants: cur.participants.slice(),
      body: cur.body.replace(/\r\n?/g, "\n"), schemaVersion: M.SCHEMA_VERSION,
      createdAt: createdAt || now, createdBy: createdBy || me, updatedAt: now, updatedBy: me
    };
    try {
      const id = await store.save(curId, body);
      curId = id; base = now; saved = snap; createdAt = body.createdAt; createdBy = body.createdBy;
    } catch (x) {
      saving = false; updateState();
      toast("No se pudo guardar la reunión" + (x && x.code === "permission-denied" ? ": tu cuenta no tiene permiso" : ""));
      return false;
    }
    saving = false; updateState();
    if (manual) toast("Reunión guardada");
    const del = $('[data-mt-act="del"]');
    if (!del && view === "detail" && can()) { const bar = $(".mt-bar"), sv = $('[data-mt-act="save"]'); if (bar && sv) { const b = document.createElement("button"); b.type = "button"; b.className = "mt-btn mt-danger"; b.dataset.mtAct = "del"; b.textContent = "Eliminar"; bar.insertBefore(b, sv); } }
    return true;
  }

  /* ================= Navegación ================= */
  function showList() { view = "list"; cur = null; curId = null; clearTimeout(timer); root.innerHTML = listHTML(); }
  function showDetail() { view = "detail"; root.innerHTML = detailHTML(); updateState(); const ta = $(".mt-ta"); if (ta) fit(ta); window.scrollTo(0, 0); }
  function open(id) {
    const m = store.get(id);
    if (!m) { toast("Esa reunión ya no existe"); return; }
    cur = M.normalize(JSON.parse(JSON.stringify(m)));
    curId = id; base = m.updatedAt || 0; createdAt = m.createdAt || 0; createdBy = m.createdBy || "";
    saved = JSON.stringify(M.editable(cur));
    mode = can() && !cur.body.trim() ? "write" : "view";
    showDetail();
  }
  function create(preset) {
    if (!can()) { toast("Tu acceso es de solo lectura. Pide permiso de colaborador."); return; }
    const me = ctx.me ? ctx.me() : "";
    cur = M.newDraft({ date: todayISO(), projectIds: (preset && preset.projectIds) || [], participants: me ? [me] : [] });
    curId = null; base = 0; createdAt = 0; createdBy = "";
    saved = JSON.stringify(M.editable(cur));
    mode = "write";
    showDetail();
    const t = $(".mt-title");
    if (t) t.focus();
  }
  async function back() {
    if (isDirty() && can()) {
      const ok = await save(true);
      if (!ok && !confirm("No se pudo guardar. ¿Salir sin guardar los cambios?")) return;
    }
    showList();
  }
  function adoptRemote(live) {
    cur = M.normalize(JSON.parse(JSON.stringify(live)));
    base = live.updatedAt || 0; saved = JSON.stringify(M.editable(cur));
    const keepTitle = $(".mt-title");
    if (keepTitle) keepTitle.value = cur.title;
    paintProps(); paintPane(); updateState();
  }

  /* ================= Edición de texto ================= */
  function applyEdit(ta, ed) {
    const before = ta.value, want = T.applyEdit(before, ed);
    ta.focus();
    ta.setSelectionRange(ed.from, ed.to);
    let ok = false;
    try { ok = document.execCommand("insertText", false, ed.insert); } catch (x) { /* sin execCommand */ }
    if (!ok || ta.value !== want) ta.value = want;
    ta.setSelectionRange(ed.selStart, ed.selEnd);
    onBody(ta);
  }
  function onBody(ta) { cur.body = ta.value; fit(ta); touch(); updateSlash(ta); }
  function runOp(op) {
    const ta = $(".mt-ta");
    if (!ta) return;
    const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd, today = todayISO();
    let ed = null;
    if (["h2", "h3", "ul", "ol", "task", "quote"].includes(op)) ed = T.setLinePrefix(v, s, e, op);
    else if (op === "b") ed = T.wrapEdit(v, s, e, "**", "**");
    else if (op === "i") ed = T.wrapEdit(v, s, e, "_", "_");
    else if (op === "link") ed = T.linkEdit(v, s, e);
    else {
      const c = T.slashCommands(today).find((x) => x.id === op);
      if (c) ed = c.block ? T.blockEdit(v, s, e, c.snippet) : T.inlineEdit(v, s, e, c.snippet);
    }
    if (ed) applyEdit(ta, ed);
  }

  /* ---- Menú "/" ---- */
  function caretXY(ta, pos) {
    const d = document.createElement("div"), cs = getComputedStyle(ta);
    ["boxSizing", "width", "fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "tabSize"]
      .forEach((p) => { d.style[p] = cs[p]; });
    d.style.cssText += ";position:absolute;visibility:hidden;top:0;left:0;white-space:pre-wrap;overflow-wrap:break-word;border-style:solid;border-color:transparent";
    d.textContent = ta.value.slice(0, pos);
    const s = document.createElement("span"); s.textContent = "\u200b"; d.appendChild(s);
    ta.parentNode.appendChild(d);
    const r = { x: s.offsetLeft, y: s.offsetTop, h: parseFloat(cs.lineHeight) || 22 };
    d.remove();
    return r;
  }
  function hideSlash() { slash = null; const m = $(".mt-slash"); if (m) m.hidden = true; }
  function updateSlash(ta) {
    const menu = $(".mt-slash");
    if (!menu || !ta || ta.selectionStart !== ta.selectionEnd) { hideSlash(); return; }
    const f = T.findSlash(ta.value, ta.selectionStart);
    if (!f) { hideSlash(); return; }
    const items = T.filterCommands(T.slashCommands(todayISO()), f.query);
    if (!items.length) { hideSlash(); return; }
    if (!slash || slash.query !== f.query) slashIdx = 0;
    slash = { start: f.start, query: f.query, items };
    menu.innerHTML = items.map((c, i) => '<button type="button" class="mt-sl-item" role="option" data-mt-act="slash" data-i="' + i + '" aria-selected="' + (i === slashIdx) + '"><b>' + esc(c.label) + "</b><span>" + esc(c.hint) + "</span></button>").join("");
    menu.hidden = false;
    const xy = caretXY(ta, f.start), w = ta.parentNode.clientWidth, mw = Math.min(320, w);
    menu.style.left = Math.max(0, Math.min(xy.x, w - mw)) + "px";
    menu.style.top = (xy.y - ta.scrollTop + xy.h + 4) + "px";
    menu.style.width = mw + "px";
    const sel = menu.querySelector('[aria-selected="true"]');
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: "nearest" });
  }
  function pickSlash(i) {
    const ta = $(".mt-ta");
    if (!slash || !ta) return;
    const c = slash.items[i];
    if (!c) return;
    const v = ta.value, s = ta.selectionStart;
    const ed = c.block ? T.blockEdit(v, slash.start, s, c.snippet) : T.inlineEdit(v, slash.start, s, c.snippet);
    hideSlash();
    applyEdit(ta, ed);
  }

  /* ---- Participantes y proyectos ---- */
  function addProjectReference(str) {
    const value = String(str || "").trim();
    if (!value) return;
    if (cur.projectIds.some((id) => id.toLowerCase() === value.toLowerCase())) return;
    if (cur.projectIds.length >= 30) { toast("Hay demasiados proyectos vinculados"); return; }
    cur.projectIds.push(value);
    paintProps();
    touch();
  }

  function addPeople(str) {
    const names = String(str || "").split(",").map((x) => x.trim()).filter(Boolean);
    let n = 0;
    names.forEach((x) => {
      if (cur.participants.length >= M.LIMITS.participants) return;
      if (!cur.participants.some((p) => p.toLowerCase() === x.toLowerCase())) { cur.participants.push(x); n++; }
    });
    if (n) { paintProps(".mt-person"); touch(); }
  }

  /* ================= Eventos ================= */
  root.addEventListener("mousedown", (ev) => { if (ev.target.closest(".mt-slash")) ev.preventDefault(); });
  root.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-mt-act]");
    if (!b || !root.contains(b)) return;
    if (b.tagName === "ARTICLE" && ev.target.closest("a,summary,input,details,.mt-open")) { if (!ev.target.closest(".mt-open")) return; }
    const a = b.dataset.mtAct, d = b.dataset;
    if (a === "open") open(d.id);
    else if (a === "new") create();
    else if (a === "back") back();
    else if (a === "lm") { listMode = d.v === "completo" ? "completo" : "resumen"; setPref("mt_list", listMode); $$("[data-mt-act=lm]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === listMode))); refreshList(); }
    else if (a === "tab") { mode = d.v; hideSlash(); paintPane(); const ta = $(".mt-ta"); if (ta) ta.focus(); }
    else if (a === "save") { await save(true); }
    else if (a === "copy") { try { await navigator.clipboard.writeText(cur.body); toast("Texto copiado (Markdown)"); } catch (x) { toast("No se pudo copiar"); } }
    else if (a === "del") {
      if (!delArmed) { delArmed = true; b.classList.add("mt-armed"); b.textContent = "¿Seguro? Eliminar"; return; }
      try { clearTimeout(timer); await store.remove(curId); toast("Reunión eliminada"); showList(); } catch (x) { toast("No se pudo eliminar"); }
    }
    else if (a === "date-today") { cur.date = todayISO(); const i = $('[data-mt-d="date"]'); if (i) i.value = cur.date; touch(); }
    else if (a === "rm-proj") { cur.projectIds = cur.projectIds.filter((x) => x !== d.id); paintProps(); touch(); }
    else if (a === "rm-person") { cur.participants = cur.participants.filter((x) => x !== d.name); paintProps(); touch(); }
    else if (a === "tpl") {
      const t = M.TEMPLATES.find((x) => x.id === d.id);
      if (!t) return;
      cur.body = M.templateBody(t.id, todayISO());
      if (!cur.title.trim()) { cur.title = t.title; const ti = $(".mt-title"); if (ti) ti.value = t.title; }
      paintPane();
      const ta = $(".mt-ta");
      if (ta) { const k = cur.body.indexOf(":::resumen\n"); const p = k >= 0 ? k + 11 : cur.body.length; ta.focus(); ta.setSelectionRange(p, p); }
      touch();
    }
    else if (a === "fmt") runOp(d.op);
    else if (a === "slash") pickSlash(+d.i);
  });
  root.addEventListener("input", (ev) => {
    const t = ev.target, k = t.dataset && t.dataset.mtF;
    if (k) { F[k] = t.value; refreshList(); return; }
    if (!cur) return;
    if (t.classList.contains("mt-ta")) onBody(t);
    else if (t.dataset.mtD === "title") { cur.title = t.value; touch(); }
  });
  root.addEventListener("change", (ev) => {
    const t = ev.target, k = t.dataset && t.dataset.mtF;
    if (k) { F[k] = t.value; refreshList(); return; }
    if (!cur) return;
    if (t.dataset.mtLine !== undefined && t.closest(".mt-doc")) {
      if (!can()) { t.checked = !t.checked; return; }
      const open = $$(".mt-doc details").map((x) => x.open);
      cur.body = toggleTask(cur.body, +t.dataset.mtLine);
      paintPane();
      $$(".mt-doc details").forEach((x, i) => { x.open = !!open[i]; });
      touch();
    } else if (t.dataset.mtD === "date") { if (isoOk(t.value)) { cur.date = t.value; touch(); } else t.value = cur.date; }
    else if (t.dataset.mtD === "addproj") { addProjectReference(t.value); t.value = ""; }
    else if (t.dataset.mtD === "external-project") { addProjectReference(t.value); t.value = ""; }
    else if (t.dataset.mtD === "person") { addPeople(t.value); t.value = ""; }
  });
  root.addEventListener("keydown", (ev) => {
    const t = ev.target;
    if (ev.isComposing) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s" && cur) { ev.preventDefault(); save(true); return; }
    if (t.dataset && t.dataset.mtD === "external-project" && (ev.key === "Enter" || ev.key === ",")) { ev.preventDefault(); addProjectReference(t.value); t.value = ""; return; }
    if (t.dataset && t.dataset.mtD === "person" && (ev.key === "Enter" || ev.key === ",")) { ev.preventDefault(); addPeople(t.value); t.value = ""; return; }
    if (!t.classList || !t.classList.contains("mt-ta")) return;
    const v = t.value, s = t.selectionStart, e = t.selectionEnd, mod = ev.ctrlKey || ev.metaKey;
    if (slash) {
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); slashIdx = (slashIdx + (ev.key === "ArrowDown" ? 1 : slash.items.length - 1)) % slash.items.length; updateSlash(t); return; }
      if (ev.key === "Enter" || ev.key === "Tab") { ev.preventDefault(); pickSlash(slashIdx); return; }
      if (ev.key === "Escape") { ev.preventDefault(); hideSlash(); return; }
    }
    if (mod && !ev.altKey && ["b", "i", "k"].includes(ev.key.toLowerCase())) { ev.preventDefault(); runOp({ b: "b", i: "i", k: "link" }[ev.key.toLowerCase()]); return; }
    if (ev.key === "Enter" && !ev.shiftKey && !mod && !ev.altKey && s === e) {
      const ed = T.enterEdit(v, s);
      if (ed) { ev.preventDefault(); applyEdit(t, ed); }
      return;
    }
    if (ev.key === "Tab" && !mod && !ev.altKey) {
      const ed = T.indentEdit(v, s, e, ev.shiftKey ? -1 : 1);
      if (ed) { ev.preventDefault(); applyEdit(t, ed); }
    }
  });
  root.addEventListener("keyup", (ev) => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(ev.key) && ev.target.classList && ev.target.classList.contains("mt-ta")) updateSlash(ev.target); });
  root.addEventListener("click", (ev) => { if (ev.target.classList && ev.target.classList.contains("mt-ta")) updateSlash(ev.target); });
  root.addEventListener("focusout", (ev) => { if (ev.target.classList && ev.target.classList.contains("mt-ta")) setTimeout(hideSlash, 120); });

  const unsub = store.subscribe(() => {
    if (view === "list") { refreshList(); return; }
    const live = curId ? store.get(curId) : null;
    if (live && live.updatedAt > base && !isDirty() && !saving) adoptRemote(live);
    else updateState();
  });
  const onUnload = (ev) => { if (view === "detail" && isDirty() && can()) { ev.preventDefault(); ev.returnValue = ""; } };
  const onHide = () => { if (document.visibilityState === "hidden" && view === "detail" && isDirty() && can()) save(false); };
  window.addEventListener("beforeunload", onUnload);
  document.addEventListener("visibilitychange", onHide);

  showList();

  return {
    open, create,
    filter(p) { Object.assign(F, p || {}); if (view !== "list") showList(); else root.innerHTML = listHTML(); },
    refresh() { if (view === "list") refreshList(); },
    home() { return view === "detail" ? back() : undefined; },
    isDirty,
    destroy() {
      if (view === "detail" && isDirty() && can()) save(false);
      clearTimeout(timer); unsub();
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("visibilitychange", onHide);
    }
  };
}
