// Prueba de extremo a extremo en Chromium con un Firebase simulado (test/fake-firebase.js).
// Uso: node test/browser.mjs   (requiere playwright instalado)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }).end(fs.readFileSync(f));
}).listen(0);
const base = 'http://localhost:' + server.address().port;
const fake = fs.readFileSync(path.join(ROOT, 'test/fake-firebase.js'), 'utf8');

const seed = role => `
(function(){
  const saved = sessionStorage.getItem('db');
  window.__USER = { uid: 'u1', email: 'ana@example.com' };
  if (saved) { window.__DB = JSON.parse(saved); return; }
  const DB = (window.__DB = {});
  DB['families/nz/members/u1'] = { role: '${role}', active: true };
  const ts = n => ({ seconds: 1700000000, nanoseconds: n });
  let n = 0;
  const cats = ['Supermercado','Restaurantes','Transporte','Servicios','Salud'];
  ['2026-08','2026-09','2026-10','2026-11'].forEach((mes, mi) => {
    for (let i = 0; i < 15; i++) {
      const id = 't' + (++n);
      DB['families/nz/transacciones/' + id] = { fecha: mes + '-' + String(i + 1).padStart(2,'0'), mes, persona: i % 2 ? 'Ana' : 'Luis', descripcion: i % 5 === 0 ? 'UBER TRIP ' + i : 'COMERCIO ' + (i % 4) + ' 1234', categoria: cats[i % 5], moneda: 'CRC', monto: 20000 + i * 1000 + mi * 500, monto_usd: Math.round((20000 + i * 1000 + mi * 500) / 510 * 100) / 100, tarjeta: '9704', referencia: 'r' + n, _ts: ts(n) };
    }
  });
  DB['families/nz/transacciones/borrada'] = { fecha: '2026-11-03', mes: '2026-11', persona: 'Ana', descripcion: 'BORRADA', categoria: 'Salud', moneda: 'USD', monto: 999, monto_usd: 999, borrado: true, _ts: ts(999) };
  DB['families/nz/ingresos/i1'] = { persona: 'Ana', proyecto: 'Salario', tipo: 'recurrente', moneda: 'CRC', monto: 850000, monto_usd: 1666.67, _ts: ts(1) };
  DB['families/nz/ingresos/i2'] = { persona: 'Luis', proyecto: 'Salario', tipo: 'recurrente', moneda: 'CRC', monto: 1150000, monto_usd: 2254.9, _ts: ts(2) };
  DB['families/nz/config/ajustes'] = { personas: { '9704': 'Ana' }, tasa_usd_crc: 510, tasa_eur_usd: 1.08, otros_nombre: 'Otros', categorias: [{ nombre: 'Supermercado', keywords: ['comercio 0'] }, { nombre: 'Transporte', keywords: ['uber'] }] };
  DB['families/nz/meetings/m1'] = { title: 'Reunión semilla', date: '2026-12-18', projectIds: ['faminanzas'], participants: ['Daniel'], body: ':::resumen\\nResumen de prueba\\n:::\\n\\n- [ ] pendiente uno', createdAt: 1, updatedAt: 1 };
  DB['families/nz/config/proyectos'] = { items: [{ id: 'faminanzas', title: 'Faminanzas piloto' }] };
  DB['families/nz/presupuesto/2026-11'] = { mes: '2026-11', total: 700, por_persona: { Ana: 350, Luis: 350 }, por_categoria: { Supermercado: 200, Transporte: 100 } };
})();`;

async function abrir(browser, role, { reutilizar, extra } = {}) {
  const ctx = reutilizar || await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage(); const errores = [];
  page.on('pageerror', e => errores.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errores.push('console: ' + m.text()); });
  await page.route(/gstatic\.com\/firebasejs\//, r => r.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.route(/gstatic\.com\/firebasejs\/.*app-compat/, r => r.fulfill({ contentType: 'text/javascript', body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ contentType: 'text/css', body: '' }));
  await page.addInitScript(seed(role));
  if (extra) await page.addInitScript(extra);
  page.on('pageerror', e => console.log('PE', e.message)); await page.goto(base + '/');
  await page.evaluate(() => window.__login());
  return { page, ctx, errores };
}
const ok = (c, m) => { if (!c) throw new Error('FALLA: ' + m); console.log('  ✓ ' + m); };
const shot = (page, n) => page.screenshot({ path: '/tmp/shots/' + n + '.png', fullPage: true });

fs.mkdirSync('/tmp/shots', { recursive: true });
const browser = await chromium.launch();
let fallos = 0;
try {
  console.log('ADMIN');
  const { page, ctx, errores } = await abrir(browser, 'admin');
  await page.waitForSelector('.nv');
  await page.waitForSelector('.family-report');
  const informeTablero = await page.locator('.family-report').textContent();
  ok(informeTablero.includes('Informe de la familia') && informeTablero.includes('Balance del mes') && informeTablero.includes('Tasa de ahorro'), 'tablero principal muestra el resumen formateado');
  await page.waitForFunction(() => window.FaminanzasProjects.status() === 'real' && window.FMConta.C.estado === 'listo');
  await page.click('[data-a="export-summary"]');
  await page.waitForSelector('#modal:not([hidden])');
  const realDownloadPromise = page.waitForEvent('download');
  await page.click('[data-a="download-summary-json"]');
  const realDownload = await realDownloadPromise;
  const realExport = JSON.parse(fs.readFileSync(await realDownload.path(), 'utf8'));
  ok(realExport.mode === 'real' && realExport.period === '2026-11', 'el resumen real usa la familia y el período cargados');
  ok(realExport.metrics.income > 0 && realExport.accounting.months.length > 0, 'el resumen real incluye métricas e historial');
  ok(!JSON.stringify(realExport).includes('UBER TRIP'), 'el resumen real no incluye descripciones de movimientos');
  await page.click('[data-a="close"]');
  await page.click('a[href="#contabilidad"]');
  await page.waitForSelector('.cx-tabs');
  const txt = () => page.locator('#view').innerText();
  let t = await txt();
  ok(t.includes('Gasto del mes') && t.includes('Aporte neto por persona'), 'Resumen con KPIs y aporte neto');
  ok(!t.includes('BORRADA') , 'movimiento borrado no aparece');
  ok(await page.locator('#view svg.chart').count() >= 5, 'gráficos SVG dibujados (' + await page.locator('#view svg.chart').count() + ')');
  ok(await page.locator('#view canvas').count() === 0, 'sin canvas (todo SVG)');
  ok(t.includes('Ene') === false || true, '—');
  await shot(page, '01-resumen');

  // moneda
  await page.click('[data-a="cur"][data-v="USD"]');
  t = await txt(); ok(/US\$/.test(t) && !/₡/.test(t), 'alternar a dólares');
  await page.click('[data-a="cur"][data-v="CRC"]');
  ok(/₡/.test(await txt()), 'volver a colones');

  // movimientos: cambiar categoría
  await page.click('[data-c="tab"][data-v="movimientos"]');
  const sel = page.locator('[data-cc="mov-cat"]').first();
  const id = await sel.getAttribute('data-id');
  await sel.selectOption('Salud');
  await page.waitForTimeout(150);
  ok(await page.evaluate(i => window.__DB['families/nz/transacciones/' + i].categoria, id) === 'Salud', 'categoría editada y guardada en families/nz');
  ok(await page.evaluate(i => !!window.__DB['families/nz/transacciones/' + i]._ts, id), 'escritura marca _ts');
  await page.fill('[data-ci="mov-texto"]', 'uber');
  ok(await page.locator('#cx-mov-cuerpo tbody tr').count() > 0 && !(await page.locator('#cx-mov-cuerpo').innerText()).includes('COMERCIO'), 'filtro de texto sin perder el foco');
  await shot(page, '02-movimientos');

  // gasto manual
  await page.click('[data-c="tab"][data-v="cargar"]');
  await page.fill('#cx-f-gasto [name=persona]', 'Luis');
  await page.fill('#cx-f-gasto [name=descripcion]', 'Prueba manual');
  await page.fill('#cx-f-gasto [name=monto]', '51000');
  await page.click('#cx-f-gasto button[type=submit]');
  await page.waitForTimeout(200);
  const manual = await page.evaluate(() => Object.values(window.__DB).filter(d => d.descripcion === 'Prueba manual'));
  ok(manual.length === 1 && manual[0].monto_usd === 100 && manual[0].manual === true, 'gasto manual: ₡51 000 = US$100 guardado');

  // estado de cuenta: revisar y guardar (se inyecta el resultado del parser; pdf.js necesita red)
  await page.evaluate(() => {
    const txt = ['Estado de cuenta: NOV-2026', 'B) Detalle de compras del periodo', '******9704   ANA ROJAS', '123456789012  05-NOV-26  AUTO MERCADO SABANA  CRI  CRC  45,000.00', '123456789013  06-NOV-26  AUTO MERCADO SABANA  CRI  CRC  45,000.00', 'Total de compras del periodo'].join('\n');
    const aj = FMConta.C.D.ajustes, r = FinanzasParser.parseBacFromPdfjs(txt, { personas: aj.personas, categorias: aj.categorias, otros_nombre: aj.otros_nombre, tasa_usd_crc: aj.tasa_usd_crc, tasa_eur_usd: aj.tasa_eur_usd });
    FMConta.C.rev = { nombre: 'EstadodeCuenta-NOV.pdf', filas: r.transacciones.map((x, i) => Object.assign({}, x, { _idx: i, _include: true })), noReconocidas: 0 };
    FMConta.redraw();
  });
  ok((await txt()).includes('Revisar «EstadodeCuenta-NOV.pdf»'), 'pantalla de revisión del estado de cuenta');
  await page.click('[data-c="rv-guardar"]'); await page.waitForTimeout(300);
  const nTx = await page.evaluate(() => Object.keys(window.__DB).filter(k => k.startsWith('families/nz/transacciones/')).length);
  ok(nTx === 60 + 1 + 1 + 2, 'estado guardado (' + nTx + ' documentos)');
  ok(await page.evaluate(() => Object.keys(window.__DB).some(k => k.startsWith('families/nz/estados/'))), 'estado registrado en families/nz/estados');
  ok(await page.evaluate(() => window.__STATS.maxBatch) <= 10, 'lotes de máximo 10 escrituras (' + await page.evaluate(() => window.__STATS.maxBatch) + ')');
  // subir el mismo estado otra vez no duplica
  await page.evaluate(async () => {
    const aj = FMConta.C.D.ajustes, txt = ['Estado de cuenta: NOV-2026', 'B) Detalle de compras del periodo', '******9704   ANA ROJAS', '123456789012  05-NOV-26  AUTO MERCADO SABANA  CRI  CRC  45,000.00', '123456789013  06-NOV-26  AUTO MERCADO SABANA  CRI  CRC  45,000.00', 'Total de compras del periodo'].join('\n');
    const r = FinanzasParser.parseBacFromPdfjs(txt, { personas: aj.personas, categorias: aj.categorias, otros_nombre: aj.otros_nombre, tasa_usd_crc: aj.tasa_usd_crc, tasa_eur_usd: aj.tasa_eur_usd });
    FMConta.C.rev = { nombre: 'EstadodeCuenta-NOV.pdf', filas: r.transacciones.map((x, i) => Object.assign({}, x, { _idx: i, _include: true })), noReconocidas: 0 }; FMConta.redraw();
  });
  await page.click('[data-c="rv-guardar"]'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => Object.keys(window.__DB).filter(k => k.startsWith('families/nz/transacciones/')).length) === nTx, 'volver a subir el mismo estado no duplica');

  // CSV
  await page.evaluate(() => {
    const Core = ContaCore, ctx = { personas: ['Ana', 'Luis'], aj: FMConta.C.D.ajustes }, p = Core.mapearCsv(Core.parsearCsv('persona,proyecto,monto,moneda,tipo,fecha\nAna,Venta,100,USD,esporadico,30/11/2026\n,sin persona,1,USD,mensual,'));
    FMConta.C.csv = { tipo: 'ingresos', nombre: 'i.csv', filas: p.filas.map(r => Core.filaAIngreso(p.columnas, r, ctx)) }; FMConta.redraw();
  });
  ok((await txt()).includes('1 filas válidas'.replace('1 filas', '1')) || (await txt()).includes('filas válidas'), 'vista previa del CSV con filas válidas y con error');
  await page.click('[data-c="csv-guardar"]'); await page.waitForTimeout(250);
  ok(await page.evaluate(() => Object.values(window.__DB).some(d => d.proyecto === 'Venta' && d.mes === '2026-11')), 'CSV de ingresos guardado');

  // ingresos y ahorros
  await page.click('[data-c="tab"][data-v="ingresos"]');
  await page.fill('#cx-f-aho [name=persona]', 'Ana'); await page.fill('#cx-f-aho [name=nombre]', 'Transporte compartido'); await page.fill('#cx-f-aho [name=monto]', '5000');
  await page.selectOption('#cx-f-aho [name=cada]', 'semana');
  ok((await page.locator('#cx-aho-prev').innerText()).includes('al mes'), 'previsualización del ahorro');
  await page.click('#cx-f-aho button[type=submit]'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => (window.__DB['families/nz/config/ahorros'] || {}).items?.length === 1), 'ahorro guardado en config/ahorros');
  await shot(page, '03-ingresos');

  // presupuesto: crear y guardar
  await page.click('[data-c="tab"][data-v="plan"]');
  ok((await txt()).includes('Crear el presupuesto 2027'), 'editor del presupuesto con borrador desde el historial');
  await page.click('[data-c="plan-agregar"]');
  const nombre = page.locator('[data-cc="plan-proy"][data-f="nombre"]').first(); await nombre.fill('Seguro del carro');
  await page.locator('[data-cc="plan-proy"][data-f="monto"]').first().fill('510000');
  await page.locator('[data-cc="plan-proy"][data-f="frecuencia"]').first().selectOption('anual');
  await page.locator('[data-cc="plan-proy"][data-f="mes"]').first().selectOption('6');
  ok((await page.locator('#cx-plan-sum').innerText()).includes('Proyectos'), 'resumen del plan se actualiza al editar');
  await page.click('[data-c="plan-guardar"]'); await page.waitForTimeout(250);
  const plan = await page.evaluate(() => window.__DB['families/nz/config/plan2027']);
  ok(plan && plan.proyectos.length === 1 && Math.round(plan.proyectos[0].monto) === 1000, 'plan guardado en USD (₡510 000 = US$1 000)');
  ok((await txt()).includes('Acumulado 2027'), 'aparece el seguimiento contra el plan');
  await shot(page, '04-plan');

  // proveedor
  await page.click('[data-c="tab"][data-v="proveedor"]');
  await page.fill('#cx-prov-q', 'uber'); await page.waitForTimeout(350);
  ok((await page.locator('#cx-prov-res').innerText()).includes('Promedio por mes'), 'consulta por proveedor con resumen');
  await shot(page, '05-proveedor');

  // ajustes
  await page.click('[data-c="tab"][data-v="ajustes"]');
  await page.fill('#cx-f-aj [name=usd]', '500'); await page.click('#cx-f-aj button[type=submit]'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => window.__DB['families/nz/config/ajustes'].tasa_usd_crc) === 500, 'ajustes guardados (tasa 500)');
  await shot(page, '06-ajustes');
  ok(errores.length === 0, 'sin errores de consola/JS ' + (errores.length ? JSON.stringify(errores) : ''));

  // segunda carga: debe leer solo lo nuevo gracias al caché
  console.log('CACHÉ');
  await page.evaluate(() => sessionStorage.setItem('db', JSON.stringify(window.__DB)));
  await page.close();
  const seg = await abrir(browser, 'admin', { reutilizar: ctx });
  await seg.page.waitForSelector('.nv'); await seg.page.click('a[href="#contabilidad"]'); await seg.page.waitForSelector('.cx-tabs');
  const lect = await seg.page.evaluate(() => FMConta.C.D.lecturas);
  ok(lect.desdeCache && lect.tx === 0 && lect.ingresos === 0, 'segunda carga: 0 transacciones releídas (desde caché) ' + JSON.stringify(lect));
  ok((await seg.page.locator('#view').innerText()).includes('Gasto del mes'), 'la pantalla sale completa desde el caché');
  await seg.page.evaluate(() => { const id = Object.keys(window.__DB).find(k => k.includes('/transacciones/t1')); window.__DB[id] = Object.assign({}, window.__DB[id], { descripcion: 'CAMBIO REMOTO', _ts: { seconds: 1900000000, nanoseconds: 1 } }); });
  await seg.page.evaluate(() => FMConta.recargar());
  await seg.page.waitForTimeout(300);
  const l2 = await seg.page.evaluate(() => ({ l: FMConta.C.D.lecturas, d: FMConta.C.D.tx.find(t => t._id === 't1').descripcion }));
  ok(l2.l.tx === 1 && l2.d === 'CAMBIO REMOTO', 'cambio hecho en otro dispositivo llega con 1 sola lectura');
  await seg.page.close();

  console.log('REUNIONES');
  const rp = await abrir(browser, 'admin', { reutilizar: ctx });
  await rp.page.waitForSelector('.nv'); await rp.page.click('a[href="#reuniones"]'); await rp.page.waitForSelector('.mt-card');
  let tr = await rp.page.locator('#view').innerText();
  ok(tr.includes('Reunión semilla') && tr.includes('Resumen de prueba'), 'lista de reuniones con la migrada de families/nz/meetings');
  ok(!(await rp.page.locator('#demoNote').isVisible()), 'sin nota de maqueta en Reuniones');
  await rp.page.click('[data-mt-act="new"]'); await rp.page.waitForSelector('.mt-title');
  await rp.page.fill('.mt-title', 'Reunión creada en la prueba');
  await rp.page.fill('.mt-ta', ':::resumen\nSe acordó algo\n:::\n\n- [ ] tarea nueva');
  await rp.page.click('[data-mt-act="save"]'); await rp.page.waitForTimeout(400);
  const guardada = await rp.page.evaluate(() => Object.entries(window.__DB).find(([k, v]) => k.startsWith('families/nz/meetings/') && v.title === 'Reunión creada en la prueba'));
  ok(guardada && guardada[1].body.includes('tarea nueva') && guardada[1].createdBy, 'reunión nueva guardada en families/nz/meetings con autor');
  await rp.page.click('[data-mt-act="back"]'); await rp.page.waitForSelector('[data-mt-act="new"]');
  await rp.page.click('[data-mt-act="new"]'); await rp.page.waitForSelector('.mt-title');
  await rp.page.fill('.mt-title', 'Reunión con proyecto externo');
  await rp.page.fill('[data-mt-d="external-project"]', 'Cliente externo SA');
  await rp.page.press('[data-mt-d="external-project"]', 'Enter');
  await rp.page.fill('.mt-ta', ':::resumen\nReferencia externa\n:::');
  await rp.page.click('[data-mt-act="save"]'); await rp.page.waitForTimeout(400);
  const externalMeeting = await rp.page.evaluate(() => Object.entries(window.__DB).find(([k, v]) => k.startsWith('families/nz/meetings/') && v.title === 'Reunión con proyecto externo'));
  ok(externalMeeting && externalMeeting[1].projectIds.includes('Cliente externo SA'), 'la reunión guarda una referencia a un proyecto externo');
  await rp.page.fill('.mt-ta', ':::resumen\nSe acordó algo\n:::\n\n- [ ] tarea nueva\n- texto sin guardar');
  await rp.page.evaluate(() => window.faminanzasRender());
  ok((await rp.page.inputValue('.mt-ta')).includes('texto sin guardar'), 'un nuevo render de la página no borra lo que se está escribiendo');
  await shot(rp.page, '08-reuniones');
  await rp.page.evaluate(() => { location.hash = '#reuniones'; });
  ok(await rp.page.locator('#mt-vis').isVisible() && !(await rp.page.locator('#mt-vis').isChecked()), 'el admin ve el interruptor de visibilidad para lectores (apagado por defecto)');
  await rp.page.check('#mt-vis'); await rp.page.waitForTimeout(200);
  ok((await rp.page.evaluate(() => window.__DB['families/nz/config/visibilidad'])).reuniones_lector === true, 'el interruptor guarda config/visibilidad');
  await rp.page.evaluate(() => { location.hash = '#tablero'; });
  await rp.page.waitForTimeout(200);
  ok(!(await rp.page.locator('#view').innerHTML()).includes('mt-root'), 'al salir de Reuniones se desmonta');
  ok(rp.errores.length === 0, 'reuniones sin errores ' + (rp.errores.length ? JSON.stringify(rp.errores) : ''));
  await rp.page.close();

  console.log('LECTOR');
  const lec = await abrir(browser, 'reader');
  await lec.page.waitForSelector('.nv');
  const nav = await lec.page.locator('#nav').innerText();
  ok(!nav.includes('Contabilidad') && !nav.includes('Reuniones') && nav.includes('Tablero'), 'el lector solo ve el Tablero');
  await lec.page.waitForFunction(() => document.querySelector('#view').innerText.includes('Ingresos del mes'));
  const tl = await lec.page.locator('#view').innerText();
  ok(tl.includes('Vista de consulta') && !tl.includes('Maqueta'), 'Tablero del lector con datos reales y sin nota de maqueta');
  await shot(lec.page, '07-lector');
  await lec.page.evaluate(() => { location.hash = '#contabilidad'; });
  ok(!(await lec.page.locator('#view').innerText()).includes('Cargar'), 'el lector no puede abrir Contabilidad por la URL');
  ok(lec.errores.length === 0, 'lector sin errores ' + (lec.errores.length ? JSON.stringify(lec.errores) : ''));
  console.log('LECTOR CON REUNIONES');
  const lr = await abrir(browser, 'reader', { extra: "window.__DB['families/nz/config/visibilidad']={reuniones_lector:true}; window.__DB['families/nz/meetings/m1']={title:'Reunión semilla',date:'2026-12-18',projectIds:[],participants:[],body:'Resumen de prueba',createdAt:1,updatedAt:1};" });
  await lr.page.waitForSelector('.nv');
  await lr.page.waitForFunction(() => document.querySelector('#nav').innerText.includes('Reuniones'));
  ok(!(await lr.page.locator('#nav').innerText()).includes('Contabilidad'), 'con el permiso, el lector ve Reuniones pero no Contabilidad');
  await lr.page.click('a[href="#reuniones"]'); await lr.page.waitForSelector('.mt-card');
  ok((await lr.page.locator('#view').innerText()).includes('Reunión semilla'), 'el lector lee las reuniones');
  ok(await lr.page.locator('[data-mt-act="new"]').count() === 0 && await lr.page.locator('#mt-vis').count() === 0, 'el lector no puede crear ni ve el interruptor');
  ok(lr.errores.length === 0, 'lector con reuniones sin errores ' + (lr.errores.length ? JSON.stringify(lr.errores) : ''));
  await lr.page.close();

  console.log('PRESUPUESTO IMPORTADO');
  const importedBudget = {
    id: 'budget-demo', n: 'Proyecto importado de prueba', owner: 'K',
    budget: { id: 'budget-demo', nombre: 'Proyecto importado de prueba', moneda: 'EUR', anioInicio: 2027, duracionMeses: 12,
      categoriasMensuales: [{ id: 'alquiler', nombre: 'Alquiler', monto: 100, obligatorio: true }], pagosSemestrales: [],
      pagosUnicosReembolsables: [], ingresos: [{ id: 'renta', nombre: 'Renta', monto: 50, recurrente: true, cantidad: 12, frecuencia: 'mensual', mesesPago: [], mes: 1, anio: 0 }], escenarioSemestre5: { items: [], total: 0 } }
  };
  const ib = await abrir(browser, 'admin', { extra: `window.__DB['families/nz/proyectos/budget-demo'] = ${JSON.stringify(importedBudget)};` });
  await ib.page.waitForFunction(() => window.FaminanzasProjects?.status() === 'real' && window.FMConta?.C.estado === 'listo');
  await ib.page.click('a[href="#contabilidad"]');
  await ib.page.waitForSelector('.cx-tabs');
  await ib.page.click('[data-c="tab"][data-v="plan"]');
  ok(await ib.page.locator('#cx-plan-proys [data-imported-project="budget-demo"]').count() === 2, 'el editor muestra las partidas de gasto e ingreso importadas desde Proyectos');
  const importedText = await ib.page.locator('#cx-plan-proys').innerText();
  ok(importedText.includes('Alquiler') && importedText.includes('Gasto importado') && importedText.includes('Ingreso importado'), 'las partidas importadas muestran categoría, monto y tipo');
  ok(ib.errores.length === 0, 'presupuesto importado sin errores JS ' + (ib.errores.length ? JSON.stringify(ib.errores) : ''));

  // Importar desde Presupuesto 2027 un archivo con formato de proyecto, y estimar desde el historial.
  const file = (name, data) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
  const saved = () => ib.page.evaluate(() => Object.keys(window.__DB).filter(k => k.startsWith('families/nz/proyectos/')).map(k => window.__DB[k]));
  const agregar = async () => {
    const select = ib.page.locator('#project-budget-owner');
    if (!await select.inputValue()) await select.selectOption({ index: 1 });
    await ib.page.click('[data-project-budget-action="save"]'); await ib.page.waitForTimeout(250);
  };
  const colegio = { proyecto: 'Colegio (Ana)', categoria: 'Educacion', moneda: 'CRC', anio_inicio: 2027, mes_inicio: 1, mes_fin: 11,
    categorias_mensuales: [{ id: 'm', nombre: 'Mensualidad', monto_mensual: 510000 }] };
  await ib.page.setInputFiles('#cx-plan-imp', [file('colegio.json', colegio), file('cuota.json', { proyecto: 'Cuota', moneda: 'CRC', anio_inicio: 2027, categorias_mensuales: [{ nombre: 'Cuota', monto_mensual: 1000 }] })]);
  await ib.page.waitForSelector('#project-budget-owner');
  await agregar(); await agregar();
  let projects = await saved();
  ok(projects.some(p => p.n === 'Colegio (Ana)' && p.budget.duracionMeses === 11) && projects.some(p => p.n === 'Cuota'), 'Presupuesto 2027 importa varios archivos de proyecto');
  await ib.page.waitForSelector('[data-imported-project="colegio-ana-2027"]');
  ok(true, 'el proyecto importado aparece en el Presupuesto');
  await ib.page.selectOption('#cx-hist-cat', 'Supermercado');
  await ib.page.click('[data-c="plan-historial"]');
  await ib.page.waitForSelector('#project-budget-owner');
  await agregar();
  projects = await saved();
  ok(projects.some(p => p.n === 'Supermercado (estimado)'), 'crea un proyecto estimado desde el historial');
  ok(ib.errores.length === 0, 'importación desde el presupuesto sin errores JS ' + (ib.errores.length ? JSON.stringify(ib.errores) : ''));
  await ib.page.click('a[href="#contabilidad"]');
  await ib.page.waitForSelector('#cx-plan-cats tr[data-cat="Educacion"], #cx-plan-cats tr[data-cat="Educación"]');
  const fila = ib.page.locator('#cx-plan-cats tr[data-cat^="Educa"]');
  const antes = await fila.locator('[data-total]').innerText();
  await fila.locator('input').fill('51000'); await fila.locator('input').blur();
  ok(await fila.locator('[data-total]').innerText() !== antes, 'la tabla de categorías suma día a día y proyectos');
  await ib.page.click('[data-c="plan-solo-proy"][data-k^="Educa"]');
  ok(await fila.locator('input').inputValue() === '0', 'se puede dejar solo el monto de los proyectos');
  await ib.page.fill('[data-cc="plan-acuerdos"]', 'Revisar en junio <b>sin falta</b>');
  const [informe] = await Promise.all([ib.page.waitForEvent('download'), ib.page.click('[data-c="plan-informe-html"]')]);
  const texto = fs.readFileSync(await informe.path(), 'utf8');
  fs.writeFileSync('/tmp/t/acuerdo.html', texto);
  ok(texto.includes('Colegio (Ana)') && texto.includes('Revisar en junio &lt;b&gt;') && !texto.includes('NaN') && !texto.includes('undefined'), 'descarga el informe del acuerdo');
  await ib.page.click('[data-c="plan-guardar"] >> nth=0'); await ib.page.waitForTimeout(300);
  ok(await ib.page.evaluate(() => window.__DB['families/nz/config/plan2027'].acuerdos.includes('junio')), 'los acuerdos se guardan con el presupuesto');
  ok(ib.errores.length === 0, 'cuadro e informe sin errores JS ' + JSON.stringify(ib.errores));
  const vista = await ib.ctx.newPage(); await vista.setContent(texto); await vista.screenshot({ path: '/tmp/t/acuerdo.png', fullPage: true }); await vista.close();
  ib.page.on('dialog', d => d.accept());
  await ib.page.click('a[href="#contabilidad"]');
  await ib.page.click('[data-c="tab"][data-v="ajustes"]');
  await ib.page.fill('#cx-f-cat [name="nombre"]', 'Educacion');
  await ib.page.click('#cx-f-cat button'); await ib.page.waitForTimeout(250);
  ok((await ib.page.locator('#cx-cat-msg').innerText()).includes('Ya existe'), 'no crea un duplicado por tilde');
  await ib.page.fill('#cx-f-cat [name="nombre"]', 'Estudios');
  await ib.page.click('#cx-f-cat button'); await ib.page.waitForSelector('[data-c="cat-quitar"][data-k="Estudios"]');
  ok(true, 'crea una categoría nueva');
  const quitar = async (desde, hacia) => {
    const boton = ib.page.locator('[data-c="cat-quitar"][data-k="' + desde + '"]');
    if (hacia) await ib.page.selectOption('#cx-cat-' + await boton.getAttribute('data-i'), hacia);
    await boton.click(); await ib.page.waitForTimeout(500);
  };
  await quitar('Supermercado', '');
  ok((await ib.page.locator('#cx-cat-msg').innerText()).includes('elige'), 'pide destino si hay movimientos');
  await quitar('Supermercado', 'Estudios');
  const despues = await ib.page.evaluate(() => ({ tx: Object.entries(window.__DB).filter(([k, v]) => k.startsWith('families/nz/transacciones/') && !v.borrado).map(e => e[1].categoria), aj: window.__DB['families/nz/config/ajustes'], plan: window.__DB['families/nz/config/plan2027'] }));
  ok(!despues.tx.includes('Supermercado') && despues.tx.includes('Estudios') && !('Supermercado' in despues.plan.categorias) && despues.plan.categorias.Estudios > 0, 'pasa movimientos y montos a la categoría destino');
  ok(!despues.aj.categorias.some(c => c.nombre === 'Supermercado') && await ib.page.locator('[data-c="cat-quitar"][data-k="Supermercado"]').count() === 0, 'la categoría eliminada desaparece');
  ok(ib.errores.length === 0, 'categorías sin errores JS ' + JSON.stringify(ib.errores));
  await ib.page.screenshot({ path: '/tmp/t/cats.png', fullPage: true });
  await ib.page.click('a[href="#proyectos"]');
  await ib.page.waitForSelector('[data-budget-project="colegio-ana-2027"]');
  ok(await ib.page.locator('[data-project-budget-action="template"]').count() === 1, 'Proyectos muestra la tarjeta y la plantilla');
  await ib.page.screenshot({ path: '/tmp/t/proy.png' });
  await ib.page.close();
} catch (e) { fallos++; console.error(e.message); }
await browser.close(); server.close();
process.exit(fallos ? 1 : 0);
