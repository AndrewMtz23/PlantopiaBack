const { statusNumber } = require('../identity/enums');

const publicProduct = {
  id: true, nombre: true, detalles: true, estatus: true, categoriaId: true,
  categoria: { select: { nombre: true } },
  sku: true, slug: true, precioVenta: true,
  imagenes: {
    select: { ruta: true, textoAlt: true, esPrincipal: true, orden: true },
    orderBy: [{ esPrincipal: 'desc' }, { orden: 'asc' }, { id: 'asc' }],
  },
};
const productSelect = { ...publicProduct, precioCompra: true };
const catalogSelect = {
  id: true, estatus: true, sucursal: true, cantidad: true, reservado: true,
  tsucursales: { select: { nombre: true } },
  tproductos: { select: publicProduct },
};
const inventorySelect = {
  ...catalogSelect, version: true, producto: true, proveedor: true,
  tproductos: { select: { nombre: true, sku: true, precioVenta: true } },
  tproveedores: { select: { marca: true } },
};
function statusDto(row) {
  return { ...row, estatus: statusNumber(row.estatus) };
}
function productDto(row) {
  return { ...statusDto(row), categoria: row.categoria.nombre };
}
function inventoryDto(row) {
  return { ...statusDto(row), disponible: row.cantidad - row.reservado };
}
module.exports = { catalogSelect, productSelect, inventorySelect, statusDto, productDto, inventoryDto };
