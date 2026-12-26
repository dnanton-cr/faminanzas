import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { DATOS, view } = createRequire(import.meta.url)('../js/planes.js');

test('muestra las tres opciones con su precio y aclara que no se cobra', () => {
  const html = view(n => '₡' + n, 510);
  assert.equal(DATOS.planes.length, 3);
  for (const p of DATOS.planes) {
    assert.ok(html.includes(p.nombre));
    assert.ok(html.includes('₡' + p.usd * 510));
  }
  assert.ok(html.includes('no se contrata ni se cobra'));
});
