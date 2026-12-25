import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Summary = require('../js/resumen-export.js');
const Projects = require('../js/project-options.js');

function sample() {
  return Summary.build({
    familyId: 'nz',
    familyName: 'Familia Prueba',
    mode: 'real',
    generatedAt: '2026-12-16T12:00:00.000Z',
    period: '2026-11',
    exchangeRate: 500,
    metrics: {
      income: 1000,
      expenses: 250,
      balance: 750,
      savingsRate: 0.75,
      assets: 5000,
      liabilities: 1000,
      netWorth: 4000,
      investmentValue: 1200,
      monthlyProjectIncome: 100,
      expectedSavings: 300
    },
    accounting: {
      budgetTotal: 500,
      categories: [{ name: 'Supermercado', amount: 250, budget: 500 }],
      months: [{ period: '2026-11', income: 1000, expenses: 250, balance: 750 }]
    },
    collections: {
      goals: [{ id: 'g1', n: 'Fondo de emergencia', target: 1000, cur: 250, due: '2027', who: ['A'], projectId: 'p1' }],
      projects: [{ id: 'p1', n: 'Casa', inv: 1000, ing: 100, v1: 1200, monthlyIncome: 50, incomeMonths: 12, next: 'Revisar contrato' }],
      tasks: [
        { id: 't1', t: 'Pagar la tarjeta', who: 'A', due: '15 dic', done: false },
        { id: 't2', t: 'Tarea completada', done: true }
      ],
      investments: [{ id: 'i1', n: 'ETF', cost: 100, val: 120, currency: 'USD' }],
      assets: [{ id: 'a1', n: 'Casa', cat: 'Inmuebles', val: 200, currency: 'USD' }],
      liabilities: [{ id: 'l1', n: 'Hipoteca', bal: 50, pay: 5, currency: 'CRC' }],
      people: [{ id: 'A', code: 'A', n: 'Andrea', email: 'andrea@example.com', phone: '8888-0000' }]
    },
    projectsApi: Projects,
    helpers: {
      personName: key => key === 'A' ? 'Andrea' : key,
      goalCurrent: goal => goal.cur,
      goalProgress: goal => goal.cur / goal.target,
      goalNeed: () => 62.5,
      goalStatus: () => ['En camino', 'good'],
      goalKind: () => 'savings',
      goalMonthlyExpected: () => 50,
      projectKey: project => project.id,
      projectFinancials: () => ({ pending: 0, monthlyIncome: 50, expectedSavings: 300, projectedIncome: 600 })
    }
  });
}

test('el resumen exportable conserva métricas y datos estructurados en CRC', () => {
  const snapshot = sample();
  assert.equal(snapshot.version, 1);
  assert.equal(snapshot.family.name, 'Familia Prueba');
  assert.equal(snapshot.currency, 'CRC');
  assert.equal(snapshot.metrics.balance, 750);
  assert.equal(snapshot.metrics.netWorth, 4000);
  assert.equal(snapshot.accounting.categories[0].percentage, 0.5);
  assert.equal(snapshot.goals[0].progress, 0.25);
  assert.equal(snapshot.goals[0].remaining, 750);
  assert.deepEqual(snapshot.goals[0].responsibles, ['Andrea']);
  assert.equal(snapshot.projects[0].monthlyIncome, 50);
  assert.equal(snapshot.investments[0].costCRC, 50000);
  assert.equal(snapshot.investments[0].currentValueCRC, 60000);
  assert.equal(snapshot.assets[0].currentValueCRC, 100000);
  assert.equal(snapshot.liabilities[0].balanceCRC, 50);
});

test('el resumen no exporta contactos ni movimientos individuales', () => {
  const serialized = JSON.stringify(sample());
  assert.ok(!serialized.includes('andrea@example.com'));
  assert.ok(!serialized.includes('8888-0000'));
  assert.ok(!serialized.includes('transacciones'));
  assert.ok(!serialized.includes('clientes'));
});

test('Markdown incluye objetivos y solo tareas pendientes', () => {
  const snapshot = sample();
  const markdown = Summary.toMarkdown(snapshot);
  assert.match(markdown, /# Resumen de la familia Familia Prueba/);
  assert.match(markdown, /## Objetivos/);
  assert.match(markdown, /Fondo de emergencia/);
  assert.match(markdown, /Pagar la tarjeta/);
  assert.ok(!markdown.includes('Tarea completada'));
  assert.match(markdown, /No incluye transacciones individuales/);
  assert.equal(Summary.fileName(snapshot, 'json'), 'resumen-familia-2026-11.json');
  assert.equal(Summary.fileName(snapshot, 'md'), 'resumen-familia-2026-11.md');
});

test('resuelve responsables desde el catálogo sin depender de la interfaz', () => {
  const snapshot = Summary.build({
    projectsApi: Projects,
    collections: {
      people: [{ id: 'A', code: 'A', n: 'Andrea' }],
      goals: [{ n: 'Meta', target: 100, cur: 25, who: ['A'] }]
    }
  });
  assert.deepEqual(snapshot.goals[0].responsibles, ['Andrea']);
});

test('un resumen vacío calcula el balance y conserva estados vacíos legibles', () => {
  const snapshot = Summary.build({ metrics: { income: 100, expenses: 120 }, collections: {} });
  assert.equal(snapshot.metrics.balance, -20);
  assert.equal(snapshot.metrics.netWorth, 0);
  assert.deepEqual(snapshot.goals, []);
  assert.match(Summary.toMarkdown(snapshot), /No hay objetivos registrados/);
  assert.match(Summary.toMarkdown(snapshot), /No hay tareas pendientes/);
});
