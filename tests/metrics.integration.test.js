const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { prisma, fixtures } = require('./helpers/fixtures');
const { app } = require('../src/app');
const metrics = require('../src/services/MetricService');

after(() => prisma.$disconnect());

test('sales ranges reject impossible dates and non-string query parameters', () => {
  assert.equal(typeof metrics.salesRange, 'function');
  for (const from of ['2020-02-30', ['2020-02-01'], '', 'bad']) {
    assert.throws(() => metrics.salesRange({ from, to: '2020-03-02' }), { code: 'INVALID_DATE_RANGE' });
  }
});

async function sale() {
  const f = await fixtures();
  const order = await prisma.customerOrder.create({ data: {
    userId: f.users[1].id, folio: 'SALE', estado: 'PAGADO', direccionEnvio: {},
    subtotal: '100', iva: '16', envio: '50', total: '166', idempotencyKey: 'sale', requestHash: 'a'.repeat(64),
    renglones: { create: { producto: f.product.id, inventario: f.inventory.id, sucursal: f.branch.id, nombreProducto: 'Anterior',
      sku: f.product.sku, cantidad: 1, precioUnitario: '100', costoUnitario: '41', total: '100' } },
    pagos: { create: [
      { metodo: 'EFECTIVO', monto: '166', estado: 'PAGADO', fechaCobro: new Date('2020-01-01T12:00:00Z'), idempotencyKey: 'paid' },
      { metodo: 'EFECTIVO', monto: '166', estado: 'FALLIDO', idempotencyKey: 'failed' },
    ] },
  } });
  return { ...f, order };
}

test('sales report date filters use the collection date and historical cost', async () => {
  const f = await sale();
  const rows = await metrics.getSalesByBranch({ from: '2020-01-01', to: '2020-01-02' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].rentabilidad, 59);
  assert.equal(rows[0].total, '100.00');
  assert.equal((await metrics.getSalesByBranch({ from: '2021-01-01', to: '2021-01-02' })).length, 0);
  await assert.rejects(metrics.getSalesByBranch({ from: 'bad', to: '2021-01-01' }), error => error.code === 'INVALID_DATE_RANGE');
  const response = await request(app).get('/ventasPorSucursal?from=2021-01-01&to=2021-01-02').auth(f.tokens[0], { type: 'bearer' });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, []);
});

test('dashboard counts only collected revenue net of completed refunds and protects customer data', async () => {
  const f = await sale();
  await prisma.tpagos.update({ where: { idempotencyKey: 'paid' }, data: {
    estado: 'REEMBOLSADO_PARCIAL',
    reembolsos: { create: { motivo: 'Devolución', estado: 'COMPLETADO', monto: '83', idempotencyKey: 'refund' } },
  } });
  const dashboard = actor => request(app).get('/dashboardResumen').auth(f.tokens[actor], { type: 'bearer' });
  await dashboard(1).expect(403);
  const response = await dashboard(0).expect(200);
  assert.equal(response.body.ventasTotales, '83.00');
  assert.equal(response.body.pagosProcesados, 1);
  assert.equal(response.body.productosTop[0].total, '50.00');
  assert.equal(response.body.productosTop[0].nombre, 'Anterior');
  assert.doesNotMatch(response.text, /telefono|correo|clave|costoUnitario|precioCompra|idempotencyKey|direccionEnvio/);
});

test('a cancelled order awaiting a late payment refund is not a sale', async () => {
  const { order } = await sale();
  await prisma.customerOrder.update({ where: { id: order.id }, data: { estado: 'CANCELADO' } });
  const summary = await metrics.getDashboardSummary();
  assert.equal(summary.ventasTotales, '0.00');
  assert.deepEqual(summary.productosTop, []);
});
