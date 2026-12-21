// Pruebas del núcleo de la Contabilidad. Ejecutar: node --test test/conta.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Core = require('../js/conta/core.js');
const PC = require('../js/conta/plan-core.js');
const Parser = require('../js/conta/parser-bac.js');

const D0 = () => Core.estadoVacio();

test('convertirAUsd redondea y respeta la tasa de la familia', () => {
  const aj = Core.ajustesCompletos({ tasa_usd_crc: 500 });
  assert.equal(Core.convertirAUsd(5000, 'CRC', 0, aj), 10);
  assert.equal(Core.convertirAUsd(5000, 'CRC', 400, aj), 12.5);
  assert.equal(Core.convertirAUsd(10, 'EUR', 0, aj), 10.8);
  assert.equal(Core.convertirAUsd(7.456, 'USD', 0, aj), 7.46);
});

test('formateador muestra colones y dólares con el mismo dato en USD', () => {
  const c = Core.formateador('CRC', 500), u = Core.formateador('USD', 500);
  assert.match(c.m(2), /₡1\D?000/);
  assert.match(u.m(2), /US\$2$/);
  assert.equal(c.desdeMoneda(1000), 2);
  assert.match(c.m(-2), /^−/);
});

test('ingresos: recurrentes cuentan desde el corte y esporádicos solo su mes', () => {
  const D = D0();
  D.ingresos = [
    { persona: 'Ana', tipo: 'recurrente', monto_usd: 100 },
    { persona: 'Ana', tipo: 'esporadico', mes: '2026-11', monto_usd: 50 },
    { persona: 'Beto', tipo: 'recurrente', monto_usd: 30, desde: '2026-12' }
  ];
  D.ingresoDesde = '2026-10';
  assert.equal(Core.ingresoTotalMes(D, '2026-09'), 0);          // antes del corte
  assert.equal(Core.ingresoTotalMes(D, '2026-10'), 100);
  assert.equal(Core.ingresoTotalMes(D, '2026-11'), 150);
  assert.equal(Core.ingresoTotalMes(D, '2026-12'), 130);
  assert.equal(Core.ingresoPersonaMes(D, 'Ana', '2026-11'), 150);
});

test('ahorros: semana x4, año /12', () => {
  assert.equal(Core.ahorroMensualUsd({ monto_usd: 20, veces: 3, cada: 'semana' }), 240);
  assert.equal(Core.ahorroMensualUsd({ monto_usd: 120, veces: 1, cada: 'anio' }), 10);
});

test('resumenMes ignora movimientos borrados y suma por categoría', () => {
  const D = D0();
  D.tx = [
    { mes: '2026-11', monto_usd: 10, categoria: 'A', persona: 'Ana' },
    { mes: '2026-11', monto_usd: 5, categoria: 'A', persona: 'Beto' },
    { mes: '2026-11', monto_usd: 99, categoria: 'B', persona: 'Ana', borrado: true },
    { mes: '2026-10', monto_usd: 1, categoria: 'B', persona: 'Ana' }
  ];
  const r = Core.resumenMes(D, '2026-11', PC);
  assert.equal(r.gasto, 15);
  assert.deepEqual(r.porCat, { A: 15 });
  assert.equal(r.balance, -15);
});

test('categorías aprendidas: gana la más reciente y se ignora Otros', () => {
  const D = D0();
  D.tx = [
    { fecha: '2026-01-01', descripcion: 'PANADERIA LUNA 12345', categoria: 'Otros' },
    { fecha: '2026-02-01', descripcion: 'PANADERIA LUNA 99999', categoria: 'Comida' },
    { fecha: '2026-03-01', descripcion: 'PANADERIA LUNA 55555', categoria: 'Antojos' }
  ];
  assert.equal(Core.construirAprendidas(D).get(Core.normDesc('PANADERIA LUNA 777')), 'Antojos');
});

test('CSV: separadores, fechas ambiguas y errores', () => {
  assert.equal(Core.parsearFecha('05/11/2026'), '2026-11-05');   // ambigua → día/mes
  assert.equal(Core.parsearFecha('11/25/2026'), '2026-11-25');
  assert.equal(Core.parsearFecha('31/02/2026'), null);
  const csv = 'fecha;persona;descripcion;categoria;moneda;monto\n15/11/2026;ana;Colegio;Educación;CRC;195000\n99/99/2026;;x;;USD;-1';
  const p = Core.mapearCsv(Core.parsearCsv(csv));
  const ctx = { personas: ['Ana'], aj: Core.ajustesCompletos({ tasa_usd_crc: 500 }) };
  const ok = Core.filaAGasto(p.columnas, p.filas[0], ctx), mal = Core.filaAGasto(p.columnas, p.filas[1], ctx);
  assert.deepEqual(ok.errores, []);
  assert.equal(ok.datos.persona, 'Ana');
  assert.equal(ok.datos.monto_usd, 390);
  assert.equal(ok.datos.mes, '2026-11');
  assert.ok(mal.errores.length >= 3);
});

test('proveedor: "A Y A" ≡ "AYA" y no coincide dentro de otra palabra', () => {
  assert.ok(Core.provCoincide('A Y A PAR 123', Core.provCompacto('aya')));
  assert.ok(!Core.provCoincide('GUACAMAYA SA', Core.provCompacto('aya')));
  const D = D0();
  D.tx = [{ descripcion: 'UBER TRIP', mes: '2026-09', fecha: '2026-09-02', monto_usd: 10 }, { descripcion: 'UBER TRIP', mes: '2026-11', fecha: '2026-11-02', monto_usd: 20 }];
  const { txs } = Core.proveedorFiltrar(D, { q: 'uber' });
  const R = Core.proveedorResumen(txs);
  assert.equal(R.serie.length, 3);                // octubre sin cobro = 0
  assert.equal(R.mesesSinCobro, 1);
  assert.equal(R.total, 30);
});

test('id de transacción: determinista y distingue filas idénticas por posición', async () => {
  const t = { tarjeta: '1', referencia: '2', fecha: '2026-01-01', descripcion: 'X', moneda: 'USD', monto: 5 };
  assert.equal(await Core.txId(t, 0), await Core.txId(t, 0));
  assert.notEqual(await Core.txId(t, 0), await Core.txId(t, 1));
  assert.equal((await Core.txId(t, 0)).length, 20);
});

test('presupuesto 2027: pagos, reserva y proyección', () => {
  const p = { id: 'a', nombre: 'Seguro', categoria: 'Seguros', frecuencia: 'anual', mes: 6, monto: 1200, desde: 1 };
  assert.equal(PC.totalProyecto(p), 1200);
  const r = PC.reserva(p);
  assert.equal(Math.round(PC.suma(r.cuotas)), 1200);
  assert.equal(r.faltantes.length, 0);
  const plan = { categorias: { Comida: 100 }, proyectos: [p], vinculos: {} };
  const s = PC.seguimiento(plan, [{ _id: '1', mes: '2027-01', categoria: 'Comida', monto_usd: 80 }], 1);
  assert.equal(s.realRegular, 80);
  assert.equal(s.planRegular, 100);
});

test('parser BAC: lee una transacción por línea y asigna persona por tarjeta', () => {
  const txt = ['Estado de cuenta: NOV-2026', 'B) Detalle de compras del periodo', '******9704   ANA ROJAS',
    '123456789012  05-NOV-26  AUTO MERCADO SABANA  CRI  CRC  45,000.00', 'Total de compras del periodo'].join('\n');
  const aj = Core.ajustesCompletos({ personas: { 9704: 'Ana' }, tasa_usd_crc: 500 });
  const r = Parser.parseBacFromPdfjs(txt, { personas: aj.personas, categorias: aj.categorias, otros_nombre: 'Otros', tasa_usd_crc: 500, tasa_eur_usd: 1.08 });
  assert.equal(r.transacciones.length, 1);
  const t = r.transacciones[0];
  assert.equal(t.persona, 'Ana'); assert.equal(t.fecha, '2026-11-05'); assert.equal(t.monto_usd, 90); assert.equal(t.categoria, 'Supermercado');
});
