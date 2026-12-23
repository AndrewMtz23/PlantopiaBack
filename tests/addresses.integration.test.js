const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { prisma, fixtures } = require('./helpers/fixtures');
const request = require('supertest');
const { app } = require('../src/app');
let f;
beforeEach(async () => { f = await fixtures(); });
after(() => prisma.$disconnect());
const address = { etiqueta: 'Casa', nombre: 'Alice Test', telefono: '4421234567', domicilio: 'Calle Prueba 123', ciudad: 'Querétaro', estadoDireccion: 'Querétaro', codigoPostal: '76000', referenciasDomicilio: '' };
const api = (method, suffix = '', token = f.tokens[1]) => request(app)[method]('/perfil/direcciones' + suffix).set('Authorization', `Bearer ${token}`);
test('address book normalizes national phone formatting and rejects invalid characters', async () => {
  const entry = await create({ telefono: '(442) 123-4567' });
  assert.ok(!('userId' in entry) && !('createdAt' in entry) && !('updatedAt' in entry));
  assert.equal(entry.telefono, '4421234567');
  await api('put', '/' + entry.id).send({ ...address, telefono: '442a1234567' }).expect(400);
});
async function create(extra = {}) { const r = await api('post').send({ ...address, ...extra }); assert.equal(r.status, 201); return r.body.direccion; }

test('address book CRUD keeps exactly one default', async () => {
  assert.deepEqual((await api('get')).body.direcciones, []);
  const a = await create();
  const b = await create({ etiqueta: 'Trabajo' });
  assert.equal(a.predeterminada, true); assert.equal(b.predeterminada, false);
  assert.equal((await api('put', `/${b.id}`).send({ ...address, etiqueta: 'Oficina', predeterminada: true })).status, 200);
  let list = (await api('get')).body.direcciones;
  assert.equal(list.filter(x => x.predeterminada).length, 1);
  assert.equal(list[0].id, b.id);
  assert.equal((await api('delete', `/${b.id}`)).status, 204);
  list = (await api('get')).body.direcciones;
  assert.equal(list[0].id, a.id); assert.equal(list[0].predeterminada, true);
  assert.equal((await api('delete', `/${a.id}`)).status, 204);
  assert.deepEqual((await api('get')).body.direcciones, []);
});

test('addresses require ownership and reject forged fields, partial coordinates and invalid data', async () => {
  const a = await create();
  assert.equal((await request(app).get('/perfil/direcciones')).status, 401);
  for (const token of [f.tokens[0], f.tokens[2]]) {
    assert.deepEqual((await api('get', '', token)).body.direcciones, []);
    assert.equal((await api('put', `/${a.id}`, token).send(address)).status, 404);
    assert.equal((await api('delete', `/${a.id}`, token)).status, 404);
  }
  for (const extra of [{ userId: f.users[2].id }, { id: a.id }, { telefono: '123' }, { codigoPostal: 'x' }, { nombre: '' }, { domicilio: 'x' }, { ciudad: '' }, { etiqueta: '' }, { predeterminada: 'true' }, { latitud: 0 }, { latitud: true, longitud: 0 }, { latitud: 100, longitud: 0 }]) {
    assert.equal((await api('post').send({ ...address, ...extra })).status, 400, JSON.stringify(extra));
  }
  assert.equal((await api('put', '/no-id').send(address)).status, 400);
  const zero = await create({ latitud: 0, longitud: 0 });
  assert.equal(Number(zero.latitud), 0);
});

test('concurrent default selection leaves one default', async () => {
  const a = await create(); const b = await create({ etiqueta: 'Trabajo' });
  const results = await Promise.all([a, b].map(x => api('put', `/${x.id}/predeterminada`).send({})));
  results.forEach(r => assert.equal(r.status, 200));
  assert.equal((await api('get')).body.direcciones.filter(x => x.predeterminada).length, 1);
});

test('default-only operation preserves recent edits and cannot select another account address', async () => {
  const a = await create(); const b = await create({ etiqueta: 'Trabajo' });
  await api('put', `/${b.id}`).send({ ...address, nombre: 'Nombre actualizado', domicilio: 'Dirección corregida 456' });
  assert.equal((await api('put', `/${b.id}/predeterminada`).send({})).status, 200);
  const current = (await api('get')).body.direcciones[0];
  assert.equal(current.id, b.id); assert.equal(current.nombre, 'Nombre actualizado');
  assert.equal(current.domicilio, 'Dirección corregida 456');
  assert.equal((await api('put', `/${a.id}/predeterminada`, f.tokens[2]).send({})).status, 404);
  assert.equal((await api('put', `/${b.id}/predeterminada`).send({ nombre: 'Unwanted update' })).status, 400);
});

test('address count limit does not prevent editing or deleting existing addresses', async () => {
  const first = await create();
  for (let i = 1; i < 20; i++) await create({ etiqueta: `Lugar ${i}` });
  assert.equal((await api('post').send(address)).status, 409);
  assert.equal((await api('put', `/${first.id}`).send({ ...address, etiqueta: 'Principal' })).status, 200);
  await api('delete', `/${first.id}`);
  await create({ etiqueta: 'Nueva' });
  assert.equal((await api('get')).body.direcciones.length, 20);
});

test('editing or deleting saved addresses never changes an order snapshot or a retry', async () => {
  const saved = await create();
  await request(app).post('/crearCarrito').set('Authorization', `Bearer ${f.tokens[1]}`).send({ inventario: f.inventory.id, cantidad: 1 });
  const quote = await request(app).get('/carrito/cotizacion').set('Authorization', `Bearer ${f.tokens[1]}`);
  const { etiqueta: _etiqueta, ...delivery } = address;
  const payload = { metodo: 'efectivo', quoteHash: quote.body.quoteHash, direccionEntrega: delivery };
  const buy = () => request(app).post('/procesarCompra').set('Authorization', `Bearer ${f.tokens[1]}`).set('Idempotency-Key', 'address-snapshot-test').send(payload);
  const first = await buy(); assert.equal(first.status, 200);
  assert.equal((await api('put', `/${saved.id}`).send({ ...address, domicilio: 'Otra Calle 456' })).status, 200);
  await api('delete', `/${saved.id}`);
  const retry = await buy(); assert.equal(retry.status, 200); assert.equal(retry.body.pagoId, first.body.pagoId);
  const order = await prisma.customerOrder.findUniqueOrThrow({ where: { id: first.body.pedidoId, userId: f.users[1].id } });
  assert.equal(order.direccionEnvio.domicilio, address.domicilio);
  assert.equal(await prisma.tpagos.count(), 1);
});
