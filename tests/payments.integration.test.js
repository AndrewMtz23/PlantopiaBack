const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { prisma, fixtures } = require('./helpers/fixtures');
const request = require('supertest');
const { app } = require('../src/app');
let f, payment;
beforeEach(async () => {
  f = await fixtures();
  const { pagoId, pedidoId } = await require('./helpers/fixtures').cashOrder(f);
  payment = { id: pagoId, pedidoId };
});
after(() => prisma.$disconnect());
const as = (method, url, index = 0) => request(app)[method](url).set('Authorization', `Bearer ${f.tokens[index]}`);
test('only administrator can confirm cash and retry is harmless', async () => {
  const url = `/pagos/${payment.id}/confirmar-efectivo`;
  assert.equal((await as('post', url, 1)).status, 403);
  assert.equal((await as('post', url)).status, 200);
  assert.equal((await as('post', url)).status, 200);
  const paid = await prisma.tpagos.findUnique({ where: { id: payment.id } });
  assert.equal(paid.estado, 'PAGADO'); assert.equal(paid.cobradoPorId, f.users[0].id);
  assert.equal(await prisma.tlogs.count({ where: { accion: 'confirmar_cobro' } }), 1);
});
test('cancel unpaid order restores stock exactly once across repeated calls', async () => {
  const url = `/pedidos/estado/${payment.pedidoId}`;
  const responses = await Promise.all([as('put', url).send({ status: 'cancelado' }), as('put', url).send({ status: 'cancelado' })]);
  assert.deepEqual(responses.map(r => r.status), [200, 200]);
  assert.equal((await prisma.tinventario.findFirst()).cantidad, 5);
  assert.equal((await prisma.tpagos.findFirst()).estado, 'CANCELADO');
  assert.equal((await as('post', `/pagos/${payment.id}/confirmar-efectivo`)).status, 409);
});
test('paid orders cannot be cancelled through either endpoint', async () => {
  await prisma.tpagos.update({ where: { id: payment.id }, data: { estado: 'PAGADO', fechaCobro: new Date() } });
  for (const url of [`/pedidos/estado/${payment.pedidoId}`, `/actualizarSeguimientoPago/${payment.id}`]) {
    const response = await as('put', url).send(url.includes('pedidos') ? { status: 'cancelado' } : { estadoEntrega: 'cancelado' });
    assert.equal(response.status, 409);
  }
  assert.equal((await prisma.tinventario.findFirst()).cantidad, 4);
});
test('staff can assign once and another courier cannot read or change that shipment', async () => {
  await prisma.tusuarios.update({ where: { id: f.users[2].id }, data: { tipo: 'REPARTIDOR' } });
  f.tokens[2] = require('../src/utils/jwt').signAuthToken({ idUsuario: f.users[2].id, tipo: 4, tokenVersion: 0 });
  await transition('listo').expect(200);
  const results = await Promise.all([2,3].map(i => as('post', '/reparto/asignar/' + payment.pedidoId).send({ repartidorId: f.users[i].id })));
  assert.deepEqual(results.map(r => r.status).sort(), [200,409]);
  const other = results[0].status === 200 ? 3 : 2;
  assert.deepEqual((await as('get', '/reparto/mis-entregas', other).expect(200)).body, []);
  await transition('entregado', other).expect(403);
});
const transition = (status, actor = 0, extra = {}) =>
  as('put', '/commerce/pedidos/estado/' + payment.pedidoId, actor).send({ status, ...extra });
const assign = () => as('post', '/commerce/reparto/asignar/' + payment.pedidoId).send({ repartidorId: f.users[3].id }).expect(200);
const assigned = () => as('get', '/reparto/mis-entregas', 3).expect(200);
const pending = () => as('get', '/pedidos/pendientes').expect(200);
const receipt = { recepcionConfirmada: true };

test('couriers cannot browse or self-assign unassigned deliveries and see contact only in transit', async () => {
  const direccionEntrega = (await prisma.customerOrder.findUnique({where:{id:payment.pedidoId}})).direccionEnvio;
  await transition('listo').expect(200);
  await as('get','/api/v1/reparto/disponibles',3).expect(404);
  await as('post','/reparto/asignar/' + payment.pedidoId,3).send({ repartidorId:f.users[3].id }).expect(403);
  assert.deepEqual((await assigned()).body, []);
  const taken = await assign();
  assert.doesNotMatch(taken.text, /requestHash|idempotencyKey|precioCompra|costoUnitario/);
  const [mine] = (await assigned()).body;
  assert.equal(mine.saldoPorCobrar, '166.00');
  assert.deepEqual(mine.direccionEntrega, direccionEntrega);
  assert.doesNotMatch(JSON.stringify(mine), /tusuarios|requestHash|idempotencyKey|costoUnitario|precioCompra/);
  const delivered = await transition('entregado', 3).expect(200);
  assert.doesNotMatch(delivered.text, /Avenida|requestHash/);
  assert.doesNotMatch((await assigned()).text, /Avenida|4421112222/);
  assert.equal((await pending()).body[0].repartidorId, f.users[3].id);
  await as('post', '/pagos/' + payment.id + '/confirmar-efectivo').expect(200);
  assert.deepEqual((await pending()).body, []);
  assert.equal((await assigned()).body[0].saldoPorCobrar, '0.00');
});

test('an unsuccessful delivery needs physical receipt before retry or a single stock return', async () => {
  await transition('listo').expect(200);
  await assign();
  await transition('ausente', 1).expect(403);
  await transition('ausente', 3).expect(200);
  assert.equal((await pending()).body[0].estadoEntrega, 'ausente');
  await transition('entregado', 3).expect(403);
  await transition('listo').expect(409);
  await transition('cancelado', 0, { recepcionConfirmada: 'true' }).expect(409);
  await transition('listo', 0, receipt).expect(200);
  assert.equal((await pending()).body[0].estadoEntrega, 'listo');
  assert.equal((await prisma.tinventario.findFirst()).cantidad, 4);
  await assign();
  await transition('rechazado', 3).expect(200);
  await transition('cancelado', 3, receipt).expect(403);
  await transition('cancelado').expect(409);
  await Promise.all([transition('cancelado', 0, receipt).expect(200), transition('cancelado', 0, receipt).expect(200)]);
  assert.equal((await prisma.tinventario.findFirst()).cantidad, 5);
  assert.equal(await prisma.inventoryMovement.count({ where: { sourceType: 'cancellation' } }), 1);
  assert.equal(await prisma.tlogs.count({ where: { accion: 'reparto_ausente', usuario: f.users[3].id } }), 1);
});

test('a paid order has zero cash due and cannot be cancelled after a failed delivery', async () => {
  await as('post', '/pagos/' + payment.id + '/confirmar-efectivo').expect(200);
  await transition('listo').expect(200);
  await assign();
  assert.equal((await assigned()).body[0].saldoPorCobrar, '0.00');
  await transition('direccion_incorrecta', 3).expect(200);
  await transition('cancelado', 0, receipt).expect(409);
  await transition('listo', 0, receipt).expect(200);
});

test('a multi-branch order must be consolidated before it becomes available', async () => {
  const second = await prisma.tsucursales.create({ data: { nombre: 'Norte', direccion: 'Calle 2', telefono: '4421110000', gerenteId: f.users[0].id, estatus: 'ACTIVO' } });
  const inventory = await prisma.tinventario.create({ data: { sucursal: second.id, producto: f.product.id, proveedor: f.inventory.proveedor, cantidad: 4, estatus: 'ACTIVO' } });
  await prisma.tventas.create({ data: { producto: f.product.id, pedidoId: payment.pedidoId, sku: f.product.sku, nombreProducto: f.product.nombre, costoUnitario: 50, precioUnitario: 100, inventario: inventory.id, sucursal: second.id, cantidad: 1, total: 100 } });
  await transition('listo').expect(409);
  await as('put', '/actualizarSeguimientoPago/' + payment.id).send({ estadoEntrega: 'listo' }).expect(409);
  await transition('listo', 0, { consolidado: true }).expect(200);
  const [order] = (await pending()).body;
  assert.equal(await prisma.shipmentItem.count(), 2);
  assert.deepEqual(order.sucursales, [f.branch.id, second.id]);
});
test('tracking edits preserve notes without bypassing delivery transitions', async () => {
  const response = await as('put', `/actualizarSeguimientoPago/${payment.id}`).send({ estadoEntrega: 'preparando', notasEntrega: 'Llamar al llegar', guiaEntrega: 'GUIA-1', fechaEstimadaEntrega: '2026-11-01' });
  assert.equal(response.status, 200);
  assert.equal((await prisma.shipment.findFirst()).notas, 'Llamar al llegar');
  assert.equal((await as('put', `/actualizarSeguimientoPago/${payment.id}`).send({ estadoEntrega: 'entregado' })).status, 409);
});
test('customer payment responses never expose purchase costs', async () => {
  await prisma.tventas.updateMany({ where: { pedidoId: payment.pedidoId }, data: { costoUnitario: 50 } });
  for (const url of [`/miPago/${f.users[1].id}/${payment.id}`, `/misPagos/${f.users[1].id}`]) {
    const response = await as('get', url, 1);
    assert.equal(response.status, 200);
    assert.equal(/precioCompra|costoUnitario/.test(JSON.stringify(response.body)), false);
  }
});
test('pending and cancelled orders are excluded from paid sales metrics', async () => {
  const metrics = require('../src/services/MetricService');
  for (const estado of ['PENDIENTE', 'CANCELADO']) {
    await prisma.tpagos.update({ where: { id: payment.id }, data: { estado } });
    const summary = await metrics.getDashboardSummary();
    assert.equal(summary.productosTop.length, 0);
    assert.equal(summary.ventasPorSucursal.length, 0);
    assert.equal(Number(summary.rentabilidadPromedio), 0);
  }
  await prisma.tpagos.update({ where: { id: payment.id }, data: { estado: 'PAGADO', fechaCobro: new Date() } });
  assert.equal((await metrics.getDashboardSummary()).productosTop.length, 1);
});

test('operations counts are scoped by role and exclude finished or unrelated work', async () => {
  const get = index => as('get', '/api/v1/pedidos/resumen', index);
  await get(1).expect(403);
  const staff = await prisma.tusuarios.update({ where: { id: f.users[2].id }, data: { tipo: 'EMPLEADO' } });
  f.tokens[2] = require('../src/utils/jwt').signAuthToken({ idUsuario: staff.id, tipo: 3, tokenVersion: staff.tokenVersion });
  await get(0).expect(200, { preparando: 1, listos: 0, incidencias: 0, inventario: 1, cobros: 0 });
  await get(2).expect(200, { preparando: 1, listos: 0, incidencias: 0, inventario: 1 });
  await transition('listo').expect(200);
  await get(3).expect(200, { enRuta: 0, entregadas: 0 });
  await assign();
  await get(3).expect(200, { enRuta: 1, entregadas: 0 });
  await transition('ausente', 3).expect(200);
  await prisma.tinventario.update({ where: { id: f.inventory.id }, data: { cantidad: 0 } });
  await get(2).expect(200, { preparando: 0, listos: 0, incidencias: 1, inventario: 1 });
  await transition('listo', 0, receipt).expect(200);
  await assign();
  await transition('entregado', 3).expect(200);
  await prisma.tinventario.update({ where: { id: f.inventory.id }, data: { estatus: 'INACTIVO' } });
  await get(0).expect(200, { preparando: 0, listos: 0, incidencias: 0, inventario: 0, cobros: 1 });
  await as('post', '/pagos/' + payment.id + '/confirmar-efectivo').expect(200);
  assert.equal((await get(0)).body.cobros, 0);
});

test('order history projects only known events in sequence and restricts staff to their queue', async () => {
  const path = '/api/v1/pedidos/' + payment.pedidoId + '/historial';
  const history = (index = 0) => as('get', path, index);
  await request(app).get(path).expect(401);
  await history(1).expect(403);
  await history(3).expect(403);
  await as('get', '/api/v1/pedidos/999999/historial').expect(404);
  const employee = await prisma.tusuarios.update({ where: { id: f.users[2].id }, data: { tipo: 'EMPLEADO' } });
  f.tokens[2] = require('../src/utils/jwt').signAuthToken({ idUsuario: employee.id, tipo: 3, tokenVersion: employee.tokenVersion });
  const log = { modulo: 'tpagos', entidad: 'tpagos', entidadId: payment.id, descripcion: 'privado', metadata: { secret: 'privado' } };
  await prisma.tlogs.createMany({ data: [
    { ...log, accion: 'crear_pedido' },
    { ...log, accion: 'actualizar_entrega' },
    { ...log, accion: 'confirmar_cobro', entidadId: payment.id + 1 },
    { ...log, accion: 'cancelar_pedido', entidad: 'tinventario' },
    { ...log, accion: 'otro' },
  ] });
  const [staffOrder] = (await pending()).body;
  assert.equal(Number(staffOrder.tventas[0].total), 100);
  assert.equal(staffOrder.tventas[0].costoUnitario, undefined);
  await transition('listo').expect(200);
  await transition('preparando').expect(200);
  await transition('listo').expect(200);
  const staff = (await history(2).expect(200)).body;
  assert.deepEqual(staff.map(item => item.accion), ['crear_pedido', 'aceptar_efectivo', 'pedido_listo', 'volver_preparacion', 'pedido_listo']);
  for (const item of staff) {
    assert.deepEqual(Object.keys(item).sort(), ['accion', 'fecha']);
    assert.ok(Number.isFinite(Date.parse(item.fecha)));
  }
  await assign();
  await history(2).expect(404);
  await transition('entregado', 3).expect(200);
  await history(2).expect(200);
  await as('post', '/pagos/' + payment.id + '/confirmar-efectivo').expect(200);
  await history(2).expect(404);
  assert.deepEqual((await history().expect(200)).body.slice(-3).map(item => item.accion),
    ['asignar_repartidor', 'reparto_entregado', 'confirmar_cobro']);
});

test('historical prices and product names survive a catalog edit and ownership is enforced', async () => {
  await prisma.tproductos.update({ where: { id: f.product.id }, data: { nombre: 'Otro', precioVenta: '445.00' } });
  const url = '/miPago/' + f.users[1].id + '/' + payment.id;
  const response = await as('get', url, 1).expect(200);
  assert.equal(response.body.items[0].nombre, 'Planta');
  assert.equal(response.body.items[0].precioUnitario, '100');
  await as('get', url, 2).expect(403);
  await as('get', '/miPago/' + f.users[2].id + '/' + payment.id, 2).expect(404);
});
