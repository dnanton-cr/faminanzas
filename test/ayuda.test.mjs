import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const Ayuda = createRequire(import.meta.url)("../js/ayuda.js");
const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("la maqueta agrega su nota y una familia real no", () => {
  assert.match(Ayuda.view({ demo: true }), /Estás en la maqueta/);
  assert.doesNotMatch(Ayuda.view({ demo: false }), /Estás en la maqueta/);
});

test("cada botón del índice tiene su sección", () => {
  const v = Ayuda.view();
  for (const [, id] of v.matchAll(/data-ay="(\w+)"/g)) assert.ok(v.includes(`data-ay-sec="${id}"`), id);
});

test("la app registra la pestaña, también para el lector", () => {
  assert.match(html, /id:'ayuda'/);
  assert.match(html, /view\.id === 'ayuda'/);
  assert.match(html, /js\/ayuda\.js/);
});
