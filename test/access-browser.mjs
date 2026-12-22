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
    assert(await page.evaluate(() => FMConta.C.user === null), kind + ': no inicializa la contabilidad real');
    assert.equal(errors.length, 0, kind + ': ' + errors.join('; '));
    console.log('✓', kind, 've la maqueta aislada');
    await ctx.close();
  }

  const { page, ctx, errors } = await open(browser, 'editor');
  await page.waitForFunction(() => window.faminanzasUser?.role === 'editor' && FMConta.C.estado === 'listo');
  await page.waitForFunction(() => document.querySelector('#nav').innerText.includes('Reuniones'));
  const nav = await page.locator('#nav').innerText();
  assert(nav.includes('Contabilidad') && !nav.includes('Para inversionistas'));
  assert(await page.evaluate(() => FMConta.puedeEscribir() && !FMConta.puedeAdministrar()));
  await page.click('a[href="#contabilidad"]');
  await page.waitForSelector('.cx-tabs');
  const tabs = await page.locator('.cx-tabs').innerText();
  assert(tabs.includes('Cargar') && tabs.includes('Ingresos y ahorros') && !tabs.includes('Ajustes'));
  await page.click('[data-c="tab"][data-v="movimientos"]');
  await page.waitForFunction(() => document.querySelector('#view').innerText.includes('DATOS REALES SECRETO'));
  await page.click('a[href="#reuniones"]');
  await page.waitForSelector('.mt-card');
  assert(await page.locator('[data-mt-act="new"]').count() > 0, 'editor puede crear minutas');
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
  console.log('✓ editor usa datos reales, edita sin administrar y la maqueta aísla la sesión');
  await ctx.close();
} finally {
  await browser.close();
  server.close();
}
