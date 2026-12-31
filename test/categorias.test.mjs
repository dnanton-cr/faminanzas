import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../js/conta/core.js');
const Budget = require('../js/project-budget.js');

const D = () => Object.assign(Core.estadoVacio(), {
  ajustes: Core.ajustesCompletos({ categorias: [{ nombre: 'Educación', keywords: ['colegio'] }, { nombre: 'Educacion', keywords: ['curso'] }, { nombre: 'Vacía', keywords: [] }] }),
  tx: [{ _id: 'a', categoria: 'Educación' }, { _id: 'b', categoria: 'Educacion' }, { _id: 'c', categoria: 'Educación', borrado: true }],
  plan: { categorias: { 'Educación': 100, Educacion: 5 }, proyectos: [{ id: 'p', categoria: 'Educación' }] },
  presupuestos: { '2026-11': { por_categoria: { 'Educación': 10 } } }
});

test('fusionar pasa movimientos, montos y palabras clave, y deja un alias', () => {
  const d = D(), c = Core.fusionarCategoria(d, 'Educación', 'Educacion');
  assert.deepEqual(c.tx, ['a']);
  assert.deepEqual(c.plan.categorias, { Educacion: 105 });
  assert.equal(c.plan.proyectos[0].categoria, 'Educacion');
  assert.deepEqual(c.presupuestos[0].por_categoria, { Educacion: 10 });
  assert.deepEqual(c.ajustes.categorias.map(x => x.nombre), ['Educacion', 'Vacía']);
  assert.deepEqual(c.ajustes.categorias[0].keywords, ['curso', 'colegio']);
  assert.equal(c.ajustes.alias_categorias['Educación'], 'Educacion');
  assert.equal(d.plan.categorias['Educación'], 100);
  const record = { id: 'x', t: 'Educación', budget: Budget.parseImport({ proyecto: 'U', anio_inicio: 2027, categorias_mensuales: [{ nombre: 'Alquiler', monto_mensual: 1 }] }) };
  assert.equal(Budget.entriesForProjects([record], 2027, { rates: c.ajustes })[0].categoria, 'Educacion');
});

test('solo una categoría vacía se elimina sin destino', () => {
  assert.deepEqual(Core.fusionarCategoria(D(), 'Vacía', '').ajustes.categorias.map(x => x.nombre), ['Educación', 'Educacion']);
  assert.throws(() => Core.fusionarCategoria(D(), 'Educación', ''), /elige/);
  assert.throws(() => Core.fusionarCategoria(D(), 'Otros', 'Vacía'), /no se puede eliminar/);
});

test('crear categoría no permite duplicados por tildes', () => {
  const aj = D().ajustes;
  assert.equal(Core.crearCategoria(aj, 'Mascotas', 'Vet, agro').categorias.at(-1).keywords.length, 2);
  assert.throws(() => Core.crearCategoria(aj, 'educacion', ''), /Ya existe/);
});
