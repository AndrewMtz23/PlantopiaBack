const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { prisma, fixtures } = require('./helpers/fixtures');
let f;
beforeEach(async () => { f = await fixtures(); });
after(() => prisma.$disconnect());
test('database rejects duplicate normalized email', async () => {
  await assert.rejects(prisma.tusuarios.update({ where: { id: f.users[2].id }, data: { correo: f.users[1].correo } }));
});
test('database rejects negative inventory and nonpositive cart quantity', async () => {
  await assert.rejects(prisma.tinventario.update({ where: { id: f.inventory.id }, data: { cantidad: -1 } }));
  await assert.rejects(prisma.tpedido.create({ data: { usuario: f.users[1].id, inventario: f.inventory.id, cantidad: 0 } }));
});
test('database protects payment and image foreign keys', async () => {
  await assert.rejects(prisma.tpagos.create({ data: { pedidoId: 99999, idempotencyKey: 'foreign-key-test', metodo: 'EFECTIVO', monto: '100' } }));
  await assert.rejects(prisma.tproducto_imagenes.create({ data: { producto: 99999, ruta: 'test' } }));
});
test('money uses exact decimals and cart rows are unique per owner/inventory', async () => {
  const product = await prisma.tproductos.update({ where: { id: f.product.id }, data: { precioVenta: '0.10' } });
  assert.equal(product.precioVenta.toFixed(2), '0.10');
  const data = { usuario: f.users[1].id, inventario: f.inventory.id, cantidad: 1 };
  await prisma.tpedido.create({ data });
  await assert.rejects(prisma.tpedido.create({ data }));
});

test('PostgreSQL rejects invalid amounts, references, balances and shipments with the named checks', async () => {
  const { pedidoId, pagoId } = await require('./helpers/fixtures').cashOrder(f);
  const shipment = await prisma.shipment.create({ data: { pedidoId } });
  const line = await prisma.tventas.findFirstOrThrow({ where: { pedidoId } });
  const checks = [
    ['tinventario_reservado_chk', 'UPDATE tinventario SET reservado = cantidad + 1'],
    ['inventory_movements_saldo_chk', 'UPDATE inventory_movements SET "after" = "after" + 1'],
    ['inventory_reservations_cantidad_chk', 'UPDATE inventory_reservations SET cantidad = 0'],
    ['tproductos_precios_chk', 'UPDATE tproductos SET "precioVenta" = -1'],
    ['orders_montos_chk', 'UPDATE orders SET total = -1'],
    ['tventas_montos_chk', 'UPDATE tventas SET "costoUnitario" = -1'],
    ['tpagos_monto_chk', 'UPDATE tpagos SET monto = 0'],
    ['tpagos_referencia_chk', "UPDATE tpagos SET proveedor = NULL, referencia = 'invalid'"],
    ['refunds_monto_chk', 'INSERT INTO refunds ("pagoId", monto, motivo, "idempotencyKey", "updatedAt") VALUES ($1, 0, \'test\', \'test\', now())', pagoId],
    ['shipment_items_cantidad_chk', 'INSERT INTO shipment_items ("shipmentId", "ventaId", cantidad) VALUES ($1, $2, 0)', shipment.id, line.id],
  ];
  const names = await prisma.$queryRaw`SELECT conname FROM pg_constraint WHERE contype = 'c' AND convalidated`;
  for (const [constraint, sql, ...values] of checks) {
    assert.ok(names.some(row => row.conname === constraint), constraint);
    await assert.rejects(prisma.$executeRawUnsafe(sql, ...values), /23514/, constraint);
  }
});

test('anonymization revokes identity and removes the delivery copy without deleting sales', async () => {
  const { pedidoId } = await require('./helpers/fixtures').cashOrder(f);
  const userId = f.users[1].id;
  await prisma.authAccount.create({ data: { userId, proveedor: 'GOOGLE', providerAccountId: 'test-account' } });
  await require('../src/services/UserService').deleteUser(userId, f.users[0].id);
  const user = await prisma.tusuarios.findUniqueOrThrow({ where: { id: userId } });
  assert.equal(user.clave, null);
  assert.equal(user.estatus, 'INACTIVO');
  assert.notEqual(user.correo, f.users[1].correo);
  assert.ok(user.tokenVersion > f.users[1].tokenVersion);
  assert.equal(await prisma.authAccount.count({ where: { userId } }), 0);
  const order = await prisma.customerOrder.findUniqueOrThrow({ where: { id: pedidoId } });
  assert.deepEqual(order.direccionEnvio, {});
  assert.equal(await prisma.tventas.count({ where: { pedidoId } }), 1);
});
