// Markdown mínimo y seguro para notas de reuniones. Sin dependencias ni acceso a Firebase.
//
// Todo el texto se escapa ANTES de dar formato, así que una nota nunca puede inyectar HTML.
// Sintaxis soportada:
//   # / ## / ###            títulos
//   - * +  /  1.            listas (con sangría para subniveles)
//   - [ ] / - [x]           tareas con casilla
//   > cita                  cita
//   ---                     separador
//   ``` código ```          bloque de código
//   :::resumen ... :::      recuadro de resumen (aparece en la lista de reuniones)
//   :::toggle Título ... ::: bloque desplegable (cerrado por defecto)
//   :::nota ... :::         nota destacada
//   **negrita** _cursiva_ ~~tachado~~ ==resaltado== `código` [texto](https://...)
//   @2026-12-18             fecha: se muestra como «vie 18 dic 2026»

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ESC[c]);

/* ---------- Fechas (siempre en hora local, formato AAAA-MM-DD) ---------- */
const pad = (n) => String(n).padStart(2, "0");

export function parseISO(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? dt : null;
}
export const isoOk = (s) => parseISO(s) !== null;
export const toISO = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
export const todayISO = (now) => toISO(now || new Date());
export function fmtShort(iso) {
  const d = parseISO(iso);
  return d ? d.toLocaleDateString("es-CR", { day: "numeric", month: "short", year: "numeric" }) : String(iso || "");
}
export function fmtLong(iso) {
  const d = parseISO(iso);
  return d ? d.toLocaleDateString("es-CR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : String(iso || "");
}
export function fmtChip(iso) {
  const d = parseISO(iso);
  return d ? d.toLocaleDateString("es-CR", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).replace(/\./g, "") : String(iso || "");
}

/* ---------- Inline ---------- */
function fmtInline(t) {
  const hold = [];
  const keep = (html) => "\u0000" + (hold.push(html) - 1) + "\u0000";
  t = t.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, (m, a, u) =>
    keep('<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + fmtInline(a) + "</a>"));
  t = t.replace(/@(\d{4}-\d{2}-\d{2})(?!\d)/g, (m, iso) =>
    parseISO(iso) ? keep('<time class="mt-datechip" datetime="' + iso + '">' + esc(fmtChip(iso)) + "</time>") : m);
  t = t
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/~~([^~\n]+)~~/g, "<s>$1</s>")
    .replace(/==([^=\n]+)==/g, "<mark>$1</mark>")
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/(^|[^\w])_([^_\n]+)_(?!\w)/g, "$1<em>$2</em>");
  return t.replace(/\u0000(\d+)\u0000/g, (m, i) => hold[+i]);
}
export function inline(raw) {
  return String(raw == null ? "" : raw)
    .split(/(`[^`\n]+`)/)
    .map((p, i) => (i % 2 ? "<code>" + esc(p.slice(1, -1)) + "</code>" : fmtInline(esc(p))))
    .join("");
}

/* ---------- Bloques ---------- */
const RE = {
  fence: /^```/,
  fenceEnd: /^```\s*$/,
  container: /^:::(resumen|toggle|detalle|nota)\b[ \t]*(.*)$/i,
  close: /^:::\s*$/,
  h: /^(#{1,3})\s+(.*)$/,
  hr: /^\s*([-*_])(?:\s*\1){2,}\s*$/,
  quote: /^>\s?(.*)$/,
  li: /^(\s*)([-*+]|\d+[.)])\s+(?:\[([ xX])\]\s*)?(.*)$/
};
const isBlockStart = (l) =>
  RE.fence.test(l) || RE.container.test(l) || RE.close.test(l) || RE.h.test(l) || RE.hr.test(l) || RE.quote.test(l) || RE.li.test(l);

function codeMask(L) {
  const mask = new Array(L.length).fill(false);
  let on = false;
  L.forEach((l, i) => {
    if (RE.fence.test(l)) { mask[i] = true; on = !on; } else mask[i] = on;
  });
  return mask;
}

function renderList(items, o) {
  let html = "";
  const stack = [];
  for (const it of items) {
    while (stack.length && stack[stack.length - 1].level > it.level) html += "</li></" + stack.pop().tag + ">";
    const top = stack[stack.length - 1];
    if (top && top.level === it.level) {
      if (top.tag === it.tag) html += "</li>";
      else { html += "</li></" + stack.pop().tag + "><" + it.tag + ">"; stack.push({ level: it.level, tag: it.tag }); }
    } else { html += "<" + it.tag + ">"; stack.push({ level: it.level, tag: it.tag }); }
    if (it.task === null) html += "<li>" + inline(it.text);
    else {
      html += '<li class="mt-task' + (it.task ? " is-done" : "") + '"><input type="checkbox"' +
        (o.interactive ? ' data-mt-line="' + it.line + '"' : " disabled") + (it.task ? " checked" : "") +
        ' aria-label="Marcar como hecho"><span>' + inline(it.text) + "</span>";
    }
  }
  while (stack.length) html += "</li></" + stack.pop().tag + ">";
  return html;
}

function container(kind, title, inner, o) {
  if (kind === "resumen") return '<aside class="mt-summary"><div class="mt-label">Resumen</div>' + inner + "</aside>";
  if (kind === "nota") return '<aside class="mt-note">' + inner + "</aside>";
  return '<details class="mt-toggle"' + (o.openToggles ? " open" : "") + "><summary>" + (title ? inline(title) : "Detalles") + "</summary>" + inner + "</details>";
}

function blocks(L, from, to, o) {
  let out = "";
  let i = from;
  while (i < to) {
    const ln = L[i];
    if (!ln.trim()) { i++; continue; }
    let m;
    if (RE.fence.test(ln)) {
      let j = i + 1;
      const buf = [];
      while (j < to && !RE.fenceEnd.test(L[j])) { buf.push(L[j]); j++; }
      out += "<pre><code>" + esc(buf.join("\n")) + "</code></pre>";
      i = j + 1;
      continue;
    }
    if ((m = RE.container.exec(ln))) {
      let j = i + 1;
      while (j < to && !RE.close.test(L[j])) j++;
      out += container(m[1].toLowerCase(), m[2].trim(), blocks(L, i + 1, j, o), o);
      i = j + 1;
      continue;
    }
    if (RE.close.test(ln)) { i++; continue; }
    if ((m = RE.h.exec(ln))) {
      const n = m[1].length;
      out += "<h" + (n + 1) + ' class="mt-h">' + inline(m[2].trim()) + "</h" + (n + 1) + ">";
      i++;
      continue;
    }
    if (RE.hr.test(ln)) { out += "<hr>"; i++; continue; }
    if (RE.quote.test(ln)) {
      const buf = [];
      while (i < to && (m = RE.quote.exec(L[i]))) { buf.push(inline(m[1])); i++; }
      out += "<blockquote>" + buf.join("<br>") + "</blockquote>";
      continue;
    }
    if (RE.li.test(ln)) {
      const items = [];
      while (i < to && !RE.hr.test(L[i]) && (m = RE.li.exec(L[i]))) {
        // Viñetas y casillas en blanco (las que deja una plantilla) no se dibujan; siguen en el texto.
        if (!m[4].trim()) { i++; continue; }
        items.push({
          level: Math.floor(m[1].replace(/\t/g, "  ").length / 2),
          tag: /^\d/.test(m[2]) ? "ol" : "ul",
          task: m[3] === undefined ? null : m[3].toLowerCase() === "x",
          text: m[4],
          line: i
        });
        i++;
      }
      out += renderList(items, o);
      continue;
    }
    const buf = [];
    while (i < to && L[i].trim() && (buf.length === 0 || !isBlockStart(L[i]))) { buf.push(inline(L[i].trim())); i++; }
    out += "<p>" + buf.join("<br>") + "</p>";
  }
  return out;
}

const lines = (md) => String(md || "").replace(/\r\n?/g, "\n").split("\n");

/** Convierte Markdown a HTML. Con { interactive: true } las casillas llevan data-mt-line (línea de origen). */
export function render(md, o) {
  const L = lines(md);
  return blocks(L, 0, L.length, { interactive: !!(o && o.interactive), openToggles: !!(o && o.openToggles) });
}

/* ---------- Extracción ---------- */
export function getTasks(md) {
  const L = lines(md), mask = codeMask(L), out = [];
  L.forEach((l, i) => {
    if (mask[i]) return;
    const m = RE.li.exec(l);
    // Una casilla en blanco (por ejemplo la que deja una plantilla) no es un pendiente todavía.
    if (m && m[3] !== undefined && m[4].trim()) out.push({ line: i, done: m[3].toLowerCase() === "x", text: m[4].trim() });
  });
  return out;
}

/** Cambia la casilla de la línea indicada. Devuelve el Markdown nuevo (o el mismo si esa línea no es una tarea). */
export function toggleTask(md, lineIndex) {
  const L = lines(md), mask = codeMask(L);
  if (!(lineIndex >= 0 && lineIndex < L.length) || mask[lineIndex]) return L.join("\n");
  const m = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\].*)$/.exec(L[lineIndex]);
  if (m) L[lineIndex] = m[1] + (m[2] === " " ? "x" : " ") + m[3];
  return L.join("\n");
}

export function outline(md) {
  const L = lines(md), mask = codeMask(L), out = [];
  L.forEach((l, i) => {
    if (mask[i]) return;
    const m = RE.h.exec(l);
    if (m) out.push({ level: m[1].length, text: m[2].trim(), line: i });
  });
  return out;
}

/** Texto (Markdown) dentro del primer bloque :::resumen, o "" si no hay. */
export function explicitSummary(md) {
  const L = lines(md), mask = codeMask(L);
  for (let i = 0; i < L.length; i++) {
    if (mask[i] || !/^:::resumen\b/i.test(L[i])) continue;
    const buf = [];
    for (let j = i + 1; j < L.length && !RE.close.test(L[j]); j++) buf.push(L[j]);
    const t = buf.join("\n").trim();
    if (t) return t;
  }
  return "";
}

function plainInline(s) {
  return String(s)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/@(\d{4}-\d{2}-\d{2})(?!\d)/g, (m, iso) => (parseISO(iso) ? fmtShort(iso) : m))
    .replace(/\*\*|~~|==|`/g, "")
    .replace(/(^|\s)[*_]([^*_\n]+)[*_](?=\s|$|[.,;:!?])/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}
function cut(s, max) {
  if (s.length <= max) return s;
  let c = s.slice(0, max);
  const sp = c.lastIndexOf(" ");
  if (sp > max * 0.6) c = c.slice(0, sp);
  return c.replace(/[\s,.;:]+$/, "") + "…";
}

/** Resumen de una línea o dos para las listas: el bloque :::resumen si existe; si no, el primer texto corrido. */
export function summaryText(md, max) {
  max = max || 180;
  const ex = explicitSummary(md);
  const src = ex ? lines(ex) : lines(md);
  const mask = codeMask(src), parts = [];
  let len = 0;
  for (let i = 0; i < src.length && len < max; i++) {
    const l = src[i];
    if (mask[i] || !l.trim() || RE.h.test(l) || RE.hr.test(l) || RE.container.test(l) || RE.close.test(l)) continue;
    const t = plainInline(l.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s*)?/, "").replace(/^>\s?/, ""));
    if (!t) continue;
    parts.push(t);
    len += t.length + 1;
  }
  return cut(parts.join(" · "), max);
}

/** Vista resumida: el resumen, los pendientes y los temas tratados. */
export function renderSummaryView(md, o) {
  const ex = explicitSummary(md);
  const tasks = getTasks(md), heads = outline(md);
  const open = tasks.filter((t) => !t.done);
  let html = '<aside class="mt-summary"><div class="mt-label">Resumen</div>' +
    (ex ? render(ex) : "<p>" + esc(summaryText(md, 420) || "Sin contenido todavía.") + "</p>") + "</aside>";
  if (tasks.length) {
    html += '<h3 class="mt-sub">Pendientes (' + open.length + " de " + tasks.length + ")</h3>";
    html += open.length
      ? '<ul class="mt-tasklist">' + open.map((t) =>
        '<li class="mt-task"><input type="checkbox"' + (o && o.interactive ? ' data-mt-line="' + t.line + '"' : " disabled") +
        ' aria-label="Marcar como hecho"><span>' + inline(t.text) + "</span></li>").join("") + "</ul>"
      : '<p class="note">Todo lo de esta reunión está hecho.</p>';
  }
  if (heads.length) {
    html += '<h3 class="mt-sub">Temas</h3><ul class="mt-outline">' + heads.map((h) =>
      '<li class="l' + h.level + '">' + inline(h.text) + "</li>").join("") + "</ul>";
  }
  return html;
}
