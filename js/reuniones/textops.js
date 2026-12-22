// Operaciones de texto del editor, puras (sin DOM) para poder probarlas.
// Cada operación devuelve una "edición": { from, to, insert, selStart, selEnd }
//   from/to: tramo del texto actual que se reemplaza; selStart/selEnd: selección en el texto NUEVO.
// Devuelve null cuando no aplica (así el navegador hace lo de siempre).

export const lineStart = (v, p) => (p <= 0 ? 0 : v.lastIndexOf("\n", p - 1) + 1);
export const lineEnd = (v, p) => { const i = v.indexOf("\n", p); return i < 0 ? v.length : i; };

export function applyEdit(v, ed) {
  return v.slice(0, ed.from) + ed.insert + v.slice(ed.to);
}

const LI_PREFIX = /^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s+)?/;
const Q_PREFIX = /^(\s*)(>\s?)/;

/* ---------- Enter: continuar listas y citas ---------- */
export function enterEdit(v, pos) {
  const ls = lineStart(v, pos), le = lineEnd(v, pos), line = v.slice(ls, le);
  let m = LI_PREFIX.exec(line), next;
  if (m) {
    if (pos < ls + m[0].length) return null;
    const indent = m[1], marker = m[2], task = !!m[4];
    if (!line.slice(m[0].length).trim() && pos >= le) {
      if (indent.length >= 2) {
        const up = indent.slice(2) + marker + m[3] + (task ? "[ ] " : "");
        return { from: ls, to: le, insert: up, selStart: ls + up.length, selEnd: ls + up.length };
      }
      return { from: ls, to: le, insert: "", selStart: ls, selEnd: ls };
    }
    const num = /^(\d+)([.)])$/.exec(marker);
    next = indent + (num ? +num[1] + 1 + num[2] : marker) + m[3] + (task ? "[ ] " : "");
  } else if ((m = Q_PREFIX.exec(line))) {
    if (pos < ls + m[0].length) return null;
    if (!line.slice(m[0].length).trim() && pos >= le) return { from: ls, to: le, insert: "", selStart: ls, selEnd: ls };
    next = m[1] + "> ";
  } else return null;
  const ins = "\n" + next;
  return { from: pos, to: pos, insert: ins, selStart: pos + ins.length, selEnd: pos + ins.length };
}

/* ---------- Tab / Shift+Tab: sangría de listas ---------- */
export function indentEdit(v, s, e, dir) {
  const ls = lineStart(v, s), le = lineEnd(v, e);
  const block = v.slice(ls, le).split("\n");
  if (!block.some((l) => LI_PREFIX.test(l))) return null;
  let total = 0, first = 0;
  const out = block.map((l, i) => {
    if (!LI_PREFIX.test(l)) return l;
    let n;
    if (dir > 0) n = "  " + l;
    else n = l.replace(/^(?: {1,2}|\t)/, "");
    const d = n.length - l.length;
    if (i === 0) first = d;
    total += d;
    return n;
  });
  const ins = out.join("\n");
  const ss = Math.max(ls, s + first);
  return { from: ls, to: le, insert: ins, selStart: ss, selEnd: Math.max(ss, e + total) };
}

/* ---------- Envolver la selección (negrita, cursiva, código…) ---------- */
export function wrapEdit(v, s, e, b, a, ph) {
  const sel = v.slice(s, e);
  if (sel && v.slice(s - b.length, s) === b && v.slice(e, e + a.length) === a) {
    return { from: s - b.length, to: e + a.length, insert: sel, selStart: s - b.length, selEnd: s - b.length + sel.length };
  }
  if (sel.length >= b.length + a.length && sel.startsWith(b) && sel.endsWith(a)) {
    const inner = sel.slice(b.length, sel.length - a.length);
    return { from: s, to: e, insert: inner, selStart: s, selEnd: s + inner.length };
  }
  const t = sel || ph || "texto";
  return { from: s, to: e, insert: b + t + a, selStart: s + b.length, selEnd: s + b.length + t.length };
}

export function linkEdit(v, s, e) {
  const sel = v.slice(s, e);
  if (/^https?:\/\//.test(sel)) {
    const ins = "[enlace](" + sel + ")";
    return { from: s, to: e, insert: ins, selStart: s + 1, selEnd: s + 7 };
  }
  const t = sel || "texto";
  const ins = "[" + t + "](https://)";
  const u = s + t.length + 3;
  return { from: s, to: e, insert: ins, selStart: u, selEnd: u + 8 };
}

/* ---------- Prefijo de línea: títulos, listas, tareas, citas ---------- */
const PREFIX = { h1: "# ", h2: "## ", h3: "### ", ul: "- ", task: "- [ ] ", quote: "> " };
const STRIP = /^(\s*)(#{1,3}\s+|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|>\s?)/;

function lineKind(line) {
  const m = STRIP.exec(line);
  if (!m) return { kind: "", indent: "", body: line };
  const p = m[2];
  let kind = "";
  if (p[0] === "#") kind = "h" + p.trim().length;
  else if (p[0] === ">") kind = "quote";
  else if (/\[[ xX]\]/.test(p)) kind = "task";
  else if (/^\d/.test(p)) kind = "ol";
  else kind = "ul";
  return { kind, indent: kind[0] === "h" || kind === "quote" ? "" : m[1], body: line.slice(m[0].length) };
}

export function setLinePrefix(v, s, e, kind) {
  const ls = lineStart(v, s), le = lineEnd(v, e);
  const L = v.slice(ls, le).split("\n");
  const info = L.map(lineKind);
  const target = L.filter((l) => l.trim());
  const allHave = target.length > 0 && info.every((k, i) => !L[i].trim() || k.kind === kind);
  let n = 0;
  const out = L.map((l, i) => {
    const k = info[i];
    if (!l.trim() && L.length > 1) return l;
    if (allHave) return (k.indent || "") + k.body;
    n++;
    const pre = kind === "ol" ? n + ". " : PREFIX[kind];
    return (k.kind === "ul" || k.kind === "ol" || k.kind === "task" ? k.indent : "") + pre + k.body;
  });
  const ins = out.join("\n");
  if (s === e) {
    const end = ls + ins.length;
    return { from: ls, to: le, insert: ins, selStart: end, selEnd: end };
  }
  return { from: ls, to: le, insert: ins, selStart: ls, selEnd: ls + ins.length };
}

/* ---------- Bloques y menú "/" ---------- */
/** Inserta un bloque (con "|" donde queda el cursor). Si el cursor no está al inicio de línea, empieza en línea nueva. */
export function blockEdit(v, from, to, snippet) {
  const ls = lineStart(v, from);
  const pre = v.slice(ls, from).trim() ? "\n" : "";
  const post = v.slice(to, lineEnd(v, to)).trim() ? "\n" : "";
  const i = snippet.indexOf("|");
  const text = snippet.replace("|", "");
  const caret = from + pre.length + (i < 0 ? text.length : i);
  return { from, to, insert: pre + text + post, selStart: caret, selEnd: caret };
}

export function inlineEdit(v, from, to, snippet) {
  const i = snippet.indexOf("|");
  const text = snippet.replace("|", "");
  const caret = from + (i < 0 ? text.length : i);
  return { from, to, insert: text, selStart: caret, selEnd: caret };
}

export function slashCommands(today) {
  return [
    { id: "h1", label: "Título 1", hint: "Encabezado grande", kw: "titulo encabezado h1", block: true, snippet: "# |" },
    { id: "h2", label: "Título 2", hint: "Encabezado mediano", kw: "titulo encabezado h2 subtitulo", block: true, snippet: "## |" },
    { id: "h3", label: "Título 3", hint: "Encabezado pequeño", kw: "titulo encabezado h3", block: true, snippet: "### |" },
    { id: "ul", label: "Lista", hint: "Viñetas", kw: "lista vinetas bullets", block: true, snippet: "- |" },
    { id: "ol", label: "Lista numerada", hint: "1, 2, 3…", kw: "lista numerada numeros", block: true, snippet: "1. |" },
    { id: "task", label: "Pendientes", hint: "Lista con casillas", kw: "tarea tareas pendientes checklist casilla todo", block: true, snippet: "- [ ] |" },
    { id: "quote", label: "Cita", hint: "Texto citado", kw: "cita quote", block: true, snippet: "> |" },
    { id: "resumen", label: "Resumen", hint: "Recuadro que se muestra en la lista", kw: "resumen sumario sintesis", block: true, snippet: ":::resumen\n|\n:::" },
    { id: "toggle", label: "Desplegable", hint: "Texto que se puede ocultar", kw: "desplegable toggle detalle ocultar", block: true, snippet: ":::toggle Título\n|\n:::" },
    { id: "nota", label: "Nota destacada", hint: "Recuadro de atención", kw: "nota destacada aviso callout", block: true, snippet: ":::nota\n|\n:::" },
    { id: "hr", label: "Separador", hint: "Línea horizontal", kw: "separador linea divisor", block: true, snippet: "---\n|" },
    { id: "hoy", label: "Fecha de hoy", hint: "@" + today, kw: "hoy fecha dia date today", block: false, snippet: "@" + today + " |" }
  ];
}

const norm = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function filterCommands(cmds, q) {
  q = norm(q || "");
  if (!q) return cmds;
  const hit = cmds.filter((c) => norm(c.label + " " + c.kw).includes(q));
  return hit.sort((a, b) => (norm(a.label).startsWith(q) ? 0 : 1) - (norm(b.label).startsWith(q) ? 0 : 1));
}

/** ¿El cursor está escribiendo un comando "/algo"? Devuelve { start, query } o null. */
export function findSlash(v, pos) {
  const ls = lineStart(v, pos), t = v.slice(ls, pos);
  const m = /(^|\s)\/([\p{L}\d]*)$/u.exec(t);
  return m ? { start: ls + t.length - m[2].length - 1, query: m[2] } : null;
}
