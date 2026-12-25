import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../js/project-options.js');
const Core = require('../js/conta/core.js');
const A = require('../js/advisor.js');

const today = new Date(2026, 11, 25);
const money = v => 'C' + Math.round(v);
const base = over => Object.assign({ P, today, rate: 500, D: null, Core, PlanCore: null, goals: [], tasks: [], assets: [], investments: [], netWorth: 0, totals: { assets: 0, liabilities: 0, payments: 0 } }, over);
const data = (tx, ingresos) => Object.assign(Core.estadoVacio(), { tx, ingresos });

test('entiende los formatos de fecha de la app', () => {
  const iso = d => d && [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');
  assert.equal(iso(A.parseDate('18 dic', today)), '2026-12-18');
  assert.equal(iso(A.parseDate('10 ene', today)), '2027-1-10');
  assert.equal(iso(A.parseDate('Dic 2027', today)), '2027-12-31');
  assert.equal(iso(A.parseDate('2036', today)), '2036-12-31');
  assert.equal(iso(A.parseDate('2027-03-15', today)), '2027-3-15');
  assert.equal(A.parseDate('Corte el 25 dic', today), null);
  assert.equal(A.parseDate('', today), null);
});

test('calcula aporte mensual, estados y faltante frente a lo disponible', () => {
  const D = data([{ mes: '2026-11', monto_usd: 800 }, { mes: '2026-12', monto_usd: 50 }], [{ tipo: 'recurrente', desde: '2026-11', monto_usd: 1000 }]);
  const r = A.analyze(base({ D, goals: [
    { n: 'Viaje', cur: 0, target: 2400000, due: 'Dic 2027', pace: 50000 },
    { n: 'Listo', cur: 10, target: 10 },
    { n: 'Viejo', cur: 0, target: 10, due: 'Ene 2026' },
    { n: 'En dólares', currency: 'USD', cur: 0, target: 1200, due: 'Dic 2027', pace: 100 }
  ] }));
  assert.deepEqual(r.flow.months, ['2026-11']);
  assert.equal(r.flow.balance, 100000);
  assert.deepEqual(r.goals.map(g => g.state), ['atrasado', 'cumplido', 'vencido', 'al-dia']);
  assert.equal(r.goals[0].needed, 200000);
  assert.equal(r.needed, 250000);
  const titles = A.nextSteps(r, money).map(s => s.title);
  assert(titles.includes('Priorizar objetivos o mover fechas'));
  assert(titles.includes('Poner nueva fecha a objetivos vencidos'));
});

test('sin ingresos no afirma que haya dinero disponible ni déficit', () => {
  const r = A.analyze(base({ D: data([{ mes: '2026-12', monto_usd: 50 }], []) }));
  assert.equal(r.flow.reliable, false);
  const titles = A.nextSteps(r, money).map(s => s.title);
  assert.equal(titles[0], 'Registrar los ingresos y gastos del mes');
  assert(!titles.includes('Cerrar el déficit mensual'));
});

test('el resumen copiable no lleva nombres de tareas, deudas, inversiones ni personas', () => {
  const r = A.analyze(base({ D: data([{ _id: 'ejemplo-1', mes: '2026-12', persona: 'PERSONA', descripcion: 'DETALLE', monto_usd: 1 }], []),
    tasks: [{ t: 'Llamar a CLIENTE', who: 'PERSONA', due: '1 dic' }],
    investments: [{ n: 'INVERSION', maturityDate: '2027-01-15' }],
    goals: [{ n: 'Casa', who: ['PERSONA'], target: 100, due: '2030' }] }));
  const text = A.summaryText(r, money, today);
  assert(!/CLIENTE|PERSONA|DETALLE|INVERSION/.test(text));
  assert(text.includes('Casa') && text.includes('vencidas: 1') && text.includes('AVISO'));
});
