const { test } = require('node:test');
const assert = require('node:assert/strict');
const { productSchema } = require('../src/modules/catalog/productSchemas');
const { isActiveForSale } = require('../src/modules/catalog/availability.mts');

test('product writes reference a category and keep exact prices and inactive status', () => {
  const data = productSchema({ categoriaId: '2', nombre: 'Lirio', estatus: 0, precioCompra: '0.10', precioVenta: '9999999999.99' }, { create: true });
  assert.equal(data.categoriaId, 2);
  assert.equal(data.estatus, 'INACTIVO');
  assert.equal(data.precioVenta.toFixed(2), '9999999999.99');
  assert.throws(() => productSchema({ categoria: 'Lirio' }));
  assert.throws(() => productSchema({ rutaPrincipal: 'javascript:void(0)' }));
});

test('selling requires an active category, branch, product and inventory', () => {
  const stock = { estatus: 'ACTIVO', tsucursales: { estatus: 'ACTIVO' }, tproductos: { estatus: 'ACTIVO', categoria: { isActive: true } } };
  assert.equal(isActiveForSale(stock), true);
  stock.tproductos.categoria.isActive = false;
  assert.equal(isActiveForSale(stock), false);
});

test('public catalog excludes reserved units and cost', () => {
  const service = require('../src/services/ProductService');
  const item = service.formatCatalogItem({
    cantidad: 7, reservado: 3, estatus: 'ACTIVO',
    tsucursales: { nombre: 'Centro' },
    tproductos: { estatus: 'ACTIVO', precioCompra: '3', categoria: { nombre: 'Plantas' }, imagenes: [] }
  });
  assert.equal(item.cantidad, 4);
  assert.equal(item.categoria, 'Plantas');
  assert.equal('precioCompra' in item, false);
});
test('provider dates are calendar dates and managers are nullable foreign keys', () => {
  const { providerData, branchData, categoryData } = require('../src/modules/catalog/productSchemas');
  assert.equal(providerData({ fechaContrato: '2026-02-28' }).fechaContrato.toISOString(), '2026-02-28T00:00:00.000Z');
  assert.throws(() => providerData({ fechaContrato: '2026-02-30' }));
  assert.equal(branchData({ gerenteId: '' }).gerenteId, null);
  assert.equal(branchData({ gerenteId: '2' }).gerenteId, 2);
  assert.throws(() => branchData({ latitud: '91' }));
  assert.equal(categoryData({ nombre: 'Árbol frutal', isActive: false }).slug, 'arbol-frutal');
  assert.throws(() => categoryData({ isActive: 1 }));
});
