// Flujo de personas, proyectos y objetivos en la maqueta. Requiere Playwright.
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
  const file = path.join(ROOT, requested === '/' ? 'index.html' : requested.replace(/^\/+/, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'text/plain' }).end(fs.readFileSync(file));
}).listen(0);
const base = 'http://localhost:' + server.address().port;
const fake = fs.readFileSync(path.join(ROOT, 'test/fake-firebase.js'), 'utf8');

const browser = await chromium.launch();
try {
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
  await page.goto(base + '/');
  await page.waitForSelector('.app:not([hidden])');
  await page.waitForSelector('a[href="#personas"]');

  await page.click('a[href="#personas"]');
  await page.waitForFunction(() => document.querySelector('#title').textContent === 'Personas de la familia');
  let text = await page.locator('#view').innerText();
  assert(text.includes('Andrea') && text.includes('Luis'), 'el catálogo muestra las personas de la familia');
  assert(text.includes('Persona externa') && text.includes('Marcela Quirós'), 'el catálogo admite personas externas con contacto');
  await page.click('[data-project-action="edit"][data-section="personas"][data-id="A"]');
  assert.equal(await page.inputValue('#project-item-form [name="memberUid"]'), 'member-a', 'la persona familia queda vinculada a su miembro');
  await page.click('#project-item-form [data-project-action="close"]');
  await page.click('[data-project-action="manage"][data-section="personas"]');
  await page.click('[data-project-action="new"][data-section="personas"]');
  await page.fill('#project-item-form [name="n"]', 'Persona de prueba');
  await page.fill('#project-item-form [name="r"]', 'Tía');
  await page.click('#project-item-form button[type="submit"]');
  await page.waitForFunction(() => FaminanzasProjects.items('personas').some(person => person.n === 'Persona de prueba'));
  const newPersonId = await page.evaluate(() => FaminanzasProjects.items('personas').find(person => person.n === 'Persona de prueba').id);
  assert(newPersonId, 'la persona nueva recibe un identificador estable');
  console.log('✓ catálogo de personas y alta desde la lista');

  await page.click('a[href="#objetivos"]');
  await page.waitForFunction(() => document.querySelector('#title').textContent === 'Objetivos');
  await page.click('[data-project-action="manage"][data-section="objetivos"]');
  await page.click('[data-project-action="new"][data-section="objetivos"]');
  await page.fill('#project-item-form [name="n"]', 'Objetivo vinculado de prueba');
  await page.fill('#project-item-form [name="target"]', '1200');
  await page.fill('#project-item-form [name="months"]', '12');
  await page.fill('#project-item-form [name="pace"]', '100');
  await page.click('#project-item-form [data-project-action="manage"][data-section="personas"]');
  await page.click('[data-project-action="new"][data-section="personas"]');
  await page.fill('#project-item-form [name="n"]', 'Persona rápida');
  await page.fill('#project-item-form [name="email"]', 'rapida@example.com');
  await page.fill('#project-item-form [name="phone"]', '8888-1111');
  await page.fill('#project-item-form [name="location"]', 'Heredia');
  await page.click('#project-item-form button[type="submit"]');
  await page.waitForFunction(() => {
    const form = document.querySelector('#project-item-form');
    return form && form.dataset.section === 'objetivos' && form.querySelector('[name="n"]').value === 'Objetivo vinculado de prueba';
  });
  const quickPersonId = await page.evaluate(() => FaminanzasProjects.items('personas').find(person => person.n === 'Persona rápida').id);
  assert(quickPersonId, 'la alta rápida devuelve el formulario con la persona nueva disponible');
  const quickPerson = await page.evaluate(() => FaminanzasProjects.items('personas').find(person => person.n === 'Persona rápida'));
  assert.equal(quickPerson.email, 'rapida@example.com');
  assert.equal(quickPerson.kind, 'external');
  await page.check('#project-item-form input[name="who"][value="A"]');
  await page.check('#project-item-form input[name="who"][value="' + newPersonId + '"]');
  await page.check('#project-item-form input[name="who"][value="' + quickPersonId + '"]');
  await page.selectOption('#project-item-form [name="projectId"]', 'proyectos-2');
  await page.click('#project-item-form button[type="submit"]');
  await page.waitForFunction(() => FaminanzasProjects.items('objetivos').some(goal => goal.n === 'Objetivo vinculado de prueba'));
  const goal = await page.evaluate(() => FaminanzasProjects.items('objetivos').find(item => item.n === 'Objetivo vinculado de prueba'));
  assert.equal(goal.projectId, 'proyectos-2');
  assert(goal.who.includes('A') && goal.who.includes(newPersonId) && goal.who.includes(quickPersonId), 'el objetivo guarda varios responsables del catálogo');
  console.log('✓ objetivo con personas y proyecto vinculado');

  await page.click('a[href="#proyectos"]');
  await page.waitForFunction(() => document.querySelector('#title').textContent === 'Proyectos');
  text = await page.locator('#view').innerText();
  assert(text.includes('Gastos por realizar') && text.includes('Ahorro esperado') && text.includes('Ingreso mensual'), 'el proyecto muestra sus campos financieros');
  assert(text.includes('Objetivo vinculado de prueba'), 'el proyecto muestra los objetivos vinculados');
  await page.locator('[data-project-action="new-goal"]').first().click();
  assert.equal(await page.inputValue('#project-item-form [name="projectId"]'), 'proyectos-1', 'el botón de proyecto preselecciona el vínculo');
  await page.click('#project-item-form [data-project-action="close"]');
  console.log('✓ trazabilidad y creación de objetivos desde un proyecto');

  await page.click('a[href="#inversiones"]');
  await page.waitForFunction(() => document.querySelector('#title').textContent === 'Inversiones');
  text = await page.locator('#view').innerText();
  const investmentText = text.toLowerCase();
  assert(investmentText.includes('tasa neta') && investmentText.includes('rend. anual') && investmentText.includes('adquisición:'), 'las inversiones muestran fechas, tasa y rentabilidad');
  await page.click('[data-project-action="manage"][data-section="inversiones"]');
  await page.click('[data-project-action="new"][data-section="inversiones"]');
  await page.fill('#project-item-form [name="n"]', 'Inversión de prueba');
  await page.fill('#project-item-form [name="cost"]', '1000');
  await page.fill('#project-item-form [name="val"]', '1100');
  await page.fill('#project-item-form [name="acquisitionDate"]', '2024-01-01');
  await page.fill('#project-item-form [name="maturityDate"]', '2026-12-31');
  await page.fill('#project-item-form [name="interestRate"]', '12');
  await page.fill('#project-item-form [name="notes"]', 'Comentario de prueba');
  await page.click('#project-item-form button[type="submit"]');
  await page.waitForFunction(() => FaminanzasProjects.items('inversiones').some(item => item.n === 'Inversión de prueba'));
  const investment = await page.evaluate(() => FaminanzasProjects.items('inversiones').find(item => item.n === 'Inversión de prueba'));
  assert.equal(investment.interestRate, 12);
  assert.equal(investment.maturityDate, '2026-12-31');
  assert.equal(investment.notes, 'Comentario de prueba');
  const returnTotal = await page.evaluate(() => FaminanzasProjects.investmentReturnOf(FaminanzasProjects.items('inversiones').find(item => item.n === 'Inversión de prueba'), '2025-01-01').total);
  assert(Math.abs(returnTotal - 0.1) < 0.0001, 'la rentabilidad se calcula desde costo y valor');
  console.log('✓ inversiones con fechas, tasa, comentarios y rentabilidad');

  await page.click('a[href="#clientes"]');
  await page.waitForFunction(() => document.querySelector('#title').textContent === 'Clientes y contactos');
  text = await page.locator('#view').innerText();
  assert(text.includes('Fechas memorables') && text.includes('karla@example.com'), 'clientes muestra la base de contactos');
  await page.click('[data-project-action="manage"][data-section="clientes"]');
  await page.click('[data-project-action="new"][data-section="clientes"]');
  await page.fill('#project-item-form [name="n"]', 'Cliente externo de prueba');
  await page.selectOption('#project-item-form [name="projectId"]', 'proyectos-2');
  await page.selectOption('#project-item-form [name="who"]', 'X');
  await page.fill('#project-item-form [name="email"]', 'cliente@example.com');
  await page.fill('#project-item-form [name="phone"]', '8888-2222');
  await page.fill('#project-item-form [name="location"]', 'Cartago');
  await page.fill('#project-item-form [name="memorableDates"]', '2027-04-01 · Reunión');
  await page.click('#project-item-form button[type="submit"]');
  await page.waitForFunction(() => FaminanzasProjects.items('clientes').some(item => item.n === 'Cliente externo de prueba'));
  const client = await page.evaluate(() => FaminanzasProjects.items('clientes').find(item => item.n === 'Cliente externo de prueba'));
  assert.equal(client.projectId, 'proyectos-2');
  assert.equal(client.who, 'X');
  assert.equal(client.memberUid, '', 'una persona externa no se marca como miembro');
  assert.equal(client.email, 'cliente@example.com');
  assert.equal(client.memorableDates, '2027-04-01 · Reunión');
  console.log('✓ clientes con proyecto, contacto, fechas y responsable externo');

  await page.click('a[href="#tareas"]');
  await page.waitForFunction(() => document.querySelector('#title').textContent === 'Tareas y automatización');
  text = await page.locator('#view').innerText();
  assert(text.includes('Proyecto: Pastelería de Andrea') && text.includes('Recordatorio: 17 dic'), 'las tareas muestran proyecto y recordatorio');
  const externalTask = await page.evaluate(() => FaminanzasProjects.items('tareas').find(task => task.t === 'Preparar documentos para la contadora'));
  assert.equal(externalTask.who, 'X', 'una tarea puede asignarse a una persona externa');
  await page.evaluate(async () => {
    const task = FaminanzasProjects.items('tareas').find(item => item.t === 'Preparar documentos para la contadora');
    await FaminanzasProjects.saveItem('tareas', Object.assign({}, task, { who: 'X' }));
  });
  const savedExternal = await page.evaluate(() => FaminanzasProjects.items('tareas').find(task => task.t === 'Preparar documentos para la contadora'));
  assert.equal(savedExternal.memberUid, '', 'la tarea externa no hereda un miembro');
  await page.evaluate(async () => {
    const task = FaminanzasProjects.items('tareas')[0];
    await FaminanzasProjects.saveItem('tareas', Object.assign({}, task, { who: 'A' }));
  });
  const familyTask = await page.evaluate(() => FaminanzasProjects.items('tareas')[0]);
  assert.equal(familyTask.memberUid, 'member-a', 'la tarea familiar deriva el miembro vinculado');
  await page.click('a[href="#tablero"]');
  await page.waitForFunction(() => document.querySelector('#title').textContent === 'Resultados de la familia');
  text = await page.locator('#view').innerText();
  assert(text.includes('Patrimonio neto, últimos 12 meses') && text.includes('Ahorro esperado total') && text.includes('proyectos e inversiones'), 'el tablero integra proyectos, objetivos e inversiones');
  assert.equal(await page.locator('.family-report').count(), 1, 'el tablero muestra la caja de informe');
  const reportText = await page.locator('.family-report').textContent();
  assert(reportText.includes('Balance del mes') && reportText.includes('Tasa de ahorro'), 'el informe muestra el balance y la tasa de ahorro');
  assert.equal(errors.length, 0, errors.join('; '));
  console.log('✓ tareas, recordatorios y tablero sin errores de JavaScript');
  await context.close();
} finally {
  await browser.close();
  server.close();
}
