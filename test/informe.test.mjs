import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const I = createRequire(import.meta.url)('../js/informe.js');

const snapshot = { family: { name: '<b>Prueba</b>' }, mode: 'real', exchangeRate: 500, metrics: { assets: 0, liabilities: 0, netWorth: 0 }, goals: [], projects: [], tasks: [], investments: [], liabilities: [] };
const monthData = (m, hasta) => m < '2026-07' ? null : { income: 1000, expenses: Number(hasta.slice(8)) * 10, byCat: { Comida: 5 }, budget: { Comida: 10 } };
const base = o => I.build(Object.assign({ corte: '2026-12-15', hoy: '2026-12-25', frecuencia: 'trimestral', monthData, snapshot, secciones: ['resumen', 'categorias'] }, o));

test('período y comparación cortada el mismo día', () => {
  const r = base();
  assert.deepEqual(r.meses, ['2026-10', '2026-11', '2026-12']);
  assert.equal(r.actual.expenses, 310 + 300 + 150);
  assert.equal(r.previo.expenses, 310 + 310 + 150);
  assert.equal(r.actual.budget.Comida, 30);
});
test('sin datos del período anterior no se compara', () => assert.equal(base({ frecuencia: 'semestral' }).previo, null));
test('rechaza fecha futura o inexistente', () => {
  assert.throws(() => base({ corte: '2026-12-26' }));
  assert.throws(() => base({ corte: '2026-02-30' }));
});
test('siguiente envío conserva el día y avanza hasta el futuro', () => {
  assert.equal(I.siguienteEnvio('2026-01-31', 'mensual', '2026-02-01'), '2026-02-28');
  assert.equal(I.siguienteEnvio('2026-01-31', 'mensual', '2026-02-28'), '2026-03-31');
  assert.equal(I.siguienteEnvio('2026-01-01', 'trimestral', '2026-12-25'), '2027-01-01');
});
test('HTML escapa texto, omite secciones no elegidas y cambia de moneda', () => {
  const h = I.toHtml(base({ nota: '<script>x</script>', cur: 'USD' }));
  assert.ok(!h.includes('<script>') && h.includes('&lt;b&gt;Prueba'));
  assert.ok(h.includes('US$') && !h.includes('<h2>Objetivos'));
});
test('calendario periódico', () => {
  const c = I.ics({ frecuencia: 'trimestral', proximo: '2027-01-31', familia: 'A, B' });
  assert.match(c, /RRULE:FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=-1/);
  assert.match(c, /A\\, B/);
});
