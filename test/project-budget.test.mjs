import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Budget = require('../js/project-budget.js');
const PlanCore = require('../js/conta/plan-core.js');
const Projects = require('../js/project-options.js');
const context = { window: {} };
vm.createContext(context);
vm.runInContext(fs.readFileSync(new URL('../js/project-budget-data.js', import.meta.url), 'utf8'), context);
const example = context.window.FaminanzasProjectExamples.koblenz;
const budget = Budget.normalize(example.source);
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.02, `${actual} != ${expected}`);

test('el presupuesto Koblenz conserva EUR y calcula los totales del archivo', () => {
  assert.equal(budget.moneda, 'EUR');
  assert.deepEqual(Budget.totalsForYear(budget, 2027), { ingresos: 0, gastos: 11953.8, reembolsables: 800, costoNeto: 11153.8, balance: -11153.8 });
  const career = Budget.careerTotals(budget);
  assert.equal(career.gastos, 34261.4);
  assert.equal(career.costoNeto, 33461.4);
  assert.equal(career.escenario, 2200);
  assert.equal(career.conEscenario, 36461.4);
  assert.equal(career.costoNetoConEscenario, 35661.4);
  const withScenario = Budget.careerTotals(budget, { includeScenario: true });
  assert.equal(withScenario.gastos, career.conEscenario);
  assert.equal(withScenario.conEscenario, career.conEscenario);
  const months = Budget.monthlyProjection(budget, 2027);
  assert.equal(months[0].gastos, 2041.15);
  assert.equal(months[0].costoNeto, 1241.15);
  assert.equal(months[6].gastos, 1241.15);
  assert.equal(months[1].gastos, 867.15);
  assert.equal(Budget.monthlyProjection(budget, 2029)[0].gastos, 1241.15);
  assert.equal(Budget.monthlyProjection(budget, 2029, { includeScenario: true })[0].gastos > 1241.15, true);
});

test('los movimientos derivados convierten EUR y conservan responsable y reembolso', () => {
  const record = Budget.toProjectRecord(budget, { id: 'koblenz-2027', owner: 'K', ownerMemberUid: 'member-matias', team: ['K', 'A', 'L'] });
  const entries = Budget.entriesForProjects([record], 2027, { rates: { tasa_eur_usd: 1.08 } });
  assert.equal(entries.length, 9);
  assert.ok(entries.every(entry => entry.monedaOrigen === 'EUR' && entry.responsable === 'K' && entry.responsableUid === 'member-matias'));
  const deposit = entries.find(entry => entry.id.includes('kaution'));
  assert.equal(deposit.montoOrigen, 800);
  assert.equal(deposit.reembolsable, true);
  close(deposit.monto, 864);
  const plan = { categorias: {}, proyectos: [{ id: 'duplicado', proyectoId: 'koblenz-2027', nombre: 'viejo', monto: 99999 }] };
  const monthly = PlanCore.planMensual(plan, [record], { budgetApi: Budget, rates: { tasa_eur_usd: 1.08 } });
  assert.equal(PlanCore.proyectosDelPlan(plan, [record], { budgetApi: Budget, rates: { tasa_eur_usd: 1.08 } }).some(entry => entry.id === 'duplicado'), false);
  close(monthly[0].reembolsables, 864);
  close(monthly[0].totalNeto, monthly[0].total - monthly[0].reembolsables);
  assert.equal(monthly[0].balance, monthly[0].ingresos - monthly[0].totalNeto);
});

test('los ingresos del proyecto se suman por mes sin convertirse en gasto', () => {
  const source = { proyecto: 'Alquiler del proyecto', anio_inicio: 2027, duracion_meses: 12, moneda: 'USD', categorias_mensuales: [], ingresos_mensuales: [{ nombre: 'Renta', monto_mensual: 100, recurrente: true }] };
  const record = Budget.toProjectRecord(Budget.normalize(source), { id: 'income-project', owner: 'K', ownerMemberUid: 'member-matias' });
  const monthly = PlanCore.planMensual({ categorias: {}, proyectos: [] }, [record], { budgetApi: Budget, rates: {} });
  assert.equal(monthly.reduce((sum, month) => sum + month.ingresos, 0), 1200);
  assert.equal(monthly.reduce((sum, month) => sum + month.proyectos, 0), 0);
  assert.equal(monthly[0].balance, 100);
  const numericIncome = Budget.normalize(Object.assign({}, source, { ingresos_mensuales: [100] }));
  assert.equal(Budget.totalsForYear(numericIncome, 2027).ingresos, 1200);
});

test('las familias nuevas no copian el proyecto de demostración ni a su responsable ficticio', () => {
  const seedContext = { window: {} };
  vm.createContext(seedContext);
  vm.runInContext(fs.readFileSync(new URL('../js/family-examples.js', import.meta.url), 'utf8'), seedContext);
  const documents = seedContext.window.FaminanzasExampleSeed.documents({
    PEOPLE: [{ id: 'K', code: 'K', n: 'Matías', memberUid: 'member-matias' }],
    PROJ: [{ id: 'demo-budget', n: 'Demo', budget: {}, ownerMemberUid: 'member-matias' }, { id: 'legacy', n: 'Legacy' }]
  }, { uid: 'user-1' }, new Date('2027-01-01T00:00:00Z'), 1);
  assert.equal(documents.some(([collection, id]) => collection === 'proyectos' && id === 'demo-budget'), false);
  assert.equal(documents.some(([collection, id]) => collection === 'personas' && id === 'ejemplo-K'), false);
  assert.equal(documents.some(([collection, id]) => collection === 'proyectos' && id === 'legacy'), true);
});

test('la importación exige un miembro activo y vincula ownerMemberUid', () => {
  const previous = globalThis.FaminanzasProjects;
  globalThis.FaminanzasProjects = {
    items: section => section === 'personas' ? [{ id: 'K', code: 'K', n: 'Matías', memberUid: 'member-matias' }, { id: 'X', code: 'X', n: 'Externa' }] : [],
    memberItems: () => [{ uid: 'member-matias', n: 'Matías', role: 'reader', active: true }, { uid: 'member-luis', n: 'Luis', role: 'admin', active: true }],
    memberKey: member => member.uid,
    memberName: member => member.n,
    memberRole: member => member.role,
    personMemberUid: person => person.memberUid || '',
    personKey: person => person.code || person.id,
    personName: person => person.n
  };
  try {
    const UI = require('../js/project-budget-ui.js');
    const built = UI.buildImport(example, 'K');
    assert.equal(built.record.owner, 'K');
    assert.equal(built.record.ownerMemberUid, 'member-matias');
    assert.equal(built.record.budget.moneda, 'EUR');
    const unlinkedMember = UI.buildImport(example, 'member-luis');
    assert.equal(unlinkedMember.record.ownerMemberUid, 'member-luis');
    assert.throws(() => UI.buildImport(example, 'X'), /miembro activo/);
    assert.equal(Projects.projectFinancials(built.record).totalExpected, 0);
  } finally {
    if (previous === undefined) delete globalThis.FaminanzasProjects;
    else globalThis.FaminanzasProjects = previous;
  }
});

const colegio = { proyecto: 'Colegio (Ana)', persona: 'Ana', categoria: 'Educacion', moneda: 'CRC', anio_inicio: 2027, mes_inicio: 1, mes_fin: 11,
  categorias_mensuales: [{ id: 'mensualidad', nombre: 'Mensualidad', monto_mensual: 510000, meses_activos: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }],
  pagos_anuales_opcionales: [{ id: 'matricula', nombre: 'Matrícula', monto_referencia: 525000, mes_pago_historico: 12 }] };
const ajustes = { tasa_usd_crc: 510, categorias: [{ nombre: 'Educación' }] };

test('respeta meses_activos, deja fuera los opcionales y usa la categoría contable', () => {
  const b = Budget.parseImport(colegio);
  assert.equal(b.duracionMeses, 11);
  assert.equal(Budget.totalsForYear(b, 2027).gastos, 5100000);
  assert.equal(b.opcionalesExcluidos.length, 1);
  const [entry] = Budget.entriesForProject(b, b.id, 2027, { rates: ajustes });
  assert.equal(entry.categoria, 'Educación');
  assert.equal(entry.mesesPago.length, 10);
  assert.equal(entry.monto, 1000);
  const plan = PlanCore.planMensual({ categorias: {}, proyectos: [] }, [Budget.toProjectRecord(b)], { budgetApi: Budget, rates: ajustes });
  assert.equal(plan[0].proyectos, 0);
  assert.equal(plan[1].porCategoria['Educación'], 1000);
});

test('pagos anuales, únicos, opcionales incluidos, mes de inicio y años posteriores', () => {
  const b = Budget.parseImport({ proyecto: 'Curso', anio_inicio: 2028, mes_inicio: 3, duracion_meses: 12,
    pagos_anuales: [{ nombre: 'Seguro', monto: 100, meses_pago_anual: [6] }], pagos_unicos: [{ nombre: 'Equipo', monto: 40 }],
    pagos_anuales_opcionales: [{ nombre: 'Matrícula', monto_referencia: 7, mes_pago_historico: 12, incluir: true }] });
  const months = Budget.monthlyProjection(b, 2028).map(m => m.gastos);
  assert.deepEqual([months[2], months[5], months[11]], [40, 100, 7]);
  assert.equal(Budget.totalsForYear(b, 2027).gastos, 0);
  assert.equal(Budget.careerTotals(b).gastos, 147);
});

test('rechaza montos mal escritos, archivos vacíos y monedas desconocidas', () => {
  const bad = monto => ({ proyecto: 'X', categorias_mensuales: [{ nombre: 'a', monto_mensual: monto }] });
  assert.throws(() => Budget.parseImport(bad('562,576')), /sin comillas/);
  assert.throws(() => Budget.parseImport(bad(-1)), /monto/);
  assert.throws(() => Budget.parseImport({ proyecto: 'X' }), /no trae montos/);
  assert.throws(() => Budget.parseImport(Object.assign(bad(1), { moneda: 'GBP' })), /CRC, USD o EUR/);
  assert.equal(Budget.parseImport(example).moneda, 'EUR');
  assert.ok(Budget.parseImport(Budget.template(2028)));
});

test('el estimado histórico promedia los meses base y se puede importar', () => {
  const tx = [{ mes: '2026-10', categoria: 'Educación', descripcion: 'Colegio', monto_usd: 100 },
    { mes: '2026-11', categoria: 'Educación', descripcion: 'Colegio', monto_usd: 200 },
    { mes: '2026-11', categoria: 'Educación', descripcion: 'Curso', monto_usd: 999 },
    { mes: '2026-11', categoria: 'Salud', descripcion: 'Colegio', monto_usd: 999 }];
  const source = Budget.fromHistory(tx, { categoria: 'Educación', texto: 'colegio', meses: ['2026-10', '2026-11'], ajustePct: 10, anio: 2027, tasaUsdCrc: 500 });
  assert.equal(source.categorias_mensuales[0].monto_mensual, 82500);
  assert.equal(Budget.totalsForYear(Budget.parseImport(source), 2027).gastos, 990000);
  assert.throws(() => Budget.fromHistory(tx, { categoria: 'Hogar', meses: ['2026-11'] }), /No hay gastos/);
});

test('el cuadro por categoría suma los proyectos y usa el tipo del proyecto si el archivo no trae categoría', () => {
  const record = Budget.toProjectRecord(budget, { id: 'koblenz-2027', tipo: 'Educación' });
  const rates = { tasa_eur_usd: 1.08, categorias: [{ nombre: 'Educación' }] };
  const entries = PlanCore.proyectosDelPlan({ proyectos: [] }, [record], { budgetApi: Budget, rates });
  assert.ok(entries.every(entry => entry.categoria === 'Educación'));
  const table = PlanCore.cuadroCategorias({ 'Educación': 100 }, { 'Educación': 1499 }, entries);
  close(table.total.proyectos, 11953.8 * 1.08 / 12);
  close(table.total.total, 100 + table.total.proyectos);
  close(table.total.cambio, table.total.total - 1499);
});
