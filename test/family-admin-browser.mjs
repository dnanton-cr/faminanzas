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
      window.__FUNCTION_HANDLERS={
        createFamily: async data => {
          const id='f-new';
          window.__DB['families/'+id]={name:data.name};
          window.__DB['families/'+id+'/members/u1']={role:'admin',active:true,email:'u1@example.com'};
          window.__DB['userFamilies/u1/families/'+id]={familyId:id,role:'admin',active:true};
          return {data:{familyId:id,name:data.name}};
        }
      };
    })();`);
    await page.waitForFunction(() => window.faminanzasUser?.needsFamily === true);
    assert(await page.locator('#new-family').isVisible());
    await page.click('#new-family');
    await page.fill('#create-family-form [name="name"]', 'Familia Creada');
    await page.click('#create-family-form button[type="submit"]');
    await page.waitForFunction(() => window.faminanzasUser?.familyId === 'f-new' && window.faminanzasUser?.role === 'admin');
    assert.equal(await page.evaluate(() => window.__DB['families/f-new/members/u1'].role), 'admin');
    assert.equal(await page.evaluate(() => window.__STATS.calls[0].name), 'createFamily');
    assert.equal(errors.length, 0, errors.join('; '));
    console.log('✓ usuario verificado crea su primera familia como administrador');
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
      window.__FUNCTION_HANDLERS={
        renameFamily: async data => {
          window.__DB['families/'+data.familyId].name=data.name;
          return {data:{familyId:data.familyId,name:data.name}};
        },
        inviteMember: async data => {
          window.__DB['families/'+data.familyId+'/members/u3']={role:data.role,active:true,email:data.email};
          window.__DB['userFamilies/u3/families/'+data.familyId]={familyId:data.familyId,role:data.role,active:true};
          return {data:{familyId:data.familyId,memberId:'u3',email:data.email,role:data.role}};
        },
        updateMember: async data => {
          const key='families/'+data.familyId+'/members/'+data.memberId;
          window.__DB[key].role=data.role;
          window.__DB[key].active=data.active;
          window.__DB['userFamilies/'+data.memberId+'/families/'+data.familyId]={familyId:data.familyId,role:data.role,active:data.active};
          return {data:{familyId:data.familyId,memberId:data.memberId,role:data.role,active:data.active}};
        }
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
    await page.waitForFunction(() => window.__DB['families/f1/members/u3']?.role === 'editor');
    const row = page.locator('tr', { has: page.locator('[data-member-id="u2"]') });
    await row.locator('[data-family-role]').selectOption('editor');
    await row.locator('[data-family-action="save-member"]').click();
    await page.waitForFunction(() => window.__DB['families/f1/members/u2'].role === 'editor');
    assert.deepEqual(await page.evaluate(() => window.__STATS.calls.map(call => call.name)), ['renameFamily', 'inviteMember', 'updateMember']);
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
} finally {
  await browser.close();
  server.close();
}
