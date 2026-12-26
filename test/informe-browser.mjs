// Informe de avance en Chromium (maqueta, sin Firebase). Uso: node test/informe-browser.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = http.createServer((q, r) => {
  const f = path.join(ROOT, q.url.split('?')[0].replace(/^\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }).end(fs.readFileSync(f));
}).listen(0);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const errores = []; page.on('pageerror', e => errores.push(e.message));
  await page.route(/gstatic|googleapis/, r => r.fulfill({ body: '' }));
  await page.goto('http://localhost:' + server.address().port + '/');
  await page.click('[data-a="export-summary"]');
  await page.fill('#inf-nota', 'Buen mes.');
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-inf="html"]')]);
  const html = fs.readFileSync(await d.path(), 'utf8');
  assert.ok(html.includes('Buen mes.') && html.includes('Resultado del período'));
  if (process.env.OUT) {
    fs.writeFileSync(process.env.OUT + '/informe-ejemplo.html', html);
    const p2 = await browser.newPage(); await p2.setContent(html);
    await p2.pdf({ path: process.env.OUT + '/informe-ejemplo.pdf', format: 'Letter', preferCSSPageSize: false });
    await page.screenshot({ path: process.env.OUT + '/modal.png' });
  }
  await page.click('[data-inf="ver"]');
  await page.selectOption('#inf-prog-f', 'trimestral');
  await page.fill('#inf-prog-d', '2026-01-01');
  await page.click('[data-inf="guardar"]');
  await page.click('[data-inf="enviado"]');
  await page.waitForSelector('.toast.on');
  assert.deepEqual(errores, []);
  console.log('✓ informe en navegador');
} finally { await browser.close(); server.close(); }
