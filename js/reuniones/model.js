// Modelo de una reunión y reglas de negocio. Puro: no toca el DOM ni Firebase.
//
// Documento (una reunión):
//   { title, date: "AAAA-MM-DD", projectIds: [id], participants: [nombre], body: <Markdown>,
//     createdAt, updatedAt, createdBy? }
// En Gestión vive en la colección gf_meetings; en Faminanzas irá en families/{familiaId}/meetings.
// El documento NO guarda el id de la familia: lo da la ruta, así el mismo modelo sirve en los dos sitios.
import { isoOk, summaryText, getTasks, fmtShort } from "./markdown.js";

export const SCHEMA_VERSION = 1;
export const LIMITS = { title: 200, body: 60000, participants: 30 };

export function normalize(raw) {
  const m = raw || {};
  const list = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim()) : []);
  return {
    id: m.id,
    title: typeof m.title === "string" ? m.title : "",
    date: typeof m.date === "string" ? m.date : "",
    projectIds: list(m.projectIds),
    participants: list(m.participants),
    body: typeof m.body === "string" ? m.body : "",
    createdAt: m.createdAt || 0,
    updatedAt: m.updatedAt || 0,
    createdBy: m.createdBy || ""
  };
}

export function titleOf(m) {
  return m.title.trim() || "Reunión del " + fmtShort(m.date);
}

/** Devuelve el texto del error, o "" si la reunión es válida. */
export function validate(m) {
  if (!isoOk(m.date)) return "Elige una fecha válida.";
  if (m.title.length > LIMITS.title) return "El título es demasiado largo (máximo " + LIMITS.title + " caracteres).";
  if (m.body.length > LIMITS.body) return "La nota es demasiado larga para guardarla en una sola reunión.";
  if (m.participants.length > LIMITS.participants) return "Hay demasiados participantes.";
  return "";
}

export function uniq(a) {
  const seen = new Set();
  return a.filter((x) => { const k = x.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

export function sortMeetings(list) {
  return list.slice().sort((a, b) =>
    String(b.date).localeCompare(String(a.date)) || (b.updatedAt || 0) - (a.updatedAt || 0));
}

const fold = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function filterMeetings(list, f, projectName) {
  const q = fold(f.q || "").trim();
  return list.filter((m) => {
    if (f.proj && !m.projectIds.includes(f.proj)) return false;
    if (f.who && !m.participants.some((p) => p.toLowerCase() === f.who.toLowerCase())) return false;
    if (f.from && m.date < f.from) return false;
    if (f.to && m.date > f.to) return false;
    if (!q) return true;
    const hay = fold([m.title, m.participants.join(" "), m.projectIds.map((id) => (projectName ? projectName(id) : "") || id).join(" "), m.body].join(" "));
    return hay.includes(q);
  });
}

/** Agrupa una lista ya ordenada por mes: [{ month: "2026-12", items: [...] }]. */
export function groupByMonth(list) {
  const out = [];
  for (const m of list) {
    const k = String(m.date).slice(0, 7);
    const last = out[out.length - 1];
    if (last && last.month === k) last.items.push(m); else out.push({ month: k, items: [m] });
  }
  return out;
}

export function taskStats(m) {
  const t = getTasks(m.body);
  const done = t.filter((x) => x.done).length;
  return { total: t.length, done, open: t.length - done };
}

export function cardSummary(m, max) {
  return summaryText(m.body, max || 180);
}

/** Nombres sugeridos para participantes: los de la familia primero, luego los que ya aparecieron en reuniones. */
export function participantPool(meetings, extra) {
  const count = new Map();
  for (const m of meetings) for (const p of m.participants) count.set(p, (count.get(p) || 0) + 1);
  const fromMeetings = [...count.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
  return uniq((extra || []).filter(Boolean).concat(fromMeetings));
}

/* ---------- Plantillas ---------- */
export const TEMPLATES = [
  { id: "libre", label: "En blanco", title: "", body: "" },
  {
    id: "proyecto", label: "Reunión de proyecto", title: "Reunión de proyecto",
    body: ":::resumen\n\n:::\n\n## Agenda\n- \n\n## Decisiones\n- \n\n## Pendientes\n- [ ] \n"
  },
  {
    id: "familiar", label: "Reunión familiar", title: "Reunión familiar",
    body: ":::resumen\n\n:::\n\n## Temas\n- \n\n## Acuerdos\n- \n\n## Pendientes\n- [ ] \n\n:::toggle Notas adicionales\n\n:::\n"
  },
  {
    id: "entrevista", label: "Entrevista a una familia", title: "Entrevista a familia",
    body: ":::resumen\n\n:::\n\n## Perfil de la familia\n- Integrantes:\n- Ingresos principales:\n- Negocio, inmuebles o inversiones:\n\n" +
      "## Cómo llevan hoy el dinero\n- Herramientas que usan:\n- Quién lleva las cuentas:\n\n## Lo que más les cuesta\n- \n\n" +
      "## Interés y disposición a pagar\n- \n\n## Próximos pasos\n- [ ] Enviarles el resumen de la conversación (@{{hoy}})\n"
  }
];

export function templateBody(id, iso) {
  const t = TEMPLATES.find((x) => x.id === id);
  return t ? t.body.replace(/\{\{hoy\}\}/g, iso) : "";
}

/** Reunión nueva con valores por defecto. */
export function newDraft(o) {
  return normalize({
    title: "", date: o.date, projectIds: o.projectIds || [], participants: o.participants || [], body: ""
  });
}

/** Parte del documento que cambia al guardar (sirve también para detectar cambios sin guardar). */
export function editable(m) {
  return { title: m.title.trim(), date: m.date, projectIds: m.projectIds.slice(), participants: m.participants.slice(), body: m.body.replace(/\r\n?/g, "\n").replace(/\s+$/, "") };
}
