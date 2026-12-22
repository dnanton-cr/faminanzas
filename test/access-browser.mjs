// Cobertura de acceso: maqueta, membresía y roles. Requiere Playwright.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((q, r) => {
  const requested = decodeURIComponent(q.url.split('?')[0]);
  const f = path.join(ROOT, requested === '/' ? 'index.html' : requested.replace(/^\/+/, ''));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }).end(fs.readFileSync(f));
}).listen(0);
const base = 'http://localhost:' + server.address().port;
const fake = fs.readFileSync(path.join(ROOT, 'test/fake-firebase.js'), 'utf8');

function seed(kind) {
  const member = kind === 'none' || kind === 'anonymous' ? '' :
    `DB['families/nz/members/u1']={role:'${kind === 'inactive' ? 'admin' : kind}',active:${kind === 'inactive' ? 'false' : 'true'}};`;
  return `(function(){
    window.__USER=${kind === 'anonymous' ? 'null' : "{uid:'u1',email:'ana@example.com'}"};
    const DB=window.__DB={};
    ${member}
    DB['families/nz/transacciones/real']={fecha:'2026-11-03',mes:'2026-11',persona:'Ana',descripcion:'DATOS_REALES_SECRETO',categoria:'Salud',moneda:'USD',monto:999,monto_usd:999,_ts:{seconds:1,nanoseconds:1}};
    DB['families/nz/ingresos/real']={persona:'Ana',proyecto:'Salario',tipo:'recurrente',moneda:'USD',monto:2000,monto_usd:2000,_ts:{seconds:1,nanoseconds:1}};
    DB['families/nz/config/ajustes']={tasa_usd_crc:510,tasa_eur_usd:1.08,personas:{},categorias:[]};
    DB['families/nz/config/visibilidad']={reuniones_lector:true};
    DB['families/nz/meetings/m1']={title:'Reunión real secreta',date:'2026-12-18',projectIds:[],participants:[],body:'DATOS_REALES_SECRETO',createdAt:1,updatedAt:1};
    DB['families/nz/objetivos/objetivo-real']={n:'OBJETIVO_REAL_SECRETO',h:'s',who:['A'],cur:10,target:100,due:'2027',months:12,pace:5,manual:true};
    DB['families/nz/inversiones/inversion-real']={n:'INVERSION_REAL_SECRETO',t:'Acciones',cost:100,val:150,dividendos:5};
    DB['families/nz/activos/activo-real']={n:'ACTIVO_REAL_SECRETO',cat:'Inmuebles',cost:100,val:200};
    DB['families/nz/pasivos/deuda-real']={n:'DEUDA_REAL_SECRETO',bal:50,pay:5,end:'2030'};
    DB['families/nz/clientes/cliente-real']={n:'CLIENTE_REAL_SECRETO',rel:'Cliente',tipo:'Clientes',proj:'Proyecto real',etapa:'Activa',next:'Contactar',date:'01 ene',who:'Ana'};
    DB['families/nz/proyectos/proyecto-real']={n:'PROYECTO_REAL_SECRETO',t:'Negocio',inv:100,ing:20,v0:100,v1:150,st:'Operando',team:['A'],next:'Seguir'};
    DB['families/nz/tareas/tarea-real']={t:'TAREA_REAL_SECRETO',who:'A',memberUid:'u1',due:'01 ene',done:false};
    DB['families/nz/tareas/tarea-proto']={t:'TAREA_PROTO',who:'__proto__',due:'02 ene',done:false};
    DB['families/nz/clientes/cliente-proto']={n:'CLIENTE_PROTO',rel:'Cliente',tipo:'Clientes',proj:'Proyecto real',etapa:'__proto__',next:'Contactar',date:'01 ene',who:'__proto__'};
    DB['families/nz/activos/activo-proto']={n:'ACTIVO_PROTO',cat:'__proto__',cost:10,val:20};
    DB['families/nz/reglas/regla-real']={n:'REGLA_REAL_SECRETO',d:'Descripción real',last:'Hoy',on:true};
    DB['families/nz/personas/persona-real']={code:'A',n:'PERSONA_REAL_SECRETO',r:'Mamá',memberUid:'u1',kind:'member'};
  })();`;
}

async function open(browser, kind) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text());
  });
  await page.route(/gstatic\.com\/firebasejs\//, r => r.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.route(/gstatic\.com\/firebasejs\/.*app-compat/, r => r.fulfill({ contentType: 'text/javascript', body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ contentType: 'text/css', body: '' }));
  await page.addInitScript(seed(kind));
  await page.goto(base + '/');
  if (kind !== 'anonymous') await page.evaluate(() => window.__login());
  return { page, ctx, errors };
}

const browser = await chromium.launch();
try {
  for (const kind of ['anonymous', 'none', 'inactive']) {
    const { page, ctx, errors } = await open(browser, kind);
    if (kind === 'anonymous') {
      await page.waitForSelector('.app:not([hidden])');
    } else {
      await page.waitForFunction(() => window.faminanzasUser?.uid === 'u1' && window.faminanzasUser.isDemo === true);
    }
    const text = await page.locator('#view').innerText();
    assert(text.includes('Patrimonio neto'), kind + ': muestra la maqueta');
    assert(!text.includes('DATOS REALES SECRETO'), kind + ': no muestra datos reales');
    assert(!text.includes('OBJETIVO_REAL_SECRETO'), kind + ': no muestra objetivos reales');
    assert.equal(await page.evaluate(() => FaminanzasProjects.status()), 'demo', kind + ': el módulo de proyectos queda en maqueta');
    assert(await page.evaluate(() => FMConta.C.user === null), kind + ': no inicializa la contabilidad real');
    assert.equal(errors.length, 0, kind + ': ' + errors.join('; '));
    console.log('✓', kind, 've la maqueta aislada');
    await ctx.close();
  }

  {
    const { page, ctx, errors } = await open(browser, 'anonymous');
    await page.waitForSelector('a[href="#objetivos"]');
    await page.click('a[href="#objetivos"]');
    await page.waitForSelector('[data-project-action="manage"][data-section="objetivos"]');
    const writes = await page.evaluate(() => window.__STATS.writes);
    await page.click('[data-project-action="manage"][data-section="objetivos"]');
    await page.click('[data-project-action="new"][data-section="objetivos"]');
    await page.fill('#project-item-form [name="n"]', 'Objetivo solo local');
    await page.fill('#project-item-form [name="target"]', '500');
    await page.click('#project-item-form button[type="submit"]');
    await page.waitForFunction(() => document.querySelector('#view').innerText.includes('Objetivo solo local'));
    assert.equal(await page.evaluate(() => window.__STATS.writes), writes, 'la maqueta no envía escrituras');
    assert.equal(await page.evaluate(() => FaminanzasProjects.status()), 'demo');
    assert.equal(errors.length, 0, 'maqueta proyectos: ' + errors.join('; '));
    console.log('✓ visitante edita solo la maqueta local sin escribir en Firestore');
    await ctx.close();
  }

  {
    const { page, ctx, errors } = await open(browser, 'admin');
    await page.waitForFunction(() => window.faminanzasUser?.role === 'admin' && FaminanzasProjects.status() === 'real');
    await page.click('a[href="#personas"]');
    await page.waitForFunction(() => document.querySelector('#title').textContent === 'Personas de la familia');
    assert((await page.locator('#view').innerText()).includes('PERSONA_REAL_SECRETO'), 'el catálogo lee personas reales');
    await page.click('[data-project-action="edit"][data-section="personas"][data-id="persona-real"]');
    assert.equal(await page.inputValue('#project-item-form [name="memberUid"]'), 'u1', 'la persona conserva su miembro vinculado');
    await page.click('#project-item-form [data-project-action="close"]');
    await page.click('[data-project-action="manage"][data-section="personas"]');
    await page.click('[data-project-action="new"][data-section="personas"]');
    await page.fill('#project-item-form [name="n"]', 'Persona creada real');
    await page.click('#project-item-form button[type="submit"]');
    await page.waitForFunction(() => Object.entries(window.__DB).some(([path, data]) => path.startsWith('families/nz/personas/') && data.n === 'Persona creada real'));
    assert.equal(errors.length, 0, 'personas reales: ' + errors.join('; '));
    console.log('✓ admin lee y crea personas en families/nz/personas');
    await ctx.close();
  }

  const { page, ctx, errors } = await open(browser, 'editor');
  await page.waitForFunction(() => window.faminanzasUser?.role === 'editor' && FMConta.C.estado === 'listo');
  await page.waitForFunction(() => document.querySelector('#nav').innerText.includes('Reuniones'));
  const nav = await page.locator('#nav').innerText();
  assert(nav.includes('Contabilidad') && !nav.includes('Para inversionistas'));
  assert(await page.evaluate(() => !FMConta.puedeEscribir() && !FMConta.puedeAdministrar()));
  await page.click('a[href="#contabilidad"]');
  await page.waitForSelector('.cx-tabs');
  const tabs = await page.locator('.cx-tabs').innerText();
  assert(!tabs.includes('Cargar') && !tabs.includes('Ingresos y ahorros') && !tabs.includes('Ajustes'), 'editor no ve pestañas de escritura');
  await page.click('[data-c="tab"][data-v="movimientos"]');
  await page.waitForFunction(() => document.querySelector('#view').innerText.includes('DATOS REALES SECRETO'));
  await page.click('a[href="#reuniones"]');
  await page.waitForSelector('.mt-card');
  assert.equal(await page.locator('[data-mt-act="new"]').count(), 0, 'editor no puede crear minutas');
  await page.click('#demo-mode');
  await page.waitForFunction(() => window.faminanzasUser?.isDemo === true && FMConta.C.user === null);
  assert(await page.locator('#member-mode').isVisible(), 'se puede volver a la membresía');
  await page.click('#member-mode');
  await page.waitForFunction(() => window.faminanzasUser?.role === 'editor' && FMConta.C.estado === 'listo');
  await page.click('#logout');
  await page.waitForFunction(() => window.faminanzasUser?.isDemo === true && FMConta.C.user === null);
  assert(await page.locator('#demoNote').isVisible(), 'la nota de maqueta vuelve a ser visible');
  assert(!(await page.locator('#view').innerText()).includes('DATOS REALES SECRETO'));
  await page.click('a[href="#tablero"]');
  await page.waitForFunction(() => document.querySelector('#view').innerText.includes('Patrimonio neto'));
  assert((await page.locator('#view').innerText()).includes('Patrimonio neto'));
  assert.equal(errors.length, 0, 'editor: ' + errors.join('; '));
  console.log('✓ editor consulta datos reales en solo lectura y la maqueta aísla la sesión');
  await ctx.close();

  {
    const { page, ctx, errors } = await open(browser, 'administrador');
    await page.waitForFunction(() => window.faminanzasUser?.role === 'admin' && FaminanzasProjects.status() === 'real' && FMConta.C.estado === 'listo');
    assert.equal(await page.evaluate(() => window.faminanzasUser.storedRole), 'administrador');
    assert(await page.evaluate(() => !FMConta.puedeEscribir() && !FMConta.puedeAdministrar()), 'el alias no hereda escritura operativa');
    assert(await page.evaluate(() => FaminanzasProjects.canEdit('objetivos')), 'el alias sí puede editar las colecciones nuevas');
    await page.click('a[href="#contabilidad"]');
    await page.waitForSelector('.cx-tabs');
    const tabs = await page.locator('.cx-tabs').innerText();
    assert(!tabs.includes('Cargar') && !tabs.includes('Ajustes'), 'el alias no ve controles operativos de admin');
    await page.click('a[href="#objetivos"]');
    await page.waitForFunction(() => document.querySelector('#view').innerText.includes('OBJETIVO_REAL_SECRETO'));
    assert.equal(await page.locator('[data-project-action="manage"][data-section="objetivos"]').count(), 1);
    assert.equal(errors.length, 0, 'alias administrador: ' + errors.join('; '));
    console.log('✓ alias de administrador respeta los permisos del backend compatible');
    await ctx.close();
  }

  {
    const { page, ctx, errors } = await open(browser, 'admin');
    await page.waitForFunction(() => window.faminanzasUser?.role === 'admin' && FaminanzasProjects.status() === 'real');
    await page.click('a[href="#objetivos"]');
    await page.waitForFunction(() => document.querySelector('#view').innerText.includes('OBJETIVO_REAL_SECRETO'));
    assert.equal(await page.locator('[data-project-action="manage"][data-section="objetivos"]').count(), 1, 'admin edita objetivos');
    await page.click('[data-project-action="manage"][data-section="objetivos"]');
    await page.click('[data-project-action="new"][data-section="objetivos"]');
    await page.fill('#project-item-form [name="n"]', 'Objetivo creado por admin');
    await page.fill('#project-item-form [name="target"]', '1000');
    await page.click('#project-item-form button[type="submit"]');
    await page.waitForFunction(() => Object.entries(window.__DB).some(([path, data]) => path.startsWith('families/nz/objetivos/') && data.n === 'Objetivo creado por admin'));

    await page.click('a[href="#inversiones"]');
    await page.waitForFunction(() => document.querySelector('#view').innerText.includes('INVERSION_REAL_SECRETO'));
    await page.click('[data-project-action="manage"][data-section="inversiones"]');
    await page.click('[data-project-action="edit"][data-section="inversiones"][data-id="inversion-real"]');
    await page.fill('#project-item-form [name="val"]', '175');
    await page.click('#project-item-form button[type="submit"]');
    await page.waitForFunction(() => window.__DB['families/nz/inversiones/inversion-real'].val === 175);
    await page.evaluate(() => FaminanzasProjects.saveItem('inversiones', { id: 'inversion-real', n: 'Nombre parcial' }));
    await page.waitForFunction(() => window.__DB['families/nz/inversiones/inversion-real'].n === 'Nombre parcial');
    const preserved = await page.evaluate(() => window.__DB['families/nz/inversiones/inversion-real']);
    assert.equal(preserved.cost, 100, 'una escritura parcial conserva el costo');
    assert.equal(preserved.val, 175, 'una escritura parcial conserva el valor');
    assert.equal(preserved.dividendos, 5, 'una escritura parcial conserva campos heredados');
    await page.click('a[href="#objetivos"]');
    await page.click('[data-project-action="manage"][data-section="objetivos"]');
    assert((await page.locator('#sheet').innerText()).includes('OBJETIVO_REAL_SECRETO'), 'el modal muestra datos de la sesión actual');
    await page.click('[data-project-action="close"]');
    assert(await page.locator('#modal').isHidden(), 'el modal puede cerrarse antes del cambio de sesión');
    await page.evaluate(() => { const toast = document.querySelector('#toast'); toast.textContent = 'OBJETIVO_REAL_SECRETO'; toast.classList.add('on'); });
    await page.evaluate(() => document.querySelector('#demo-mode').click());
    await page.waitForFunction(() => window.faminanzasUser?.isDemo === true);
    assert(await page.locator('#modal').isHidden(), 'el modal se cierra al cambiar de sesión');
    assert.equal(await page.locator('#sheet').innerHTML(), '', 'el modal oculto no conserva datos reales');
    assert.equal(await page.locator('#toast').innerText(), '', 'el toast no conserva nombres de la sesión anterior');
    assert.equal(errors.length, 0, 'admin: ' + errors.join('; '));
    console.log('✓ admin crea objetivos y edita inversiones reales en Firestore');
    await ctx.close();
  }

  {
    const { page, ctx, errors } = await open(browser, 'admin');
    await page.waitForFunction(() => window.faminanzasUser?.role === 'admin' && FaminanzasProjects.status() === 'real');
    await page.click('#demo-mode');
    await page.waitForFunction(() => window.faminanzasUser?.isDemo === true && !document.querySelector('#member-mode').hidden);
    await page.evaluate(() => { window.__DB['families/nz/members/u1'].active = false; });
    await page.click('#member-mode');
    await page.waitForFunction(() => document.querySelector('#auth-status').textContent.includes('no está incluido'));
    assert(await page.locator('#member-mode').isHidden(), 'una membresía revocada no permite volver a datos reales');
    assert(await page.evaluate(() => FMConta.C.user === null && FaminanzasProjects.status() === 'demo'));
    assert(!(await page.locator('#view').innerText()).includes('OBJETIVO_REAL_SECRETO'));
    assert.equal(errors.length, 0, 'membresía revocada: ' + errors.join('; '));
    console.log('✓ una membresía revocada no recupera la sesión real desde la maqueta');
    await ctx.close();
  }

  {
    const { page, ctx, errors } = await open(browser, 'admin');
    await page.waitForFunction(() => window.faminanzasUser?.role === 'admin' && FaminanzasProjects.status() === 'real');
    await page.evaluate(() => window.firebase.firestore().collection('families').doc('nz').collection('members').doc('u1').update({ active: false }));
    await page.waitForFunction(() => window.faminanzasUser?.isDemo === true && FMConta.C.user === null && FaminanzasProjects.status() === 'demo');
    assert((await page.locator('#auth-status').innerText()).includes('ya no está habilitada'), 'la revocación en vivo avisa al usuario');
    assert(!(await page.locator('#view').innerText()).includes('OBJETIVO_REAL_SECRETO'), 'la revocación en vivo retira los datos reales');
    assert.equal(errors.length, 0, 'revocación en vivo: ' + errors.join('; '));
    console.log('✓ la revocación en vivo cierra la sesión real y restaura la maqueta');
    await ctx.close();
  }

  {
    const { page, ctx, errors } = await open(browser, 'editor');
    await page.waitForFunction(() => window.faminanzasUser?.role === 'editor' && FaminanzasProjects.status() === 'real');
    await page.click('a[href="#objetivos"]');
    await page.waitForFunction(() => document.querySelector('#view').innerText.includes('OBJETIVO_REAL_SECRETO'));
    assert.equal(await page.locator('[data-project-action="manage"]').count(), 0, 'editor no ve administración de proyectos');
    assert.equal(await page.locator('[data-a="aporte"]').count(), 0, 'editor no ve aportes de objetivos');
    assert((await page.locator('#view').innerText()).includes('Modo consulta'), 'editor recibe aviso de solo lectura');
    const permission = await page.evaluate(async () => {
      try { await FaminanzasProjects.saveItem('objetivos', { id: 'no-autorizado', n: 'NO Autorizado' }); return 'guardado'; }
      catch (error) { return error.code; }
    });
    assert.equal(permission, 'permission-denied', 'editor no puede escribir por llamada directa');
    assert.equal(errors.length, 0, 'editor proyectos: ' + errors.join('; '));
    console.log('✓ editor consulta objetivos reales sin permisos de edición');
    await ctx.close();
  }

  {
    const { page, ctx, errors } = await open(browser, 'reader');
    await page.waitForFunction(() => window.faminanzasUser?.role === 'reader' && FaminanzasProjects.status() === 'real' && FMConta.C.estado === 'listo');
    const nav = await page.locator('#nav').innerText();
    assert(nav.includes('Objetivos') && !nav.includes('Contabilidad'), 'lector consulta proyectos sin contabilidad operativa');
    await page.click('a[href="#objetivos"]');
    await page.waitForFunction(() => document.querySelector('#view').innerText.includes('OBJETIVO_REAL_SECRETO'));
    assert.equal(await page.locator('[data-project-action="manage"]').count(), 0, 'lector no ve administración');
    assert.equal(await page.locator('[data-a="aporte"]').count(), 0, 'lector no edita objetivos');
    await page.click('a[href="#tareas"]');
    await page.waitForFunction(() => document.querySelector('#view').innerText.includes('TAREA_REAL_SECRETO'));
    assert((await page.locator('#view').innerText()).includes('Mis responsabilidades'), 'el miembro ve sus responsabilidades al entrar');
    assert.equal(await page.locator('[data-a="task"],[data-a="rule"]').count(), 0, 'lector no alterna tareas ni reglas');
    for (const [hash, secret] of [['#activos', 'ACTIVO_REAL_SECRETO'], ['#clientes', 'CLIENTE_REAL_SECRETO'], ['#proyectos', 'PROYECTO_REAL_SECRETO'], ['#inversiones', 'INVERSION_REAL_SECRETO']]) {
      await page.click('a[href="' + hash + '"]');
      await page.waitForFunction(text => document.querySelector('#view').innerText.includes(text), secret);
      assert.equal(await page.locator('[data-project-action="manage"]').count(), 0, 'lector no edita ' + hash);
    }
    await page.click('a[href="#tareas"]');
    await page.waitForFunction(() => document.querySelector('#view').innerText.includes('TAREA_PROTO'));
    await page.click('a[href="#clientes"]');
    await page.waitForFunction(() => document.querySelector('#view').innerText.includes('CLIENTE_PROTO'));
    assert.equal(errors.length, 0, 'lector proyectos: ' + errors.join('; '));
    console.log('✓ lector consulta datos reales en solo lectura');
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
