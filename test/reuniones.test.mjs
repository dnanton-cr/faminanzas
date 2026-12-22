// Pruebas de las piezas puras del módulo de reuniones. Ejecutar con:  node --test test/reuniones.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  render, renderSummaryView, summaryText, explicitSummary, getTasks, toggleTask, outline,
  parseISO, isoOk, todayISO, inline
} from "../js/reuniones/markdown.js";
import {
  enterEdit, indentEdit, wrapEdit, setLinePrefix, blockEdit, applyEdit, findSlash,
  slashCommands, filterCommands, linkEdit
} from "../js/reuniones/textops.js";
import {
  normalize, validate, filterMeetings, sortMeetings, groupByMonth, taskStats, templateBody,
  participantPool, editable
} from "../js/reuniones/model.js";

/* ---------- Seguridad ---------- */
test("escapa HTML en todos los contextos", () => {
  const h = render('<script>alert(1)</script>\n\n# <img src=x onerror=alert(1)>\n\n- **<b>x</b>**\n\n`<i>`\n\n> <u>q</u>');
  assert.ok(!/<script|<img|<b>|<u>|<i>/.test(h), h);
  assert.match(h, /&lt;script&gt;/);
});
test("solo enlaces http, https y mailto", () => {
  assert.match(inline("[a](https://x.com/a_b_c)"), /href="https:\/\/x\.com\/a_b_c"/);
  assert.ok(!inline("[a](javascript:alert(1))").includes("<a "));
  assert.ok(!inline('[a](https://x.com/" onclick="x)').includes('onclick="x'));
});
test("el guion bajo dentro de una URL no se vuelve cursiva", () => {
  const h = inline("[a](https://x.com/a_b_c_d) y _cursiva_");
  assert.match(h, /href="https:\/\/x\.com\/a_b_c_d"/);
  assert.match(h, /<em>cursiva<\/em>/);
});

/* ---------- Bloques e inline ---------- */
test("títulos, listas anidadas, tareas, cita y separador", () => {
  const h = render("# T\n## S\n- a\n  - b\n- c\n\n1. uno\n2. dos\n\n- [ ] p\n- [x] q\n\n> cita\n\n---");
  assert.match(h, /<h2 class="mt-h">T<\/h2>/);
  assert.match(h, /<h3 class="mt-h">S<\/h3>/);
  assert.match(h, /<ul><li>a<ul><li>b<\/li><\/ul><\/li><li>c<\/li><\/ul>/);
  assert.match(h, /<ol><li>uno<\/li><li>dos<\/li><\/ol>/);
  assert.match(h, /class="mt-task"/);
  assert.match(h, /class="mt-task is-done"/);
  assert.match(h, /<blockquote>cita<\/blockquote>/);
  assert.match(h, /<hr>/);
});
test("énfasis, código y resaltado", () => {
  const h = inline("**n** _c_ ~~t~~ ==r== `a_b` *d*");
  assert.match(h, /<strong>n<\/strong>/);
  assert.match(h, /<em>c<\/em>/);
  assert.match(h, /<s>t<\/s>/);
  assert.match(h, /<mark>r<\/mark>/);
  assert.match(h, /<code>a_b<\/code>/);
  assert.match(h, /<em>d<\/em>/);
});
test("la fecha @AAAA-MM-DD se convierte en etiqueta; las inválidas se quedan como texto", () => {
  assert.match(inline("el @2026-12-18 fue"), /<time class="mt-datechip" datetime="2026-12-18">/);
  assert.ok(!inline("@2026-02-31").includes("<time"));
});
test("bloques resumen, desplegable y nota", () => {
  const h = render(":::resumen\nTodo bien\n:::\n\n:::toggle Más detalle\nTexto\n:::\n\n:::nota\nOjo\n:::");
  assert.match(h, /<aside class="mt-summary"><div class="mt-label">Resumen<\/div><p>Todo bien<\/p><\/aside>/);
  assert.match(h, /<details class="mt-toggle"><summary>Más detalle<\/summary><p>Texto<\/p><\/details>/);
  assert.match(h, /<aside class="mt-note"><p>Ojo<\/p><\/aside>/);
});
test("bloque sin cerrar no rompe y el código no se interpreta", () => {
  assert.doesNotThrow(() => render(":::resumen\nabierto"));
  const h = render("```\n- [ ] no es tarea\n# ni título\n```");
  assert.match(h, /<pre><code>- \[ \] no es tarea\n# ni título<\/code><\/pre>/);
  assert.equal(getTasks("```\n- [ ] x\n```").length, 0);
});
test("líneas seguidas forman un párrafo con saltos", () => {
  assert.match(render("uno\ndos\n\ntres"), /<p>uno<br>dos<\/p><p>tres<\/p>/);
});

/* ---------- Tareas ---------- */
test("las casillas llevan su línea de origen y se pueden alternar", () => {
  const md = "# T\n\n- [ ] a\n- [x] b\n  - [ ] c";
  const h = render(md, { interactive: true });
  assert.match(h, /data-mt-line="2"/);
  assert.match(h, /data-mt-line="4"/);
  assert.deepEqual(getTasks(md).map((t) => [t.line, t.done, t.text]), [[2, false, "a"], [3, true, "b"], [4, false, "c"]]);
  assert.equal(toggleTask(md, 2).split("\n")[2], "- [x] a");
  assert.equal(toggleTask(md, 3).split("\n")[3], "- [ ] b");
  assert.equal(toggleTask(md, 0), md);
  assert.equal(toggleTask(md, 99), md);
});
test("una casilla en blanco no cuenta como pendiente", () => {
  assert.deepEqual(getTasks("- [ ] \n- [ ] real\n- [x]   ").map((t) => t.text), ["real"]);
  assert.equal(taskStats(normalize({ date: "2026-12-18", body: "- [ ] \n- [ ] " })).total, 0);
});
test("la vista omite viñetas y casillas en blanco", () => {
  const h = render("## Agenda\n- \n\n## Pendientes\n- [ ] \n- [ ] real");
  assert.equal((h.match(/<li/g) || []).length, 1);
  assert.match(h, /real/);
  assert.ok(!/<ul><\/ul>/.test(render("- \n- ")), "no deja listas vacías");
});
test("sin interactive las casillas quedan deshabilitadas", () => {
  assert.match(render("- [ ] a"), /<input type="checkbox" disabled/);
});

/* ---------- Resumen ---------- */
test("resumen explícito y automático", () => {
  const md = "# Reunión\n\n:::resumen\nSe acordó **vender** el lote.\n:::\n\nOtro texto";
  assert.equal(explicitSummary(md), "Se acordó **vender** el lote.");
  assert.equal(summaryText(md), "Se acordó vender el lote.");
  assert.equal(summaryText("# T\n\nPrimer párrafo con [enlace](https://x.com) y @2026-12-18.\n- punto"), "Primer párrafo con enlace y " + "18 dic 2026" + ". · punto");
  assert.equal(summaryText(""), "");
});
test("el resumen largo se corta en una palabra y con puntos suspensivos", () => {
  const s = summaryText("palabra ".repeat(60), 50);
  assert.ok(s.length <= 51 && s.endsWith("…"), s);
});
test("vista resumida: resumen, pendientes abiertos y temas", () => {
  const md = ":::resumen\nListo\n:::\n\n## Decisiones\n- [x] hecho\n- [ ] falta\n\n## Otro";
  const h = renderSummaryView(md, { interactive: true });
  assert.match(h, /Listo/);
  assert.match(h, /Pendientes \(1 de 2\)/);
  assert.match(h, /data-mt-line="6"/);
  assert.ok(!h.includes("<span>hecho</span>"));
  assert.match(h, /<li class="l2">Decisiones<\/li>/);
  assert.deepEqual(outline(md).map((x) => x.text), ["Decisiones", "Otro"]);
});

/* ---------- Fechas ---------- */
test("fechas locales válidas", () => {
  assert.ok(isoOk("2026-12-18"));
  assert.ok(!isoOk("2026-02-31"));
  assert.ok(!isoOk("18/12/2026"));
  assert.equal(todayISO(new Date(2026, 11, 18, 23, 59)), "2026-12-18");
  assert.equal(parseISO("2026-12-18").getDate(), 18);
});

/* ---------- Operaciones del editor ---------- */
const run = (v, ed) => ed && applyEdit(v, ed);

test("Enter continúa listas, numeradas, tareas y citas", () => {
  assert.equal(run("- a", enterEdit("- a", 3)), "- a\n- ");
  assert.equal(run("1. a", enterEdit("1. a", 4)), "1. a\n2. ");
  assert.equal(run("- [x] a", enterEdit("- [x] a", 7)), "- [x] a\n- [ ] ");
  assert.equal(run("> a", enterEdit("> a", 3)), "> a\n> ");
  assert.equal(run("  - a", enterEdit("  - a", 5)), "  - a\n  - ");
});
test("Enter en un elemento vacío sale de la lista o sube un nivel", () => {
  assert.equal(run("- a\n- ", enterEdit("- a\n- ", 6)), "- a\n");
  assert.equal(run("- a\n  - ", enterEdit("- a\n  - ", 8)), "- a\n- ");
});
test("Enter fuera de listas, o con el cursor dentro del marcador, deja el comportamiento normal", () => {
  assert.equal(enterEdit("hola", 4), null);
  assert.equal(enterEdit("- a", 1), null);
});
test("Enter en medio de un elemento parte la línea", () => {
  assert.equal(run("- ab", enterEdit("- ab", 3)), "- a\n- b");
});
test("Tab y Shift+Tab cambian la sangría solo de listas", () => {
  const ed = indentEdit("- a\n- b", 0, 7, 1);
  assert.equal(applyEdit("- a\n- b", ed), "  - a\n  - b");
  assert.equal(applyEdit("  - a", indentEdit("  - a", 4, 4, -1)), "- a");
  assert.equal(indentEdit("texto", 0, 0, 1), null);
});
test("negrita, cursiva y código: envolver y desenvolver", () => {
  assert.equal(run("hola mundo", wrapEdit("hola mundo", 5, 10, "**", "**")), "hola **mundo**");
  const v = "hola **mundo**";
  assert.equal(run(v, wrapEdit(v, 7, 12, "**", "**")), "hola mundo");
  const e = wrapEdit("", 0, 0, "_", "_", "texto");
  assert.equal(applyEdit("", e), "_texto_");
  assert.deepEqual([e.selStart, e.selEnd], [1, 6]);
  // la cursiva con _ no desarma una negrita **
  assert.equal(run("**x**", wrapEdit("**x**", 2, 3, "_", "_")), "**_x_**");
});
test("enlace: con texto seleccionado deja seleccionada la dirección", () => {
  const e = linkEdit("ver sitio", 4, 9);
  assert.equal(applyEdit("ver sitio", e), "ver [sitio](https://)");
});
test("títulos, listas y citas: aplicar, cambiar y quitar", () => {
  assert.equal(run("texto", setLinePrefix("texto", 0, 5, "h2")), "## texto");
  assert.equal(run("## texto", setLinePrefix("## texto", 0, 7, "h2")), "texto");
  assert.equal(run("## texto", setLinePrefix("## texto", 0, 7, "h1")), "# texto");
  assert.equal(run("a\nb", setLinePrefix("a\nb", 0, 3, "ol")), "1. a\n2. b");
  assert.equal(run("- a", setLinePrefix("- a", 0, 3, "task")), "- [ ] a");
  assert.equal(run("- [ ] a", setLinePrefix("- [ ] a", 0, 7, "task")), "a");
  assert.equal(run("", setLinePrefix("", 0, 0, "ul")), "- ");
});
test("bloques: empiezan en línea nueva si hace falta y dejan el cursor dentro", () => {
  const e = blockEdit("", 0, 0, ":::resumen\n|\n:::");
  assert.equal(applyEdit("", e), ":::resumen\n\n:::");
  assert.equal(e.selStart, 11);
  assert.equal(applyEdit("texto ", blockEdit("texto ", 6, 6, "- [ ] |")), "texto \n- [ ] ");
});
test("menú /: detecta el comando, filtra sin acentos y respeta URLs", () => {
  assert.deepEqual(findSlash("hola /tit", 9), { start: 5, query: "tit" });
  assert.deepEqual(findSlash("/", 1), { start: 0, query: "" });
  assert.equal(findSlash("https://x.com", 8), null);
  assert.equal(findSlash("1/2", 3), null);
  assert.equal(findSlash("/hoy ya", 7), null);
  const c = slashCommands("2026-12-18");
  assert.equal(filterCommands(c, "titulo")[0].id, "h1");
  assert.equal(filterCommands(c, "hoy")[0].id, "hoy");
  assert.equal(filterCommands(c, "pendi")[0].id, "task");
  assert.equal(filterCommands(c, "zzz").length, 0);
  assert.equal(c.find((x) => x.id === "hoy").snippet, "@2026-12-18 |");
});

/* ---------- Modelo ---------- */
const M = (o) => normalize(Object.assign({ title: "T", date: "2026-12-18", body: "" }, o));
test("normalize tolera datos incompletos", () => {
  const m = normalize({ id: "a", title: 5, projectIds: "x", participants: [" Ana ", "", 3] });
  assert.deepEqual([m.title, m.projectIds, m.participants, m.body], ["", [], ["Ana"], ""]);
});
test("validate", () => {
  assert.equal(validate(M({})), "");
  assert.match(validate(M({ date: "" })), /fecha/);
  assert.match(validate(M({ title: "x".repeat(201) })), /título/);
  assert.match(validate(M({ body: "x".repeat(60001) })), /larga/);
});
test("filtros por texto, proyecto, participante y fechas; orden y meses", () => {
  const a = M({ id: "a", title: "Reunión de presupuesto", date: "2026-12-10", projectIds: ["p1"], participants: ["Ana"], body: "Hablamos del lote" });
  const b = M({ id: "b", title: "Cierre", date: "2026-11-30", projectIds: ["p2"], participants: ["Luis", "Ana"], body: "" });
  const c = M({ id: "c", title: "Otra", date: "2026-12-18", projectIds: [], participants: [], body: "" });
  const all = [a, b, c];
  assert.deepEqual(filterMeetings(all, { q: "PRESUPUESTO" }).map((x) => x.id), ["a"]);
  assert.deepEqual(filterMeetings(all, { q: "reunion" }).map((x) => x.id), ["a"]);
  assert.deepEqual(filterMeetings(all, { q: "lote" }).map((x) => x.id), ["a"]);
  assert.deepEqual(filterMeetings(all, { proj: "p2" }).map((x) => x.id), ["b"]);
  assert.deepEqual(filterMeetings(all, { who: "ana" }).map((x) => x.id), ["a", "b"]);
  assert.deepEqual(filterMeetings(all, { from: "2026-12-01" }).map((x) => x.id), ["a", "c"]);
  assert.deepEqual(filterMeetings(all, { q: "casa" }, (id) => (id === "p1" ? "Casa de playa" : "")).map((x) => x.id), ["a"]);
  const s = sortMeetings(all);
  assert.deepEqual(s.map((x) => x.id), ["c", "a", "b"]);
  assert.deepEqual(groupByMonth(s).map((g) => [g.month, g.items.length]), [["2026-12", 2], ["2026-11", 1]]);
});
test("estadísticas de tareas, participantes sugeridos y plantillas", () => {
  assert.deepEqual(taskStats(M({ body: "- [x] a\n- [ ] b\n- [ ] c" })), { total: 3, done: 1, open: 2 });
  const pool = participantPool([M({ participants: ["Luis", "Ana"] }), M({ participants: ["Ana"] })], ["Daniel", "ana"]);
  assert.deepEqual(pool, ["Daniel", "ana", "Luis"]);
  assert.match(templateBody("entrevista", "2026-12-18"), /@2026-12-18/);
  assert.equal(templateBody("libre", "2026-12-18"), "");
});
test("editable normaliza saltos de línea y espacios finales para detectar cambios", () => {
  assert.deepEqual(editable(M({ body: "a\r\nb\n\n" })).body, "a\nb");
});

test("las reuniones admiten referencias a proyectos externos", () => {
  const meeting = M({ projectIds: ["proyecto-interno", "Cliente externo SA"] });
  assert.deepEqual(meeting.projectIds, ["proyecto-interno", "Cliente externo SA"]);
  assert.deepEqual(editable(meeting).projectIds, ["proyecto-interno", "Cliente externo SA"]);
  assert.deepEqual(filterMeetings([meeting], { q: "cliente externo" }, () => "").map((item) => item.id), [meeting.id]);
});
