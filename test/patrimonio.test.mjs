import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Patrimonio = require('../js/project-options.js');

test('activos y pasivos convierten CRC y USD sin perder la moneda original', () => {
  assert.equal(Patrimonio.currencyOf({ currency: 'USD' }), 'USD');
  assert.equal(Patrimonio.currencyOf({ cur: 'usd' }), 'USD');
  assert.equal(Patrimonio.currencyOf({ moneda: 'CRC' }), 'CRC');
  assert.equal(Patrimonio.toCRC(100, 'USD', 500), 50000);
  assert.equal(Patrimonio.toCRC(100, 'CRC', 500), 100);
  assert.equal(Patrimonio.fromCRC(50000, 'USD', 500), 100);
  assert.equal(Patrimonio.convert(100, 'USD', 'CRC', 500), 50000);
  assert.equal(Patrimonio.convert(50000, 'CRC', 'USD', 500), 100);
});

test('los campos heredados y los campos de Gestion son compatibles', () => {
  const legacy = { n: 'Casa', cat: 'Inmuebles', val: 200, bal: 50, pay: 5 };
  const managed = { name: 'Casa Gestion', category: 'Inmuebles', value: 300, balance: 60, payment: 6, notes: 'Revisar escritura' };
  assert.equal(Patrimonio.nameOf(legacy), 'Casa');
  assert.equal(Patrimonio.categoryOf(legacy), 'Inmuebles');
  assert.equal(Patrimonio.nameOf(managed), 'Casa Gestion');
  assert.equal(Patrimonio.categoryOf(managed), 'Inmuebles');
  assert.equal(Patrimonio.notesOf(managed), 'Revisar escritura');
  assert.equal(Patrimonio.firstValue(managed, ['val', 'value'], 0), 300);
  assert.equal(Patrimonio.firstValue(managed, ['bal', 'balance'], 0), 60);
  assert.equal(Patrimonio.firstValue(managed, ['pay', 'payment'], 0), 6);
});

test('las categorias personalizadas aparecen una sola vez en la lista', () => {
  const options = Patrimonio.categoryOptions('activos', [
    { cat: 'Inmuebles' },
    { category: 'Personalizada' },
    { cat: '__proto__' },
    { cat: 'Personalizada' }
  ]);
  assert.ok(options.includes('Inmuebles'));
  assert.ok(options.includes('Personalizada'));
  assert.ok(options.includes('__proto__'));
  assert.equal(new Set(options).size, options.length);
  assert.ok(Patrimonio.categoryOptions('pasivos').includes('Hipoteca'));
});

test('el historial admite mantenimientos y hereda la moneda del activo', () => {
  const asset = { currency: 'USD', mantenimientos: [{ monto: 10, moneda: 'CRC' }, { amount: 20 }] };
  assert.equal(Patrimonio.logsOf(asset).length, 2);
  assert.equal(Patrimonio.logCurrency(asset.mantenimientos[0], asset), 'CRC');
  assert.equal(Patrimonio.logCurrency(asset.mantenimientos[1], asset), 'USD');
  assert.equal(Patrimonio.toCRC(Patrimonio.firstValue(asset.mantenimientos[1], ['cost', 'monto', 'amount'], 0), Patrimonio.logCurrency(asset.mantenimientos[1], asset), 500), 10000);
});

test('los metadatos nuevos se leen con alias y no reemplazan los campos heredados', () => {
  const asset = {
    n: 'Casa', cat: 'Inmuebles', cost: 1000, val: 900,
    fechaAdquisicion: '2020-02-03', ubicacion: 'Bodega',
    numeroActivo: 'ACT-001', codigoBarras: '7501234567890', codigoQR: 'qr-casa'
  };
  assert.equal(Patrimonio.acquisitionDateOf(asset), '2020-02-03');
  assert.equal(Patrimonio.locationOf(asset), 'Bodega');
  assert.equal(Patrimonio.assetNumberOf(asset), 'ACT-001');
  assert.equal(Patrimonio.barcodeOf(asset), '7501234567890');
  assert.equal(Patrimonio.qrOf(asset), 'qr-casa');
  assert.equal(asset.n, 'Casa');
  assert.equal(asset.val, 900);
  for (const section of ['activos', 'pasivos']) {
    const keys = Patrimonio.SCHEMAS[section].map(field => field.key);
    for (const key of ['n', 'cat', 'acquisitionDate', 'location', 'assetNumber', 'barcode', 'qr', 'currency', 'notes']) {
      assert.ok(keys.includes(key), section + ' debe conservar/agregar ' + key);
    }
  }
  assert.ok(Patrimonio.SCHEMAS.activos.some(field => field.key === 'usefulLife'));
});

test('la depreciacion lineal respeta la vida util y no supera el costo', () => {
  const asset = { cost: 1000, acquisitionDate: '2024-01-01', usefulLife: 5 };
  const partial = Patrimonio.depreciationOf(asset, '2025-01-01');
  assert.equal(partial.calculable, true);
  assert.equal(partial.annual, 200);
  assert.ok(partial.accumulated > 0 && partial.accumulated < 1000);
  assert.ok(partial.bookValue > 0 && partial.bookValue < 1000);
  const capped = Patrimonio.depreciationOf(asset, '2030-01-01');
  assert.equal(capped.accumulated, 1000);
  assert.equal(capped.bookValue, 0);
  const missingLife = Patrimonio.depreciationOf({ cost: 1000, acquisitionDate: '2024-01-01' }, '2025-01-01');
  assert.equal(missingLife.calculable, false);
  assert.equal(missingLife.bookValue, null);
  const future = Patrimonio.depreciationOf({ cost: 1000, acquisitionDate: '2030-01-01', usefulLife: 5 }, '2024-01-01');
  assert.equal(future.accumulated, 0);
  assert.equal(future.bookValue, 1000);
});
