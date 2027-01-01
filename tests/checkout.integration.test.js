const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { prisma, fixtures } = require('./helpers/fixtures');
const request = require('supertest');
const { app } = require('../src/app');
let f;
beforeEach(async () => { f = await fixtures(); });
after(() => prisma.$disconnect());
const as = (method, url, index = 1) => request(app)[method](url).set('Authorization', `Bearer ${f.tokens[index]}`);
const address = { nombre: 'Alice', telefono: '4421234567', domicilio: 'Calle Prueba 123', ciudad: 'Queretaro', estadoDireccion: 'Queretaro', codigoPostal: '76000' };
async function cart(index = 1) {
  const add = await as('post', '/crearCarrito', index).send({ inventario: f.inventory.id, cantidad: 1, subtotal: 0.01 });
  assert.equal(add.status, 200);
  const quote = await as('get', '/carrito/cotizacion', index);
  assert.equal(quote.status, 200);
  return quote.body;
}
const buy = (quote, key, index = 1, extra = {}) => as('post', '/procesarCompra', index).set('Idempotency-Key', key).send({ quoteHash: quote.quoteHash, metodo: 'efectivo', direccionEntrega: address, ...extra });
test('cart ignores forged subtotal and rejects invalid quantities', async () => {
  for (const cantidad of [-1, 0, 1.5, null, 'bad']) assert.equal((await as('post', '/crearCarrito').send({ inventario: f.inventory.id, cantidad, subtotal: 1 })).status, 400);
  const quote = await cart();
  assert.equal(quote.total, '166.00');
  assert.equal(quote.items[0].subtotal, '100.00');
});
test('coverage uses the longest postal prefix and binds the server quote to the destination', async t => {
  const oldRates = process.env.DELIVERY_RATES;
  t.after(() => {
    if (oldRates === undefined) delete process.env.DELIVERY_RATES;
    else process.env.DELIVERY_RATES = oldRates;
  });
  process.env.DELIVERY_RATES = '76:75,76000:35.50,01:0';
  const quote = code => as('get', '/carrito/cotizacion').query({ codigoPostal: code });
  const submit = (q, codigoPostal) => buy(q, 'delivery-zone', 1, { direccionEntrega: { ...address, codigoPostal } });
  await as('get', '/carrito/cotizacion').expect(200);
  await as('post', '/crearCarrito').send({ inventario: f.inventory.id, cantidad: 1 }).expect(200);
  await as('get', '/carrito/cotizacion').expect(400);
  await quote('123').expect(400);
  const outside = await quote('98765').expect(409);
  assert.equal(outside.body.error.code, 'OUT_OF_COVERAGE');
  assert.equal((await quote('01000')).body.envio, '0.00');
  const first = (await quote('76100')).body;
  assert.equal(first.envio, '75.00');
  assert.equal((await submit(first, '76101')).status, 409);
  assert.equal((await submit(first, '98765')).status, 409);
  assert.equal(await prisma.tpagos.count(), 0);
  const exact = (await quote('76000')).body;
  assert.equal(exact.total, '151.50');
  const created = await submit(exact, '76000');
  assert.equal(created.status, 200);
  assert.equal((await prisma.customerOrder.findFirst()).envio.toFixed(2), '35.50');
  process.env.DELIVERY_RATES = '01:100';
  assert.equal((await submit(exact, '76000')).body.pagoId, created.body.pagoId);
});
test('cash checkout is pending and idempotent, identity comes from token', async () => {
  const quote = await cart();
  const payload = { usuario: f.users[2].id };
  const first = await buy(quote, 'same-request-0001', 1, payload);
  assert.equal(first.status, 200);
  assert.equal(first.body.estado, 'pendiente');
  const again = await buy(quote, 'same-request-0001', 1, payload);
  assert.equal(again.status, 200); assert.equal(again.body.pagoId, first.body.pagoId);
  assert.equal(await prisma.tpagos.count(), 1);
  assert.equal((await prisma.customerOrder.findFirst()).userId, f.users[1].id);
  assert.equal((await prisma.tinventario.findFirst()).cantidad, 4);
  assert.equal((await buy(quote, 'same-request-0001', 1, { direccionEntrega: { ...address, domicilio: 'Otra direccion 123' } })).status, 409);
});
test('one last unit has only one winner under concurrent checkout', async () => {
  await prisma.tinventario.update({ where: { id: f.inventory.id }, data: { cantidad: 1 } });
  const a = await cart(1), b = await cart(2);
  const responses = await Promise.all([buy(a, 'concurrent-alice', 1), buy(b, 'concurrent-bob', 2)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  assert.equal(await prisma.tpagos.count(), 1);
  assert.equal(await prisma.tventas.count(), 1);
  assert.equal((await prisma.tinventario.findFirst()).cantidad, 0);
});
test('duplicate concurrent request produces a single purchase', async () => {
  const quote = await cart();
  const responses = await Promise.all([buy(quote, 'duplicate-request'), buy(quote, 'duplicate-request')]);
  assert.deepEqual(responses.map(r => r.status), [200, 200]);
  assert.equal(responses[0].body.pagoId, responses[1].body.pagoId);
  assert.equal(await prisma.tventas.count(), 1);
});
test('changed price or inactive product invalidates checkout', async () => {
  const quote = await cart();
  await prisma.tproductos.update({ where: { id: f.product.id }, data: { precioVenta: 120 } });
  assert.equal((await buy(quote, 'changed-price')).status, 409);
  await prisma.tproductos.update({ where: { id: f.product.id }, data: { estatus: 'INACTIVO' } });
  assert.equal((await buy(quote, 'inactive-product')).status, 409);
  assert.equal(await prisma.tpagos.count(), 0);
});
const closeBranch = () => require('../src/services/BranchService')
  .deactivateBranch(f.branch.id, '127.0.0.1', f.users[0].id);

test('closed branch disappears from the catalog and other branch availability', async () => {
  const { nombre, telefono, direccion, gerenteId } = f.branch;
  const other = await prisma.tsucursales.create({ data: { nombre: nombre + ' 2', telefono, direccion, gerenteId, estatus: 'ACTIVO' } });
  const stock = await prisma.tinventario.create({ data: {
    producto: f.product.id, sucursal: other.id, proveedor: f.inventory.proveedor, cantidad: 2, estatus: 'ACTIVO',
  } });
  await closeBranch();
  const catalog = await request(app).get('/api/v1/catalog').expect(200);
  assert.deepEqual(catalog.body.items.map(item => item.id), [stock.id]);
  await request(app).get('/productoDetalle/' + f.inventory.id).expect(404);
  const detail = await request(app).get('/productoDetalle/' + stock.id).expect(200);
  assert.deepEqual(detail.body.disponibilidad.map(item => item.id), [stock.id]);
  await as('post', '/crearCarrito').send({ inventario: stock.id, cantidad: 1 }).expect(200);
  const quote = await as('get', '/carrito/cotizacion').expect(200);
  assert.equal((await buy(quote.body, 'active-branch')).status, 200);
});

test('closing a branch blocks cart writes and quotes but still allows removal', async () => {
  const quote = await cart();
  await closeBranch();
  await as('post', '/crearCarrito').send({ inventario: f.inventory.id, cantidad: 1 }).expect(409);
  await as('put', '/editarCarrito').send({ id: quote.items[0].id, cantidad: 2 }).expect(409);
  const unavailable = await as('get', '/carrito/cotizacion').expect(409);
  assert.match(unavailable.text, /Planta/);
  const saved = await as('get', '/verCarrito/' + f.users[1].id).expect(200);
  assert.equal(saved.body[0].disponible, false);
  await as('delete', '/eliminarCarrito/' + quote.items[0].id).expect(200);
  const empty = await as('get', '/carrito/cotizacion').expect(200);
  assert.equal(empty.body.total, '0.00');
});

test('a stock drop allows the cart to retain the remaining units at current prices', async () => {
  const line = await as('post', '/crearCarrito').send({ inventario: f.inventory.id, cantidad: 5 }).expect(200);
  await prisma.tinventario.update({ where: { id: f.inventory.id }, data: { cantidad: 2 } });
  await as('get', '/carrito/cotizacion').expect(409);
  const saved = await as('get', '/verCarrito/' + f.users[1].id).expect(200);
  assert.equal(saved.body[0].disponible, true);
  assert.equal(saved.body[0].inventario_cant, 2);
  await as('put', '/editarCarrito').send({ id: line.body.id, cantidad: 2 }).expect(200);
  const quote = await as('get', '/carrito/cotizacion').expect(200);
  assert.equal(quote.body.total, '282.00');
});

test('closing after quote invalidates checkout without moving inventory or charging', async () => {
  const quote = await cart();
  await closeBranch();
  assert.equal((await buy(quote, 'closed-branch')).status, 409);
  assert.equal(await prisma.tpagos.count(), 0);
  assert.equal(await prisma.tventas.count(), 0);
  assert.equal(await prisma.inventoryMovement.count(), 0);
  assert.equal(await prisma.tpedido.count(), 1);
  assert.equal((await prisma.tinventario.findFirst()).cantidad, 5);
});

test('checkout normalizes formatted phones before comparing retries and requires ten digits', async () => {
  const quote = await cart();
  const submit = telefono => buy(quote, 'phone-retry', 1, { direccionEntrega: { ...address, telefono } });
  for (const invalid of ['', null, '442abc1234567', '+52 4421234567', '44212345678', '----------']) {
    assert.equal((await submit(invalid)).status, 400);
  }
  const order = await submit('(442) 123-4567');
  assert.equal(order.status, 200);
  assert.equal((await submit('4421234567')).body.pagoId, order.body.pagoId);
  assert.equal((await prisma.customerOrder.findFirst()).direccionEnvio.telefono, '4421234567');
  assert.equal(await prisma.tpagos.count(), 1);
});

test('unverified PayPal and incomplete delivery address are rejected', async () => {
  const quote = await cart();
  assert.equal((await buy(quote, 'fake-paypal-key', 1, { metodo: 'paypal', referencia: 'fake' })).status, 400);
  assert.equal((await buy(quote, 'invalid-address', 1, { direccionEntrega: {} })).status, 400);
  assert.equal(await prisma.tpagos.count(), 0);
  assert.equal((await prisma.tinventario.findFirst()).cantidad, 5);
});
test('checkout enforces delivery field lengths and valid coordinate pairs, like the address book', async () => {
  const quote = await cart();
  const submit = patch => buy(quote, 'validated-delivery', 1, { direccionEntrega: { ...address, ...patch } });
  for (const patch of [
    { nombre: 'Ab' }, { domicilio: 'Calle' }, { ciudad: 'x' }, { estadoDireccion: 'x' },
    { latitud: true, longitud: 10 }, { latitud: ' ', longitud: 10 }, { latitud: 91, longitud: 10 },
    { latitud: 0 }, { longitud: 0 }, { referenciasDomicilio: ['invalid'] },
  ]) {
    assert.equal((await submit(patch)).status, 400, JSON.stringify(patch));
  }
  const order = await submit({ latitud: '0', longitud: '-99.45', correo: 'ignored@example.test' });
  assert.equal(order.status, 200);
  const stored = await prisma.customerOrder.findUnique({ where: { id: order.body.pedidoId } });
  assert.deepEqual(stored.direccionEnvio, { ...address, referenciasDomicilio: '', latitud: 0, longitud: -99.45 });
});
test('database error during sale insertion rolls back payment, stock and cart', async () => {
  const quote = await cart();
  await prisma.$executeRawUnsafe(`CREATE FUNCTION fail_test_sale() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$ LANGUAGE plpgsql`);
  await prisma.$executeRawUnsafe('CREATE TRIGGER fail_test_sale BEFORE INSERT ON tventas FOR EACH ROW EXECUTE FUNCTION fail_test_sale()');
  try {
    assert.equal((await buy(quote, 'rollback-request')).status, 500);
    assert.equal(await prisma.tpagos.count(), 0);
    assert.equal(await prisma.tpedido.count(), 1);
    assert.equal((await prisma.tinventario.findFirst()).cantidad, 5);
  } finally {
    await prisma.$executeRawUnsafe('DROP TRIGGER fail_test_sale ON tventas');
    await prisma.$executeRawUnsafe('DROP FUNCTION fail_test_sale()');
  }
});
