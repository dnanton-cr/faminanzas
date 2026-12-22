import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Access = require('../js/access.js');

const member = (role, active = true) => ({ role, active, familyId: 'nz' });

test('normaliza los roles en inglés y en español', () => {
  assert.equal(Access.normalizeRole('reader'), 'reader');
  assert.equal(Access.normalizeRole('lector'), 'reader');
  assert.equal(Access.normalizeRole('read'), 'reader');
  assert.equal(Access.normalizeRole('editor'), 'editor');
  assert.equal(Access.normalizeRole('edit'), 'editor');
  assert.equal(Access.normalizeRole('administrador'), 'admin');
  assert.equal(Access.normalizeRole('maqueta'), 'demo');
  assert.equal(Access.normalizeRole('desconocido'), null);
});

test('la maqueta y los visitantes no tienen permisos de familia', () => {
  assert.equal(Access.isDemo(null), true);
  assert.equal(Access.isDemo(member('demo')), true);
  assert.equal(Access.canRead(null), false);
  assert.equal(Access.canWrite(member('demo')), false);
  assert.equal(Access.canAdmin(member('demo')), false);
});

test('lector es solo consulta', () => {
  const user = member('reader');
  assert.equal(Access.canRead(user), true);
  assert.equal(Access.canWrite(user), false);
  assert.equal(Access.canAdmin(user), false);
  assert.equal(Access.roleLabel(user), 'Lector');
});

test('editor es de solo lectura en los módulos operativos', () => {
  const user = member('editor');
  assert.equal(Access.canRead(user), true);
  assert.equal(Access.canWrite(user), false);
  assert.equal(Access.canAdmin(user), false);
  assert.equal(Access.roleLabel(user), 'Editor');
});

test('admin puede leer, escribir y administrar', () => {
  const user = member('admin');
  assert.equal(Access.canRead(user), true);
  assert.equal(Access.canWrite(user), true);
  assert.equal(Access.canAdmin(user), true);
  assert.equal(Access.roleLabel(user), 'Administrador');
});

test('los alias de admin no heredan escritura operativa del backend compatible', () => {
  for (const alias of ['administrador', 'administrator']) {
    const user = member(alias);
    assert.equal(Access.canRead(user), true);
    assert.equal(Access.canWrite(user), false);
    assert.equal(Access.canAdmin(user), true);
  }
  const session = Object.assign(member('admin'), { storedRole: 'administrador' });
  assert.equal(Access.canWrite(session), false);
  assert.equal(Access.canAdmin(session), true);
});

test('una membresía inactiva no conserva permisos', () => {
  const user = member('admin', false);
  assert.equal(Access.canRead(user), false);
  assert.equal(Access.canWrite(user), false);
  assert.equal(Access.canAdmin(user), false);
});
