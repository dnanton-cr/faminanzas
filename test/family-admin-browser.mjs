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
const server = http.createServer((request, response) => {
  const requested = decodeURIComponent(request.url.split('?')[0]);
  const file = path.join(ROOT, requested === '/' ? 'index.html' : requested.replace(/^\/+/, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'text/plain' }).end(fs.readFileSync(file));
}).listen(0);
const base = 'http://localhost:' + server.address().port;
const fake = fs.readFileSync(path.join(ROOT, 'test/fake-firebase.js'), 'utf8');

async function open(browser, seed) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push('pageerror: ' + error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !/Failed to load resource|net::ERR/.test(message.text())) errors.push('console: ' + message.text());
  });
  await page.route(/gstatic\.com\/firebasejs\//, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.route(/gstatic\.com\/firebasejs\/.*app-compat/, route => route.fulfill({ contentType: 'text/javascript', body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.fulfill({ contentType: 'text/css', body: '' }));
  await page.addInitScript(seed);
  await page.goto(base + '/');
  await page.evaluate(() => window.__login());
  return { page, context, errors };
}

const browser = await chromium.launch();
try {
  {
    const { page, context, errors } = await open(browser, `(function(){
      window.__USER={uid:'u1',email:'u1@example.com',emailVerified:true};
      const DB=window.__DB={
        'families/f1':{name:'Familia Uno'},
        'families/f2':{name:'Familia Dos'},
        'families/f1/members/u1':{role:'admin',active:true,email:'u1@example.com'},
        'families/f2/members/u1':{role:'admin',active:true,email:'u1@example.com'},
        'userFamilies/u1/families/f1':{familyId:'f1',role:'admin',active:true},
        'userFamilies/u1/families/f2':{familyId:'f2',role:'admin',active:true},
        'families/f1/personas/p1':{n:'PERSONA_F1'},
        'families/f2/personas/p2':{n:'PERSONA_F2'}
      };
    })();`);
    await page.waitForFunction(() => window.faminanzasUser?.familyId === 'f1' && window.faminanzasUser?.role === 'admin');
    assert.equal(await page.locator('#family-selector option').count(), 2);
    await page.waitForFunction(() => document.querySelector('.top .eyebrow').textContent.includes('Familia Uno'));
    assert((await page.locator('.top .eyebrow').innerText()).toLowerCase().includes('familia uno'));
    await page.click('a[href="#personas"]');
    await page.waitForFunction(() => document.querySelector('#view').innerText.includes('PERSONA_F1'));
    await page.selectOption('#family-selector', 'f2');
    await page.waitForFunction(() => window.faminanzasUser?.familyId === 'f2' && document.querySelector('#view').innerText.includes('PERSONA_F2'));
    assert(!(await page.locator('#view').innerText()).includes('PERSONA_F1'));
    assert.equal(errors.length, 0, errors.join('; '));
    console.log('✓ cambio entre familias sin mezclar datos');
    await context.close();
  }

  {
    const { page, context, errors } = await open(browser, `(function(){
      window.__USER={uid:'u1',email:'u1@example.com',emailVerified:true};
      window.__DB={};
    })();`);
    await page.waitForFunction(() => window.faminanzasUser?.needsFamily === true);
    assert(await page.locator('#new-family').isVisible());
    await page.click('#new-family');
    await page.fill('#create-family-form [name="name"]', 'Familia Creada');
    await page.click('#create-family-form button[type="submit"]');
    await page.waitForFunction(() => window.faminanzasUser?.familyName === 'Familia Creada' && window.faminanzasUser?.role === 'admin');
    const fid = await page.evaluate(() => window.faminanzasUser.familyId);
    assert.equal(fid.length >= 8, true);
    assert.equal(await page.evaluate(id => window.__DB['families/' + id + '/members/u1'].role, fid), 'admin');
    assert.equal(await page.evaluate(id => window.__DB['userFamilies/u1/families/' + id].role, fid), 'admin');
    const seeded = await page.evaluate(id => {
      const count = name => Object.keys(window.__DB).filter(p => p.startsWith('families/' + id + '/' + name + '/')).length;
      return Object.fromEntries(['personas', 'proyectos', 'objetivos', 'inversiones', 'activos', 'pasivos', 'clientes', 'tareas', 'reglas', 'transacciones', 'ingresos', 'presupuesto', 'meetings'].map(n => [n, count(n)]));
    }, fid);
    assert.deepEqual(seeded, { personas: 5, proyectos: 4, objetivos: 8, inversiones: 5, activos: 5, pasivos: 3, clientes: 8, tareas: 7, reglas: 5, transacciones: 10, ingresos: 5, presupuesto: 1, meetings: 1 });
    assert.equal(await page.evaluate(id => window.__DB['families/' + id + '/personas/ejemplo-A'].memberUid, fid), undefined);
    assert(await page.evaluate(() => window.__STATS.maxBatch <= 10));
    // los ejemplos se ven en los módulos de la familia real
    for (const [hash, text] of [['objetivos', 'Fondo de emergencia'], ['inversiones', 'ETF de acciones'], ['activos', 'Casa de habitación'], ['clientes', 'Karla Jiménez'], ['proyectos', 'Paneles solares'], ['tareas', 'Pagar la tarjeta'], ['contabilidad', 'Alimentación']]) {
      await page.evaluate(h => { location.hash = h; }, hash);
      await page.waitForFunction(t => document.querySelector('#view').innerText.includes(t), text, { timeout: 8000 }).catch(() => { throw new Error('sin ejemplos en ' + hash); });
    }
    await page.evaluate(() => { location.hash = 'asesor'; });
    await page.waitForSelector('#advisor-text', { timeout: 8000 });
    const summary = await page.locator('#advisor-text').inputValue();
    assert(summary.includes('Fondo de emergencia') && summary.includes('AVISO') && !/@|Karla|Andrea/.test(summary), summary);
    await page.locator('[data-advisor="task"]').first().click();
    const title = await page.locator('#project-item-form [name="t"]').inputValue();
    assert(title.length > 5);
    await page.click('#project-item-form button[type="submit"]');
    await page.waitForFunction(([id, t]) => Object.entries(window.__DB).some(([k, v]) => k.startsWith('families/' + id + '/tareas/') && v.t === t), [fid, title]);
    await page.screenshot({ path: process.env.SHOT || '/dev/null', fullPage: true, type: 'png' }).catch(() => {});
    assert.equal(errors.length, 0, errors.join('; '));
    console.log('✓ usuario verificado crea su primera familia como administrador, con los ejemplos');
    await context.close();
  }

  {
    const { page, context, errors } = await open(browser, `(function(){
      window.__USER={uid:'u1',email:'u1@example.com',emailVerified:true};
      const DB=window.__DB={
        'families/f1':{name:'Familia Original'},
        'families/f1/members/u1':{role:'admin',active:true,email:'u1@example.com'},
        'families/f1/members/u2':{role:'reader',active:true,email:'u2@example.com'},
        'userFamilies/u1/families/f1':{familyId:'f1',role:'admin',active:true}
      };
    })();`);
    await page.waitForFunction(() => window.faminanzasUser?.familyId === 'f1' && window.faminanzasUser?.role === 'admin');
    await page.click('a[href="#familia"]');
    await page.waitForSelector('#family-name-form');
    await page.fill('#family-name-form [name="name"]', 'Familia Renombrada');
    await page.click('#family-name-form button[type="submit"]');
    await page.waitForFunction(() => window.__DB['families/f1'].name === 'Familia Renombrada');
    await page.fill('#family-invite-form [name="email"]', 'nuevo@example.com');
    await page.selectOption('#family-invite-form [name="role"]', 'editor');
    await page.click('#family-invite-form button[type="submit"]');
    await page.waitForFunction(() => window.__DB['invitaciones/f1__nuevo@example.com']?.role === 'editor');
    const edit = page.locator('[data-family-action="edit-member"][data-member-id="u2"]');
    const email = page.locator('#family-invite-form [name="email"]');
    await edit.click();
    assert.equal(await email.inputValue(), 'u2@example.com');
    assert.equal(await email.getAttribute('readonly'), '');
    await page.selectOption('#family-invite-form [name="role"]', 'editor');
    await page.click('#family-invite-form button[type="submit"]');
    await page.waitForFunction(() => window.__DB['families/f1/members/u2'].role === 'editor');
    await page.waitForFunction(() => window.__DB['userFamilies/u2/families/f1']?.role === 'editor');
    assert.equal(await page.locator('[data-member-id="u1"]').count(), 0, 'no puede cambiarse a sí mismo');
    // escribir el correo de un integrante pasa a editarlo, sin crear invitación
    await page.waitForFunction(() => document.querySelector('#family-invite-form [name="memberId"]')?.value === '');
    await email.fill('U2@Example.com');
    await email.press('Tab');
    await page.waitForFunction(() => document.querySelector('#family-invite-form [name="memberId"]').value === 'u2');
    assert.equal(await page.locator('#family-invite-form [name="role"]').inputValue(), 'editor');
    await page.selectOption('#family-invite-form [name="role"]', 'admin');
    await page.uncheck('#family-invite-form [name="active"]');
    await page.click('#family-invite-form button[type="submit"]');
    await page.waitForFunction(() => window.__DB['families/f1/members/u2'].role === 'admin' && window.__DB['userFamilies/u2/families/f1'].active === false);
    assert.equal(await page.evaluate(() => window.__DB['invitaciones/f1__u2@example.com']), undefined);
    await page.click('[data-family-action="cancel-invite"]');
    await page.waitForFunction(() => !window.__DB['invitaciones/f1__nuevo@example.com']);
    assert.equal(errors.length, 0, errors.join('; '));
    console.log('✓ administración de nombre, invitación y permisos');
    await context.close();
  }

  {
    const { page, context, errors } = await open(browser, `(function(){
      window.__USER={uid:'u2',email:'u2@example.com',emailVerified:true};
      window.__DB={
        'families/f1':{name:'Familia Uno'},
        'families/f1/members/u2':{role:'editor',active:true,email:'u2@example.com'},
        'userFamilies/u2/families/f1':{familyId:'f1',role:'editor',active:true}
      };
    })();`);
    await page.waitForFunction(() => window.faminanzasUser?.role === 'editor');
    assert.equal(await page.locator('a[href="#familia"]').count(), 0);
    assert.equal(errors.length, 0, errors.join('; '));
    console.log('✓ editor no ve la administración de permisos');
    await context.close();
  }

  {
    // integrante de la familia original acepta una invitación a otra
    const { page, context, errors } = await open(browser, `(function(){
      window.__USER={uid:'u5',email:'Hija@Example.com',emailVerified:true};
      window.__DB={
        'families/nz/members/u5':{role:'reader',active:true},
        'families/f9':{name:'Familia Nueve'},
        'invitaciones/f9__hija@example.com':{familyId:'f9',familyName:'Familia Nueve',email:'hija@example.com',role:'editor',invitedBy:'x',invitedByEmail:'mama@example.com'}
      };
    })();`);
    await page.click('[data-family-action="accept-invite"]');
    await page.waitForFunction(() => window.faminanzasUser?.familyId === 'f9' && window.faminanzasUser?.role === 'editor');
    assert.equal(await page.evaluate(() => window.__DB['invitaciones/f9__hija@example.com']), undefined);
    assert.equal(await page.locator('#family-selector option').count(), 2, 'conserva la familia original');
    assert.equal(errors.length, 0, errors.join('; '));
    console.log('✓ aceptar invitación sin perder la familia original');
    await context.close();
  }

  {
    const { page, context, errors } = await open(browser, `(function(){
      window.__USER={uid:'u1',email:'Papa@Example.com',emailVerified:true};
      window.__DB={'families/nz/members/u1':{role:'admin',active:true}};
    })();`);
    await page.waitForFunction(() => window.__DB['families/nz/members/u1'].email === 'papa@example.com');
    await page.click('a[href="#familia"]');
    await page.fill('#family-name-form [name="name"]', 'Nanton Zapata');
    await page.click('#family-name-form button[type="submit"]');
    await page.waitForFunction(() => document.querySelector('#family-selector').selectedOptions[0].textContent === 'Nanton Zapata' && document.querySelector('.top .eyebrow').textContent === 'Nanton Zapata');
    assert.equal(errors.length, 0, errors.join('; '));
    console.log('✓ la familia original guarda el correo propio y se puede renombrar');
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
