const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac, randomBytes, randomUUID } = require('node:crypto');
const request = require('supertest');
process.env.NODE_ENV = 'test';
process.env.FAKE_WEBHOOK_SECRET = randomBytes(32).toString('hex');
const { prisma, fixtures } = require('./helpers/fixtures');
const { app } = require('../src/app');

after(() => prisma.$disconnect());

const paid = { eventId: 'evt-1', tipo: 'PAGADO', referencia: 'charge-1', monto: '100.00', moneda: 'MXN' };
function webhook(changes = {}, suffix = '') {
  const raw = JSON.stringify({ ...paid, ...changes }, null, 2);
  const signature = createHmac('sha256', process.env.FAKE_WEBHOOK_SECRET).update(raw).digest('hex');
  return request(app).post('/api/payments/webhook/fake').type('json').set('X-Signature', signature).send(raw + suffix);
}

test('signature covers the original bytes, including whitespace', async () => {
  await webhook({}, ' ').expect(401);
});

test('fake provider disabled outside tests', async () => {
  process.env.NODE_ENV = 'production';
  try {
    await webhook().expect(503);
  } finally {
    process.env.NODE_ENV = 'test';
  }
});

async function setup() {
  const { users, tokens, inventory, product, branch } = await fixtures();
  await prisma.tinventario.update({ where: { id: inventory.id }, data: { cantidad: 5, reservado: 1 } });
  const order = await prisma.customerOrder.create({ data: {
    userId: users[1].id, folio: 'TEST-1', direccionEnvio: {}, subtotal: '100', total: '100',
    idempotencyKey: randomUUID(), requestHash: 'a'.repeat(64),
    reservas: { create: { inventoryId: inventory.id, cantidad: 1, expiresAt: new Date(Date.now() + 60000) } },
    renglones: { create: { producto: product.id, inventario: inventory.id, sucursal: branch.id, nombreProducto: product.nombre,
      sku: product.sku, cantidad: 1, precioUnitario: '100', costoUnitario: '50', total: '100' } },
    pagos: { create: { metodo: 'TARJETA', monto: '100', proveedor: 'fake', referencia: paid.referencia, idempotencyKey: randomUUID() } },
  }, include: { pagos: true } });
  const paymentId = order.pagos[0].id;
  const refund = (monto, key = randomUUID(), actor = 0) => request(app).post('/api/payments/' + paymentId + '/refunds')
    .auth(tokens[actor], { type: 'bearer' }).set('Idempotency-Key', key).send({ monto, motivo: 'Devolución' });
  return {
    refund, paymentId,
    stock: () => prisma.tinventario.findUniqueOrThrow({ where: { id: inventory.id }, select: { cantidad: true, reservado: true } }),
    payment: () => prisma.tpagos.findUniqueOrThrow({ where: { id: paymentId }, include: { pedido: true } }),
  };
}

test('concurrent duplicates and stale events cannot charge twice or regress a payment', async () => {
  const f = await setup();
  await Promise.all([webhook().expect(200), webhook().expect(200)]);
  await webhook({ eventId: 'evt-2', tipo: 'FALLIDO' }).expect(200);
  await webhook({ eventId: 'evt-3', tipo: 'AUTORIZADO' }).expect(200);
  await webhook({ eventId: 'evt-4' }).expect(200);
  assert.deepEqual(await f.stock(), { cantidad: 4, reservado: 0 });
  assert.equal(await prisma.inventoryMovement.count(), 1);
  assert.equal(await prisma.paymentEvent.count({ where: { processedAt: { not: null } } }), 4);
  assert.equal((await f.payment()).estado, 'PAGADO');
});

test('failure releases stock only once', async () => {
  const f = await setup();
  await webhook({ tipo: 'FALLIDO' }).expect(200);
  await webhook({ tipo: 'FALLIDO', eventId: 'evt-2' }).expect(200);
  assert.deepEqual(await f.stock(), { cantidad: 5, reservado: 0 });
  assert.equal((await f.payment()).pedido.estado, 'CANCELADO');
});

test('mismatched payment details and malformed amounts cannot settle an order', async () => {
  const f = await setup();
  await webhook({ monto: '99.99' }).expect(409);
  await webhook({ moneda: 'USD', eventId: 'evt-2' }).expect(409);
  await webhook({ referencia: 'unknown', eventId: 'evt-3' }).expect(404);
  await webhook({ monto: '100.001' }).expect(400);
  await webhook({ cvv: 'invalid' }).expect(400);
  assert.equal((await f.payment()).estado, 'PENDIENTE');
  assert.deepEqual(await f.stock(), { cantidad: 5, reservado: 1 });
});

test('refunds count pending and completed amounts, even for concurrent requests', async () => {
  const f = await setup();
  await webhook().expect(200);
  await f.refund('1', randomUUID(), 1).expect(403);
  await f.refund('0.001').expect(400);
  const keys = [randomUUID(), randomUUID()];
  const results = await Promise.all(keys.map(key => f.refund('60.50', key)));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const key = keys[results.findIndex(r => r.status === 200)];
  await f.refund('60.50', key).expect(200);
  await f.refund('10', key).expect(409);
  await prisma.refund.create({ data: { pagoId: f.paymentId, monto: '10', motivo: 'En curso', idempotencyKey: randomUUID() } });
  await f.refund('29.51').expect(409);
  await f.refund('29.50').expect(200);
  assert.equal((await f.payment()).estado, 'REEMBOLSADO_PARCIAL');
  assert.equal(await prisma.refund.count(), 3);
});

test('a full refund updates the order and resists stale success events', async () => {
  const f = await setup();
  await webhook().expect(200);
  await f.refund('100').expect(200);
  await webhook({ eventId: 'evt-2' }).expect(200);
  const payment = await f.payment();
  assert.equal(payment.estado, 'REEMBOLSADO');
  assert.equal(payment.pedido.estado, 'REEMBOLSADO');
});

async function expireConcurrently() {
  const { expireReservations } = require('../src/services/OrderService');
  const f = await setup();
  await prisma.inventoryReservation.updateMany({ data: { expiresAt: new Date(Date.now() - 10000) } });
  const counts = await Promise.all([expireReservations(), expireReservations()]);
  assert.deepEqual(counts.sort(), [0, 1]);
  assert.deepEqual(await f.stock(), { cantidad: 5, reservado: 0 });
  assert.equal((await f.payment()).pedido.estado, 'CANCELADO');
  assert.equal(await prisma.orderStatusHistory.count({ where: { estadoNuevo: 'CANCELADO' } }), 1);
  return f;
}

test('two expiry workers release once and a late payment reclaims available stock', async () => {
  const f = await expireConcurrently();
  await webhook().expect(200);
  assert.deepEqual(await f.stock(), { cantidad: 4, reservado: 0 });
  assert.equal((await f.payment()).pedido.estado, 'PAGADO');
  assert.equal(await prisma.inventoryReservation.count({ where: { estado: 'CONFIRMADA' } }), 1);
});

test('a late payment without stock raises one refund alert and never oversells', async () => {
  const f = await expireConcurrently();
  await prisma.tinventario.updateMany({ data: { cantidad: 0 } });
  await webhook().expect(200);
  await webhook().expect(200);
  const payment = await f.payment();
  assert.deepEqual(await f.stock(), { cantidad: 0, reservado: 0 });
  assert.equal(payment.pedido.estado, 'CANCELADO');
  assert.equal(payment.metadata.requiereReembolso, true);
  assert.equal(await prisma.tlogs.count({ where: { accion: 'reembolso_requerido', entidadId: payment.id } }), 1);
  await f.refund('100.00').expect(200);
  assert.equal((await f.payment()).pedido.estado, 'REEMBOLSADO');
});

test('a failed settlement remains unprocessed and can be retried after inventory repair', async () => {
  const f = await setup();
  await prisma.tinventario.updateMany({ data: { reservado: 0 } });
  await webhook().expect(500);
  const event = await prisma.paymentEvent.findFirstOrThrow();
  assert.equal(event.processedAt, null);
  assert.equal((await f.payment()).estado, 'PENDIENTE');
  await prisma.tinventario.updateMany({ data: { reservado: 1 } });
  await webhook().expect(200);
  assert.deepEqual(await f.stock(), { cantidad: 4, reservado: 0 });
  const processed = await prisma.paymentEvent.findUniqueOrThrow({ where: { id: event.id } });
  assert.ok(processed.processedAt);
  assert.equal(processed.intentos, 2);
});

test('success after a failed payment requires a refund and cannot revive a cancelled order', async () => {
  const f = await setup();
  await webhook({ tipo: 'FALLIDO' }).expect(200);
  await webhook({ eventId: 'evt-2' }).expect(200);
  const payment = await f.payment();
  assert.equal(payment.pedido.estado, 'CANCELADO');
  assert.equal(payment.estado, 'PAGADO');
  assert.equal(payment.metadata.requiereReembolso, true);
  assert.deepEqual(await f.stock(), { cantidad: 5, reservado: 0 });
});

test('cash refund is an administrative record with no gateway transfer', async () => {
  const f = await setup();
  await prisma.customerOrder.updateMany({ data: { estado: 'ENTREGADO' } });
  await prisma.tpagos.updateMany({ data: {
    metodo: 'EFECTIVO', estado: 'PAGADO', fechaCobro: new Date(), proveedor: null, referencia: null,
  } });
  await f.refund('100').expect(200);
  const refund = await prisma.refund.findFirstOrThrow();
  assert.equal(refund.estado, 'COMPLETADO');
  assert.equal(refund.referencia, null);
  assert.equal((await f.payment()).pedido.estado, 'REEMBOLSADO');
});
