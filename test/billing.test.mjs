import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Billing = require('../js/billing-core.js');
const BillingRepo = require('../js/billing-repo.js');

const baseEntry = over => Object.assign({
  familyId: 'f1',
  familyName: 'Familia Uno',
  memberUid: 'u1',
  memberName: 'Ana',
  memberEmail: 'ana@example.com',
  memberRole: 'admin',
  sessionId: 'session-1',
  executionId: 'execution-1',
  occurredAt: '2026-12-15T12:00:00.000Z',
  provider: 'mistral',
  model: 'mistral-5-nano',
  inputTokens: 12000,
  cachedInputTokens: 2000,
  outputTokens: 1500,
  workflowExecutions: 1,
  workflowExecutionFeeUsd: 0.1,
  toolConnectorFeesUsd: 0,
  inputRateUsdPerMillion: 0.105,
  cachedInputRateUsdPerMillion: 0.0125,
  outputRateUsdPerMillion: 0.3
}, over);

test('calcula el ledger con tokens cacheados, workflow y costo total', () => {
  const entry = Billing.normalizeEntry(baseEntry(), { familyId: 'f1', createdBy: 'u1' });
  assert.equal(entry.month, '2026-12');
  assert.equal(entry.cost.uncachedInputTokens, 10000);
  assert.equal(entry.cost.inferenceCostUsd, 0.001525);
  assert.equal(entry.cost.workflowCostUsd, 0.1);
  assert.equal(entry.totalCostUsd, 0.101525);
  assert.equal(entry.costSource, 'calculated');
  assert.equal(entry.createdBy, 'u1');
});

test('conserva el costo reportado y calcula el ajuste sin perder el desglose', () => {
  const entry = Billing.normalizeEntry(baseEntry({
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
    workflowExecutions: 0,
    workflowExecutionFeeUsd: 0,
    inputRateUsdPerMillion: 0,
    cachedInputRateUsdPerMillion: 0,
    outputRateUsdPerMillion: 0,
    totalCostUsd: 0.2
  }), { familyId: 'f1' });
  assert.equal(entry.calculatedCostUsd, 0);
  assert.equal(entry.totalCostUsd, 0.2);
  assert.equal(entry.costSource, 'reported');
  const rebuilt = Billing.normalizeEntry(entry, { familyId: 'f1' });
  assert.equal(rebuilt.costSource, 'reported');
  assert.equal(rebuilt.totalCostUsd, 0.2);
});

test('agrupa la factura mensual por familia, integrante y sesión', () => {
  const entries = [
    baseEntry(),
    baseEntry({ memberUid: 'u2', memberName: 'Luis', memberEmail: 'luis@example.com', sessionId: 'session-2', totalCostUsd: 0.2, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, workflowExecutions: 0, workflowExecutionFeeUsd: 0, inputRateUsdPerMillion: 0, cachedInputRateUsdPerMillion: 0, outputRateUsdPerMillion: 0 }),
    baseEntry({ occurredAt: '2026-11-15T12:00:00.000Z', sessionId: 'session-november' }),
    baseEntry({ familyId: 'f2', sessionId: 'session-other-family' })
  ];
  const bill = Billing.buildMonthlyBill(entries, {
    familyId: 'f1',
    familyName: 'Familia Uno',
    period: '2026-12',
    generatedAt: '2026-12-31T00:00:00.000Z',
    members: [
      { uid: 'u1', displayName: 'Ana', email: 'ana@example.com', role: 'admin', active: true },
      { uid: 'u2', displayName: 'Luis', email: 'luis@example.com', role: 'reader', active: true }
    ]
  });
  assert.equal(bill.status, 'draft');
  assert.equal(bill.totals.entryCount, 2);
  assert.equal(bill.totals.sessionCount, 2);
  assert.equal(bill.totals.memberCount, 2);
  assert.equal(bill.members[0].entryCount, 1);
  assert.equal(bill.members[1].costAdjustmentUsd, 0.2);
  assert.equal(bill.totals.totalCostUsd, 0.301525);
  assert.equal(bill.entries.some(entry => entry.familyId === 'f2'), false);
  assert.equal(bill.entries.some(entry => entry.month === '2026-11'), false);
  assert.match(Billing.billToMarkdown(bill), /Familia Uno/);
  assert.match(Billing.billToMarkdown(bill), /Luis/);
  assert.equal(Billing.billFileName(bill, 'md'), 'facturacion-f1-2026-12.md');
});

test('rechaza datos que puedan distorsionar el ledger', () => {
  assert.throws(() => Billing.normalizeEntry(baseEntry({ cachedInputTokens: 13000 }), { familyId: 'f1' }), /cachedInputTokens/);
  assert.throws(() => Billing.normalizeEntry(baseEntry({ month: '2026-11' }), { familyId: 'f1' }), /month/);
  assert.throws(() => Billing.normalizeEntry(baseEntry({ familyId: 'f2' }), { familyId: 'f1' }), /familyId/);
  assert.throws(() => Billing.normalizeEntry(baseEntry({ sessionId: '' }), { familyId: 'f1' }), /sessionId/);
});

function firebaseMock() {
  const documents = new Map();
  const clone = value => JSON.parse(JSON.stringify(value));
  let sequence = 0;
  const docRef = path => ({
    id: path.split('/').pop(),
    collection: name => colRef(path + '/' + name),
    get: async () => ({ id: path.split('/').pop(), exists: documents.has(path), data: () => clone(documents.get(path)) }),
    set: async value => { documents.set(path, clone(value)); },
    update: async patch => { documents.set(path, Object.assign({}, documents.get(path), clone(patch))); }
  });
  const colRef = path => ({
    doc: id => docRef(path + '/' + id),
    add: async value => {
      const id = 'entry-' + (++sequence);
      await docRef(path + '/' + id).set(value);
      return { id };
    },
    where: (field, operator, expected) => ({
      get: async () => ({
        docs: Array.from(documents.entries())
          .filter(([key, value]) => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1 && operator === '==' && value[field] === expected)
          .map(([key, value]) => ({ id: key.split('/').pop(), data: () => clone(value) }))
      })
    })
  });
  const firestore = () => ({ collection: name => colRef(name) });
  firestore.FieldValue = { serverTimestamp: () => 'server-timestamp' };
  return { firestore };
}

test('el repositorio aísla familias, guarda borradores y permite revisión', async () => {
  const firebase = firebaseMock();
  const repo = BillingRepo.create({ firebase, fid: 'f1', uid: 'admin-1', Billing });
  const entry = await repo.addEntry(baseEntry({ id: 'usage-1' }), {
    familyId: 'f1',
    familyName: 'Familia Uno',
    member: { uid: 'u1', displayName: 'Ana', email: 'ana@example.com', role: 'admin' }
  });
  assert.equal(entry.id, 'usage-1');
  const repeated = await repo.addEntry(baseEntry({ id: 'usage-1' }), {
    familyId: 'f1',
    familyName: 'Familia Uno',
    member: { uid: 'u1', displayName: 'Ana', email: 'ana@example.com', role: 'admin' }
  });
  assert.equal(repeated.id, 'usage-1');
  assert.equal((await repo.listEntries('2026-12')).length, 1);
  assert.equal((await repo.listEntries('2026-11')).length, 0);
  const bill = Billing.buildMonthlyBill(await repo.listEntries('2026-12'), {
    familyId: 'f1', familyName: 'Familia Uno', period: '2026-12', members: [{ uid: 'u1', displayName: 'Ana' }]
  });
  const saved = await repo.saveDraft(bill);
  assert.equal(saved.status, 'draft');
  await repo.addEntry(baseEntry({ id: 'usage-2', memberUid: 'u2', memberName: 'Luis', memberEmail: 'luis@example.com', sessionId: 'session-2' }), {
    familyId: 'f1',
    familyName: 'Familia Uno',
    member: { uid: 'u2', displayName: 'Luis', email: 'luis@example.com', role: 'reader' }
  });
  const updatedBill = Billing.buildMonthlyBill(await repo.listEntries('2026-12'), {
    familyId: 'f1', familyName: 'Familia Uno', period: '2026-12', members: [{ uid: 'u1', displayName: 'Ana' }, { uid: 'u2', displayName: 'Luis' }]
  });
  const regenerated = await repo.saveDraft(updatedBill);
  assert.equal(regenerated.entries.length, 2);
  assert.equal(regenerated.totals.entryCount, 2);
  const reviewed = await repo.markReviewed('2026-12');
  assert.equal(reviewed.status, 'reviewed');
  assert.equal(reviewed.reviewedBy, 'admin-1');
  await assert.rejects(() => repo.saveDraft(updatedBill), /revisada/);
});
